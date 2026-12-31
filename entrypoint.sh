#!/bin/sh
# ─────────────────────────────────────────────────────────────
#  mihomo-ros entrypoint
#
#  The web panel is the FOUNDATION: busybox httpd must always run, even if
#  mihomo fails to start (broken config). The user fixes the config in the panel,
#  and the supervisor brings mihomo up on its own as soon as the config is valid.
#
#  Order:
#    1) prepare working dirs + seed the default config
#    2) PRE scripts from /etc/mihomo/scripts/      (before mihomo starts)
#    3) web panel login (cookie sessions, password hash from env)
#    4) start mihomo under the supervisor (secondary, auto-restart)
#    5) POST scripts from /etc/mihomo/scripts-post/ (after mihomo starts)
#    6) start the web panel (httpd); the container lives as long as the panel does
# ─────────────────────────────────────────────────────────────
set -u

log() { echo "[$(date +'%H:%M:%S')] $*"; }

# fixed paths/ports are internal and not configurable via env
MIHOMO_DIR="/etc/mihomo"
WEB_ROOT="/www"
WEB_PORT="80"
CONFIG="$MIHOMO_DIR/config.yaml"
HTTPD_CONF="/etc/httpd.conf"
SCRIPTS_DIR="$MIHOMO_DIR/scripts"           # pre-start hooks
SCRIPTS_POST_DIR="$MIHOMO_DIR/scripts-post" # post-start hooks

# web panel login: user + a READY password hash ($1$ / $5$ / $6$).
# New names are WEB_*; the old BASIC_AUTH_* are read as aliases. An empty value
# means the default, not disabling the login: only an explicit WEB_AUTH=off turns it off.
# shellcheck disable=SC2016
WEB_PASSWORD_HASH_DEFAULT='$1$mihomors$BipEGg3TOdgaQSFfGtisO1'
pick_env() {   # $1 new value, $2 alias, $3 default -> the first non-empty
  if [ -n "$1" ]; then printf '%s' "$1"
  elif [ -n "$2" ]; then printf '%s' "$2"
  else printf '%s' "$3"; fi
}
WEB_AUTH="$(pick_env "${WEB_AUTH:-}" "${BASIC_AUTH:-}" on)"
WEB_USER="$(pick_env "${WEB_USER:-}" "${BASIC_AUTH_USER:-}" admin)"
WEB_PASSWORD_HASH="$(pick_env "${WEB_PASSWORD_HASH:-}" "${BASIC_AUTH_HASH:-}" "$WEB_PASSWORD_HASH_DEFAULT")"
[ "$WEB_AUTH" = "off" ] || WEB_AUTH=on
WEB_AUTH_DEFAULT=0
[ "$WEB_PASSWORD_HASH" = "$WEB_PASSWORD_HASH_DEFAULT" ] && WEB_AUTH_DEFAULT=1
SESSION_DIR=/dev/shm/sessions
export WEB_AUTH WEB_USER WEB_PASSWORD_HASH WEB_AUTH_DEFAULT SESSION_DIR

# ---- 1. folders + seed config --------------------------------
mkdir -p "$SCRIPTS_DIR" "$SCRIPTS_POST_DIR" \
         "$MIHOMO_DIR/proxy-providers" \
         "$MIHOMO_DIR/provider-rules"

if [ ! -f "$CONFIG" ]; then
  if [ -f "$MIHOMO_DIR/config.yaml.default" ]; then
    log "config.yaml not found, seeding default"
    cp "$MIHOMO_DIR/config.yaml.default" "$CONFIG"
  else
    log "config.yaml not found and no default to seed — fix it in the web UI"
  fi
fi

# ---- script runner (skips *.sh.disabled) ---------------------
run_scripts() {
  dir="$1"; label="$2"
  [ -d "$dir" ] || return 0
  found=0
  for s in "$dir"/*.sh; do
    [ -f "$s" ] || continue
    found=1
    log "[$label] running $s"
    /bin/sh "$s" || log "[$label] $s exited with $?"
  done
  [ "$found" -eq 1 ] || log "[$label] no scripts in $dir/"
}

# variables available to hook scripts (pre and post)
export MIHOMO_DIR CONFIG SCRIPTS_DIR SCRIPTS_POST_DIR

# ---- webroot in RAM (/dev/shm/web) ----------------------------
# root-dir is mounted over SMB, where the Unix +x bit can't be set, so busybox httpd
# can't run CGI (404/403/500). So cgi-bin is copied to tmpfs, where
# chmod really works, and httpd runs from there. Static files are symlinks to /www,
# so their edits show up without a restart. CGI edits need a container restart.
build_webroot() {
  WEBROOT=/dev/shm/web
  # /dev/shm is sometimes mounted noexec; lift that so httpd can run CGI
  mount -o remount,exec /dev/shm 2>/dev/null || true
  rm -rf "$WEBROOT"
  mkdir -p "$WEBROOT"
  cp -r "$WEB_ROOT/cgi-bin" "$WEBROOT/cgi-bin"
  # +x only for endpoints; files starting with "_" are helpers that httpd must not run
  for _f in "$WEBROOT/cgi-bin/"*; do
    case "${_f##*/}" in
      _*) chmod 0644 "$_f" 2>/dev/null || true ;;
      *)  chmod 0755 "$_f" 2>/dev/null || true ;;
    esac
  done
  # static files are a symlink to /www; index.html is NOT put into the webroot, so httpd
  # serves "/" via /cgi-bin/index.cgi, which decides whether to show the login or the panel
  ln -sfn "$WEB_ROOT/assets" "$WEBROOT/assets"
  # panel sessions: live in RAM, die with the container
  rm -rf "$SESSION_DIR" /dev/shm/auth-fail
  mkdir -p "$SESSION_DIR" && chmod 700 "$SESSION_DIR"
}
build_webroot

# ---- 2. PRE-start scripts (before mihomo) --------------------
run_scripts "$SCRIPTS_DIR" pre

# ---- 3. web panel login ------------------------------------
# No more basic auth: httpd.conf holds only the font MIME type (it is rewritten whole
# so an old file can't turn auth on); the CGI check the login by session
# cookie. The CGI take the password hash from the environment.
printf '.woff2:font/woff2\n' > "$HTTPD_CONF"
chmod 600 "$HTTPD_CONF" 2>/dev/null || true
if [ "$WEB_AUTH" = "off" ]; then
  log "WARNING: panel login is OFF (WEB_AUTH=off): the panel (and editing root scripts) is open to everyone on the network"
else
  log "web UI login enabled for user '$WEB_USER'"
  if [ "$WEB_AUTH_DEFAULT" = 1 ]; then
    log "WARNING: the panel uses the DEFAULT password (admin); change it:"
    log "WARNING:   Tools → Password hash, then env WEB_PASSWORD_HASH"
  fi
fi

# ---- fast shutdown ------------------------------------------
# Just exit PID 1: the runtime SIGKILLs the other processes
# instantly. Do NOT send mihomo SIGTERM (its graceful shutdown is slow).
SHUTTING_DOWN=0
# shellcheck disable=SC2329  # called via trap
fast_shutdown() {
  trap - TERM INT
  [ "$SHUTTING_DOWN" = 1 ] && exit 0
  SHUTTING_DOWN=1
  log "stop signal received, exiting"
  exit 0
}
trap fast_shutdown TERM INT

# ---- 4. mihomo supervisor (secondary) ------------------------
# Never takes the panel down. If the config is broken, mihomo exits; wait and try
# again; as soon as a valid config is saved in the panel, the next start succeeds.
# `mihomo -v` also unpacks the whole core in the -upx images, so the version is kept
# in tmpfs and asked again only when the core file is newer. The panel reads it too.
core_version() {
  _vc=/dev/shm/mihomo.version
  if [ ! -s "$_vc" ] || [ "$(command -v mihomo)" -nt "$_vc" ]; then
    mihomo -v 2>/dev/null | head -n1 > "$_vc.tmp"
    # the core's own mtime: the router's clock may be behind until NTP answers
    touch -r "$(command -v mihomo)" "$_vc.tmp" 2>/dev/null
    mv -f "$_vc.tmp" "$_vc"
  fi
  cat "$_vc"
}
mihomo_supervisor() {
  while true; do
    if [ -f "$CONFIG" ]; then
      log "starting mihomo ($(core_version))"
      mihomo -d "$MIHOMO_DIR" -f "$CONFIG"
      log "mihomo exited ($?) — fix the config in the web UI, retrying in 5s"
    else
      log "no config at $CONFIG yet — waiting (edit it in the web UI)"
    fi
    sleep 5
  done
}
mihomo_supervisor &

# ---- 5. POST-start scripts (after mihomo is up) --------------
# Wait until the core is up (with a broken config it exits and the supervisor starts
# it again every 5 s; the config may be fixed much later), then run the post hooks
# once. Doesn't block the panel start. A living process is not enough: in the -upx
# images it unpacks itself for several seconds before it even reads the config.
#
# The kernel drops the routes into the TUN together with the device, and the device
# is created anew when the core restarts or its tun settings change. So the
# routes the hooks have added are remembered and put back; the hooks themselves are
# not repeated, a user's script may not expect a second run.
TUN_DEV=Meta
tun_index() { ip -o link show dev "$TUN_DEV" 2>/dev/null | cut -d: -f1; }
restore_tun_routes() {   # $1 routes, one per line; 1 if any of them can't be added yet
  while IFS= read -r _route; do
    # shellcheck disable=SC2086  # the route is a list of arguments
    ip route replace $_route dev "$TUN_DEV" 2>/dev/null || return 1
  done <<EOF
$1
EOF
}
core_ready() {   # the TUN exists or the API listens: the config has been accepted
  [ -n "$(tun_index)" ] && return 0
  _port="$(sed -n 's/^ *["'\'']\{0,1\}external-controller["'\'']\{0,1\}[[:space:]]*:.*:\([0-9]\{1,5\}\).*/\1/p' "$CONFIG" 2>/dev/null | head -n1)"
  grep -q ":$(printf '%04X' "${_port:-9090}") [0-9A-F]*:0000 0A" /proc/net/tcp /proc/net/tcp6 2>/dev/null
}
post_runner() {
  core_pid=; same=0
  while :; do
    seen="$(pidof mihomo 2>/dev/null)"
    if [ -n "$seen" ] && [ "$seen" = "$core_pid" ]; then same=$((same+1)); else same=0; core_pid="$seen"; fi
    { [ "$same" -ge 1 ] && core_ready; } && break
    [ "$same" -ge 30 ] && break   # neither a TUN nor an API in the config
    sleep 1
  done
  run_scripts "$SCRIPTS_POST_DIR" post

  # "default via 100.64.0.1 table 110"; the kernel adds its own routes itself
  routes="$(ip route show table all dev "$TUN_DEV" 2>/dev/null | grep -v 'proto kernel' | sed 's/ linkdown//')"
  [ -n "$routes" ] || return 0
  index="$(tun_index)"
  while sleep 3; do
    now="$(tun_index)"
    { [ -n "$now" ] && [ "$now" != "$index" ]; } || continue
    restore_tun_routes "$routes" || continue
    index="$now"
    log "$TUN_DEV was created anew, its routes are restored"
  done
}
post_runner &

# ---- 6. web UI (foundation) ----------------------------------
log "starting web UI on :$WEB_PORT (root $WEBROOT)"
httpd -f -p "$WEB_PORT" -h "$WEBROOT" -c "$HTTPD_CONF" &
HTTPD_PID=$!

# container lives as long as the web UI lives
wait "$HTTPD_PID"
log "web UI exited, shutting down"
exit 1

#!/bin/sh
# Shared helpers for mihomo-ros CGI scripts.
# Paths/endpoint are self-contained here; nothing is required from the env.

MIHOMO_DIR="${MIHOMO_DIR:-/etc/mihomo}"
CONFIG="${CONFIG:-$MIHOMO_DIR/config.yaml}"

# The endpoint and secret are read straight from the live config.yaml, the single source
# of truth (whatever the panel saved is what we use). Read at source time: a CGI
# that overwrites the config (save-config) gets the secret of the still-running
# core before the swap, so the hot reload doesn't hit 401.
#
# _yaml KEY: the value of a top-level one-line scalar, as the core reads it: 'a''b' is a'b,
# "a\"b" is a"b, "\x41" is A, ~ is empty. awk prints it escaped for printf %b.
_yaml() {
  printf '%b' "$(awk -v key="$1" '
    function hex(s,   i, n) {
      for (i = 1; i <= length(s); i++) n = n * 16 + index("0123456789abcdef", tolower(substr(s, i, 1))) - 1
      return n + 0
    }
    function oct(byte) { return sprintf("\\0%03o", byte) }
    function utf8(n) {
      if (n < 128) return oct(n)
      if (n < 2048) return oct(192 + int(n / 64)) oct(128 + n % 64)
      if (n < 65536) return oct(224 + int(n / 4096)) oct(128 + int(n / 64) % 64) oct(128 + n % 64)
      return oct(240 + int(n / 262144)) oct(128 + int(n / 4096) % 64) oct(128 + int(n / 64) % 64) oct(128 + n % 64)
    }
    function plain(c) { return c == "\\" ? "\\\\" : c }
    BEGIN {
      code["0"] = 0; code["a"] = 7; code["b"] = 8; code["t"] = 9; code["n"] = 10; code["v"] = 11; code["f"] = 12
      code["r"] = 13; code["e"] = 27; code["N"] = 133; code["_"] = 160; code["L"] = 8232; code["P"] = 8233
      digits["x"] = 2; digits["u"] = 4; digits["U"] = 8
    }
    NR == 1 { sub(/^\357\273\277/, "") }
    # the whole document may be indented; what is deeper than its first key is nested
    !seen && !/^[ \t\r]*(#|$)/ && !/^(---|%)/ { seen = 1; match($0, /^ */); root = RLENGTH }
    root { if (substr($0, 1, root) !~ /^ *$/) next; $0 = substr($0, root + 1) }
    !match($0, "^(\"" key "\"|\047" key "\047|" key ")[ \t]*:([ \t\r]|$)") { next }
    {
      v = substr($0, RLENGTH + 1)
      gsub(/^[ \t]+|[ \t\r]+$/, "", v)
      while (v ~ /^[!&]/) if (!sub(/^[!&][^ \t]*[ \t]+/, "", v)) v = ""
      quote = substr(v, 1, 1)
      if (quote != "\"" && quote != "\047") {
        if (v ~ /^#/) v = ""
        sub(/[ \t]+#.*$/, "", v)
        if (v ~ /^(~|null|Null|NULL)$/) v = ""
        quote = ""
      }
      out = ""
      for (i = quote == "" ? 1 : 2; i <= length(v); i++) {
        c = substr(v, i, 1)
        if (quote == "") { out = out plain(c); continue }
        if (c == quote) {
          if (quote == "\"" || substr(v, i + 1, 1) != quote) break
          i++
        } else if (c == "\\" && quote == "\"") {
          c = substr(v, ++i, 1)
          if (c in digits) { out = out utf8(hex(substr(v, i + 1, digits[c]))); i += digits[c]; continue }
          if (c in code) { out = out utf8(code[c]); continue }
        }
        out = out plain(c)
      }
      printf "%s", out
      exit
    }' "$CONFIG" 2>/dev/null)"
}
_ec="$(_yaml external-controller)"
API_HOST=127.0.0.1                                  # the core is always local
API_PORT="${_ec##*:}"
{ [ -n "$API_PORT" ] && [ "$API_PORT" != "$_ec" ]; } || API_PORT=9090
API_SECRET="$(_yaml secret)"

# read the raw request body into stdout (CONTENT_LENGTH bytes)
read_body() {
  len="${CONTENT_LENGTH:-0}"
  if [ "$len" -gt 0 ] 2>/dev/null; then head -c "$len"; fi
}

# receive FILE: the whole request body into FILE. 1 if it came cut (the
# connection broke) or couldn't be written: a part of a YAML file is often a valid
# YAML file, nothing later would notice.
receive() {
  RECEIVED=cut
  case "${CONTENT_LENGTH:-0}" in *[!0-9]*) return 1 ;; esac
  read_body > "$1" 2>/dev/null || { RECEIVED=nowhere; return 1; }
  [ "$(wc -c < "$1" | tr -d ' ')" -eq "${CONTENT_LENGTH:-0}" ]
}
cut_msg() {   # why receive failed
  if [ "${RECEIVED:-cut}" = nowhere ]; then L 'некуда записать данные, ничего не изменено' 'no room to write the data, nothing is changed' '没有空间写入数据，未做任何更改'
  else L 'запрос пришёл не целиком, ничего не изменено' 'the request came cut, nothing is changed' '请求不完整，未做任何更改'; fi
}

# put NEW DEST: NEW, a file in DEST's own directory, takes DEST's place at once.
# 1 and no NEW if that fails; DEST is then as it was.
put() { mv -f "$1" "$2" 2>/dev/null || { rm -f "$1"; return 1; }; }

# install_file SRC DEST: a copy of SRC beside DEST first, then put. A full disk leaves
# the old file whole.
install_file() {
  _n="${2%/*}/.${2##*/}.$$"
  if cp "$1" "$_n" 2>/dev/null && cmp -s "$1" "$_n"; then put "$_n" "$2"
  else rm -f "$_n"; return 1; fi
}

# .mrs is a zstd stream. Anything else under that name is not a rule set, and there is
# no text of it to restore it from.
is_mrs() { [ "$(head -c 4 "$1" 2>/dev/null | od -An -tx1 | tr -d ' \n')" = 28b52ffd ]; }
mrs_msg() { L 'это не двоичный набор правил .mrs' "this isn't a binary .mrs rule set" '这不是二进制 .mrs 规则集'; }

# escape stdin as a JSON string value (without surrounding quotes)
json_escape() {
  # strip ANSI escapes, then escape JSON specials, collapse newlines to \n
  sed 's/\x1b\[[0-9;]*m//g' | tr -d '\000-\010\013\014\016-\037' \
    | awk 'BEGIN{ORS=""}
        { gsub(/\\/,"\\\\\\\\"); gsub(/"/,"\\\"");   # busybox awk makes one backslash of four
          gsub(/\t/,"\\t"); gsub(/\r/,"");
          if (NR>1) printf "\\n";
          printf "%s", $0 }'
}

send_json() {
  printf 'Status: %s\r\n' "${1:-200 OK}"
  printf 'Content-Type: application/json; charset=utf-8\r\n'
  printf 'Cache-Control: no-store\r\n'
  printf '\r\n'
}

send_text() {
  printf 'Status: %s\r\n' "${1:-200 OK}"
  printf 'Content-Type: text/plain; charset=utf-8\r\n'
  printf 'Cache-Control: no-store\r\n'
  printf '\r\n'
}

# url-decode a string (stdin-free, arg in / stdout out)
urldecode() {
  printf '%b' "$(printf '%s' "$1" | sed 's/+/ /g; s/%\(..\)/\\x\1/g')"
}

# value of a query-string key, url-decoded ("" if absent)
query_get() {
  urldecode "$(printf '%s' "${QUERY_STRING:-}" | tr '&' '\n' \
                | sed -n "s/^$1=//p" | head -n1)"
}

# ── response language ─────────────────────────────────────
# the panel sets cookie lang=ru|en|zh (assets/i18n.js); without it, English.
UI_LANG="$(printf '%s' "${HTTP_COOKIE:-}" | tr ';' '\n' | sed -n 's/^[[:space:]]*lang=//p' | head -n1 | tr -d ' \r')"
case "$UI_LANG" in ru|en|zh) ;; *) UI_LANG=en ;; esac
# L "<ru>" "<en>" "<zh>" -> the string in the panel language
L() {
  case "$UI_LANG" in
    ru) printf '%s' "$1" ;;
    zh) printf '%s' "$3" ;;
    *)  printf '%s' "$2" ;;
  esac
}

# ── file resources (file managers) ───────────────────────────
# whitelist of resource keys -> directories under MIHOMO_DIR
res_dir() {
  case "$1" in
    scripts)         printf '%s' "$MIHOMO_DIR/scripts" ;;
    scripts-post)    printf '%s' "$MIHOMO_DIR/scripts-post" ;;
    proxy-providers) printf '%s' "$MIHOMO_DIR/proxy-providers" ;;
    provider-rules)  printf '%s' "$MIHOMO_DIR/provider-rules" ;;
    *) return 1 ;;
  esac
}

# allowed file extensions per resource kind
res_ext_ok() {
  case "$1" in
    scripts|scripts-post)
      case "$2" in *.sh | *.sh.disabled) return 0 ;; esac ;;
    proxy-providers|provider-rules)
      case "$2" in *.yaml | *.yml | *.list | *.txt | *.mrs) return 0 ;; esac ;;
  esac
  return 1
}

# resolve a safe path: dirkey + basename + ext check. prints path or returns 1.
res_path() {
  d="$(res_dir "$1")" || return 1
  name="$(basename "$2")"
  case "$name" in .* ) return 1 ;; esac   # no dotfiles / traversal leftovers
  res_ext_ok "$1" "$name" || return 1
  printf '%s/%s' "$d" "$name"
}

# minimal HTTP client for the mihomo RESTful API over busybox nc (no curl).
# usage: api METHOD PATH [JSON_BODY]
#   prints the response body to stdout; exit code 0 only on HTTP 2xx.
api() {
  method="$1"; path="$2"; body="${3:-}"
  resp="$(
    {
      printf '%s %s HTTP/1.0\r\n' "$method" "$path"
      printf 'Host: %s\r\nConnection: close\r\n' "$API_HOST"
      [ -n "$API_SECRET" ] && printf 'Authorization: Bearer %s\r\n' "$API_SECRET"
      if [ -n "$body" ]; then
        printf 'Content-Type: application/json\r\nContent-Length: %s\r\n\r\n%s' \
          "$(printf '%s' "$body" | wc -c | tr -d ' ')" "$body"
      else
        printf '\r\n'
      fi
    } | nc -w 5 "$API_HOST" "$API_PORT" 2>/dev/null
  )"
  [ -n "$resp" ] || return 1
  # response body = everything after the first blank line
  printf '%s' "$resp" | sed '1,/^\r\{0,1\}$/d'
  # status from the first line "HTTP/1.0 NNN ..."
  case "$(printf '%s\n' "$resp" | head -n1 | tr -d '\r' | awk '{print $2}')" in
    2*) return 0 ;;
    *)  return 1 ;;
  esac
}

# apply_config FILE FORCE: FILE, already checked by mihomo -t, becomes config.yaml and
# the core takes it. One way for the editor and for a restored backup.
#   APPLY_STAGE  save    couldn't be written, the old config is in place (1)
#                restart external-controller/secret changed, the core restarts (0)
#                apply   taken by a hot reload (0), or saved but not taken (1)
#   APPLY_OUT    what the core said
# force is chosen by the panel:
#   false: SOFT, updates proxies/groups/rules/dns; inbound listeners/ports/TUN are NOT
#          recreated (client sockets survive);
#   true:  FULL, recreates listeners/ports/TUN too (needed when changing
#          mixed-port/allow-lan/bind-address/tun/listeners), drops connections.
apply_config() {
  APPLY_OUT=""
  # one at a time: two saves would swap the file under each other's reload
  exec 9> "${TMPDIR_:-/tmp}/.apply.lock" && flock 9 2>/dev/null

  # external-controller/secret of the running core, BEFORE the swap
  _oec="$(_yaml external-controller)"; _osec="$(_yaml secret)"
  [ -f "$CONFIG" ] && install_file "$CONFIG" "$MIHOMO_DIR/.config.bak"
  APPLY_STAGE=save
  install_file "$1" "$CONFIG" || return 1

  # external-controller/secret are NOT applied hot (the core's RESTful server starts once,
  # with the process). If they changed, restart mihomo: kill -> the supervisor brings it
  # back with the new config. Otherwise the panel would move to the new port while the
  # core stayed on the old one -> "core unavailable".
  APPLY_STAGE=restart
  if [ "$_oec" != "$(_yaml external-controller)" ] || [ "$_osec" != "$(_yaml secret)" ]; then
    restart_core; return 0
  fi

  # hot reload via the RESTful API (API_SECRET was read at source time: the secret of the
  # still-running core, so there is no 401).
  APPLY_STAGE=apply
  APPLY_OUT="$(api PUT "/configs?force=$2" "{\"path\":\"$CONFIG\"}" 2>&1)" && return 0
  # A core that is down, or listens elsewhere (its config was changed past the panel), can't
  # be told of this one: a start takes it. One that listens may be busy with the reload.
  if ! api_listens; then
    APPLY_STAGE=restart; restart_core; return 0
  fi
  return 1
}
api_listens() {
  grep -q ":$(printf '%04X' "$API_PORT") [0-9A-F]*:0000 0A" /proc/net/tcp /proc/net/tcp6 2>/dev/null
}
# shellcheck disable=SC2046  # pidof may return several PIDs
restart_core() { kill -9 $(pidof mihomo) 2>/dev/null || true; }
restart_msg() { L 'Ядро перезапускается (несколько секунд).' 'The core is restarting (a few seconds).' '内核正在重启（需要几秒钟）。'; }
unsaved_msg() { L 'не удалось записать config.yaml, прежний остался на месте' "couldn't write config.yaml, the old one is in place" '无法写入 config.yaml，旧文件保持不变'; }

# ── web panel sessions ─────────────────────────────────────────
# Login by cookie sid=<64 hex>; a session = the file $SESSION_DIR/<token> with the
# user name inside. It lives SESSION_TTL_MIN minutes without activity; every
# request extends it (touch). entrypoint creates the directory (0700, tmpfs).
SESSION_DIR="${SESSION_DIR:-/dev/shm/sessions}"
SESSION_TTL_MIN="${SESSION_TTL_MIN:-10080}"      # 7 days

session_from_cookie() {
  _sid="$(printf '%s' "${HTTP_COOKIE:-}" | tr ';' '\n' | sed -n 's/^[[:space:]]*sid=//p' | head -n1 | tr -d ' \r')"
  case "$_sid" in ''|*[!0-9a-f]*) return 1 ;; esac
  [ "${#_sid}" -eq 64 ] || return 1
  printf '%s' "$_sid"
}

_session_age() {   # seconds since the session file's last activity
  _mt="$(stat -c %Y "$1" 2>/dev/null || echo 0)"
  echo $(( $(date +%s) - _mt ))
}

session_valid() {
  _f="$SESSION_DIR/$1"
  [ -f "$_f" ] || return 1
  if [ "$(_session_age "$_f")" -ge $((SESSION_TTL_MIN * 60)) ]; then rm -f "$_f"; return 1; fi
  touch "$_f" 2>/dev/null || true
  return 0
}

session_prune() {
  for _f in "$SESSION_DIR"/*; do
    [ -f "$_f" ] || continue
    [ "$(_session_age "$_f")" -ge $((SESSION_TTL_MIN * 60)) ] && rm -f "$_f"
  done
  return 0
}

session_create() {   # $1 user -> prints the token
  mkdir -p "$SESSION_DIR" 2>/dev/null; chmod 700 "$SESSION_DIR" 2>/dev/null
  _t="$(openssl rand -hex 32 2>/dev/null)"
  [ "${#_t}" -eq 64 ] || _t="$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')"
  printf '%s\n' "$1" > "$SESSION_DIR/$_t" && chmod 600 "$SESSION_DIR/$_t"
  session_prune
  printf '%s' "$_t"
}

session_destroy() { [ -n "${1:-}" ] && rm -f "$SESSION_DIR/$1"; return 0; }

session_current() {
  _s="$(session_from_cookie)" || return 1
  session_valid "$_s" || return 1
  printf '%s' "$_s"
}

auth_required() { [ "${WEB_AUTH:-on}" != "off" ]; }

# 401 JSON and exit if login is required and there is no session. No
# WWW-Authenticate: otherwise the browser would show its basic auth window.
auth_enforce() {
  auth_required || return 0
  session_current >/dev/null && return 0
  send_json "401 Unauthorized"
  printf '{"ok":false,"auth":false,"output":"%s"}' "$(L 'не авторизован' 'not authorized' '未授权')"
  exit 0
}
# Public scripts (index.cgi, login) set AUTH_PUBLIC=1 BEFORE source.
[ "${AUTH_PUBLIC:-0}" = "1" ] || auth_enforce

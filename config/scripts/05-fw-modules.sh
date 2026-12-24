#!/bin/sh
# ─────────────────────────────────────────────────────────────
#  Picks the firewall backend by kernel module + installs the package.
#  Logic moved from mihomo-proxy-ros (entrypoint.sh).
#  Enabled by default, runs FIRST (PRE).
#
#  kernel has nf_tables -> nftables (iptables is removed);
#  no nf_tables         -> iptables-legacy.
#  The package is installed only if really missing (offline-safe).
# ─────────────────────────────────────────────────────────────

if ! lsmod | grep -q nf_tables; then
  if ! apk info -e iptables iptables-legacy >/dev/null 2>&1; then
    echo "[fw] no nf_tables -> installing iptables-legacy"
    apk add --no-cache iptables iptables-legacy >/dev/null 2>&1 || true
    rm -f /usr/sbin/iptables /usr/sbin/iptables-save /usr/sbin/iptables-restore
    ln -sf /usr/sbin/iptables-legacy         /usr/sbin/iptables
    ln -sf /usr/sbin/iptables-legacy-save    /usr/sbin/iptables-save
    ln -sf /usr/sbin/iptables-legacy-restore /usr/sbin/iptables-restore
  fi
  if iptables -V >/dev/null 2>&1; then
    echo "[fw] backend: iptables-legacy"
  else
    echo "[fw] ERROR: iptables is not installed, traffic will not be intercepted. It is downloaded at the first start: give the container internet and DNS, then restart it"
  fi
else
  if ! apk info -e nftables >/dev/null 2>&1; then
    echo "[fw] nf_tables present -> installing nftables"
    apk add --no-cache nftables >/dev/null 2>&1 || true
  fi
  if apk info -e iptables iptables-legacy >/dev/null 2>&1; then
    echo "[fw] removing iptables (nftables is in use)"
    apk del iptables iptables-legacy >/dev/null 2>&1 || true
  fi
  echo "[fw] backend: nftables"
fi

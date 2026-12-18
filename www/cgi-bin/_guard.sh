#!/bin/sh
# Guard for mutating CGI: . /www/cgi-bin/_guard.sh && guard_json
# POST-only + Referer == Host. busybox httpd doesn't pass Origin to CGI.
# Basic auth doesn't help against cross-site requests: the browser caches it per
# origin and attaches it to foreign <img>/<form>/fetch.
# WEB_CSRF=off drops the Referer check (POST-only stays).

_method_ok() { [ "${REQUEST_METHOD:-GET}" = "POST" ]; }

_csrf_ok() {
  [ "${WEB_CSRF:-on}" = "off" ] && return 0
  _ref="${HTTP_REFERER:-}"
  _host="${HTTP_HOST:-}"
  [ -n "$_ref" ]  || return 1
  [ -n "$_host" ] || return 1
  _rest="${_ref#*://}"
  _refhost="${_rest%%/*}"
  [ "$_refhost" = "$_host" ]     # both carry the port, compare as is
}

# call BEFORE send_json
guard_json() {
  if ! _method_ok; then
    send_json "405 Method Not Allowed"
    printf '{"ok":false,"output":"method not allowed: %s"}' "$(L 'нужен POST' 'POST required' '需要 POST')"
    exit 0
  fi
  if ! _csrf_ok; then
    send_json "403 Forbidden"
    printf '{"ok":false,"output":"cross-origin request blocked (Referer)"}'
    exit 0
  fi
}

guard_text() {
  if ! _method_ok; then
    send_text "405 Method Not Allowed"; echo "method not allowed: $(L 'нужен POST' 'POST required' '需要 POST')"; exit 0
  fi
  if ! _csrf_ok; then
    send_text "403 Forbidden"; echo "cross-origin request blocked (Referer)"; exit 0
  fi
}

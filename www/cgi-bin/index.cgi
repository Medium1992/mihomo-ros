#!/bin/sh
# "/" with no index.html in the webroot lands here (busybox httpd: cgi-bin/index.cgi).
# A live session or WEB_AUTH=off -> the panel; otherwise the login page with status 401.
# The templates live in /www (outside the webroot), so they can't be fetched without a session.
AUTH_PUBLIC=1
. /www/cgi-bin/_lib.sh
WEB_SRC="${WEB_SRC:-/www}"

case "${REQUEST_METHOD:-GET}" in
  GET|HEAD) ;;
  *) send_text "405 Method Not Allowed"; echo "method not allowed"; exit 0 ;;
esac

page() {   # $1 status, $2 file
  printf 'Status: %s\r\n' "$1"
  printf 'Content-Type: text/html; charset=utf-8\r\n'
  printf 'Cache-Control: no-store\r\n'
  printf '\r\n'
  [ "${REQUEST_METHOD:-GET}" = "HEAD" ] || cat "$2"
}

if ! auth_required || session_current >/dev/null; then
  page "200 OK" "$WEB_SRC/index.html"
else
  page "401 Unauthorized" "$WEB_SRC/login.html"
fi

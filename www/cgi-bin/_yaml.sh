#!/bin/sh
# Reads config.yaml ($CONFIG); shared by the CGI (_lib.sh) and entrypoint.sh.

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

/* ── mihomo-ros web UI ─────────────────────────────────────── */
/* global ui, i18n */
(function () {
  "use strict";
  const t = i18n.t;

  // frame-buster: busybox httpd can't send X-Frame-Options, and frame-ancestors
  // in a CSP meta tag is ignored. The CSRF guard doesn't stop clickjacking.
  if (window.top !== window.self) {
    document.documentElement.textContent = t("frame");
    try { window.top.location = window.self.location; } catch { /* ignore */ }
    return;
  }

  const $ = (id) => document.getElementById(id);
  const code = $("code");
  const gutter = $("gutter");
  const hl = $("hl");
  const hlCode = hl ? hl.querySelector("code") : null;
  const consoleBody = $("consoleBody");
  const consoleTitle = $("consoleTitle");

  /* ── mini highlighter for YAML / sh (the #hl layer under the textarea) ─── */
  const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  // group order = priority; exactly one group matches at each position.
  // YAML: strings, comments, keys; bool when it is the whole value; n is a plain
  // integer (not part of an IP/range/version, i.e. not next to . - /); val is
  // any other scalar value (after "key: " or "- "), not starting a [ list.
  const YAML_RE = /(?<s>"(?:[^"\\]|\\.)*"|'(?:[^']|'')*')|(?<c>(?:^|[ \t])#[^\n]*)|(?<k>^[ \t]*(?:- )*[\w.\-/]+(?=:(?:\s|$)))|(?<b>(?<=[:-][ \t])(?:true|false|null|yes|no|on|off)(?=[ \t]*(?:#|$)))|(?<n>(?<![\w./-])\d+(?:-\d+)*(?![\w./-]))|(?<val>(?<=[:\-[,][ \t]*)[^\s,[\]]+)/gm;
  // sh: keywords are control constructs only; commands (the first word of a
  // line, not a keyword) get their own cmd class. Plus strings, variables, comments.
  const SH_KW = "if|then|else|elif|fi|for|in|do|done|while|until|case|esac|function|return|break|continue|exit|select";
  const SH_RE = new RegExp(
    "(?<s>\"(?:[^\"\\\\]|\\\\.)*\"|'[^']*')" +
    "|(?<v>\\$\\{[^}]*\\}|\\$[\\w@*#?!-]+)" +
    "|(?<c>(?:^|[ \\t])#[^\\n]*)" +
    "|(?<kw>\\b(?:" + SH_KW + ")\\b)" +
    // command = a word in command position: line start or after | && || ; ! ( {
    // do/then/else; not a keyword; not an assignment (followed by space/;/&/|/)/EOL)
    "|(?<cmd>(?<=(?:^|[|&;!({]|\\b(?:do|then|else))[ \\t]*)(?!(?:" + SH_KW + ")\\b)[A-Za-z_][\\w./-]*(?=[ \\t;&|)]|$))",
    "gm");
  function highlight(text, lang) {
    const re = lang === "sh" ? SH_RE : YAML_RE;
    re.lastIndex = 0;
    let out = "", last = 0, m;
    while ((m = re.exec(text))) {
      if (m.index > last) out += esc(text.slice(last, m.index));
      let cls = "";
      for (const g in m.groups) { if (m.groups[g] != null) { cls = g; break; } }
      out += '<span class="' + cls + '">' + esc(m[0]) + "</span>";
      last = re.lastIndex;
      if (m.index === re.lastIndex) re.lastIndex++;   // guard against zero-length matches
    }
    return out + esc(text.slice(last));
  }
  function currentLang() {
    if (view === "yaml") return "yaml";
    if (isRes(view) && RES[view].kind === "prov") return "yaml";
    return "sh";
  }
  function paintHL() {
    if (!hlCode) return;
    const v = code.value;
    let html = highlight(v, currentLang());
    // the textarea keeps a "phantom" line for the caret when the text ends in \n
    // (or is empty); add it to the highlight layer too, or the caret drifts at the bottom
    if (v === "" || v.endsWith("\n")) html += " ";
    hlCode.innerHTML = html;
    // textarea scrollbars eat into its client area; compensate with padding
    // on #hl so the scroll ranges match (otherwise the caret drifts at the edges
    // when scrolled horizontally or all the way down)
    hl.style.paddingBottom = (16 + (code.offsetHeight - code.clientHeight)) + "px";
    hl.style.paddingRight = (18 + (code.offsetWidth - code.clientWidth)) + "px";
    hl.scrollTop = code.scrollTop; hl.scrollLeft = code.scrollLeft;
  }

  // resource descriptors for the file-manager views
  // title/hint are i18n keys (a title with no key is shown as is); doc is a path in the wiki
  const RES = {
    "scripts": {
      kind: "sh", title: "nav.pre", dir: "scripts", hint: "res.pre.hint",
      tpl: "#!/bin/sh\n# pre-start hook\n\n", newName: "10-hook.sh",
    },
    "scripts-post": {
      kind: "sh", title: "nav.post", dir: "scripts-post", hint: "res.post.hint",
      tpl: "#!/bin/sh\n# post-start hook\n\n", newName: "10-hook.sh",
    },
    "proxy-providers": {
      kind: "prov", title: "proxy-providers", dir: "proxy-providers", hint: "res.pp.hint",
      doc: "proxy-providers/content/",
      tpl: "proxies:\n  - \n", newName: "my-sub.yaml",
    },
    "provider-rules": {
      kind: "prov", title: "provider-rules", dir: "provider-rules", hint: "res.pr.hint",
      doc: "rule-providers/content/",
      tpl: "payload:\n  - \n", newName: "my-rules.yaml",
    },
  };

  let view = "yaml";        // "yaml" | <resource key>
  let dirty = false;
  function setDirty(v) { dirty = v; $("tabDirty").hidden = !v; }
  // An answer may come after the user has moved on. edits counts what is typed, opened
  // what the editor was given to show; an answer that finds either changed is late.
  let edits = 0, opened = 0;
  let busy = false;
  let curFile = null;       // selected file (resource views)
  const store = {};         // per-view buffers

  // .mrs is a binary rule set: a placeholder panel instead of the editor,
  // read and written as bytes.
  const isBin = (name) => /\.mrs$/i.test(name || "");
  let binMode = false;
  let fileMeta = {};        // file -> {size, enabled} from the last list-files

  // yaml: ONE master text; the editor shows either the whole config or a slice
  // of one section (by upstream top-level key). Slice edits are spliced back.
  let cfgFull = "";
  let cfgKnown = false;     // cfgFull is the config or what the user wrote, not a blank still to be filled
  let cfgSel = null;        // null = whole config; otherwise the section id (key)
  let secBefore = "", secAfter = "";
  // sections = mihomo top-level keys (upstream). "general" holds the common scalars.
  // doc is a path in the official metacubex wiki (base per language: i18n.docBase());
  // label and note come from i18n "sec.<id>" / "sec.<id>.note";
  // sample is an example (shown in an empty section and in the cheat line).
  const DOC = "";
  const SECTIONS = [
    { id: "general", doc: DOC + "general/",
      sample: "mixed-port: 7890\nmode: rule\nlog-level: info" },
    { id: "dns", doc: DOC + "dns/",
      sample: "dns:\n  enable: true\n  enhanced-mode: fake-ip\n  nameserver:\n    - https://1.1.1.1/dns-query" },
    { id: "sniffer", doc: DOC + "sniff/",
      sample: "sniffer:\n  enable: true\n  sniff:\n    TLS:\n      ports: [443]" },
    { id: "tun", doc: DOC + "inbound/tun/",
      sample: "tun:\n  enable: true\n  stack: system\n  auto-route: true" },
    { id: "hosts", doc: DOC + "dns/",
      sample: "hosts:\n  router.lan: 192.168.1.1" },
    { id: "ntp", doc: DOC + "ntp/",
      sample: "ntp:\n  enable: true\n  server: time.apple.com\n  port: 123" },
    { id: "proxies", doc: DOC + "proxies/",
      sample: "proxies:\n  - name: my-node\n    type: ss\n    server: 1.2.3.4\n    port: 8388\n    cipher: aes-256-gcm\n    password: \"pwd\"" },
    { id: "proxy-groups", doc: DOC + "proxy-groups/",
      sample: "proxy-groups:\n  - name: PROXY\n    type: select\n    proxies:\n      - DIRECT" },
    { id: "proxy-providers", doc: DOC + "proxy-providers/",
      sample: "proxy-providers:\n  my-sub:\n    type: http\n    url: \"https://example.com/sub\"\n    path: ./proxy-providers/my-sub.yaml\n    interval: 3600\n    health-check:\n      enable: true\n      url: https://www.gstatic.com/generate_204\n      interval: 300" },
    { id: "rules", doc: DOC + "rules/",
      sample: "rules:\n  - GEOIP,private,DIRECT,no-resolve\n  - MATCH,PROXY" },
    { id: "rule-providers", doc: DOC + "rule-providers/",
      sample: "rule-providers:\n  ru-bundle:\n    type: http\n    behavior: domain\n    format: mrs\n    url: \"https://example.com/ru.mrs\"\n    path: ./provider-rules/ru-bundle.mrs\n    interval: 86400" },
    { id: "sub-rules", doc: DOC + "sub-rule/",
      sample: "sub-rules:\n  my-group:\n    - DOMAIN-SUFFIX,example.com,DIRECT" },
    { id: "listeners", doc: DOC + "inbound/",
      sample: "listeners:\n  - name: http-in\n    type: http\n    port: 8080\n    listen: 0.0.0.0" },
    { id: "profile", doc: DOC + "general/",
      sample: "profile:\n  store-selected: true\n  store-fake-ip: true" },
    { id: "experimental", doc: DOC + "experimental/",
      sample: "experimental:\n  quic-go-disable-gso: true" },
    { id: "tunnels", doc: DOC + "tunnels/",
      sample: "tunnels:\n  - tcp/udp,127.0.0.1:6553,8.8.8.8:53,PROXY" },
  ];
  const BLOCK_KEYS = SECTIONS.filter((s) => s.id !== "general").map((s) => s.id);
  const secOf = (id) => SECTIONS.find((x) => x.id === id);
  const secLabel = (id) => (secOf(id) ? t("sec." + id) : id);
  const secSample = (id) => { const s = secOf(id); return (s && s.sample) ? s.sample : id + ":"; };
  const secNote = (id) => (secOf(id) ? t("sec." + id + ".note") : "");
  const secDocUrl = (id) => { const s = secOf(id); return i18n.docBase() + (s ? s.doc : DOC); };
  const resTitle = (v) => t(RES[v].title);

  const isRes = (v) => Object.prototype.hasOwnProperty.call(RES, v);

  /* ── gutter ─────────────────────────────────────────────── */
  function renderGutter() {
    const n = code.value.split("\n").length;
    let out = "";
    for (let i = 1; i <= n; i++) out += i + "\n";
    gutter.textContent = out;
    paintHL();
  }
  const syncScroll = () => {
    gutter.scrollTop = code.scrollTop;
    if (hl) { hl.scrollTop = code.scrollTop; hl.scrollLeft = code.scrollLeft; }
  };

  code.addEventListener("keydown", (e) => {
    const ctrl = e.ctrlKey || e.metaKey;
    if (e.key === "Tab") {
      e.preventDefault();
      if (e.shiftKey) outdentLines();
      else if (multiLineSel()) indentLines();
      else document.execCommand("insertText", false, "  ");
    } else if (e.key === "Enter" && !ctrl && !e.shiftKey && !e.altKey) {
      // auto-indent: keep the line's indent; after "key:" in YAML add a level
      const v = code.value, p = code.selectionStart;
      if (p !== code.selectionEnd) return;             // there is a selection: default behavior
      const ls = v.lastIndexOf("\n", p - 1) + 1;
      const line = v.slice(ls, p);
      let indent = (line.match(/^[ \t]*/) || [""])[0];
      const body = line.slice(indent.length);
      // in YAML after "key:" (no value) go one level deeper
      if (currentLang() === "yaml" && body !== "" && /:\s*$/.test(body)) indent += "  ";
      e.preventDefault();
      document.execCommand("insertText", false, "\n" + indent);
    } else if (ctrl && e.key === "/") { e.preventDefault(); toggleComment(); }
    else if (ctrl && e.key === "]") { e.preventDefault(); indentLines(); }
    else if (ctrl && e.key === "[") { e.preventDefault(); outdentLines(); }
  });
  /* ── editor: indent and comment ─────────────────────────── */
  const multiLineSel = () =>
    code.value.slice(code.selectionStart, code.selectionEnd).indexOf("\n") >= 0;
  function selLineRange() {
    const v = code.value, s = code.selectionStart;
    let e = code.selectionEnd;
    if (e > s && v[e - 1] === "\n") e--;                 // selection ends at a line start: skip that line
    const ls = v.lastIndexOf("\n", s - 1) + 1;
    let le = v.indexOf("\n", e); if (le === -1) le = v.length;
    return { ls, le };
  }
  function editLines(fn) {
    const v = code.value;
    const { ls, le } = selLineRange();
    const out = fn(v.slice(ls, le).split("\n")).join("\n");
    code.setSelectionRange(ls, le);
    document.execCommand("insertText", false, out);      // keeps undo and fires input
    code.setSelectionRange(ls, ls + out.length);
  }
  const indentLines = () => editLines((ls) => ls.map((l) => (l === "" ? l : "  " + l)));
  const outdentLines = () => editLines((ls) => ls.map((l) => l.replace(/^( {1,2}|\t)/, "")));
  function toggleComment() {
    editLines((ls) => {
      const ne = ls.filter((l) => l.trim() !== "");
      const allCom = ne.length > 0 && ne.every((l) => /^\s*#/.test(l));
      return allCom
        ? ls.map((l) => l.replace(/^(\s*)#\s?/, "$1"))
        : ls.map((l) => (l.trim() === "" ? l : l.replace(/^(\s*)/, "$1# ")));
    });
  }
  code.addEventListener("input", () => {
    edits++; setDirty(true); renderGutter();
    if (view === "yaml") {
      cfgKnown = true;
      if (cfgSel === null) cfgFull = code.value;
      else if (cfgSel === "general") cfgFull = rebuildFromGeneral(code.value);
      else cfgFull = spliceSection(code.value);
      refreshSectionPresence();
    }
  });
  code.addEventListener("scroll", syncScroll);

  /* ── console + toast ────────────────────────────────────── */
  function setConsole(title, text, kind) {
    // real output from now on: i18n.apply must no longer reset it to "Loading…"
    consoleTitle.removeAttribute("data-i18n"); consoleBody.removeAttribute("data-i18n");
    consoleTitle.textContent = title;
    consoleBody.textContent = text || "—";
    consoleBody.className = "output-body " + (kind || "muted");
  }
  function showToast(text, kind) { ui.toast(text, kind); }
  function setBusy(b) {
    busy = b;
    document.querySelectorAll(".tabbar-actions .btn, .explorer .ibtn, .tool-card .btn")
      .forEach((el) => (el.disabled = b));
    if (!b) syncBinButtons();   // unlocking must not enable "Save" for a .mrs
  }
  function syncBinButtons() {          // nothing to validate or save for a .mrs
    $("prvCheckBtn").disabled = binMode;
    $("prvSaveBtn").disabled = binMode;
  }
  // the session expired or is missing: index.cgi will show the login page
  function gotoLogin() { location.replace("/"); }
  function authCheck(r) { if (r.status === 401) { gotoLogin(); throw new Error(t("err.needLogin")); } return r; }
  async function jsonFetch(url, opts) {
    const r = authCheck(await fetch(url, Object.assign({ cache: "no-store" }, opts)));
    const body = await r.text();
    let j;
    try { j = JSON.parse(body); }
    catch {
      throw new Error(t("err.notJson", { status: r.status })
        + body.replace(/<[^>]*>/g, " ").trim().slice(0, 120));
    }
    if (j && j.auth === false) { gotoLogin(); throw new Error(t("err.needLogin")); }
    return j;
  }
  const txtPost = (body) => ({ method: "POST", headers: { "Content-Type": "text/plain" }, body });

  /* ── status badge ───────────────────────────────────────── */
  // flags from /cgi-bin/status (it reads the real /etc/httpd.conf)
  function renderAuthWarn(j) {
    const bar = $("authWarn");
    if (j && j.authOff) {
      bar.className = "authwarn";
      bar.textContent = t("warn.authOff");
      bar.hidden = false;
    } else if (j && j.authDefault) {
      bar.className = "authwarn warn";
      bar.textContent = t("warn.authDefault");
      bar.hidden = false;
    } else bar.hidden = true;
  }

  async function refreshStatus() {
    try {
      const j = await jsonFetch("/cgi-bin/status");
      renderAuthWarn(j);
      $("statusDot").className = "dot " + (j.running ? "up" : "down");
      $("statusText").textContent = t(j.running ? "status.up" : "status.down");
      $("status").title = t(j.running ? "status.up" : "status.down")
        + (j.version ? " · " + j.version : "") + (j.apiPort ? " · api :" + j.apiPort : "");
      // only the version number in the status line, the full `mihomo -v` in the tooltip
      const vm = (j.version || "").match(/v\d+(?:\.\d+)+/);
      $("version").textContent = vm ? vm[0] : (j.version || "—");
      $("version").title = j.version || "";
      const ap = $("apiPort"); ap.textContent = j.apiPort ? "api :" + j.apiPort : ""; ap.hidden = !j.apiPort;
      $("sbUser").textContent = j.user || "—";
      $("logoutBtn").hidden = !!j.authOff;
      $("logoutBtn").title = t("nav.logoutTitleUser", { user: j.user || "—" });
      // link to the mihomo dashboard (external-ui): same host, the core's API port
      const dash = $("mihomoUi");
      if (j.running && j.ui && j.apiPort) {
        dash.href = location.protocol + "//" + location.hostname + ":" + j.apiPort + "/ui/";
        dash.hidden = false;
      } else dash.hidden = true;
    } catch {
      $("statusDot").className = "dot down";
      $("statusText").textContent = t("status.noconn");
      $("status").title = t("login.noconn");
      $("mihomoUi").hidden = true;
    }
  }
  async function logout() {
    try { await fetch("/cgi-bin/logout", { method: "POST", cache: "no-store" }); } catch { /* ignore */ }
    gotoLogin();
  }

  /* ════════════════ YAML view ════════════════ */
  async function loadConfig() {
    const seq = ++opened, before = edits;
    try {
      const r = authCheck(await fetch("/cgi-bin/get-config", { cache: "no-store" }));
      const body = await r.text();
      // if the CGI didn't run (no +x, served as static), this is the script text
      // or an error page; don't let that into the editor
      if (!r.ok) throw new Error(t("err.http", { what: "get-config", status: r.status }));
      if (/^#!\s*\/|^<(!doctype|html)/i.test(body.trim())) throw new Error(t("err.notYaml"));
      if (seq !== opened || before !== edits) return;
      // normalize the tail: one final newline, no trailing blank lines
      cfgFull = body.replace(/[ \t\r\n]+$/, "") + "\n";
      cfgKnown = true;
      setDirty(false);
      buildSectionList();
      if (cfgSel !== null && sectionPresent(cfgSel)) selectSection(cfgSel);
      else selectWhole();
      setConsole(t("out.title"), t("cfg.loaded"), "muted");
    } catch (e) { if (seq === opened) setConsole(t("title.error"), t("cfg.loadFail") + e, "err"); }
  }

  // top-level keys (column 0) with their blocks. Leading blank lines and
  // comments IN COLUMN 0 attach to the next key. Indented lines (including
  // commented-out `  # …`) are content of the previous block and stay
  // with it.
  function topEntries(text) {
    const lines = text.split("\n");
    const off = []; let o = 0;
    for (const l of lines) { off.push(o); o += l.length + 1; }
    const entries = [];
    for (let i = 0; i < lines.length; i++) {
      const m = lines[i].match(/^([A-Za-z0-9_-]+):/);
      if (!m) continue;
      let s = i;
      while (s - 1 >= 0 && (lines[s - 1].trim() === "" || lines[s - 1].charAt(0) === "#")) s--;
      entries.push({ key: m[1], start: off[s] });
    }
    for (let j = 0; j < entries.length; j++)
      entries[j].end = (j + 1 < entries.length) ? entries[j + 1].start : text.length;
    return entries;
  }
  const sliceTrim = (e) => cfgFull.slice(e.start, e.end).replace(/^\n+/, "").replace(/\n+$/, "");
  // {start,end} of a block section (one top-level key), or null if absent
  function blockRange(id) {
    const e = topEntries(cfgFull).find((x) => x.key === id);
    return e ? { start: e.start, end: e.end } : null;
  }
  // "General" = ALL top-level keys that don't belong to other tabs
  // (even scattered across the file); their texts are gathered together.
  const generalEntries = () => topEntries(cfgFull).filter((e) => !BLOCK_KEYS.includes(e.key));
  const generalText = () => generalEntries().map(sliceTrim).filter(Boolean).join("\n");
  const sectionPresent = (id) =>
    id === "general" ? generalEntries().length > 0 : blockRange(id) !== null;
  // rebuild the master text from the edited "General": common scalars on
  // top, then block sections in their previous order, one blank line between.
  function rebuildFromGeneral(body) {
    const blocks = topEntries(cfgFull).filter((e) => BLOCK_KEYS.includes(e.key)).map(sliceTrim);
    const parts = [];
    const g = body.replace(/^\n+/, "").replace(/\n+$/, "");
    if (g) parts.push(g);
    blocks.forEach((b) => { if (b) parts.push(b); });
    return parts.join("\n\n") + "\n";
  }

  function buildSectionList() {
    const ul = $("filesList"); ul.innerHTML = "";
    const whole = document.createElement("li");
    whole.className = "file-item sec-whole" + (cfgSel === null ? " sel" : "");
    whole.dataset.sec = "whole";
    whole.innerHTML = '<span class="file-name"></span>';
    whole.querySelector(".file-name").textContent = t("ex.whole");
    whole.addEventListener("click", selectWhole);
    ul.appendChild(whole);
    const sep = document.createElement("li"); sep.className = "files-sep"; ul.appendChild(sep);
    SECTIONS.forEach((s) => {
      const present = sectionPresent(s.id);
      const li = document.createElement("li");
      li.className = "file-item" + (present ? "" : " absent") + (cfgSel === s.id ? " sel" : "");
      li.dataset.sec = s.id;
      li.innerHTML = '<span class="file-name"></span><span class="file-tag"></span>';
      li.querySelector(".file-name").textContent = secLabel(s.id);
      li.querySelector(".file-tag").textContent = present ? "" : t("ex.empty");
      li.addEventListener("click", () => selectSection(s.id));
      ul.appendChild(li);
    });
  }
  // update the "empty" tags on the left without rebuilding the list (runs on every input)
  function refreshSectionPresence() {
    document.querySelectorAll("#filesList .file-item[data-sec]").forEach((li) => {
      const id = li.dataset.sec;
      if (id === "whole") return;
      const present = sectionPresent(id);
      li.classList.toggle("absent", !present);
      li.querySelector(".file-tag").textContent = present ? "" : t("ex.empty");
    });
  }
  function markYamlSel() {
    const cur = cfgSel === null ? "whole" : cfgSel;
    document.querySelectorAll("#filesList .file-item")
      .forEach((li) => li.classList.toggle("sel", li.dataset.sec === cur));
  }
  // cheat line above the editor: a note + a link to the mihomo docs
  function renderSecDoc(id) {
    const bar = $("secDoc");
    if (!bar) return;
    if (id === null) {
      $("secDocNote").textContent = t("doc.whole");
      $("secDocLink").href = i18n.docBase();
    } else {
      $("secDocNote").textContent = secNote(id);
      $("secDocLink").href = secDocUrl(id);
    }
    bar.hidden = false;
  }
  function selectWhole() {
    cfgSel = null;
    code.placeholder = "";
    code.value = cfgFull; renderGutter();
    $("cfgPath").textContent = "config.yaml";
    renderSecDoc(null);
    markYamlSel();
  }
  const placeholderFor = (id) => t("sec.placeholder", { name: secLabel(id) }) + secSample(id);
  function selectSection(id) {
    cfgSel = id;
    code.placeholder = "";
    if (id === "general") {
      // "General" is assembled from all non-block keys; splicing is rebuildFromGeneral
      const gt = generalText();
      code.value = gt;
      if (!gt) code.placeholder = placeholderFor(id);
    } else {
      const r = blockRange(id);
      if (r) {
        secBefore = cfgFull.slice(0, r.start);
        secAfter = cfgFull.slice(r.end);
        // don't show the leading blank separator line (it is in the model, not the view)
        code.value = cfgFull.slice(r.start, r.end).replace(/^\n+/, "");
      } else {
        // section is absent: empty, input will be appended to the end of the config
        secBefore = cfgFull.endsWith("\n") ? cfgFull : cfgFull + "\n";
        secAfter = "";
        code.value = "";
        code.placeholder = placeholderFor(id);
      }
    }
    renderGutter();
    $("cfgPath").textContent = "config.yaml › " + secLabel(id);
    renderSecDoc(id);
    markYamlSel();
  }
  // splice the edited slice back into the master text, normalizing the
  // borders: exactly one blank line between sections, one \n at the end. This
  // keeps an edit of the last line from "eating" the separator and gluing
  // the section to its neighbor.
  function spliceSection(body) {
    const before = secBefore.replace(/\n+$/, "");
    const after = secAfter.replace(/^\n+/, "");
    const mid = body.replace(/^\n+/, "").replace(/\n+$/, "");
    const parts = [];
    if (before) parts.push(before);
    if (mid) parts.push(mid);
    if (after) parts.push(after);
    return parts.join("\n\n") + "\n";
  }

  async function validate() {
    if (busy) return;
    setBusy(true); setConsole(t("v.checking"), t("v.runT"), "muted");
    try {
      const j = await jsonFetch("/cgi-bin/validate", txtPost(cfgFull));
      if (j.ok) { setConsole(t("v.passed"), j.output || t("v.cfgValid"), "ok"); showToast(t("v.cfgValid"), "ok"); }
      else { setConsole(t("v.failed"), j.output || "unknown error", "err"); showToast(t("v.cfgInvalid"), "err"); }
    } catch (e) { setConsole(t("title.error"), String(e), "err"); }
    finally { setBusy(false); }
  }
  async function apply(force) {
    if (busy) return;
    const hard = force === true, before = edits;
    setBusy(true);
    setConsole(t("a.applying"), t(hard ? "a.fullRun" : "a.softRun"), "muted");
    try {
      const j = await jsonFetch("/cgi-bin/save-config?force=" + (hard ? "true" : "false"), txtPost(cfgFull));
      if (j.ok) {
        if (before === edits) {      // what was typed meanwhile is not saved
          if (view === "yaml") setDirty(false);
          else if (store.yaml) store.yaml.dirty = false;
        }
        if (j.stage === "restart") {
          // external-controller/secret changed -> the supervisor restarts the core
          setConsole(t("a.restartTitle"), j.output || t("a.restarting"), "ok");
          showToast(t("a.restartToast"), "ok");
          [3000, 6000, 9000].forEach((ms) => setTimeout(refreshStatus, ms));
        } else {
          setConsole(t("a.applied"), t(hard ? "a.fullDone" : "a.softDone"), "ok");
          showToast(t("a.toast"), "ok"); refreshStatus();
        }
      } else {
        const stage = t(j.stage === "apply" ? "a.reloadFail" : j.stage === "save" ? "f.notSaved" : "v.failed");
        setConsole(stage, j.output || "unknown error", "err"); showToast(stage, "err");
      }
    } catch (e) { setConsole(t("title.error"), String(e), "err"); }
    finally { setBusy(false); }
  }

  /* ════════════════ resource (file-manager) views ════════════════ */
  const res = () => RES[view];
  const qs = (extra) => "dir=" + encodeURIComponent(view) + (extra || "");

  async function loadFileList() {
    const from = view;
    let list = [];
    try { list = await jsonFetch("/cgi-bin/list-files?" + qs()); } catch { /* ignore */ }
    if (view !== from) return;
    fileMeta = {};
    list.forEach((it) => { fileMeta[it.file] = { size: it.size, enabled: it.enabled }; });
    const ul = $("filesList"); ul.innerHTML = "";
    if (!list.length) {
      const li = document.createElement("li");
      li.className = "files-empty"; li.textContent = t("ex.noFiles"); ul.appendChild(li);
    }
    list.forEach((it) => {
      const li = document.createElement("li");
      li.className = "file-item" + (it.enabled ? "" : " off") + (it.file === curFile ? " sel" : "");
      li.dataset.file = it.file;
      li.innerHTML = '<span class="file-dot"></span><span class="file-name"></span>'
        + '<span class="file-tag"></span>';
      li.querySelector(".file-name").textContent = it.name;
      li.querySelector(".file-tag").textContent = it.enabled ? "" : t("ex.off");
      li.addEventListener("click", () => openFile(it.file));
      ul.appendChild(li);
    });
  }
  function markSel() {
    document.querySelectorAll("#filesList .file-item")
      .forEach((li) => li.classList.toggle("sel", li.dataset.file === curFile));
  }

  function setBinMode(on, file) {      // editor <-> binary file panel
    binMode = on;
    $("editorWrap").hidden = on;
    $("binPane").hidden = !on;
    if (on) {
      const sz = (fileMeta[file] || {}).size;
      $("binName").textContent = file;
      $("binSize").textContent = sz != null ? fmtSize(sz) : t("bin.sizeUnknown");
    }
    syncBinButtons();
  }
  const fmtSize = (n) => n < 1024 ? n + " " + t("size.b")
    : n < 1024 * 1024 ? (n / 1024).toFixed(1) + " " + t("size.kib")
    : (n / 1048576).toFixed(2) + " " + t("size.mib");

  async function openFile(file) {
    if (dirty && curFile && curFile !== file &&
        !(await ui.confirm({ title: t("dirty.title"), text: t("dirty.openOther"), okText: t("btn.open"), danger: true }))) return;
    const seq = ++opened, before = edits, from = view;
    if (isBin(file)) {
      curFile = file; setDirty(false);
      setBinMode(true, file);
      $("cfgPath").textContent = res().dir + "/" + file;
      setResPath(file); markSel();
      setConsole(t("bin.title"), t("bin.console", { file }), "muted");
      return;
    }
    try {
      const r = authCheck(await fetch("/cgi-bin/get-file?" + qs("&name=" + encodeURIComponent(file)), { cache: "no-store" }));
      if (!r.ok) throw new Error(t("err.http", { what: "get-file", status: r.status }));
      const text = await r.text();
      if (seq !== opened || view !== from) return;
      if (before !== edits) { showToast(t("dirty.title"), "err"); return; }   // typed while it loaded
      setBinMode(false);
      code.value = text;
      curFile = file; setDirty(false); renderGutter();
      $("cfgPath").textContent = res().dir + "/" + file;
      setResPath(file);
      setConsole(t("f.title"), file, "muted"); markSel();
    } catch (e) { if (seq === opened) setConsole(t("title.error"), String(e), "err"); }
  }

  // The editor holds no text of a .mrs, only that of the file before it. The buttons
  // are off then, the keys are not.
  function editable(pickMsg) {
    if (busy || !isRes(view)) return false;
    if (!curFile) { showToast(t(pickMsg), "err"); return false; }
    if (binMode || isBin(curFile)) { showToast(t("f.mrsNoToast"), "err"); return false; }
    return true;
  }
  async function saveFile() {
    if (!editable("f.pickFirst")) return;
    const file = curFile, from = view, text = code.value, before = edits;
    setBusy(true);
    try {
      const j = await jsonFetch("/cgi-bin/save-file?" + qs("&name=" + encodeURIComponent(file)) + (text ? "" : "&empty=1"), txtPost(text));
      if (j.ok) {
        const here = view === from && curFile === file;
        if (here && before === edits) { setDirty(false); $("cfgPath").textContent = res().dir + "/" + file; }
        else if (!here && store[from] && store[from].curFile === file && before === edits) store[from].dirty = false;
        setConsole(t("f.saved"), file, "ok"); showToast(t("f.savedToast"), "ok");
        if (isRes(view)) loadFileList();
      }
      else { setConsole(t("title.error"), j.output || "unknown", "err"); showToast(t("f.notSaved"), "err"); }
    } catch (e) { setConsole(t("title.error"), String(e), "err"); }
    finally { setBusy(false); }
  }

  async function validateFile() {
    if (!editable("f.pick")) return;
    setBusy(true);
    setConsole(t("v.checking"), t(res().kind === "sh" ? "f.runSh" : "f.runMihomo"), "muted");
    try {
      const j = await jsonFetch("/cgi-bin/validate-file?" + qs("&name=" + encodeURIComponent(curFile)), txtPost(code.value));
      if (j.ok) { setConsole(t("v.passed"), j.output || "OK ✓", "ok"); showToast(t("v.passedToast"), "ok"); }
      else { setConsole(t("f.checkFailed"), j.output || "unknown error", "err"); showToast(t("f.notPassed"), "err"); }
    } catch (e) { setConsole(t("title.error"), String(e), "err"); }
    finally { setBusy(false); }
  }

  async function toggleFile() {
    if (busy || !curFile) { if (!curFile) showToast(t("f.pickScript"), "err"); return; }
    const from = view;
    setBusy(true);
    try {
      const j = await jsonFetch("/cgi-bin/toggle-file?" + qs("&name=" + encodeURIComponent(curFile)), { method: "POST" });
      if (j.ok) {
        if (view !== from) { delete store[from]; return; }     // it is read anew there
        opened++; curFile = j.file;
        setConsole(t("f.script"), t(j.enabled ? "f.enabledFile" : "f.disabledFile", { file: j.file }), "ok");
        showToast(t(j.enabled ? "f.enabled" : "f.disabled"), "ok");
        $("cfgPath").textContent = res().dir + "/" + j.file;
        loadFileList();
      } else { setConsole(t("title.error"), j.output || "unknown", "err"); showToast(t("title.error"), "err"); }
    } catch (e) { setConsole(t("title.error"), String(e), "err"); }
    finally { setBusy(false); }
  }

  async function deleteFile() {
    if (busy || !curFile) { if (!curFile) showToast(t("f.pickFile"), "err"); return; }
    if (!(await ui.confirm({ title: t("f.delTitle", { file: curFile }), text: t("f.delText"), okText: t("btn.delete"), danger: true }))) return;
    const from = view;
    setBusy(true);
    try {
      const j = await jsonFetch("/cgi-bin/delete-file?" + qs("&name=" + encodeURIComponent(curFile)), { method: "POST" });
      if (j.ok) {
        showToast(t("f.deleted"), "ok");
        if (view !== from) { delete store[from]; return; }
        opened++; setBinMode(false);
        curFile = null; code.value = ""; setDirty(false); renderGutter();
        $("cfgPath").textContent = t("f.noFile"); setResPath(null);
        setConsole(t("out.title"), t("f.deletedOut"), "muted"); loadFileList();
      } else { setConsole(t("title.error"), j.output || "unknown", "err"); }
    } catch (e) { setConsole(t("title.error"), String(e), "err"); }
    finally { setBusy(false); }
  }

  async function newFile() {
    const r = res();
    const name0 = await ui.prompt({ title: t("f.newTitle"), label: t("f.nameLabel"), value: r.newName, okText: t("btn.create"),
      validate: (v) => /^[A-Za-z0-9._-]+$/.test(v.trim()) ? "" : t("f.nameRule") });
    if (name0 === null) return;
    let name = name0.trim();
    if (isBin(name)) {
      setConsole(t("f.mrsNoTitle"), t("f.mrsNo"), "err");
      showToast(t("f.mrsNoToast"), "err");
      return;
    }
    if (r.kind === "sh" && !/\.sh$/.test(name)) name += ".sh";
    if (dirty && !(await ui.confirm({ title: t("dirty.title"), text: t("dirty.openOther"), okText: t("btn.create"), danger: true }))) return;
    opened++; setBinMode(false);
    curFile = name;
    code.value = r.tpl;
    setDirty(true); renderGutter();
    $("cfgPath").textContent = r.dir + "/" + name + t("f.unsaved");
    setResPath(name);
    setConsole(t("f.newTitle"), t("f.newOut"), "muted");
    code.focus();
  }
  // the path line to paste into the config (proxy-providers / provider-rules only)
  function setResPath(file) {
    const bar = $("resPath");
    if (isRes(view) && RES[view].kind === "prov" && file) {
      $("resPathText").textContent = "./" + RES[view].dir + "/" + file;
      bar.hidden = false;
    } else {
      bar.hidden = true;
    }
  }

  /* ════════════════ import / export ════════════════ */
  // Single files are handled entirely on the client, via the existing endpoints.

  function saveBlob(name, blob) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const saveText = (name, text, mime) =>
    saveBlob(name, new Blob([text], { type: (mime || "text/plain") + ";charset=utf-8" }));

  // one <input type="file"> for all imports: attach the handler before the click
  function pickFile(accept, onText, asBinary) {
    const inp = $("filePick");
    inp.accept = accept || "";
    inp.value = "";                       // otherwise picking the same file again does nothing
    inp.onchange = () => {
      const f = inp.files && inp.files[0];
      if (!f) return;
      const fr = new FileReader();
      fr.onload = () => onText(fr.result, f.name);
      fr.onerror = () => showToast(t("f.readFail"), "err");
      if (asBinary) fr.readAsArrayBuffer(f); else fr.readAsText(f);
    };
    inp.click();
  }

  // ── a single file ──
  function downloadCurrent() {
    if (view === "yaml") {
      // the editor may show a section slice; download the master text
      saveText("config.yaml", cfgFull, "text/yaml");
      showToast(t("dl.done", { file: "config.yaml" }), "ok");
      return;
    }
    if (!isRes(view)) { showToast(t("dl.nothing"), "err"); return; }
    if (!curFile) { showToast(t("dl.pickFirst"), "err"); return; }
    if (binMode || isBin(curFile)) { downloadBinary(curFile); return; }
    saveText(curFile, code.value);
    showToast(t("dl.done", { file: curFile }), "ok");
  }

  // as a blob: .text() would corrupt binary content
  async function downloadBinary(file) {
    setBusy(true);
    try {
      const r = authCheck(await fetch("/cgi-bin/get-file?" + qs("&name=" + encodeURIComponent(file)),
        { cache: "no-store" }));
      if (!r.ok) throw new Error("HTTP " + r.status);
      saveBlob(file, await r.blob());
      showToast(t("dl.done", { file }), "ok");
    } catch (e) { setConsole(t("title.error"), String(e), "err"); showToast(t("dl.fail"), "err"); }
    finally { setBusy(false); }
  }

  function uploadCurrent() {
    if (view === "yaml") {
      pickFile(".yaml,.yml,text/*", async (text) => {
        if (dirty && !(await ui.confirm({ title: t("dirty.title"), text: t("dirty.replace"), okText: t("btn.replace"), danger: true }))) return;
        opened++; edits++; cfgKnown = true;
        cfgFull = String(text).replace(/\r\n/g, "\n").replace(/[ \t\r\n]+$/, "") + "\n";
        setDirty(true);
        buildSectionList(); selectWhole();
        setConsole(t("up.loadedTitle"), t("up.cfgLoaded"), "muted");
        showToast(t("up.toast"), "ok");
      });
      return;
    }
    if (!isRes(view)) { showToast(t("up.nothing"), "err"); return; }
    // read as bytes: decode text ourselves, a .mrs stays as is
    pickFile("", async (buf, fname) => {
      const name = fname.trim();
      if (!nameOkFor(view, name)) {
        showToast(t("up.badName"), "err"); return;
      }
      if (isBin(name)) { await uploadBinary(name, buf); return; }
      if (dirty && !(await ui.confirm({ title: t("dirty.title"), text: t("dirty.replace"), okText: t("btn.replace"), danger: true }))) return;
      opened++; edits++; setBinMode(false);
      curFile = name;
      code.value = new TextDecoder().decode(buf).replace(/\r\n/g, "\n");
      setDirty(true); renderGutter(); setResPath(name); markSel();
      $("cfgPath").textContent = res().dir + "/" + name + t("f.unsaved");
      setConsole(t("up.loadedTitle"), t("up.fileLoaded", { file: name }), "muted");
      showToast(t("up.toast"), "ok");
    }, true);
  }

  // can't go into the editor, so it is written right away; there is no "Save" for it
  async function uploadBinary(name, buf) {
    if (!(await ui.confirm({ title: t("ub.title", { file: name }), text: t("ub.text", { size: fmtSize(buf.byteLength), dir: res().dir }), okText: t("ub.ok") }))) return;
    const from = view, before = opened;
    setBusy(true);
    try {
      const j = await jsonFetch("/cgi-bin/save-file?" + qs("&name=" + encodeURIComponent(name)), {
        method: "POST",
        headers: { "Content-Type": "application/octet-stream" },
        body: buf,
      });
      if (!j.ok) { setConsole(t("title.error"), j.output || "unknown", "err"); showToast(t("ub.fail"), "err"); return; }
      if (view === from) await loadFileList();
      // the editor holds another file's edits, or another file was opened meanwhile: it stays
      if (view !== from || dirty || opened !== before) { showToast(t("ub.toast"), "ok"); return; }
      opened++; curFile = name;
      setBinMode(true, name);
      $("cfgPath").textContent = res().dir + "/" + name;
      setResPath(name); markSel();
      setConsole(t("ub.doneTitle"), t("ub.done", { file: name, size: fmtSize(buf.byteLength) }), "ok");
      showToast(t("ub.toast"), "ok");
    } catch (e) { setConsole(t("title.error"), String(e), "err"); showToast(String(e), "err"); }
    finally { setBusy(false); }
  }

  // mirror of the server whitelist; the server still has the final say
  function nameOkFor(dirKey, name) {
    if (!isRes(dirKey)) return false;
    if (!/^[A-Za-z0-9._-]+$/.test(name) || name.charAt(0) === ".") return false;
    return RES[dirKey].kind === "sh"
      ? /\.sh(\.disabled)?$/.test(name)
      : /\.(yaml|yml|list|txt|mrs)$/.test(name);
  }

  // ── full backup ──
  const BK_DIRS = Object.keys(RES);
  const bkLog = (text) => { const el = $("backupLog"); if (el) el.value = text; };
  const stamp = () => new Date().toISOString().slice(0, 10);

  // in chunks: String.fromCharCode on a large array blows the stack
  function b64FromBuf(buf) {
    const b = new Uint8Array(buf);
    let s = "";
    for (let i = 0; i < b.length; i += 0x8000) {
      s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
    }
    return btoa(s);
  }
  function bufFromB64(s) {
    const bin = atob(s);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  // text as a string, .mrs and what is not UTF-8 as {encoding:"base64",data:…}.
  // Anything that can't be read stops it: a backup that lacks a file silently is worse
  // than none.
  async function exportJson() {
    setBusy(true); bkLog(t("bk.collecting"));
    const read = async (url, what, size) => {
      const r = authCheck(await fetch(url, { cache: "no-store" }));
      if (!r.ok) throw new Error(t("err.http", { what, status: r.status }));
      const buf = await r.arrayBuffer();
      if (size != null && buf.byteLength !== size) throw new Error(what + ": " + buf.byteLength + " / " + size);
      return buf;
    };
    const asText = (buf) => {
      try { return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(buf); } catch { return null; }
    };
    try {
      const files = {};
      let bin = 0;
      const cfg = asText(await read("/cgi-bin/get-config", "get-config"));
      if (cfg === null) throw new Error("config.yaml: UTF-8");
      files["config.yaml"] = cfg;
      for (const dir of BK_DIRS) {
        const list = await jsonFetch("/cgi-bin/list-files?dir=" + encodeURIComponent(dir));
        for (const it of list) {
          const path = dir + "/" + it.file;
          const buf = await read("/cgi-bin/get-file?dir=" + encodeURIComponent(dir)
            + "&name=" + encodeURIComponent(it.file), path, it.size);
          const text = isBin(it.file) ? null : asText(buf);
          if (text === null) { files[path] = { encoding: "base64", data: b64FromBuf(buf) }; bin++; }
          else files[path] = text;
        }
      }
      const bundle = {
        format: "mihomo-ros-backup", version: 2, created: new Date().toISOString(), files,
      };
      saveText("mihomo-ros-backup-" + stamp() + ".json",
        JSON.stringify(bundle, null, 2), "application/json");
      bkLog(t("bk.jsonDone", { n: Object.keys(files).length }) + (bin ? t("bk.jsonBin", { n: bin }) : ""));
      showToast(t("bk.jsonToast"), "ok");
    } catch (e) { bkLog(t("bk.errPrefix") + e); showToast(t("bk.jsonFail"), "err"); }
    finally { setBusy(false); }
  }

  // a restore re-reads everything, so what is typed and not saved goes too
  const restoreText = () => t("bk.overwrite")
    + (dirty || Object.values(store).some((s) => s && s.dirty) ? " " + t("rl.text") : "");

  async function importJson() {
    pickFile(".json,application/json", async (text) => {
      let bundle;
      try { bundle = JSON.parse(String(text)); }
      catch { bkLog(t("bk.notJson")); showToast(t("bk.notJsonToast"), "err"); return; }
      if (!bundle || bundle.format !== "mihomo-ros-backup" || !bundle.files) {
        bkLog(t("bk.notBundle")); showToast(t("bk.wrongFormat"), "err"); return;
      }
      const paths = Object.keys(bundle.files);
      if (!(await ui.confirm({ title: t("bk.restoreN", { n: paths.length }), text: restoreText(), okText: t("btn.restore"), danger: true }))) return;

      setBusy(true);
      const lines = [];
      let written = 0, skipped = 0;
      try {
        // config.yaml last: save-config applies it on top of the new providers
        for (const p of paths.filter((x) => x !== "config.yaml")) {
          const i = p.indexOf("/");
          const dir = i < 0 ? "" : p.slice(0, i);
          const name = i < 0 ? p : p.slice(i + 1);
          if (!nameOkFor(dir, name)) { skipped++; lines.push(t("bk.skipWl", { p })); continue; }
          const v = bundle.files[p];
          let opts;
          if (v && typeof v === "object" && v.encoding === "base64") {
            opts = { method: "POST", headers: { "Content-Type": "application/octet-stream" },
                     body: bufFromB64(v.data) };
          } else if (typeof v === "string") {
            opts = txtPost(v);
          } else {
            skipped++; lines.push(t("bk.skipBad", { p })); continue;
          }
          const j = await jsonFetch("/cgi-bin/save-file?dir=" + encodeURIComponent(dir)
            + "&name=" + encodeURIComponent(name) + (v === "" ? "&empty=1" : ""), opts);
          if (j.ok) { written++; } else { skipped++; lines.push(t("bk.notWritten", { p, msg: j.output || "?" })); }
        }
        if (typeof bundle.files["config.yaml"] === "string") {
          const j = await jsonFetch("/cgi-bin/save-config?force=false", txtPost(bundle.files["config.yaml"]));
          if (j.ok) { written++; lines.push(t("bk.cfgRestored", { stage: j.stage })); }
          else { skipped++; lines.push(t("bk.cfgNot", { msg: j.output || "?" })); }
        }
        bkLog(t("bk.summary", { w: written, s: skipped })
          + (lines.length ? "\n" + lines.join("\n") : ""));
        showToast(t("bk.importDone"), skipped ? "err" : "ok");
      } catch (e) { bkLog(t("bk.errPrefix") + e); showToast(String(e), "err"); }
      finally { setBusy(false); await reloadData(); }
    });
  }

  async function exportTar() {
    setBusy(true); bkLog(t("bk.collectingTar"));
    try {
      const r = authCheck(await fetch("/cgi-bin/export-all", { method: "POST", cache: "no-store" }));
      if (!r.ok) throw new Error("HTTP " + r.status + " " + (await r.text()).trim());
      const blob = await r.blob();
      saveBlob("mihomo-ros-backup-" + stamp() + ".tar", blob);
      bkLog(t("bk.tarDone", { n: blob.size }));
      showToast(t("bk.tarToast"), "ok");
    } catch (e) { bkLog(t("bk.errPrefix") + e); showToast(t("bk.tarFail"), "err"); }
    finally { setBusy(false); }
  }

  async function importTar() {
    pickFile(".tar", async (buf) => {
      if (!(await ui.confirm({ title: t("bk.restoreTar"), text: restoreText(), okText: t("btn.restore"), danger: true }))) return;
      setBusy(true); bkLog(t("bk.unpacking"));
      try {
        const j = await jsonFetch("/cgi-bin/import-all", {
          method: "POST",
          headers: { "Content-Type": "application/octet-stream" },
          body: buf,
        });
        bkLog(j.output || t(j.ok ? "bk.done" : "t.error"));
        showToast(t(j.ok ? "bk.importDone" : "bk.importFail"), j.ok ? "ok" : "err");
      } catch (e) { bkLog(t("bk.errPrefix") + e); showToast(String(e), "err"); }
      finally { setBusy(false); await reloadData(); }
    }, true);
  }

  // re-read data without reloading the page; reset store, otherwise
  // switchView would bring back stale text
  async function reloadData() {
    Object.keys(store).forEach((k) => { delete store[k]; });
    setDirty(false);
    if (view === "yaml") {
      await loadConfig();
    } else if (isRes(view)) {
      opened++; setBinMode(false);
      curFile = null; code.value = ""; renderGutter();
      $("cfgPath").textContent = t("f.noFile"); setResPath(null);
      setConsole(t("out.title"), t("out.reread"), "muted");
      await loadFileList();
    }
    await refreshStatus();
  }

  /* ── action bar: icons only, or icons with labels ───────── */
  function setActExpanded(on) {
    document.body.classList.toggle("act-expanded", on);
    const b = $("actToggle");
    b.setAttribute("aria-expanded", String(on));
    b.title = t(on ? "nav.collapse" : "nav.expand");
    b.setAttribute("aria-label", b.title);
    paintHL();   // the editor width changed: recompute the scrollbar compensation
  }
  document.querySelector(".act").addEventListener("transitionend", (e) => { if (e.propertyName === "width") paintHL(); });

  /* ── view switching ─────────────────────────────────────── */
  function snapshot() {
    if (view === "yaml") { if (cfgKnown) store.yaml = { full: cfgFull, sel: cfgSel, dirty }; }
    else store[view] = { text: code.value, dirty, cfgPath: $("cfgPath").textContent, curFile };
  }
  function applyChrome(v) {
    const yaml = v === "yaml", tools = v === "tools";
    const kind = isRes(v) ? RES[v].kind : null;
    document.querySelectorAll(".act-btn[data-view]").forEach((b) => b.classList.toggle("active", b.dataset.view === v));
    $("actionsYaml").hidden = !yaml;
    $("actionsScript").hidden = kind !== "sh";
    $("actionsProvider").hidden = kind !== "prov";
    $("filesTools").hidden = tools;       // tools have no file operations
    $("newBtn").hidden = yaml;            // the config has no "new file"
    $("editorWrap").hidden = tools;       // tools have their own panel instead of the editor
    $("binPane").hidden = true;           // shown only when a .mrs is opened
    $("console").hidden = tools;
    $("toolsPane").hidden = !tools;
    $("resPath").hidden = true;           // the path line appears when a file is selected
    // info lines: for the config, per section (renderSecDoc);
    // for proxy-providers/provider-rules, a link to the docs; otherwise hidden
    const prov = kind === "prov";
    if (prov) {
      $("secDocNote").textContent = t("doc.prov");
      $("secDocLink").href = i18n.docBase() + RES[v].doc;
      $("secDoc").hidden = false;
    } else {
      $("secDoc").hidden = !yaml;          // yaml: renderSecDoc sets the content
    }
    $("filesTitle").textContent = yaml ? t("ex.sections") : tools ? t("nav.tools") : resTitle(v);
    $("filesSub").textContent = yaml ? "config.yaml" : (tools || RES[v].title === RES[v].dir) ? "" : RES[v].dir + "/";
    if (yaml) $("filesHint").textContent = t("ex.sectionsHint");
    else $("filesHint").innerHTML = tools ? "" : t(RES[v].hint);   // our own string from i18n
    if (tools) $("cfgPath").textContent = t("nav.tools");
    $("consoleHint").textContent = t(yaml ? "kb.yaml" : "kb.file") + t("kb.common");
  }
  function switchView(v) {
    if (v === view) return;
    snapshot();
    view = v; opened++;
    binMode = false;
    applyChrome(v);
    syncBinButtons();

    const yaml = v === "yaml";
    const tools = v === "tools";
    const s = store[v];
    if (yaml) {
      if (s) {
        cfgFull = s.full; cfgSel = s.sel; setDirty(s.dirty);
        buildSectionList();
        (cfgSel !== null && sectionPresent(cfgSel)) ? selectSection(cfgSel) : selectWhole();
        setConsole(t("out.title"), t("out.yaml"), "muted");
        refreshStatus();
      } else { cfgSel = null; loadConfig(); refreshStatus(); }
    } else if (tools) {
      buildToolsList();
      selectTool(curTool);
    } else if (s) {
      code.value = s.text; setDirty(s.dirty); curFile = s.curFile || null;
      $("cfgPath").textContent = s.cfgPath || "";
      renderGutter(); setResPath(curFile);
      // list before setBinMode: the size comes from fileMeta
      loadFileList().then(() => { if (isBin(curFile)) setBinMode(true, curFile); });
    } else {
      setDirty(false); curFile = null; $("cfgPath").textContent = t("f.noFile");
      code.value = ""; renderGutter(); setResPath(null);
      setConsole(t("out.title"), t("out.pickFile"), "muted");
      loadFileList();
    }
  }

  /* ════════════════ tools view ════════════════ */
  const TOOLS = [
    { id: "hash", label: "tool.hash", card: "toolHash" },
    { id: "awg", label: "AWG → YAML", card: "toolAwg" },
    { id: "toml", label: "TOML → YAML", card: "toolToml" },
    { id: "openvpn", label: "OpenVPN → YAML", card: "toolOpenvpn" },
    { id: "backup", label: "tool.backup", card: "toolBackup" },
  ];
  let curTool = "hash";
  function buildToolsList() {
    const ul = $("filesList"); ul.innerHTML = "";
    TOOLS.forEach((tl) => {
      const li = document.createElement("li");
      li.className = "file-item" + (tl.id === curTool ? " sel" : "");
      li.dataset.tool = tl.id;
      li.innerHTML = '<span class="file-name"></span>';
      li.querySelector(".file-name").textContent = t(tl.label);
      li.addEventListener("click", () => selectTool(tl.id));
      ul.appendChild(li);
    });
  }
  function selectTool(id) {
    curTool = id;
    TOOLS.forEach((tl) => { $(tl.card).hidden = (tl.id !== id); });
    document.querySelectorAll("#filesList .file-item")
      .forEach((li) => li.classList.toggle("sel", li.dataset.tool === id));
  }
  async function genHash() {
    const pwd = $("hashPwd").value;
    if (!pwd) { showToast(t("hash.enter"), "err"); return; }
    setBusy(true);
    try {
      const j = await jsonFetch("/cgi-bin/gen-hash", txtPost(pwd));
      if (j.ok) { $("hashOut").value = j.hash; showToast(t("hash.ready"), "ok"); }
      else { showToast(j.output || t("t.error"), "err"); }
    } catch (e) { showToast(String(e), "err"); }
    finally { setBusy(false); }
  }
  // config converters (AWG / TrustTunnel toml / OpenVPN) -> proxies YAML
  async function runConvert(kind, inId, outId, btnId) {
    const body = $(inId).value.trim();
    if (!body) { showToast(t("conv.paste"), "err"); return; }
    const btn = $(btnId); if (btn) btn.disabled = true;
    try {
      const j = await jsonFetch("/cgi-bin/convert?kind=" + encodeURIComponent(kind), txtPost(body));
      if (j.ok) { $(outId).value = j.output; showToast(t("t.done"), "ok"); }
      else { $(outId).value = ""; showToast(j.output || t("conv.notRecognized"), "err"); }
    } catch (e) { showToast(String(e), "err"); }
    finally { if (btn) btn.disabled = false; }
  }
  function copyField(id) {
    const el = $(id); if (!el || !el.value) return;
    ui.copy(el.value).then(() => showToast(t("t.copied"), "ok"));
  }

  /* ── bindings ───────────────────────────────────────────── */
  document.querySelectorAll(".act-btn[data-view]").forEach((b) =>
    b.addEventListener("click", () => switchView(b.dataset.view)));

  $("validateBtn").addEventListener("click", validate);
  $("applyBtn").addEventListener("click", () => apply(false));
  async function applyFull() {
    if (!(await ui.confirm({ title: t("af.title"), text: t("af.text"), okText: t("af.ok"), danger: true }))) return;
    apply(true);
  }
  $("applyMenuBtn").addEventListener("click", (e) => {
    e.stopPropagation();
    ui.menu($("applyMenuBtn"), [
      { label: t("btn.apply"), hint: t("m.applyHint"), onSelect: () => apply(false) },
      { label: t("m.full"), hint: t("m.fullHint"), danger: true, onSelect: applyFull },
    ]);
  });
  $("reloadBtn").addEventListener("click", async () => {
    if (dirty && !(await ui.confirm({ title: t("rs.title"), text: t("rs.text"), okText: t("btn.reset"), danger: true }))) return;
    loadConfig();
  });
  $("logoutBtn").addEventListener("click", logout);
  $("actToggle").addEventListener("click", () =>
    setActExpanded(!document.body.classList.contains("act-expanded")));
  $("consoleToggle").addEventListener("click", () => {
    const c = $("console").classList.toggle("collapsed");
    $("consoleToggle").setAttribute("aria-expanded", String(!c));
  });

  // resource actions (both script & provider button groups call the same fns)
  const reload = async () => {
    if (!curFile) { loadFileList(); return; }
    if (dirty && !(await ui.confirm({ title: t("rl.title"), text: t("rl.text"), okText: t("btn.reread"), danger: true }))) return;
    openFile(curFile);
  };
  $("scrReloadBtn").addEventListener("click", reload);
  $("scrCheckBtn").addEventListener("click", validateFile);
  $("scrToggleBtn").addEventListener("click", toggleFile);
  $("scrDeleteBtn").addEventListener("click", deleteFile);
  $("scrSaveBtn").addEventListener("click", saveFile);
  $("prvReloadBtn").addEventListener("click", reload);
  $("prvCheckBtn").addEventListener("click", validateFile);
  $("prvDeleteBtn").addEventListener("click", deleteFile);
  $("prvSaveBtn").addEventListener("click", saveFile);
  $("newBtn").addEventListener("click", newFile);
  $("dlBtn").addEventListener("click", downloadCurrent);
  $("upBtn").addEventListener("click", uploadCurrent);
  $("tarExport").addEventListener("click", exportTar);
  $("tarImport").addEventListener("click", importTar);
  $("jsonExport").addEventListener("click", exportJson);
  $("jsonImport").addEventListener("click", importJson);
  $("resPathCopy").addEventListener("click", () => {
    const p = $("resPathText").textContent; if (!p) return;
    ui.copy(p).then(() => showToast(t("t.pathCopied"), "ok"));
  });
  $("hashGen").addEventListener("click", genHash);
  $("hashCopy").addEventListener("click", () => copyField("hashOut"));
  $("awgGen").addEventListener("click", () => runConvert("awg", "awgIn", "awgOut", "awgGen"));
  $("awgCopy").addEventListener("click", () => copyField("awgOut"));
  $("tomlGen").addEventListener("click", () => runConvert("toml", "tomlIn", "tomlOut", "tomlGen"));
  $("tomlCopy").addEventListener("click", () => copyField("tomlOut"));
  $("ovpnGen").addEventListener("click", () => runConvert("openvpn", "ovpnIn", "ovpnOut", "ovpnGen"));
  $("ovpnCopy").addEventListener("click", () => copyField("ovpnOut"));

  document.addEventListener("keydown", (e) => {
    if (!(e.ctrlKey || e.metaKey)) return;
    if (e.key === "s") { e.preventDefault(); view === "yaml" ? apply() : saveFile(); }
    else if (e.key === "Enter" && view !== "tools") { e.preventDefault(); view === "yaml" ? validate() : validateFile(); }
  });
  window.addEventListener("beforeunload", (e) => { if (dirty) { e.preventDefault(); e.returnValue = ""; } });
  window.addEventListener("resize", paintHL);   // recompute the scrollbar compensation

  /* ── panel language ────────────────────────────────────── */
  function renderLangBtn() {
    const cur = i18n.LANGS.find((l) => l.id === i18n.lang);
    $("langLabel").textContent = cur ? cur.label : i18n.lang;
  }
  $("langBtn").addEventListener("click", (e) => {
    e.stopPropagation();
    ui.menu($("langBtn"), i18n.LANGS.map((l) => ({
      label: l.label, hint: l.id === i18n.lang ? "✓" : "", onSelect: () => i18n.set(l.id),
    })));
  });
  // switching language without a reload: i18n.apply translates the static parts,
  // this redraws what app.js renders itself. Editor and output text stay as they are.
  i18n.onChange(() => {
    renderLangBtn();
    applyChrome(view);
    setActExpanded(document.body.classList.contains("act-expanded"));
    if (view === "yaml") {
      buildSectionList();
      $("cfgPath").textContent = cfgSel === null ? "config.yaml" : "config.yaml › " + secLabel(cfgSel);
      if (code.placeholder && cfgSel !== null) code.placeholder = placeholderFor(cfgSel);
      renderSecDoc(cfgSel);
    } else if (view === "tools") {
      buildToolsList();
    } else if (isRes(view)) {
      if (!curFile) $("cfgPath").textContent = t("f.noFile");
      else setResPath(curFile);
      if (binMode) setBinMode(true, curFile);
      loadFileList();
    }
    refreshStatus();
  });

  /* ── init ───────────────────────────────────────────────── */
  i18n.apply(document);
  renderLangBtn();
  setActExpanded(window.innerWidth >= 1100);   // on a wide screen labels are shown right away
  applyChrome("yaml");      // explorer with the config sections
  renderGutter();
  loadConfig();
  refreshStatus();
  setInterval(refreshStatus, 7000);
})();

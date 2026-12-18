/* ── i18n.js: panel languages (ru / en / zh) ────────────────────
   One table: key -> [ru, en, zh], so the translations don't drift apart.
   The choice is kept only in the `lang` cookie (the panel doesn't use localStorage);
   the CGI read it too, to answer in the same language. With no choice, the
   browser language is used, otherwise English.
   Static markup uses attributes:
     data-i18n        -> textContent
     data-i18n-html   -> innerHTML (only our own strings from this table)
     data-i18n-title / data-i18n-aria / data-i18n-ph -> title / aria-label / placeholder */
window.i18n = (function () {
  "use strict";
  const LANGS = [
    { id: "ru", label: "Русский", short: "RU" },
    { id: "en", label: "English", short: "EN" },
    { id: "zh", label: "中文", short: "中文" },
  ];
  const IDX = { ru: 0, en: 1, zh: 2 };

  const M = {
    /* ── common ── */
    "frame": ["mihomo-ros: страница не может быть открыта во фрейме", "mihomo-ros: this page can't be opened in a frame", "mihomo-ros：此页面不能在框架中打开"],
    "lang": ["Язык", "Language", "语言"],
    "t.error": ["ошибка", "error", "错误"],
    "t.done": ["Готово ✓", "Done ✓", "完成 ✓"],
    "t.copied": ["Скопировано", "Copied", "已复制"],
    "t.pathCopied": ["Путь скопирован", "Path copied", "路径已复制"],
    "title.error": ["Ошибка", "Error", "错误"],
    "out.title": ["Вывод", "Output", "输出"],
    "out.loading": ["Загрузка…", "Loading…", "加载中…"],
    "out.toggle": ["Свернуть или развернуть вывод", "Collapse or expand the output", "折叠或展开输出"],
    "out.toggleAria": ["Свернуть вывод", "Collapse output", "折叠输出"],
    "dlg.cancel": ["Отмена", "Cancel", "取消"],
    "btn.copy": ["Копировать", "Copy", "复制"],
    "btn.open": ["Открыть", "Open", "打开"],
    "btn.create": ["Создать", "Create", "创建"],
    "btn.replace": ["Заменить", "Replace", "替换"],
    "btn.restore": ["Восстановить", "Restore", "恢复"],
    "btn.reread": ["Перечитать", "Reload", "重新读取"],
    "size.b": ["Б", "B", "B"],
    "size.kib": ["КиБ", "KiB", "KiB"],
    "size.mib": ["МиБ", "MiB", "MiB"],

    /* ── login ── */
    "login.title": ["mihomo-ros · вход", "mihomo-ros · sign in", "mihomo-ros · 登录"],
    "login.btn": ["Войти", "Sign in", "登录"],
    "login.hint": ["<kbd>Enter</kbd> или кнопка «Войти» · <kbd>Tab</kbd> следующее поле",
      "<kbd>Enter</kbd> or the “Sign in” button · <kbd>Tab</kbd> next field",
      "<kbd>Enter</kbd> 或点击「登录」 · <kbd>Tab</kbd> 下一个输入框"],
    "login.wait": ["подождите {n} с", "wait {n} s", "请等待 {n} 秒"],
    "login.noconn": ["нет связи с панелью", "can't reach the panel", "无法连接面板"],

    /* ── action bar ── */
    "nav.aria": ["Разделы панели", "Panel sections", "面板导航"],
    "status.checking": ["проверка…", "checking…", "检查中…"],
    "status.up": ["ядро запущено", "core running", "内核运行中"],
    "status.down": ["ядро недоступно", "core unavailable", "内核不可用"],
    "status.noconn": ["нет связи", "offline", "无连接"],
    "nav.config": ["Конфиг", "Config", "配置"],
    "nav.configTitle": ["Конфиг: config.yaml", "Config: config.yaml", "配置：config.yaml"],
    "nav.pre": ["Pre-скрипты", "Pre-scripts", "前置脚本"],
    "nav.preTitle": ["Pre-скрипты: до старта mihomo", "Pre-scripts: run before mihomo starts", "前置脚本：在 mihomo 启动前执行"],
    "nav.post": ["Post-скрипты", "Post-scripts", "后置脚本"],
    "nav.postTitle": ["Post-скрипты: после старта mihomo", "Post-scripts: run after mihomo starts", "后置脚本：在 mihomo 启动后执行"],
    "nav.tools": ["Инструменты", "Tools", "工具"],
    "nav.docs": ["Документация", "Docs", "文档"],
    "nav.docsTitle": ["Документация mihomo", "mihomo documentation", "mihomo 文档"],
    "nav.dash": ["Дашборд mihomo", "mihomo dashboard", "mihomo 仪表盘"],
    "nav.dashTitle": ["Дашборд mihomo: внешний UI ядра", "mihomo dashboard: the core's external UI", "mihomo 仪表盘：内核的外部 UI"],
    "nav.logout": ["выйти", "log out", "退出"],
    "nav.logoutTitle": ["Выйти из панели", "Log out of the panel", "退出面板"],
    "nav.logoutTitleUser": ["Выйти из панели ({user})", "Log out of the panel ({user})", "退出面板（{user}）"],
    "nav.expand": ["Развернуть панель", "Expand the sidebar", "展开侧栏"],
    "nav.collapse": ["Свернуть панель", "Collapse the sidebar", "收起侧栏"],
    "nav.collapseLabel": ["Свернуть", "Collapse", "收起"],

    /* ── explorer ── */
    "ex.sections": ["Разделы", "Sections", "分区"],
    "ex.sectionsHint": ["разделы одного файла", "sections of one file", "同一文件的各个分区"],
    "ex.new": ["Создать файл", "New file", "新建文件"],
    "ex.download": ["Скачать открытый файл на диск", "Download the open file", "下载当前打开的文件"],
    "ex.downloadAria": ["Скачать", "Download", "下载"],
    "ex.upload": ["Взять файл с диска: текстовый откроется в редакторе, .mrs зальётся как есть",
      "Pick a file from disk: a text file opens in the editor, a .mrs is uploaded as is",
      "从磁盘选择文件：文本文件在编辑器中打开，.mrs 原样上传"],
    "ex.uploadAria": ["Загрузить", "Upload", "上传"],
    "ex.whole": ["Весь конфиг", "Whole config", "完整配置"],
    "ex.empty": ["пусто", "empty", "空"],
    "ex.off": ["выкл", "off", "停用"],
    "ex.noFiles": ["пусто · создай файл", "empty · create a file", "空 · 新建一个文件"],

    /* ── tab and buttons ── */
    "tab.dirty": ["Есть несохранённые изменения", "Unsaved changes", "有未保存的更改"],
    "btn.reset": ["Сбросить", "Reset", "重置"],
    "btn.resetYamlTitle": ["Перечитать config.yaml с диска, отменив несохранённые правки",
      "Reload config.yaml from disk, discarding unsaved edits", "从磁盘重新读取 config.yaml，放弃未保存的修改"],
    "btn.resetFileTitle": ["Перечитать с диска", "Reload from disk", "从磁盘重新读取"],
    "btn.check": ["Проверить", "Validate", "校验"],
    "btn.checkYamlTitle": ["Проверить конфиг через mihomo -t, ничего не сохраняя (Ctrl+Enter)",
      "Check the config with mihomo -t without saving anything (Ctrl+Enter)", "用 mihomo -t 校验配置，不保存任何内容（Ctrl+Enter）"],
    "btn.checkShTitle": ["Проверить синтаксис (sh -n)", "Check the syntax (sh -n)", "检查语法（sh -n）"],
    "btn.checkProvTitle": ["Проверить через mihomo", "Validate with mihomo", "使用 mihomo 校验"],
    "btn.apply": ["Применить", "Apply", "应用"],
    "btn.applyTitle": ["Проверить, сохранить и мягко применить без пересоздания портов и TUN (Ctrl+S)",
      "Validate, save and apply softly without recreating ports and TUN (Ctrl+S)", "校验、保存并软应用，不重建端口和 TUN（Ctrl+S）"],
    "btn.applyMenuTitle": ["Другие способы применить", "More ways to apply", "其他应用方式"],
    "btn.applyMenuAria": ["Меню применения", "Apply menu", "应用菜单"],
    "btn.toggle": ["Вкл/выкл", "On/off", "启用/停用"],
    "btn.toggleTitle": ["Включить или выключить скрипт", "Enable or disable the script", "启用或停用脚本"],
    "btn.delete": ["Удалить", "Delete", "删除"],
    "btn.save": ["Сохранить", "Save", "保存"],
    "res.pathLabel": ["Путь для конфига:", "Path for the config:", "配置中使用的路径："],

    /* ── .mrs ── */
    "bin.text": ["Скомпилированный набор правил mihomo (<code>.mrs</code>): двоичный файл, в редакторе его не показать. Доступны скачивание, замена файлом с диска и удаление.",
      "A compiled mihomo rule set (<code>.mrs</code>): a binary file that the editor can't show. You can download it, replace it with a file from disk, or delete it.",
      "已编译的 mihomo 规则集（<code>.mrs</code>）：二进制文件，无法在编辑器中显示。可以下载、用磁盘上的文件替换或删除。"],
    "bin.meta": ["Путь для конфига показан над этой панелью, его же кладите в <code>path:</code> у <code>rule-providers</code>.",
      "The path for the config is shown above this panel; put it into <code>path:</code> of <code>rule-providers</code>.",
      "配置中使用的路径显示在此面板上方，将其填入 <code>rule-providers</code> 的 <code>path:</code>。"],
    "bin.sizeUnknown": ["размер неизвестен", "size unknown", "大小未知"],
    "bin.title": ["Двоичный файл", "Binary file", "二进制文件"],
    "bin.console": ["{file} — редактирование недоступно, доступны скачивание, замена и удаление.",
      "{file} can't be edited; you can download, replace or delete it.",
      "{file} 无法编辑，可以下载、替换或删除。"],

    /* ── tools ── */
    "tool.hash": ["Хеш пароля", "Password hash", "密码哈希"],
    "tool.backup": ["Бэкап / восстановление", "Backup / restore", "备份 / 恢复"],
    "hash.title": ["Хеш пароля панели", "Panel password hash", "面板密码哈希"],
    "hash.text": ["Введите пароль — получите md5-хеш <code>$1$…</code> для переменной окружения <code>WEB_PASSWORD_HASH</code> контейнера.",
      "Enter a password to get an md5 hash <code>$1$…</code> for the container's <code>WEB_PASSWORD_HASH</code> environment variable.",
      "输入密码，得到用于容器环境变量 <code>WEB_PASSWORD_HASH</code> 的 md5 哈希 <code>$1$…</code>。"],
    "hash.pwd": ["Пароль", "Password", "密码"],
    "hash.ph": ["например: my-secret", "for example: my-secret", "例如：my-secret"],
    "hash.gen": ["Сгенерировать хеш", "Generate hash", "生成哈希"],
    "hash.out": ["Хеш (вставьте в <code>WEB_PASSWORD_HASH</code>)", "Hash (put it into <code>WEB_PASSWORD_HASH</code>)", "哈希（填入 <code>WEB_PASSWORD_HASH</code>）"],
    "hash.note": ["Логин задаётся в <code>WEB_USER</code> (по умолчанию <code>admin</code>). Старые имена <code>BASIC_AUTH_USER</code> и <code>BASIC_AUTH_HASH</code> тоже работают.",
      "The login is set in <code>WEB_USER</code> (default <code>admin</code>). The old names <code>BASIC_AUTH_USER</code> and <code>BASIC_AUTH_HASH</code> still work.",
      "用户名在 <code>WEB_USER</code> 中设置（默认 <code>admin</code>）。旧变量名 <code>BASIC_AUTH_USER</code> 和 <code>BASIC_AUTH_HASH</code> 仍然有效。"],
    "hash.enter": ["Введите пароль", "Enter a password", "请输入密码"],
    "hash.ready": ["Хеш готов ✓", "Hash ready ✓", "哈希已生成 ✓"],
    "conv.run": ["Конвертировать", "Convert", "转换"],
    "conv.out": ["YAML (вставьте в <code>proxies</code>)", "YAML (put it into <code>proxies</code>)", "YAML（填入 <code>proxies</code>）"],
    "conv.ph": ["результат…", "result…", "结果…"],
    "conv.paste": ["Вставьте конфиг", "Paste a config", "请粘贴配置"],
    "conv.notRecognized": ["не распознано", "not recognized", "无法识别"],
    "awg.text": ["Вставьте содержимое <code>.conf</code> (AmneziaWG или обычный WireGuard) — получите блок прокси <code>type: wireguard</code> для секции <code>proxies</code>.",
      "Paste the contents of a <code>.conf</code> (AmneziaWG or plain WireGuard) to get a <code>type: wireguard</code> proxy block for the <code>proxies</code> section.",
      "粘贴 <code>.conf</code> 的内容（AmneziaWG 或普通 WireGuard），得到用于 <code>proxies</code> 分区的 <code>type: wireguard</code> 代理块。"],
    "awg.src": ["Исходный <code>.conf</code>", "Source <code>.conf</code>", "源 <code>.conf</code>"],
    "toml.text": ["Вставьте TrustTunnel-конфиг <code>.toml</code> — получите блок прокси <code>type: trusttunnel</code> для секции <code>proxies</code>.",
      "Paste a TrustTunnel <code>.toml</code> config to get a <code>type: trusttunnel</code> proxy block for the <code>proxies</code> section.",
      "粘贴 TrustTunnel 的 <code>.toml</code> 配置，得到用于 <code>proxies</code> 分区的 <code>type: trusttunnel</code> 代理块。"],
    "toml.src": ["Исходный <code>.toml</code>", "Source <code>.toml</code>", "源 <code>.toml</code>"],
    "ovpn.text": ["Вставьте OpenVPN-конфиг (со встроенными блоками <code>&lt;ca&gt;</code>/<code>&lt;cert&gt;</code>/<code>&lt;key&gt;</code> или <code>auth-user-pass</code>) — получите блок прокси <code>type: openvpn</code>.",
      "Paste an OpenVPN config (with inline <code>&lt;ca&gt;</code>/<code>&lt;cert&gt;</code>/<code>&lt;key&gt;</code> blocks or <code>auth-user-pass</code>) to get a <code>type: openvpn</code> proxy block.",
      "粘贴 OpenVPN 配置（包含内联 <code>&lt;ca&gt;</code>/<code>&lt;cert&gt;</code>/<code>&lt;key&gt;</code> 块或 <code>auth-user-pass</code>），得到 <code>type: openvpn</code> 代理块。"],
    "ovpn.src": ["Исходный <code>.ovpn</code>", "Source <code>.ovpn</code>", "源 <code>.ovpn</code>"],

    /* ── backup ── */
    "bk.title": ["Бэкап и восстановление", "Backup and restore", "备份与恢复"],
    "bk.text": ["Выгружает и загружает всё сразу: <code>config.yaml</code>, pre/post-скрипты, <code>proxy-providers/</code>, <code>provider-rules/</code>.",
      "Exports and imports everything at once: <code>config.yaml</code>, pre/post scripts, <code>proxy-providers/</code>, <code>provider-rules/</code>.",
      "一次性导出和导入全部内容：<code>config.yaml</code>、前置/后置脚本、<code>proxy-providers/</code>、<code>provider-rules/</code>。"],
    "bk.warn": ["Бэкап содержит секреты открытым текстом: <code>secret</code> ядра, пароли и ключи прокси. Храните его так же аккуратно, как сам конфиг.",
      "The backup holds secrets in plain text: the core's <code>secret</code>, proxy passwords and keys. Keep it as carefully as the config itself.",
      "备份以明文包含机密信息：内核的 <code>secret</code>、代理密码和密钥。请像保管配置本身一样妥善保管。"],
    "bk.tarLabel": ["tar-архив — всё, включая бинарные <code>.mrs</code>", "tar archive: everything, binary <code>.mrs</code> included", "tar 归档：包含全部内容，包括二进制 <code>.mrs</code>"],
    "bk.tarExport": ["Скачать .tar", "Download .tar", "下载 .tar"],
    "bk.tarImport": ["Восстановить из .tar", "Restore from .tar", "从 .tar 恢复"],
    "bk.jsonLabel": ["JSON-бандл — один текстовый файл, удобно смотреть и править", "JSON bundle: one text file, easy to read and edit", "JSON 包：单个文本文件，便于查看和编辑"],
    "bk.jsonExport": ["Скачать .json", "Download .json", "下载 .json"],
    "bk.jsonImport": ["Восстановить из .json", "Restore from .json", "从 .json 恢复"],
    "bk.b64": ["Двоичные <code>.mrs</code> тоже входят — они лежат в бандле в base64.",
      "Binary <code>.mrs</code> files are included too, stored in the bundle as base64.",
      "二进制 <code>.mrs</code> 也会包含在内，以 base64 存放在包中。"],
    "bk.log": ["Журнал", "Log", "日志"],
    "bk.logPh": ["здесь появится результат…", "the result will appear here…", "结果将显示在这里…"],
    "bk.collecting": ["Собираю бандл…", "Building the bundle…", "正在打包…"],
    "bk.jsonDone": ["Готово. Файлов в бандле: {n}", "Done. Files in the bundle: {n}", "完成。包中文件数：{n}"],
    "bk.jsonBin": [" (из них двоичных .mrs в base64: {n})", " (binary .mrs as base64: {n})", "（其中 base64 编码的二进制 .mrs：{n}）"],
    "bk.jsonToast": ["Бандл скачан ✓", "Bundle downloaded ✓", "包已下载 ✓"],
    "bk.jsonFail": ["Не удалось собрать бандл", "Couldn't build the bundle", "打包失败"],
    "bk.errPrefix": ["Ошибка: ", "Error: ", "错误："],
    "bk.notJson": ["Это не JSON.", "This isn't JSON.", "这不是 JSON。"],
    "bk.notJsonToast": ["Не JSON", "Not JSON", "不是 JSON"],
    "bk.notBundle": ["Не похоже на бандл mihomo-ros (нет format/files).", "Doesn't look like a mihomo-ros bundle (no format/files).", "看起来不是 mihomo-ros 备份包（缺少 format/files）。"],
    "bk.wrongFormat": ["Не тот формат", "Wrong format", "格式不正确"],
    "bk.restoreN": ["Восстановить {n} файлов из бандла?", "Restore {n} files from the bundle?", "从包中恢复 {n} 个文件？"],
    "bk.overwrite": ["Файлы с такими же именами будут перезаписаны.", "Files with the same names will be overwritten.", "同名文件将被覆盖。"],
    "bk.skipWl": ["пропущен {p} (не проходит whitelist)", "skipped {p} (not on the whitelist)", "已跳过 {p}（不在白名单中）"],
    "bk.skipBad": ["пропущен {p} (непонятное содержимое)", "skipped {p} (unrecognized content)", "已跳过 {p}（内容无法识别）"],
    "bk.notWritten": ["не записан {p}: {msg}", "not written {p}: {msg}", "未写入 {p}：{msg}"],
    "bk.cfgRestored": ["config.yaml восстановлен ({stage})", "config.yaml restored ({stage})", "config.yaml 已恢复（{stage}）"],
    "bk.cfgNot": ["config.yaml НЕ применён: {msg}", "config.yaml NOT applied: {msg}", "config.yaml 未应用：{msg}"],
    "bk.summary": ["Восстановлено: {w}, пропущено: {s}", "Restored: {w}, skipped: {s}", "已恢复：{w}，已跳过：{s}"],
    "bk.importDone": ["Импорт завершён", "Import finished", "导入完成"],
    "bk.importFail": ["Импорт не удался", "Import failed", "导入失败"],
    "bk.collectingTar": ["Собираю архив…", "Building the archive…", "正在生成归档…"],
    "bk.tarDone": ["Готово. Размер архива: {n} байт.", "Done. Archive size: {n} bytes.", "完成。归档大小：{n} 字节。"],
    "bk.tarToast": ["Архив скачан ✓", "Archive downloaded ✓", "归档已下载 ✓"],
    "bk.tarFail": ["Не удалось собрать архив", "Couldn't build the archive", "生成归档失败"],
    "bk.restoreTar": ["Восстановить файлы из архива?", "Restore files from the archive?", "从归档恢复文件？"],
    "bk.unpacking": ["Распаковываю…", "Unpacking…", "正在解包…"],
    "bk.done": ["готово", "done", "完成"],

    /* ── config sections ── */
    "sec.general": ["Общие", "General", "常规"],
    "sec.general.note": ["Базовые настройки: порты, режим, лог, RESTful-API ядра (external-controller).", "Basic settings: ports, mode, log, the core's RESTful API (external-controller).", "基础设置：端口、模式、日志、内核 RESTful API（external-controller）。"],
    "sec.dns": ["DNS", "DNS", "DNS"],
    "sec.dns.note": ["Встроенный DNS-сервер: fake-ip, nameserver-политики, фильтры.", "Built-in DNS server: fake-ip, nameserver policies, filters.", "内置 DNS 服务器：fake-ip、nameserver 策略、过滤器。"],
    "sec.sniffer": ["Снифер", "Sniffer", "嗅探"],
    "sec.sniffer.note": ["Определение домена из TLS/HTTP/QUIC для маршрутизации по доменам.", "Detects the domain from TLS/HTTP/QUIC for domain-based routing.", "从 TLS/HTTP/QUIC 中识别域名，用于按域名分流。"],
    "sec.tun": ["TUN", "TUN", "TUN"],
    "sec.tun.note": ["TUN-интерфейс для прозрачного перехвата всего трафика.", "TUN interface for transparently capturing all traffic.", "TUN 接口，透明接管全部流量。"],
    "sec.hosts": ["Hosts", "Hosts", "Hosts"],
    "sec.hosts.note": ["Статические соответствия домен → IP (аналог /etc/hosts).", "Static domain → IP mappings (like /etc/hosts).", "静态域名 → IP 映射（类似 /etc/hosts）。"],
    "sec.ntp": ["NTP", "NTP", "NTP"],
    "sec.ntp.note": ["Встроенный NTP-клиент ядра.", "The core's built-in NTP client.", "内核内置的 NTP 客户端。"],
    "sec.proxies": ["Прокси", "Proxies", "代理"],
    "sec.proxies.note": ["Прокси-серверы, заданные вручную (ss, vmess, trojan, vless…).", "Proxy servers defined by hand (ss, vmess, trojan, vless…).", "手动定义的代理服务器（ss、vmess、trojan、vless…）。"],
    "sec.proxy-groups": ["Группы прокси", "Proxy groups", "代理组"],
    "sec.proxy-groups.note": ["Группы выбора/балансировки: select, url-test, fallback, load-balance.", "Selection/balancing groups: select, url-test, fallback, load-balance.", "选择/负载均衡组：select、url-test、fallback、load-balance。"],
    "sec.proxy-providers": ["Провайдеры прокси", "Proxy providers", "代理集合"],
    "sec.proxy-providers.note": ["Внешние подписки. Скачанные файлы кладутся в proxy-providers/.", "External subscriptions. Downloaded files go to proxy-providers/.", "外部订阅。下载的文件保存在 proxy-providers/。"],
    "sec.rules": ["Правила", "Rules", "规则"],
    "sec.rules.note": ["Правила маршрутизации сверху вниз; последним обычно MATCH.", "Routing rules, top to bottom; MATCH usually comes last.", "路由规则自上而下匹配；最后一条通常是 MATCH。"],
    "sec.rule-providers": ["Провайдеры правил", "Rule providers", "规则集合"],
    "sec.rule-providers.note": ["Внешние наборы правил (RULE-SET). Файлы — в provider-rules/.", "External rule sets (RULE-SET). Files live in provider-rules/.", "外部规则集（RULE-SET）。文件位于 provider-rules/。"],
    "sec.sub-rules": ["Sub-rules", "Sub-rules", "子规则"],
    "sec.sub-rules.note": ["Именованные подгруппы правил, вызываемые из rules через SUB-RULE.", "Named rule subgroups called from rules via SUB-RULE.", "命名的规则子组，在 rules 中通过 SUB-RULE 调用。"],
    "sec.listeners": ["Listeners", "Listeners", "入站监听"],
    "sec.listeners.note": ["Дополнительные входящие порты/протоколы (inbound).", "Extra inbound ports/protocols.", "额外的入站端口/协议（inbound）。"],
    "sec.profile": ["Profile", "Profile", "Profile"],
    "sec.profile.note": ["Сохранение выбранной ноды и fake-ip между перезапусками (cache.db).", "Keeps the selected node and fake-ip across restarts (cache.db).", "在重启之间保留所选节点和 fake-ip（cache.db）。"],
    "sec.experimental": ["Experimental", "Experimental", "实验性"],
    "sec.experimental.note": ["Экспериментальные опции ядра.", "Experimental core options.", "内核的实验性选项。"],
    "sec.tunnels": ["Tunnels", "Tunnels", "隧道"],
    "sec.tunnels.note": ["Статические туннели (port-forward): локальный порт → адрес через прокси.", "Static tunnels (port forward): local port → address through a proxy.", "静态隧道（端口转发）：本地端口 → 经代理到达的地址。"],
    "sec.placeholder": ["# раздел «{name}» пуст\n# чтобы заполнить, начните со строки:\n", "# section “{name}” is empty\n# to fill it, start with the line:\n", "# 分区「{name}」为空\n# 如需填写，请从以下这行开始：\n"],
    "doc.whole": ["Весь конфиг одним файлом. Слева — навигация по разделам.", "The whole config as one file. Navigate by section on the left.", "完整配置文件。左侧可按分区导航。"],
    "doc.prov": ["Какие файлы можно создавать и чем их наполнять — в документации mihomo.", "Which files you can create and what goes into them: see the mihomo docs.", "可以创建哪些文件以及如何填写，请参阅 mihomo 文档。"],

    /* ── file sections ── */
    "res.pre.hint": ["<code>/etc/mihomo/scripts/</code> · выполняются <b>до</b> старта mihomo · после правок нужен рестарт контейнера",
      "<code>/etc/mihomo/scripts/</code> · run <b>before</b> mihomo starts · restart the container after editing",
      "<code>/etc/mihomo/scripts/</code> · 在 mihomo 启动<b>前</b>执行 · 修改后需重启容器"],
    "res.post.hint": ["<code>/etc/mihomo/scripts-post/</code> · выполняются <b>после</b> старта mihomo · после правок нужен рестарт контейнера",
      "<code>/etc/mihomo/scripts-post/</code> · run <b>after</b> mihomo starts · restart the container after editing",
      "<code>/etc/mihomo/scripts-post/</code> · 在 mihomo 启动<b>后</b>执行 · 修改后需重启容器"],
    "res.pp.hint": ["<code>/etc/mihomo/proxy-providers/</code> · файлы провайдеров прокси",
      "<code>/etc/mihomo/proxy-providers/</code> · proxy provider files",
      "<code>/etc/mihomo/proxy-providers/</code> · 代理集合文件"],
    "res.pr.hint": ["<code>/etc/mihomo/provider-rules/</code> · файлы провайдеров правил · готовые <code>.mrs</code> — кнопкой «загрузить»",
      "<code>/etc/mihomo/provider-rules/</code> · rule provider files · upload ready-made <code>.mrs</code> with the “upload” button",
      "<code>/etc/mihomo/provider-rules/</code> · 规则集合文件 · 现成的 <code>.mrs</code> 请用「上传」按钮"],

    /* ── status and login ── */
    "err.needLogin": ["нужен вход", "login required", "需要登录"],
    "err.notJson": ["сервер вернул не JSON (HTTP {status}). Возможно, CGI без +x — перезапусти контейнер. ",
      "the server didn't return JSON (HTTP {status}). The CGI may lack +x; restart the container. ",
      "服务器返回的不是 JSON（HTTP {status}）。CGI 可能没有 +x 权限，请重启容器。"],
    "err.http": ["{what} вернул HTTP {status}", "{what} returned HTTP {status}", "{what} 返回 HTTP {status}"],
    "err.notYaml": ["вместо конфига пришёл не YAML (скрипт или страница ошибки) — похоже, CGI не исполняется: проверь +x и перезапусти контейнер",
      "got something other than YAML instead of the config (a script or an error page); the CGI seems not to run: check +x and restart the container",
      "收到的不是 YAML 配置（而是脚本或错误页面），CGI 似乎没有执行：请检查 +x 权限并重启容器"],
    "warn.authOff": ["Вход выключен (WEB_AUTH=off): любой в сети роутера может править конфиг и скрипты, которые выполняются от root.",
      "Login is off (WEB_AUTH=off): anyone on the router's network can edit the config and the scripts that run as root.",
      "登录已关闭（WEB_AUTH=off）：路由器网络中的任何人都能修改配置和以 root 运行的脚本。"],
    "warn.authDefault": ["Пароль панели по умолчанию (admin). Смените его: Инструменты → Хеш пароля, хеш в env WEB_PASSWORD_HASH, затем рестарт контейнера.",
      "The panel uses the default password (admin). Change it: Tools → Password hash, put the hash into env WEB_PASSWORD_HASH, then restart the container.",
      "面板正在使用默认密码（admin）。请修改：工具 → 密码哈希，将哈希填入环境变量 WEB_PASSWORD_HASH，然后重启容器。"],

    /* ── config: load, validate, apply ── */
    "cfg.loaded": ["Конфиг загружен. Слева — разделы одного файла.", "Config loaded. The sections of the file are on the left.", "配置已加载。左侧是该文件的各个分区。"],
    "cfg.loadFail": ["Не удалось загрузить конфиг: ", "Couldn't load the config: ", "加载配置失败："],
    "v.checking": ["Проверка…", "Validating…", "校验中…"],
    "v.runT": ["Запускаю mihomo -t (весь конфиг) …", "Running mihomo -t (whole config) …", "正在运行 mihomo -t（完整配置）…"],
    "v.passed": ["Проверка пройдена", "Validation passed", "校验通过"],
    "v.passedToast": ["Проверка пройдена ✓", "Validation passed ✓", "校验通过 ✓"],
    "v.cfgValid": ["Конфиг валиден ✓", "Config is valid ✓", "配置有效 ✓"],
    "v.failed": ["Ошибка валидации", "Validation error", "校验错误"],
    "v.cfgInvalid": ["Конфиг невалиден ✗", "Config is invalid ✗", "配置无效 ✗"],
    "a.applying": ["Применение…", "Applying…", "应用中…"],
    "a.fullRun": ["Проверка и ПОЛНАЯ перезагрузка (порты/листенеры/TUN)…", "Validating and doing a FULL reload (ports/listeners/TUN)…", "校验并执行完全重载（端口/监听/TUN）…"],
    "a.softRun": ["Проверка и мягкое горячее обновление ядра…", "Validating and soft hot-reloading the core…", "校验并对内核进行软热重载…"],
    "a.restartTitle": ["Ядро перезапускается", "Core is restarting", "内核正在重启"],
    "a.restarting": ["Перезапуск ядра…", "Restarting the core…", "正在重启内核…"],
    "a.restartToast": ["Ядро перезапускается…", "Core is restarting…", "内核正在重启…"],
    "a.applied": ["Применено", "Applied", "已应用"],
    "a.fullDone": ["Конфиг сохранён, выполнена полная перезагрузка ✓", "Config saved, full reload done ✓", "配置已保存，已完成完全重载 ✓"],
    "a.softDone": ["Конфиг сохранён и мягко применён ✓", "Config saved and applied softly ✓", "配置已保存并软应用 ✓"],
    "a.toast": ["Конфиг применён ✓", "Config applied ✓", "配置已应用 ✓"],
    "a.reloadFail": ["Сохранён, но перезагрузка не удалась", "Saved, but the reload failed", "已保存，但重载失败"],
    "af.title": ["Полностью применить?", "Apply fully?", "完全应用？"],
    "af.text": ["Пересоздаёт порты, листенеры и TUN и разрывает текущие соединения.", "Recreates ports, listeners and TUN, and drops current connections.", "将重建端口、监听和 TUN，并断开当前连接。"],
    "af.ok": ["Применить полностью", "Apply fully", "完全应用"],
    "m.applyHint": ["мягко · Ctrl+S", "soft · Ctrl+S", "软应用 · Ctrl+S"],
    "m.full": ["Полностью применить", "Apply fully", "完全应用"],
    "m.fullHint": ["порты, листенеры, TUN", "ports, listeners, TUN", "端口、监听、TUN"],
    "rs.title": ["Сбросить правки?", "Discard edits?", "放弃修改？"],
    "rs.text": ["Конфиг будет перечитан с диска, несохранённые изменения пропадут.", "The config will be reloaded from disk; unsaved changes will be lost.", "将从磁盘重新读取配置，未保存的更改会丢失。"],
    "rl.title": ["Перечитать с диска?", "Reload from disk?", "从磁盘重新读取？"],
    "rl.text": ["Несохранённые изменения пропадут.", "Unsaved changes will be lost.", "未保存的更改会丢失。"],

    /* ── files ── */
    "dirty.title": ["Изменения не сохранены", "Unsaved changes", "更改未保存"],
    "dirty.openOther": ["Открыть другой файл и потерять правки?", "Open another file and lose your edits?", "打开另一个文件并丢弃修改？"],
    "dirty.replace": ["Заменить содержимое редактора файлом с диска?", "Replace the editor contents with the file from disk?", "用磁盘上的文件替换编辑器内容？"],
    "f.title": ["Файл", "File", "文件"],
    "f.noFile": ["файл не выбран", "no file selected", "未选择文件"],
    "f.unsaved": [" (не сохранён)", " (unsaved)", "（未保存）"],
    "f.pickFirst": ["Сначала создай или выбери файл", "Create or select a file first", "请先新建或选择文件"],
    "f.pick": ["Выбери или создай файл", "Select or create a file", "请选择或新建文件"],
    "f.pickScript": ["Выбери скрипт", "Select a script", "请选择脚本"],
    "f.pickFile": ["Выбери файл", "Select a file", "请选择文件"],
    "f.saved": ["Сохранено", "Saved", "已保存"],
    "f.savedToast": ["Сохранено ✓", "Saved ✓", "已保存 ✓"],
    "f.notSaved": ["Не сохранено ✗", "Not saved ✗", "未保存 ✗"],
    "f.runSh": ["Запускаю sh -n …", "Running sh -n …", "正在运行 sh -n …"],
    "f.runMihomo": ["Проверяю через mihomo …", "Validating with mihomo …", "正在使用 mihomo 校验…"],
    "f.checkFailed": ["Ошибка проверки", "Check failed", "检查失败"],
    "f.notPassed": ["Не прошло ✗", "Failed ✗", "未通过 ✗"],
    "f.script": ["Скрипт", "Script", "脚本"],
    "f.enabledFile": ["включён: {file}", "enabled: {file}", "已启用：{file}"],
    "f.disabledFile": ["выключен: {file}", "disabled: {file}", "已停用：{file}"],
    "f.enabled": ["Включён ✓", "Enabled ✓", "已启用 ✓"],
    "f.disabled": ["Выключен", "Disabled", "已停用"],
    "f.delTitle": ["Удалить {file}?", "Delete {file}?", "删除 {file}？"],
    "f.delText": ["Файл будет удалён с диска контейнера.", "The file will be deleted from the container's disk.", "该文件将从容器磁盘中删除。"],
    "f.deleted": ["Удалён", "Deleted", "已删除"],
    "f.deletedOut": ["Файл удалён.", "File deleted.", "文件已删除。"],
    "f.newTitle": ["Новый файл", "New file", "新建文件"],
    "f.nameLabel": ["Имя файла", "File name", "文件名"],
    "f.nameRule": ["Только латиница, цифры, точка, дефис и подчёркивание", "Only Latin letters, digits, dot, hyphen and underscore", "只能使用拉丁字母、数字、点、连字符和下划线"],
    "f.mrsNoTitle": ["Так не получится", "That won't work", "无法这样做"],
    "f.mrsNo": [".mrs — двоичный формат, вручную его не создать. Готовый файл залей кнопкой «загрузить», либо укажи в конфиге rule-provider с format: mrs и url — mihomo скачает его сам.",
      ".mrs is a binary format and can't be created by hand. Upload a ready-made file with the “upload” button, or add a rule-provider with format: mrs and a url to the config, and mihomo will download it itself.",
      ".mrs 是二进制格式，无法手动创建。请用「上传」按钮上传现成文件，或在配置中添加 format: mrs 并带 url 的 rule-provider，mihomo 会自行下载。"],
    "f.mrsNoToast": [".mrs нужно загрузить файлом", "Upload .mrs as a file", ".mrs 需要以文件形式上传"],
    "f.newOut": ["Отредактируй и нажми «Сохранить».", "Edit it and press “Save”.", "编辑后点击「保存」。"],
    "f.readFail": ["Не удалось прочитать файл", "Couldn't read the file", "无法读取文件"],
    "dl.done": ["{file} скачан", "{file} downloaded", "{file} 已下载"],
    "dl.nothing": ["Тут нечего скачивать", "Nothing to download here", "这里没有可下载的内容"],
    "dl.pickFirst": ["Сначала выбери файл", "Select a file first", "请先选择文件"],
    "dl.fail": ["Не скачалось", "Download failed", "下载失败"],
    "up.loadedTitle": ["Файл загружен", "File loaded", "文件已载入"],
    "up.cfgLoaded": ["Содержимое подставлено в редактор, но НЕ сохранено. Нажми «Проверить», затем «Применить».",
      "The contents are in the editor but NOT saved. Press “Validate”, then “Apply”.",
      "内容已载入编辑器，但尚未保存。请先点击「校验」，再点击「应用」。"],
    "up.toast": ["Загружено в редактор", "Loaded into the editor", "已载入编辑器"],
    "up.nothing": ["Тут нечего загружать", "Nothing to upload here", "这里无法上传"],
    "up.badName": ["Недопустимое имя или расширение для этого раздела", "Name or extension not allowed in this section", "该分区不允许此文件名或扩展名"],
    "up.fileLoaded": ["{file} подставлен в редактор, но НЕ сохранён. Нажми «Сохранить».",
      "{file} is in the editor but NOT saved. Press “Save”.",
      "{file} 已载入编辑器，但尚未保存。请点击「保存」。"],
    "ub.title": ["Записать {file}?", "Write {file}?", "写入 {file}？"],
    "ub.text": ["{size} в {dir}/. Файл с таким именем будет перезаписан.", "{size} into {dir}/. A file with this name will be overwritten.", "{size} 写入 {dir}/。同名文件将被覆盖。"],
    "ub.ok": ["Записать", "Write", "写入"],
    "ub.fail": ["Не записан", "Not written", "未写入"],
    "ub.doneTitle": ["Записан", "Written", "已写入"],
    "ub.done": ["{file} — {size}. Путь для конфига указан над панелью.", "{file}: {size}. The path for the config is shown above the panel.", "{file}：{size}。配置中使用的路径显示在面板上方。"],
    "ub.toast": ["Записан ✓", "Written ✓", "已写入 ✓"],
    "out.reread": ["Данные перечитаны. Выбери файл слева.", "Data reloaded. Select a file on the left.", "数据已重新读取。请在左侧选择文件。"],
    "out.yaml": ["YAML-конфиг — выбери раздел слева или редактируй весь файл.", "YAML config: pick a section on the left or edit the whole file.", "YAML 配置：在左侧选择分区，或编辑整个文件。"],
    "out.pickFile": ["Выбери файл слева или создай новый.", "Select a file on the left or create a new one.", "请在左侧选择文件或新建文件。"],
    "kb.yaml": ["Ctrl+S применить · Ctrl+Enter проверить", "Ctrl+S apply · Ctrl+Enter validate", "Ctrl+S 应用 · Ctrl+Enter 校验"],
    "kb.file": ["Ctrl+S сохранить · Ctrl+Enter проверить", "Ctrl+S save · Ctrl+Enter validate", "Ctrl+S 保存 · Ctrl+Enter 校验"],
    "kb.common": [" · Ctrl+/ комментарий · Ctrl+] и Ctrl+[ отступ", " · Ctrl+/ comment · Ctrl+] and Ctrl+[ indent", " · Ctrl+/ 注释 · Ctrl+] 和 Ctrl+[ 缩进"],
  };

  const known = (l) => Object.prototype.hasOwnProperty.call(IDX, l);
  function fromTag(tag) {
    const p = String(tag || "").toLowerCase().split("-")[0];
    return known(p) ? p : null;
  }
  function detect() {
    const m = document.cookie.match(/(?:^|;\s*)lang=([a-z]+)/);
    if (m && known(m[1])) return m[1];
    const tags = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language];
    for (const tag of tags) { const l = fromTag(tag); if (l) return l; }
    return "en";
  }
  let lang = detect();

  // the cookie is needed by both the panel (to remember the choice) and the CGI (answers in the same language)
  function persist() {
    document.cookie = "lang=" + lang + "; path=/; max-age=31536000; SameSite=Strict";
  }

  function t(key, params) {
    const row = M[key];
    let s = row ? (row[IDX[lang]] != null ? row[IDX[lang]] : row[1]) : key;
    if (params) s = s.replace(/\{(\w+)\}/g, (m, k) => (k in params ? String(params[k]) : m));
    return s;
  }

  function apply(root) {
    const r = root || document;
    document.documentElement.lang = lang === "zh" ? "zh-CN" : lang;
    r.querySelectorAll("[data-i18n]").forEach((el) => { el.textContent = t(el.dataset.i18n); });
    r.querySelectorAll("[data-i18n-html]").forEach((el) => { el.innerHTML = t(el.dataset.i18nHtml); });
    r.querySelectorAll("[data-i18n-title]").forEach((el) => { el.title = t(el.dataset.i18nTitle); });
    r.querySelectorAll("[data-i18n-aria]").forEach((el) => { el.setAttribute("aria-label", t(el.dataset.i18nAria)); });
    r.querySelectorAll("[data-i18n-ph]").forEach((el) => { el.placeholder = t(el.dataset.i18nPh); });
    const tt = document.querySelector("title[data-i18n-doc]");
    if (tt) document.title = t(tt.dataset.i18nDoc);
  }

  const listeners = [];
  function set(l) {
    if (!known(l) || l === lang) return;
    lang = l; persist(); apply(document);
    listeners.forEach((fn) => { try { fn(lang); } catch { /* ignore */ } });
  }
  const onChange = (fn) => listeners.push(fn);

  // mihomo wiki: Chinese at the root, en/ru in subfolders
  const docBase = () => "https://wiki.metacubex.one" + (lang === "zh" ? "" : "/" + lang) + "/config/";

  persist();
  return { t, apply, set, onChange, docBase, LANGS, get lang() { return lang; } };
})();

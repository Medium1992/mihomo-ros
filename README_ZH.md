[English](/README.md) | [Русский](/README_RU.md) | [中文](/README_ZH.md) · [Telegram](https://t.me/+96HVPF3Ww6o3YTNi)

# mihomo-ros

> 适用于 **MikroTik RouterOS** 的多架构 Docker 容器：[mihomo](https://github.com/MetaCubeX/mihomo) 内核，加上一个基于纯 **`busybox httpd` + sh CGI** 的内置 Web 面板（无需 Node.js）——为手写 mihomo 配置的用户准备的一体化 YAML/sh 编辑器。

[![Docker Pulls](https://img.shields.io/docker/pulls/medium1992/mihomo-ros?logo=docker&label=docker%20pulls)](https://hub.docker.com/r/medium1992/mihomo-ros)
[![Docker Image Size](https://img.shields.io/docker/image-size/medium1992/mihomo-ros/latest?logo=docker&label=image%20size)](https://hub.docker.com/r/medium1992/mihomo-ros)
[![License](https://img.shields.io/github/license/Medium1992/mihomo-ros)](./LICENSE)
![Platforms](https://img.shields.io/badge/arch-amd64%20%7C%20arm64%20%7C%20armv7%20%7C%20armv5-blue)
[![Telegram](https://img.shields.io/badge/Telegram-group-blue?logo=telegram)](https://t.me/+96HVPF3Ww6o3YTNi)

## ✨ 功能

- 🧰 **一体化编辑器，而不是向导**——面向进阶用户的快速 YAML/sh 编辑器，不是表单式的配置生成器
- 🖥 **内置 WebUI**，端口 `80`，由容器内的 busybox httpd 直接提供——不依赖 CDN，离线可用
- 🧩 **单文件分区导航**——YAML 配置按上游的顶层键切分（常规、DNS、嗅探、代理、代理组、规则……）；可编辑某个分区或整个文件，数据只有一份
- 🌐 **三种界面语言**——中文、English、Русский；在侧栏或登录页切换。所选语言保存在 `lang` cookie 中，服务器返回的消息也会使用该语言
- 📖 **分区内的 mihomo 文档**——每个分区都有简短说明、示例和官方 wiki 的直达链接
- ✅ **实时校验**——配置和 proxy-providers 使用 `mihomo -t`，rule-providers 使用 `convert-ruleset`，脚本使用 `sh -n`，全部在 tmpfs 中进行
- 🪝 **前置/后置钩子**——`scripts/` 在 mihomo 启动前执行，`scripts-post/` 在其启动后执行；可在界面中校验、启用、停用、删除
- 🗂 **文件管理器**，管理 `proxy-providers/` 和 `provider-rules/`：新建、校验、删除
- 💾 **导入/导出**——一键处理单个文件，或将整个项目导出为 `.tar` 或 JSON 包；恢复后界面会自动重新读取数据，无需刷新页面
- ⌨️ **编辑器快捷键**——`Ctrl+S` 应用，`Ctrl+Enter` 校验，`Ctrl+/` 注释，`Ctrl+]`/`Ctrl+[` 缩进，`Tab`/`Shift+Tab` 块缩进
- 🔐 **登录页 + 会话 cookie**——用户名和现成的密码哈希放在 ENV 中，哈希可在 **工具** 页面生成；多次输错密码会暂时锁定登录。修改类请求另有 CSRF 防护
- 🛟 **Web 面板是基础**——即使 mihomo 因配置错误无法启动，面板依然可用；监控进程每 5 秒重启一次内核，因此总能在界面中修复配置
- 💾 **零闪存磨损**——网站根目录运行在内存（`/dev/shm`）中，所有临时文件和校验文件都在 tmpfs 中

> 专为容器 root-dir 位于 FAT/USB/SMB（没有 Unix `+x` 位）的路由器设计——启动时会把 CGI 复制到 tmpfs 并设为可执行。

## 🖥 WebUI

**`http://<容器-ip>:80/`**——由容器自身的 busybox httpd 提供的本地管理面板。

面板直接编辑磁盘上的文件，并通过 mihomo 的 RESTful API 应用配置——无需重启容器。

> [!IMPORTANT]
> 面板在独立的页面上要求输入用户名和密码（不会弹出浏览器的 basic-auth 窗口）。
> **默认是 `admin` / `admin`——请务必修改。**
> *工具 → 密码哈希*：输入新密码，得到 md5 哈希，将其填入
> `WEB_PASSWORD_HASH` 环境变量。明文密码永远不会存入 env。使用默认密码时，
> 面板会显示警告横幅。会话保存在 cookie 中，直到你退出登录、7 天无操作或容器重启。
> 参见 [安全](#-安全)。

<img width="1264" height="1268" alt="Web 面板：配置编辑器" src="docs/screenshots/panel-zh.png" />

<img width="1264" height="520" alt="Web 面板：登录页" src="docs/screenshots/login-zh.png" />

**页面：**

- **YAML 配置**——一个文件，按分区导航。左栏列出 *完整配置* 以及所有上游分区（`general`、`dns`、`sniffer`、`tun`、`hosts`、`ntp`、`proxies`、`proxy-groups`、`proxy-providers`、`rules`、`rule-providers`、`sub-rules`、`listeners`、`profile`、`experimental`、`tunnels`）。*常规* 汇总所有不属于其他分区的顶层标量，即使它们分散在文件各处。空分区会显示带入门示例的占位提示。
- **前置 / 后置脚本**——`sh` 钩子，支持语法检查（`sh -n`）、启用/停用（`.sh.disabled`）、删除。修改在容器重启后生效：出于安全考虑，刻意不支持从界面运行脚本（参见 [安全](#-安全)）。
- **proxy-providers / provider-rules**——YAML/list/mrs 文件管理器，使用 `mihomo -t` / `convert-ruleset` 校验。二进制 `.mrs` 文件不会在编辑器中显示：面板提供下载、用磁盘文件替换和删除（用上传按钮上传）。
- **工具**——生成 `WEB_PASSWORD_HASH` 用的 md5crypt 哈希；将 AmneziaWG/WireGuard `.conf`（包括 **AWG 3.0/3.1**）、TrustTunnel `.toml` 和 OpenVPN `.ovpn` 转换为 `proxies` 块；备份与恢复。

**导入 / 导出。** 文件列表标题栏中的下载 / 上传按钮作用于当前打开的文件：下载到磁盘，或从磁盘载入编辑器（保存仍是校验后单独、明确的一步）。整个项目请使用 *工具 → 备份与恢复*：

| 格式 | 内容 | 适用场景 |
|---|---|---|
| `.tar` | `config.yaml` + 全部 4 个目录，包括二进制 `.mrs` | 完整备份，任何归档工具都能打开 |
| `.json` | 同样的内容放在一个文本文件中，二进制 `.mrs` 以 base64 编码 | 便于阅读和手动编辑 |

恢复会覆盖同名文件；`config.yaml` 最后应用，并且**只有通过 `mihomo -t` 才会应用**。不符合目录/扩展名白名单的内容会被跳过并记录在日志中。导入后面板会自动重新读取数据——无需刷新页面。

> ⚠ 备份以明文包含机密信息：内核的 `secret`、代理密码和密钥。请像保管 `config.yaml` 本身一样妥善保管。

**编辑器：** 行号、软制表符（2 个空格）以及快捷键：

| 快捷键 | 操作 |
|---|---|
| `Ctrl+S` | 校验 + 保存 + 热重载内核 |
| `Ctrl+Enter` | 仅校验（`mihomo -t`） |
| `Ctrl+/` | 切换当前行 / 选区的注释 |
| `Ctrl+]` / `Ctrl+[` | 缩进 / 取消缩进 |
| `Tab` / `Shift+Tab` | 块缩进 / 取消块缩进（多行选区） |

## ⚡ 快速开始（Docker）

```bash
docker run -d --name mihomo-ros \
  --network host --cap-add NET_ADMIN --cap-add NET_RAW \
  -e WEB_USER=admin \
  -e WEB_PASSWORD_HASH='$1$mihomors$BipEGg3TOdgaQSFfGtisO1' \
  -v "$PWD/data:/etc/mihomo" \
  ghcr.io/medium1992/mihomo-ros:latest
# UI:  http://<router-ip>/        (默认登录 admin / admin)
```

上面的默认哈希就是 `admin` 的哈希——请通过 **工具 → 密码哈希** 修改。
内核配置保存在宿主机的 `./data` 中，重建容器后依然保留。

## 🛠 在 RouterOS 上安装

> ⚠️ 以下语法适用于 **RouterOS 7.21+**（挂载和环境变量通过**列表**关联：`mountlists` / `envlists`）。旧版本的命令有所不同。

先启用容器支持：

```
/system/device-mode/print
/system/device-mode/update mode=advanced container=yes
```

然后创建 veth、挂载/环境变量列表和容器（磁盘和地址请按实际情况调整）：

```routeros
/interface/veth/add name=veth-mihomo address=192.168.255.2/30 gateway=192.168.255.1
/ip/address/add address=192.168.255.1/30 interface=veth-mihomo

/container/config/set registry-url=https://ghcr.io tmpdir=usb1/pull

/container/mounts/add list=mihomo-ros src=usb1/mihomo dst=/etc/mihomo
/container/envs/add list=mihomo-ros key=WEB_USER value=admin
/container/envs/add list=mihomo-ros key=WEB_PASSWORD_HASH value="\$1\$mihomors\$BipEGg3TOdgaQSFfGtisO1"

/container/add remote-image=ghcr.io/medium1992/mihomo-ros:latest \
  interface=veth-mihomo root-dir=usb1/mihomo-root \
  mountlists=mihomo-ros envlists=mihomo-ros logging=yes start-on-boot=yes
```

然后打开 `http://192.168.255.2/`，在界面中编辑配置。照常通过 mangle/路由把局域网流量导向容器。

## 🔐 环境变量

所有 ENV 都与 Web 面板有关；默认用户名/密码为 `admin` / `admin`：

| ENV | 默认值 | 说明 |
|---|---|---|
| `WEB_USER` | `admin` | Web 面板用户名。旧变量名 `BASIC_AUTH_USER` 仍然有效。 |
| `WEB_PASSWORD_HASH` | `$1$mihomors$BipEGg3TOdgaQSFfGtisO1`（= `admin` 的哈希） | **现成的密码哈希**：`$1$`（md5crypt，在 **工具** 页面生成）、`$5$` 或 `$6$`（`openssl passwd -5` / `-6`）。旧变量名 `BASIC_AUTH_HASH` 仍然有效。空值表示使用默认值，而不是“无密码”。 |
| `WEB_AUTH` | `on` | `off` 表示有意让面板**无需密码**即可访问。这是关闭登录的唯一方式。旧变量名 `BASIC_AUTH` 仍然有效。 |
| `WEB_CSRF` | `on` | 对修改类 CGI 请求检查 `Referer`。如果你用自己的脚本/curl 调用面板接口，请设为 `off`。 |

> 其他一切都在 `config.yaml` 中，而不是 ENV 中。API 端口和密钥从中读取（`external-controller` / `secret`）；路由/网络由 `scripts/` 和 `scripts-post/` 中的钩子脚本设置。

## 🛡 安全

面板编辑的 `config.yaml` 和 `sh` 脚本由容器在路由器网络中**以 root 身份**运行。因此：

- **修改默认密码。** 密码为 `admin` 时，面板会显示警告横幅，容器会在日志中写入 `WARNING`。在 *工具 → 密码哈希* 中生成哈希；只有哈希会进入 env。忘记密码？删除 `WEB_PASSWORD_HASH` 环境变量并重启——会恢复为 `admin`。
- **登录与会话。** CGI 脚本用 env 中的哈希校验密码；登录后浏览器获得 `sid` cookie（`HttpOnly`、`SameSite=Strict`，7 天无操作后失效）。会话保存在容器内存中，容器重启后失效——届时需重新登录。侧栏中的 *退出* 按钮会销毁会话。连续输错 5 次密码后登录锁定 30 秒，每次失败还会增加最多 3 秒的延迟。
- **面板使用明文 HTTP**：登录时和在哈希生成器中输入的密码会以明文在局域网中传输。切勿将容器的 `80` 端口暴露到互联网——只在局域网或 VPN 中使用。
- **CSRF 防护。** `SameSite=Strict` 的 cookie 不会随来自其他站点的请求发送；此外，所有修改类接口只接受 `POST`，并且只接受来自本站的 `Referer`。第二层防护可用 `WEB_CSRF=off` 关闭。
- **无法从界面运行脚本。** 只能检查语法（`sh -n`）；脚本在容器启动时执行。这样一次认证失误不会直接变成 root shell。
- **浏览器中不保存敏感信息。** 面板从不写入 `localStorage`/`sessionStorage`：状态只存在于标签页中，随标签页关闭而消失。除会话外，唯一的 cookie 是保存界面语言的 `lang`。配置始终从服务器读取。
- **面板拒绝在框架中运行**（防点击劫持），`Content-Security-Policy` 禁止任何外部加载和内联脚本。
- **导入归档时不信任归档内容**：包含 `..` 或绝对路径的条目会导致整个归档被拒绝，解包在 tmpfs 中进行，只有白名单中的目录/扩展名才会被复制到位。

如果需要从脚本（curl/自动化）中使用面板：先登录一次并保存 cookie jar，之后每个请求都带上它。仍然只接受 `POST`；设置 `WEB_CSRF=off` 后不需要 `Referer` 头。

```bash
curl -c jar -H 'Referer: http://<ip>/' --data-binary $'admin\nadmin' http://<ip>/cgi-bin/login
curl -b jar http://<ip>/cgi-bin/get-config
```

## 📁 目录结构

```
/usr/local/bin/mihomo            内核（Dockerfile 中按架构下载）
/etc/mihomo/                     内核工作目录（-d）
  ├── config.yaml                当前配置
  ├── config.yaml.default        首次运行且缺少 config.yaml 时作为初始配置
  ├── scripts/                   启动前的 sh 钩子
  ├── scripts-post/              启动后的 sh 钩子
  ├── proxy-providers/           代理集合文件（.yaml）
  └── provider-rules/            规则集合文件（.yaml/.list/.mrs）
/www/                            Web 面板（index.html + login.html + assets + cgi-bin）
/entrypoint.sh                   在内存中运行 httpd + mihomo 监控进程
```

## 🌍 地理数据库与其他文件

按需放入 `/etc/mihomo/`：`geoip.metadb` / `geosite.dat` / `geoip.dat` / `GeoLite2-ASN.mmdb`（用于 `GEOIP`/`GEOSITE`/`IP-ASN` 规则）、`ui/` 中的仪表盘（+ `external-ui: ui`），以及 `proxy-providers/` 和 `provider-rules/` 中的集合文件（包括已编译的 `.mrs`）。运行时的 `cache.db`（fake-ip / 所选节点）会自动创建。

## 🐳 架构与构建

`latest` 是多架构镜像：`amd64`（以 **v3** 构建）、`arm64`、`armv7`、`armv5`。较旧的 x86 CPU 请拉取 `amd64v1` / `amd64v2` 标签。`armv5`（Alpine 不提供）基于自带的 Buildroot rootfs（`rootfs.tar`）构建，而不是 Alpine。

> ⚠ **armv5：Web 面板无法使用。** 当前 `rootfs.tar` 中的 busybox httpd 编译时未启用 CGI（也没有 basic auth）：`/cgi-bin/*` 会作为纯文本返回，`POST` 返回 501。mihomo 内核本身运行正常。唯一的解决办法是用 `CONFIG_FEATURE_HTTPD_CGI=y` 重新构建 rootfs。

**gVisor。** 常规标签附带的内核**不含 gVisor**——体积小约 9 MiB，默认配置（`tun.stack: system`）也不需要它。如果使用 `tun.stack: gvisor` / `mixed` 或 Tailscale 出站，请拉取带 `-gvisor` 后缀的同名标签：`latest-gvisor`、`amd64v1-gvisor`、`amd64v2-gvisor`、`<version>-gvisor`。

**压缩镜像。** 如果路由器存储空间不足（hAP ax² 等），请拉取带 `-upx` 或 `-upx-gvisor` 后缀的同名标签：`latest-upx`、`amd64v1-upx`、`<version>-upx`、`latest-upx-gvisor`。内核经 UPX 压缩，占用约 12 MiB 存储空间，而不是 50 MiB（amd64 为 15–17 MiB）。代价是占用更多内存、启动更慢：内核每次启动都要解压，校验配置时也是如此。请整体更新这类镜像：从 mihomo 仪表盘更新内核会下载不带 gVisor 的普通未压缩内核。

```bash
docker build -t mihomo-ros .                                  # amd64 默认为 v3
docker build --build-arg AMD64VERSION=v1 -t mihomo-ros:amd64v1 .
docker build --build-arg MIHOMO_VERSION=v1.19.27 -t mihomo-ros .
docker build --build-arg MIHOMO_CUSTOM_CORE=1 --build-arg MIHOMO_FLAVOR=gvisor -t mihomo-ros:latest-gvisor .
docker build --build-arg MIHOMO_CUSTOM_CORE=1 --build-arg MIHOMO_UPX=1 -t mihomo-ros:latest-upx .
```

本地构建默认使用上游 MetaCubeX 内核（`MIHOMO_CUSTOM_CORE=0`），它始终包含 gVisor；普通/`-gvisor` 的区分只适用于 `mihomo-proxy-ros` 内核（`MIHOMO_CUSTOM_CORE=1`，CI 使用）。

| `AMD64VERSION` | 指令集 | CPU | 镜像标签 |
|---|---|---|---|
| `v1` | 基础 SSE2 | 任何 x86-64 | `amd64v1` / `amd64v1-gvisor` |
| `v2` | SSE3/SSSE3/SSE4.x | 约 2009 年以后 | `amd64v2` / `amd64v2-gvisor` |
| `v3`（默认） | AVX/AVX2/BMI | 约 2015 年以后，更快 | `latest` / `latest-gvisor` |

## 💖 支持项目

- **USDT (TRC20):** `TWDDYD1nk5JnG6FxvEu2fyFqMCY9PcdEsJ`
- **USDT (Polygon PoS):** `0xa4f2d9035e8bacf4cdff27904f03ecc5479f7e17`

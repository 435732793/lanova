# 星联（Lanova）

<img src="assets/logo.png" alt="星联标识" width="104">

星联是一款面向 macOS 和 Windows 的局域网聊天与文件传输工具。两台设备接入同一个 Wi-Fi 或有线局域网后即可直接通信，无需注册、互联网连接或中心服务器。

## 安装

前往 [GitHub Releases](https://github.com/435732793/lanova/releases) 查看安装包。如果所需平台暂无安装包，可以[从源码构建](#从源码运行与构建)。

- **macOS** 选择 `arm64`（Apple 芯片）或 `x64`（Intel）的 DMG，将星联拖入「应用程序」。本地构建使用临时签名，未经 Apple 公证。
- **Windows** 按本机架构选择 `Xinglian-*-windows-x64.exe` 或 ARM64 版。轻量版使用系统 WebView2，离线机器请提前部署该运行时。本地构建未配置发布者签名。

## 使用

1. 在两台电脑上打开星联，并允许其访问本地网络。Windows 防火墙询问时，允许星联访问专用网络。
2. 点击左侧的在线设备进入会话。设备未出现时，点击「通过 IP 添加」，输入对方首页或「设置」里显示的连接地址，例如 `192.168.1.20:45832`。
3. 按 `Enter` 发送消息，按 `Shift + Enter` 换行。点击回形针或拖入文件可以添加多个附件。也可以在输入框粘贴文本、截图或文件。
4. 对方点击「接收」后，文件会保存到其默认接收目录（系统下载目录下的 `星联` 文件夹），也可使用「另存为」。同名文件会自动编号。

在「传输」中查看进度或重试失败的传输。接收完成前，两台电脑需保持星联运行，发送方需保留原文件。可在「设置」中修改设备名称、接收目录和消息提示音。

如果两台设备无法互相访问，检查本地网络权限以及 Wi-Fi 是否启用了客户端隔离。点击「拓扑」并选择目标，可查看本机出口网卡、应答的 IPv4 跳点和星联连接响应。

## 从源码运行与构建

默认使用 Tauri 2 和 Rust，共用原有 HTML、CSS 和 JavaScript 界面。安装 Node.js 22.12+、npm、Rust stable 和 Perl。macOS 需要 Xcode 命令行工具。Windows 需要 Visual Studio C++ 构建工具、Windows SDK、WebView2 和用于构建 OpenSSL 的 Perl、NASM。

```sh
git clone https://github.com/435732793/lanova.git
cd lanova
npm ci
npm start
npm run test:native
npm run dist:native
```

- `npm start` 用 Tauri 启动。首次运行前退出旧版，避免同一设备身份同时在线。轻量版首次启动将旧版身份、配置、会话和仍保留的剪贴板附件复制到系统应用数据目录下的 `local.xinglian.desktop`，旧目录 `星联` 保持不变。此后两份记录独立更新，切回旧版不会同步新增记录。
- `npm run dist:native` 生成本机架构的安装包，输出到 `release/native/`。也可使用 `npm run dist:mac` 或 `npm run dist:win` 指定平台。`./build.sh` 在 Mac 上构建本机包，已安装 MinGW、makensis 和 Rust 的 `x86_64-pc-windows-gnu` 目标时也会构建 Windows x64 包。`build.cmd` 在 Windows 上构建本机架构。可用 `npm run dist:native -- x86_64-apple-darwin` 等命令指定已安装的目标。
- `npm run test:native` 以旧版 Node 服务和 Rust 服务在回环地址测试双向通信、传输和数据导入。`npm test` 运行旧版回归测试，需要允许本机监听和局域网发现。
- 保留旧版兼容入口 `npm run start:electron`、`./build.sh --electron` 和 `build.cmd --electron`，输出仍位于 `release/`。不要和轻量版同时运行。
- 品牌素材位于 `assets/`，在装有 ImageMagick 和 Node.js 的 macOS 上运行 `./scripts/generate-brand-assets.sh` 可重新生成。

### 创建 GitHub Release

在从 GitHub 克隆的目录中构建安装包。安装 [GitHub CLI](https://cli.github.com/)，运行 `gh auth login`，再从对应源码提交创建并推送版本标签。下方以 `package.json` 中的 `1.0.0` 为例，Windows 上可使用 Git Bash。

```sh
bash release.sh --dry-run
git tag v1.0.0
git push origin refs/tags/v1.0.0
bash release.sh
```

`--dry-run` 在本地检查安装包并列出待上传文件。脚本默认检查 `release/native/` 中当前版本的 macOS 和 Windows 安装包，每个平台至少一个架构。只准备了一个平台时，在命令末尾加 `mac` 或 `win`。上传后可在 GitHub Releases 核对草稿并正式发布。

## 网络与数据

- 应用通过 IPv4 UDP `45832` 在局域网内发现设备，公告中包含设备名称与证书指纹。
- 消息和文件通过 TLS 直连传输，默认使用 TCP `45832`。端口被占用时会改用可用端口，实际地址显示在应用内。
- 连接时比对对端证书指纹。通过 IP 手动添加设备时，以首次连接的设备证书建立信任。
- 聊天和传输记录保存在本机应用数据目录中。

## 反馈与贡献

欢迎通过 [GitHub Issues](https://github.com/435732793/lanova/issues) 反馈问题，或提交 Pull Request。反馈时请附上操作系统、应用版本和复现步骤。提交涉及功能的改动前，请运行 `npm test`。

## 许可证

本项目采用 [MIT 许可证](LICENSE)

## 网络拓扑与投递记录

在会话右上角打开「网络拓扑」，可查看 IPv4 路径、出口网卡和 HTTPS 连接往返时间。路径探测最多 8 跳，未应答不代表消息发送失败。网络变化后可点击「重新探测」。路径反映探测时的网络情况，不能追溯历史消息的物理路径。

「消息投递」按目标设备显示本次运行中最近 32 次发送尝试里的相关记录。各阶段显示从发起请求算起的累计耗时。回放将时间轴缩放至 3 秒，不会重发消息。对端确认表示应用已接收消息或文件邀请，不代表已读或文件已下载。诊断记录只保留在内存中，不含正文或文件名，原有聊天记录仍保存在本机。

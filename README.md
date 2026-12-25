<div align="center">

<img src="src/assets/orbit.svg" width="88" height="88" alt="NotLate">

# NotLate

让考勤回归简单。

轻量、原生、优雅的桌面考勤助手。

[![Release](https://img.shields.io/github/v/release/oljc/NotLate?style=flat-square&label=release)](https://github.com/oljc/NotLate/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/oljc/NotLate/total?style=flat-square)](https://github.com/oljc/NotLate/releases)
[![License](https://img.shields.io/github/license/oljc/NotLate?style=flat-square)](LICENSE)
[![Build](https://img.shields.io/github/actions/workflow/status/oljc/NotLate/release.yml?style=flat-square&label=build)](https://github.com/oljc/NotLate/actions/workflows/release.yml)
[![Platform](https://img.shields.io/badge/platform-macOS%20%7C%20Windows-555555?style=flat-square)](#下载安装)

[下载安装](#下载安装) · [功能特性](#功能特性) · [快速上手](#快速上手)

<img src="docs/assets/readme/hero.webp" alt="NotLate 考勤计划窗口" width="920">

</div>

NotLate 面向 macOS 与 Windows，以系统托盘为入口，协助完成真实到岗、离岗场景下的考勤操作。应用在本地运行，按计划提醒或执行，并保留最近的执行记录。

## 下载安装

选择与设备匹配的安装包。链接始终指向最新正式版本。

| 平台 | 安装包 | 系统要求 |
| --- | --- | --- |
| macOS Apple Silicon | [NotLate-macos-arm64.dmg](https://github.com/oljc/NotLate/releases/latest/download/NotLate-macos-arm64.dmg) | macOS 13 或更高版本 |
| macOS Intel | [NotLate-macos-x64.dmg](https://github.com/oljc/NotLate/releases/latest/download/NotLate-macos-x64.dmg) | macOS 13 或更高版本 |
| Windows x64 | [NotLate-windows-x64.exe](https://github.com/oljc/NotLate/releases/latest/download/NotLate-windows-x64.exe) | Windows 10 22H2 或 Windows 11，需 WebView2 |

- [最新正式版本](https://github.com/oljc/NotLate/releases/latest)
- [全部历史版本](https://github.com/oljc/NotLate/releases)
- [SHA256 校验文件](https://github.com/oljc/NotLate/releases/latest/download/SHA256SUMS.txt)

当前没有商业签名证书。macOS 使用 ad-hoc 签名且未公证，Windows 安装包未签名，系统或企业设备可能拦截安装。SHA-256 只校验文件完整性，不能替代身份签名。请勿关闭系统或企业安全控制。Windows 10 常规支持已结束，兼容不代表安全推荐。

macOS 打开未公证应用时，需在系统设置的隐私与安全性中确认。卸载前先从托盘退出应用。

## 功能特性

<table>
  <tr>
    <td width="50%">
      <strong>系统托盘</strong><br>
      从菜单栏或任务栏打开快捷面板，查看今日状态并处理常用操作。
    </td>
    <td width="50%">
      <strong>灵活计划</strong><br>
      上班、下班可分别设置固定时间或弹性区间，并遵守有效考勤窗口。
    </td>
  </tr>
  <tr>
    <td width="50%">
      <strong>多种触发</strong><br>
      定时、启动检查与唤醒检查可独立组合，手动入口始终保留。
    </td>
    <td width="50%">
      <strong>考勤日历</strong><br>
      结合官方节假日、调休与单日覆盖，按实际日期安排计划。
    </td>
  </tr>
  <tr>
    <td width="50%">
      <strong>执行记录</strong><br>
      本地保留最近 30 天结果，便于核对成功、跳过与异常原因。
    </td>
    <td width="50%">
      <strong>原生体验</strong><br>
      系统玻璃材质、浅色与深色主题，配置即时保存。
    </td>
  </tr>
  <tr>
    <td width="50%">
      <strong>本地运行</strong><br>
      无需额外部署服务。账号与计划保存在本机应用目录。
    </td>
    <td width="50%">
      <strong>轻量架构</strong><br>
      基于 Tauri 与 Rust，窗口与企业页面按需创建，任务结束后释放。
    </td>
  </tr>
</table>

## 界面预览

<table>
  <tr>
    <td width="50%">
      <img src="docs/assets/readme/tray.webp" alt="NotLate 托盘面板">
    </td>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/schedule-dark.webp">
        <img src="docs/assets/readme/schedule.webp" alt="NotLate 考勤计划与工作日历">
      </picture>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="docs/assets/readme/records.webp" alt="NotLate 执行记录">
    </td>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/settings-dark.webp">
        <img src="docs/assets/readme/settings.webp" alt="NotLate 应用设置">
      </picture>
    </td>
  </tr>
</table>

截图来自 macOS 上的真实应用界面。执行记录页展示的是尚无本地记录时的实际界面。

## 快速上手

1. 下载并安装对应平台的应用。
2. 打开应用设置，填写考勤服务地址、账号和密码。
3. 验证登录，确认账号与服务可用。
4. 在考勤计划中确认上下班时间与触发方式。
5. 需要时再开启自动执行；也可从托盘面板手动处理。

NotLate 需要访问企业内网考勤服务。请仅在真实到岗、离岗且获得授权的情况下使用，不要用于补打历史记录或绕过企业安全流程。目标服务当前为 HTTP，传输风险仍然存在。账号与密码保存在本机，请妥善保管设备。

首次启动会进入应用设置。之后手动启动显示托盘面板；关闭功能窗口后应用仍驻留，需从面板退出。

## 技术栈

Tauri 2 · Rust · React · TypeScript · Vite · Tailwind CSS · shadcn/ui · Motion

桌面端使用系统 WebView。业务状态、调度与本地持久化由 Rust 管理，界面按窗口按需加载。

## 本地开发

- 安装 [Tauri 2 系统依赖](https://v2.tauri.app/start/prerequisites/)。macOS 需要 Xcode Command Line Tools；Windows x64 需要 MSVC 构建工具、Windows SDK 和 WebView2。
- 使用 [`.node-version`](.node-version) 指定的 Node.js，以及 `package.json` 中 `packageManager` 指定的 pnpm。
- 安装 [rustup](https://rustup.rs/)。进入项目后由 [`rust-toolchain.toml`](rust-toolchain.toml) 选取工具链。

```sh
pnpm install --frozen-lockfile
pnpm dev
```

```sh
pnpm check
pnpm test
pnpm build
```

`pnpm build` 生成前端产物与 Release 二进制，不制作安装包。安装包构建：

```sh
pnpm exec tauri build --bundles dmg -- --locked
pnpm exec tauri build --bundles nsis -- --locked
```

版本标签 `vX.Y.Z` 会触发 [发布工作流](.github/workflows/release.yml)，生成草稿 Release、固定名称安装包与 SHA-256 校验文件。确认后再正式发布。

## 项目信息

- 问题反馈：[GitHub Issues](https://github.com/oljc/NotLate/issues)
- 版本发布：[GitHub Releases](https://github.com/oljc/NotLate/releases)
- 许可证：[MIT](LICENSE)
- 作者：oljc

NotLate 仅用于授权范围内的真实考勤协助，不替代实际出勤，也不提供自动更新。企业规则与服务端结果具有最终效力。

<div align="center">

Designed for simplicity.

Made by oljc.

</div>


<div align="center">

<img src="src/assets/orbit.svg" width="88" height="88" alt="NotLate">

# NotLate

**让考勤回归简单。**

轻量、原生、优雅的桌面考勤助手。

[![Release](https://img.shields.io/github/v/release/oljc/NotLate?style=flat&logo=github&logoColor=%23165DFF&label=version&labelColor=%23E8F3FF&color=%23165DFF)](https://github.com/oljc/NotLate/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/oljc/NotLate/total?style=flat&label=downloads&labelColor=%231D2129&color=%233491FA)](https://github.com/oljc/NotLate/releases)
[![Build](https://img.shields.io/github/actions/workflow/status/oljc/NotLate/release.yml?style=flat&logo=githubactions&logoColor=white&label=build)](https://github.com/oljc/NotLate/actions/workflows/release.yml)
[![License](https://img.shields.io/github/license/oljc/NotLate?style=flat&labelColor=%23404040&color=%2300B42A)](LICENSE)

[下载安装](#下载安装) · [功能特性](#功能特性) · [界面预览](#界面预览) · [快速上手](#快速上手)

<img src="docs/assets/readme/banner.webp" width="100%" alt="NotLate 产品界面">

</div>

## 下载安装

| 平台 | 架构 | 系统要求 | 下载 |
| :--- | :--- | :--- | :---: |
| macOS | Apple Silicon | macOS 13+ | [![DMG](https://img.shields.io/badge/Download-DMG-165DFF?style=flat&logo=apple&logoColor=white)](https://github.com/oljc/NotLate/releases/latest/download/NotLate-macos-arm64.dmg) |
| macOS | Intel | macOS 13+ | [![DMG](https://img.shields.io/badge/Download-DMG-165DFF?style=flat&logo=apple&logoColor=white)](https://github.com/oljc/NotLate/releases/latest/download/NotLate-macos-x64.dmg) |
| Windows | x64 | Windows 10 22H2+ / 11 | [![EXE](https://img.shields.io/badge/Download-EXE-165DFF?style=flat)](https://github.com/oljc/NotLate/releases/latest/download/NotLate-windows-x64.exe) |

<sub>所有下载入口均指向最新正式版本。</sub>

[历史版本](https://github.com/oljc/NotLate/releases) · [SHA-256 校验](https://github.com/oljc/NotLate/releases/latest/download/SHA256SUMS.txt)

> [!NOTE]
> macOS 安装包采用 ad-hoc 签名，尚未公证；Windows 安装包尚未签名，需要 WebView2。请遵守系统及企业安全策略。SHA-256 仅用于文件完整性校验，不能替代身份签名。

<details>
<summary>更多安装说明</summary>

- macOS 首次启动时可能出现 Gatekeeper 提示，请在系统设置的「隐私与安全性」中查看应用状态。
- Windows 可能出现 SmartScreen 或企业安全策略提示。
- Windows 10 常规支持已结束，兼容不代表安全推荐。
- 卸载前请先从系统托盘退出应用。

</details>


## 功能特性

| 特性 | 描述 |
| :--- | :--- |
| **系统托盘** | 随时查看今日考勤状态，快速处理上下班打卡。 |
| **灵活计划** | 独立配置上下班时间，支持固定时间与弹性区间。 |
| **多种触发** | 自由组合定时、启动及唤醒检查，保留手动操作入口。 |
| **考勤日历** | 支持官方节假日、调休及自定义日期计划。 |
| **执行记录** | 保留最近 30 天执行结果，清晰呈现成功、跳过与异常。 |
| **原生体验** | 系统玻璃材质、深浅主题、精致交互与即时保存。 |
| **本地运行** | 无需额外部署服务，配置与记录保存在本机。 |
| **轻量架构** | 基于 Tauri 与 Rust，按需加载窗口及任务资源。 |


## 界面预览

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/assets/readme/tray.webp" alt="系统托盘">
      <br>
      <sub>系统托盘</sub>
    </td>
    <td width="50%" align="center">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/schedule-dark.webp">
        <img src="docs/assets/readme/schedule.webp" alt="考勤计划">
      </picture>
      <br>
      <sub>考勤计划</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/assets/readme/records.webp" alt="执行记录">
      <br>
      <sub>执行记录</sub>
    </td>
    <td width="50%" align="center">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/settings-dark.webp">
        <img src="docs/assets/readme/settings.webp" alt="应用设置">
      </picture>
      <br>
      <sub>应用设置</sub>
    </td>
  </tr>
</table>

<sub>截图来自 macOS 真实应用界面，执行记录展示实际空状态。</sub>

## 快速上手

1. 下载并安装对应平台的应用。
2. 在应用设置中填写考勤服务地址、账号及密码。
3. 验证登录，确认服务与账号可用。
4. 配置考勤时间、日期计划及触发方式。
5. 根据需要开启考勤任务，或通过托盘手动操作。

首次启动进入应用设置，后续通过系统托盘访问。关闭功能窗口后应用仍在后台运行。

> [!IMPORTANT]
> NotLate 依赖企业内网考勤服务，仅用于获得授权的真实到岗、离岗场景，不替代实际出勤。当前目标服务使用 HTTP，存在传输安全风险；账号及密码以明文保存在本机配置文件中，请妥善保管设备。企业考勤规则及服务端结果具有最终效力。

## 技术栈

![Tauri](https://img.shields.io/badge/Tauri-2-24C8D8?style=flat&logo=tauri&logoColor=%23FFC131&labelColor=%231D2129)
![Rust](https://img.shields.io/badge/Rust-000000?style=flat&logo=rust&logoColor=white)
![React](https://img.shields.io/badge/React-61DAFB?style=flat&logo=react&logoColor=%2320232A)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat&logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-646CFF?style=flat&logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-06B6D4?style=flat&logo=tailwindcss&logoColor=white)
![shadcn/ui](https://img.shields.io/badge/shadcn%2Fui-18181B?style=flat&logo=shadcnui&logoColor=white)
![Motion](https://img.shields.io/badge/Motion-FFF312?style=flat&logo=framer&logoColor=black)

使用系统 WebView，业务状态、任务调度与本地持久化由 Rust 统一管理。

## 本地开发

安装 [Tauri 系统依赖](https://v2.tauri.app/start/prerequisites/)，并根据项目配置准备 Node.js、pnpm 和 Rust 环境。

```sh
pnpm install --frozen-lockfile
pnpm dev
```

<details>
<summary>环境配置、代码检查与构建</summary>

### 开发环境

- Node.js：[.node-version](.node-version)
- pnpm：[package.json](package.json) 中的 `packageManager`
- Rust：[rust-toolchain.toml](rust-toolchain.toml)

### 检查与测试

```sh
pnpm check
pnpm test
pnpm build
```

`pnpm build` 生成前端产物与 Release 二进制，不制作安装包。

### 安装包构建

macOS：

```sh
pnpm exec tauri build --bundles dmg -- --locked
```

Windows：

```sh
pnpm exec tauri build --bundles nsis -- --locked
```

### 版本发布

在干净的 `main` 上执行一次发行命令：

```sh
pnpm release:patch
pnpm release:minor
pnpm release:major
```

命令会同步版本号、用 git-cliff 更新 [CHANGELOG.md](CHANGELOG.md)、创建 `vX.Y.Z` Tag 并推送。随后由 [Release Workflow](.github/workflows/release.yml) 完成跨平台构建、产物校验和 GitHub Release 正式发布。面向用户的变更说明来自提交中的 `Release-Note` Footer。若已有未发布 Tag 需要重建，可在 Actions 中手动运行该 Workflow 并指定 Tag；已发布版本不会被覆盖。

</details>

## License

NotLate is open source software licensed under the [MIT License](LICENSE).

---

<div align="center">

<sub>Copyright © 2027 <a href="https://github.com/oljc">oljc</a> · <a href="LICENSE">MIT License</a></sub>

</div>

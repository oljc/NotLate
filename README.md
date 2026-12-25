# NotLate

面向 macOS 和 Windows 的轻量托盘式考勤助手。当前已接入本地计划、官方节假日、记录、日志、开机启动、系统通知、外观持久化，以及网站地址、账号和密码的本地保存。验证登录、状态刷新和考勤任务都会创建隔离的企业 WebView，按已观察的 CAS 页面流程认证，完成后释放。验证成功后结果写入 `config.json`，重启后无需重新验证。托盘尚未打卡时展示计划时间，已完成时展示平台返回的实际打卡时间。手动打卡先在本地校验计划与有效时间窗口，未满足时不登录企业平台。本地 OCR 可离线识别登录页图像。密码作为普通本地配置写入应用目录，不回传到界面快照或日志。HTTP 传输风险仍然存在。

## 本地开发

- 安装 [Tauri 2 系统依赖](https://v2.tauri.app/start/prerequisites/)。macOS 需要 Xcode Command Line Tools；Windows x64 需要 MSVC C++ 构建工具、Windows SDK 和 WebView2。
- 使用 `.node-version` 指定的 Node.js LTS 和 `package.json` 中 `packageManager` 指定的 pnpm。使用 fnm 时运行 `fnm install`、`fnm use`。Node 26 不再自带 Corepack，请先按 [pnpm 官方说明](https://pnpm.io/installation) 安装匹配版本。
- 安装 [rustup](https://rustup.rs/)，进入项目后由 `rust-toolchain.toml` 选取 Rust、rustfmt 和 Clippy。Windows 使用 MSVC 工具链。

```sh
pnpm install --frozen-lockfile
pnpm dev
```

`pnpm dev` 同时启动 Tauri 和仅监听 `127.0.0.1:1420` 的 Vite。`pnpm dev:web` 是内部前端入口，普通浏览器不提供桌面 IPC。开发版和本地构建共享应用标识，切换前先从托盘退出旧实例。

`pnpm dev:preview` 使用独立标识 `io.github.oljc.notlate.preview`，只在本地展示界面样例，不联网、不写入计划或记录、不执行考勤。预览与正式开发实例可分开验证，但仍共用 `127.0.0.1:1420`。

首次交互打开应用设置。主题、账号密码、验证结果、最近考勤状态、考勤计划、官方节假日、日期覆盖和执行记录统一写入应用目录下的 `config.json`，诊断日志仍独立写入应用日志目录。保存失败保留上次有效配置；配置损坏时恢复默认并关闭自动执行。开机启动在系统操作成功后才保存偏好：macOS 写入 `~/Library/LaunchAgents/io.github.oljc.notlate.plist` 并以 `--silent` 启动，Windows 写入当前用户 Run 项。之后手动启动显示托盘面板，重复启动激活现有实例。点击托盘图标切换面板，失焦或按 Esc 收起。托盘入口打开考勤计划、执行记录或应用设置。关闭功能窗口仍驻留，使用面板上的退出按钮结束进程。

内置国务院办公厅今年及明年放假安排，并写入 `config.json`。未发布官方安排的年份仅按星期展示并提示，自动计划不会把未知日期当作已确认工作日。默认计划为上班 08:25、下班 17:31；换季日期仍待确认。当前日期计算暂按 UTC+8 候选处理。

## 检查与构建

```sh
pnpm check        # Biome（含格式和导入）、TypeScript、rustfmt、cargo check、Clippy
pnpm test         # Vitest + React Testing Library、Rust 单元测试
pnpm build        # 类型检查、Vite 生产构建、Tauri Release 二进制，不制作安装包
```

可单独运行 `pnpm lint`、`pnpm format:check`、`pnpm typecheck`、`pnpm check:rust`、`pnpm test:watch`（前端）、`pnpm build:web`。`pnpm format` 会改写源文件。提交两个包管理器的锁文件，Rust 编译和测试使用 `--locked`。

默认输出为 `dist/` 和 `src-tauri/target/release/notlate`（Windows 为 `notlate.exe`）。传入 `--silent` 验证仅托盘启动；该参数不会注册系统自启动。验证时检查首次打开、重复运行、托盘切换、Esc、失焦、设置关闭后重建、主题跨窗口同步和显式退出。

## 安装与发布产物

本地构建安装包：

```sh
pnpm exec tauri build --bundles dmg -- --locked          # macOS，生成当前架构 DMG
pnpm exec tauri build --bundles nsis -- --locked         # Windows x64 NSIS
```

正式发布矩阵为 macOS ARM64 DMG、macOS x64 DMG 和 Windows x64 NSIS EXE，目标系统为 macOS 13+ 与 Windows 10 22H2+。V1.0 通过 GitHub Releases 手动下载，不提供自动更新。版本标签 `vX.Y.Z` 才会触发 `.github/workflows/release.yml` 生成草稿 Release 和 SHA-256 校验文件；普通提交不会完整打包。

当前没有商业签名证书：macOS 使用 ad-hoc 签名且未公证，Windows 安装包未签名。系统或企业设备可能拦截安装。SHA-256 只校验文件完整性，不能替代身份签名。不要关闭系统或企业安全控制。Windows 10 常规支持已结束，兼容不代表安全推荐。

macOS 打开未公证应用时，需在系统设置的隐私与安全性中确认。卸载前先从托盘退出，再删除应用；如曾开启开机启动，同时删除上述 LaunchAgent 或 Windows Run 项。

## 工程边界

- `src/`：单入口按窗口标识渲染托盘或功能窗口。`features/{tray,schedule,records,settings}` 承载界面。`components.json` 配置 shadcn/ui，组件源码在 `src/components/ui/`。语义颜色和降级样式在 `src/styles/globals.css`，共享动效在 `src/lib/motion.ts`。
- `src-tauri/src/`：`desktop.rs` 管理原生窗口，`state.rs` 管理业务状态和单一 `config.json` 持久化，`config.rs`、`calendar.rs`、`records.rs`、`scheduler.rs`、`attendance.rs`、`enterprise.rs`、`ocr.rs`、`system.rs`、`storage.rs` 与 `log.rs` 分别处理计划校验、官方日历、记录保留、下次计划计算、执行判断、企业认证与考勤任务、本地 OCR、开机启动与通知、原子写入和脱敏日志，`commands.rs` 提供窄接口。新增 IPC 时同步检查 `build.rs` 的命令清单、`capabilities/` 的本地 WebView 授权、`src/lib/ipc.ts` 的边界校验和两端测试。
- 未开放通用文件、Shell、外部导航或远程 IPC 权限。托盘定位和单实例插件仅在 Rust 中使用。不要通过命令行传递凭据或其他敏感数据。
- 平台目标是 macOS 13+ 和 Windows 10 22H2+（优先 Windows 11）。旧系统 WebView 的 CSS 支持、跨屏缩放与窗口材质需分别实测。Windows 10 常规支持已结束。macOS 原生透明窗口使用 Tauri 的私有 API 选项，不面向 Mac App Store。开发构建不等同于已签名、公证或验收的发行包。

# NotLate

面向 macOS 和 Windows 的轻量托盘式考勤助手。当前为桌面工程基座：提供系统托盘、单实例、应用设置和主题偏好。**尚未接入企业服务，不接收凭据、不查询或提交考勤。** 后续仅用于真实到离岗且企业明确授权的操作，安全传输和验证条件确认前不启用自动执行。

## 本地开发

- 安装 [Tauri 2 系统依赖](https://v2.tauri.app/start/prerequisites/)。macOS 需要 Xcode Command Line Tools；Windows x64 需要 MSVC C++ 构建工具、Windows SDK 和 WebView2。
- 使用 `.node-version` 指定的 Node.js LTS 和 `package.json` 中 `packageManager` 指定的 pnpm。使用 fnm 时运行 `fnm install`、`fnm use`。Node 26 不再自带 Corepack，请先按 [pnpm 官方说明](https://pnpm.io/installation) 安装匹配版本。
- 安装 [rustup](https://rustup.rs/)，进入项目后由 `rust-toolchain.toml` 选取 Rust、rustfmt 和 Clippy。Windows 使用 MSVC 工具链。

```sh
pnpm install --frozen-lockfile
pnpm dev
```

`pnpm dev` 同时启动 Tauri 和仅监听 `127.0.0.1:1420` 的 Vite。`pnpm dev:web` 是内部前端入口，普通浏览器不提供桌面 IPC。开发版和本地构建共享应用标识，切换前先从托盘退出旧实例。

首次交互打开应用设置。选择浅色、深色或跟随系统后，Rust 原子写入应用配置目录下的 `appearance.json`；保存失败保留原设置。之后手动启动显示托盘面板，重复启动激活现有实例。点击托盘图标切换面板，失焦或按 Esc 收起。关闭设置窗口仍驻留，使用面板上的退出按钮结束进程。

## 检查与构建

```sh
pnpm check        # Biome（含格式和导入）、TypeScript、rustfmt、cargo check、Clippy
pnpm test         # Vitest + React Testing Library、Rust 单元测试
pnpm build        # 类型检查、Vite 生产构建、Tauri Release 二进制，不制作安装包
```

可单独运行 `pnpm lint`、`pnpm format:check`、`pnpm typecheck`、`pnpm check:rust`、`pnpm test:watch`（前端）、`pnpm build:web`。`pnpm format` 会改写源文件。提交两个包管理器的锁文件，Rust 编译和测试使用 `--locked`。

默认输出为 `dist/` 和 `src-tauri/target/release/notlate`（Windows 为 `notlate.exe`）。传入 `--silent` 验证仅托盘启动；该参数不会注册系统自启动。验证时检查首次打开、重复运行、托盘切换、Esc、失焦、设置关闭后重建、主题跨窗口同步和显式退出。

macOS 可用 `pnpm exec tauri build --bundles app -- --locked` 生成 `src-tauri/target/release/bundle/macos/NotLate.app`。本地仅做 ad-hoc 签名，不公证、不发布，请遵循系统和企业安全策略。

## 工程边界

- `src/`：单入口按窗口标识渲染，设置按需加载。`components.json` 配置 shadcn/ui，组件源码在 `src/components/ui/`。语义颜色和降级样式在 `src/styles/globals.css`，共享动效在 `src/lib/motion.ts`。
- `src-tauri/src/`：`desktop.rs` 管理原生窗口，`state.rs` 管理外观状态和持久化，`commands.rs` 提供窄接口。新增 IPC 时同步检查 `build.rs` 的命令清单、`capabilities/` 的本地 WebView 授权、`src/lib/ipc.ts` 的边界校验和两端测试。
- 未开放通用文件、Shell、外部导航或远程 IPC 权限。托盘定位和单实例插件仅在 Rust 中使用。不要通过命令行传递凭据或其他敏感数据。
- 平台目标是 macOS 13+ 和 Windows 10 22H2+（优先 Windows 11）。旧系统 WebView 的 CSS 支持、跨屏缩放与窗口材质需分别实测。Windows 10 常规支持已结束。macOS 原生透明窗口使用 Tauri 的私有 API 选项，不面向 Mac App Store。开发构建不等同于已签名、公证或验收的发行包。

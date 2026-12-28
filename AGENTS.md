# AGENTS.md — NotLate

## 1. 项目定位与最高原则

NotLate 是面向 macOS / Windows 的轻量托盘式考勤助手，仅用于真实到岗、离岗情况下经企业授权的考勤操作。

- 优先级：安全与正确性 > 简洁与可维护性 > 资源与性能 > 复用与扩展性。
- 遵循 KISS、YAGNI、DRY、SoC；组合优于继承，约定优于配置。保持单一事实来源。
- 按业务语义抽象，而非机械追求复用次数。共享规则必须统一；不同语义允许少量重复；复杂独立职责即使仅使用一次也可拆分。
- 不引入 DDD、Clean Architecture、DI 容器、通用事件总线、任务引擎或无实际价值的 Service/Manager/Factory/Adapter、单实现接口及冗余包装。
- 优先修复根因，不以补丁、禁用检查、虚假结果或无必要兼容层掩盖问题。不进行无关重构、格式化或依赖升级。

## 2. AI 协作与知识管理

### 上下文加载

按任务逐级读取，不默认扫描整个仓库：

1. 本文件：工程约束与执行权限。
2. `docs/PRD.md`：产品需求、业务规则、验收标准；`docs/TDD.md`：架构、技术方案、数据契约；`docs/DESIGN.md`：视觉、交互、设计规范；`README.md`：安装、开发、构建与使用指南。按任务选择相关章节。
3. 相关源码、类型、IPC、配置、测试及 Git diff。
4. 必要时使用 Skills、MCP 和对应安装版本的官方文档。

文档缺失或与实现冲突时，明确指出；不得虚构内容或擅自改变已确认需求。安全约束始终优先。避免重复读取未变化内容及默认扫描依赖、构建产物、日志。

### 执行方式

- 简单任务：理解 → 修改 → 相关检查；一般功能：分析 → 计划 → 实现 → 验证；复杂任务：必要调研、设计及决策确认 → 实现 → 验证 → 审查。
- 可自主执行范围：当前任务内的代码修改、必要局部重构、已批准依赖安装、测试、构建及本地提交。提交用户可感知变更时必须同步写好 `Release-Note` Footer。
- 需要确认：需求或架构变化、新依赖、核心依赖替换、破坏性契约变化、跨模块重大重构、核心视觉或交互变化、不可逆数据操作、远程 Git 写入及发布。维护者执行 `pnpm release:patch`、`pnpm release:minor` 或 `pnpm release:major` 即授权该次版本提交、Tag 推送与自动发行；AI 不得自行执行发行命令。
- 不覆盖用户未提交的修改，不扩大任务范围。遇到真正阻塞才提问，不要求逐步骤审批。本文不替代运行环境的权限与沙箱限制。
- 优先模型原生能力；Skills 用于补充 Rust/Tauri、React/TS、UI/UX、动效、安全与审查等专业能力；MCP 仅在确需外部信息或操作时使用。Git/CI、Figma 按需调用。避免重叠工具、无效上下文及向外部工具传输企业敏感信息。
- 不为每项任务创建计划、进度、总结文件。交付时简述实际变更、验证结果、未验证项及剩余风险。

### 文档维护

每条规则仅有一个权威定义。长期有效的业务、架构、设计、兼容性、安全及性能结论更新到对应文档；优先修订、删除过时内容而非持续追加。未经验证的推测不得写成结论。需求变更须经用户确认。Git 记录变更历史，GitHub Issues 按需跟踪问题；不默认创建 MEMORY、PROGRESS、TASKS、TODO、LESSONS 等额外文档。

## 3. 技术栈与依赖

- 桌面：Tauri 2 + Rust，使用系统 WebView；前端：React、TypeScript、Vite、Tailwind CSS、shadcn/ui、Motion、Lucide React。
- Rust 是业务状态、规则、调度及持久化的唯一事实来源；React 使用原生状态与轻量 IPC 封装。
- 本地 JSON 持久化，业务数据统一写入单一 `config.json`，无数据库、云服务或独立 Node 后端；不引入 Electron、额外 Chromium、Next.js、Router、Redux、Zustand、TanStack Query、Axios、RHF/Zod、ECharts、i18n 等无当前需求的框架。
- 依赖选择按实际价值评估必要性、现有能力重叠、维护、安全、许可证、体积、运行成本及跨平台支持。优先原生、现有技术栈和官方成熟方案；禁止自行设计密码学算法。
- Tauri 插件、OCR、原生窗口材质等候选实现以 TDD 和实际开发验证为准，候选不等于批准安装。
- 前端仅用 pnpm，固定 packageManager 版本，提交 pnpm-lock.yaml；CI 使用 frozen lockfile。Rust 提交 Cargo.lock，构建使用 --locked。不混用包管理器、不直接修改 node_modules、不建立无必要 monorepo。
- 初始化时选择相互兼容的稳定版本；Node LTS、pnpm、Rust 工具链及核心前端/Tauri 工具链精确固定，普通依赖使用兼容版本范围。GitHub Actions 优先固定完整 commit SHA。禁止长期使用 latest 或无理由预发行版本。
- 功能开发时清理本次废弃依赖；发布前检查漏洞、许可证、重复依赖及体积。安全更新优先；重大升级须确认。不强制 dedupe、删除锁文件或强行解决冲突。不默认引入 Dependabot、Renovate、Knip、depcheck。使用 pnpm outdated/audit/list/why、cargo tree/-d 等现有工具；Rust 漏洞审计方式待落实，cargo tree 不替代漏洞审计。

## 4. 目录与模块边界

按需创建，不提前建立空目录或强制统一模块模板。

```text
src/
  assets/
  components/ui/          # shadcn primitives
  components/             # 跨业务共享组件
  features/{tray,schedule,records,settings}/
  hooks/
  lib/                    # IPC 与通用基础能力
  styles/
  types/
  App.tsx
  main.tsx
src-tauri/
  capabilities/
  icons/
  resources/
  src/
    main.rs
    lib.rs
    commands/
    attendance/
    scheduler/
    calendar/
    integration/
    storage/
    desktop/
    settings.rs
    state.rs
    error.rs
  Cargo.toml
  build.rs
  tauri.conf.json
.github/
```

- 单项目、单前端入口，按窗口 label 渲染；低频模块按需加载。
- 前端依赖方向：入口/窗口 → features → shared；共享模块不得反向依赖业务。跨 feature 通过必要公开接口协作；内部相对路径，跨目录使用 `@/`；不强制 barrel exports。
- Rust 使用轻量模块化单体：commands 薄入口，attendance 业务执行与结果，scheduler 调度，calendar 日历，integration 企业交互，storage JSON，desktop 系统集成，settings/state/error 管理配置、共享状态与错误。业务与基础设施职责分离，避免循环依赖；默认私有、最小可见性。
- 英文语义命名：前端目录及普通 TS 文件 kebab-case，组件文件 PascalCase，Hooks camelCase，shadcn 保持官方命名；TS 变量/函数 camelCase，类型 PascalCase，静态常量 UPPER_SNAKE_CASE；Rust 模块/函数/变量 snake_case，类型/Trait PascalCase，常量 UPPER_SNAKE_CASE；CSS 变量及资源 kebab-case。文档大写命名。保留第三方生成代码惯例，不强制无意义后缀。

## 5. React / TypeScript

- 启用 strict、noUncheckedIndexedAccess、noUnusedLocals、noUnusedParameters、noImplicitReturns、noFallthroughCasesInSwitch、verbatimModuleSyntax、isolatedModules、noEmit、exactOptionalPropertyTypes、noImplicitOverride、noPropertyAccessFromIndexSignature、useUnknownInCatchVariables。
- 局部类型优先推断，关键公共接口显式声明参数与返回类型。外部 JSON/IPC 按 unknown 边界校验；避免 any、非空断言及无依据的 as；禁止 ts-ignore 掩盖问题，expect-error 必须说明原因。使用 import type、判别联合、穷尽检查、satisfies 及必要泛型约束，不做类型体操。
- 函数组件与 Hooks，纯渲染、最小 props、语义化事件、优先命名导出。按职责、复杂度及真实复用拆分，不设机械行数限制。memo 仅在实际性能需求下使用。
- useState 管理局部状态，复杂局部状态按需 useReducer，Context 仅用于必要共享，useRef 保存非渲染状态。派生值直接计算；事件处理用户操作，Effect 仅用于外部同步及生命周期，清理监听器、订阅与定时器。
- 通过 Rust 快照与事件同步业务状态；不复制业务规则，不建立冲突状态，不以乐观假成功代替真实持久化。处理竞态、过期响应及卸载。
- 使用 Biome + TypeScript，不默认引入 ESLint/Prettier。统一 2 空格、100 列、JS/TS 单引号、JSX 双引号、按需分号、尾逗号、单参数箭头按需括号、LF/UTF-8、导入整理。以实际 Biome 支持配置落实。
- const 优先、必要时 let、不使用 var；早返回、现代原生 JS，避免嵌套三元。注释解释原因、业务约束及特殊处理，不重复代码；删除调试输出及废弃注释代码。

## 6. Rust / Tauri / IPC

- 安全 Rust 优先，合理借用，避免无必要 clone。使用 Result/Option/?、强类型、穷尽 match、RAII。生产路径禁止随意 unwrap；expect 仅限有明确依据的不可恢复不变量。正常业务错误不得 panic。默认不使用 unsafe，平台必要例外须最小化并审查安全前提。
- 纯规则同步执行，网络/定时/等待异步执行，阻塞文件、CPU 或系统操作按需隔离。复用 Tauri runtime，不额外建立 Tokio runtime、线程池、Actor 或复杂队列。短锁、避免同步锁跨 await；考勤交互全局互斥，重复触发合并或忽略，释放后重新检查其他任务有效性。
- 任务具备超时、取消、退出清理及失败路径释放；禁止忙循环。调度采用事件驱动动态定时器，不使用 cron 或高频轮询，不强制唤醒系统。
- IPC 使用独立语义命令、必要聚合快照与事件；不建立通用 dispatch/RPC/SDK。commands 负责参数校验、权限与调用；Rust 负责业务校验，前端仅做交互辅助校验。
- Rust 类型为契约源，手工同步必要 TS 类型；修改契约时同时检查字段、枚举、null 与序列化测试。不引入 Specta、ts-rs 或代码生成器。
- Rust 内部 snake_case，Serde 对外字段及枚举 camelCase；错误码 UPPER_SNAKE_CASE。日期 YYYY-MM-DD，计划时间 HH:mm（24 小时），执行时间 ISO 8601 含偏移量；明确 null 与可缺省字段语义。UTF-8，结构化错误不暴露敏感堆栈。
- 使用 rustfmt、Clippy；不默认开启全部 pedantic/nursery 规则。错误按网络、认证、验证码、考勤、超时、集成、存储、系统、未知等语义分类；仅可恢复错误允许有限退避重试，未知执行结果先核实，安全异常立即停止。

## 7. UI 工程

- 以 docs/DESIGN.md 为视觉与交互权威。品牌蓝 #165DFF 克制使用，Zinc 中性色、原生玻璃材质、系统字体、浅色/深色/跟随系统；简体中文界面，不建立 i18n 系统。
- Production-Ready First：任何阶段都按正式上线标准交付文案、交互状态、布局稳定性、动画性能、可访问性、资源生命周期与原生桌面体验。禁止临时文案、临时样式、占位组件和不完整交互。正式模式与开发预览模式严格隔离。研发过程、内部限制和待确认事项不得无必要出现在正式界面。
- Minimal UX Writing、Self-Explanatory UI、Silent Save、Contextual Feedback、Progressive Disclosure：正常操作静默，异常精准反馈，次要信息按需展示。开关和选中态已表达的信息不再用常驻文字重复。设置即时保存，无保存按钮和成功 Toast；业务门禁不得阻止普通本地配置保存。
- Content-Driven Layout、Layout Stability、Zero Unintended Layout Shift、Native-First Interaction、Consistent Interaction States、Optical Alignment：内容决定尺寸，切换与刷新不得闪动、回顶或无关重挂载。图标按钮固定尺寸与点击区域，Hover 不得改变布局。
- Motion Performance、Accessibility by Default、Component Reuse、Progressive Enhancement、Resource Lifecycle Management：简单交互用 CSS，复杂转换用 Motion；优先 transform/opacity；尊重 reduced motion；隐藏窗口停止非必要动画。同类控件复用既有规范，不为规范建设复杂 UI 框架。
- 优先复用 shadcn 官方及经过验证的社区组件/Blocks，按需采用 React Bits 动效源码。审查许可证、依赖、可访问性及性能；保留键盘、焦点及语义，不为单一效果引入整套 UI 库。
- Tailwind 负责布局与常规样式，CSS variables 管理语义 tokens，CVA/cn 管理必要变体，原生 CSS 处理复杂效果。简单过渡用 CSS，复杂交互用 Motion；共享必要动效预设，局部按需定制，优先 transform/opacity。避免同一属性被 CSS 与 Motion 同时控制、重复硬编码及无必要 important。
- 真实模糊优先仅在窗口层实现，内部用半透明语义表面；平台不支持或辅助功能要求时使用不透明降级。尊重 reduced motion，隐藏/卸载时停止动画与监听，不使用持续装饰动画或人为延迟。
- 原生窗口材质是已确认视觉基线：html、body、#root、窗口壳层及新增页面/组件/主题不得用不透明背景覆盖 L0。禁止用 CSS backdrop-filter、静态壁纸、固定渐变或纯色透明层冒充原生毛玻璃。支持原生材质的环境不得误入不透明降级。材质完成必须以真实 Tauri 窗口对照不同桌面背景验收，不能仅凭浏览器预览或属性名称判断。
- 可自主优化对齐、溢出、响应式、焦点、可访问性、边界状态与细节动效；不得擅自简化已确认设计、删除功能或改变品牌、信息架构、核心交互。重大设计变更须确认。
- 配置有效后即时持久化，成功静默，失败原位反馈；业务反馈以真实结果为准。禁止全局无必要 Toast、虚假进度及占位功能。检查实际窗口、主题、缩放、键盘及平台差异；无高保真基准时不得宣称像素级还原。

## 8. 安全、数据与性能

### 安全红线

- 仅在企业授权范围内处理真实考勤，不伪造到离岗、绕过认证、设备验证、风险控制或监督机制。服务端考勤结果与规则权威；自动执行不得历史补打、重复覆盖已确认记录或处理提前离岗警告。未知结果先查询，不盲目重试。
- 企业 WebView 与应用 UI 隔离：独立最小权限 capabilities、CSP、来源及导航限制；不得访问应用 IPC、本地文件、Shell 或应用凭据接口。任务按需创建/销毁，验证会话清理，不持久化企业 Cookie/Token，不做指纹伪装或关闭安全检查。
- 目标站点当前为 HTTP，传输风险仍在；已验证的企业登录流程可在授权环境中发送本地已保存凭据。正式界面不展示研发阶段的传输确认文案。验证码自动化仅限明确授权的流程，识别失败停止当前认证；本地 OCR 须验证准确率及资源开销，不使用外部识别服务。
- 网站地址、账号、密码、验证结果、最近一次真实考勤状态作为普通本地配置写入应用目录下的 `config.json`，与主题、计划、官方节假日、日期覆盖和执行记录一并按顶层字段分组保存，复用现有原子写入并限制文件权限。接受本机明文存储风险，不引入专用凭据加密、系统密钥库或额外凭据模块。禁止向前端快照、日志、错误信息和测试输出返回完整已存密码；密码框默认遮蔽。设置页可按需读取已存密码用于显示切换，不得写入快照、日志或其他窗口。验证成功后持久化，仅在认证信息变化或企业平台明确返回凭据失效时要求重新验证。
- 输入与 IPC 参数校验、最小文件权限、敏感信息脱敏；不得提交或记录真实密码、密钥、会话、验证码等敏感信息，不向第三方传输企业数据。CI 权限最小化，审查依赖供应链与许可证。
- 业务数据统一写入单一 `config.json`，原子写入，无默认备份快照。配置损坏恢复默认并关闭自动执行、明确提示。破坏性操作须确认。记录滚动保留 30 天；诊断日志独立存储，不纳入 `config.json`，UTF-8，生产 INFO/WARN/ERROR、开发 DEBUG，目标单文件 2 MB、最多 5 份，不上传。

### 性能与生命周期

- Rust + 托盘常驻；托盘窗口按需创建后隐藏复用，功能窗口按需创建/销毁，企业 WebView 每任务创建/销毁，OCR 按需初始化并释放。静默自启动不提前加载无必要前端。
- 无后台高频轮询、永久企业会话、常驻 OCR 或重复监听。启动/唤醒/配置变化/任务结束等事件重算计划；网络按需探测，不自动控制 VPN。隐藏窗口停止非必要 UI 定时器及动画。
- 资源由创建者负责，React cleanup、Rust RAII/Drop、任务取消及异常路径释放。避免无必要拷贝、分配、锁竞争、重渲染及布局抖动；按需加载、tree shaking、选择性导入组件/图标/插件功能。Release 优化参数以实际基准为准。

以下为待实测的初始预算（目标 / 上限），不是已达成指标：

| 指标 | 目标 / 上限 |
|---|---|
| 空闲内存（含相关 WebView） | 50 / 100 MB |
| 空闲 CPU | 0.1% / 0.5% |
| 冷启动 | 500 ms / 1.5 s |
| 托盘首次打开 | 300 / 800 ms |
| 托盘再次打开 | 100 / 200 ms |
| 功能窗口打开 | 500 ms / 1 s |
| 安装包（不含 OCR 模型及运行时） | 15 / 30 MB |
| 诊断日志 | 约 10 MB |

使用现有构建输出、Cargo 内置能力及 OS 资源监视工具，不默认增加性能分析依赖。不牺牲安全、正确性或已确认体验换取指标；超预算须定位原因并报告，不能静默放宽。

## 9. 测试与质量门禁

风险驱动测试：Rust Test + Vitest + React Testing Library（必要 DOM 环境作为开发依赖），辅以 macOS/Windows 原生人工验收。不默认引入 Jest、Cypress、Playwright、Storybook、独立 Mock Server 或复杂 E2E 基础设施。

- 优先覆盖时间窗口、工作日/调休、跨日、休眠恢复、调度取消、重复触发、未知结果、超时、原子写入、损坏恢复、记录清理、IPC 契约及关键 UI 交互。关键 Bug 补回归测试，不追求形式化覆盖率。
- 前端测试就近 `*.test.ts(x)`，共享 setup 按需置于 `src/test/`；Rust 单元测试 `#[cfg(test)] mod tests`，跨模块集成测试置于 `src-tauri/tests/`。
- 测试命名描述行为与结果，Arrange/Act/Assert，固定或可控时钟、隔离临时目录、独立数据；避免依赖顺序、共享可变状态、任意固定等待及过度 Mock。企业测试使用模拟或明确授权测试环境，不产生虚假考勤。

| 门禁 | 适用 | 要求 |
|---|---|---|
| L1 | 局部样式、文案、小修复 | 相关格式/静态检查、受影响类型与功能验证、diff 审查 |
| L2 | 功能、IPC、模块调整 | 受影响技术栈完整静态检查、相关单元/集成测试、必要构建与运行、业务验收、安全及回归审查 |
| L3 | 发布、重大架构变更 | 全量检查与测试、跨平台构建和实际运行验收、安全/依赖审计、性能预算、安装/启动/退出/卸载、产物校验 |

计划统一脚本：`pnpm lint`、`pnpm format`、`pnpm format:check`、`pnpm typecheck`、`pnpm check`、`pnpm test`、`pnpm test:watch`；Rust 在 `src-tauri` 执行 `cargo fmt --all -- --check`、`cargo check --locked`、`cargo clippy --locked --all-targets -- -D warnings`、`cargo test --locked`。CI 检查不得自动修改源码。脚本以初始化后的实际配置为准，不假定已存在。

完成标准：功能真实接入并满足验收要求，无临时占位、无本次引入的已知错误，适用门禁通过，安全约束满足，清理废弃代码，必要文档同步。未执行检查不得声称通过；环境、权限或平台限制必须明确披露，阻塞问题未解决不得标记完整交付。

## 10. Git 与发布

- Trunk-Based：main 为主，必要时使用短期 feat/、refactor/、experiment/ 分支；不维护长期 develop/release/hotfix 分支。外部贡献通过 Fork + PR。
- Conventional Commits：`type(scope): description`，scope 可选，英文动词原形、小写开头、不加句号，单提交聚焦逻辑完整变更。类型 feat/fix/refactor/perf/style/docs/test/build/ci/chore/revert；破坏性变更使用 ! 或 BREAKING CHANGE。不默认安装 Husky、Commitlint、lint-staged。
- 用户可感知变更必须在提交说明中包含独立 Footer：`Release-Note: <准确、自然、具体的中文说明>`。说明只写用户能感知的实际变化，禁止虚构功能、夸大改进或使用“更新界面”“修复问题”一类空泛描述。纯内部维护使用 `Release-Note: skip`。分类默认由提交类型推断：feat→功能新增，fix→问题修复，perf→性能优化，破坏性变更→重要变更；必要时追加 `Release-Note-Category: feature|improvement|fix|performance|security|breaking`。`cliff.toml` 引入前的历史提交可缺少该 Footer，此后每个提交都必须提供。
- 开始任务检查 status/diff，保护用户修改，仅暂存本次已审查文件，避免 git add .；不提交敏感数据、本地配置、日志、构建产物。若暂存区已有用户内容或归属不明，停止提交并确认。
- 自主权限：status/diff/log/fetch、指定文件 add、通过门禁后的本地 commit、必要短期分支。pull/push/merge/rebase、正式 Tag、GitHub Release 需要确认。禁止擅自 force push、reset --hard、clean -fd、重写历史或解决归属不明的冲突。
- SemVer。版本发行只通过 `pnpm release:patch`、`pnpm release:minor`、`pnpm release:major`：同步 `package.json`、`src-tauri/Cargo.toml`、`src-tauri/Cargo.lock`，`tauri.conf.json` 继续引用 `../package.json`；用 git-cliff 生成并写入 `CHANGELOG.md`，提交 `chore(release): prepare vX.Y.Z` 后创建 Tag 并推送。禁止 CI 反向修改已发行 Tag 对应的源代码。
- `CHANGELOG.md` 与 GitHub Release Notes 同源，均来自 Release-Note Footer 与 git-cliff。分类为重要变更、功能新增、体验优化、问题修复、性能优化、安全改进；空分类隐藏，相同说明去重，并保留提交链接。内部变更不进入用户日志。
- 正式 Tag `vX.Y.Z` 触发 GitHub Actions：校验版本与日志、跨平台构建与测试、上传 `NotLate-macos-arm64.dmg`、`NotLate-macos-x64.dmg`、`NotLate-windows-x64.exe` 与 `SHA256SUMS.txt`。Draft Release 仅作为资产校验前的临时状态，全部门禁通过且资产完整后自动正式发布。已发布版本禁止覆盖；旧版本重试不得抢占 Latest。不引入 semantic-release、Changesets、Release Please、外部发布服务或 AI API。
- 发布矩阵：macOS arm64/x64 独立 DMG、Windows x64 NSIS EXE；目标 macOS 13+、Windows 10 22H2+（优先 Windows 11）。旧系统兼容性及 Windows 10 安全支持风险须披露。
- 发布前由发行命令与 CI 执行检查、测试、版本一致性、日志校验和产物校验。V1.0 手动更新，不建设更新服务器。
- 无商业签名证书：macOS ad-hoc（未公证）、Windows 未签名。不得关闭系统或企业安全控制；明确发布风险。SHA-256 校验完整性，不等同于身份签名。

## 11. 当前实施状态

本文件记录已确认工程决策，不代表项目已初始化、依赖已安装或测试已通过。docs/PRD.md、docs/TDD.md、docs/DESIGN.md 须实际落盘并核对。按用户决定，不单独建设 PoC；在真实开发中验证并受控修正。HTTP 安全传输、企业授权集成契约、OCR、WebView 隔离和会话释放、原生电源事件、窗口材质、跨平台构建及性能预算均须实际验证。具体版本、插件、超时/重试参数不得擅自补定。已确认的默认考勤计划为上班 08:25、冬季下班 17:31、夏季下班 18:01；换季日期仍待企业确认。

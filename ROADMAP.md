# OneAI 开发路线图与进度看板

## 1. 当前阶段
- **三大核心工作流**：P0 至 P2 已完成。P3 编辑与导出已完成开发和本地验证，公众号编辑器粘贴待手工验收。P4 已加入视频与 Markdown 批注确认投递试点，提示词模板库与写作看板待开发。[三大核心工作流规划](docs/plans/2026-12-05-three-core-workflows.md)
- **视频制作方式**：新建视频项目支持 Remotion 动画和 OpenChatCut 剪辑。两条路径已用测试素材验证，实际素材和 OpenChatCut 人工批准待验收。[实施与验收](docs/plans/2026-12-05-video-production-workflows.md)
- **独立网络工具（进行中）**：2026-11-17 01:52 真实 WebView2 验收发现并修复初始 data URL 被拦截的白屏，改用固定应用协议；结果改为可读状态卡片，不再展示 JSON。Release 版实际检测、IPC、11 张卡片、网络失败、IPv6 超时、重复检测、按钮恢复和无横向溢出检查通过，配置脱敏两项 Rust 测试通过。Windows Computer Use 内核初始化故障仍阻塞原生保存／取消／关闭交互，不标记全部完成。详细证据与限制见 [验证记录](D:/GitHub/OneAI/tools/network-check/VALIDATION.md) ，使用见 [工具说明](D:/GitHub/OneAI/tools/network-check/README.md) 。
- **阶段**：Phase 27 - 多账号配置与全链路性能 / 启动体验优化；Phase 26 参照效果图重做顶栏与侧栏（第一至三步已完成）
- **状态**：启动空白框消除与窗口状态记忆（`window-state.ts`）、历史会话对 Codex `archived_sessions` / `.jsonl.zst` 及多账号目录支持、AI CLI 进程退出状态闭环、`QuotaService` 按需 `agy` 子进程调用与多账号配置热监听、Preload 键集合同步校验与生产 CSP 均已完成并通过自动回归与端到端检查；多账号真实浏览器登录流程、桌面实际观感与中文输入法仍待手工验收

## 2. 进度看板

### 已完成
- [x] 2026-12-07 07:53 降低首页光场 Canvas 重绘频率，缩小终端 WebGL 缓存。两轮本机 Electron 离屏对照中，首页播放时进程 CPU 开销下降约 25%–28%，8 路模拟输出时 GPU 进程私有提交内存减少约 97–125 MiB，渲染进程 CPU 开销上升。生产构建、10 项定向界面回归及 Windows x64 安装包完整性检查通过，解包应用以独立配置启动成功，覆盖安装待验证。
- [x] 2026-12-06 18:45 发布 OneAI 3.0.6：精修左侧导航栏（品牌区改为紧凑左对齐单行与左对齐问候语、底栏升级轻玻璃工具坞、空任务项目卡片收紧并去掉占位文案）；重构文件夹「+」CLI 径向轮盘选单（抽出 `radialPalette.ts` 纯几何与配色模块，新增无缝分瓣圆环、CLI 品牌色外缘弧、中心能量槽与激光束连接及最短角追踪）。验证：`tsc`、`check:i18n`（1674 键零缺失）、`check:main`（93/93）、`check:ui`（1049/1049）与 `build:win`（已签名 `OneAI-Setup-3.0.6.exe`）通过。[功能说明](D:/GitHub/OneAI/docs/features.zh-CN.md)
- [x] 2026-12-06 15:52 发布 OneAI 3.0.5：升级左侧导航栏 AI 指挥台科技感视觉（覆盖全部明暗、护眼与编辑器主题并保持 macOS 圆角填充选中态）；会话面板卡片模型名后补充推理等级；Antigravity CLI 已知模型支持上下文窗口推断与 `Ctx` 百分比进度条；Codex 交互式启动默认注入 `--no-alt-screen` 复用原生回滚与滚动动画；修复普通终端（`.xterm-viewport` 原生 `scroll`）与备用屏（捕获阶段 `wheel` 与 `PageUp/PageDown`）上翻后缺失回到底部按钮的问题；Claude Code 备用屏一键回顶自动迭代 `Ctrl+Home` 直达虚拟列表真实顶部，一键回底同步首帧重绘播放缓动滑入与触底回弹动画。验证：`tsc`、`check:i18n`、`check:main`、`check:ui` 与 `build:win`（`OneAI-Setup-3.0.5.exe`）通过。[功能说明](D:/GitHub/OneAI/docs/features.zh-CN.md)
- [x] 2026-11-25 09:54 接入基于 GitHub Releases 的软件更新提示与应用内自动更新（`electron-updater`、`updater.ts`、`UpdateModal.tsx`、`Sidebar.tsx`、`SettingsModal.tsx`）：启动约 6 秒后静默检查新版本，侧栏版本号旁与折叠态底部显示提示徽标，弹窗支持查看更新说明、应用内下载进度、立即重启覆盖安装（运行中终端先确认）与忽略此版本；「设置 → 关于」提供手动检查与自动检查开关；便携版、开发模式或线上缺少 `latest.yml` 时自动降级为 Releases API 检查并跳转浏览器下载。[功能说明](D:/GitHub/OneAI/docs/features.zh-CN.md)
- [x] 2026-11-24 00:38 额度、会话用量、系统资源与时钟从顶栏移到终端下方的两行状态栏（`StatusBar.tsx`），所有 CLI 展示一致；上行为任务运行状态、5h / 7d / Ctx 进度条（按已用比例填充，绿 / 黄 / 红）、模型与时钟，下行为 Tokens / Cache / Cost 与 CPU / GPU / Mem / Net；顶栏只保留导航与操作，时钟动态降级逻辑改为状态栏容器查询；新增「设置 → 时间 → 显示状态栏」开关。[功能说明](D:/GitHub/OneAI/docs/features.zh-CN.md)
- [x] 2026-11-23 19:41 OneAI 2.2.6 加入繁体中文。首次启动和设置可选择「繁體中文」，系统按中文文字系统或地区预选，切换即时更新界面和中文农历。版本同时包含 Dashboard、顶栏与侧栏修复。[功能说明](D:/GitHub/OneAI/docs/features.zh-CN.md)
- [x] 2026-11-23 19:28 修复左侧导航交互：切换到已有 PTY 时保留运行或等待状态，关闭右键菜单时焦点回到对应按钮，侧栏拖宽在失焦或按 Esc 时取消并支持键盘调宽，历史会话按 CLI、账号与会话 ID 匹配。[功能说明](D:/GitHub/OneAI/docs/features.zh-CN.md)
- [x] 2026-11-23 18:47 修复顶栏跨 CLI 取值：Codex 从匹配的任务日志读取用量和模型，按时长识别额度窗口。Claude Code 校验 statusLine 会话归属。Kimi、Antigravity 与 Grok 的缺失或失效额度显示未知。Pi 和 Antigravity 标注最近会话来源，`Ctx` 悬停提示区分请求估算，系统统计显示 GiB、KiB/s 和 MiB/s。[功能说明](D:/GitHub/OneAI/docs/features.zh-CN.md)
- [x] 2026-11-23 18:36 修复 Dashboard 统计与下钻：按账号和会话 ID 去重 Codex 文件副本，Pi 按请求汇总原生费用与估算费用，价格覆盖率按实际可计价 Token 计算。模型下钻筛选到具体模型，热力图与环比使用当前筛选的最早日志，「全部」趋势保留完整月份。[功能说明](D:/GitHub/OneAI/docs/features.zh-CN.md)
- [x] 2026-11-22 00:49 移除顶栏右上角用量统计按钮并将顶栏时间组件加粗显示（[Topbar.tsx](D:/GitHub/OneAI/src/renderer/src/components/Topbar.tsx)、[App.tsx](D:/GitHub/OneAI/src/renderer/src/App.tsx)、[en.ts](D:/GitHub/OneAI/src/shared/en.ts)、[AGENTS.md](D:/GitHub/OneAI/AGENTS.md)、[docs/features.zh-CN.md](D:/GitHub/OneAI/docs/features.zh-CN.md)、[docs/features.md](D:/GitHub/OneAI/docs/features.md)、[check-ui.mjs](D:/GitHub/OneAI/scripts/check-ui.mjs) ）：① 从 `Topbar` 移除 `BarChart3` 用量统计按钮及其 `onOpenUsage` / `handleOpenUsage` 接线和不再使用的两条顶栏译文（旧版 `UsageModal` 仍保留 `Ctrl + Shift + U` 快捷键与 `usage:stats` IPC）；② 将顶栏时钟组件 `#oneai-topbar-clock` 及两组离流尺寸测量占位节点 `timeMeasureRef` / `fullMeasureRef` 同步由 `font-medium` 改为 `font-bold`，保证加粗后动态降级测量准确；③ 同步更新文档、补全 `check-ui.mjs` 回归断言。验证：`tsc`、`check:i18n`（686/700）、`check:main`（9/9）、`check:ui`（442/442）与 `build:win` 通过；真实桌面端加粗时钟观感待手工验收。
- [x] 2026-11-22 00:28 顶栏时钟改按实际剩余空间动态显示与两级降级（[Topbar.tsx](D:/GitHub/OneAI/src/renderer/src/components/Topbar.tsx)、[index.css](D:/GitHub/OneAI/src/renderer/src/index.css)、[docs/features.zh-CN.md](D:/GitHub/OneAI/docs/features.zh-CN.md)、[docs/features.md](D:/GitHub/OneAI/docs/features.md)、[check-ui.mjs](D:/GitHub/OneAI/scripts/check-ui.mjs) ）：① 移除 `index.css` 中固定 `@container topbar (max-width: 132rem)` 时钟隐藏断点；② 在 `Topbar.tsx` 通过离流占位测量 + 8px 滞回实现 `resolveClockDisplayMode`（最大化且开启日期且空间充足时显示完整日期与农历，空间不足先退为 `HH:MM:SS`，无剩余空间时隐藏，短任务名或无 `Cost` / Dashboard 等空位场景自动复用空间）；③ 同步更新中英文功能文档与 `check-ui.mjs` 回归用例。验证：`tsc`、`check:i18n`、`check:main`（9/9）、`check:ui`（440/440）与 `build:win` 通过；真实桌面窗口动态缩放与短任务名场景观感待手工验收。
- [x] 2026-11-22 00:08 侧栏新增 `Dashboard` 入口及右侧主视窗分析页（[Sidebar.tsx](D:/GitHub/OneAI/src/renderer/src/components/Sidebar.tsx)、[DashboardView.tsx](D:/GitHub/OneAI/src/renderer/src/components/DashboardView.tsx)、[dashboardMetrics.ts](D:/GitHub/OneAI/src/renderer/src/dashboardMetrics.ts)、[usage-stats.ts](D:/GitHub/OneAI/src/main/usage-stats.ts)、[model-pricing.ts](D:/GitHub/OneAI/src/main/model-pricing.ts)、[quota-service.ts](D:/GitHub/OneAI/src/main/quota-service.ts)、[Topbar.tsx](D:/GitHub/OneAI/src/renderer/src/components/Topbar.tsx)、[TerminalViewport.tsx](D:/GitHub/OneAI/src/renderer/src/components/TerminalViewport.tsx)、[App.tsx](D:/GitHub/OneAI/src/renderer/src/App.tsx) ）：① 侧栏品牌头部下方、任务列表上方新增 `Dashboard` 菜单（展开与折叠图标栏均保留入口），支持 `Ctrl + Shift + D` 全局切换；切换时终端以 `display: none` 后台保活，切回时自动重算行列与刷新；② 主进程新增 `dashboard:stats` IPC（缓存升至 `v4` 并提取 `cwd` 与 Pi 原生费用）、`model-pricing.ts` 公开费率估算及 `parseAgyUsageGroups` 独立多分组额度快照（`Gemini Models`、`Claude and GPT models`、`Gemini 4 Argon`）；③ 渲染端实现 `DashboardView`（总览 365 天 / 今日 / 7d / 30d / 全部、Agent / 项目 / 账号筛选、4 张对比 KPI 卡、12 个月斜线缺失标记热力图、Token / 成本 / 去重 Session 趋势图、可点击下钻 Top 5 分布、Token 构成环形图、多账号 / 多分组实时配额卡、可排序模型明细表与活动任务快速跳转）；④ 同步更新 `en.ts`、`AGENTS.md`、`docs/features*.md`、`check-main.mjs` 与 `check-ui.mjs`。验证：`tsc`、`check:i18n`、`check:main`（9/9）、`check:ui`（436/436）与 `build:win` 通过；真实桌面多 CLI 数据与各主题视觉手感待手工验收。
- [x] 2026-11-21 23:29 修复 Antigravity 额度分组错配与多 CLI 额度 / 上下文状态边界问题，并将顶栏会话指标升级为跨 CLI 通用展示（[quota-service.ts](D:/GitHub/OneAI/src/main/quota-service.ts)、[InlineQuotaText.tsx](D:/GitHub/OneAI/src/renderer/src/components/InlineQuotaText.tsx)、[types.ts](D:/GitHub/OneAI/src/shared/types.ts)、[index.css](D:/GitHub/OneAI/src/renderer/src/index.css) ）：① Antigravity 按所选模型精确匹配 `Gemini Models`、`Gemini 4 Argon` 与 `Claude and GPT models`（解决 `Orchestrator (Neon)` / `Orchestrator (Argon)` 被误判到 `Claude and GPT models` 且已过期重置窗口不回 100% 的问题），配置切换立即重算分组且不重复拉起 `agy -p /usage`；② 修复 Claude Code `Ctx: 0%` 被假值判断吞掉、新建空会话覆盖 `rate_limits` 及 `status` 阈值未过滤 `-1` 的问题，修复 Codex `codex-auto-review` 子会话污染模型 / tokens 与缺失窗口误报 `100%` 的问题，修复 Kimi 失败回落假 `100%` 并去掉构造器初始 `100%` 占位；③ 新增通用会话指标 `Tokens: in ..., out ..., cache ...`、`Cache: ...%` 与独立 `Ctx` 展示（覆盖 Claude Code、Codex、Antigravity 与 Pi），同步更新 `.topbar` 容器查询断点、`en.ts`、`docs/features*.md`、`check-main.mjs` 与 `check-ui.mjs`。验证：`tsc`、`check:i18n`、`check:main`（8/8）、`check:ui`（419/419）及 `build:win` 通过；真实多 CLI 活跃会话下的桌面顶栏实测待手工验收。
- [x] 2026-11-21 21:54 顶栏右上角新增项目目录树按钮（支持 `Ctrl + Shift + E`）：从右侧滑出 VS Code 风格目录树抽屉（[ProjectTreeDrawer.tsx](D:/GitHub/OneAI/src/renderer/src/components/ProjectTreeDrawer.tsx) 与 [project-tree.ts](D:/GitHub/OneAI/src/main/project-tree.ts) ），覆盖在终端上方不挤压终端宽度；按层懒加载当前项目目录、文件夹在前自然排序、弱化显示隐藏与构建/依赖目录、单层上限 500 项并阻断越界及循环符号链接；支持筛选已展开节点、刷新、全部折叠、单击预览文件、行内/右键插入带安全引号的相对路径到终端、复制路径及在资源管理器中定位；同步更新设置页快捷键、`en.ts`、`AGENTS.md`、`docs/features*.md`、`check-main.mjs` 与 `check-ui.mjs`。验证：`tsc`、`check:i18n`、`check:main`（7/7 通过）、`check:ui`（418/418 通过）及 `build:win` 通过；真实桌面各主题观感与资源管理器定位待手工验收。
- [x] 2026-11-21 12:26 版本号升到 2.2.5（`package.json` 与 `package-lock.json`），生成安装包 `OneAI-Setup-2.2.5.exe`（85324787 字节），随 GitHub Release `v2.2.5` 发布；包含 7d 重置时间「4d 2h 47m」写法与打字 / 改尺寸不再误判为运行中。
- [x] 2026-11-21 12:24 任务状态排除用户动作引起的输出：键盘输入或终端尺寸变化后 1 秒内的输出（打字回显、改尺寸后的整屏重绘）不计入运行中（`taskStatus.ts` 的 `USER_ECHO_MS`，`TerminalViewport` 发往 PTY 的写入与改尺寸统一经 `writePty` / `resizePty` 记录），避免在任务里打字或调整窗口后 4 秒响提示音、状态在等待输入与运行中之间来回跳；回归检查确认初次绘制与切换任务会连续触发多次尺寸同步。验证：`tsc`、`check:i18n`、`check:main`（6 通过）、`check:ui`（新增按键后 1 秒内算回显、超过 1 秒恢复计入两项）通过，安装包已重建；真实 CLI 下的效果待手工确认。
- [x] 2026-11-21 12:14 顶栏 7d 额度重置时间改为与 5h 一致的写法（如「4d 2h 47m」，不足一天时省略天数），不再显示「4d 02:47」。验证：`tsc`、`check:main` 通过，安装包已重建。
- [x] 2026-11-21 12:08 版本号升到 2.2.4（`package.json` 与 `package-lock.json`），生成安装包 `OneAI-Setup-2.2.4.exe`（85324563 字节），随 GitHub Release `v2.2.4` 发布；包含 7d 重置时间英文格式、提示音与音乐播放器默认值调整、新增 One Dark 主题。
- [x] 2026-11-21 11:58 顶栏 7d 额度重置时间改为英文格式（如「4d 03:05」，不再显示「4 天」），删除两条不再使用的译文；任务完成提示音默认改为开启，「仅在后台任务时响」默认改为关闭，音乐播放器默认隐藏（已保存过设置的用户保留原值）；编辑器配色新增 One Dark（色值取自 Atom One Dark，终端配色同步，主题共 25 个）；同步 `docs/features*.md` 与两份 README。验证：`tsc`、`check:i18n`、`check:main`（6 通过）、`check:ui` 通过，安装包已重建。
- [x] 2026-11-21 11:48 版本号升到 2.2.3（`package.json` 与 `package-lock.json`），生成安装包 `OneAI-Setup-2.2.3.exe`（85319100 字节），随 GitHub Release `v2.2.3` 发布；包含任务状态截图式展示、「等待输入」状态、顶栏去掉任务状态，以及 2.2.2 之后的空闲判定与提示音时机调整。
- [x] 2026-11-21 11:46 任务状态改为截图式展示并恢复「等待输入」：侧栏任务行左侧放 16px CLI 图标，状态以「圆点 + 文字」跟在标题后；新增 `waiting` 状态，运行中静默 4 秒转为等待输入（绿色实心圆，提示音在此刻响），再有输出回到运行中，刚启动未干活为空闲（灰色空心圆）；顶栏去掉任务状态徽标及其容器查询。验证：`tsc`、`check:i18n`、`check:ui`（新增各状态侧栏文字、顶栏无状态、空闲空心 / 等待输入实心断言）通过，安装包已重建；实际界面观感待手工确认。
- [x] 2026-11-19 09:44 完成提示音与状态点同步：运行中转空闲的那一刻响（不再等静默 10 秒，未读标记仍等 10 秒）；运行中或空闲的任务进程退出时也响，启动中退出（重启旧进程、启动即失败）不响；抽出 `notifyDoneSound` 共用「仅后台任务响」判断；同步设置页提示、英文译文与 `docs/features*.md`。
- [x] 2026-11-19 09:34 任务状态分档判定：状态点静默 4 秒回到空闲（`IDLE_AFTER_MS`），未读标记与完成提示音仍等静默 10 秒（`DONE_NOTIFY_AFTER_MS`，期间恢复输出则继续等待）；轮询间隔 2 秒改 1 秒；同步 `docs/features*.md`。
- [x] 2026-11-19 09:22 任务状态简化：启动后默认「空闲」，仅在持续有输出时显示「运行中」，输出静默 10 秒回到空闲；启动 / 重启后 5 秒内的输出不计入运行中（`STARTUP_GRACE_MS`）；删除从未使用的 `waiting`（等待输入）状态及其文案、译文与检查项。
- [x] 2026-11-19 09:15 版本号升到 2.2.2 并生成安装包 `OneAI-Setup-2.2.2.exe`（85319058 字节），随 GitHub Release `v2.2.2` 发布；包含运行中转圈、任务完成提示音、休息提醒称呼与输出静默判断修复。

### 待办 / 后续增强
- [ ] Markdown 排版预览与预览编辑尚未实现；待确认「预览中直接编辑」或「源码与预览并排」的交互方式，当前仅支持源码编辑。
- 玻璃雨珠与雷电位置的实际动态观感待用户验收；实现、雨效回归、完整界面回归与 Windows 安装包构建均已完成。
- [ ] 桌面验收白噪音（设置 → 提醒）：雨声 / 风声 / 棕噪音的实际听感与音量曲线、「跟随雨雪」切换时的淡入淡出、启动后首次点击才出声的自动播放限制。
- [ ] 桌面验收最新 macOS Liquid Glass 全局视觉、三档玻璃材质切换、工作区背景（6 套内置 macOS 壁纸、自定义本地图片、可见度 / 模糊度与透明终端叠加）、全工作区雨雪效果（雨景与雪景默认关闭、独立开关及 0% ~ 100% 强度调节）以及运行中任务卡片环绕流光边框的实际桌面观感与核显占用。
- [ ] 桌面验收 26 款 CLI 官方图标观感、右键任务卡片「一键审核」在真实 CLI 启动就绪后的自动投递审核体验，以及「设置 → 时间」工作时间段与自定义问候语的桌面观感。
- [ ] 桌面验收 2.3.2 新交互：目录树「Git 提交」弹窗的实际提交与 diff 观感、侧栏文件夹「+」菜单按首字母排序及 hover 霓虹流光框视觉手感，以及无 Node.js / 低版本 Node.js 环境下欢迎页 Pi 的提醒与跳转。
- [ ] 桌面验收欢迎页常用 CLI 自动安装：在未安装对应 CLI 的 Windows 环境下实测多选串行执行官方 PowerShell 脚本、实时日志、停止安装、安装完成后自动刷新注册表 `PATH` 检出，以及未装 Git 时的提示与下载跳转。
- [ ] 2026-11-27 16:25 外部用户反馈「打开最新版后卡住，需强制结束进程」，待复现。用与 GitHub 发布资产 SHA-256 一致的 v2.2.10 在 Windows 11 独立配置下测试启动、恢复系统终端、两轮 6,000 行输出和 Dashboard，以及默认更新检查开启时空闲 130 秒。446 次界面到主进程往返均响应，最长 72 ms，诊断日志没有阻塞或渲染无响应记录。反馈设备、触发条件和日志待确认。
- [ ] 目录树「复制文件」已实现并通过界面与 Windows 文件数据格式检查，实际粘贴到资源管理器待验证。
- [ ] 桌面验收软件更新真实升级链路：发布包含 `OneAI-Setup-<version>.exe`、`latest.yml`（及 `.blockmap`）的新版 GitHub Release 后，从已安装的旧版触发检查、应用内下载进度与重启覆盖安装，确认新版本正常启动且工作区与设置保留。
- [ ] 桌面验收底部状态栏：安装新版后在 Claude Code、Codex、Antigravity、Pi 与系统终端下核对状态栏两行内容、进度条观感与各主题配色、窗口缩窄时的收起顺序、日期时钟的显示与收起，以及关闭「显示状态栏」后终端行数恢复。
- [ ] 桌面验收 `Dashboard` 页面（`Ctrl + Shift + D`）：核对本机真实 Claude Code / Codex / Antigravity / Pi 会话扫描速度与数据准确性（去重 Session 数、Tokens、估算费用与价格覆盖率、12 个月热力图与多分组 Antigravity / 多账号实时配额卡），确认各主题配色观感及从 Dashboard 切回运行中终端时的焦点与 PTY 重绘手感。
- [ ] 桌面实测顶栏通用会话指标与多 CLI 额度展示：在 Claude Code、Codex、Antigravity（含 `Orchestrator (Neon)` / `Gemini 4 Argon` / `Claude` 模型切换）及 Pi 下验证 `Tokens: in/out/cache`、`Cache: ...%` 与 `Ctx`（含 `0%` 与纯 token 数量显示）实时刷新、悬停提示与各窗口宽度收起效果。
- [ ] 桌面验收顶栏右上角项目目录树抽屉（`Ctrl + Shift + E`）：各主题下树节点与缩进引导线观感、在资源管理器中定位（`shell.showItemInFolder`）、插入相对路径至运行中 CLI 终端的实际手感，以及不同窗口宽度下的顶栏表现。
- [ ] 手工验收英文界面与首次引导：全新用户数据目录下启动，确认语言弹窗、欢迎页、空状态和各弹窗的英文排版（长文案是否撑破布局）；主进程文案（额度提示、启动错误）在切换语言后的刷新时机（额度提示最多延迟一个 30 秒轮询周期）。
- [ ] 待确认：英文译文由程序员自行撰写，发布前建议请英文母语者通读一遍。
- [ ] 桌面验收本周用量面板与新主题：弹窗与方块图在各主题下的实际观感与窗口宽度表现（自动检查只核对 DOM、对比度和颜色差异，没有截图查看）；Codex 的模型名在有真实主会话时是否正确（本机只有一个 `codex-auto-review` 子会话，`turn_context.model` 字段位置按该会话验证）；休息提醒语音的实际播报。
- [ ] 待确认：用量面板对 Codex CLI（会话来源 `cli`）的模型识别未实测，本机只有 `vscode` 与 `guardian` 来源的会话；较新 Codex 版本把线程投影到 SQLite（`thread_history_1.sqlite`，164 个线程，部分日期如 11-08 ~ 11-10 的会话文件已不在磁盘上），要补全需引入 SQLite 读取依赖。
- [ ] 待决定：用量面板暂不含 Kimi Code（本机会话目录已空，没有样本；官方文档只说逐条记录在 `agents/main/wire.jsonl`，未说明 token 字段；用户当前没有付费账号，无法生成样本）与 OpenCode（本机未安装，存储方式在 JSON 文件与 `opencode.db` SQLite 之间说法不一，若是 SQLite 需引入读取依赖）；Claude Code 日志无费用字段，面板只显示 Tokens，不换算美元。
- [ ] 在 Windows 桌面端实际运行满 60 分钟，确认中文语音开关、提醒弹框与关闭后重新计时。
- [ ] 手工验收主题三档切换、系统外观联动、终端配色及重启恢复，以及真实 CLI 长模型名称和额度消息下的顶栏体验；自动检查使用组件夹具，未启动真实 PTY。
- [ ] 手工验收 CLI 分组拖拽、键盘排序与重启后的顺序恢复。
- [ ] 在 Windows 桌面端分别用中文输入法验收 Codex、Kimi Code、Claude Code、OpenCode、Grok Build 和普通 Shell 的输入、候选字显示、回车提交及窗口横向稳定性；样式边界已恢复，运行时结果待确认。
- [ ] 手工验收 Phase 25 界面：全局快捷键在各 CLI 运行时的实际表现（`Ctrl+Tab`、`Ctrl+1…9`、`Ctrl+Shift+N/B/H`、`Ctrl+,`）、任务重命名与重启后保留、侧栏音乐播放器的真实播放与进度拖动、各主题下的弹窗观感，以及 1280 默认窗口和最大化时的顶栏收起顺序。
- [ ] 桌面验收文件预览面板：点击 Claude / Codex 输出中的文件路径、拖拽面板宽度后终端字符矩阵重排、工作目录外路径不出现链接；语法高亮已实现，后续可选增强为 Markdown 渲染（待安装新版 `OneAI-Setup-2.1.4.exe` 后实测 `check-ui.mjs` 与各语言文件的配色观感）。
- [ ] 桌面验收侧栏交互：一键新建在各 CLI 下的实际启动、真实 CLI 长时间思考（超过 10 秒无输出）时「待查看」是否误报、鼠标拖拽任务排序的手感、中键关闭、右键「在资源管理器中打开」，以及 `Ctrl+Shift+T` / `Ctrl+Shift+W` 在各 CLI 运行时是否被正确拦截。
- [ ] 后续多窗口分屏支持（Split Terminal View）。
- [ ] 桌面验收 Phase 26 第三步（便携版）：用真实 Claude / Codex / Kimi 并行工作时，第二行是否对应到正确的任务（同文件夹开多个同类任务时的归属）；「新会话 · 时间」与顶栏时钟一致；会话很长时的刷新延迟与 CPU 占用。
- [ ] 桌面验收 Phase 26 第二步（便携版）：用真实使用中的多个文件夹和 CLI 并行工作的手感；文件夹与任务的拖拽排序手感；折叠窄条里文件夹按钮的可用性；「最近任务」点击会话恢复真实 Claude / Codex / Kimi 会话（端到端检查有意没有触发，会启动真实 CLI）；旧版数据较多时迁移后的侧栏是否过长。
- [ ] 待决定：窗口标题栏与顶栏融合（隐藏原生标题栏 + `titleBarOverlay`，窗口按钮在右侧；需随主题更新按钮颜色，并让顶栏横跨侧栏，涉及 `App.tsx` 整体布局）。
- [ ] 桌面验收多账号（便携版）：设置 → 账号里点「登录」走完 Codex / Claude Code / Kimi Code 的真实登录流程（登录会打开浏览器，端到端检查有意没有触发）；两个账号同时登录并各开任务并行运行，确认互不影响；Kimi 账号登录后的额度接口读数；顶栏额度随切换任务变化的实际手感。
- [ ] Antigravity（`agy`）多账号：暂不支持。其 Google 登录保存在 Windows 凭据管理器、每个 Windows 用户只有一份；实测把 HOME / USERPROFILE 指向空目录后 `agy -p /usage` 的额度读数与默认账号完全一致，二进制里的 `AGY_ACCOUNT` 只用于沙箱命令选第三方账号。官方文档提供的另一条路是 `GEMINI_API_KEY`（需 `modelProvider: gemini`）或 `AGY_ADC_AUTH`，属于按量计费而非 Google 账号订阅，如需接入须先确认并实测。
- [ ] 桌面验收 Phase 26 第一步（安装版）：顶栏 Tokens / Cost / CPU / Mem / Net 的实际观感与跳动、各窗口宽度下的收起顺序、品牌头部在各主题下的观感、窗口最小化后网速恢复是否正常、关闭应用后无残留 PowerShell 子进程。
- [ ] 桌面验收 Pi 会话：滚轮滚动全屏视窗、拖拽选中复制、启动速度（自带 OpenConsole 首次启动可能较慢）与中文输入法；以及设置页关闭 / 开启音乐播放器后侧栏即时变化。
- [ ] 手工验收会话全关后重建、跨会话快捷键、关闭确认、目录错误提示、日志复制保存与应用重启恢复流程。

## 3. 阻塞与风险
- 任务行第二行的任务与会话对应是启发式的（从历史恢复的任务按会话 id 精确对应，其余按创建时间归属）：同文件夹并发多个同类任务，或在 OneAI 之外手动开同文件夹的会话，可能对错；重启一个已停止的任务后它开的新会话也可能被归给同文件夹里更晚创建的任务。要做到精确需要在 CLI 的会话里带上任务标识（例如 Claude 的 statusLine 脚本读取环境变量），涉及修改外部配置，需先授权。
- 侧栏改版后，旧的按工作区存储的数据只迁移一次、之后不再更新；回退到旧版本会看到升级前的状态。「最近任务」只覆盖 Claude Code、Codex、Kimi Code 三个有可读历史会话的 CLI；Git 徽标只显示分支名，不显示改动状态；折叠文件夹里的任务不在侧栏渲染，但仍参与 Ctrl+Tab / Ctrl+数字。
- 默认 1280 宽窗口、舒适缩放且侧栏展开时，顶栏只保留模型与 5h / 7d；Tokens / Cost、CPU / Mem / Net、额度重置时间依次收起（悬停额度可见），时钟按实际剩余空间动态两级降级（空间不足时先退为 `HH:MM:SS`、再自动隐藏）。1920 最大化窗口会在空余空间足够时自动显示 `HH:MM:SS` 或完整日期时间，空间被占满时自动隐藏以保住任务标题与额度不重叠。
- 多账号：Claude Code 非默认账号拿不到额度（statusLine 快照由所有会话共用，无法区分账号）；Kimi Code 账号额度读取该账号目录下的 `credentials/kimi-code.json` 并请求 Kimi 官方额度接口；账号附加环境变量以明文存放在 localStorage，不要填密钥。
- Tokens / Cost 是「最近活跃会话」的累计值：Claude Code 共用同一个 statusLine 快照，多个会话并行时显示最后写入的那个，Tokens 不含子代理的独立记录；Codex 无 Cost。网速依赖系统 Windows PowerShell，连续读取失败两次后显示「--」并在冷却 60 秒后自动重试。
- 本轮交互修复已通过生产构建；桌面端实际点击与多终端并发行为尚未手工验收。
- 会话日志缓冲保留最近约 2 MiB 输出；更早内容不会出现在复制和导出的日志中。

## 4. 最近验证

- **2026-12-06 18:45** `v3.0.6` 发布前验证：`npx tsc --noEmit`、`check:i18n`（1674 键零缺失）、`check:main`（93/93，含 `radialPalette.ts` 几何与激光束单测）、`check:ui`（1049/1049，零未捕获渲染错误）与 `build:win` 通过。安装包 `release/OneAI-Setup-3.0.6.exe` 为 86,575,806 字节（已签名，北京时间 18:44 生成），SHA-512 与 `latest.yml` 一致，`.blockmap` 为 90,034 字节；未执行旧版覆盖升级实测，侧栏与径向轮盘桌面实际观感待手工验收。
- **2026-12-06 06:22** v3.0.3 发布前验证。主进程 91 项、多语言 1675 键、界面复跑 1035 项及独立网络检查工具 2 项通过。Windows x64 安装包 SHA-512 与自动更新清单一致，解包后可启动并关闭。安装包未签名，旧版覆盖升级未实测。
- **2026-12-05 19:20** `v3.0.2` 发布前验证。`check:main`（91/91）、`check:i18n`（1669 键零缺失）、`check:ui`（1029/1029）和 Windows x64 打包通过。已核对侧栏和「CLI 更新」页的 Electron 截图。安装包为 86,564,789 字节，SHA-512 与 `latest.yml` 一致。安装包未签名，旧版覆盖升级未实测。
- **2026-12-05 13:55** `v3.0.1` 发布验证。`check:main`（91/91）、`check:i18n`（1676 键零缺失）、`check:ui` 和 `build:win` 通过。Windows x64 安装包为 86,699,108 字节，NSIS 完整性检查通过，SHA-512 与 `latest.yml` 一致。安装包未签名，旧版覆盖升级未实测。
- **2026-12-05 13:49** 视频制作双入口打包。TypeScript、Vite 和 Windows x64 NSIS 构建通过，产物 `release/video-workflows-20261205/OneAI-Setup-3.0.0.exe` 为 86,706,326 字节。NSIS 完整性检查通过，安装包 SHA-512 与更新清单一致，并检查了打包后的两种视频入口和模板。安装包未签名，未执行覆盖安装或发布。
- **2026-12-05 13:32** 批注确认投递：Windows Electron / ConPTY 测试接收器验证取消确认、文件变动拦截、Markdown 原文快照、单次提交、权限提示拦截、手动接管和结果复核。已查看确认卡与队列截图。`check:main` 91/91、`check:ui` 1045/1045、`check:i18n` 1671 键通过。`build:win` 生成 86,704,409 字节的未签名安装包，SHA-512 与更新清单一致。实际 CLI 会话和覆盖安装待验收。
- **2026-12-05 13:16** 三大核心工作流 P3：`check:main`（90/90）、`check:i18n`（1646 键零缺失）、`check:ui`（1042/1042，零未捕获渲染错误）通过。真实 Windows 窗口验证字幕排版、原文件写回和播放器刷新、素材缩略图与批量路径插入、Markdown 并排滚动与稿件保存。使用隔离的剪贴板和保存对话框替身捕获富文本负载并生成 HTML，渲染截图已核对。`build:win` 生成 86,699,272 字节的 `OneAI-Setup-3.0.0.exe`，SHA-512 与更新清单一致。安装包未签名，公众号编辑器粘贴和覆盖安装尚未验证。
- **2026-12-05 11:46** 三大核心工作流 P2：`check:main`（88/88）、`check:i18n`（1615 键零缺失）、`check:ui`（1022/1022，零未捕获渲染错误）通过。全量界面回归后在真实 Windows 窗口复验新版本提示、覆盖后旧视频播放、按发现时间排序、静帧左右对照，以及批注开启后按原文快照对比稿件。`build:win` 生成 86,666,664 字节的 `OneAI-Setup-3.0.0.exe`，SHA-512 与更新清单一致。安装包未签名，覆盖安装和真实生产项目走查尚未验证。
- **2026-12-05 11:22** 三大核心工作流 P1：`check:main`（85/85）、`check:i18n`（1585 键零缺失）、`check:ui`（1015/1015，零未捕获渲染错误）通过。真实 Windows Electron 窗口走通合成读取、ConPTY 脚本、按帧批注、截图落盘、提示词交给测试接收器，以及改动测试素材后重新渲染。用 Remotion CLI 导出第 30 帧并查看画面。`build:win` 生成 `OneAI-Setup-3.0.0.exe`（86,657,576 字节）、`latest.yml` 与 `.blockmap`，SHA-512 与更新清单一致。安装包未签名，未做覆盖安装和真实 AI 改稿验收。
- **2026-12-05 10:20** 三大核心工作流 P0（项目类型骨架、视频/写作模板、Remotion 识别与脚手架、主页三入口卡片与侧栏标记）验证：`npx tsc --noEmit`、`check:i18n`（1547 键零缺失）、`check:main`（82/82）、`check:ui`（1001/1001，零未捕获渲染错误）全部通过；离屏截图视觉自检通过（主页浅/深色三入口卡片、侧栏与继续上次徽标、文件夹右键类型单选组、新建项目视频模板与 Remotion 脚手架禁用态）；`build:win` 通过，`release/OneAI-Setup-3.0.0.exe` 为 86,651,816 字节（已签名，10:20 生成），同步生成 `latest.yml` 与 `.blockmap`（90,003 字节）。真实终端交互执行 `npx create-video@latest .` 与桌面端实际观感待手工验收；已提交推送至 `main`，未发布。
- **2026-12-04 19:25** 本轮改动验证：`npx tsc --noEmit`、`check:i18n`（1347 键零缺失）、`check:main`（70/70）、`check:ui`（937/937，零未捕获渲染错误）、`node scripts/check-accounts.mjs`（36 ok，Kimi / Grok 未安装各跳过真实 CLI 检查）；真实 Codex `login status` 确认读取 `cli_auth_credentials_store`；长截图在独立 Electron 环境用真实 IPC、xterm 与满强度雨层端到端拼接通过（对照组复现雨层导致的接不上）；`build:win` 通过。打包后的应用未手动试长截图。
- **2026-12-04 10:03** v3.0.0 安装包 `build:win` 通过，`release/OneAI-Setup-3.0.0.exe` 为 86,590,711 字节（已签名），SHA-512 与 `latest.yml`（version 3.0.0）一致，blockmap 为 89,856 字节；未重跑类型检查与测试，未执行安装升级实测。
- **2026-12-03 00:26** v2.3.12 发布前验证：`npx tsc --noEmit`、`check:i18n`（1061 键零缺失）、`check:main`（37/37，含 39 个离线温柔女声 MP3 资产校验与播放生命周期测试）与完整 `check:ui`（698/698，零未捕获渲染错误）全部通过；`build:win` 通过。安装包 `release/OneAI-Setup-2.3.12.exe` 为 87,268,021 字节（已签名，北京时间 00:26 生成），SHA-512 与 `latest.yml`（version 2.3.12）一致，`OneAI-Setup-2.3.12.exe.blockmap` 为 90,463 字节；未执行安装升级实测，离线温柔女声实际听感与新交互细节待桌面端验收。

- **2026-12-01 17:00** v2.3.11 发布前验证：`npx tsc --noEmit`、`check:i18n`（995 键零缺失）、`check:main`（33/33）、`node scripts/check-rain.mjs`（8 组种子、粘滞滑动生命周期、6 组主题/雨势场景）、`node scripts/check-ambient.mjs` 与完整 `check:ui`（677/677，零未捕获渲染错误）全部通过；`build:win` 通过。安装包 `release/OneAI-Setup-2.3.11.exe` 为 85,767,682 字节（已签名，北京时间 16:58 生成），SHA-512 与 `latest.yml`（version 2.3.11）一致，`OneAI-Setup-2.3.11.exe.blockmap` 为 89,063 字节；未执行安装升级实测，动态观感仍待用户验收。

- **2026-11-29 23:15** v2.3.9 发布验证：`check:main` 31/31、`check:i18n` 988 键无缺失、完整 `check:ui`（零未捕获渲染错误）、雨雪调度与雨效专项回归全部通过；`build:win`（含 TypeScript 与 Vite）通过。安装包 `release/OneAI-Setup-2.3.9.exe` 为 85,759,605 字节，北京时间 23:14 生成，SHA-512 与 `latest.yml` 一致，`.blockmap` 已生成。未执行安装升级实测，动态观感仍待用户验收。

- **2026-11-29 22:17** 侧栏修改文件数量：`check:ui` 661/662（零未捕获渲染错误），新增截断总数、干净仓库、非仓库、焦点节流和收起停查用例全部通过；原有空闲 WMI 停采样断言本轮失败、上一轮通过，随后单独复跑整个 shell 场景 37/37 通过，时序波动原因待确认。`check:main` 31/31、`check:i18n` 988 键及 `build:win`（含 TypeScript）通过。已检查离屏截图。当前仓库状态命令实测 5 次为 60～69 ms，未测试大型仓库。安装包 `release/OneAI-Setup-2.3.8.exe` 为 85,759,572 字节，北京时间 22:11 生成，SHA-512 与 `latest.yml` 一致，`.blockmap` 已生成；未安装、未提交、未发布。
- **2026-11-29 22:04** 最大化文件区与玻璃雨效修正：`check:ui` 658/658（零未捕获渲染错误），覆盖左侧命中与焦点、跨项目草稿保存目录、普通弹窗层级／Tab／Esc；`node scripts/check-rain.mjs` 通过 8 组固定种子轨迹与水珠停留检查、6 组主题／雨势生命周期场景，修改前已复现蛇形轨迹断言失败；`node scripts/check-ambient.mjs` 通过。离屏截图已检查，动态观感待用户验收。`build:win`（含 TypeScript）通过，安装包 [OneAI-Setup-2.3.8.exe](D:/GitHub/OneAI/release/OneAI-Setup-2.3.8.exe) 为 85,759,288 字节，北京时间 2026-11-29 22:03 生成，SHA-512 与 `latest.yml` 一致且 `.blockmap` 已生成；未安装、未提交、未发布。
- **2026-11-29 21:43** 目录树最大化、Markdown / TXT 编辑与雨雪失焦修正：`check:ui` 651/651（零未捕获渲染错误）、`check:main` 31/31、`check:i18n` 987 键无缺失及 `tsc --noEmit` 通过；`node scripts/check-ambient.mjs` 覆盖失焦不停帧、初始未聚焦、隐藏暂停、恢复时步长限制、减少动态效果与共享时钟清理，修改前复现失焦取消时钟、修改后通过；`node scripts/check-rain.mjs` 6 组主题／强度场景通过。离屏渲染确认最大化面板从左侧任务栏右缘铺满剩余宽度，编辑框正常显示。`build:win` 通过，安装包 [OneAI-Setup-2.3.8.exe](D:/GitHub/OneAI/release/OneAI-Setup-2.3.8.exe) 为 85,760,137 字节，北京时间 21:43 生成；`.blockmap` 与 `latest.yml` 同步生成，SHA-512 与更新元数据一致；未安装、未提交、未发布。
- **2026-11-29 21:22** 稀疏蜿蜒玻璃雨痕：`node scripts/check-rain.mjs` 通过路径双向弯曲、稀疏度上限、途中停住／淡出／重生及原有雷电生命周期回归；`npm run check:ui` 完整通过且零未捕获渲染错误；`npm run build:win` 通过（含 TypeScript 与 Vite），安装包 `release/OneAI-Setup-2.3.8.exe` 为 85,757,887 字节，21:21 生成。已检查 `.tmp/rain-flow/preview.png` 静态截图，动态观感待用户验收；未安装、未提交、未发布。
- **2026-11-29 21:13** 参考图雨痕修正：`node scripts/check-rain.mjs` 通过深浅主题 × 1% / 35% / 100% 场景，新增无椭圆水珠头、左下长尾形态断言；`npm run check:ui` 通过且无未捕获渲染错误；`npm run build:win` 通过（含 TypeScript 与 Vite），安装包 `release/OneAI-Setup-2.3.8.exe` 为 85,755,857 字节，生成时间 21:12。已检查固定随机种子的真实 Canvas 静态截图（`.tmp/rain-reference/preview.png`），动态观感待用户验收；未安装、未提交、未发布。
- **2026-11-29 21:06** 玻璃雨珠与雷电位置：`npm run check:ui` 完整界面回归通过，退出码 0，全程无未捕获渲染错误。
## 5. 最近完成

- **2026-12-06 18:45** OneAI 升至 3.0.6。重构文件夹「+」CLI 径向轮盘选单（`radialPalette.ts` + `CliRadialPalette.tsx`，无缝分瓣圆环、CLI 品牌色外缘弧、中心能量槽与激光束连接）；精修侧栏左对齐品牌头、轻玻璃工具坞底栏与空项目卡片收紧。已生成已签名安装包 `OneAI-Setup-3.0.6.exe`（86,575,806 字节）、`latest.yml` 与 `.blockmap`。
- **2026-12-06 12:19** OneAI 升至 3.0.4。启动页标题区新增跟随全部主题配色的全宽「AI 神经空间光场」Canvas 动态背景（单张离屏精灵图集、物理像素预算限制）与徽标呼吸光晕，支持「减少动态效果」，并在无人观看或被数据面板、运行中总览及弹窗遮挡时自动停帧；补齐 `check:main`（92/92）与 `check:ui`（零未捕获渲染错误）测试并完成离屏视觉截图验收，打包生成签名版 `OneAI-Setup-3.0.4.exe`（86,570,970 字节）、`latest.yml` 与 `.blockmap`。
- **2026-12-06 06:22** OneAI 升至 3.0.3。首页与侧栏最近任务跳过工作目录不存在的会话。侧栏支持直接移除项目、在最近任务中隐藏项目。文件预览新增背景色预设，目录树分隔线可跨嵌入预览持续拖动。独立网络检查工具源码纳入 tools/。
- **2026-12-05 19:20** OneAI 升至 3.0.2。项目脚本入口移至侧栏，CLI 检测、版本和更新操作集中到设置页，侧栏任务补充模型推理等级。更新主页标题区与离线休息提醒语音，时钟采用系统本地时间，编辑器主题保留六款。
- **2026-12-05 13:32** 完成视频审片与 Markdown 批注的确认投递试点。展示目标、文件和提示词，复用同目录上次确认的任务，等待输入框就绪后提交，并在顶栏队列保留手动接管和结果复核入口。
- **2026-12-05 13:16** 完成 P3 编辑与导出的开发和本地验证。视频项目支持字幕正文编辑、中文排版修复、带冲突检查的原子保存，以及目录树素材网格和批量路径插入。写作项目支持 Markdown 并排编辑、双向滚动、富文本复制及独立 HTML 导出。中英文 README、功能说明和设置页指南已同步。
- **2026-12-05 11:43** 完成三大核心工作流 P2 产物与对比。视频项目的成片库支持指定产物目录、稳定文件归档、新版本提示、同名历史播放与静帧左右对照。写作批注发送时保存原文快照，稿件预览可用快照或 Git HEAD 比对，按句对齐并标出汉字及英文词增删。中英文 README、功能文档与设置页说明同步更新。
- **2026-12-05 11:18** 完成三大核心工作流 P1 反馈回路。视频项目支持按时间与帧号记录审片意见、附截图、点时间跳回。写作项目支持从 Markdown 选区批注并跳回源码。两种批注均在项目内保存，可批量插入同工作目录的所选 AI 任务。顶栏新增项目脚本面板与 Remotion 动作。中英文 README、功能文档与设置页说明同步更新。
- **2026-12-05 10:20** 完成三大核心工作流 P0 骨架（见 [规划](D:/GitHub/OneAI/docs/plans/2026-12-05-three-core-workflows.md) ）：新增共享模块 `workflows.ts`（编程 / 视频创作 / 写作类型校验、起始模板与 Remotion 依赖/命名校验）；主进程 `project-create.ts` 支持视频模板（`AGENTS.md`、`script.md`、`assets/`、`out/`）、写作模板（`AGENTS.md`、`ideas.md`、`drafts/`、`final/`、`assets/`）、Remotion 脚手架空目录模式及只读根目录 `package.json` 自动识别 Remotion 视频项目；新建项目弹窗新增类型三选一与视频「Remotion 脚手架」开关（创建后在新系统终端任务运行可见命令 `npx create-video@latest .`）；主页「新建项目」升级为编程 / 视频创作 / 写作三张并排入口卡片，「继续上次」与侧栏文件夹显示视频 / 写作徽标，文件夹右键菜单支持随时切换类型；同步 `AGENTS.md` 定位、中英文功能说明与设置页使用指南（README 按规划待 P1 完成后再对外更新）；连同此前未提交改动一并提交推送至 `main`，未发布，`tools/` 与临时脚本不纳入。
- **2026-12-04 19:25** Markdown 预览大纲跟随滚动高亮当前章节（iframe 同源但仍禁止脚本）；恢复并修复长截图（首帧空图重试、滚轮闸门保证相邻帧重叠、拼接期间隐藏雨雪层）；截图工具条「其他任务」改为带文字入口；多账号凭据隔离按 CLI 登记（Codex 写 `cli_auth_credentials_store = "file"`、Claude 设 `ANTHROPIC_CONFIG_DIR` 并不继承 `ANTHROPIC_PROFILE`），连同此前未提交的工作一并提交推送至 `main`；`tools/` 与临时脚本不纳入。
- **2026-12-04 10:03** OneAI 版本升至 3.0.0，创建 `v3.0.0` 分支与 tag 并推送，安装包作为 Release 附件发布。独立网络工具 `tools/` 与临时脚本不纳入本次提交。
- **2026-12-03 00:26** OneAI 版本升至 2.3.12，新增新建项目弹窗（创建目录与可选 `git init`）、文件夹「+」CLI 径向轮盘选单、任务右键与状态栏 `Ctx > 50%` 一键交接、Antigravity / Pi / OpenCode 历史会话与零依赖只读 SQLite 读取、文件预览内 `Ctrl + F` 搜索与 Git 改动定位／Minimap 标注、侧栏 Git 增删行数统计、顶栏双翼运行流光，以及工作时长休息提醒内置三语离线温柔女声（替换机械系统 TTS，并新增设置页试听按钮）。独立网络工具 `tools/` 与临时脚本不纳入本次发布。

- **2026-12-01 17:00** OneAI 版本升至 2.3.11，完善多账号配置目录智能建议、路径合法性校验与已有文件复用提示，重构侧栏运行中任务连续电路流光连线，将确认弹窗与休息提醒迁移至 Portal 并修正最大化目录树嵌入背景，升级全工作区玻璃雨滴（微珠吞并、残留水珠、原地湿痕与飞溅微粒）与自然起伏积雪表现；同步中英文功能文档与测试套件。独立网络工具 `tools/` 与临时脚本不纳入本次发布。

- **2026-11-29 23:15** OneAI 版本升至 2.3.9，纳入目录树最大化与 Markdown / TXT 编辑保存、侧栏 Git 修改文件计数、玻璃雨滴与随机雷电及雨雪失焦继续播放；代码已提交并推送至 `main`（`4e2f560`）及 `v2.3.9`，Windows 安装包已发布至 [GitHub Release v2.3.9](https://github.com/Qingxuan365/oneAI/releases/tag/v2.3.9) ，配套 `latest.yml`、`.blockmap` 与三语更新说明。独立网络工具 `tools/` 与临时脚本不纳入本次发布。

- **2026-11-29 22:17** 展开的 Git 文件夹下新增「修改文件」数量行，统计已暂存、未暂存、未跟踪文件且同一文件只计一次，干净仓库显示 0；复用现有 Git 状态接口，每 30 秒与获得焦点时刷新（至少间隔 5 秒），仅轮询展开的已知仓库，窗口隐藏及侧栏收起时暂停，串行查询防止轮询重叠。状态读取禁用 Git 可选索引刷新写入，不读取差异内容；同步三语与中英文功能说明。见 [Sidebar.tsx](D:/GitHub/OneAI/src/renderer/src/components/Sidebar.tsx) 。
- **2026-11-29 22:04** 修复目录树最大化遮罩仍覆盖左侧的问题：遮罩与面板均限定右侧工作区，左侧保持清晰且可点击，最大化文件区不再限制左侧键盘焦点；普通弹窗显示在文件区上方并独立处理焦点与 Esc。切换左侧项目时，未保存编辑器保留原文件的工作目录，避免保存上下文随项目切换。玻璃雨效改为附着小水珠、较大水滴停留后加速下落及短淡水痕，移除周期性蛇形轨迹，保留轻微固定偏移、雨势、雷电与共享调度。同步中英文功能文档；实际动态观感待用户验收，未提交或发布。
- **2026-11-29 21:43** 目录树标题栏新增最大化／还原，最大化时在右侧工作区并排展示目录树和文件内容；预览面板支持工作目录内不超过 1 MB 的 UTF-8 `.md`、`.markdown`、`.txt` 源码编辑与保存，保留 BOM 与常见 CRLF / LF 换行，包含未保存保护、原文冲突检查、并发保存串行化及越界／非法编码拒写。雨雪共享时钟移除失焦暂停条件，窗口可见时持续播放，最小化／隐藏时暂停，保留减少动态效果与 36 FPS 上限。同步维护三语文案、项目规范与中英功能文档；真实桌面输入手感和安装体验待用户验收，未提交或发布。
- **2026-11-29 21:22** 前景玻璃水痕改为从随机位置出现、沿固定弯曲路径变速下滑，行进一段距离后停住并在 1.4 秒内淡出；整体雨滴密度约减半，玻璃水痕最多 12 条。同步中英文功能说明，雨效专项回归、完整界面回归与 Windows 安装包构建通过，已检查静态截图，动态观感待用户验收。[WorkspaceRain.tsx](D:/GitHub/OneAI/src/renderer/src/components/WorkspaceRain.tsx) 。
- **2026-11-29 11:57** OneAI 版本升至 2.3.8，纳入自定义 CLI 状态栏额度；提交并推送至 `main` 与 `v2.3.8`，上传安装包、`latest.yml` 与 `.blockmap` 至 GitHub Release v2.3.8。独立网络工具 `tools/` 未纳入本次发布。
- **2026-11-28 22:30** 自定义 CLI 新增「会话格式」（claude / codex / kimi，设置 → CLI）：适用于这些 CLI 的包装命令，任务行第二行即可显示最近一条用户消息；额度、历史会话与用量统计仍只对内置 CLI 提供。[customClis.ts](D:/GitHub/OneAI/src/renderer/src/customClis.ts)、[taskSummary.ts](D:/GitHub/OneAI/src/renderer/src/taskSummary.ts)、[CliSettings.tsx](D:/GitHub/OneAI/src/renderer/src/components/CliSettings.tsx)

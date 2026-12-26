# OneAI 项目级工程规范

## 1. 项目定位与架构约定

OneAI 是面向本地多 AI CLI（如 Codex、Claude Code、Kimi Code、OpenCode、Antigravity）的桌面集成工作台，围绕编程、视频创作（Remotion 代码驱动动画）与写作三条核心工作流组织任务、呈现产物并将人的反馈准确送回终端。
核心技术选型：
- 运行时：Electron + Node.js
- 底层进程：`node-pty`（调用 Windows ConPTY API）
- 前端渲染：React 18 + TypeScript + Tailwind CSS + Lucide React
- 终端模拟：`@xterm/xterm` + `@xterm/addon-fit` + `@xterm/addon-webgl`
- 构建工具：Vite 5 + `vite-plugin-electron`，打包使用 electron-builder

## 2. 目录结构规范

```text
d:/GitHub/OneAI/
├── .gitignore
├── AGENTS.md                  # 项目规范
├── ROADMAP.md                 # 进度与状态源
├── README.md                  # 项目说明与启动指引（英文，GitHub 默认展示）
├── README.zh-CN.md            # README.md 的简体中文版；两份内容须同步更新
├── docs/                      # features.md / features.zh-CN.md：每项功能的详细行为（README 只放概览），两份须同步更新；另有 user-research-self-use.md
├── LICENSE                    # MIT 许可证
├── package.json
├── tsconfig.json
├── vite.config.ts             # 渲染进程、主进程构建、preload 与主题白名单同步校验、生产 CSP 注入
├── electron-builder.json      # Windows 打包配置：默认安装版（NSIS），便携版通过 build:portable 生成，产物输出到 release/
├── tailwind.config.js
├── postcss.config.js
├── index.html                 # 渲染进程 HTML 入口
├── public/                    # 静态资源（favicon 等）
├── resources/                 # 应用图标等打包资源
├── scripts/                   # 界面回归检查 check-ui.mjs；主进程与共享逻辑测试 check-main.mjs（npm run check:main）；多语言检查 check-i18n.mjs（npm run check:i18n）；雨雪调度回归 check-ambient.mjs（node scripts/check-ambient.mjs）；多账号真实环境回归 check-accounts.mjs（node scripts/check-accounts.mjs，用本机 PowerShell / ConPTY 与已安装的 CLI 验证账号隔离，只用临时目录，不登录）
├── src/
│   ├── main/                  # Electron 主进程代码
│   │   ├── index.ts           # 窗口创建、托盘与关闭确认、应用生命周期，并调用各模块的 setupXxx() 注册 IPC（不再新增内联 handler）
│   │   ├── app-ipc.ts         # 应用级 IPC：界面语言、本机信息、CLI 检测、账号、历史会话与用量统计、资源采样开关、窗口外观
│   │   ├── terminal-ipc.ts    # 终端会话 IPC（创建、读写、尺寸、结束、重启、当前任务），转发给 pty-manager
│   │   ├── quota-ipc.ts       # 额度 IPC：读取、刷新与多账号列表同步
│   │   ├── edit-context-menu.ts # 文本右键菜单：选中文字时「复制」，输入框里剪切 / 复制 / 粘贴 / 全选（页面自己处理右键时不触发）
│   │   ├── clipboard-ipc.ts   # 剪贴板 IPC：粘贴文本 / 复制的文件 / 位图（存临时 PNG），写入纯文本；启动时清理 7 天前的粘贴截图
│   │   ├── definition-locate.ts # 文件预览跨文件跳转定义：按导入路径解析 TS / JS（含 tsconfig paths、再导出）、Python、Go（go.mod）、Java 的目标文件并找定义，只读任务目录内 ≤ 1 MB 的文件
│   │   ├── screenshot-ipc.ts  # 区域截图与长截图 IPC：只截 OneAI 窗口（capturePage，空图自动重试），复制 / 另存为 / 存入临时目录供插入任务终端
│   │   ├── screenshot-stitch.ts # 长截图拼接（纯逻辑）：逐行哈希找滚动距离，顶部与底部固定带只保留一份，有长度上限
│   │   ├── shell-ipc.ts       # 系统外壳 IPC：打开外部链接、在资源管理器中打开或定位、选择目录与保存日志对话框
│   │   ├── diagnostics.ts     # 卡顿诊断日志：主进程事件循环阻塞、慢 IPC、渲染进程无响应 / 崩溃，写入 userData/logs/oneai-diag.log
│   │   ├── stall-profiler.ts  # 卡顿定位：常驻 5 ms 低频 CPU 采样、每 30 秒轮换，主线程阻塞 ≥ 800 ms 时把最耗时函数写入诊断日志并保存 stall-*.cpuprofile（最多 5 份）
│   │   ├── fs-utils.ts        # 路径大小写归一化、目录包含判断、文件切片与 .zst 流式解压、LRU 容量上限 Map
│   │   ├── pty-manager.ts     # node-pty 进程池管理器；按任务账号注入 CODEX_HOME / CLAUDE_CONFIG_DIR / KIMI_CODE_HOME / GROK_HOME，非默认账号以 -NoProfile 启动并去掉全局 API Key
│   │   ├── pty-worker.ts      # 共享线程持有原生 PTY、处理输出背压；真实 Windows 回归：node scripts/check-pty.mjs
│   │   ├── quota-service.ts   # 大模型配额、模型与推理等级、会话累计 Tokens / Cost 读取及配置热监听
│   │   ├── system-stats.ts    # 整机 CPU / 内存 / 网速采样（网速读物理网卡，常驻 PowerShell），每 2 秒推送给底部状态栏
│   │   ├── task-ports.ts      # 任务监听的本机端口：解析 netstat 监听行（不依赖状态列文字），沿进程快照归到任务终端根进程
│   │   ├── task-cost.ts       # 任务花费：复用 Dashboard 的会话解析与价格表，按会话文件估算美元成本（每文件最多每分钟重算一次）
│   │   ├── task-summary.ts    # 读取任务对应会话（Claude / Codex / Kimi 的本机会话文件）里最近一条用户消息，供侧栏任务行第二行
│   │   ├── task-prompts.ts    # 任务右键「提示词历史」：按与侧栏摘要相同的规则找到任务会话，流式读出全部用户提示词（Claude / Codex，Kimi 只有最后一条），有条数与读取字节上限
│   │   ├── handoff-files.ts   # 一键交接的交接文件：只允许任务目录内 `.tmp/handoffs/*.md`，建目录时放只忽略自身的 .gitignore，重名加序号，读取大小与修改时间供新任务判断是否写完
│   │   ├── model-format.ts    # Claude 模型 id 转显示名（无副作用，额度与用量共用）
│   │   ├── model-pricing.ts   # 公开模型 API 等值费率表，供 Dashboard 估算已收录模型的成本与价格覆盖率
│   │   ├── usage-stats.ts     # 本周用量与 Dashboard 统计：流式解析 Claude Code / Codex（含 archived_sessions 与 .jsonl.zst，用 fzstd 解压）/ Antigravity（优先紧凑版 transcript.jsonl）本机会话记录（按文件 mtime + 大小缓存解析结果并持久化到 userData）
│   │   ├── git-branch.ts      # 分支徽标读取 .git/HEAD，目录树通过本机 Git 列出并切换本地分支
│   │   ├── git-commit.ts      # 目录树 Git 提交：读取仓库变更状态、单文件差异并精确提交所选文件到本地仓库
│   │   ├── git-worktree.ts    # 任务级 Git 工作树：在仓库旁 `<仓库名>.worktrees/` 创建 `oneai/` 分支的工作树、读取相对原分支的改动量、合并回原分支（冲突自动撤销）与删除，只操作 OneAI 自己创建的工作树
│   │   ├── git-conflicts.ts   # 只读列出未解决 Git 冲突及其合并差异
│   │   ├── account-env.ts     # 多账号：各 CLI 的配置目录环境变量、路径校验与目录创建，只创建目录不读凭据
│   │   ├── account-credentials.ts # 多账号凭据隔离：按 CLI 登记让凭据落在账号目录（Codex 写 cli_auth_credentials_store = "file"、Claude 设 ANTHROPIC_CONFIG_DIR），不覆盖用户设置、不登出已有登录；新增 CLI 只加一项登记
│   │   ├── account-login.ts   # 多账号：调用 CLI 自带状态命令判断登录状态（Kimi Code 只检查凭据文件是否存在）
│   │   ├── cli-detect.ts      # 按 PATH 检测已知 CLI（清单取自 known-clis.json）与用户自定义 CLI 是否已安装，支持刷新 Windows 注册表 PATH 与检测 Git
│   │   ├── cli-install-network.ts # 安装前网络预检：并发探测官方下载地址与 npm 镜像（HEAD，6 秒超时，2 分钟缓存）
│   │   ├── cli-installer.ts   # 按队列串行执行已知推荐 CLI 的官方 Windows PowerShell 安装脚本（缺少的 Git / Node.js 先用 winget 排在队首安装）、推送实时日志、支持中止并在装完刷新 PATH；开始前预检官方下载域名，不可达时改用 npm 镜像，超时按总时长与连续无输出分别判断
│   │   ├── known-clis.json    # 已知 AI 编程 CLI 清单（id / 名称 / 命令 / 可选 installer 元数据），新增支持的 CLI 只改这里
│   │   ├── i18n.ts            # 主进程文案翻译（t()），语言由渲染进程通过 IPC 同步
│   │   ├── file-preview.ts    # 文件预览入口：按类型分派（文本、图片、音视频、PDF、Excel、PPT、Word、压缩包），各类型大小上限、Markdown / TXT 带原文冲突检查的保存、「用默认程序打开」（只放行数据文件），限制在任务 cwd 内（及粘贴/拖入图片白名单）
│   │   ├── project-tree.ts    # 项目目录树：按层懒加载读取项目内目录（含实路径边界与符号链接防循环校验）
│   │   ├── project-ignore.ts  # 目录树与全项目搜索共用的弱化目录清单（node_modules、.git、dist 等）
│   │   ├── project-search.ts  # 目录树「全项目」文件名搜索：广度优先、跳过弱化目录、多关键词、按相关度排序，有数量与时间上限
│   │   ├── media-preview.ts   # 文件预览里的音视频与 PDF：oneai-media:// 只读流式协议（随机令牌、只开放已预览的文件、支持 Range）
│   │   ├── html-preview.ts    # HTML 页面与 Markdown 相对资源：oneai-html://<令牌>/<相对路径> 只开放任务目录，配合沙箱 iframe
│   │   ├── zip-reader.ts      # 只读 zip：解析中央目录（含 zip64、本机代码页文件名），按需解压单个条目或流式读取并可中途停止
│   │   ├── archive-preview.ts # 压缩包目录：zip 系走 zip-reader，rar / 7z / tar 系调用系统 tar.exe 流式列出，有条目上限、超时与缓存
│   │   ├── office-preview.ts  # Excel（.xlsx）与 PPT（.pptx）轻量解析：工作表流式读取前 1000 行，幻灯片取标题、文字与图片引用；共用的 zip 包缓存、XML 与关系解析，以及按前缀读取包内图片
│   │   ├── ooxml.ts           # Office XML 共用：文本解码、属性读取与轻量 XML 树解析
│   │   ├── pptx-layout.ts     # PPT 页面排版：读取幻灯片 / 版式 / 母版的形状、图片、表格与背景，换算成按页宽比例的坐标；主题色与渐变在 pptx-theme.ts，文字段落在 pptx-text.ts，自定义形状路径（a:custGeom → SVG）在 pptx-geometry.ts
│   │   ├── docx-preview.ts    # Word（.docx）结构化解析：按样式名识别标题、编号与项目符号列表、表格、图片引用，有段落数与大小上限
│   │   ├── project-create.ts  # 新建项目目录、路径校验、按界面语言写入视频 / 写作起始模板（含画幅／帧率预设）、可选 git init 初始化，以及按 package.json / 目录特征自动识别视频与写作项目
│   │   ├── writing-export.ts  # 写作导出 IPC：按主题渲染富文本与 HTML，并把项目内的本地图片安全内联为 Data URL（限尺寸／总量／格式）
│   │   ├── music-library.ts   # 音乐：扫描本地音乐目录、经 oneai-music:// 流式协议（及兼容读取）提供本地音频，并把在线音乐的 .m3u / .pls 歌单展开成曲目（只接受 http(s)）
│   │   ├── workspace-store.ts # 工作区状态落盘：启动同步读取，运行期异步串行原子写入，退出前兜底刷盘
│   │   ├── workspace-background.ts # 工作区背景图片：通过原生文件对话框选择并校验本地图片（最大 15 MB），经 oneai-bg:// 只读流式协议（或单测回退 data URL）提供给渲染进程
│   │   ├── window-state.ts    # 窗口状态落盘：尺寸、位置（含多屏越界保护）、最大化状态与上次主题底色 / 标题栏覆盖层色值
│   │   ├── updater.ts         # 软件更新：基于 electron-updater 检测 GitHub Releases、应用内下载与重启覆盖安装（开发模式、便携版或缺少 latest.yml 时降级为 Releases API 检测并跳转浏览器下载）
│   │   ├── sqlite-reader.ts   # 零依赖只读 SQLite + WAL 表扫描器（供 Antigravity 与 OpenCode 历史会话无锁读取）
│   │   └── session-history.ts # 读取 Claude / Codex（含 archived_sessions 与 .jsonl.zst）/ Kimi（含多账号目录）以及 Antigravity / OpenCode 本机历史会话与恢复命令（按文件签名缓存）
│   ├── preload/               # 预加载脚本（构建时由 vite.config.ts 自动校验两份接口键集合一致）
│   │   ├── index.cjs          # 运行时实际加载的 preload，由 vite.config.ts 复制到 dist-electron/preload/
│   │   └── index.ts           # 同一组接口的 TS 版本，不参与构建；修改接口时须与 index.cjs 同步
│   ├── shared/                # 主进程与渲染进程共用
│   │   ├── definition.ts      # 文件预览跳转定义：在单个文件内按规则查找函数、类、变量、参数与 import（按缩进估算作用域），以及目标文件里的导出定义
│   │   ├── definitionRequest.ts # 跨文件跳转：根据点击处的 import / 包限定名生成交给主进程的查找请求
│   │   ├── cjkTypography.ts   # 中文排版检查与修复：中英文间距、全角标点、破折号、全角标点旁空格；跳过代码、网址、链接地址、HTML 与 frontmatter，查找与修复共用同一组编辑
│   │   ├── richCopy.ts        # 富文本与 HTML 渲染：三套排版主题、安全链接／图片白名单、可选项目内图片内联与 [source?] 未核实标记统计
│   │   ├── workflows.ts       # 项目类型（code / video / writing）清单、校验、画幅／帧率预设、按界面语言生成视频与写作起始模板与第一现场入口文件，以及 Remotion 依赖 / 项目名 / OpenChatCut 动作校验（主进程与渲染进程共用）
│   │   ├── types.ts           # 跨进程共享数据结构与内置主题 ID 清单（THEME_IDS）单一事实源
│   │   ├── paths.ts           # folderKey、终端路径安全加引号与终端输出路径候选提取
│   │   ├── i18n.ts            # 语言类型、系统语言判断与 translate()
│   │   ├── external-apps.ts   # 预览不了的文件推荐用哪类软件打开，同时是「用默认程序打开」的数据文件白名单
│   │   ├── cliPrerequisites.ts # 安装 CLI 前缺少的 Git / Node.js（含版本过低）判断与 winget 安装命令，主进程排队与安装窗口提示共用
│   │   ├── cliInstallSource.ts # 安装源选择：官方脚本与 npm 镜像的探测地址、安装命令与切换规则（纯函数）
│   │   ├── en.ts              # 英文对照表
│   │   └── zh-TW.ts           # 繁体中文对照表
│   └── renderer/              # React 前端渲染进程
│       └── src/
│           ├── main.tsx
│           ├── dropGuard.ts              # 拦截拖到终端以外区域的文件，避免窗口被导航到该文件
│           ├── App.tsx                   # 组合各 hook、跨模块的交互处理（新建 / 关闭 / 重启任务等）与页面布局
│           ├── appSettings.ts            # 设置默认值、读取校验与界面缩放档位
│           ├── shortcuts.ts              # 全局快捷键的按键判定（纯函数）
│           ├── hooks/                    # 状态与副作用：useAppSettings / useAppearance / useAppUpdate / useConfirmDialog / useWorkReminder / usePersistentState / useWorkspace / useSessions / useQuotas / useSessionHistory / useGitBranches / useTaskSummaries / usePromptHistory / useTitleBarOverlay / useShortcuts / useDashboardStats / useProjectTreeCache / useProjectGit / useProjectSearch / useTreeFeedback / useAppearanceControls / useSidebarResize / useGreetingSlot / useTaskRename / useSidebarDrag / useFolderGitChanges / useSidebarMenu / useReviewGitHint / useTerminalSearch / useQueuedPrompts / useScreenshot / useTreePaneResize / useCliPaneResize / usePreviewDefinitionJump / useTaskBusyTime / useTaskRuntimeInfo / useMotionPause / useMarkdownOutlineSpy / usePreviewSelectionSend / useSubtitleTrack / useRunningOverview / useProjectWorkflows
│           ├── index.css                 # 语义颜色 token、各主题配色变量、通用控件类（icon-btn / btn-* / input / option）与底部状态栏容器查询断点
│           ├── themes.ts                 # 主题明暗基调与设置页主题选项（浅 / 深、护眼、编辑器三组）；新增主题须同步 shared/types.ts、index.css、index.html 与 terminalThemes.ts
│           ├── motionPause.ts            # 无人观看（窗口失焦、隐藏或 60 秒无键鼠操作）的判定：装饰性循环动画据此切到静态样式（useMotionPause 维护 <html data-motion-paused>）
│           ├── taskStatus.ts             # 任务状态文案与圆点样式、存活态（starting / running / idle / waiting）判断
│           ├── taskSummary.ts            # 任务行第二行支持的 CLI 与「新会话 · 时间」的格式化
│           ├── taskMeta.ts               # 任务行第三行：工作树改动量、运行耗时与花费的格式化，以及运行耗时累加
│           ├── taskModel.ts              # 任务行第二行右侧的模型名（与状态栏同源：Codex 取任务会话，其余取 CLI 账号额度数据）
│           ├── clis.ts                   # 内置 CLI 定义（CliDef）、默认文件夹（本机用户主目录，由主进程提供）与检测到的额外 CLI 合并；全新安装不再预置示例任务
│           ├── i18n.ts                   # 渲染进程多语言：t() / T() / setLanguage，文案以中文原文为键
│           ├── customClis.ts             # 自定义 CLI：id 生成、转 CliDef、读取过滤与保存前校验
│           ├── sidebarModel.ts           # 侧栏纯逻辑：任务按文件夹分组与序号、进线路径、宽度限制、更新徽标文案与审核 / 交接 Agent 排序
│           ├── radialPalette.ts          # 文件夹「+」径向轮盘纯几何与配色计算：自适应环径、扇区与弧线路径、CLI 品牌色、激光坐标与最短角追踪
│           ├── terminalSession.ts        # xterm 实例结构与 PTY 写入（记录用户活动），TerminalViewport 与其 hooks 共用
│           ├── terminalBuffer.ts         # 终端缓冲区文字与链接范围、ConPTY 数据净化、xterm 安全销毁
│           ├── screenshotTargets.ts      # 截图可发送到的其他任务：存活状态、排除当前任务、按侧栏文件夹分组
│           ├── terminalScrollTop.ts      # 终端「回到顶部」的缓出滚动与回弹动画（减少动态效果时直接跳转）
│           ├── terminalImeAnchor.ts      # 隐藏真实光标的 CLI（Kimi 等）的输入法候选框定位
│           ├── terminalImagePreview.ts   # 终端图片悬浮缩略图、已粘贴图片预览条与大图灯箱的纯逻辑
│           ├── terminalThemes.ts         # 各界面主题对应的 xterm 配色
│           ├── projectTreeModel.ts       # 目录树纯逻辑：缓存结构、扁平行计算（buildFlatRows）、文件类型集合与 Git 变更标记
│           ├── treeCliPane.ts            # 目录树三栏视图纯逻辑：目录树项目与 CLI 任务归属（工作树归到原仓库）、进入时自动选用的任务、插入路径相对 / 绝对判定、进入时折叠状态取值
│           ├── learningStats.ts          # 学习统计纯逻辑：记录校验、本机存储解析与按本地日期补零的趋势；持久化在 hooks/useLearningStats.ts，界面在 components/LearningStats.tsx，由数据面板页签接入
│           ├── dashboardMetrics.ts       # Dashboard 纯计算与格式化模块：按时间范围与 Agent / 项目 / 账号过滤会话记录、计算 KPI / 热力图 / 月度与日趋势 / Top 5 / 构成 / 模型明细
│           ├── musicStreams.ts           # 在线音乐：id 生成、读取过滤与添加前校验
│           ├── workspaceState.ts         # 文件夹树的状态：folderKey、排序、旧数据迁移、状态校验与读写
│           ├── accounts.ts               # 多账号：支持的 CLI 与登录命令、环境变量文本解析、账号校验
│           ├── reviewPrompt.ts           # 任务右键「一键审核」与「一键交接」：按项目类型（编程／视频／写作）生成审核／交接标题与单行提示词，并标注是否支持自动提交
│           ├── reviewDelivery.ts          # 批注确认投递纯逻辑：提示词长度校验、等待原因判断与按 CLI 区分的自动提交能力
│           ├── quotaRelay.ts             # 额度用尽一键接力：判断账号额度是否用尽、按剩余额度挑选同一 CLI 的接力账号
│           ├── restReminderVoice.ts      # 工作时长休息提醒离线温柔女声播放、路径解析（1--12 小时与长时兜底）与试听控制
│           ├── workGreeting.ts           # 工作时间段与四时段问候语计算、格式校验与时间区间预览
│           ├── workspaceBackgrounds.ts   # 内置 6 套 macOS 风格壁纸（SVG data URL）与背景可见度 / 模糊度校验
│           ├── homeNebula.ts             # 启动页漩涡星云的星系数据（固定种子的恒星、星云团、背景星）与取色、混色
│           ├── homeHeroBackdrop.ts       # 启动页头部「AI 神经空间光场」几何与拓扑模型（固定种子节点、突触连线、数据脉冲与主题三色插值）
│           ├── previewHighlight.ts       # 文件预览语法高亮：按扩展名或文件名调用 highlight.js 分词并保留跨行作用域，跳过压缩单行与 > 1 MB 文件
│           ├── previewViewMode.ts        # 文本文件的渲染方式（HTML 页面 / Markdown / CSV 表格）判断与切换文案
│           ├── delimitedText.ts          # CSV / TSV 解析（RFC 4180、行列上限）与 Excel 列名
│           ├── longScreenshot.ts         # 长截图滚轮闸门：两次截帧之间放行的滚动量不超过选区高度一半，保证相邻两帧重叠
│           ├── markdownOutline.ts        # Markdown 预览大纲跟随滚动：当前章节判定与大纲列表的滚动位置
│           ├── previewSelection.ts       # 文件预览「发送到任务」：选区 / 视频时间点转成带 `路径:行号` 的提示词（括号粘贴用多行引用，否则单行），渲染页选区定位回源码行
│           ├── subtitles.ts              # 字幕解析（SRT / WebVTT / ASS·SSA 的时间轴与文字）、当前字幕查找与同名字幕候选
│           ├── guideContent.ts           # 设置 → 说明的功能介绍（按章节，文案经 T() 登记、只显示当前语言）与关键词过滤；新增功能时在这里补一条
│           ├── runningOverview.ts        # 「运行中」总览纯逻辑：存活任务按侧栏顺序列出、终端快照裁剪（末尾 20 行、合并空行）与比较
│           ├── components/
│           │   ├── Sidebar.tsx           # 左侧导航（参照 macOS 侧栏）：品牌区（左对齐图标、名称、等宽版本号与更新徽标、按工作时段切换的提示语（HomeGreeting.tsx））、一行三张入口卡片（数据面板、会话面板（打开「运行中」总览）、主页）、「待我处理」分区（sidebar/AttentionTasks.tsx，待查看与等待输入的任务）、「项目」分区（标题右侧有历史与新建项目）、文件夹树（Git 分支、项目类型标记、任务），底栏以轻玻璃工具坞放截图与设置两个按钮；头部、文件夹段、任务行、折叠窄条、项目类型菜单（FolderWorkflowItems.tsx）与右键菜单在 sidebar/
│           │   ├── RunningOverview.tsx   # 「运行中」总览：盖在终端区上、一行两张卡片（状态、项目与分支、终端屏幕快照、最近消息与模型），点击进入终端、Esc 返回；快照由 useRunningOverview 在打开且窗口可见时每秒读取
│           │   ├── ScreenshotOverlay.tsx # 区域截图遮罩：框选（遮罩与边框只画在选区外）、工具条（长截图 / 复制 / 保存 / 发送到当前任务或其他任务），长截图时滚轮穿透到下方内容并边滚边拼接
│           │   ├── ScreenshotTaskMenu.tsx # 截图工具条「发送到其他任务」菜单：按文件夹分组列出其他运行中的任务
│           │   ├── Topbar.tsx            # 顶部导航栏（侧栏开关、任务面包屑、终端工具、历史与目录树入口）
│           │   ├── StatusBar.tsx         # 终端下方两行状态栏：上行当前任务状态、额度进度条（5h / 7d / Ctx）、模型与时钟，下行 Tokens / Cache / Cost 与系统资源
│           │   ├── InlineQuotaText.tsx   # 状态栏额度与会话用量（分 limits / usage 两行输出，所有 CLI 共用），5h / 7d / Ctx 用进度条加百分数
│           │   ├── SystemStatsText.tsx   # 状态栏下行右侧纯文字 CPU / GPU / 内存 / 网速，订阅 `system:stats`
│           │   ├── HomeStart.tsx         # 没有活动任务时的启动页：头部全宽神经光场（HomeHeroBackdrop.tsx）与徽标轨道环、项目与分支、三张工作流新建卡片（HomeWorkflowCards.tsx）、带类型标记的继续上次、按 CLI 新建任务与快捷键
│           │   ├── HomeHeroBackdrop.tsx  # 启动页头部全宽 Canvas 神经光场（单张离屏精灵图集、物理像素预算限制，随主题变色并在遮挡或无人观看时停帧）
│           │   ├── WorkflowBadge.tsx     # 项目类型徽标（视频创作 / 写作；编程默认不显示）与工作流元信息，侧栏、主页与新建弹窗共用
│           │   ├── TerminalViewport.tsx  # xterm.js 多实例保活容器；任务第一次被选中时才创建实例，只为最近显示的终端保留 WebGL；搜索与排队提示词在 useTerminalSearch / useQueuedPrompts，配色、缓冲区、图片预览与输入法定位在 terminal*.ts
│           │   ├── TerminalImagePreview.tsx # 终端图片悬浮缩略图、已粘贴图片预览条与可缩放的大图灯箱
│           │   ├── TerminalSearchBar.tsx # 终端关键字搜索栏
│           │   ├── QueuedPromptGateBar.tsx # 一键交接：新任务等原会话写交接文件时，终端左上角的等待提示与「立即发送」
│           │   ├── NewTaskModal.tsx      # 新建 Task 弹窗（该 CLI 配置了账号时可选账号）
│           │   ├── NewProjectModal.tsx   # 新建项目 / 打开已有文件夹弹窗：项目类型三选一（ProjectTypePicker.tsx）、视频 / 写作起始模板与可选 Remotion 脚手架、实时校验名称与目标路径、最近上级目录、可选 Git 仓库与起始文件、创建后直接启动 CLI
│           │   ├── CliRadialPalette.tsx  # 文件夹「+」按钮的 CLI 径向轮盘选单（无缝分瓣圆环、CLI 品牌色外缘弧、中心能量槽与激光束连接、支持置顶、多账号与自定义新建；几何计算在 radialPalette.ts）
│           │   ├── PreviewMinimap.tsx    # 文件预览右侧的代码缩略图（canvas 绘制，滑块可点击 / 拖动；由设置 previewMinimap 控制）
│           │   ├── MediaPreview.tsx      # 文件预览里的视频 / 音频播放与时长、分辨率信息，同名字幕叠加（useSubtitleTrack）与「发送时间点」；向容器暴露媒体元素以支持成片版本同步对照
│           │   ├── ArtifactShelf.tsx     # 成片库：同名版本切换、静帧／视频左右对照（同步播放与按帧对齐）、当前成片就地批注与产物目录切换
│           │   ├── WritingExportActions.tsx # 写作 Markdown 的富文本复制与 HTML 导出：三套排版主题、主题记忆与 [source?] 统计
│           │   ├── SubtitleCueList.tsx   # 媒体预览下方的字幕列表：当前句高亮、点击跳转
│           │   ├── TypographyPanel.tsx   # 文件预览的中文排版检查面板：问题列表（原文 → 修改后片段）、定位与全部修复
│           │   ├── MarkdownPreview.tsx   # Markdown 渲染（marked + highlight.js），沙箱 iframe 禁止脚本，外层通过同源 DOM 处理大纲、滚动、代码块换行和复制（useMarkdownCodeTools）
│           │   ├── DataTable.tsx         # 虚拟滚动的只读表格（CSV 与 Excel 共用），只挂载可见行
│           │   ├── OfficePreview.tsx     # Excel 工作表标签与表格、PPT 逐页卡片（图片按需读取，包内图片组件与 Word 共用）
│           │   ├── DocumentPreview.tsx   # Word 单栏阅读视图：标题、段落格式、列表、表格与按需读取的图片
│           │   ├── ArchivePreview.tsx    # 压缩包内容树：统计、筛选、文件夹折叠
│           │   ├── ExternalOpenNotice.tsx # 预览受限时的原因说明、推荐软件与「用默认程序打开」
│           │   ├── PreviewErrorBoundary.tsx # 预览内容的错误边界，单个文件渲染出错不影响主界面
│           │   ├── FilePreviewPanel.tsx  # 终端右侧文件预览与 Markdown / TXT 编辑面板（Ctrl+单击终端路径打开，宽度可拖拽、持久化并支持双击重置）
│           │   ├── PromptHistoryModal.tsx # 任务右键「提示词历史」弹窗：与历史会话同款，搜索、键盘选择、填入终端（不发送）或复制；状态与读取在 usePromptHistory，时间分段与高亮与 HistoryModal 共用 historyText.tsx
│           │   ├── HistoryModal.tsx      # 历史会话弹窗（侧栏「项目」标题右侧入口 / Ctrl+Shift+H）：按日期分段，CLI 胶囊筛选与「仅当前项目」、多关键词高亮搜索、键盘选择与复制恢复命令
│           │   ├── ProjectTreeDrawer.tsx # 项目目录树抽屉（顶栏右上角入口 / Ctrl+Shift+E）：懒加载目录树、筛选与全项目文件名搜索、Git 变更标记、预览与插入路径，最大化时经 portal 嵌入主区域形成「左目录树 + 中文件预览（projectTree/FileWorkspace.tsx）+ 右可折叠 CLI 面板（WorkspaceCliPane.tsx）」三栏工作区；行、搜索结果、右键菜单与图标在 projectTree/
│           │   ├── WorkspaceCliPane.tsx  # 目录树三栏视图右侧可折叠 CLI 终端外壳（原地保活复用 TerminalViewport，支持 32px 折叠窄条、左边缘调宽 320--720 px 与同项目任务快速切换）
│           │   ├── GitCommitModal.tsx    # 目录树入口的本地 Git 提交弹窗（勾选变更文件、查看单文件差异、输入说明并提交）
│           │   ├── GitConflictDiffModal.tsx # 目录树入口的只读 Git 冲突文件与合并差异
│           │   ├── UsageModal.tsx        # 本周用量弹窗（快捷键 Ctrl+Shift+U）：按 CLI → 账号 → 模型分组的用量表与近 26 周每日请求数方块图
│           │   ├── DashboardView.tsx     # Dashboard 主分析页面（侧栏顶部入口 / Ctrl+Shift+D）：跨周期 KPI、12 个月活跃热力图、趋势图、Top 5 分布、Token 构成、多组实时账号配额与模型明细，终端后台保活；各卡片（筛选栏、KPI、热力图、趋势、分布、构成、配额、模型、任务）在 dashboard/
│           │   ├── SettingsModal.tsx     # 分页设置：外观、时间、终端、账号、CLI、提醒、快捷键列表、说明（全部功能介绍，内容在 guideContent.ts）、关于与更新；各分页与通用控件（Section / Switch / IntField）在 settings/
│           │   ├── UpdateModal.tsx       # 软件更新弹窗：版本对比、更新说明、下载进度、立即重启安装、忽略此版本与 GitHub 发布页兜底
│           │   ├── AccountsSettings.tsx  # 设置 → 账号：添加 / 编辑 / 删除账号、登录入口与登录状态
│           │   ├── CliSettings.tsx       # 设置 → CLI：本机已安装的已知 CLI（清单取自主进程，与欢迎页一致）、重新检测、添加 / 编辑 / 删除自定义 CLI
│           │   ├── OnboardingModal.tsx   # 首次启动引导：选择界面语言，再显示检测到的 CLI、默认文件夹与小提示；完成后不再弹出
│           │   ├── Modal.tsx             # 所有弹窗共用的外壳（遮罩、标题栏、Esc 关闭、Tab 焦点陷阱、焦点归还）
│           │   ├── ConfirmDialog.tsx     # 应用内确认与通知弹窗，替代原生 confirm / alert
│           │   ├── MusicPlayer.tsx       # 侧栏底部迷你音乐播放器（本地目录 + 在线音乐），没有任何曲目时不显示
│           │   ├── MusicStreamsSettings.tsx # 设置 → 提醒：添加 / 删除在线音乐（列表最多显示 5 行，超出滚动）
│           │   ├── BrandIcon.tsx         # 各 CLI 品牌徽标
│           │   ├── AppLogo.tsx           # 应用 Logo
│           │   ├── WorkspaceBackground.tsx # 全工作区背景层（内置 6 套 macOS 壁纸或本地图片，带可见度遮罩与模糊度）
│           │   ├── WorkspaceRain.tsx     # 全工作区下雨氛围 Canvas 层（可开关与 0~100 连续调节雨势，pointer-events: none）
│           │   └── WorkspaceSnow.tsx     # 全工作区下雪氛围 Canvas 层（三层景深：远景柔和圆点、中景六角小雪片、近景旋转树枝状与蓬松团状雪片，单张图集离屏精灵批量绘制，可开关与 0~100 连续调节雪势，pointer-events: none）
│           └── types/index.ts            # 前端类型与 window.electronAPI 声明
```

## 3. 核心数据模型约定

```typescript
// CLI 定义：图标与默认命令；任务通过 groupId 关联到它，侧栏不再按 CLI 分组
interface CliDef {
  id: string;             // 如 "codex", "kimi", "opencode"
  name: string;           // 显示名称 "Codex", "Kimi Code"
  icon: string;           // 对应大模型品牌 Logo（"codex" | "kimi" | "opencode" | "claude" 等）
  defaultCommand: string; // 启动命令模版
}

// 侧栏里的工作文件夹；任务按 cwd 归属到文件夹，比较路径一律用 folderKey（忽略大小写与正反斜杠）
interface FolderEntry {
  path: string;           // 首次出现时的原始路径
  isExpanded: boolean;    // 展开/折叠
  pinned?: boolean;       // 置顶：置顶的文件夹始终排在最前，拖动排序只在同组内生效
  workflow?: 'code' | 'video' | 'writing'; // 手动设置的项目类型；缺省按自动识别（Remotion → video）或 code 处理
}

// 具体任务终端会话模型
interface TaskSession {
  id: string;             // 任务唯一标识（对应底层 ptyId）
  groupId: string;        // 所属 CLI 的 id（对应 CliDef.id）
  title: string;          // 任务标题，如 "Task 1: Auth Refactor"
  status: 'starting' | 'running' | 'idle' | 'waiting' | 'stopped' | 'error';
  cwd: string;            // 工作目录
  command?: string;       // 任务自定义启动命令
  accountId?: string;     // 使用的账号配置 id，缺省为该 CLI 的默认账号
  createdAt: number;
}

// 多账号配置（AppSettings.accounts，目前支持 codex / claude / kimi / grok）
interface Account {
  id: string;
  cliId: 'codex' | 'claude' | 'kimi' | 'grok';
  name: string;
  configDir: string;      // 独立配置目录（凭据与会话记录都在其中），启动时注入 CODEX_HOME / CLAUDE_CONFIG_DIR / KIMI_CODE_HOME / GROK_HOME
  env?: string;           // 附加环境变量，每行 KEY=VALUE
}
```

文件夹与任务约定：任务是一个全局有序数组（数组顺序即侧栏顺序，也是 Ctrl+Tab / Ctrl+数字 的顺序），与 `folders`（有序）、`activeTaskId`、`lastFolder`、`extraClis` 一起作为 `v2` 状态持久化；任务只能在所属文件夹内调整顺序、不能跨文件夹；多个文件夹的终端同时运行，切换任务或文件夹不得结束终端；旧的按工作区存储的数据只在首次启动时迁移，之后原样保留、不再更新、不得删除。

自定义 CLI 约定：`AppSettings.customClis`（`{ id: 'custom-xxxx', name, command }`）由用户在「设置 → CLI」维护，运行时转成 `CliDef`（`custom: true`，通用终端图标），启动时整条命令交给 PowerShell 解析（`createSession` 的 `shell` 选项）；检测与内置 CLI 一样按 `PATH` 进行，命令不存在时隐藏；删除时必须关闭并移除其任务；历史会话、用量统计和多账号不对自定义 CLI 提供；任务摘要与状态栏额度仅在其设置了「会话格式」（claude / codex / kimi，适用于这些 CLI 的包装命令，会话仍写入默认目录）时提供，额度借用对应内置 CLI 默认账号的数据（`customClis.ts` 的 `quotaCliOf`）；「恢复默认设置」不清除自定义 CLI、账号、语言和首次引导状态。

在线音乐约定：`AppSettings.musicStreams`（`{ id, name, url }`）由用户在「设置 → 提醒 → 音乐播放器」添加，支持音频直链、电台流和 `.m3u` / `.pls` 歌单（主进程 `music:resolve-stream` 展开，只接受 http(s)，不支持 `.m3u8`）；不内置任何电台或默认链接，添加前不得发起任何网络请求；在线曲目走独立的 audio 元素（跨域音频接入分析器会被静音），不做频谱；「恢复默认设置」不清除。

多语言约定：`AppSettings.language` 与 `onboardingDone` 决定界面语言和首次引导。支持语言与系统预选规则见 `src/shared/i18n.ts`；全新安装不预置任务与文件夹。

多账号约定：账号只是「配置目录 + 环境变量」，OneAI 不复制、不读取登录凭据，只按 CLI 写入让凭据存成账号目录里文件的配置项或环境变量（account-credentials.ts）；额度、模型等按账号 id 单独缓存；账号配置被删除后其任务拒绝启动，不得回落到默认账号；Antigravity（`agy`）的登录在系统凭据库、无法按目录隔离，不纳入多账号，只在账号页提供「切换账号」（终端里发送 `/logout` 后由 agy 重新登录，OneAI 不读写凭据）。

## 4. 编码与设计红线

1. **终端进程隔离与保活**：
   - 切换左侧会话时严禁销毁终端 DOM 或中断底层 PTY，必须使用隐藏（`display: none`）保活机制。
   - 视窗切换显示后必须主动触发 `fitAddon.fit()` 重新计算终端字符矩阵。
2. **额度展示原则**：
   - 额度、会话用量、系统资源与时钟统一显示在终端下方的两行状态栏（`StatusBar.tsx`），所有 CLI 展示方式一致。`5h limit:` 和 `Weekly limit:` 在上行依序排列，圆角细条进度条（参照 macOS）填充剩余额度，百分数后写 `left`；数字用系统字体加等宽数字（tabular-nums），不用等宽字体与 ASCII 方括号。`Ctx` 进度条填充上下文占用比例。支持的 CLI 在模型名称处提供行内入口，经确认输入框为空后打开终端里的原生选择器。状态栏严禁添加悬浮卡片、弹窗或遮挡视窗的浮层。
3. **平台兼容性**：
   - Windows 平台优先调用 Powershell / Cmd / Git Bash / WSL 作为底层 Shell，正确处理 Windows 换行符（CRLF）与 ConPTY 信号。
4. **界面一致性**：
   - 新弹窗统一使用 `Modal.tsx` 外壳，确认与通知使用 `ConfirmDialog.tsx`，不调用原生 `window.confirm` / `window.alert`。
   - 全局快捷键在捕获阶段统一处理：按键判定写在 `shortcuts.ts`（`resolveShortcut`），对应操作由 `App.tsx` 经 `useShortcuts` 执行；只使用 `Ctrl+Tab`、`Ctrl+数字`、`Ctrl+Shift+字母`、`Ctrl+,` 这类终端程序不用的组合，不占用 `Ctrl+字母`；新增后同步更新设置页的快捷键列表。
   - 视觉语言对齐最新 macOS（Liquid Glass）：玻璃材质只用于侧栏、顶栏、菜单与弹窗这类控件层；选中态用整块圆角填色（`bg-selected`），不加角标、描边或跟随光标的光效；工具栏按钮不带底框；侧栏分区用 `.sidebar-section-head`（13px 半粗灰字），不画分隔线；侧栏底部只放底栏的设置与截图两个按钮，其他关键操作不放在侧栏底部；强调色只留给图标、关键状态与主按钮；Git 分支标签统一用紫色文字加淡紫底（`bg-violet/10 text-violet`，不加边框）以便区分，其余标签用中性灰；字号用 `ui`(13) / `2xs`(12) / `subhead`(11) / `footnote`(10)，圆角按同心嵌套用 `rounded-lg`(8) / `rounded-popover`(12) / `rounded-sheet`(16)。
   - 顶栏只放导航与操作，不再放额度、资源与时钟。状态栏新增内容前先确认各宽度下两行都不溢出，次要信息通过 `index.css` 的 `statusbar` 容器查询收起；顶栏改动须在 `npm run check:ui` 的宽度检查中确认无重叠且任务名不被挤没。
5. **多语言**：
   - 所有显示给用户的文案经过 `t()`，代码使用简体中文原文，在 `src/shared/en.ts` 和 `src/shared/zh-TW.ts` 登记译文。模块级常量用 `T()` 登记，渲染时调用 `t()`，随语言变化的对象属性用 getter。各语言保留相同的 `{name}` 占位符。
   - 新增或修改文案后执行 `npm run check:i18n`，必须无缺失译文；不使用「已被某语言占用」的拼接句式，整句翻译。
   - 底部状态栏的任务状态固定使用英文，空闲显示 `Free`；侧栏的任务状态跟随界面语言。
   - 切换语言必须即时生效，无需重启；日期、星期等不得写死中文格式。
6. **不写死本机信息**：
   - 路径、CLI 清单、语言等一律取自本机：默认文件夹与各 CLI 默认配置目录取用户主目录（主进程 IPC），CLI 是否可用按 `PATH` 检测，界面语言按系统语言预选；示例文案不得出现个人用户名、固定盘符路径或个人称呼。
   - 新增支持的 CLI 只改 `src/main/known-clis.json`，不在界面里再写一份清单。
7. **修改后交付与发版**：
   - 每次修改项目文件并完成必要验证后，自动执行 `npm run build:win`，生成 Windows 安装版 `release/OneAI-Setup-<version>.exe`（不再默认生成便携版，需要时用 `npm run build:portable`）；核对产物的生成时间和大小，失败时明确报告。
   - 发布 GitHub Release 时，须一并上传 `OneAI-Setup-<version>.exe`、`latest.yml` 与 `OneAI-Setup-<version>.exe.blockmap`；Release 正文（更新说明）必须使用三语分段标题（`## 简体中文`、`## 繁體中文`、`## English`），客户端按当前界面语言只展示对应语言内容。

8. **分层与模块边界**（所有参与开发的 Agent 与人都须遵守；新代码必须符合，改动旧代码时不得加重现有耦合，大规模拆分另行立项，不顺手重构）：
   - 依赖单向：渲染进程只通过 preload 暴露的 `window.electronAPI` 调用主进程；`src/renderer` 不得 import `src/main`，`src/main` 不得 import `src/renderer`；`src/shared` 只放类型、常量和无副作用的纯函数，不得引入 `electron`、`node:*` 或 React。
   - 主进程按能力分模块：解析、文件系统、子进程、自定义协议各自成文件，模块导出 `setupXxx()` 自行注册 IPC；`index.ts` 只负责窗口、生命周期和调用各模块的 setup，不再新增内联业务 handler。IPC 入口统一校验参数与路径边界（如 `resolveInside`），失败以结果字段返回，不把异常抛给渲染进程。
   - 渲染进程分三层：纯逻辑（解析、计算、格式化）放 `src/renderer/src/*.ts`，不依赖 React，可单独测试；状态与副作用（IPC 调用、订阅、持久化）放自定义 hook；组件只负责展示与交互。新的全局状态不得继续堆进 `App.tsx`，先抽成 hook 再接入。
   - 扩展点：新格式、新 CLI 这类扩展以「新增模块 + 调度处一行」接入，例如文件预览按结果 `kind` 分派到各自的预览组件，CLI 清单只改 `known-clis.json`。单文件超过约 500 行或一个组件承担多种职责时，新功能写进新模块，由原文件调度。
   - 性能与稳定：耗时的 I/O 与解析在主进程异步或流式执行，并设大小、条数与超时上限；超出上限时提示用户改用对应软件打开，不硬撑。渲染层的长列表虚拟化；预览类内容包在错误边界内，单个文件出错不得影响主程序。
   - 测试按层补：纯函数与主进程模块进 `npm run check:main`，界面行为进 `npm run check:ui`；新增模块须同时补对应层的测试。

## 5. Git 提交规范

- 本项目面向全球用户并已开源，**commit 信息一律使用英文**；此规则覆盖全局规则里「Commit 信息使用中文」的默认约定，其余提交规则（仅在明确要求时才 `add` / `commit` / `push`、提交前更新文档并完成必要验证）不变。
- 前缀沿用 `init:`、`feat:`、`fix:`、`refactor:`、`docs:`、`chore:`；描述写清改了什么、原因和影响，禁止使用 "fix bug"、"update code"、"tweaks" 等泛化表述；由 Claude 参与完成的提交，信息末尾加一行 `Co-Authored-By: Claude <noreply@anthropic.com>`；由 Gemini（含 Antigravity / Gemini CLI）参与完成的提交，信息末尾加一行 `Co-Authored-By: Gemini <200291788+gemini-code-assist@users.noreply.github.com>`，让二者计入 GitHub 贡献者；此规则覆盖全局规则里「不添加 `Co-Authored-By`」，其他署名不添加。
- 示例：`feat: add custom CLI support in Settings so any command can be launched as a task`。
- 本规则生效前的历史提交保持原样，不改写历史。

## 界面回归坑点

- Windows 发布验收时，`@electron/asar` 的多层路径使用本机分隔符。直接传入正斜杠可能把已打包的入口误报为缺失。用 `path.normalize` 规范化提取路径，再与构建文件逐字节比较。
- 运行 `check:main` 时保留仓库外的系统临时目录。将 TEMP / TMP 指到仓库内会让“非仓库”用例沿父目录找到真实仓库，甚至创建真实工作树。创建前先断言测试目录没有 Git 标记。

- Git 历史审核曾把提交标识拼进普通工作区审核，仍引导 Agent 查看 HEAD。历史提交单独生成只读审核指令，测试覆盖非最新提交和工作树。
- 协作步骤曾按全局任务顺序选人，导致跨目录选错任务。用规范化 cwd 隔离候选、依赖和投递，独立工作树分别处理。
- 终端粘贴成功只表示填入草稿。跟踪回车写入与任务运行状态，提交前禁止确认结果，静默不能自动放行依赖。

- 新会话提示词队列只检查本轮排队后收到的输出。扫描整屏会把已处理的信任提示当作当前阻断，导致交接文件就绪、立即发送和普通粘贴三条路径误停。

- 一键交接只检查操作确认时，会漏掉信任目录、登录和额度阻断。审核与交接统一用 reviewScreenBlocked，并在异步准备后复查终端和输入版本，避免给已被用户接管的输入补发回车。

- 自定义审核弹窗在离屏回归中偶尔已挂载但输入框尚未获得焦点。原用固定等待 80 ms，改为有上限地等待目标输入框聚焦，仍断言实际焦点、选项和菜单状态。

- 顶栏工具按钮由回调控制显示时，宽度测试的 Topbar 夹具也要传入回调，避免漏测按钮占宽。修改 JSX 条件块后先编译，确认没有残留括号，再运行耗时的完整回归。

- 本项目用户所说的 Gemini 指 Antigravity（CLI ID 和命令均为 agy）。检查本地接入时按任务的 groupId 与 known-clis.json 核对，单查 gemini 命令会误判。

- 文件预览放大按钮时，工具组使用 display: contents 会让关闭按钮在窄面板单独换行。保留工具组的 flex 布局，检查 380 px 下查看与编辑两种状态。

隐藏的 Electron 测试窗口切换视图后，首次 capturePage 可能读到上一帧。即使 DOM 断言已通过，也先触发一次捕获，等合成帧更新后再保存，打开截图核实目标视图。

隐藏窗口里的弹窗可能停在入场动画中间，截图中会透出底层文字。检查弹窗静态布局时，先对遮罩与面板的入场动画调用 finish()，再按上面的步骤捕获。测试动画本身时保留原始时序。

模拟 preload 的 invoke 接口时保留 Promise 返回值。手机预览测试曾直接返回同步 HTML 字符串，导致调用方的 catch 报错。即便复用同步渲染函数，也应通过 async 包装测试接口。

scripts/check-ui.mjs 用外层模板字符串生成 Electron 测试脚本。内层 executeJavaScript 的反引号漏转义会提前结束模板，导致测试启动时报 TypeError。新增片段时沿用相邻的转义写法并实际运行界面测试。

定向检查把多行脚本嵌入上述模板时，外层会提前展开换行转义，导致生成的 JS 字符串断行。将脚本作为独立文件读取或按嵌套层数转义，启动 Electron 前用 `node --check` 检查生成的脚本。

Markdown 代码块在窄面板里还会受滚动条和列表缩进挤压，英文按钮可能分到两行。按代码块实际宽度收紧图标和间距，检查 280 px 面板下的英文标签及复制反馈。

Markdown 沙箱禁止脚本，调用 iframe 的 `contentWindow.setTimeout` 会导致复制反馈一直不消失。把交互计时器放在外层窗口，切换文档时清理，回归检查同时覆盖即时提示和延时恢复。

Word 预览的段内图片会触发 React 嵌套警告，原因是 DocumentPreview 的 `p` 内嵌了 SlideImage 的 `div`。后续修改段内图片时使用合法的行内容器，并检查文图混排和图片尺寸。

侧栏 Esc 关闭菜单后，useSidebarMenu 在下一帧归还焦点。若回调晚于自定义审核弹窗打开，旧任务按钮会抢走输入焦点。检查焦点时要覆盖延迟帧，归还前应确认没有打开新的菜单或弹窗。

独立运行终端截图用例时，需提供 `onSessionData` 与 `onSessionExit` 订阅及取消函数，不能依赖前面用例设置的模拟接口，否则 TerminalViewport 挂载时会报错。

额度与会话回归要覆盖长工具输出、账号改目录和并发刷新。仅取末尾 256 KiB 会漏掉 Codex 的 turn_context，导致会话 high 被配置 low 覆盖。按事件读取会话，账号变更时同步作废旧缓存和在途请求，未知账号不能回退到其他 CLI。

Claude 的合成消息曾只被 Dashboard 过滤，导致状态栏累计值偏大。Claude 与 Antigravity 的增量统计和全量统计共用记录筛选与字段解析，并用同一份会话样本做对照。

Git 工作树找不到共同祖先时不可退回 HEAD，否则会被误判为零提交并触发清理。合并和清理都要核对分支与提交归属，自动清理不得强制删除。首次提交时状态列表最多显示 1,000 项，曾夹带列表外已暂存的第 1,001 项。提交范围直接交给 Git 按字面路径限定，回归检查未选文件的暂存内容与工作区内容分别保持原样。

切分支或清理工作树会关闭预览，必须先处理普通预览和目录树编辑器里的草稿，异步返回时不能关闭新增草稿。已有提交的仓库全选后再有外部暂存也会夹带文件，应限定字面路径。Codex 近期候选可能漏掉持续写入但修改时间较旧的活跃日志，应显式纳入当前任务。终端快照与合批数据部分重叠时要按序号裁剪，协作步骤异步投递完成时只更新目标步骤，避免覆盖其他步骤。

import type { WorkspaceAtmosphere } from '../workspaceAtmosphere';
import type { DefinitionRequest, DefinitionTarget } from '../../../shared/definitionRequest';
import type {
  ActiveOpenFilePayload,
  TaskWorktree,
  HandoffFileStat,
  PrepareHandoffFileResult,
  GitWorktreeActionResult,
  GitWorktreeCreateResult,
  GitWorktreeStats,
  AccountCliId,
  CliEnvironmentInfo,
  CliInstallBatchResult,
  CliInstallEvent,
  CliInstallOutcome,
  CliInstallPhase,
  CliInstallProbe,
  CliInstallProbeReport,
  CliUpdateCheckResult,
  CliUpdateInfo,
  CliInstallerMeta,
  CreateProjectOptions,
  CreateProjectResult,
  DashboardDailyRecord,
  DashboardProjectInfo,
  DashboardSessionMeta,
  DashboardStats,
  DirectoryListResult,
  DirectoryTreeEntry,
  FilePreviewChangeHunk,
  FilePreviewResult,
  WorkbookPreview,
  GitBranchSwitchResult,
  GitChangeDiffResult,
  GitCommitResult,
  GitConflictDiffResult,
  GitConflictFilesResult,
  GitLocalBranchesResult,
  GitStatusResult,
  HistoryAccountRef,
  HistoryEntry,
  KnownCliInfo,
  LoginStatus,
  QuotaData,
  QuotaGroupSnapshot,
  SessionAccount,
  SessionCreateResult,
  SessionSnapshot,
  SystemStats,
  TaskPrompt,
  TaskPromptsResult,
  TaskSummary,
  ThemeId,
  UpdatePhase,
  UpdateProgress,
  UpdateState,
  UsageAccountInfo,
  UsageAccountRef,
  UsageCli,
  UsageDay,
  UsageRow,
  UsageStats,
  ValidateWorkspaceDirectoryResult,
  WorkspaceBackgroundImageResult,
} from '../../../shared/types';
import { THEME_IDS } from '../../../shared/types';
import type { Language } from '../../../shared/i18n';

export { THEME_IDS };
export type {
  ActiveOpenFilePayload,
  TaskWorktree,
  GitWorktreeStats,
  AccountCliId,
  CliEnvironmentInfo,
  CliInstallBatchResult,
  CliInstallEvent,
  CliInstallOutcome,
  CliInstallPhase,
  CliInstallProbe,
  CliInstallProbeReport,
  CliUpdateCheckResult,
  CliUpdateInfo,
  CliInstallerMeta,
  CreateProjectOptions,
  CreateProjectResult,
  DashboardDailyRecord,
  DashboardProjectInfo,
  DashboardSessionMeta,
  DashboardStats,
  DirectoryListResult,
  DirectoryTreeEntry,
  FilePreviewChangeHunk,
  FilePreviewResult,
  GitStatusResult,
  HistoryAccountRef,
  HistoryEntry,
  KnownCliInfo,
  LoginStatus,
  QuotaData,
  QuotaGroupSnapshot,
  SessionAccount,
  SessionSnapshot,
  SystemStats,
  TaskPrompt,
  TaskPromptsResult,
  TaskSummary,
  ThemeId,
  UpdatePhase,
  UpdateProgress,
  UpdateState,
  UsageAccountInfo,
  UsageAccountRef,
  UsageCli,
  UsageDay,
  UsageRow,
  UsageStats,
  ValidateWorkspaceDirectoryResult,
  WorkspaceBackgroundImageResult,
};

export type TaskStatus = 'starting' | 'running' | 'idle' | 'waiting' | 'stopped' | 'error';

export interface ScreenshotRect { x: number; y: number; width: number; height: number }

export interface TaskSession {
  id: string;              // 任务唯一ID（对应底层的 ptyId）
  groupId: string;         // 所属 CLI 的 ID（对应 CliDef.id）
  title: string;           // 任务名称，例如 "Task 1: Auth Refactor"
  status: TaskStatus;      // 运行状态
  cwd: string;             // 执行工作目录
  command?: string;        // 该任务使用的启动命令
  errorMessage?: string;   // 启动失败原因
  historyId?: string;      // 由历史会话恢复时的 CLI 会话 ID
  accountId?: string;      // 使用的账号配置 ID（AppSettings.accounts），缺省为 CLI 的默认账号
  worktree?: TaskWorktree; // 在独立 Git 工作树中运行时的信息；侧栏按 worktree.folder 归组
  folder?: string;         // 侧栏归属文件夹覆盖（如审核 / 交接工作树任务时仍在工作树 cwd 运行，但归在原项目文件夹下）
  busyMs?: number;         // Agent 处于运行（输出中）状态的累计毫秒数
  createdAt: number;       // 创建时间戳
}

/** 多账号：每个账号是一个独立的 CLI 配置目录（登录凭据与会话记录都在其中），目前支持 Codex、Claude Code 与 Kimi Code */
export interface Account {
  id: string;
  cliId: AccountCliId;
  name: string;
  configDir: string;       // 绝对路径；Codex 对应 CODEX_HOME，Claude Code 对应 CLAUDE_CONFIG_DIR，Kimi Code 对应 KIMI_CODE_HOME
  env?: string;            // 附加环境变量，每行 KEY=VALUE
}

/** CLI 定义：图标、默认命令；任务按其 groupId（即 CLI id）关联到这里 */
export interface CliDef {
  id: string;              // 如 "codex", "kimi", "opencode", "claude", "grok", "terminal"
  name: string;            // 显示名称，如 "Codex", "Kimi Code"
  icon: string;            // 品牌专属 Logo，未内置的 CLI 回退为通用终端图标
  defaultCommand: string;  // 默认拉起命令模版
  custom?: boolean;        // 用户在「设置 → CLI 更新」里自定义的 CLI：启动时整条命令交给 PowerShell 解析
  sessionFormat?: SessionFormat; // 自定义 CLI 复用的内置会话格式，用于读取任务摘要
}

/** 自定义 CLI 可复用的内置会话格式（会话文件由 Claude Code / Codex / Kimi Code 写入的 CLI 的包装命令适用） */
export type SessionFormat = 'claude' | 'codex' | 'kimi';

/** 用户自定义的 CLI（AppSettings.customClis）：名称与完整启动命令，没有品牌图标，用通用终端图标 */
export interface CustomCli {
  id: string;
  name: string;
  command: string;         // 完整启动命令，可带参数，如 `mycli --model x`
  sessionFormat?: SessionFormat; // 会话文件格式；缺省表示不读取会话
}

// 在线音乐：一个音频直链、电台流或 .m3u / .pls 歌单地址；name 为空时播放器用网址主机名代替
export interface MusicStream {
  id: string;
  name: string;
  url: string;
}

/** 侧栏中的一个工作文件夹；任务按 cwd 归属到文件夹，文件夹按此数组顺序显示 */
export interface FolderEntry {
  path: string;            // 首次出现时的原始路径（保留大小写），比较时用 folderKey 归一化
  isExpanded: boolean;
  pinned?: boolean;        // 置顶：置顶的文件夹始终排在列表最前，拖动排序只在同组内生效
  workflow?: import('../../../shared/workflows').ProjectWorkflow; // 手动设置的项目类型；缺省时按自动识别，识别不出为编程项目
}

export type GreetingSlot = 'morning' | 'noon' | 'afternoon' | 'evening';

export interface WorkScheduleGreetings {
  morning: string;
  noon: string;
  afternoon: string;
  evening: string;
}

export type GlassMaterial = 'clear' | 'tinted' | 'solid';
export type WorkspaceBackgroundPreset = 'none' | 'tahoe' | 'sequoia' | 'sonoma' | 'ventura' | 'monterey' | 'big-sur' | 'custom';

export interface AppSettings {
  language: Language; // 首次启动按系统语言预选，之后可在设置 → 外观切换
  onboardingDone: boolean; // 首次引导（选择语言、认识各入口）是否已完成；完成后不再弹出
  theme: 'system' | ThemeId; // 应用主题，默认跟随系统（仅在 light / dark 间切换）
  glassMaterial: GlassMaterial; // macOS 27 风格液态玻璃材质档位：clear（清透玻璃）/ tinted（柔和磨砂，默认）/ solid（纯实色）
  workspaceAtmosphere: WorkspaceAtmosphere;
  whiteNoiseMuted: boolean; // 工作区氛围静音
  whiteNoiseVolume: number; // 白噪音音量（0 ~ 100，默认 40）
  workspaceBackgroundPreset: WorkspaceBackgroundPreset; // 工作区背景：无背景 / 内置 macOS 风格壁纸 / 自定义本地图片
  workspaceBackgroundImage: string; // 自定义工作区背景图片绝对路径（仅 preset === 'custom' 时使用）
  workspaceBackgroundOpacity: number; // 工作区背景可见度（5 ~ 85%，默认 32）
  workspaceBackgroundBlur: number; // 工作区背景模糊度（0 ~ 24 px，默认 0）
  voiceReminderEnabled: boolean; // 工作满提醒时长时是否语音播报
  taskDoneSoundEnabled: boolean; // 任务由运行中转为等待输入或终端退出时播放提示音，默认 true
  taskDoneSoundVolume: number; // 提示音音量 (0 ~ 100, 默认 60)
  taskDoneSoundBackgroundOnly: boolean; // 仅当该任务不在当前视窗（非当前任务或窗口失焦）时才响，默认 false
  workReminderHours: number; // 工作时长提醒的间隔小时数，默认 1（1 ~ 12 的整数）
  workStartTime: string; // 工作开始时间（HH:MM），默认 '09:00'
  workEndTime: string; // 工作结束时间（HH:MM），默认 '18:00'
  greetingMessages: WorkScheduleGreetings; // 各时段自定义提示语；空串使用默认提示语
  terminalFontSize: number;   // 终端代码字体大小 (12 ~ 24, 默认 15)
  terminalLineHeight: number; // 终端行高 (1.2 ~ 1.6, 默认 1.3)
  uiScale: 'compact' | 'standard' | 'comfortable' | 'large'; // 界面全局字体缩放
  closeToTray: boolean; // 关闭窗口时隐藏到 Windows 系统托盘，默认 false
  terminalCursorStyle: 'bar' | 'block' | 'underline'; // 终端光标样式 (默认 'bar')
  terminalCursorBlink: boolean; // 终端光标闪烁 (默认 true)
  terminalLinkClick: boolean; // 终端链接无需按住 Ctrl，单击即打开，默认 false
  terminalSmoothScroll: boolean; // 终端滚轮 / 翻页滚动带缓动动画（约 120ms），默认 false
  previewMinimap: boolean; // 文件预览面板右侧是否显示代码缩略图（minimap），默认 true
  previewBackgroundColor: string; // 空字符串跟随主题，否则为 #RRGGBB
  treeCliDefaultCollapsed: boolean; // 进入目录树与文件预览三栏视图时默认收起右侧 CLI 面板，默认 true
  cliAutoAttachActiveFile: boolean; // 向 AI CLI 提交提示词时自动附带当前打开文件引用，默认 true
  musicDirectory: string; // 顶栏音乐播放目录，空字符串表示系统「音乐」目录
  musicPlayerVisible: boolean; // 侧栏底部是否显示音乐播放器，默认 false
  musicStreams: MusicStream[]; // 用户添加的在线音乐（音频直链、电台流、.m3u / .pls 歌单），默认空；「恢复默认设置」不会清空
  topbarDateVisible: boolean; // 状态栏时钟是否显示年月日（含农历）与星期，默认 true（字段名沿用旧版以保留已有设置）
  statusBarVisible: boolean; // 是否显示终端下方的两行状态栏，默认 true
  autoCheckUpdates: boolean; // 启动时是否自动在后台检查 GitHub 新版本，默认 true
  ignoredUpdateVersion: string; // 用户选择「忽略此版本」后记录的版本号，空串表示未忽略
  accounts: Account[]; // 多账号配置（Codex / Claude Code / Kimi Code），默认空；「恢复默认设置」不会清空
  customClis: CustomCli[]; // 用户自定义的 CLI，默认空；「恢复默认设置」不会清空
  pinnedCliIds: string[];
}

export interface RestartSessionOptions {
  command?: string;
  cwd?: string;
  shell?: boolean;
  account?: SessionAccount;
}

export interface ElectronTerminalAPI {
  isWindowMaximized: () => Promise<boolean>;
  onWindowMaximizedChange: (callback: (maximized: boolean) => void) => () => void;
  /** 关闭窗口时仍有终端进程在运行，主进程请求界面确认；参数为运行中的进程数 */
  onWindowCloseRequest?: (callback: (aliveCount: number) => void) => () => void;
  confirmWindowClose?: () => void;
  cancelWindowClose?: () => void;
  setCloseToTray?: (enabled: boolean) => void;
  selectWorkspaceDirectory?: (currentPath?: string, title?: string) => Promise<string | null>;
  createProject?: (options: CreateProjectOptions) => Promise<CreateProjectResult>;
  validateWorkspaceDirectory?: (dir: string) => Promise<ValidateWorkspaceDirectoryResult>;
  /** 自动识别项目类型（视频创作或写作项目），识别不出时为 null */
  detectProjectWorkflow?: (dir: string) => Promise<import('../../../shared/workflows').ProjectWorkflow | null>;
  listProjectActions?: (cwd: string) => Promise<import('../../../shared/projectActions').ProjectActions | null>;
  listRemotionCompositions?: (cwd: string) => Promise<import('../../../shared/projectActions').RemotionComposition[] | null>;
  loadAnnotations?: (cwd: string, file: string) => Promise<import('../../../shared/annotations').ReviewAnnotation[] | null>;
  saveAnnotations?: (cwd: string, file: string, items: import('../../../shared/annotations').ReviewAnnotation[], previous: import('../../../shared/annotations').ReviewAnnotation[]) => Promise<boolean>;
  captureAnnotationImage?: (cwd: string, bounds: { x: number; y: number; width: number; height: number }) => Promise<string | null>;
  waveformSource?: (url: string) => Promise<Uint8Array | null>;
  previewArticle?: (source: string, options: import('../../../shared/richCopy').RichExportOptions) => Promise<string | null>;
  probeAnnotationFps?: (cwd: string, file: string) => Promise<number | null>;
  readReviewSourceStamp?: (cwd: string, file: string) => Promise<string | null>;
  scanProjectArtifacts?: (cwd: string, output: string) => Promise<import('../../../shared/projectArtifacts').ArtifactScan>;
  renderQueue?: (cwd: string, action?: import('../../../shared/projectActions').RenderAction) => Promise<import('../../../shared/projectActions').RenderJob[] | null>;
  writingHistory?: (cwd: string, file: string, update?: import('../../../shared/writingCompare').WritingUpdate) => Promise<import('../../../shared/writingCompare').WritingHistory | null>;
  saveWritingSnapshot?: (cwd: string, file: string, text: string) => Promise<boolean>;
  readWritingBaseline?: (cwd: string, file: string, gitOnly?: boolean) => Promise<import('../../../shared/writingCompare').WritingBaseline | null>;
  saveSubtitleEdits?: (cwd: string, file: string, original: string, edits: import('../../../shared/subtitleEdits').SubtitleTextEdit[]) => Promise<{ ok: boolean; message?: string }>;
  copyRichMarkdown?: (source: string, options?: import('../../../shared/richCopy').RichExportOptions) => Promise<boolean>;
  exportMarkdownHtml?: (source: string, name: string, options?: import('../../../shared/richCopy').RichExportOptions) => Promise<{ ok: boolean; canceled?: boolean }>;
  readProjectThumbnail?: (cwd: string, file: string) => Promise<string | null>;
  selectWorkspaceBackgroundImage?: (currentPath?: string) => Promise<WorkspaceBackgroundImageResult>;
  readWorkspaceBackgroundImage?: (filePath: string) => Promise<WorkspaceBackgroundImageResult>;
  listMusic?: (dir?: string) => Promise<{ directory: string; tracks: Array<{ name: string; path: string }> }>;
  readMusic?: (filePath: string) => Promise<Uint8Array | null>;
  getMusicTrackUrl?: (filePath: string) => string;
  selectMusicDirectory?: (currentPath?: string) => Promise<string | null>;
  resolveMusicStream?: (url: string) => Promise<Array<{ name: string; url: string }>>;
  getPathForFile?: (file: File) => string;
  readPasteContent?: () => Promise<{ type: 'text' | 'file-path' | 'image-path' | 'none'; content: string; filePath?: string; isImage?: boolean }>;
  writeClipboardText?: (text: string) => Promise<boolean>;
  /** 区域截图：截取窗口内选区（CSS 像素）一次 */
  screenshotCapture?: (rect: ScreenshotRect) => Promise<{ ok: boolean; error?: string }>;
  /** 长截图：截取第一帧并开始拼接 */
  screenshotLongStart?: (rect: ScreenshotRect) => Promise<{ ok: boolean; height?: number; error?: string }>;
  /** 长截图：滚动后再截一帧并拼接 */
  screenshotLongCapture?: () => Promise<{ ok: boolean; status?: 'appended' | 'same' | 'lost' | 'full'; height?: number; error?: string }>;
  /** 完成截图：复制、另存为或存入临时目录（返回路径，供插入当前任务） */
  screenshotFinish?: (action: 'copy' | 'save' | 'task') => Promise<{ ok: boolean; path?: string; canceled?: boolean; error?: string }>;
  screenshotCancel?: () => Promise<boolean>;
  loadWorkspaceState?: () => string | null;
  saveWorkspaceState?: (json: string) => void;
  listSessionHistory: (accounts?: HistoryAccountRef[], projectFolder?: string) => Promise<HistoryEntry[]>;
  deleteSessionHistory: (items: Array<{ cliId: HistoryEntry['cliId']; id: string; accountId?: string }>) => Promise<{ deleted: number; failed: number }>;
  /** 本周各 CLI × 模型的用量与每日请求数（Claude Code / Codex / Antigravity / Pi）；accounts 为需要一并统计的账号配置目录 */
  getUsageStats?: (accounts: UsageAccountRef[]) => Promise<UsageStats>;
  /** 全量 Dashboard 统计（按会话与本地日期聚合，供区间/Agent/项目/账号多维过滤与等值成本估算） */
  getDashboardStats?: (accounts: UsageAccountRef[]) => Promise<DashboardStats>;
  /** 主进程里的已知 CLI 清单（设置 → CLI 更新 与欢迎安装页共用），不是写死在界面里 */
  listKnownClis?: () => Promise<KnownCliInfo[]>;
  /** 读取安装前环境信息（例如本机是否已有 Git） */
  getCliEnvInfo?: () => Promise<CliEnvironmentInfo>;
  /** 安装前网络预检：官方安装源与 npm 镜像是否可达；结果只用于提示与选择安装方式 */
  probeCliInstall?: (cliIds: string[]) => Promise<CliInstallProbeReport>;
  /** 按队列串行执行选中 CLI 的官方安装脚本 */
  installClis?: (cliIds: string[]) => Promise<CliInstallBatchResult>;
  checkCliUpdates?: (mode?: boolean | 'installed') => Promise<CliUpdateCheckResult>;
  /** 停止当前正在执行的 CLI 安装队列 */
  cancelCliInstall?: () => Promise<boolean>;
  /** 订阅 CLI 安装进度与实时输出日志 */
  onCliInstallEvent?: (callback: (event: CliInstallEvent) => void) => () => void;
  /** 通知主进程当前界面语言，主进程里会显示到界面的文案（错误、额度提示等）跟随它 */
  setLanguage?: (language: string) => Promise<void>;
  /** 当前用户的主目录，新用户首次启动时作为默认文件夹 */
  getHomeDir?: () => string;
  /** 各多账号 CLI 当前生效的默认配置目录（如 Codex 尊重 CODEX_HOME） */
  getDefaultAccountDirs?: () => Record<Account['cliId'], string>;
  /** 按 PATH 检测已安装的 CLI；custom 为用户自定义 CLI，检测到的会一并返回（name 为空）；refreshPath 为 true 时先刷新系统 PATH */
  detectClis: (custom?: Array<{ id: string; command: string }>, refreshPath?: boolean) => Promise<Array<{ id: string; name: string; command: string }>>;
  createSession: (options: { id: string; command?: string; cwd?: string; shell?: boolean; account?: SessionAccount; cols?: number; rows?: number }) => Promise<SessionCreateResult>;
  getSessionBuffer: (id: string) => Promise<string>;
  acknowledgeSession?: (id: string, seq: number) => void;
  getSessionSnapshot?: (id: string) => Promise<SessionSnapshot>;
  getSessionShellActivity?: (ids: string[]) => Promise<string[] | null>;
  /** 各任务终端及其子进程正在监听的本机端口（开发服务） */
  getSessionPorts?: (ids: string[]) => Promise<Record<string, number[]> | null>;
  /** 会话不存在（已退出或尚未启动）时返回 false */
  writeSession: (id: string, data: string) => Promise<boolean>;
  writeReviewInput: (id: string, data: string, seq: number) => Promise<boolean>;
  resizeSession: (id: string, cols: number, rows: number) => Promise<void>;
  killSession: (id: string) => Promise<void>;
  restartSession?: (id: string, options?: RestartSessionOptions) => Promise<{ success: boolean; buffer?: string; error?: string }>;
  clearSessionBuffer?: (id: string) => Promise<boolean>;
  setActiveSession?: (id: string | null, cliId?: string | null) => void;
  setActiveOpenFile?: (file: ActiveOpenFilePayload | null) => void;
  resolvePreviewPaths?: (cwd: string, candidates: string[]) => Promise<Array<string | null>>;
  allowDroppedPreview?: (paths: string[]) => Promise<boolean>;
  grantImagePreview?: (cwd: string, filePath: string) => Promise<{ path: string; url: string } | null>;
  savePreviewFile?: (cwd: string, filePath: string, content: string, original: string) => Promise<import('../../../shared/types').SavePreviewResult>;
  /** options.gitChanges 为 false 时不计算 Git 修改标记 */
  readPreviewFile?: (cwd: string, filePath: string, options?: { gitChanges?: boolean }) => Promise<FilePreviewResult>;
  readPreviewSheet?: (cwd: string, filePath: string, index: number) => Promise<WorkbookPreview | null>;
  readPreviewDeckImage?: (cwd: string, filePath: string, entry: string) => Promise<string | null>;
  openPreviewExternally?: (cwd: string, filePath: string) => Promise<boolean>;
  /** 文件预览跨文件跳转到定义：按导入路径找目标文件与位置，找不到时为 null */
  locateDefinition?: (cwd: string, fromFile: string, request: DefinitionRequest) => Promise<DefinitionTarget | null>;
  listDirectory?: (rootPath: string, relDir?: string) => Promise<DirectoryListResult>;
  copyProjectFile?: (rootPath: string, relPath: string) => Promise<boolean>;
  searchProjectFiles?: (rootPath: string, query: string) => Promise<import('../../../shared/types').ProjectFileSearchResult>;
  createProjectEntry?: (rootPath: string, relDir: string, name: string, kind: 'file' | 'dir') => Promise<import('../../../shared/types').ProjectEntryResult>;
  renameProjectEntry?: (rootPath: string, relPath: string, newName: string) => Promise<import('../../../shared/types').ProjectEntryResult>;
  trashProjectEntry?: (rootPath: string, relPath: string) => Promise<import('../../../shared/types').ProjectEntryResult>;
  revealInExplorer?: (targetPath: string) => Promise<boolean>;
  openExternal?: (url: string) => Promise<boolean>;
  /** 在资源管理器中打开文件夹，目录不存在时返回 false */
  openDirectory?: (dir: string) => Promise<boolean>;
  saveLogFile?: (defaultName: string, content: string) => Promise<{ success: boolean; canceled?: boolean; filePath?: string; error?: string }>;
  onSessionData: (callback: (event: { id: string; data: string; seq?: number }) => void) => () => void;
  onSessionExit: (callback: (event: { id: string; exitCode: number }) => void) => () => void;
  getQuota: (cliId?: string) => Promise<QuotaData | undefined>;
  getAllQuotas: () => Promise<Record<string, QuotaData>>;
  refreshQuota: (cliId?: string) => Promise<Record<string, QuotaData>>;
  /** 同步账号列表给额度服务；账号的额度以账号 id 为键，与默认账号（键为 cliId）并列返回 */
  setQuotaAccounts?: (accounts: Array<{ key: string; cliId: string; configDir: string }>) => Promise<void>;
  /** 窗口控件覆盖层的颜色与高度，随主题与界面缩放同步 */
  setTitleBarOverlay?: (opts: { color: string; symbolColor: string; height: number; backgroundColor?: string; brightness?: number }) => void;
  /** 读取任务对应会话里最近一条用户消息（仅 Claude / Codex / Kimi）；text 为 null 表示还没有消息 */
  getTaskSummaries?: (tasks: Array<{ id: string; cliId: string; cwd: string; createdAt: number; historyId?: string; configDir?: string; includeUsage?: boolean; finalCost?: boolean }>) => Promise<Record<string, TaskSummary>>;
  /** 读取任务会话里发过的全部提示词（Claude / Codex；Kimi 只有最后一条）；tasks 需包含同文件夹同 CLI 的其他任务以区分会话归属 */
  getTaskPrompts?: (request: { taskId: string; tasks: Array<{ id: string; cliId: string; cwd: string; createdAt: number; historyId?: string; configDir?: string }> }) => Promise<TaskPromptsResult>;
  /** 读取各文件夹所在 Git 仓库的当前分支（只读 .git/HEAD）；不在仓库内为 null */
  getGitBranches?: (paths: string[]) => Promise<Record<string, string | null>>;
  listLocalGitBranches?: (dir: string) => Promise<GitLocalBranchesResult>;
  switchLocalGitBranch?: (dir: string, branch: string) => Promise<GitBranchSwitchResult>;
  /** 任务级 Git 工作树：新建、读取改动量、合并回原分支、删除 */
  createGitWorktree?: (dir: string, title: string) => Promise<GitWorktreeCreateResult>;
  readGitWorktreeStats?: (worktrees: TaskWorktree[]) => Promise<Record<string, GitWorktreeStats | null>>;
  mergeGitWorktree?: (worktree: TaskWorktree) => Promise<GitWorktreeActionResult>;
  removeGitWorktree?: (worktree: TaskWorktree, mode?: 'merged' | 'discard') => Promise<GitWorktreeActionResult>;
  listGitConflicts?: (dir: string) => Promise<GitConflictFilesResult>;
  readGitConflictDiff?: (dir: string, file: string) => Promise<GitConflictDiffResult>;
  browseGit?: (dir: string, query: import('../../../shared/types').GitBrowseQuery) => Promise<import('../../../shared/types').GitBrowseResult>;
  readGitStatus?: (dir: string) => Promise<GitStatusResult>;
  /** 一键交接：建好 .tmp/handoffs/（含只忽略自身的 .gitignore）并返回一个尚不存在的交接文件路径 */
  prepareHandoffFile?: (cwd: string, relPath: string) => Promise<PrepareHandoffFileResult>;
  /** 一键交接：交接文件的大小与修改时间，不存在时为 null */
  statHandoffFile?: (cwd: string, relPath: string) => Promise<HandoffFileStat | null>;
  readGitChangeDiff?: (dir: string, file: string) => Promise<GitChangeDiffResult>;
  commitGitChanges?: (dir: string, files: string[], message: string) => Promise<GitCommitResult>;
  /** 在该账号的环境下运行 CLI 的状态命令，判断是否已登录 */
  checkAccountLogin?: (account: SessionAccount) => Promise<LoginStatus | { error: string }>;
  /** 为新增账号建议一个未被配置且磁盘上尚不存在的目录 */
  suggestAccountDir?: (cliId: Account['cliId'], usedDirs: string[]) => Promise<string | null>;
  /** 只读探测账号配置目录是否存在、是目录还是文件以及是否非空 */
  inspectAccountDir?: (dir: string) => Promise<{ resolved: string | null; exists: boolean; isDirectory: boolean; isFile: boolean; hasEntries: boolean }>;
  onQuotaUpdate: (callback: (quotas: Record<string, QuotaData>) => void) => () => void;
  /** 状态栏关闭时停止整机资源采样，重新打开后恢复 */
  setSystemStatsEnabled?: (enabled: boolean) => void;
  onSystemStats: (callback: (stats: SystemStats) => void) => () => void;
  /** 应用更新：读取状态、检查、下载、重启安装、打开 GitHub Release 页面与状态订阅 */
  getUpdateState?: () => Promise<UpdateState>;
  checkForUpdates?: (manual?: boolean) => Promise<UpdateState>;
  downloadUpdate?: () => Promise<{ ok: boolean; error?: string }>;
  installUpdate?: () => Promise<{ ok: boolean; error?: string }>;
  openUpdateRelease?: () => Promise<boolean>;
  onUpdateState?: (callback: (state: UpdateState) => void) => () => void;
}

declare global {
  interface Window {
    electronAPI: ElectronTerminalAPI;
  }
}

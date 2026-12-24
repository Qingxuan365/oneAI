import type { ProjectWorkflow, VideoAspectRatio, VideoFps, VideoWorkflow } from './workflows';
export type AccountCliId = 'codex' | 'claude' | 'kimi' | 'grok';

export interface SessionAccount {
  cliId: AccountCliId;
  configDir: string;
  env?: Record<string, string>;
}

export interface LoginStatus {
  loggedIn: boolean | null;  // null：命令输出无法识别
  detail?: string;           // 可显示的补充信息，如 Claude 返回的邮箱；无则缺省
}

export type HistoryCliId = 'claude' | 'codex' | 'kimi' | 'agy' | 'opencode';

export interface HistoryEntry {
  id: string;
  cliId: HistoryCliId;
  title: string;
  cwd: string;
  cwdMissing?: boolean;      // 已确认工作目录不存在或不是目录
  updatedAt: number;
  command: string;           // 恢复该会话的完整启动命令
  accountId?: string;        // 非默认账号时携带账号配置 id；默认账号缺省
  accountName?: string;      // 非默认账号时携带账号名称
}

export interface HistoryAccountRef {
  id: string;
  name: string;
  cliId: string;
  configDir: string;
}

export interface QuotaGroupSnapshot {
  group: string;
  fiveHourPercent: number;
  fiveHourResetsIn: string;
  sevenDayPercent: number;
  sevenDayResetsOn: string;
}

export interface QuotaData {
  cliId: string;
  cliName: string;
  model?: string;
  effort?: string;           // 推理思考等级: 'low' | 'medium' | 'high' | 'xhigh' | 'max'
  planType?: string;
  tokens?: number;           // 最近活跃会话累计 token（输入 + 输出 + 缓存读写），无数据时缺省
  tokenInput?: number;       // 最近活跃会话累计未命中缓存输入 token，无数据时缺省
  tokenOutput?: number;      // 最近活跃会话累计输出 token，无数据时缺省
  tokenCache?: number;       // 最近活跃会话累计缓存 token（缓存读 + 缓存写），无数据时缺省
  cacheHitPercent?: number;  // 最近活跃会话缓存命中率（0-100），无数据时缺省
  ctxPercent?: number;       // 最近活跃会话当前上下文占用百分比（0-100），无数据时缺省
  ctxTokens?: number;        // 最近活跃会话当前上下文 token 数，无数据时缺省
  ctxWindow?: number;        // 当前模型上下文窗口上限（token），仅在 CLI 明确提供时填写
  costUsd?: number;          // 最近活跃会话累计费用（美元），Claude Code / Pi 提供
  sessionId?: string;        // 提供会话级字段的日志或快照标识
  sessionScope?: 'task' | 'latest';
  ctxEstimated?: boolean;
  fiveHourPercent: number;   // 5h remaining pct (0-100)，未知为 -1
  fiveHourResetsIn: string;  // e.g. "2h 45m"
  fiveHourResetAt?: number; // Unix 时间戳，单位毫秒
  sevenDayPercent: number;   // 7d remaining pct (0-100)，未知为 -1
  sevenDayResetsOn: string;  // e.g. "4d 2h 47m"
  sevenDayResetAt?: number;  // Unix 时间戳，单位毫秒
  quotaGroups?: QuotaGroupSnapshot[]; // 同一账号下的多组独立额度（如 Antigravity 的 Gemini / Claude / Argon 分组）
  lastUpdated: number;
  status: 'normal' | 'warning' | 'critical' | 'offline';
  message?: string;
}

export type TaskSessionUsage = Pick<QuotaData, 'model' | 'effort' | 'tokens' | 'tokenInput' | 'tokenOutput' | 'tokenCache' | 'cacheHitPercent' | 'ctxPercent' | 'ctxTokens' | 'ctxWindow' | 'costUsd'>;

export interface TaskSummary {
  text: string | null;
  sessionId?: string;
  usage?: TaskSessionUsage;
  usageScope?: QuotaData['sessionScope'];
  /** 任务会话按公开 API 价格估算的累计花费（美元）；只在会话能明确归属到任务、模型已收录价格时提供 */
  costUsd?: number;
}

/** 任务会话里用户发过的一条提示词（at 为发送时间，读不到时缺省） */
export interface TaskPrompt {
  text: string;
  at?: number;
}

/** 提示词历史：按发送顺序由早到晚；Kimi Code 本机只保存最后一条；truncated 表示只读了会话文件末尾 */
export interface TaskPromptsResult {
  ok: boolean;
  prompts: TaskPrompt[];
  truncated?: boolean;
  error?: 'unsupported' | 'no-session' | 'read-failed';
}

export type UsageCli = 'claude' | 'codex' | 'agy';

export interface UsageRow {
  cliId: UsageCli;
  accountId: string;         // OneAI 账号 id；默认账号为 'default'
  accountName: string;       // 账号名，默认账号为「默认账号」
  model: string;
  requests: number;          // 请求数：一次模型回复算一次
  sessions: number;          // 本周内出现过该模型回复的会话数
  subagent?: boolean;        // CLI 自动发起的子会话（如 Codex 自动审查），不是用户选用的模型
  input: number;             // 未命中缓存的输入 tokens
  output: number;
  cacheRead: number;
  cacheWrite: number;
}

export interface UsageDay {
  date: string;              // 本地日期 YYYY-MM-DD
  requests: number;
  by: Record<string, number>; // 键为 `${cliId}:${accountId}`，值为当天该 CLI 账号的请求数
}

export interface UsageAccountInfo {
  cliId: UsageCli;
  accountId: string;
  name: string;
}

export interface UsageStats {
  generatedAt: number;
  weekStart: number;         // 本周周一 00:00（本地时间）的毫秒时间戳
  accounts: UsageAccountInfo[]; // 统计范围内出现过用量的 CLI 账号
  rows: UsageRow[];          // 本周各 CLI × 账号 × 模型，按 tokens 降序
  days: UsageDay[];          // 周一对齐、连续的每日请求数，到本周周日为止
}

export interface DashboardSessionMeta {
  id: number;
  cliId: UsageCli;
  accountId: string;
  accountName: string;
  project: string;           // 归一化项目键（normalizePathKey），无 cwd 时为空串
  projectPath: string;
  projectName: string;
}

export interface DashboardDailyRecord {
  s: number;                 // 对应 sessions 中的 id
  date: string;              // 本地日期 YYYY-MM-DD
  model: string;
  modelId?: string;
  subagent?: boolean;
  requests: number;
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  costUsd: number;
  costPriced: boolean;
  pricedTokens?: number;
}

export interface DashboardProjectInfo {
  key: string;
  path: string;
  name: string;
}

export interface DashboardStats {
  generatedAt: number;
  timezone: string;
  earliestDate: string | null;
  accounts: UsageAccountInfo[];
  projects: DashboardProjectInfo[];
  sessions: DashboardSessionMeta[];
  records: DashboardDailyRecord[];
}

export interface UsageAccountRef {
  id: string;
  name: string;
  cliId: string;
  configDir: string;
}

export interface SystemStats {
  cpuPercent: number;
  gpuPercent: number | null;
  memUsedBytes: number;
  memTotalBytes: number;
  netUpBytesPerSec: number | null;
  netDownBytesPerSec: number | null;
}

export interface FilePreviewChangeHunk {
  /** 1-based 锚定行号（滚动定位用） */
  startLine: number;
  /** 1-based 新增/修改结束行号（纯删除时与 startLine 相等） */
  endLine: number;
  kind: 'change' | 'delete';
  /** 删除旧行应插入到新文件哪一行之前（1-based；等于 totalLines + 1 表示插在文件末尾） */
  insertBeforeLine?: number;
  /** 该修改块中被删除的旧代码行（不含前缀 '-'） */
  deletedLines?: string[];
}

/** 压缩包内的一个条目（路径用 / 分隔，文件夹不带结尾斜杠） */
export interface ArchiveEntry {
  path: string;
  isDir: boolean;
  size: number;
  compressedSize?: number;
  mtime?: number;
}

export interface ArchivePreview {
  format: string;
  entries: ArchiveEntry[];
  /** 压缩包里的条目总数（可能多于返回的 entries） */
  total: number;
  truncated: boolean;
  encrypted: boolean;
  error?: string;
}

/** Excel 工作表里的图片引用（按需通过 IPC 读取包内图片） */
export interface SheetImage {
  /** 0-based 行号（与 rows 索引对齐）；无行列锚点（absoluteAnchor）时省略 */
  row?: number;
  /** 0-based 列号（与 rows[row] 索引对齐）；无行列锚点时省略 */
  col?: number;
  /** 图片在 xlsx 包内的路径（如 xl/media/image1.png） */
  entry: string;
  /** cell：嵌入单元格图片（WPS DISPIMG / Excel 365）；floating：锚定在工作表上的浮动图片 */
  kind: 'cell' | 'floating';
  /** 图片名称或描述，供悬停与放大预览标题显示 */
  name?: string;
}

/** Excel 工作表预览：只读前若干行与列，其余提示用 Excel / WPS 打开 */
export interface SheetData {
  /** 按行读取的单元格文本（已按共享字符串、日期格式转换） */
  rows: string[][];
  /** 工作表中的图片（嵌入单元格图与浮动图），按需另行读取 */
  images?: SheetImage[];
  /** 图片超过数量上限时为 true */
  truncatedImages?: boolean;
  /** 工作表声明的总行数（来自 dimension，可能缺失） */
  totalRows?: number;
  truncatedRows: boolean;
  truncatedCols: boolean;
  error?: string;
}

export interface WorkbookPreview {
  sheets: string[];
  active: number;
  data: SheetData;
  error?: string;
}

/**
 * 幻灯片排版元素（按页面坐标绘制）。长度单位统一为「幻灯片宽度的比例」（0--1），
 * 纵向坐标 y / h 也按宽度换算，渲染时用容器宽度缩放即可保持比例；颜色均为 CSS 颜色串（含透明度时为 rgba）。
 */
export interface SlideTextRun {
  text: string;
  /** 字号，幻灯片宽度的比例 */
  size: number;
  color?: string;
  bold?: true;
  italic?: true;
  underline?: true;
  strike?: true;
  /** 字体名（来自 latin / ea，主题字体已解析为实际字体名） */
  font?: string;
  /** 字间距，幻灯片宽度的比例 */
  spacing?: number;
  /** 上标为正、下标为负，取 baseline 百分比 /100（如 0.3） */
  baseline?: number;
}

export interface SlideParagraph {
  align?: 'left' | 'center' | 'right' | 'justify';
  /** 行距倍数（spcPct / 100000）；与 lineHeightAbs 二选一 */
  lineHeight?: number;
  /** 固定行距（spcPts），幻灯片宽度的比例 */
  lineHeightAbs?: number;
  /** 段前 / 段后间距，幻灯片宽度的比例 */
  spaceBefore?: number;
  spaceAfter?: number;
  /** 缩进与首行缩进，幻灯片宽度的比例 */
  indent?: number;
  marginLeft?: number;
  /** 项目符号字符；自动编号已换算成文字（如 "1."） */
  bullet?: string;
  bulletColor?: string;
  runs: SlideTextRun[];
  /** 空段落的字号（保持空行高度），幻灯片宽度的比例 */
  emptySize?: number;
}

export interface SlideTextBody {
  anchor: 'top' | 'middle' | 'bottom';
  /** 内边距 [左, 上, 右, 下]，幻灯片宽度的比例 */
  insets: [number, number, number, number];
  wrap: boolean;
  /** 竖排文字（vert / eaVert） */
  vertical?: true;
  paragraphs: SlideParagraph[];
}

export interface SlideGradient {
  /** CSS linear-gradient 角度（度，0 为向上、90 为向右）；radial 时省略 */
  angle?: number;
  radial?: true;
  stops: Array<{ pos: number; color: string }>;
}

/** 自定义形状的一条路径：SVG path 数据，坐标系为 w × h */
export interface SlidePath {
  w: number;
  h: number;
  d: string;
  noFill?: true;
  noStroke?: true;
}

export interface SlideElement {
  kind: 'shape' | 'image' | 'table';
  x: number;
  y: number;
  w: number;
  h: number;
  /** 顺时针旋转角度（度） */
  rotate?: number;
  flipH?: true;
  flipV?: true;
  /** 形状几何：未识别的预设形状按 rect 处理 */
  geometry?: 'rect' | 'roundRect' | 'ellipse' | 'line' | 'path';
  /** geometry 为 path 时的自定义路径（a:custGeom），各自按 w × h 坐标系拉伸到元素框 */
  paths?: SlidePath[];
  /** roundRect 圆角半径，幻灯片宽度的比例 */
  radius?: number;
  fill?: string;
  gradient?: SlideGradient;
  /** 形状或图片的透明度（0--1），用于 blip 的 alphaModFix */
  opacity?: number;
  line?: { color: string; width: number; dash?: 'dash' | 'dot' };
  /** 图片在包内的路径（按需读取），以及按比例裁剪 [左, 上, 右, 下]（0--1） */
  image?: string;
  crop?: [number, number, number, number];
  text?: SlideTextBody;
  /** 表格：行 → 单元格（简化：只保留文字、单元格填充与列宽比例） */
  table?: { colWidths: number[]; rows: Array<Array<{ text: SlideTextBody; fill?: string }>> };
}

export interface SlidePreview {
  index: number;
  title: string;
  lines: string[];
  /** 幻灯片里引用的图片在 pptx 包内的路径，按需另行读取 */
  images: string[];
  /** 按页面坐标绘制的元素（含版式 / 母版中的非占位符元素，按绘制顺序）；解析失败或超限时省略，界面退回文字列表 */
  elements?: SlideElement[];
  /** 页面背景：纯色、渐变或图片 */
  background?: { fill?: string; gradient?: SlideGradient; image?: string };
}

export interface SlideDeckPreview {
  slides: SlidePreview[];
  total: number;
  truncated: boolean;
  /** 幻灯片宽高比（宽 / 高） */
  aspect: number;
  error?: string;
}

/** Word 段落里格式相同的一段文字，或一张内嵌图片（image 为 docx 包内路径，如 word/media/image1.png，按需另行读取；width / height 为文档排版尺寸，单位 twips） */
export type DocxRun =
  | { text: string; bold?: true; italic?: true; underline?: true; strike?: true; link?: true }
  | { image: string; width?: number; height?: number };

export interface DocxParagraph {
  type: 'paragraph';
  /** 标题、副标题、1--6 级标题与引用；普通段落省略 */
  style?: 'title' | 'subtitle' | 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6' | 'quote';
  align?: 'center' | 'right' | 'justify';
  /** 列表项：id 为 Word 的 numId（区分不同列表），level 从 0 开始，ordered 为编号列表 */
  list?: { id: string; level: number; ordered: boolean };
  runs: DocxRun[];
}

export interface DocxTable {
  type: 'table';
  /** 行 → 单元格纯文本（单元格内多段用 \n 连接） */
  rows: string[][];
  truncated?: true;
}

export interface DocxPageSetup {
  /** 纸张宽高（twips，1 英寸 = 1440 twips；A4 纵向为 11906 × 16838） */
  width: number;
  height: number;
  /** 页边距 [上, 右, 下, 左]（twips） */
  margins: [number, number, number, number];
}

export interface DocxPageBreak {
  type: 'page-break';
  /** manual：手动分页 / 段前分页；rendered：Word 保存的软分页点；section：分节换页 */
  kind: 'manual' | 'rendered' | 'section';
  /** 分节换页后新一节的纸张与边距（仅节配置发生变化时携带） */
  page?: DocxPageSetup;
}

export type DocxBlock = DocxParagraph | DocxTable | DocxPageBreak;

export interface DocumentPreview {
  blocks: DocxBlock[];
  /** 首节纸张尺寸与页边距（仅文档包含 w:sectPr 尺寸/边距时提供，缺省按 A4 纵向处理） */
  page?: DocxPageSetup;
  /** 超过块数上限，只显示了前面一部分 */
  truncated: boolean;
  error?: string;
}

export const MAX_PREVIEW_EDIT_BYTES = 1024 * 1024;
export type SavePreviewResult = { ok: boolean; message?: string; conflict?: true };

export type FilePreviewResult =
  | { kind: 'text'; path: string; size: number; content: string; readOnly?: true; changes?: FilePreviewChangeHunk[]; pageUrl?: string }
  | { kind: 'image'; path: string; size: number; dataUrl: string }
  | { kind: 'video' | 'audio'; path: string; size: number; url: string; mime: string }
  | { kind: 'archive'; path: string; size: number; archive: ArchivePreview }
  | { kind: 'pdf'; path: string; size: number; url: string }
  | { kind: 'sheet'; path: string; size: number; workbook: WorkbookPreview }
  | { kind: 'slides'; path: string; size: number; deck: SlideDeckPreview }
  | { kind: 'document'; path: string; size: number; document: DocumentPreview }
  | { kind: 'binary' | 'error'; path: string; size?: number; message?: string }
  /** limit：该类型的预览上限（字节），渲染进程据此提示用哪类软件打开 */
  | { kind: 'too-large'; path: string; size: number; limit: number; message?: string };

/** 新建项目时可选写入的起始文件 */
export type ProjectStarterFile = 'readme' | 'gitignore' | 'agents';

export interface CreateProjectOptions {
  parentDir: string;
  name: string;
  initGit?: boolean;
  starterFiles?: ProjectStarterFile[];
  /** 项目类型：视频与写作项目额外写入专属的起始文件与目录 */
  workflow?: ProjectWorkflow;
  videoWorkflow?: VideoWorkflow;
  /** 视频项目的画幅与帧率预设（写入 AGENTS.md 与分镜／剪辑简报头部） */
  aspectRatio?: VideoAspectRatio;
  fps?: VideoFps;
  /** 只建空目录，留给终端里的 Remotion 脚手架（create-video 要求空目录），不写起始文件也不初始化 Git */
  scaffold?: boolean;
}

export interface CreateProjectResult {
  ok: boolean;
  path?: string;
  gitInitialized?: boolean;
  gitWarning?: string;
  /** 实际写入的起始文件名，如 README.md */
  createdFiles?: string[];
  /** 只建了空目录，等待脚手架命令 */
  scaffold?: boolean;
  error?: string;
}

export interface ValidateWorkspaceDirectoryResult {
  ok: boolean;
  path?: string;
  error?: string;
}

export type WorkspaceBackgroundImageResult =
  | { ok: true; path: string; dataUrl: string }
  | { ok: false; canceled?: boolean; error?: string };

export interface MarkdownStats {
  words: number;
  minutes: number;
}

export interface DirectoryTreeEntry {
  name: string;
  relPath: string;   // 相对于项目根目录的正斜杠路径
  fullPath: string;  // 解析后的原生绝对路径，供文件预览与在资源管理器中定位
  isDir: boolean;
  dimmed?: boolean;  // 隐藏文件/目录或常见构建/依赖目录（如 node_modules、.git、dist）
  markdownStats?: MarkdownStats;
}

/** 项目内全局搜索的命中项（与目录树条目同一套路径格式） */
export interface ProjectFileMatch {
  name: string;
  relPath: string;
  fullPath: string;
  isDir: boolean;
}

export interface ProjectFileSearchResult {
  ok: boolean;
  matches: ProjectFileMatch[];
  /** 命中过多、检查条目或耗时达到上限而提前停止 */
  truncated: boolean;
  scanned: number;
  error?: string;
}

export interface DirectoryListResult {
  ok: boolean;
  rootPath: string;
  dirPath: string;
  entries: DirectoryTreeEntry[];
  truncated?: boolean;
  totalCount?: number;
  error?: string;
}

export type ProjectEntryKind = 'file' | 'dir';

/** 目录树新建 / 重命名 / 删除的结果；路径相对项目根目录 */
export type ProjectEntryResult =
  | { ok: true; relPath: string; fullPath: string; kind: ProjectEntryKind }
  | { ok: false; error: string };

export type GitLocalBranchesResult =
  | { ok: true; branches: string[]; currentBranch: string | null }
  | { ok: false; error: string };

export type GitBranchSwitchResult = { ok: true } | { ok: false; error: string; currentBranch?: string };

/** 任务的独立 Git 工作树：任务在 path 下运行，侧栏仍归在创建它的文件夹 folder 下 */
export interface TaskWorktree {
  /** 工作树目录（任务 cwd 是它或它下面的子目录） */
  path: string;
  /** 仓库主工作区根目录 */
  root: string;
  /** 创建任务时所在的侧栏文件夹 */
  folder: string;
  /** 工作树所在的新分支，以 oneai/ 开头 */
  branch: string;
  /** 创建时主工作区所在的分支，合并时合回这里 */
  base: string;
}

export type GitWorktreeCreateResult = { ok: true; worktree: TaskWorktree; cwd: string } | { ok: false; error: string };
export type GitWorktreeActionResult = { ok: true } | { ok: false; error: string };

/** 工作树相对创建时分支的改动：已提交与未提交的合计，files 含未跟踪文件 */
export interface GitWorktreeStats {
  added: number;
  deleted: number;
  files: number;
  /** 未提交的文件数（合并前需要先提交） */
  uncommitted: number;
  /** 分支上已有的提交数 */
  commits: number;
}

export type GitConflictFilesResult = { ok: true; files: string[] } | { ok: false; error: string };
export type GitConflictDiffResult = { ok: true; diff: string } | { ok: false; error: string };

export type GitChangeStatus = 'modified' | 'added' | 'deleted' | 'renamed' | 'untracked' | 'conflicted';

export interface GitStatusEntry {
  path: string;
  originalPath?: string;
  indexStatus: string;
  worktreeStatus: string;
  status: GitChangeStatus;
}

export type GitStatusResult =
  | {
      ok: true;
      branch: string | null;
      entries: GitStatusEntry[];
      hasConflicts: boolean;
      truncated?: boolean;
      totalCount?: number;
      insertions?: number;
      deletions?: number;
    }
  /** notRepo：确认目录不在 Git 仓库内（向上找不到 .git）；其他失败（git 未安装、超时等）不设 */
  | { ok: false; error: string; notRepo?: boolean };

/** 一键交接：准备交接文件的结果，path 是实际使用的相对路径（重名时带序号） */
export type PrepareHandoffFileResult = { ok: true; path: string } | { ok: false; error: string };

export interface HandoffFileStat {
  size: number;
  mtimeMs: number;
}

export type GitChangeDiffResult = { ok: true; diff: string } | { ok: false; error: string };

export type GitCommitResult =
  | { ok: true; hash: string; summary: string }
  | { ok: false; error: string };

export interface SessionCreateResult {
  success: boolean;
  reused?: boolean;
  buffer?: string;
  error?: string;
}

export interface SessionSnapshot {
  buffer: string;
  seq: number;
  alive: boolean;
  exitCode?: number;
}

export type UpdatePhase =
  | 'idle'
  | 'checking'
  | 'available'
  | 'not-available'
  | 'downloading'
  | 'downloaded'
  | 'error';

export interface UpdateProgress {
  percent: number;
  transferred: number;
  total: number;
  bytesPerSecond: number;
}

export interface UpdateState {
  phase: UpdatePhase;
  currentVersion: string;
  latestVersion?: string;
  releaseName?: string;
  releaseNotes?: string;
  releaseDate?: string;
  releaseUrl: string;
  /** 安装版可应用内直接下载并覆盖安装；开发模式或便携版仅支持检测并跳转浏览器下载 */
  canAutoUpdate: boolean;
  progress?: UpdateProgress;
  error?: string;
  checkedAt?: number;
}

export interface CliInstallerMeta {
  featuredOrder: number;
  powershellCommand: string;
  docsUrl: string;
  requiresGit?: boolean;
  requiresNode?: boolean;
  minNodeVersion?: string;
  /** 预检用的官方下载地址；缺省从 powershellCommand 里的 https 地址推导 */
  probeUrl?: string;
  /** 官方源不可达时改用的 npm 镜像包名；只登记官方确实发布平台包的 CLI */
  npmMirrorPackage?: string;
}

/** 安装前网络预检：官方安装源与 npm 镜像是否可达 */
export interface CliInstallProbe {
  cliId: string;
  /** 官方安装源地址（用于提示具体域名） */
  url: string;
  host: string;
  official: boolean;
  /** npm 镜像是否可达；未登记镜像包时为 null */
  mirror: boolean | null;
  /** 官方源探测失败时的原始错误，仅用于日志与排查 */
  error?: string;
}

export interface CliInstallProbeReport {
  checkedAt: number;
  probes: CliInstallProbe[];
}

/** 已安装 CLI 的更新方式：最新版本查官方版本地址（versionUrl，返回 { version } JSON 或纯文本版本号）或 npm 官方源，更新时在新终端执行 command（CLI 自带更新命令或重跑官方安装脚本） */
export interface CliUpdateMeta {
  command: string;
  npmPackage?: string;
  /** 官方版本地址，{platform} 按本机架构替换为 windows_amd64 / windows_arm64 */
  versionUrl?: string;
}

export interface KnownCliInfo {
  id: string;
  name: string;
  command: string;
  aliases?: string[];
  installer?: CliInstallerMeta;
  manualInstallDocsUrl?: string;
  update?: CliUpdateMeta;
}

export interface CliUpdateInfo {
  cliId: string;
  name: string;
  currentVersion: string;
  latestVersion: string;
  /** 更新命令，取自 known-clis.json */
  command: string;
}

export interface CliUpdateCheckResult {
  ok: boolean;
  updates: CliUpdateInfo[];
  versions?: Record<string, string>;
  checkedAt: number;
  error?: string;
}

export type CliInstallPhase = 'idle' | 'queued' | 'installing' | 'done' | 'error' | 'canceled';

export interface CliInstallOutcome {
  ok: boolean;
  alreadyInstalled?: boolean;
  detectedAfterInstall?: boolean;
  canceled?: boolean;
  error?: string;
}

export type CliInstallEvent =
  | { type: 'status'; cliId: string; status: CliInstallPhase; error?: string; detectedAfterInstall?: boolean }
  | { type: 'log'; cliId: string; chunk: string }
  | { type: 'source'; cliId: string; source: 'official' | 'mirror' }
  | { type: 'complete'; results: Record<string, CliInstallOutcome>; installedIds: string[] };

export interface CliInstallBatchResult {
  ok: boolean;
  error?: string;
  results?: Record<string, CliInstallOutcome>;
  installedIds?: string[];
}

export interface CliEnvironmentInfo {
  hasGit: boolean;
  hasNode: boolean;
  nodeVersion?: string;
  platform: string;
}

export interface ActiveOpenFilePayload {
  cwd: string;
  path: string;
  relativePath: string;
  line?: number;
  dirty?: boolean;
  unsavedContent?: string;
}

/** 全部内置主题 ID 单一事实源；新增主题须同步 themes.ts、index.css、index.html 与 terminalThemes.ts */
export const THEME_IDS = [
  'light', 'dark', 'bean', 'parchment', 'dusk', 'nord', 'lavender', 'mist', 'forest', 'ink',
  'darcula', 'monokai', 'solarized-dark', 'solarized-light', 'idea-classic-light', 'one-dark', 'github-light', 'gruvbox-dark',
] as const;

export type ThemeId = (typeof THEME_IDS)[number];
export interface GitBrowseQuery {
  kind: 'log' | 'files' | 'diff'
  branch?: string
  skip?: number
  hash?: string
  file?: string
  full?: boolean
}
export interface GitBrowseResult {
  root?: string
  commits?: { hash: string; title: string; date: string; parents: string[]; refs: string }[]
  files?: { path: string; code: string; plus?: string; minus?: string }[]
  diff?: string
  error?: string
}

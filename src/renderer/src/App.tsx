import type { PreviewGitGuard } from './components/FilePreviewPanel';
import React, { useState, useEffect, useMemo, useCallback, useRef, Suspense, lazy } from 'react';
import { createPortal } from 'react-dom';
import { Sidebar, SIDEBAR_MAX_WIDTH, SIDEBAR_MIN_WIDTH } from './components/Sidebar';
import { Topbar } from './components/Topbar';
import { ScriptActions } from './components/ScriptActions';
import { useProjectArtifacts } from './hooks/useProjectArtifacts';
import type { ReviewTargets } from './components/AnnotationPanel';
import { ReviewDeliveryQueue } from './components/ReviewDeliveryQueue';
import { useReviewDelivery } from './hooks/useReviewDelivery';
import { supportsReviewAutoSubmit } from './reviewDelivery';
import { StatusBar } from './components/StatusBar';
import { useWorkspaceTools } from './hooks/useWorkspaceTools';
import { WorkspaceTools } from './components/WorkspaceTools';
import { QueuedPromptBlockReason, TerminalViewport, TerminalViewportRef } from './components/TerminalViewport';
import { WorkspaceCliPane } from './components/WorkspaceCliPane';
import { Modal } from './components/Modal';
import { ConfirmDialog } from './components/ConfirmDialog';
import { HomeStart } from './components/HomeStart';
import { WorkspaceAtmosphereLayer } from './components/WorkspaceAtmosphereLayer';
import { WorkspaceBackground } from './components/WorkspaceBackground';
import { ActiveOpenFilePayload, CustomCli, GitStatusResult, TaskSession, TaskWorktree, HistoryEntry, Account, KnownCliInfo, CliUpdateInfo } from './types';
import { BUILTIN_CLIS, MODEL_PICKER_COMMANDS, isFeaturedCli, mergeDetectedExtras, sortClisAlphabetically } from './clis';
import { buildPromptHistoryRequest, formatAgo } from './taskSummary';
import { ensureFolder, setFolderWorkflow, folderKey, folderName, historySessionKey, nextTaskTitle, orderedTasks, suggestProjectParentDir, taskFolder, tasksInFolder } from './workspaceState';
import { accountCli, homeDir, quotaKey, toSessionAccount } from './accounts';
import { quotaCliOf, toCliDef } from './customClis';
import { DEFAULT_SETTINGS } from './appSettings';
import { t } from './i18n';
import { quoteTerminalPath } from '../../shared/paths';
import { isTaskAlive, startOutcome } from './taskStatus';
import { isQuotaExhausted, isRelayCli, pickRelayAccount } from './quotaRelay';
import { playTaskDoneSound } from './taskDoneSound';
import { buildHandoffFilePath, buildHandoffNotePrompt, buildHandoffPrompt, buildHandoffTaskTitle, buildReviewPrompt, buildReviewTaskTitle, firstSessionPrompt, formatReviewSince, handoffNoteBlocker, reviewGitContext, ReviewOptions } from './reviewPrompt';
import { useAppSettings } from './hooks/useAppSettings';
import { useConfirmDialog } from './hooks/useConfirmDialog';
import { buildTaskModels, taskQuotaOf } from './taskModel';
import { buildScreenshotTargets } from './screenshotTargets';
import { relativeToCwd, type TerminalPrompt } from './previewSelection';
import { pickTreeTask, resolveInsertPath, resolveTreeEntryCollapse, taskBelongsToTree, treeProjectRoot, type TreeEntryIntent } from './treeCliPane';
import { useScreenshot } from './hooks/useScreenshot';
import { ScreenshotOverlay } from './components/ScreenshotOverlay';
import { useAppUpdate } from './hooks/useAppUpdate';
import { useWorkReminder } from './hooks/useWorkReminder';
import { useAppearance } from './hooks/useAppearance';
import { useMotionPause } from './hooks/useMotionPause';
import { usePersistentState } from './hooks/usePersistentState';
import { useWorkspace } from './hooks/useWorkspace';
import { useProjectWorkflows } from './hooks/useProjectWorkflows';
import { isProjectWorkflow, REMOTION_SCAFFOLD_COMMAND, type ProjectWorkflow } from '../../shared/workflows';
import { useQuotas } from './hooks/useQuotas';
import { useSessionHistory } from './hooks/useSessionHistory';
import { useGitBranches } from './hooks/useGitBranches';
import { useTitleBarOverlay } from './hooks/useTitleBarOverlay';
import { useTaskSummaries } from './hooks/useTaskSummaries';
import { useTaskBusyTime } from './hooks/useTaskBusyTime';
import { useShortcuts } from './hooks/useShortcuts';
import { useSessions } from './hooks/useSessions';
import { useRunningOverview } from './hooks/useRunningOverview';
import { runningOverviewTasks } from './runningOverview';
import { RunningOverview } from './components/RunningOverview';

// 低频弹窗与代码预览面板（含 highlight.js 词法表）按需异步分包加载，大幅减小首屏主包解析开销
const NewTaskModal = lazy(() => import('./components/NewTaskModal').then((m) => ({ default: m.NewTaskModal })));
const NewProjectModal = lazy(() => import('./components/NewProjectModal').then((m) => ({ default: m.NewProjectModal })));
const SettingsModal = lazy(() => import('./components/SettingsModal').then((m) => ({ default: m.SettingsModal })));
const OnboardingModal = lazy(() => import('./components/OnboardingModal').then((m) => ({ default: m.OnboardingModal })));
const HistoryModal = lazy(() => import('./components/HistoryModal').then((m) => ({ default: m.HistoryModal })));
const UsageModal = lazy(() => import('./components/UsageModal').then((m) => ({ default: m.UsageModal })));
const DashboardView = lazy(() => import('./components/DashboardView').then((m) => ({ default: m.DashboardView })));
const FilePreviewPanel = lazy(() => import('./components/FilePreviewPanel').then((m) => ({ default: m.FilePreviewPanel })));
const ArtifactShelf = lazy(() => import('./components/ArtifactShelf').then((m) => ({ default: m.ArtifactShelf })));
const ProjectTreeDrawer = lazy(() => import('./components/ProjectTreeDrawer').then((m) => ({ default: m.ProjectTreeDrawer })));
const GitCommitModal = lazy(() => import('./components/GitCommitModal').then((m) => ({ default: m.GitCommitModal })));
const GitConflictDiffModal = lazy(() => import('./components/GitConflictDiffModal').then((m) => ({ default: m.GitConflictDiffModal })));
const UpdateModal = lazy(() => import('./components/UpdateModal').then((m) => ({ default: m.UpdateModal })));

// Antigravity CLI 的 id 与切换账号时发送的退出命令
const AGY_CLI_ID = 'agy';
const AGY_LOGOUT_COMMAND = '/logout';
const canOpenModelPicker = (status?: TaskSession['status']) => status === 'idle' || status === 'waiting';


const workReminderText = (hours: number) => t('主人，您已经工作 {n} 小时啦，稍微起身活动活动，休息下。', { n: hours });
const DEFAULT_PREVIEW_WIDTH = 420;



// 一键交接：等原会话写好交接文件的最长时间，超时后新会话照常开始（提示词里注明文件不存在则跳过）
const HANDOFF_FILE_WAIT_MS = 5 * 60_000;

const HANDOFF_FILE_POLL_MS = 2000;

/** 审核 / 交接时读取工作目录的 Git 状态；调用本身失败时返回 undefined（无法判断是否为仓库），不当成非仓库 */
function readTaskGitStatus(cwd: string): Promise<GitStatusResult | undefined> {
  return window.electronAPI?.readGitStatus?.(cwd).catch(() => undefined) ?? Promise.resolve(undefined);
}

/**
 * 轮询等待交接文件写好：文件非空且相邻两次读取的大小与修改时间不变才算写完，避免读到写了一半的文件；
 * shouldStop 为 true（新任务已关闭或用户提前放行）时不再轮询
 */
function waitForHandoffFile(cwd: string, relPath: string, timeoutMs: number, shouldStop: () => boolean): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  let last = '';
  return new Promise((resolve) => {
    const check = async () => {
      const stat = await window.electronAPI?.statHandoffFile?.(cwd, relPath).catch(() => null) ?? null;
      // 放在 await 之后：首次检查时调用方还没登记 gate
      if (shouldStop()) return resolve(false);
      const signature = stat && stat.size > 0 ? `${stat.size}:${stat.mtimeMs}` : '';
      if (signature && signature === last) return resolve(true);
      last = signature;
      if (Date.now() >= deadline) return resolve(false);
      window.setTimeout(() => { void check(); }, HANDOFF_FILE_POLL_MS);
    };
    void check();
  });
}

export const App: React.FC = () => {
  const {
    tasks, setTasks, tasksRef,
    folders, setFolders,
    lastFolder, setLastFolder,
    extraClis, setExtraClis, extraClisRef,
    activeTaskId, setActiveTaskId, activeTaskIdRef,
    reorderFolder, reorderTask, toggleFolderPin, changeFolderWorkflow,
  } = useWorkspace();
  // 项目类型：手动设置优先，其余自动识别（视频创作 / 写作）
  const { workflowOf } = useProjectWorkflows(folders);
  const workflowOfRef = useRef(workflowOf);
  workflowOfRef.current = workflowOf;
  const [scriptProject, setScriptProject] = useState<string | null>(null);
  // 待查看：后台任务输出停下或进程退出后，在侧栏标记，切换过去查看或重新开始运行后清除（不持久化）
  const [unreadTaskIds, setUnreadTaskIds] = useState<ReadonlySet<string>>(() => new Set());
  // 「待我处理」等待开始时间（任务 id → 时间戳）：用于按等待时长排序
  const [attentionSince, setAttentionSince] = useState<Readonly<Record<string, number>>>({});
  const [isDashboardOpen, setIsDashboardOpen] = useState(false);
  const isDashboardOpenRef = useRef(isDashboardOpen);
  isDashboardOpenRef.current = isDashboardOpen;
  const markUnread = useCallback((ids: string[]) => {
    const background = ids.filter((id) => isDashboardOpenRef.current || id !== activeTaskIdRef.current);
    if (background.length === 0) return;
    setUnreadTaskIds((prev) => (background.every((id) => prev.has(id)) ? prev : new Set([...prev, ...background])));
  }, []);
  const activeCliId = useMemo(
    () => tasks.find((task) => task.id === activeTaskId)?.groupId ?? null,
    [tasks, activeTaskId],
  );
  useEffect(() => {
    window.electronAPI?.setActiveSession?.(activeTaskId, activeCliId);
  }, [activeTaskId, activeCliId]);
  useEffect(() => {
    if (!activeTaskId || isDashboardOpen || !unreadTaskIds.has(activeTaskId)) return;
    setUnreadTaskIds((prev) => {
      const next = new Set(prev);
      next.delete(activeTaskId);
      return next;
    });
  }, [activeTaskId, isDashboardOpen, unreadTaskIds]);
  // 任务恢复运行、重启或被移除时自动移出「待查看」，避免运行中的任务继续挂在「待我处理」
  useEffect(() => {
    if (unreadTaskIds.size === 0) return;
    const byId = new Map(tasks.map((task) => [task.id, task]));
    let changed = false;
    const next = new Set<string>();
    for (const id of unreadTaskIds) {
      const task = byId.get(id);
      if (!task || task.status === 'running' || task.status === 'starting') changed = true;
      else next.add(id);
    }
    if (changed) setUnreadTaskIds(next);
  }, [tasks, unreadTaskIds]);
  // 记录每个任务进入「待查看 / 等待输入」的时间，供「待我处理」按等待时长排序
  useEffect(() => {
    setAttentionSince((prev) => {
      const now = Date.now();
      let changed = false;
      const next: Record<string, number> = {};
      for (const task of tasks) {
        const needsAttention = task.status !== 'running' && task.status !== 'starting'
          && (unreadTaskIds.has(task.id) || task.status === 'waiting');
        if (!needsAttention) continue;
        if (prev[task.id] !== undefined) next[task.id] = prev[task.id];
        else { next[task.id] = now; changed = true; }
      }
      if (!changed && Object.keys(prev).length === Object.keys(next).length) return prev;
      return next;
    });
  }, [tasks, unreadTaskIds]);
  const [isNewProjectOpen, setIsNewProjectOpen] = useState(false);
  // 新建项目弹窗预选的项目类型（主页三张入口卡片）；侧栏入口不预选
  const [newProjectWorkflow, setNewProjectWorkflow] = useState<ProjectWorkflow | undefined>();
  const [lastProjectParent, setLastProjectParent] = usePersistentState('oneai_last_project_parent', (raw) => raw || '', (value) => value || null);
  const terminalViewportRef = useRef<TerminalViewportRef>(null);
  const { confirmOptions, askConfirm, resolveConfirm, notify } = useConfirmDialog();

  // 设置状态与设置驱动的全局副作用（语言、缩放、白噪音、写盘、终端字号快捷键）
  const { settings, setSettings, settingsRef } = useAppSettings();
  const { quotas, quotasRef } = useQuotas(settings.accounts);
  // 账号列表的最新值，供新建任务等回调读取
  const accountsRef = useRef(settings.accounts);
  accountsRef.current = settings.accounts;
  // 额度用尽一键接力：用户已忽略或已接力的任务
  const [dismissedRelayTaskIds, setDismissedRelayTaskIds] = useState<ReadonlySet<string>>(() => new Set());
  const [settingsInitialTab, setSettingsInitialTab] = useState<'accounts' | undefined>(undefined);
  // 切换 Antigravity 账号的任务：自动发送 /logout 被拦下时给出专门说明
  const agySwitchTaskIdsRef = useRef(new Set<string>());
  const customClisRef = useRef(settings.customClis);
  customClisRef.current = settings.customClis;
  // 任务完成提示音：开关打开且至少有一个任务不在当前视窗（或窗口失焦）时响一声
  const notifyDoneSound = useCallback((ids: string[]) => {
    const sound = settingsRef.current;
    if (ids.length === 0 || sound.taskDoneSoundEnabled === false) return;
    const viewing = document.hasFocus() && !isDashboardOpenRef.current ? activeTaskIdRef.current : null;
    const audible = sound.taskDoneSoundBackgroundOnly !== true ? ids : ids.filter((id) => id !== viewing);
    if (audible.length > 0) playTaskDoneSound(sound.taskDoneSoundVolume);
  }, []);
  const { earlyExitedIdsRef, lastOutputRef, startedAtRef, resolveTaskLaunch, startSession, quotaExhaustedTaskIds } = useSessions({
    tasks, tasksRef, setTasks, accounts: settings.accounts, settingsRef, markUnread, notifyDoneSound,
  });
  const quotaExhaustedTaskIdsRef = useRef(quotaExhaustedTaskIds);
  quotaExhaustedTaskIdsRef.current = quotaExhaustedTaskIds;
  const { workReminderVisible, workedHours, dismissWorkReminder } = useWorkReminder(settings.workReminderHours, settings.voiceReminderEnabled);
  const { resolvedTheme, resolvedGlass, customBgDataUrl, hasWorkspaceBackground } = useAppearance(settings);
  useMotionPause();
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const closeSettings = useCallback(() => setIsSettingsOpen(false), []);
  const ignoreUpdateVersion = useCallback((ver: string) => setSettings((prev) => ({ ...prev, ignoredUpdateVersion: ver })), [setSettings]);
  const aliveTaskCount = useCallback(() => tasksRef.current.filter((task) => isTaskAlive(task.status)).length, []);
  const {
    updateState, isUpdateOpen, setIsUpdateOpen,
    handleOpenUpdate, handleCheckForUpdates, handleDownloadUpdate, handleOpenUpdateRelease, handleIgnoreUpdateVersion, handleInstallUpdate,
  } = useAppUpdate({
    autoCheck: () => settingsRef.current.autoCheckUpdates !== false,
    askConfirm,
    aliveTaskCount,
    onBeforeOpen: closeSettings,
    onIgnoreVersion: ignoreUpdateVersion,
  });
  const [isCliInstallerOpen, setIsCliInstallerOpen] = useState(false);
  const [knownClis, setKnownClis] = useState<KnownCliInfo[]>([]);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [historyProjectFolder, setHistoryProjectFolder] = useState<string>();
  const [isUsageOpen, setIsUsageOpen] = useState(false);
  const fileTreeDirtyRef = useRef(false);
  const previewDirtyRef = useRef(false);
  const previewGitGuard = useRef<PreviewGitGuard>(null);
  const treeGitGuard = useRef<PreviewGitGuard>(null);
  const prepareBranchSwitch = useCallback(async (dir: string) => {
    const panel = previewGitGuard.current;
    return !panel || folderKey(panel.cwd) !== folderKey(dir) || panel.prepare();
  }, []);
  useEffect(() => window.electronAPI?.onWindowCloseRequest?.(async (aliveCount) => {
    const dirty = previewDirtyRef.current || fileTreeDirtyRef.current;
    const message = [
      dirty ? t('退出 OneAI 会丢失文件预览中未保存的修改。') : '',
      aliveCount > 0 ? t('还有 {n} 个终端进程在运行，退出 OneAI 会终止这些进程。', { n: aliveCount }) : '',
    ].filter(Boolean).join('\n');
    if (!message || await askConfirm({
      title: t('退出 OneAI'),
      message,
      confirmLabel: dirty ? t('放弃修改并退出') : t('退出并终止'),
      danger: true,
    })) window.electronAPI?.confirmWindowClose?.();
    else window.electronAPI?.cancelWindowClose?.();
  }), [askConfirm]);
  const [isFileTreeOpen, setIsFileTreeOpen] = useState(false);
  const [isTreeMaximized, setIsTreeMaximized] = useState(false);
  const isTreeMaximizedRef = useRef(false);
  const [isTreeCliCollapsed, setIsTreeCliCollapsed] = useState(() => settings.treeCliDefaultCollapsed !== false);
  // 下次进入三栏视图时折叠状态的来源：新入口按设置默认值；从 Git 提交 / 冲突窗口返回保持原状态；
  // 从终端旁的预览或 CLI 面板「在文件树中定位」进入时用户正在用终端，直接展开
  const treeEntryIntentRef = useRef<TreeEntryIntent>('default');
  // 从侧栏文件夹打开目录树时的根目录；为空时跟随当前任务目录
  const [fileTreeRoot, setFileTreeRoot] = useState<string | null>(null);
  // 从侧栏文件夹打开时递增：目录树直接最大化嵌入主区域，不弹抽屉
  const [fileTreeMaximizeRequest, setFileTreeMaximizeRequest] = useState(0);
  const handleTreeMaximizedChange = useCallback((maximized: boolean) => {
    const wasMaximized = isTreeMaximizedRef.current;
    if (wasMaximized === maximized) return;
    isTreeMaximizedRef.current = maximized;
    if (!wasMaximized && maximized) {
      const intent = treeEntryIntentRef.current;
      treeEntryIntentRef.current = 'default';
      setIsTreeCliCollapsed((prev) => resolveTreeEntryCollapse(intent, settingsRef.current.treeCliDefaultCollapsed !== false, prev));
    }
    setIsTreeMaximized(maximized);
  }, []);
  const [gitCommitRoot, setGitCommitRoot] = useState<string | null>(null);
  const [gitConflictRoot, setGitConflictRoot] = useState<string | null>(null);
  const [filePreview, setFilePreview] = useState<{ cwd: string; path: string; line?: number; openedAt: number } | null>(null);
  const [treeEditorFile, setTreeEditorFile] = useState<{ cwd: string; path: string; line?: number; openedAt: number } | null>(null);
  const [treeExternalPreview, setTreeExternalPreview] = useState<{ cwd: string; path: string; line?: number; openedAt: number } | null>(null);
  const [treeRevealRequest, setTreeRevealRequest] = useState<{ cwd: string; path: string; seq: number } | null>(null);
  const [activeContentDraft, setActiveContentDraft] = useState<{ cwd: string; path: string; dirty: boolean; unsavedContent?: string } | null>(null);
  const handleActiveContentChange = useCallback((info: { cwd: string; path: string; dirty: boolean; unsavedContent?: string }) => {
    setActiveContentDraft(info);
  }, []);
  const [previewWidth, setPreviewWidth] = usePersistentState('oneai_preview_width', (raw) => {
    const saved = Number(raw);
    return Number.isFinite(saved) && saved >= 280 && saved <= 2400 ? saved : DEFAULT_PREVIEW_WIDTH;
  });
  // null 表示尚未检测完成（或非 Electron 预览），此时显示全部分组
  const [installed, setInstalled] = useState<Record<string, boolean> | null>(null);
  const customClis = settings.customClis;
  const allClis = useMemo(() => sortClisAlphabetically([...BUILTIN_CLIS, ...extraClis, ...customClis.map(toCliDef)]), [extraClis, customClis]);
  const visibleClis = useMemo(
    () => installed ? allClis.filter((cli) => cli.id === 'terminal' || installed[cli.id]) : allClis,
    [allClis, installed],
  );
  // 新建项目弹窗的「常用位置」：上次使用的存放位置在前，其后是侧栏各项目所在的父目录（去重，忽略大小写与斜杠方向）
  const projectParentChoices = useMemo(() => {
    const parents = [lastProjectParent, ...folders.map((folder) => {
      const parent = folder.path.replace(/[\\/]+$/, '').replace(/[\\/][^\\/]*$/, '');
      return /^[A-Za-z]:$/.test(parent) ? `${parent}\\` : parent;
    })].filter(Boolean);
    const seen = new Set<string>();
    return parents.filter((dir) => {
      const key = folderKey(dir);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [folders, lastProjectParent]);
  // 未安装 CLI 的任务不在侧栏显示，也不参与 Ctrl+Tab / Ctrl+数字
  const visibleTasks = useMemo(() => {
    const ids = new Set(visibleClis.map((cli) => cli.id));
    return tasks.filter((task) => ids.has(task.groupId));
  }, [tasks, visibleClis]);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = usePersistentState('oneai_sidebar_collapsed', (raw) => raw === 'true');
  const [sidebarWidth, setSidebarWidth] = usePersistentState<number | null>('oneai_sidebar_width', (raw) => {
    const saved = Number(raw);
    // 旧版本允许拖到 480px，超过新上限的保存值收到上限，不丢掉用户的「加宽」偏好
    return raw !== null && Number.isFinite(saved) && saved >= SIDEBAR_MIN_WIDTH ? Math.min(saved, SIDEBAR_MAX_WIDTH) : null;
  }, (value) => (value === null ? null : String(value)));

  // 弹窗状态
  const [newTaskContext, setNewTaskContext] = useState<{ folderPath: string; cliId?: string; accountId?: string } | null>(null);
  const isNewTaskOpen = newTaskContext !== null;


  const allTasks = tasks;

  // 当前激活的任务与对应的 CLI
  const activeTask = useMemo(() => {
    return tasks.find((t) => t.id === activeTaskId) || null;
  }, [tasks, activeTaskId]);

  const currentGroup = useMemo(() => {
    if (!activeTask) return null;
    return allClis.find((cli) => cli.id === activeTask.groupId) || null;
  }, [allClis, activeTask]);

  // 新建任务 / 主页 / 快捷键默认使用的项目文件夹（工作树任务归到原项目目录）；目录树默认跟随当前任务实际 cwd
  const workspacePath = activeTask ? taskFolder(activeTask) : lastFolder;
  const activeTaskCwd = activeTask?.cwd ?? lastFolder;
  const activeTaskCwdRef = useRef(activeTaskCwd);
  activeTaskCwdRef.current = activeTaskCwd;
  const artifactCwd = workflowOf(workspacePath) === 'video' ? activeTaskCwd : null;
  const artifacts = useProjectArtifacts(artifactCwd);

  // 为初始化任务在 Electron 主进程创建真实 CLI 终端 PTY
  useEffect(() => {
    if (window.electronAPI) {
      let disposed = false;
      // 先按 PATH 检测已安装的 CLI，再为初始任务创建 PTY；未安装 CLI 的分组不显示
      window.electronAPI.detectClis(customClisRef.current.map(({ id, command }) => ({ id, command }))).catch(() => null).then((list) => {
        if (disposed) return;
        const detected = list ? Object.fromEntries(list.map((cli) => [cli.id, true])) : null;
        setInstalled(detected);
        if (list) setExtraClis((prev) => mergeDetectedExtras(prev, list, customClisRef.current));
        if (activeTaskIdRef.current !== activeTaskId) return;
        const isVisibleCli = (id: string) => id === 'terminal' || !detected || Boolean(detected[id]);
        const candidates = tasksRef.current.filter((task) => isVisibleCli(task.groupId));
        const initialTask = candidates.find((task) => task.id === activeTaskId) || candidates[0];
        const initialCli = initialTask && (
          [...BUILTIN_CLIS, ...extraClisRef.current, ...customClisRef.current.map(toCliDef)].find((cli) => cli.id === initialTask.groupId)
          ?? list?.map((cli) => ({ defaultCommand: cli.command, id: cli.id })).find((cli) => cli.id === initialTask.groupId)
        );
        if (initialTask && initialCli) {
          if (initialTask.id !== activeTaskId) setActiveTaskId(initialTask.id);
          earlyExitedIdsRef.current.delete(initialTask.id);
          lastOutputRef.current.set(initialTask.id, Date.now());
          startedAtRef.current.set(initialTask.id, Date.now());
          setTasks((prev) => prev.map((t) => t.id === initialTask.id ? { ...t, status: 'starting', errorMessage: undefined } : t));
          startSession(initialTask, initialCli).then((result) => {
            const exitedEarly = earlyExitedIdsRef.current.has(initialTask.id);
            earlyExitedIdsRef.current.delete(initialTask.id);
            setTasks((prev) => prev.map((t) => {
              if (t.id !== initialTask.id) return t;
              if (result?.success && (exitedEarly || t.status === 'stopped')) return { ...t, status: 'stopped', errorMessage: undefined };
              return { ...t, ...startOutcome(result) };
            }));
          }).catch(() => setTasks((prev) => prev.map((t) => t.id === initialTask.id ? { ...t, status: 'error' } : t)));
        } else {
          setActiveTaskId(null);
        }
      });
      return () => { disposed = true; };
    }
  }, []);

  const { history, applyHistoryEntries } = useSessionHistory(settings.accounts, settings.language);

  // Git 分支徽标：当前项目目录、当前任务实际目录与侧栏文件夹
  const { gitBranches, applyGitBranch, refreshGitBranches } = useGitBranches([workspacePath, activeTaskCwd, ...folders.map((folder) => folder.path)]);
  const [gitChangesTick, setGitChangesTick] = useState(0);
  const handleGitBranchChanged = useCallback((dir: string, branch: string) => {
    applyGitBranch(dir, branch);
    if (!previewDirtyRef.current) setFilePreview((prev) => prev && folderKey(prev.cwd) === folderKey(dir) ? null : prev);
  }, [applyGitBranch]);

  useTitleBarOverlay([resolvedTheme, resolvedGlass, settings.uiScale]);

  const { summaries, summariesRef, refreshSummaries } = useTaskSummaries(tasks, settings.accounts, allClis, activeTaskId);
  // 任务右键「历史会话」只给有本机会话记录的 CLI 显示，打开的是与侧栏历史按钮相同的弹窗
  const canOpenTaskHistory = useCallback(
    (task: TaskSession) => buildPromptHistoryRequest(task.id, [task], settings.accounts, allClis) !== null,
    [settings.accounts, allClis],
  );
  useTaskBusyTime(tasks, setTasks);

  // 侧栏与运行中总览的任务模型信息
  const taskModels = useMemo(() => {
    const cliMap = new Map(allClis.map((cli) => [cli.id, cli]));
    return buildTaskModels(visibleTasks, (task) => cliMap.get(task.groupId), quotas, summaries);
  }, [visibleTasks, allClis, quotas, summaries]);

  // 「运行中」总览：右侧一行两张卡片列出存活的终端；只在打开时每秒读取终端屏幕快照
  const runningTasks = useMemo(() => runningOverviewTasks(folders, visibleTasks), [folders, visibleTasks]);
  const runningTaskIds = useMemo(() => runningTasks.map((task) => task.id), [runningTasks]);
  const readScreenSnapshot = useCallback((taskId: string) => terminalViewportRef.current?.readScreenSnapshot(taskId) ?? null, []);
  const runningOverview = useRunningOverview(runningTaskIds, readScreenSnapshot);
  const { close: closeRunningOverview } = runningOverview;
  const runningCliOf = useMemo(() => {
    const cliMap = new Map(allClis.map((cli) => [cli.id, cli]));
    return (task: TaskSession) => cliMap.get(task.groupId);
  }, [allClis]);

  const currentQuota = useMemo(() => activeTask && currentGroup
    ? taskQuotaOf(activeTask, currentGroup, quotas, summaries[activeTask.id]) ?? null
    : null, [quotas, currentGroup, activeTask, summaries]);

  const foldersRef = useRef(folders);
  foldersRef.current = folders;
  const allClisRef = useRef(allClis);
  allClisRef.current = allClis;
  const visibleClisRef = useRef(visibleClis);
  visibleClisRef.current = visibleClis;
  const visibleTasksRef = useRef(visibleTasks);
  visibleTasksRef.current = visibleTasks;
  const workspacePathRef = useRef(workspacePath);
  workspacePathRef.current = workspacePath;
  const fileTreeRootPath = fileTreeRoot ?? activeTaskCwd;
  const fileTreeRootPathRef = useRef(fileTreeRootPath);
  fileTreeRootPathRef.current = fileTreeRootPath;
  const isFileTreeOpenRef = useRef(isFileTreeOpen);
  isFileTreeOpenRef.current = isFileTreeOpen;

  const handleResetSidebarWidth = useCallback(() => setSidebarWidth(null), []);
  const handleResetPreviewWidth = useCallback(() => setPreviewWidth(DEFAULT_PREVIEW_WIDTH), []);
  const handleToggleSidebar = useCallback(() => setIsSidebarCollapsed((collapsed) => !collapsed), []);
  const handleOpenSettings = useCallback(() => setIsSettingsOpen(true), []);
  // 历史会话与项目目录树都是右侧抽屉，同一时间只开一个；目录树里有未保存的编辑时不切换
  const handleOpenHistory = useCallback(() => {
    if (fileTreeDirtyRef.current) return;
    setIsFileTreeOpen(false);
    setHistoryProjectFolder(undefined);
    setIsHistoryOpen(true);
  }, []);
  const handleOpenProjectHistory = useCallback(() => {
    const root = fileTreeRootPathRef.current;
    if (!root) return;
    setHistoryProjectFolder(treeProjectRoot(root, tasksRef.current));
    setIsHistoryOpen(true);
  }, []);
  const handleOpenDashboard = useCallback(() => setIsDashboardOpen(true), []);
  const handleCloseDashboard = useCallback(() => setIsDashboardOpen(false), []);
  const handleOpenHome = useCallback(() => {
    activeTaskIdRef.current = null;
    setActiveTaskId(null);
    setIsDashboardOpen(false);
    if (!previewDirtyRef.current) setFilePreview(null);
    // 目录树铺满主区域时也要回到启动页；目录树里有未保存的编辑时保留，与新建任务、打开历史一致
    if (isFileTreeOpenRef.current && !fileTreeDirtyRef.current) setIsFileTreeOpen(false);
  }, []);

  // 折叠 / 展开文件夹
  const handleToggleFolder = useCallback((folderPath: string) => {
    setFolders((prev) => prev.map((folder) => (folderKey(folder.path) === folderKey(folderPath) ? { ...folder, isExpanded: !folder.isExpanded } : folder)));
  }, []);

  const handleToggleAllFolders = useCallback((expand: boolean) => {
    setFolders((prev) => prev.map((folder) => ({ ...folder, isExpanded: expand })));
  }, []);

  // 清理指定文件夹内已停止或启动失败的任务；若含独立工作树任务先提醒，避免静默孤立工作树目录与分支
  const handleClearStoppedTasks = useCallback((folderPath: string) => {
    void (async () => {
      const key = folderKey(folderPath);
      const doomed = tasksRef.current.filter((task) => folderKey(taskFolder(task)) === key && !isTaskAlive(task.status));
      if (doomed.length === 0) return;
      const worktreeCount = doomed.filter((task) => task.worktree).length;
      if (worktreeCount > 0 && !await askConfirm({
        title: t('清理已停止任务'),
        message: t('将移除 {n} 个已停止任务，其中 {wt} 个关联独立工作树。清理后这些工作树目录与分支会保留在磁盘上。', { n: doomed.length, wt: worktreeCount }),
        confirmLabel: t('清理'),
      })) return;
      const doomedIds = new Set(doomed.map((task) => task.id));
      const remaining = orderedTasks(foldersRef.current, visibleTasksRef.current).filter((task) => !doomedIds.has(task.id));
      setTasks((prev) => prev.filter((task) => !doomedIds.has(task.id)));
      if (activeTaskIdRef.current && doomedIds.has(activeTaskIdRef.current)) {
        const sameFolder = remaining.find((task) => folderKey(taskFolder(task)) === key);
        const next = sameFolder ?? remaining[0] ?? null;
        setActiveTaskId(next?.id ?? null);
        if (next) setFolders((prev) => ensureFolder(prev, taskFolder(next), true));
      }
    })();
  }, [askConfirm]);

  // 选中具体某个子任务
  // startIfStopped 为 false 时只切换视图，不拉起已停止的任务（键盘轮换、关闭后接替）
  const selectTaskCore = useCallback((taskId: string, startIfStopped = true, keepFileTree = false) => {
    const task = tasksRef.current.find((item) => item.id === taskId);
    setIsDashboardOpen(false);
    // 侧栏 / 快捷键切换任务时收起占满主区域的目录树；从三栏右侧 CLI 面板内切换任务时保留目录树
    if (!keepFileTree && isFileTreeOpenRef.current && !fileTreeDirtyRef.current) setIsFileTreeOpen(false);
    setActiveTaskId(taskId);
    // 保证该任务所在的文件夹处于展开状态
    if (task) setFolders((prev) => ensureFolder(prev, taskFolder(task), true));
    const cli = task && allClisRef.current.find((item) => item.id === task.groupId);
    // createSession 对已存在的 PTY 是幂等操作。每次选择都校验一次，避免界面状态
    // 与主进程真实会话脱节后，键盘输入被 writeSession 静默丢弃。
    if (window.electronAPI && task && cli && (startIfStopped || isTaskAlive(task.status))) {
      const restarting = !isTaskAlive(task.status) || task.status === 'starting';
      if (restarting) {
        earlyExitedIdsRef.current.delete(taskId);
        lastOutputRef.current.set(taskId, Date.now());
        startedAtRef.current.set(taskId, Date.now());
        setTasks((prev) => prev.map((t) => t.id === taskId ? { ...t, status: 'starting', errorMessage: undefined } : t));
      }
      startSession(task, cli).then((result) => {
        const exitedEarly = earlyExitedIdsRef.current.has(taskId);
        earlyExitedIdsRef.current.delete(taskId);
        setTasks((prev) => prev.map((t) => {
          if (t.id !== taskId) return t;
          if (result?.success && (exitedEarly || t.status === 'stopped')) return { ...t, status: 'stopped', errorMessage: undefined };
          return { ...t, ...startOutcome(result, t.status) };
        }));
      }).catch(() => setTasks((prev) => prev.map((t) => t.id === taskId ? { ...t, status: 'error' } : t)));
    }
  }, [startSession]);
  const handleSelectTask = useCallback((taskId: string, startIfStopped = true) => {
    selectTaskCore(taskId, startIfStopped, false);
  }, [selectTaskCore]);
  const tools = useWorkspaceTools(tasksRef, terminalViewportRef, handleSelectTask, tasks);
  const paneIds = tools.layout.ids.filter(id => tasks.some(task => task.id === id));
  const handleSelectTaskInTreePane = useCallback((taskId: string) => {
    selectTaskCore(taskId, true, true);
  }, [selectTaskCore]);
  // 从侧栏或「运行中」总览选择任务、回到主页时，先收起总览（再次点击当前任务也要能回到终端）
  const handleSelectTaskFromSidebar = useCallback((taskId: string) => {
    closeRunningOverview();
    handleSelectTask(taskId);
  }, [closeRunningOverview, handleSelectTask]);
  const handleOpenHomeFromSidebar = useCallback(() => {
    closeRunningOverview();
    handleOpenHome();
  }, [closeRunningOverview, handleOpenHome]);
  // 其他途径切换任务（快捷键、通知等）或打开数据面板时同样收起总览
  useEffect(() => { closeRunningOverview(); }, [activeTaskId, closeRunningOverview]);
  useEffect(() => { if (isDashboardOpen) closeRunningOverview(); }, [isDashboardOpen, closeRunningOverview]);

  // 读取主进程已知 CLI 清单（含可自动安装元数据），用于欢迎页与主页补装入口
  useEffect(() => {
    let active = true;
    window.electronAPI?.listKnownClis?.()
      .then((list) => { if (active && Array.isArray(list)) setKnownClis(list); })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  const handleOpenCliInstaller = useCallback(() => {
    setIsSettingsOpen(false);
    setIsCliInstallerOpen(true);
  }, []);

  // 重新检测已安装的 CLI（含自定义 CLI）：先刷新 Windows 最新 PATH，新装 CLI 或增删自定义 CLI 后不必重启应用
  const redetectClis = useCallback(async () => {
    const list = await window.electronAPI?.detectClis(customClisRef.current.map(({ id, command }) => ({ id, command })), true).catch(() => null);
    if (!list) return;
    setInstalled(Object.fromEntries(list.map((cli) => [cli.id, true])));
    setExtraClis((prev) => mergeDetectedExtras(prev, list, customClisRef.current));
  }, []);
  // 自定义 CLI 的 id 或命令变化后重新检测（首次检测由启动流程完成）
  const customClisKey = customClis.map((cli) => `${cli.id}\u0000${cli.command}`).join('\u0001');
  const customClisKeyRef = useRef(customClisKey);
  useEffect(() => {
    if (customClisKeyRef.current === customClisKey) return;
    customClisKeyRef.current = customClisKey;
    void redetectClis();
  }, [customClisKey, redetectClis]);

  // 增删改自定义 CLI；被删除的 CLI 的任务一并关闭并移除，避免留下看不见的终端进程
  const handleCustomClisChange = useCallback((next: CustomCli[]) => {
    const removed = new Set(customClisRef.current.filter((cli) => !next.some((item) => item.id === cli.id)).map((cli) => cli.id));
    if (removed.size > 0) {
      const doomed = tasksRef.current.filter((task) => removed.has(task.groupId));
      doomed.forEach((task) => { void window.electronAPI?.killSession(task.id); });
      setTasks((prev) => prev.filter((task) => !removed.has(task.groupId)));
      if (activeTaskIdRef.current && doomed.some((task) => task.id === activeTaskIdRef.current)) {
        setActiveTaskId(orderedTasks(foldersRef.current, visibleTasksRef.current.filter((task) => !removed.has(task.groupId)))[0]?.id ?? null);
      }
    }
    setSettings((prev) => ({
      ...prev,
      customClis: next,
      pinnedCliIds: prev.pinnedCliIds.filter((id) => !removed.has(id)),
    }));
  }, []);

  const handleToggleCliPin = useCallback((id: string) => {
    setSettings((prev) => ({
      ...prev,
      pinnedCliIds: prev.pinnedCliIds.includes(id)
        ? prev.pinnedCliIds.filter((pinnedId) => pinnedId !== id)
        : [...prev.pinnedCliIds, id],
    }));
  }, []);

  // 触发新建任务弹窗：在哪个文件夹里、预选哪个 CLI 与账号
  const handleOpenNewTask = useCallback((folderPath: string, cliId?: string, accountId?: string) => {
    setNewTaskContext({ folderPath, cliId, accountId });
  }, []);

  // 添加文件夹：用于首次引导页直接选择已有文件夹
  const handleAddFolder = useCallback(async () => {
    const folder = await window.electronAPI?.selectWorkspaceDirectory?.(workspacePathRef.current);
    if (!folder) return;
    setFolders((prev) => ensureFolder(prev, folder, true));
    setLastFolder(folder);
  }, []);

  // 打开新建项目弹窗（支持创建新目录或打开已有文件夹）
  const handleOpenNewProject = useCallback((workflow?: unknown) => {
    // 侧栏按钮直接把点击事件传进来，只接受合法的项目类型
    setNewProjectWorkflow(isProjectWorkflow(workflow) ? workflow : undefined);
    setIsNewProjectOpen(true);
  }, []);

  // 新建项目或打开已有文件夹成功：加入侧栏、更新默认目录并刷新 Git 分支
  const handleProjectAdded = useCallback((folder: string, options?: { gitWarning?: string; rememberParentDir?: string; workflow?: ProjectWorkflow }) => {
    setFolders((prev) => {
      const next = ensureFolder(prev, folder, true);
      return options?.workflow ? setFolderWorkflow(next, folder, options.workflow) : next;
    });
    setLastFolder(folder);
    refreshGitBranches();
    if (options?.rememberParentDir) {
      setLastProjectParent(options.rememberParentDir);
    }
    if (options?.gitWarning) {
      void notify(t('项目已创建'), options.gitWarning);
    }
  }, [notify]);

  // 从侧栏移除文件夹：结束该文件夹里的全部终端并删除这些任务，历史会话不受影响
  const handleRemoveFolder = useCallback((folderPath: string) => {
    const doomed = tasksInFolder(tasksRef.current, folderPath);
    const doomedIds = new Set(doomed.map((task) => task.id));
    doomed.forEach((task) => window.electronAPI?.killSession(task.id));
    const remaining = orderedTasks(foldersRef.current, visibleTasksRef.current).filter((task) => !doomedIds.has(task.id));
    setTasks((prev) => prev.filter((task) => !doomedIds.has(task.id)));
    setFolders((prev) => prev.filter((folder) => folderKey(folder.path) !== folderKey(folderPath)));
    if (activeTaskIdRef.current && doomedIds.has(activeTaskIdRef.current)) {
      const next = remaining[0];
      setActiveTaskId(next?.id ?? null);
      if (next) setFolders((prev) => ensureFolder(prev, taskFolder(next), true));
    }
  }, []);

  // 创建子任务
  const handleCreateTask = useCallback(async (groupId: string, title: string, command: string, cwd: string, historyId?: string, accountId?: string, useWorktree = false, folderOverride?: string, inheritWorktree?: TaskWorktree): Promise<{ success: boolean; taskId?: string; error?: string }> => {
    const newTaskId = `${groupId}-task-${Date.now().toString(36)}`;
    let resolvedCwd = cwd || workspacePathRef.current;
    const account = accountId ? accountsRef.current.find((item) => item.id === accountId) : undefined;
    if (accountId && !account) return { success: false, error: t('所选账号配置不存在，请在「设置 → 账号」中检查。') };
    // 独立工作树：先在仓库旁建好工作树与新分支，任务从工作树里启动；
    // 审核 / 交接工作树任务时沿用原任务的工作树（cwd 就是工作树路径），新任务同样能合并、丢弃并显示改动量
    let worktree: TaskWorktree | undefined = useWorktree ? undefined : inheritWorktree;
    if (useWorktree) {
      const created = await window.electronAPI?.createGitWorktree?.(resolvedCwd, title);
      if (!created) return { success: false, error: t('当前环境无法创建工作树') };
      if (!created.ok) return { success: false, error: created.error };
      worktree = created.worktree;
      resolvedCwd = created.cwd;
    }
    const isCustomCli = Boolean(allClisRef.current.find((item) => item.id === groupId)?.custom);
    if (window.electronAPI) {
      earlyExitedIdsRef.current.delete(newTaskId);
      const result = await window.electronAPI.createSession({ id: newTaskId, command: command || 'powershell.exe', cwd: resolvedCwd, shell: isCustomCli, account: account && toSessionAccount(account) });
      if (!result.success) {
        earlyExitedIdsRef.current.delete(newTaskId);
        // 刚建的工作树还没有任何改动，启动失败时一并清掉；沿用的工作树属于原任务，不能删
        if (worktree && useWorktree) void window.electronAPI.removeGitWorktree?.(worktree);
        return { success: false, error: result.error || t('终端启动失败') };
      }
    }
    const exitedEarly = earlyExitedIdsRef.current.has(newTaskId);
    earlyExitedIdsRef.current.delete(newTaskId);
    const now = Date.now();
    if (!exitedEarly) {
      lastOutputRef.current.set(newTaskId, now);
      startedAtRef.current.set(newTaskId, now);
    }
    const folder = !worktree && folderOverride && folderKey(folderOverride) !== folderKey(resolvedCwd) ? folderOverride : undefined;
    const newTask: TaskSession = {
      id: newTaskId,
      groupId,
      title,
      command: command || 'powershell.exe',
      historyId,
      accountId,
      status: exitedEarly ? 'stopped' : 'idle',
      cwd: resolvedCwd,
      ...(worktree ? { worktree } : {}),
      ...(folder ? { folder } : {}),
      createdAt: now,
    };

    setTasks((prev) => [...prev, newTask]);
    setFolders((prev) => ensureFolder(prev, taskFolder(newTask), true));
    setIsDashboardOpen(false);
    // 与选中任务一致：目录树占满主区域时切回新任务的终端；有未保存的编辑时保留目录树
    if (isFileTreeOpenRef.current && !fileTreeDirtyRef.current) setIsFileTreeOpen(false);
    setActiveTaskId(newTaskId);

    return { success: true, taskId: newTaskId };
  }, []);

  // CLI 安装页「可更新」：关闭安装页，在默认文件夹新开系统终端执行更新命令（-NoExit 保留终端以便查看结果）
  const handleRunCliUpdate = useCallback(async (update: CliUpdateInfo) => {
    if (!settings.onboardingDone) setSettings((prev) => ({ ...prev, onboardingDone: true }));
    setIsCliInstallerOpen(false);
    const result = await handleCreateTask('terminal', t('更新 {name}', { name: update.name }), `powershell.exe -NoExit -Command "${update.command}"`, workspacePathRef.current);
    if (!result.success) await notify(t('任务启动失败'), result.error || t('终端启动失败'));
  }, [settings.onboardingDone, setSettings, handleCreateTask, notify]);

  // 新建视频项目勾选了 Remotion 脚手架：在项目目录新开系统终端运行 create-video（-NoExit 保留终端以便查看结果）
  const handleRunProjectAction = async (label: string, command: string) => {
    if (!scriptProject) return false;
    const visibleCommand = btoa(Array.from(new TextEncoder().encode(command), (byte) => String.fromCharCode(byte)).join(''));
    const result = await handleCreateTask('terminal', label, `Write-Host ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${visibleCommand}')))\n${command}`,
      scriptProject);
    if (!result.success) await notify(t('任务启动失败'), result.error || t('终端启动失败'));
    return result.success;
  };

  const handleRunScaffold = useCallback(async (folder: string) => {
    const result = await handleCreateTask('terminal', t('Remotion 脚手架'), `powershell.exe -NoExit -Command "${REMOTION_SCAFFOLD_COMMAND}"`, folder);
    if (!result.success) await notify(t('任务启动失败'), result.error || t('终端启动失败'));
  }, [handleCreateTask, notify]);

  // 一键新建：用默认名称、该 CLI 的默认命令在指定文件夹直接启动；失败时转到自定义弹窗修改
  const quickCreatingRef = useRef(new Set<string>());
  const handleQuickNewTask = useCallback(async (folderPath: string, cliId: string, accountId?: string) => {
    const cli = allClisRef.current.find((item) => item.id === cliId);
    const lockKey = `${folderKey(folderPath)}:${cliId}:${accountId ?? ''}`;
    if (!cli || quickCreatingRef.current.has(lockKey)) return;
    quickCreatingRef.current.add(lockKey);
    try {
      const result = await handleCreateTask(cliId, nextTaskTitle(tasksInFolder(tasksRef.current, folderPath)), cli.defaultCommand, folderPath, undefined, accountId);
      if (!result.success) {
        await notify(t('任务启动失败'), t('{reason}。可以在接下来的窗口中修改启动命令或工作目录。', { reason: result.error || t('终端启动失败') }));
        handleOpenNewTask(folderPath, cliId, accountId);
      }
    } finally {
      quickCreatingRef.current.delete(lockKey);
    }
  }, [handleCreateTask, notify, handleOpenNewTask]);

  const handleSidebarNewTask = useCallback((folderPath: string, cliId: string, accountId?: string) => {
    void handleQuickNewTask(folderPath, cliId, accountId);
  }, [handleQuickNewTask]);

  // 审核 / 交接用：读出任务会话里的用户指令（不支持的 CLI 或读取失败时为 null）
  const readTaskPromptHistory = useCallback(async (taskId: string) => {
    const request = buildPromptHistoryRequest(taskId, tasksRef.current, accountsRef.current, allClisRef.current);
    if (!request) return null;
    return await window.electronAPI?.getTaskPrompts?.(request).catch(() => null) ?? null;
  }, []);

  // 一键审核：在同一工作目录启动所选 Agent，并在其就绪后自动投递携带当前任务上下文与 Git 变更的代码审核指令
  const handleReviewTask = useCallback(async (sourceTaskId: string, targetCliId: string, targetAccountId?: string, prefetchedGitStatus?: GitStatusResult | null, options?: ReviewOptions) => {
    const sourceTask = tasksRef.current.find((item) => item.id === sourceTaskId);
    const targetCli = allClisRef.current.find((item) => item.id === targetCliId);
    if (!sourceTask || !targetCli) return;
    const lockKey = `review:${sourceTaskId}:${targetCliId}:${targetAccountId ?? ''}`;
    if (quickCreatingRef.current.has(lockKey)) return;
    quickCreatingRef.current.add(lockKey);
    try {
      const sourceCliName = allClisRef.current.find((item) => item.id === sourceTask.groupId)?.name;
      const summary = summariesRef.current[sourceTask.id]?.text ?? null;
      const [gitStatus, history] = await Promise.all([
        prefetchedGitStatus !== undefined ? prefetchedGitStatus : readTaskGitStatus(sourceTask.cwd),
        readTaskPromptHistory(sourceTask.id),
      ]);
      const git = reviewGitContext(gitStatus);
      // 自定义审核「整个会话」：读出任务会话里的全部用户指令，会话起点取最早一条指令（恢复的历史会话早于任务创建）
      let sessionPrompts: string[] | undefined;
      let sessionSince: number | undefined;
      if (options?.scope === 'session') {
        const prompts = history?.ok ? history.prompts : [];
        sessionSince = Math.min(sourceTask.createdAt, ...prompts.flatMap((item) => (item.at ? [item.at] : [])));
        // 读不到指令时说清楚会退化成什么，由用户决定是否继续，而不是悄悄按普通审核处理
        if (prompts.length === 0 && !await askConfirm({
          title: t('读不到会话指令'),
          message: t('没能读取「{title}」会话里的用户指令，本次审核只能检查 {since} 以来的改动，无法逐条核对指令。如果这是恢复的历史会话，更早的改动不在范围内。', { title: sourceTask.title, since: formatReviewSince(sessionSince) }),
          confirmLabel: t('继续审核'),
        })) return;
        sessionPrompts = prompts.map((item) => item.text);
      }
      const taskWorkflow = workflowOfRef.current(taskFolder(sourceTask));
      const prompt = buildReviewPrompt({
        taskTitle: sourceTask.title,
        workflow: taskWorkflow,
        sourceCliName,
        summary,
        firstPrompt: firstSessionPrompt(history),
        ...git,
        worktreeBase: sourceTask.worktree?.base,
        scope: options?.scope,
        sessionPrompts,
        sessionSince,
        historyTruncated: history?.truncated,
        focus: options?.focus,
        gitReference: options?.gitReference,
        gitRevision: options?.gitRevision,
      });
      const reviewTitle = buildReviewTaskTitle(sourceTask.title);
      const result = await handleCreateTask(targetCli.id, reviewTitle, targetCli.defaultCommand, sourceTask.cwd, undefined, targetAccountId, false, taskFolder(sourceTask), sourceTask.worktree);
      if (!result.success) {
        await notify(t('任务启动失败'), t('{reason}。可以在接下来的窗口中修改启动命令或工作目录。', { reason: result.error || t('终端启动失败') }));
        handleOpenNewTask(sourceTask.cwd, targetCli.id, targetAccountId);
        return;
      }
      if (result.taskId) {
        terminalViewportRef.current?.queuePromptOnReady(result.taskId, prompt);
      }
    } finally {
      quickCreatingRef.current.delete(lockKey);
    }
  }, [handleCreateTask, handleOpenNewTask, notify, askConfirm, readTaskPromptHistory]);

  const handleReviewTaskVoid = useCallback((sourceTaskId: string, targetCliId: string, targetAccountId?: string, prefetchedGitStatus?: GitStatusResult | null, options?: ReviewOptions) => {
    void handleReviewTask(sourceTaskId, targetCliId, targetAccountId, prefetchedGitStatus, options);
  }, [handleReviewTask]);

  // 一键交接：上下文较长时，在同一工作目录新建一个任务窗口，并在就绪后投递交接提示词继续推进未完成功能
  const handleHandoffTask = useCallback(async (sourceTaskId: string, targetCliId: string, targetAccountId?: string, prefetchedGitStatus?: GitStatusResult | null, reason: 'context' | 'quota' = 'context', gitReference?: string) => {
    const sourceTask = tasksRef.current.find((item) => item.id === sourceTaskId);
    const targetCli = allClisRef.current.find((item) => item.id === targetCliId);
    if (!sourceTask || !targetCli) return;
    const lockKey = `handoff:${sourceTaskId}:${targetCliId}:${targetAccountId ?? ''}`;
    if (quickCreatingRef.current.has(lockKey)) return;
    quickCreatingRef.current.add(lockKey);
    try {
      const sourceCliName = allClisRef.current.find((item) => item.id === sourceTask.groupId)?.name;
      const summary = summariesRef.current[sourceTask.id]?.text ?? null;
      // 原账号额度已用完时原会话无法回复：不让它写交接文件；换了账号或 CLI 时按「额度用完换账号接力」说明原因
      const sourceExhausted = quotaExhaustedTaskIdsRef.current.has(sourceTask.id)
        || isQuotaExhausted(quotasRef.current[quotaKey(sourceTask.groupId, sourceTask.accountId)]);
      const switchesAccount = targetCliId !== sourceTask.groupId || (targetAccountId ?? '') !== (sourceTask.accountId ?? '');
      const handoffReason = reason === 'context' && sourceExhausted && switchesAccount ? 'quota' : reason;
      // 原会话里的进度与计划只在它自己的上下文中：先让它写进交接文件，新会话等文件写好后再读取
      let handoffFile: string | null = null;
      const view = terminalViewportRef.current;
      if (handoffReason === 'context' && !sourceExhausted && isTaskAlive(sourceTask.status) && view) {
        // 原会话在运行、停在确认框或输入框里有草稿时，自动输入再回车会打断它、替用户回答确认框或混进草稿
        const blocker = handoffNoteBlocker(sourceTask.status, view.readScreenSnapshot(sourceTask.id), view.hasUnsentInput(sourceTask.id));
        if (blocker) {
          const message = blocker === 'busy'
            ? t('「{title}」正在运行，此时自动输入会打断它当前的工作。可以等它这一轮结束后再交接；也可以跳过交接文件直接交接，新会话会根据项目里的改动了解进度。', { title: sourceTask.title })
            : blocker === 'draft'
              ? t('「{title}」的输入框里可能有还没发送的内容，自动输入会和它混在一起发出。可以先清空输入框再交接；也可以跳过交接文件直接交接，新会话会根据项目里的改动了解进度。', { title: sourceTask.title })
              : t('「{title}」的终端可能停在权限或操作确认框上（或暂时看不到它的画面），此时自动输入再回车会被当成对确认框的回答。可以先处理原会话再交接；也可以跳过交接文件直接交接，新会话会根据项目里的改动了解进度。', { title: sourceTask.title });
          if (!await askConfirm({ title: t('暂不让原会话写交接文件'), message, confirmLabel: t('跳过交接文件并交接') })) return;
        } else {
          const prepared = await window.electronAPI?.prepareHandoffFile?.(sourceTask.cwd, buildHandoffFilePath(sourceTask.title)).catch(() => null);
          if (prepared?.ok && await view.sendPromptToTask(sourceTask.id, buildHandoffNotePrompt(prepared.path, workflowOfRef.current(taskFolder(sourceTask))))) {
            handoffFile = prepared.path;
          } else if (!await askConfirm({
            title: t('暂不让原会话写交接文件'),
            message: t('交接文件准备或提示词投递未完成。请检查原终端是否留有草稿。继续将仅凭项目上下文交接。'),
            confirmLabel: t('跳过交接文件并交接'),
          })) return;
        }
      }
      const [gitStatus, history] = await Promise.all([
        prefetchedGitStatus !== undefined ? prefetchedGitStatus : readTaskGitStatus(sourceTask.cwd),
        readTaskPromptHistory(sourceTask.id),
      ]);
      const prompt = buildHandoffPrompt({
        taskTitle: sourceTask.title,
        workflow: workflowOfRef.current(taskFolder(sourceTask)),
        sourceCliName,
        summary,
        firstPrompt: firstSessionPrompt(history),
        ...reviewGitContext(gitStatus),
        handoffFile,
        handoffReason,
        gitReference,
      });
      const handoffTitle = buildHandoffTaskTitle(sourceTask.title);
      const result = await handleCreateTask(targetCli.id, handoffTitle, targetCli.defaultCommand, sourceTask.cwd, undefined, targetAccountId, false, taskFolder(sourceTask), sourceTask.worktree);
      if (!result.success) {
        await notify(t('任务启动失败'), t('{reason}。可以在接下来的窗口中修改启动命令或工作目录。', { reason: result.error || t('终端启动失败') }));
        handleOpenNewTask(sourceTask.cwd, targetCli.id, targetAccountId);
        return;
      }
      const newTaskId = result.taskId;
      const viewport = terminalViewportRef.current;
      if (newTaskId && viewport) {
        // 新任务关闭或用户在等待提示里点了「立即发送」后不再轮询交接文件
        const gate = handoffFile
          ? waitForHandoffFile(sourceTask.cwd, handoffFile, HANDOFF_FILE_WAIT_MS, () => !terminalViewportRef.current?.isPromptGated(newTaskId))
          : undefined;
        viewport.queuePromptOnReady(newTaskId, prompt, gate ? { gate } : undefined);
      }
    } finally {
      quickCreatingRef.current.delete(lockKey);
    }
  }, [handleCreateTask, handleOpenNewTask, notify, askConfirm, readTaskPromptHistory]);

  // 排队的提示词没能自动发送：复制到剪贴板并说明原因，用户处理完终端里的提示后粘贴即可
  const handleQueuedPromptBlocked = useCallback(async (taskId: string, prompt: string, reason: QueuedPromptBlockReason) => {
    const title = tasksRef.current.find((item) => item.id === taskId)?.title ?? '';
    const isAgySwitch = agySwitchTaskIdsRef.current.delete(taskId);
    const copied = await window.electronAPI?.writeClipboardText?.(prompt).then(() => true, () => false) ?? false;
    const message = isAgySwitch && reason === 'auth'
      ? t('如果终端显示登录方式选择，说明当前已退出登录，直接选择「Google OAuth」登录要使用的账号即可；如果是信任目录提示，确认后粘贴已复制的 /logout 发送。')
      : reason === 'write'
        ? t('提示词发送失败，可能已有部分内容留在终端输入框。请先检查输入框再手动提交或重试；若剪贴板复制成功，可从剪贴板恢复提示词。')
      : !copied
      ? reason === 'input'
        ? t('你在「{title}」的终端里输入过内容，为避免和它混在一起，提示词未自动发送，请重新执行该操作。', { title })
        : t('「{title}」的终端未就绪，提示词未自动发送，请处理终端中的提示后重新执行该操作。', { title })
      : reason === 'input'
        ? t('你在「{title}」的终端里输入过内容，为避免和它混在一起，提示词未自动发送。提示词已复制到剪贴板，需要时粘贴发送即可。', { title })
      : reason === 'auth'
        ? t('「{title}」的终端可能需要确认、登录或处理额度问题，已暂停自动发送。提示词已复制，请检查终端和草稿后再提交。', { title })
        : t('「{title}」的终端 15 秒内没有输出，提示词未自动发送，已复制到剪贴板，终端就绪后粘贴发送即可。', { title });
    await notify(t('提示词未自动发送'), message);
  }, [notify]);

  const [dismissedHandoffTaskIds, setDismissedHandoffTaskIds] = useState<ReadonlySet<string>>(() => new Set());
  const handleDismissCurrentHandoffHint = useCallback(() => {
    const taskId = activeTaskIdRef.current;
    if (!taskId) return;
    setDismissedHandoffTaskIds((prev) => {
      if (prev.has(taskId)) return prev;
      const next = new Set(prev);
      next.add(taskId);
      return next;
    });
  }, []);

  const handleHandoffCurrentTask = useCallback(() => {
    const task = tasksRef.current.find((item) => item.id === activeTaskIdRef.current);
    if (!task || task.groupId === 'terminal') return;
    const sameCli = visibleClisRef.current.find((cli) => cli.id === task.groupId && cli.id !== 'terminal');
    const targetCli = sameCli ?? visibleClisRef.current.find((cli) => cli.id !== 'terminal');
    if (!targetCli) return;
    const targetAccountId = sameCli ? task.accountId : undefined;
    void handleHandoffTask(task.id, targetCli.id, targetAccountId);
  }, [handleHandoffTask]);

  // 额度用尽一键接力：用同一 CLI 的另一个账号交接继续；没有可用账号时打开「设置 → 账号」
  const relayTask = activeTask && !isDashboardOpen && isRelayCli(activeTask.groupId) && !dismissedRelayTaskIds.has(activeTask.id)
    && (quotaExhaustedTaskIds.has(activeTask.id) || isQuotaExhausted(quotas[quotaKey(activeTask.groupId, activeTask.accountId)]))
    ? activeTask
    : null;
  const relayTarget = relayTask ? pickRelayAccount(relayTask.groupId, relayTask.accountId, settings.accounts, quotas) : null;
  const dismissRelay = useCallback((taskId: string) => {
    setDismissedRelayTaskIds((prev) => (prev.has(taskId) ? prev : new Set(prev).add(taskId)));
  }, []);
  const handleRelayCurrentTask = useCallback(() => {
    const task = tasksRef.current.find((item) => item.id === activeTaskIdRef.current);
    if (!task) return;
    const target = pickRelayAccount(task.groupId, task.accountId, settingsRef.current.accounts, quotasRef.current);
    if (!target) {
      setSettingsInitialTab('accounts');
      setIsSettingsOpen(true);
      return;
    }
    dismissRelay(task.id);
    void handleHandoffTask(task.id, task.groupId, target.accountId, undefined, 'quota');
  }, [dismissRelay, handleHandoffTask]);

  const handleHandoffTaskVoid = useCallback((sourceTaskId: string, targetCliId: string, targetAccountId?: string, prefetchedGitStatus?: GitStatusResult | null) => {
    void handleHandoffTask(sourceTaskId, targetCliId, targetAccountId, prefetchedGitStatus);
  }, [handleHandoffTask]);

  /** 从侧栏移除任务（可一次移除多个），并在当前任务被移除时切到相邻任务（不结束终端，由调用方负责） */
  const dropTask = useCallback((taskIds: string | readonly string[]) => {
    const gone = new Set(typeof taskIds === 'string' ? [taskIds] : taskIds);
    setTasks((prev) => prev.filter((t) => !gone.has(t.id)));
    setDismissedHandoffTaskIds((prev) => {
      if (![...gone].some((id) => prev.has(id))) return prev;
      const next = new Set(prev);
      gone.forEach((id) => next.delete(id));
      return next;
    });

    const taskId = activeTaskIdRef.current;
    if (taskId && gone.has(taskId)) {
      const task = tasksRef.current.find((item) => item.id === taskId);
      // 优先切到同一文件夹内的相邻任务，再回退到侧栏里的其他任务。
      const ordered = orderedTasks(foldersRef.current, visibleTasksRef.current);
      const mates = task ? ordered.filter((item) => folderKey(taskFolder(item)) === folderKey(taskFolder(task))) : [];
      const index = mates.findIndex((item) => item.id === taskId);
      const remainingMates = mates.filter((item) => !gone.has(item.id));
      const sameFolderTask = index >= 0 ? remainingMates[Math.min(index, remainingMates.length - 1)] : undefined;
      const nextTask = sameFolderTask || ordered.filter((t) => !gone.has(t.id))[0];
      setActiveTaskId(nextTask?.id || null);
      if (nextTask) setFolders((prev) => ensureFolder(prev, taskFolder(nextTask), true));
    }
  }, []);

  // 关闭具体子任务；独立工作树任务无论是否存活都先确认，避免静默孤立工作树目录与分支
  const handleCloseTask = useCallback(async (taskId: string, e?: React.MouseEvent) => {
    e?.stopPropagation();

    const task = tasksRef.current.find((item) => item.id === taskId);
    const alive = Boolean(task && isTaskAlive(task.status));
    if (task?.worktree) {
      if (!await askConfirm({
        title: t('关闭工作树任务'),
        message: alive
          ? t('关闭“{title}”会终止此终端，但会保留独立工作树目录（{path}）与分支（{branch}）。如需合并或删除工作树，请先取消并右键选择对应操作。', { title: task.title, path: task.worktree.path, branch: task.worktree.branch })
          : t('移除“{title}”会保留独立工作树目录（{path}）与分支（{branch}）。如需合并或删除工作树，请先取消并右键选择对应操作。', { title: task.title, path: task.worktree.path, branch: task.worktree.branch }),
        confirmLabel: alive ? t('关闭并保留工作树') : t('移除并保留工作树'),
        danger: alive,
      })) return;
    } else if (task && alive && !await askConfirm({
      title: t('关闭任务'),
      message: t('关闭“{title}”会终止此终端及其中运行的命令。', { title: task.title }),
      confirmLabel: t('关闭并终止'),
      danger: true,
    })) return;

    if (window.electronAPI) {
      window.electronAPI.killSession(taskId);
    }
    dropTask(taskId);
  }, [askConfirm, dropTask]);

  // 工作树任务：合并回创建时的分支，或丢弃改动；加防重入锁，确认删除成功后再移除任务卡片
  const worktreeBusyRef = useRef(new Set<string>());
  const handleWorktreeAction = useCallback(async (taskId: string, action: 'merge' | 'discard') => {
    const task = tasksRef.current.find((item) => item.id === taskId);
    const worktree = task?.worktree;
    const api = window.electronAPI;
    if (!task || !worktree || !api?.removeGitWorktree) return;
    const wtKey = folderKey(worktree.path);
    if (worktreeBusyRef.current.has(wtKey)) return;
    worktreeBusyRef.current.add(wtKey);
    try {
      // 审核 / 交接出来的任务沿用同一个工作树：合并或丢弃时一并结束并移除，不留在已删除的目录里运行
      const mates = tasksRef.current.filter((item) => item.id !== taskId && item.worktree && folderKey(item.worktree.path) === wtKey);
      const group = [task, ...mates];
      const alive = group.some((item) => isTaskAlive(item.status));
      const runningNote = alive ? t('终端里正在运行的命令会被终止。') : '';
      const matesNote = mates.length > 0 ? t('共用这个工作树的另外 {n} 个任务（{titles}）也会一并关闭。', { n: mates.length, titles: mates.map((item) => `“${item.title}”`).join(t('、')) }) : '';
      const confirmed = await askConfirm(action === 'merge'
        ? {
          title: t('合并工作树'),
          message: `${t('把分支 {branch} 合并到 {base}，然后删除工作树并关闭任务“{title}”。', { branch: worktree.branch, base: worktree.base, title: task.title })}${matesNote}${runningNote}`,
          confirmLabel: t('合并并关闭'),
        }
        : {
          title: t('丢弃工作树'),
          message: `${t('删除工作树 {path} 和分支 {branch}，其中未合并的改动会全部丢失且无法恢复，然后关闭任务“{title}”。', { path: worktree.path, branch: worktree.branch, title: task.title })}${matesNote}${runningNote}`,
          confirmLabel: t('丢弃并关闭'),
          danger: true,
        });
      if (!confirmed) return;
      const editors = [previewGitGuard, treeGitGuard];
      const inWorktree = (cwd: string) => folderKey(cwd) === wtKey || folderKey(cwd).startsWith(wtKey + '\\');
      for (const ref of editors) {
        const panel = ref.current;
        if (panel && inWorktree(panel.cwd) && !await panel.prepare(action === 'discard')) return;
      }
      // 先合并：失败时任务与工作树都原样保留
      if (action === 'merge') {
        const merged = await api.mergeGitWorktree?.(worktree);
        if (!merged?.ok) {
          await notify(t('合并失败'), merged && !merged.ok ? merged.error : t('当前环境无法合并工作树'));
          return;
        }
        refreshGitBranches();
        setGitChangesTick((n) => n + 1);
      }
      if (alive) {
        for (const item of group) if (isTaskAlive(item.status)) api.killSession(item.id);
        // 等终端进程退出、释放工作树里的文件句柄后再删除目录
        await new Promise((resolve) => setTimeout(resolve, 800));
      }
      if (editors.some(ref => ref.current?.dirty && inWorktree(ref.current.cwd))) {
        await notify(t('有未保存的修改'), t('请先保存或放弃当前修改'));
        return;
      }
      const removed = await api.removeGitWorktree(worktree, action === 'discard' ? 'discard' : 'merged');
      if (!removed.ok) {
        // 目录被占用未能删掉时保留任务卡片，方便用户释放占用后重试
        const msg = action === 'merge'
          ? t('已合并到 {base}，但清理未完成：{reason}。请检查工作树和分支是否有新改动：{path}', { base: worktree.base, reason: removed.error, path: worktree.path })
          : `${removed.error}${t('可以释放占用后重试，或手动删除：{path}', { path: worktree.path })}`;
        await notify(t('工作树未能删除'), msg);
        return;
      }
      dropTask(group.map((item) => item.id));
      for (const { current } of editors) if (current && !current.dirty && inWorktree(current.cwd)) current.close();
    } finally {
      worktreeBusyRef.current.delete(wtKey);
    }
  }, [askConfirm, notify, dropTask, refreshGitBranches]);

  const handleRenameTask = useCallback((taskId: string, title: string) => {
    setTasks((prev) => prev.map((t) => t.id === taskId ? { ...t, title } : t));
  }, []);

  // 设置 → 账号 → 登录：在该账号环境下新开一个终端任务运行 CLI 自带的登录命令，凭据由 CLI 自己写入账号目录
  // 登录类任务的工作目录：当前工作区，不存在时退回用户主目录
  const resolveLoginCwd = useCallback(async () => {
    let loginCwd = workspacePathRef.current;
    if (window.electronAPI?.inspectAccountDir) {
      const info = await window.electronAPI.inspectAccountDir(loginCwd).catch(() => null);
      if (info && !info.isDirectory) {
        const fallback = homeDir();
        if (fallback && fallback !== '~') loginCwd = fallback;
      }
    }
    return loginCwd;
  }, []);

  const handleLoginAccount = useCallback(async (account: Account) => {
    const cli = accountCli(account.cliId);
    if (!cli || !visibleClisRef.current.some((item) => item.id === account.cliId)) {
      void notify(t('无法登录'), t('本机未检测到 {name} 命令。', { name: cli?.name ?? account.cliId }));
      return;
    }
    const loginCwd = await resolveLoginCwd();
    const result = await handleCreateTask(account.cliId, t('登录 {name}', { name: account.name }), cli.loginCommand, loginCwd, undefined, account.id);
    if (result.success) setIsSettingsOpen(false);
    else void notify(t('登录任务启动失败'), result.error || t('终端启动失败'));
  }, [handleCreateTask, notify, resolveLoginCwd]);

  // Antigravity 的登录在系统凭据库里、全局唯一，无法按目录隔离：切换账号 = 在终端里 /logout 后重新用浏览器登录。
  // OneAI 不读写凭据，只启动 agy 并发送 /logout，登录方式与授权由 agy 自己完成
  const handleSwitchAgyAccount = useCallback(async () => {
    const cli = visibleClisRef.current.find((item) => item.id === AGY_CLI_ID);
    if (!cli) {
      void notify(t('无法切换账号'), t('本机未检测到 {name} 命令。', { name: 'Antigravity' }));
      return;
    }
    const running = tasksRef.current.filter((task) => task.groupId === AGY_CLI_ID && isTaskAlive(task.status)).length;
    if (running > 0) {
      void notify(t('无法切换账号'), t('Antigravity 同一时间只能登录一个账号。请先关闭正在运行的 {n} 个 Antigravity 任务，再切换账号。', { n: running }));
      return;
    }
    if (!await askConfirm({
      title: t('切换 Antigravity 账号'),
      message: t('将新开终端任务退出当前 Antigravity 登录，然后选择「Google OAuth」在浏览器中登录要使用的账号；页面没有自动跳回时，把页面上的授权码粘贴到终端。Antigravity IDE 使用同一个登录，也会随之切换。'),
      confirmLabel: t('切换'),
    })) return;
    const result = await handleCreateTask(AGY_CLI_ID, t('切换 Antigravity 账号'), cli.defaultCommand, await resolveLoginCwd());
    if (!result.success) {
      void notify(t('登录任务启动失败'), result.error || t('终端启动失败'));
      return;
    }
    if (result.taskId) {
      agySwitchTaskIdsRef.current.add(result.taskId);
      terminalViewportRef.current?.queuePromptOnReady(result.taskId, AGY_LOGOUT_COMMAND, { raw: true });
    }
    setIsSettingsOpen(false);
  }, [askConfirm, handleCreateTask, notify, resolveLoginCwd]);

  // 手动刷新当前选中 CLI 的真实配额
  const activeQuotaCli = currentGroup && quotaCliOf(currentGroup);
  const activeQuotaKey = activeQuotaCli && quotaKey(activeQuotaCli, activeTask?.accountId);
  useEffect(() => {
    // Codex 由任务摘要同步刷新，Antigravity 由主进程按需调用 /usage。
    if (activeQuotaKey && activeQuotaCli !== 'codex' && activeQuotaCli !== 'agy' && activeQuotaCli !== 'terminal') {
      void window.electronAPI?.refreshQuota?.(activeQuotaKey).catch(() => {});
    }
  }, [activeQuotaCli, activeQuotaKey]);
  const handleRefreshQuota = useCallback(async () => {
    refreshSummaries();
    if (activeQuotaKey && activeQuotaCli !== 'codex') await window.electronAPI?.refreshQuota(activeQuotaKey);
  }, [activeQuotaCli, activeQuotaKey, refreshSummaries]);
  const handleRefreshDashboardQuotas = useCallback(async () => {
    if (!window.electronAPI) return;
    refreshSummaries();
    await window.electronAPI.refreshQuota();
    if (visibleClisRef.current.some((cli) => cli.id === 'agy')) await window.electronAPI.refreshQuota('agy');
  }, [refreshSummaries]);

  // 重启指定任务，未指定时为当前任务
  const handleRestartSession = useCallback(async (taskId: string | null = activeTaskIdRef.current) => {
    const task = tasksRef.current.find((item) => item.id === taskId);
    if (!taskId || !task || task.status === 'starting') return;
    if (isTaskAlive(task.status) && !await askConfirm({
      title: t('重启终端'),
      message: t('重启“{title}”会终止当前终端命令。', { title: task.title }),
      confirmLabel: t('重启'),
      danger: true,
    })) return;
    const cli = allClisRef.current.find((item) => item.id === task.groupId);
    const resolved = resolveTaskLaunch(task, cli);
    if (!resolved.ok) {
      void window.electronAPI?.killSession(taskId);
      setTasks((prev) => prev.map((t) => t.id === taskId ? { ...t, status: 'error', errorMessage: resolved.error } : t));
      return;
    }
    earlyExitedIdsRef.current.delete(taskId);
    lastOutputRef.current.set(taskId, Date.now());
    startedAtRef.current.set(taskId, Date.now());
    setTasks((prev) => prev.map((t) => t.id === taskId ? { ...t, status: 'starting', errorMessage: undefined } : t));
    const result = await terminalViewportRef.current?.restartActiveTerminal(taskId, resolved.options);
    const exitedEarly = earlyExitedIdsRef.current.has(taskId);
    earlyExitedIdsRef.current.delete(taskId);
    setTasks((prev) => prev.map((t) => {
      if (t.id !== taskId) return t;
      if (result?.success && (exitedEarly || t.status === 'stopped')) return { ...t, status: 'stopped', errorMessage: undefined };
      return { ...t, ...startOutcome(result) };
    }));
  }, [askConfirm, resolveTaskLaunch]);

  // 侧栏右键「重启」：已停止的任务切过去并启动，存活的任务原地重启
  const handleRestartTask = useCallback((taskId: string) => {
    const task = tasksRef.current.find((item) => item.id === taskId);
    if (!task) return;
    if (isTaskAlive(task.status)) void handleRestartSession(taskId);
    else handleSelectTask(taskId);
  }, [handleRestartSession, handleSelectTask]);

  const handleOpenDirectory = useCallback((dir: string) => {
    void window.electronAPI?.openDirectory?.(dir).then((ok) => {
      if (!ok) void notify(t('无法打开目录'), t('{dir} 不存在或无法访问。', { dir }));
    });
  }, [notify]);

  const handleAddFolderVoid = useCallback(() => { void handleAddFolder(); }, [handleAddFolder]);
  const handleOpenSearch = useCallback(() => terminalViewportRef.current?.openSearch(), []);
  const handleClearScreen = useCallback(() => terminalViewportRef.current?.clearActiveTerminal(), []);
  const handleRestartActive = useCallback(() => handleRestartSession(), [handleRestartSession]);
  const handleExportLogs = useCallback(async (mode: 'copy' | 'save') => (
    terminalViewportRef.current?.exportActiveTerminalLog(mode) || { success: false, error: t('没有活动终端') }
  ), []);
  const handlePreviewFile = useCallback((cwd: string, path: string, line?: number) => {
    if (isTreeMaximizedRef.current && isFileTreeOpenRef.current) {
      if (fileTreeDirtyRef.current) return;
      const matchesTreeRoot = folderKey(cwd) === folderKey(fileTreeRootPathRef.current);
      const isWorktreeOfRoot = tasksRef.current.some((task) =>
        task.worktree && folderKey(task.cwd) === folderKey(cwd) && folderKey(task.worktree.folder) === folderKey(fileTreeRootPathRef.current),
      );
      if (matchesTreeRoot || isWorktreeOfRoot) {
        setIsDashboardOpen(false);
        setTreeExternalPreview({ cwd, path, line, openedAt: Date.now() });
        return;
      }
      if (!previewDirtyRef.current) {
        setIsDashboardOpen(false);
        setFileTreeRoot(cwd);
        setTreeExternalPreview({ cwd, path, line, openedAt: Date.now() });
      }
      return;
    }
    if (previewDirtyRef.current) return;
    setIsDashboardOpen(false);
    setFilePreview({ cwd, path, line, openedAt: Date.now() });
    if (isFileTreeOpenRef.current && folderKey(cwd) === folderKey(fileTreeRootPathRef.current)) {
      setTreeRevealRequest((prev) => ({ cwd, path, seq: (prev?.seq ?? 0) + 1 }));
    }
  }, []);
  const handleRevealInTree = useCallback((cwd: string, targetPath: string, line?: number) => {
    if (fileTreeDirtyRef.current) return;
    // 从终端旁的预览或 CLI 面板文件条进入目录树：用户正在用终端，进入后不收起右侧 CLI
    if (!(isTreeMaximizedRef.current && isFileTreeOpenRef.current)) treeEntryIntentRef.current = 'expanded';
    setIsHistoryOpen(false);
    setIsDashboardOpen(false);
    const matchesCurrentTree = folderKey(cwd) === folderKey(fileTreeRootPathRef.current);
    const worktreeRoot = tasksRef.current.find((task) => task.worktree && folderKey(task.cwd) === folderKey(cwd))?.worktree?.folder;
    const nextTreeRoot = matchesCurrentTree ? fileTreeRootPathRef.current : (worktreeRoot || cwd);
    const revealTarget = worktreeRoot ? relativeToCwd(targetPath, cwd) : targetPath;
    setFileTreeRoot(nextTreeRoot);
    if (!isTreeMaximizedRef.current) setFileTreeMaximizeRequest((n) => n + 1);
    setIsFileTreeOpen(true);
    setTreeExternalPreview({ cwd, path: targetPath, line, openedAt: Date.now() });
    setTreeRevealRequest((prev) => ({ cwd: nextTreeRoot, path: revealTarget, seq: (prev?.seq ?? 0) + 1 }));
  }, []);
  const handlePreviewNavigate = useCallback((path: string, line?: number) => {
    if (filePreview) handlePreviewFile(filePreview.cwd, path, line);
  }, [filePreview, handlePreviewFile]);
  const handleClosePreview = useCallback(() => { previewDirtyRef.current = false; setFilePreview(null); }, []);
  const handleToggleFileTree = useCallback(() => {
    if (fileTreeDirtyRef.current) return;
    setIsHistoryOpen(false);
    // 打开时把根目录固定为当前任务目录：之后在右侧 CLI 面板切换任务，目录树不会跟着跳走并清空正在预览的文件
    setFileTreeRoot(isFileTreeOpenRef.current ? null : activeTaskCwdRef.current);
    // 快捷键打开时同样直接最大化占满右侧主区域
    if (!isFileTreeOpenRef.current) {
      treeEntryIntentRef.current = 'default';
      setIsDashboardOpen(false);
      setFileTreeMaximizeRequest((n) => n + 1);
    }
    setIsFileTreeOpen((v) => !v);
  }, []);
  const handleOpenFolderTree = useCallback((folderPath: string) => {
    if (fileTreeDirtyRef.current) return;
    const sameFolder = isFileTreeOpenRef.current && folderKey(fileTreeRootPathRef.current) === folderKey(folderPath);
    setIsHistoryOpen(false);
    setFileTreeRoot(folderPath);
    if (!sameFolder) {
      treeEntryIntentRef.current = 'default';
      setIsDashboardOpen(false);
      setFileTreeMaximizeRequest((n) => n + 1);
    }
    setIsFileTreeOpen(!sameFolder);
  }, []);
  const handleCloseFileTree = useCallback(() => {
    treeEntryIntentRef.current = 'default';
    setIsFileTreeOpen(false);
  }, []);
  const handleOpenGitCommit = useCallback(() => {
    if (fileTreeDirtyRef.current) return;
    // 提交窗口关闭后会重新打开目录树：保留用户手动设置的 CLI 面板折叠状态
    treeEntryIntentRef.current = 'keep';
    setIsFileTreeOpen(false);
    setGitCommitRoot(fileTreeRootPathRef.current);
  }, []);
  const handleCloseGitCommit = useCallback(() => {
    setGitCommitRoot(null);
    setIsFileTreeOpen(true);
  }, []);
  const handleSwitchCommitToConflicts = useCallback(() => {
    const target = gitCommitRoot || fileTreeRootPathRef.current;
    setGitCommitRoot(null);
    setGitConflictRoot(target);
  }, [gitCommitRoot]);
  const handleGitCommitted = useCallback(() => {
    refreshGitBranches();
    setGitChangesTick((n) => n + 1);
  }, [refreshGitBranches]);
  const handleOpenGitConflicts = useCallback(() => {
    if (fileTreeDirtyRef.current) return;
    treeEntryIntentRef.current = 'keep';
    setIsFileTreeOpen(false);
    setGitConflictRoot(fileTreeRootPathRef.current);
  }, []);
  const handleCloseGitConflicts = useCallback(() => {
    setGitConflictRoot(null);
    setIsFileTreeOpen(true);
  }, []);
  const { screenshotOpen, openScreenshot, closeScreenshot } = useScreenshot();
  // 插入路径到当前任务终端：relPath 相对 baseCwd；当前任务 cwd 与 baseCwd 不同（跨项目 / 工作树）时改用绝对路径。
  // 任务未运行或写入失败时返回 false，不展开 CLI 面板，由调用方提示失败
  const handleInsertPathToTerminal = useCallback(async (relPath: string, baseCwd?: string): Promise<boolean> => {
    const task = tasksRef.current.find((item) => item.id === activeTaskIdRef.current);
    if (!task || !isTaskAlive(task.status)) return false;
    const text = resolveInsertPath(task.cwd, baseCwd, relPath);
    const ok = await terminalViewportRef.current?.insertTextToTerminal(task.id, `${quoteTerminalPath(text)} `) ?? false;
    if (!ok) return false;
    if (activeTaskIdRef.current === task.id) {
      setIsDashboardOpen(false);
      if (isTreeMaximizedRef.current) setIsTreeCliCollapsed(false);
    }
    return true;
  }, []);
  // 目录树给出的路径相对目录树根目录
  const handleInsertTreePath = useCallback(
    (relPath: string) => handleInsertPathToTerminal(relPath, fileTreeRootPathRef.current),
    [handleInsertPathToTerminal],
  );
  // 文件预览「发送到任务」：发给当前任务，终端已退出时不发送
  const handleSendPreviewPrompt = useCallback(async (prompt: TerminalPrompt): Promise<boolean> => {
    const task = tasksRef.current.find((item) => item.id === activeTaskIdRef.current);
    if (!task || !isTaskAlive(task.status)) return false;
    const ok = await terminalViewportRef.current?.insertPromptToTerminal(task.id, prompt) ?? false;
    if (ok && activeTaskIdRef.current === task.id && isTreeMaximizedRef.current) setIsTreeCliCollapsed(false);
    return ok;
  }, []);
  const reviewGeneration = (id: string) => {
    const task = tasksRef.current.find((item) => item.id === id);
    const started = startedAtRef.current.get(id);
    return task && started !== undefined && isTaskAlive(task.status)
      ? JSON.stringify([id, task.createdAt, task.groupId, folderKey(task.cwd), task.command, task.accountId, started])
      : null;
  };
  const reviewDelivery = useReviewDelivery({
    generation: reviewGeneration,
    readiness: (id) => {
      const task = tasksRef.current.find((item) => item.id === id);
      const viewport = terminalViewportRef.current;
      return task && viewport ? viewport.getReviewWaitReason(id, task.status) : 'unknown';
    },
    submit: (id, prompt, stillApproved) =>
      terminalViewportRef.current?.submitConfirmedReview(id, prompt, stillApproved) ?? Promise.resolve('retry'),
  });
  const reviewTargetsFor = (cwd: string): ReviewTargets => {
    const key = folderKey(cwd);
    const matches = (task: TaskSession) => folderKey(task.cwd) === key && isTaskAlive(task.status) && task.groupId !== 'terminal';
    return {
      tasks: visibleTasks.filter(matches).map(({ id, title, groupId }) => ({
        id,
        title,
        generation: reviewGeneration(id) ?? undefined,
        autoSubmit: supportsReviewAutoSubmit(groupId),
      })),
      activeId: activeTaskId,
      defaultId: reviewDelivery.defaults[key],
      enqueue: reviewDelivery.enqueue,
      insert: async (id, prompt) => {
        if (!tasksRef.current.some((task) => task.id === id && matches(task))) return false;
        const ok = await terminalViewportRef.current?.insertPromptToTerminal(id, prompt) ?? false;
        if (ok && isTreeMaximizedRef.current && id === activeTaskIdRef.current) setIsTreeCliCollapsed(false);
        return ok;
      },
    };
  };
  const previewWorkflowOf = useCallback((cwd: string) => {
    const worktreeTask = visibleTasks.find((task) => task.worktree && folderKey(task.cwd) === folderKey(cwd));
    return workflowOf(worktreeTask ? taskFolder(worktreeTask) : cwd);
  }, [visibleTasks, workflowOf]);
  const handleSendScreenshot = useCallback((filePath: string, taskId?: string) => {
    if (!taskId) { handleInsertPathToTerminal(filePath); return; }
    void terminalViewportRef.current?.insertTextToTerminal(taskId, `${quoteTerminalPath(filePath)} `);
  }, [handleInsertPathToTerminal]);
  const screenshotTargets = useMemo(
    () => screenshotOpen
      ? buildScreenshotTargets(folders, tasks, activeTaskId, (task) => allClis.find((cli) => cli.id === task.groupId)?.icon ?? task.groupId)
      : [],
    [screenshotOpen, folders, tasks, activeTaskId, allClis],
  );
  const handleOpenModelPicker = useCallback(async () => {
    const task = tasksRef.current.find((item) => item.id === activeTaskIdRef.current);
    const command = task && MODEL_PICKER_COMMANDS.get(task.groupId);
    if (!task || !command || !canOpenModelPicker(task.status) || isDashboardOpenRef.current) return;
    try {
      if (await terminalViewportRef.current?.runCommandInActiveTerminal(task.id, command)) return;
    } catch { /* 终端可能在提交前退出 */ }
    void notify(t('打开 CLI 的模型选择器'), t('命令未发送，请确认终端已就绪。'));
  }, [notify]);
  const handleRevealInExplorer = useCallback((targetPath: string) => {
    void window.electronAPI?.revealInExplorer?.(targetPath);
  }, []);

  // 从历史会话恢复：已有对应任务则直接切换，否则用 CLI 自带的恢复命令新建任务
  const handleResumeHistory = useCallback(async (entry: HistoryEntry) => {
    const cli = visibleClisRef.current.find((item) => item.id === entry.cliId);
    if (!cli) {
      void notify(t('无法恢复会话'), t('本机未检测到 {name} 命令。', { name: entry.cliId }));
      return;
    }
    setIsHistoryOpen(false);
    const key = historySessionKey(entry.cliId, entry.accountId, entry.id);
    const existing = tasksRef.current.find((task) => task.historyId && historySessionKey(task.groupId, task.accountId, task.historyId) === key);
    if (existing) {
      handleSelectTask(existing.id);
      return;
    }
    const result = await handleCreateTask(cli.id, entry.title, entry.command, entry.cwd, entry.id, entry.accountId);
    if (!result.success) void notify(t('恢复会话失败'), result.error || t('终端启动失败'));
  }, [handleCreateTask, handleSelectTask, notify]);

  const handleHistoryEntriesChange = applyHistoryEntries;

  // 全局快捷键：按键判定在 shortcuts.ts，这里只给出界面状态与对应操作
  useShortcuts(() => ({
    blocked: Boolean(isNewTaskOpen || isSettingsOpen || isHistoryOpen || isUsageOpen || isUpdateOpen || gitCommitRoot || gitConflictRoot || workReminderVisible || confirmOptions
      || document.querySelector('[data-subtitle-editor], [data-image-grid], [data-review-approval], [data-review-queue-panel]')),
    fileTreeOpen: isFileTreeOpen,
    orderedTaskIds: () => orderedTasks(folders, visibleTasks).map((task) => task.id),
    activeTaskId,
  }), (action) => {
    switch (action.type) {
      case 'toggle-file-tree': handleToggleFileTree(); break;
      case 'select-task': handleSelectTask(action.id, false); break;
      case 'open-settings': setIsSettingsOpen(true); break;
      case 'new-task': {
        // 沿用当前任务的 CLI（以及仍有效的账号），在当前文件夹新建
        const cli = currentGroup && visibleClis.some((item) => item.id === currentGroup.id) ? currentGroup : visibleClis[0];
        if (!cli) break;
        const inheritedAccountId = activeTask && cli.id === activeTask.groupId && activeTask.accountId && settings.accounts.some((a) => a.id === activeTask.accountId && a.cliId === cli.id)
          ? activeTask.accountId
          : undefined;
        if (action.quick) void handleQuickNewTask(workspacePath, cli.id, inheritedAccountId);
        else handleOpenNewTask(workspacePath, cli.id, inheritedAccountId);
        break;
      }
      case 'close-task':
        if (!isDashboardOpen && activeTask && visibleClis.some((cli) => cli.id === activeTask.groupId)) void handleCloseTask(activeTask.id);
        break;
      case 'toggle-sidebar': setIsSidebarCollapsed((collapsed) => !collapsed); break;
      case 'toggle-dashboard': setIsDashboardOpen((v) => !v); break;
      case 'open-history': handleOpenHistory(); break;
      case 'open-usage': setIsUsageOpen(true); break;
    }
  });

  const emptyFolder = useMemo(
    () => ({ name: folderName(workspacePath), branch: gitBranches[folderKey(workspacePath)] }),
    [workspacePath, gitBranches],
  );

  // 没有活动任务时的引导：仅在当前没有活动任务时构建 JSX，避免常规运行期间每次状态更新无谓重算
  const hasActiveTask = Boolean(activeTask);
  const hasMissingRecommendedCli = useMemo(
    () => Boolean(installed) && knownClis.some((cli) => isFeaturedCli(cli.id) && Boolean(cli.installer?.powershellCommand || cli.manualInstallDocsUrl) && !installed?.[cli.id]),
    [installed, knownClis],
  );
  const workspaceBranch = gitBranches[folderKey(workspacePath)];
  const isHomePaused = isDashboardOpen
    || runningOverview.isOpen
    || isSettingsOpen
    || isNewTaskOpen
    || isNewProjectOpen
    || isUsageOpen
    || isUpdateOpen
    || isCliInstallerOpen
    || !settings.onboardingDone
    || Boolean(gitCommitRoot)
    || Boolean(gitConflictRoot)
    || screenshotOpen;
  const [homeRecentClearedAt, setHomeRecentClearedAt] = usePersistentState('oneai_home_recent_cleared_at', (raw) => {
    const timestamp = Number(raw);
    return Number.isSafeInteger(timestamp) && timestamp > 0 ? timestamp : 0;
  });
  const clearHomeRecent = useCallback(() => {
    setHomeRecentClearedAt(history.reduce((latest, entry) => Math.max(latest, entry.updatedAt), Date.now()));
  }, [history, setHomeRecentClearedAt]);
  const emptyState = useMemo(() => {
    if (hasActiveTask) return undefined;
    const recentForEmpty = history
      .filter((entry) => entry.updatedAt > homeRecentClearedAt && entry.cwd && !entry.cwdMissing && visibleClis.some((cli) => cli.id === entry.cliId))
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, 3);
    const currentWorkflow = workflowOf(workspacePath);
    return (
      <HomeStart
        paused={isHomePaused}
        folderName={folderName(workspacePath)}
        branch={workspaceBranch}
        workflow={currentWorkflow}
        onOpenWorkspace={currentWorkflow !== 'code' ? () => handleOpenFolderTree(workspacePath) : undefined}
        onOpenArtifacts={currentWorkflow === 'video' && artifactCwd ? artifacts.show : undefined}
        newArtifactCount={artifacts.count}
        onClearRecent={clearHomeRecent}
        recent={recentForEmpty.map((entry) => ({
          key: `${entry.cliId}:${entry.accountId ?? 'default'}:${entry.id}`,
          cliId: entry.cliId,
          title: entry.title,
          tooltip: `${entry.title}
${entry.cwd}`,
          accountName: entry.accountName,
          meta: `${folderName(entry.cwd)} · ${formatAgo(entry.updatedAt)}`,
          workflow: workflowOf(entry.cwd),
          onOpen: () => void handleResumeHistory(entry),
        }))}
        clis={visibleClis.filter((group) => isFeaturedCli(group.id)).map((group) => ({
          id: group.id,
          name: group.name,
          icon: group.icon,
          command: group.defaultCommand,
          onStart: () => void handleQuickNewTask(workspacePath, group.id),
          onCustomize: () => handleOpenNewTask(workspacePath, group.id),
        }))}
        onNewProject={handleOpenNewProject}
        onInstallCli={hasMissingRecommendedCli ? handleOpenCliInstaller : undefined}
      />
    );
  }, [hasActiveTask, isHomePaused, history, homeRecentClearedAt, clearHomeRecent, visibleClis, workspacePath, workspaceBranch, artifactCwd, artifacts.show, artifacts.count, handleOpenFolderTree, hasMissingRecommendedCli, settings.language, handleOpenNewProject, handleOpenCliInstaller, handleResumeHistory, handleQuickNewTask, handleOpenNewTask, workflowOf]);

  // 低频弹窗与 Dashboard 首次打开前不加载分包、不挂载；首次打开后保持挂载交由显隐控制，保留内部状态
  const everOpenedModalsRef = useRef({ newTask: false, newProject: false, history: false, usage: false, settings: false, fileTree: false, dashboard: false, update: false });
  if (isNewTaskOpen) everOpenedModalsRef.current.newTask = true;
  if (isNewProjectOpen) everOpenedModalsRef.current.newProject = true;
  if (isHistoryOpen) everOpenedModalsRef.current.history = true;
  if (isUsageOpen) everOpenedModalsRef.current.usage = true;
  if (isSettingsOpen) everOpenedModalsRef.current.settings = true;
  if (isFileTreeOpen) everOpenedModalsRef.current.fileTree = true;
  if (isDashboardOpen) everOpenedModalsRef.current.dashboard = true;
  if (isUpdateOpen) everOpenedModalsRef.current.update = true;
  const openHistoryIds = useMemo(
    () => new Set(tasks.flatMap((task) => task.historyId ? [historySessionKey(task.groupId, task.accountId, task.historyId)] : [])),
    [tasks],
  );
  const accountTaskCounts = useMemo(
    () => tasks.reduce<Record<string, number>>((counts, task) => {
      if (task.accountId) counts[task.accountId] = (counts[task.accountId] ?? 0) + 1;
      return counts;
    }, {}),
    [tasks],
  );
  const fallbackKnownClis = useMemo(
    () => sortClisAlphabetically([...BUILTIN_CLIS, ...extraClis].filter((cli) => cli.id !== 'terminal').map((cli) => ({ id: cli.id, name: cli.name, command: cli.defaultCommand }))),
    [extraClis],
  );

  const isTreeEmbedded = isFileTreeOpen && isTreeMaximized;
  const activeOpenFile = useMemo<ActiveOpenFilePayload | null>(() => {
    const source = isTreeEmbedded ? treeEditorFile : filePreview;
    if (!source) return null;
    const relativePath = relativeToCwd(source.path, source.cwd);
    const matchesDraft = activeContentDraft
      && folderKey(activeContentDraft.cwd) === folderKey(source.cwd)
      && folderKey(activeContentDraft.path) === folderKey(source.path);
    return {
      cwd: source.cwd,
      path: source.path,
      relativePath,
      ...(source.line !== undefined ? { line: source.line } : {}),
      ...(matchesDraft && activeContentDraft.dirty ? { dirty: true, unsavedContent: activeContentDraft.unsavedContent } : {}),
    };
  }, [isTreeEmbedded, treeEditorFile, filePreview, activeContentDraft]);
  useEffect(() => {
    window.electronAPI?.setActiveOpenFile?.(activeOpenFile);
  }, [activeOpenFile]);
  const canRevealActiveFile = Boolean(activeOpenFile && !/^([a-z]:[\\/]|\/|\.\.(?:[\\/]|$))/i.test(activeOpenFile.relativePath));
  const handleToggleAutoAttach = useCallback(() => {
    setSettings((prev) => ({ ...prev, cliAutoAttachActiveFile: prev.cliAutoAttachActiveFile === false }));
  }, [setSettings]);
  const handleRevealActiveFile = useCallback(() => {
    if (!activeOpenFile) return;
    handleRevealInTree(activeOpenFile.cwd, activeOpenFile.path, activeOpenFile.line);
  }, [activeOpenFile, handleRevealInTree]);
  const handleInsertActiveFile = useCallback(async () => {
    if (!activeOpenFile) return;
    if (!await handleInsertPathToTerminal(activeOpenFile.relativePath, activeOpenFile.cwd)) {
      void notify(t('插入当前文件路径到终端'), t('终端未接收内容，请检查任务是否正在运行。'));
    }
  }, [activeOpenFile, handleInsertPathToTerminal, notify]);
  // 三栏视图里 CLI 面板可切换的任务：与目录树属于同一项目的存活任务（工作树任务归到原仓库，与侧栏分组口径一致）
  const treeSwitchableTasks = useMemo(() => {
    if (!isTreeEmbedded) return [];
    return visibleTasks.filter((task) => isTaskAlive(task.status) && taskBelongsToTree(task, fileTreeRootPath, tasks));
  }, [isTreeEmbedded, fileTreeRootPath, visibleTasks, tasks]);
  // 当前任务不属于目录树所在项目（该项目没有存活任务时会保留当前任务）：面板顶部提示，插入路径改用绝对路径
  const treeTaskMismatch = Boolean(isTreeEmbedded && activeTask && !taskBelongsToTree(activeTask, fileTreeRootPath, tasks));
  // 打开三栏、切换项目或当前任务结束时，优先显示该项目仍存活的任务。
  useEffect(() => {
    if (!isTreeEmbedded) return;
    const next = pickTreeTask(activeTask, fileTreeRootPath, treeSwitchableTasks, tasksRef.current);
    if (next) selectTaskCore(next, false, true);
  }, [isTreeEmbedded, fileTreeRootPath, activeTask, treeSwitchableTasks, selectTaskCore]);
  const handleToggleTreeCliCollapsed = useCallback(() => setIsTreeCliCollapsed((prev) => !prev), []);

  return (
    <div className="workbench-ui relative flex h-screen w-screen bg-canvas text-fg overflow-hidden">
      <WorkspaceBackground
        preset={settings.workspaceBackgroundPreset}
        customImageUrl={customBgDataUrl}
        opacity={settings.workspaceBackgroundOpacity}
        blur={settings.workspaceBackgroundBlur}
      />
      <div className="relative z-10 flex h-full w-full min-w-0 overflow-hidden">
      {/* 左侧：CLI 品牌 Logo + 多任务树状菜单 */}
      <Sidebar
        isCollapsed={isSidebarCollapsed}
        width={sidebarWidth}
        onResizeWidth={setSidebarWidth}
        onResetWidth={handleResetSidebarWidth}
        onToggleCollapse={handleToggleSidebar}
        onToggleAllFolders={handleToggleAllFolders}
        onClearStoppedTasks={handleClearStoppedTasks}
        clis={visibleClis}
        pinnedCliIds={settings.pinnedCliIds}
        onToggleCliPin={handleToggleCliPin}
        folders={folders}
        tasks={visibleTasks}
        accounts={settings.accounts}
        gitBranches={gitBranches}
        gitChangesTick={gitChangesTick}
        summaries={summaries}
        taskModels={taskModels}
        workStartTime={settings.workStartTime}
        workEndTime={settings.workEndTime}
        greetingMessages={settings.greetingMessages}
        activeTaskId={activeTaskId}
        isDashboardActive={isDashboardOpen}
        onAddFolder={handleOpenNewProject}
        onOpenDashboard={handleOpenDashboard}
        onOpenHome={handleOpenHomeFromSidebar}
        onOpenRunning={runningOverview.open}
        isRunningActive={runningOverview.isOpen && !isDashboardOpen}
        onSelectTask={handleSelectTaskFromSidebar}
        onToggleFolder={handleToggleFolder}
        onOpenFolderTree={handleOpenFolderTree}
        onOpenProjectScripts={setScriptProject}
        onReorderFolder={reorderFolder}
        onToggleFolderPin={toggleFolderPin}
        workflowOf={workflowOf}
        onSetFolderWorkflow={changeFolderWorkflow}
        onNewTask={handleSidebarNewTask}
        onCustomNewTask={handleOpenNewTask}
        onCloseTask={handleCloseTask}
        onWorktreeAction={handleWorktreeAction}
        onRenameTask={handleRenameTask}
        onReviewTask={handleReviewTaskVoid}
        onHandoffTask={handleHandoffTaskVoid}
        onOpenPromptHistory={handleOpenHistory}
        canOpenPromptHistory={canOpenTaskHistory}
        onReorderTask={reorderTask}
        onRestartTask={handleRestartTask}
        onOpenFolder={handleOpenDirectory}
        onRemoveFolder={handleRemoveFolder}
        onOpenHistory={handleOpenHistory}
        unreadTaskIds={unreadTaskIds}
        attentionSince={attentionSince}
        onOpenSettings={handleOpenSettings}
        onStartScreenshot={openScreenshot}
        updateState={updateState}
        ignoredUpdateVersion={settings.ignoredUpdateVersion}
        onOpenUpdate={handleOpenUpdate}
        musicDirectory={settings.musicDirectory}
        musicStreams={settings.musicStreams}
        showMusicPlayer={settings.musicPlayerVisible}
        language={settings.language}
      />

      {/* 右侧：顶栏 + 终端主视窗 + 底部两行状态栏（额度、资源、时钟） */}
      <div id="workspace-main" className="flex-1 flex flex-col h-full overflow-hidden min-w-0">
        {tools.toolsOpen && activeTaskId && <WorkspaceTools tasks={tasks} active={activeTaskId}
          git={{ clis: visibleClis, pinned: settings.pinnedCliIds, accounts: settings.accounts,
            run: (action, source, cli, account, gitReference, gitRevision) => {
              tools.setToolsOpen(false);
              if (action === 'review') handleReviewTaskVoid(source, cli, account, undefined, { scope: 'recent', gitReference, gitRevision });
              else void handleHandoffTask(source, cli, account, undefined, 'context', gitReference);
            } }}
          {...tools.props} snapshot={readScreenSnapshot} layout={{ ...tools.layout, ids: paneIds }} onClose={() => tools.setToolsOpen(false)} />}
        <Topbar
          isSidebarCollapsed={isSidebarCollapsed}
          onToggleSidebar={handleToggleSidebar}
          currentGroup={currentGroup}
          activeTask={activeTask}
          emptyFolder={emptyFolder}
          accountName={activeTask?.accountId ? (settings.accounts.find((a) => a.id === activeTask.accountId)?.name ?? t('账号已删除')) : undefined}
          onOpenSearch={handleOpenSearch}
          onOpenArtifacts={!isDashboardOpen && artifactCwd ? artifacts.show : undefined}
          newArtifactCount={artifacts.count}
          reviewQueue={(reviewDelivery.batches.length > 0 || reviewDelivery.storageError) && <ReviewDeliveryQueue
            storageError={reviewDelivery.storageError}
            batches={reviewDelivery.batches}
            onRemove={reviewDelivery.remove}
            onApprove={reviewDelivery.approve}
            onTakeManual={reviewDelivery.takeManual}
            onOpenTask={(id) => { if (tasksRef.current.some((item) => item.id === id)) handleSelectTask(id, false); }}
            onOpenFile={handlePreviewFile}
          />}
          onWorkspaceTools={() => tools.setToolsOpen(true)}
          onClearScreen={handleClearScreen}
          onRestartSession={handleRestartActive}
          isDashboardOpen={isDashboardOpen}
          onExportLogs={handleExportLogs}
        />

        {scriptProject && <ScriptActions key={scriptProject} cwd={scriptProject} onClose={() => setScriptProject(null)} onRun={handleRunProjectAction} />}
        {artifacts.open && artifactCwd && <Suspense fallback={null}>
          <ArtifactShelf key={artifactCwd} cwd={artifactCwd} output={artifacts.output} scan={artifacts.scan}
            reviewTargets={reviewTargetsFor(artifactCwd)} onSendPrompt={handleSendPreviewPrompt}
            onChangeOutput={artifacts.changeOutput} onClose={artifacts.close}
            onOpenFile={(file) => { artifacts.close(); handlePreviewFile(artifactCwd, file); }} />
        </Suspense>}

        {/* 多实例保活终端容器（切换任务或打开 Dashboard 时不销毁，display: none 保活） */}
        <div className="relative flex min-h-0 flex-1 overflow-hidden" style={isDashboardOpen ? { display: 'none' } : undefined}>
          {/* 目录树最大化时以 portal 嵌入此处，与右侧 CLI 面板同级 Flex 并排 */}
          <div id="workspace-file-slot" className="contents" />
          <WorkspaceCliPane
            embedded={isTreeEmbedded}
            collapsed={isTreeCliCollapsed}
            onToggleCollapse={handleToggleTreeCliCollapsed}
            onOpenProjectHistory={fileTreeRootPath ? handleOpenProjectHistory : undefined}
            activeTask={activeTask}
            activeCli={currentGroup}
            switchableTasks={treeSwitchableTasks}
            taskMismatch={treeTaskMismatch}
            onSelectTask={handleSelectTaskInTreePane}
            activeOpenFile={activeOpenFile}
            canRevealActiveFile={canRevealActiveFile}
            autoAttachActiveFile={settings.cliAutoAttachActiveFile !== false}
            onToggleAutoAttach={handleToggleAutoAttach}
            onRevealActiveFile={handleRevealActiveFile}
            onInsertActiveFile={handleInsertActiveFile}
          >
            <TerminalViewport
              onFlowInput={tools.onFlowInput}
              panes={isTreeEmbedded ? undefined : paneIds}
              stacked={tools.layout.stacked}
              onPaneSelect={id => handleSelectTask(id, false)}
              theme={resolvedTheme}
              transparentBackground={hasWorkspaceBackground}
              ref={terminalViewportRef}
              tasks={allTasks}
              activeTaskId={activeTaskId}
              hidden={isDashboardOpen || (isTreeEmbedded && isTreeCliCollapsed)}
              compactPadding={isTreeEmbedded && !isTreeCliCollapsed}
              fontSize={settings.terminalFontSize}
              lineHeight={settings.terminalLineHeight}
              cursorStyle={settings.terminalCursorStyle}
              cursorBlink={settings.terminalCursorBlink}
              smoothScroll={settings.terminalSmoothScroll === true}
              linkClick={settings.terminalLinkClick === true}
              emptyState={emptyState}
              onPreviewFile={handlePreviewFile}
              onQueuedPromptBlocked={handleQueuedPromptBlocked}
              activeOpenFile={activeOpenFile}
              autoAttachActiveFile={settings.cliAutoAttachActiveFile !== false}
              language={settings.language}
            />
          </WorkspaceCliPane>
          {filePreview && (
            <div style={{ display: isTreeEmbedded ? 'none' : 'contents' }}>
              <Suspense fallback={null}>
                <FilePreviewPanel gitGuardRef={previewGitGuard}
                  onDirtyChange={(dirty) => { previewDirtyRef.current = dirty; }}
                  cwd={filePreview.cwd}
                  filePath={filePreview.path}
                  line={filePreview.line}
                  onNavigate={handlePreviewNavigate}
                  onSendPrompt={handleSendPreviewPrompt}
                  onRevealInTree={handleRevealInTree}
                  onActiveContentChange={isTreeEmbedded ? undefined : handleActiveContentChange}
                  workflow={previewWorkflowOf(filePreview.cwd)}
                  reviewTargets={reviewTargetsFor(filePreview.cwd)}
                  openedAt={filePreview.openedAt}
                  minimap={settings.previewMinimap}
                  previewBackgroundColor={settings.previewBackgroundColor}
                  width={previewWidth}
                  onResize={setPreviewWidth}
                  onResetWidth={handleResetPreviewWidth}
                  onClose={handleClosePreview}
                  language={settings.language}
                />
              </Suspense>
            </div>
          )}
          {runningOverview.isOpen && (
            <RunningOverview
              tasks={runningTasks}
              cliOf={runningCliOf}
              snapshots={runningOverview.snapshots}
              activeTaskId={activeTaskId}
              unreadTaskIds={unreadTaskIds}
              gitBranches={gitBranches}
              taskModels={taskModels}
              summaries={summaries}
              onSelectTask={handleSelectTaskFromSidebar}
              onClose={closeRunningOverview}
            />
          )}
        </div>

        {everOpenedModalsRef.current.dashboard && (
          <div className="flex min-h-0 flex-1 overflow-hidden" style={isDashboardOpen ? undefined : { display: 'none' }}>
            <Suspense fallback={null}>
              <DashboardView
                isActive={isDashboardOpen}
                accounts={settings.accounts}
                quotas={quotas}
                visibleClis={visibleClis}
                tasks={visibleTasks}
                onRefreshQuotas={handleRefreshDashboardQuotas}
                onSelectTask={handleSelectTask}
                onBackToTerminal={handleCloseDashboard}
                language={settings.language}
              />
            </Suspense>
          </div>
        )}

        {settings.statusBarVisible !== false && (
          <StatusBar
            quota={currentQuota}
            showQuota={!isDashboardOpen && Boolean(activeTask)}
            taskStatus={isDashboardOpen ? undefined : activeTask?.status}
            taskTitle={isDashboardOpen ? undefined : activeTask?.title}
            dateVisible={settings.topbarDateVisible !== false}
            onRefreshQuota={handleRefreshQuota}
            onOpenModelPicker={activeTask && MODEL_PICKER_COMMANDS.has(activeTask.groupId) ? handleOpenModelPicker : undefined}
            modelPickerTaskId={activeTask?.id}
            modelPickerDisabled={!canOpenModelPicker(activeTask?.status)}
            onHandoffTask={
              !isDashboardOpen
              && activeTask
              && activeTask.groupId !== 'terminal'
              && !dismissedHandoffTaskIds.has(activeTask.id)
              && !relayTask
              && visibleClis.some((cli) => cli.id !== 'terminal')
                ? handleHandoffCurrentTask
                : undefined
            }
            onDismissHandoffHint={handleDismissCurrentHandoffHint}
            relayHint={relayTask ? { accountName: relayTarget?.name ?? null, onRelay: handleRelayCurrentTask, onDismiss: () => dismissRelay(relayTask.id) } : undefined}
            language={settings.language}
          />
        )}
      </div>
      </div>

      {/* 全工作区雨雪氛围层（pointer-events: none，不遮挡弹窗且强度为 0 时零开销） */}
      <WorkspaceAtmosphereLayer atmosphere={settings.workspaceAtmosphere} theme={resolvedTheme} />

      {/* 新建子任务弹窗 */}
      {everOpenedModalsRef.current.newTask && (
        <Suspense fallback={null}>
          <NewTaskModal
            isOpen={isNewTaskOpen}
            onClose={() => setNewTaskContext(null)}
            clis={visibleClis}
            initialCliId={newTaskContext?.cliId}
            initialAccountId={newTaskContext?.accountId}
            folderPath={newTaskContext?.folderPath ?? workspacePath}
            tasks={tasks}
            accounts={settings.accounts}
            gitBranch={gitBranches[folderKey(newTaskContext?.folderPath ?? workspacePath)]}
            onCreate={(cliId, title, command, cwd, accountId, useWorktree) => handleCreateTask(cliId, title, command, cwd, undefined, accountId, useWorktree)}
          />
        </Suspense>
      )}

      {/* 新建项目弹窗（创建新项目目录或打开已有文件夹） */}
      {everOpenedModalsRef.current.newProject && (
        <Suspense fallback={null}>
          <NewProjectModal
            isOpen={isNewProjectOpen}
            onClose={() => setIsNewProjectOpen(false)}
            defaultParentDir={suggestProjectParentDir(workspacePath, folders, lastProjectParent)}
            defaultExistingDir={workspacePath}
            recentParents={projectParentChoices}
            clis={visibleClis.filter((group) => isFeaturedCli(group.id)).map((group) => ({ id: group.id, name: group.name, icon: group.icon }))}
            initialWorkflow={newProjectWorkflow}
            onProjectAdded={(folder, options) => {
              handleProjectAdded(folder, options);
              // Remotion 脚手架：在新项目的系统终端里运行 create-video，命令可见、由用户在终端里选择模板
              if (options?.scaffold) void handleRunScaffold(folder);
              else {
                // 选择了「完成后启动」：在新项目里直接用默认命令启动该 CLI
                if (options?.startCliId) void handleQuickNewTask(folder, options.startCliId);
                // 视频与写作项目直接打开第一现场入口文件（script.md / edit-brief.md / ideas.md），左终端右大纲开箱即用
                if (options?.entryFile) handlePreviewFile(folder, options.entryFile);
              }
            }}
          />
        </Suspense>
      )}

      {everOpenedModalsRef.current.history && (
        <Suspense fallback={null}>
          <HistoryModal
            key={historyProjectFolder ? `project:${folderKey(historyProjectFolder)}` : 'all'}
            isOpen={isHistoryOpen}
            onClose={() => setIsHistoryOpen(false)}
            onResume={handleResumeHistory}
            initialEntries={history}
            onEntriesChange={historyProjectFolder ? undefined : handleHistoryEntriesChange}
            openHistoryIds={openHistoryIds}
            accounts={settings.accounts}
            currentFolder={workspacePath}
            projectFolder={historyProjectFolder}
          />
        </Suspense>
      )}

      {everOpenedModalsRef.current.usage && (
        <Suspense fallback={null}>
          <UsageModal isOpen={isUsageOpen} onClose={() => setIsUsageOpen(false)} accounts={settings.accounts} />
        </Suspense>
      )}

      {everOpenedModalsRef.current.fileTree && (
        <Suspense fallback={null}>
          <ProjectTreeDrawer gitGuardRef={treeGitGuard} beforeBranchSwitch={prepareBranchSwitch}
            minimap={settings.previewMinimap}
            previewBackgroundColor={settings.previewBackgroundColor}
            onDirtyChange={(dirty) => { fileTreeDirtyRef.current = dirty; }}
            isOpen={isFileTreeOpen}
            onClose={handleCloseFileTree}
            rootPath={fileTreeRootPath}
            maximizeRequest={fileTreeMaximizeRequest}
            onMaximizedChange={handleTreeMaximizedChange}
            externalPreview={treeExternalPreview}
            onEditorFileChange={setTreeEditorFile}
            onActiveContentChange={handleActiveContentChange}
            revealRequest={treeRevealRequest}
            // 用目录树当前打开的文件夹自己的分支；不是 Git 仓库时为空，不显示分支、不读取分支列表
            gitBranch={gitBranches[folderKey(fileTreeRootPath)]}
            onGitBranchChanged={handleGitBranchChanged}
            onOpenGitCommit={handleOpenGitCommit}
            onOpenGitConflicts={handleOpenGitConflicts}
            activePreviewPath={filePreview?.path ?? null}
            hasActiveTerminal={Boolean(activeTask)}
            onPreviewFile={handlePreviewFile}
            onInsertPath={handleInsertTreePath}
            onSendPrompt={handleSendPreviewPrompt}
            workflowOf={previewWorkflowOf}
            reviewTargetsFor={reviewTargetsFor}
            onRevealInExplorer={handleRevealInExplorer}
            language={settings.language}
          />
        </Suspense>
      )}

      {screenshotOpen && (
        <ScreenshotOverlay
          canSendToTask={Boolean(activeTaskId)}
          sendTargets={screenshotTargets}
          onSendToTask={handleSendScreenshot}
          onClose={closeScreenshot}
        />
      )}

      {gitCommitRoot && (
        <Suspense fallback={null}>
          <GitCommitModal
            rootPath={gitCommitRoot}
            onClose={handleCloseGitCommit}
            onOpenConflicts={handleSwitchCommitToConflicts}
            onCommitted={handleGitCommitted}
          />
        </Suspense>
      )}

      {gitConflictRoot && (
        <Suspense fallback={null}>
          <GitConflictDiffModal rootPath={gitConflictRoot} onClose={handleCloseGitConflicts} />
        </Suspense>
      )}

      {/* 首次启动引导与常用 CLI 安装页 */}
      {(!settings.onboardingDone || isCliInstallerOpen) && (
        <Suspense fallback={null}>
          <OnboardingModal
            isOpen={!settings.onboardingDone || isCliInstallerOpen}
            mode={!settings.onboardingDone ? 'onboarding' : 'install'}
            language={settings.language}
            onLanguageChange={(language) => setSettings((prev) => ({ ...prev, language }))}
            detectedClis={installed ? visibleClis.filter((cli) => cli.id !== 'terminal').map((cli) => ({ id: cli.id, name: cli.name, icon: cli.icon })) : null}
            knownClis={knownClis}
            defaultFolder={workspacePath}
            onAddFolder={handleAddFolderVoid}
            onRedetectClis={redetectClis}
            onRunCliUpdate={handleRunCliUpdate}
            onFinish={() => {
              if (!settings.onboardingDone) setSettings((prev) => ({ ...prev, onboardingDone: true }));
              setIsCliInstallerOpen(false);
            }}
          />
        </Suspense>
      )}

      {/* 外观与字体大小设置弹窗 */}
      {everOpenedModalsRef.current.settings && (
        <Suspense fallback={null}>
          <SettingsModal
            isOpen={isSettingsOpen}
            initialTab={settingsInitialTab}
            onClose={() => { setIsSettingsOpen(false); setSettingsInitialTab(undefined); }}
            settings={settings}
            onUpdateSettings={setSettings}
            onResetDefault={async () => {
              if (!await askConfirm({
                title: t('恢复默认设置'),
                message: t('将还原外观、终端、时间、提醒与音乐播放器的设置（含音乐目录）。账号、自定义 CLI、在线音乐和界面语言保留。'),
                confirmLabel: t('恢复默认'),
                danger: true,
              })) return;
              setSettings((prev) => ({ ...DEFAULT_SETTINGS, accounts: prev.accounts, customClis: prev.customClis, pinnedCliIds: prev.pinnedCliIds, musicStreams: prev.musicStreams, language: prev.language, onboardingDone: prev.onboardingDone }));
            }}
            onLoginAccount={(account) => void handleLoginAccount(account)}
            onSwitchAgyAccount={() => void handleSwitchAgyAccount()}
            fallbackKnownClis={fallbackKnownClis}
            installed={installed}
            onCustomClisChange={handleCustomClisChange}
            onRedetectClis={redetectClis}
            onOpenCliInstaller={handleOpenCliInstaller}
            onRunCliUpdate={(update) => {
              setIsSettingsOpen(false);
              setSettingsInitialTab(undefined);
              void handleRunCliUpdate(update);
            }}
            accountTaskCounts={accountTaskCounts}
            updateState={updateState}
            onCheckForUpdates={handleCheckForUpdates}
            onOpenUpdate={handleOpenUpdate}
            onOpenUpdateRelease={handleOpenUpdateRelease}
          />
        </Suspense>
      )}
      {everOpenedModalsRef.current.update && (
        <Suspense fallback={null}>
          <UpdateModal
            isOpen={isUpdateOpen}
            onClose={() => setIsUpdateOpen(false)}
            state={updateState}
            onCheck={() => void window.electronAPI?.checkForUpdates?.(true).catch(() => {})}
            onDownload={handleDownloadUpdate}
            onInstall={() => {
              if (previewDirtyRef.current || fileTreeDirtyRef.current) {
                void notify(t('重启并安装更新'), t('请先保存或放弃文件预览中的修改，再重启安装更新。'));
              } else {
                void handleInstallUpdate();
              }
            }}
            onIgnoreVersion={handleIgnoreUpdateVersion}
            onOpenRelease={handleOpenUpdateRelease}
          />
        </Suspense>
      )}
      {workReminderVisible && createPortal(
        <div className="workbench-ui">
          <Modal
            isOpen
            onClose={dismissWorkReminder}
            titleId="work-reminder-title"
            title={t('休息提醒')}
            widthClass="max-w-sm"
            footer={<button type="button" autoFocus onClick={dismissWorkReminder} className="btn-primary">{t('知道了')}</button>}
          >
            <p className="text-ui leading-relaxed text-fg-muted">{workReminderText(workedHours)}</p>
          </Modal>
        </div>,
        document.body,
      )}
      <ConfirmDialog options={confirmOptions} onResolve={resolveConfirm} />
    </div>
  );
};
export default App;

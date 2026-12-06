import React, { useEffect, useMemo } from 'react';
import { ArrowUpCircle, ChevronRight, ChevronsDownUp, ChevronsUpDown, FolderPlus, History, House, LayoutDashboard, MonitorPlay, PanelLeftOpen, Plus, Scissors, Settings } from 'lucide-react';
import { isTaskAlive } from '../taskStatus';
import { Account, CliDef, FolderEntry, GitStatusResult, HistoryEntry, MusicStream, TaskSession, UpdateState, WorkScheduleGreetings } from '../types';
import { folderKey, orderedTasks, RecentFolder, taskFolder } from '../workspaceState';
import { AppLogo } from './AppLogo';
import { MusicPlayer } from './MusicPlayer';
import { HomeGreeting } from './HomeGreeting';
import { t } from '../i18n';
import { sortClisAlphabetically } from '../clis';
import { attentionTasks, describeUpdateBadge, groupTasksByFolder, clampSidebarWidth, SIDEBAR_MAX_WIDTH } from '../sidebarModel';
import { useSidebarResize } from '../hooks/useSidebarResize';
import { useTaskRename } from '../hooks/useTaskRename';
import { useSidebarDrag } from '../hooks/useSidebarDrag';
import { useRecentSection } from '../hooks/useRecentSection';
import { useFolderGitChanges } from '../hooks/useFolderGitChanges';
import { useTaskRuntimeInfo } from '../hooks/useTaskRuntimeInfo';
import { useSidebarMenu } from '../hooks/useSidebarMenu';
import { usePersistentState } from '../hooks/usePersistentState';
import type { SidebarTreeContext } from './sidebar/treeContext';
import type { TaskModel } from '../taskModel';
import type { ReviewOptions } from '../reviewPrompt';
import { SidebarContextMenu } from './sidebar/SidebarContextMenu';
import { CollapsedTaskStrip } from './sidebar/CollapsedTaskStrip';
import { SidebarHeader } from './sidebar/SidebarHeader';
import { FolderSection } from './sidebar/FolderSection';
import { RecentTasks } from './sidebar/RecentTasks';
import { AttentionTasks } from './sidebar/AttentionTasks';
import type { ProjectWorkflow } from '../../../shared/workflows';

export interface SidebarProps {
  isCollapsed: boolean;
  /** 本机已安装、可以新建任务的 CLI */
  clis: CliDef[];
  pinnedCliIds?: readonly string[];
  onToggleCliPin?: (id: string) => void;
  folders: FolderEntry[];
  /** 可见任务（已过滤掉未安装 CLI 的任务），按全局顺序 */
  tasks: TaskSession[];
  accounts?: Account[];
  /** 各文件夹的 Git 分支，键为 folderKey；不在仓库内或尚未读到时缺省 */
  gitBranches?: Record<string, string | null>;
  /** 递增时立即刷新各已展开文件夹的 Git 改动统计（如工作树合并或提交后） */
  gitChangesTick?: number;
  /** 任务行第二行：任务会话里最近一条用户消息；text 为 null 表示新会话，缺省表示尚未读到（仅 Claude / Codex / Kimi 任务显示这一行） */
  summaries?: Record<string, { text: string | null; costUsd?: number; sessionId?: string }>;
  /** 各任务当前的模型和推理等级 */
  taskModels?: Record<string, TaskModel>;
  /** 工作时间段（HH:MM），驱动品牌区按时段切换的提示语 */
  workStartTime?: string;
  workEndTime?: string;
  /** 各时段自定义提示语，空串使用默认提示语 */
  greetingMessages?: Partial<WorkScheduleGreetings>;
  /** 由历史会话归类出的「最近任务」文件夹 */
  recentFolders?: RecentFolder[];
  activeTaskId: string | null;
  /** Dashboard 主视图是否处于激活状态 */
  isDashboardActive?: boolean;
  /** 后台有新结果、尚未切过去查看的任务 */
  unreadTaskIds?: ReadonlySet<string>;
  /** 各任务进入「待我处理」（待查看或等待输入）的时间戳，用于按等待时长排序 */
  attentionSince?: Readonly<Record<string, number>>;
  /** 自定义侧栏宽度（px）；缺省时随 uiScale 使用 w-80 */
  width?: number | null;
  onResizeWidth?: (width: number) => void;
  onResetWidth?: () => void;
  onToggleCollapse?: () => void;
  onToggleAllFolders?: (expand: boolean) => void;
  onClearStoppedTasks?: (folderPath: string) => void;
  onPinRecentFolder?: (folderPath: string) => void;
  onRemoveRecentFolder?: (folderPath: string) => void;
  onAddFolder: () => void;
  onOpenDashboard?: () => void;
  onOpenHome?: () => void;
  /** 打开「运行中」总览（右侧一行两张卡片列出所有存活的终端） */
  onOpenRunning?: () => void;
  /** 「运行中」总览是否正在显示 */
  isRunningActive?: boolean;
  onSelectTask: (taskId: string) => void;
  onToggleFolder: (folderPath: string) => void;
  onOpenFolderTree?: (folderPath: string) => void;
  onOpenProjectScripts?: (folderPath: string) => void;
  onReorderFolder: (sourcePath: string, targetPath: string) => void;
  /** 置顶或取消置顶文件夹 */
  onToggleFolderPin: (folderPath: string) => void;
  /** 文件夹实际的项目类型（手动设置优先，其余自动识别） */
  workflowOf?: (folderPath: string) => ProjectWorkflow;
  /** 文件夹右键「项目类型」 */
  onSetFolderWorkflow?: (folderPath: string, workflow: ProjectWorkflow) => void;
  /** 一键新建：用该 CLI 的默认命令在文件夹里直接启动；accountId 缺省为默认账号 */
  onNewTask: (folderPath: string, cliId: string, accountId?: string) => void;
  /** 打开新建任务弹窗，自定义 CLI、名称、命令与目录 */
  onCustomNewTask?: (folderPath: string, cliId?: string) => void;
  /** 同一文件夹内调整任务顺序 */
  onReorderTask?: (sourceId: string, targetId: string) => void;
  onRestartTask?: (taskId: string) => void;
  onOpenFolder?: (folderPath: string) => void;
  onRemoveFolder?: (folderPath: string) => void;
  onCloseTask: (taskId: string, e: React.MouseEvent) => void;
  /** 工作树任务：合并回原分支或丢弃，完成后关闭任务 */
  onWorktreeAction?: (taskId: string, action: 'merge' | 'discard') => void;
  onRenameTask?: (taskId: string, title: string) => void;
  /** 一键审核：把指定任务当前完成的功能交给另一个 CLI Agent 审核；可复用右键菜单已按需读到的 Git 状态 */
  /** options 来自「自定义审核」弹窗：上下文范围与补充重点 */
  onReviewTask?: (taskId: string, cliId: string, accountId?: string, prefetchedGitStatus?: GitStatusResult | null, options?: ReviewOptions) => void;
  /** 一键交接：在上下文较长时新建一个任务窗口继续推进当前未完成的功能 */
  onHandoffTask?: (taskId: string, cliId: string, accountId?: string, prefetchedGitStatus?: GitStatusResult | null) => void;
  /** 提示词历史：打开任务会话里发过的提示词列表；canOpenPromptHistory 判断该任务的 CLI 是否有可读的会话记录 */
  onOpenPromptHistory?: (taskId: string) => void;
  canOpenPromptHistory?: (task: TaskSession) => boolean;
  onResumeHistory?: (entry: HistoryEntry) => void;
  onOpenHistory?: () => void;
  onOpenSettings?: () => void;
  /** 底栏截图按钮：在 OneAI 窗口内框选区域截图 */
  onStartScreenshot?: () => void;
  /** 应用更新状态与被用户忽略的版本；有可用/下载中/已就绪更新时在版本号旁显示提示徽标 */
  updateState?: UpdateState | null;
  ignoredUpdateVersion?: string;
  onOpenUpdate?: () => void;
  musicDirectory?: string;
  musicStreams?: MusicStream[];
  showMusicPlayer?: boolean;
  /** 传入当前语言，使 React.memo 在切换语言时同步重绘 */
  language?: string;
}

export { SIDEBAR_MAX_WIDTH, SIDEBAR_MIN_WIDTH } from '../sidebarModel';

const NO_STREAMS: MusicStream[] = [];

/** 左侧导航：品牌区（图标、名称、版本、任务状态弧线）、数据面板 / 主页卡片、「项目」分区（文件夹与任务树）、「最近任务」分区、音乐播放器与底栏（设置、截图）；各部分在 ./sidebar/ */
export const Sidebar: React.FC<SidebarProps> = React.memo(({
  isCollapsed,
  clis,
  pinnedCliIds,
  onToggleCliPin,
  folders,
  tasks,
  accounts = [],
  gitBranches = {},
  gitChangesTick = 0,
  summaries = {},
  taskModels = {},
  workStartTime,
  workEndTime,
  greetingMessages,
  recentFolders = [],
  activeTaskId,
  isDashboardActive = false,
  unreadTaskIds,
  attentionSince,
  width,
  onResizeWidth,
  onResetWidth,
  onToggleCollapse,
  onToggleAllFolders,
  onClearStoppedTasks,
  onPinRecentFolder,
  onRemoveRecentFolder,
  onAddFolder,
  onOpenDashboard,
  onOpenHome,
  onOpenRunning,
  isRunningActive = false,
  onSelectTask,
  onToggleFolder,
  onOpenFolderTree,
  onOpenProjectScripts,
  onReorderFolder,
  onToggleFolderPin,
  workflowOf,
  onSetFolderWorkflow,
  onNewTask,
  onCustomNewTask,
  onReorderTask,
  onRestartTask,
  onOpenFolder,
  onRemoveFolder,
  onCloseTask,
  onWorktreeAction,
  onRenameTask,
  onReviewTask,
  onHandoffTask,
  onOpenPromptHistory,
  canOpenPromptHistory,
  onResumeHistory,
  onOpenHistory,
  onOpenSettings,
  onStartScreenshot,
  updateState = null,
  ignoredUpdateVersion = '',
  onOpenUpdate,
  musicDirectory = '',
  musicStreams = NO_STREAMS,
  showMusicPlayer = true,
}) => {
  const { asideRef, resizeHandleRef, startSidebarResize } = useSidebarResize(isCollapsed, width, onResizeWidth);
  const rename = useTaskRename(onRenameTask);
  const drag = useSidebarDrag();
  const recent = useRecentSection();

  // 切换、恢复或快捷键选中任务后，保证当前任务行在侧栏可见区域内（含折叠窄条与刚展开侧栏时）
  const activeTask = tasks.find((task) => task.id === activeTaskId);
  const activeFolderExpanded = Boolean(activeTask && folders.some((folder) => folder.isExpanded && folderKey(folder.path) === folderKey(taskFolder(activeTask))));
  useEffect(() => {
    if (!activeTaskId || (!isCollapsed && !activeFolderExpanded)) return;
    document.querySelector(`[data-task-id="${CSS.escape(activeTaskId)}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [activeTaskId, activeFolderExpanded, isCollapsed]);

  // 与 App 中 Ctrl+数字 的任务顺序一致：按侧栏从上到下，前 9 个带序号；单遍建立文件夹映射，避免渲染中 O(folders × tasks) 重复计算
  const { taskOrder, tasksByFolder } = useMemo(() => groupTasksByFolder(folders, tasks), [folders, tasks]);
  const tasksOf = (folderPath: string) => tasksByFolder.get(folderKey(folderPath)) ?? [];
  const gitChangePathsKey = isCollapsed ? '' : folders
    .filter((folder) => folder.isExpanded && gitBranches[folderKey(folder.path)] != null)
    .map((folder) => folder.path).join('\n');
  const gitChanges = useFolderGitChanges(gitChangePathsKey, gitChangesTick);
  const { worktreeStats, ports } = useTaskRuntimeInfo(tasks, !isCollapsed);
  const openUrl = window.electronAPI?.openExternal ? (url: string) => { void window.electronAPI?.openExternal?.(url); } : undefined;
  const cliMap = useMemo(() => new Map(clis.map((cli) => [cli.id, cli])), [clis]);
  const newTaskClis = useMemo(() => sortClisAlphabetically(clis), [clis]);
  const pinnedCliSet = useMemo(() => new Set(pinnedCliIds), [pinnedCliIds]);
  const folderPlusClis = useMemo(() => [...newTaskClis].sort(
    (a, b) => Number(pinnedCliSet.has(b.id)) - Number(pinnedCliSet.has(a.id)),
  ), [newTaskClis, pinnedCliSet]);
  const accountMap = useMemo(() => new Map(accounts.map((account) => [account.id, account])), [accounts]);
  const cliOf = (task: TaskSession) => cliMap.get(task.groupId);
  const accountOf = (task: TaskSession) => (task.accountId ? accountMap.get(task.accountId) : undefined);

  const allFoldersExpanded = folders.length > 0 && folders.every((folder) => folder.isExpanded);
  const updateBadge = describeUpdateBadge(updateState, ignoredUpdateVersion, Boolean(onOpenUpdate));

  // 右键菜单：新建任务（文件夹「+」）、文件夹行、任务行、最近任务文件夹共用
  const menuCtl = useSidebarMenu();
  const { menu, setMenu, menuTriggerRef, openNewMenu } = menuCtl;

  // 侧栏拖到较窄时：分支徽标只留图标，分区标题的「历史」只留图标，把宽度留给名称
  const isNarrow = Boolean(width && width < 280);
  // 分区标题字号为 13px，略宽一些的侧栏里「历史」也只留图标，避免与「新建项目」挤出标题行
  const compactHistory = Boolean(width && width < 300);
  const attention = useMemo(
    () => attentionTasks(orderedTasks(folders, tasks), unreadTaskIds, isDashboardActive ? null : activeTaskId, attentionSince),
    [folders, tasks, unreadTaskIds, isDashboardActive, activeTaskId, attentionSince],
  );

  // 「项目」分区整体收起，与「最近任务」一样记在本机
  const [projectsCollapsed, setProjectsCollapsed] = usePersistentState('oneai_projects_collapsed', (raw) => raw === 'true');

  // 折叠窄条点文件夹：展开该文件夹与侧栏，渲染后滚动到它
  const revealFolder = onToggleCollapse ? (folderPath: string) => {
    const key = folderKey(folderPath);
    if (folders.some((folder) => folderKey(folder.path) === key && !folder.isExpanded)) onToggleFolder(folderPath);
    setProjectsCollapsed(false);
    onToggleCollapse();
    requestAnimationFrame(() => requestAnimationFrame(() => {
      document.querySelector(`[data-folder-key="${CSS.escape(key)}"]`)?.scrollIntoView({ block: 'nearest' });
    }));
  } : undefined;

  const treeCtx: SidebarTreeContext = {
    folders, isDashboardActive, activeTaskId, unreadTaskIds, summaries, taskModels, taskOrder, gitBranches, gitChanges,
    worktreeStats, ports, onOpenUrl: openUrl,
    cliOf, accountOf, rename, drag, menu, setMenu, menuTriggerRef, openNewMenu,
    onSelectTask, onCloseTask, onRenameTask, onReorderTask, onReorderFolder, onToggleFolderPin, onToggleFolder, onOpenFolderTree, onOpenProjectScripts, workflowOf,
    onRevealFolder: revealFolder, compactBranches: isNarrow,
  };
  const contextMenu = (
    <SidebarContextMenu
      menuCtl={menuCtl}
      summaries={summaries}
      folders={folders}
      tasks={tasks}
      isCollapsed={isCollapsed}
      accounts={accounts}
      newTaskClis={newTaskClis}
      folderPlusClis={folderPlusClis}
      pinnedCliSet={pinnedCliSet}
      gitBranches={gitBranches}
      tasksOf={tasksOf}
      setEditing={rename.setEditing}
      onNewTask={onNewTask}
      onCustomNewTask={onCustomNewTask}
      onToggleCliPin={onToggleCliPin}
      onOpenFolder={onOpenFolder}
      onClearStoppedTasks={onClearStoppedTasks}
      onRemoveFolder={onRemoveFolder}
      onPinRecentFolder={onPinRecentFolder}
      onRemoveRecentFolder={onRemoveRecentFolder}
      onReviewTask={onReviewTask}
      onHandoffTask={onHandoffTask}
      onOpenPromptHistory={onOpenPromptHistory}
      canOpenPromptHistory={canOpenPromptHistory}
      onRestartTask={onRestartTask}
      onCloseTask={onCloseTask}
      onWorktreeAction={onWorktreeAction}
      onRenameTask={onRenameTask}
      onToggleFolderPin={onToggleFolderPin}
      workflowOf={workflowOf}
      onSetFolderWorkflow={onSetFolderWorkflow}
    />
  );

  const isHomeActive = !isDashboardActive && !isRunningActive && activeTaskId === null;
  // 「运行中」入口：数字是存活（启动中 / 运行中 / 空闲 / 等待输入）的终端数，与总览里的卡片数一致
  const aliveCount = useMemo(() => tasks.filter((task) => isTaskAlive(task.status)).length, [tasks]);
  const runningLabel = t('运行中的终端（{n}）', { n: aliveCount });
  const runningButton = onOpenRunning && (
    <button
      type="button"
      data-running-nav
      data-alive={aliveCount > 0 ? 'true' : undefined}
      onClick={onOpenRunning}
      aria-current={isRunningActive ? 'page' : undefined}
      aria-label={runningLabel}
      title={runningLabel}
      className={isCollapsed
        ? `relative flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors ${isRunningActive ? 'bg-selected text-accent' : 'text-fg-muted hover:bg-hover/80 hover:text-fg'}`
        : `sidebar-nav-card relative ${aliveCount > 0 ? 'pr-5' : ''} ${isRunningActive ? 'sidebar-nav-card-active' : ''}`}
    >
      <MonitorPlay size={isCollapsed ? 16 : 15} className={isCollapsed ? undefined : 'shrink-0 text-accent'} aria-hidden="true" />
      {!isCollapsed && <span data-running-label className={`min-w-0 truncate ${aliveCount > 0 ? 'text-success' : ''}`}>{t('会话面板')}</span>}
      {aliveCount > 0 && (isCollapsed
        ? <span data-running-count className="sidebar-running-pill absolute right-0.5 top-0.5 min-w-[0.875rem] rounded-full bg-success/90 px-0.5 text-center text-[9px] font-semibold leading-[0.875rem] text-canvas tabular-nums" aria-hidden="true">{aliveCount}</span>
        : <span data-running-count className="sidebar-running-pill absolute right-1 top-1 min-w-[1rem] rounded-full bg-success px-[3px] text-center text-[9.5px] font-semibold leading-4 text-canvas tabular-nums" aria-hidden="true">{aliveCount}</span>)}
    </button>
  );
  const homeButton = onOpenHome && (
    <button
      type="button"
      data-home-nav
      onClick={onOpenHome}
      aria-current={isHomeActive ? 'page' : undefined}
      aria-label={t('主页')}
      title={t('主页')}
      // 与数据面板卡片一致：处于主页时用选中态
      className={isCollapsed
        ? `relative flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors ${isHomeActive ? 'bg-selected text-accent' : 'text-fg-muted hover:bg-hover/80 hover:text-fg'}`
        : `sidebar-nav-card ${isHomeActive ? 'sidebar-nav-card-active' : ''}`}
    >
      <House size={isCollapsed ? 16 : 15} className={isCollapsed ? undefined : 'shrink-0 text-accent'} aria-hidden="true" />
      {!isCollapsed && <span className="min-w-0 truncate">{t('主页')}</span>}
    </button>
  );

  // 折叠后保留窄条：每个文件夹一个按钮（点击新建任务）及其下的任务序号按钮（带品牌标与状态点，支持切换、右键菜单与中键关闭），底部保留添加文件夹、设置与展开入口
  if (isCollapsed) {
    return (
      <aside ref={asideRef} id="oneai-sidebar" aria-label={t('任务列表（已折叠）')} className="glass-surface flex h-full w-12 shrink-0 select-none flex-col items-center border-r border-line/70">
        <div data-sidebar-rail className="window-drag flex h-11 w-full shrink-0 items-center justify-center">
          <div className="sidebar-brand-emblem" aria-hidden="true">
            <AppLogo size={20} />
          </div>
        </div>

        {(onOpenDashboard || onOpenHome || onOpenRunning) && (
          <div data-sidebar-rail className="flex w-full shrink-0 flex-col items-center gap-1 pb-1.5">
            {onOpenDashboard && <button
              type="button"
              data-dashboard-nav
              onClick={onOpenDashboard}
              aria-current={isDashboardActive ? 'page' : undefined}
              title={t('数据面板 (Ctrl+Shift+D)')}
              aria-label={t('数据面板')}
              className={`relative flex h-9 w-9 items-center justify-center rounded-lg transition-all duration-150 ${
                isDashboardActive ? 'bg-selected text-accent' : 'text-fg-subtle hover:bg-hover/80 hover:text-fg'
              }`}
            >
              <LayoutDashboard size={16} />
            </button>}
            {runningButton}
            {homeButton}
          </div>
        )}

        <CollapsedTaskStrip ctx={treeCtx} tasksOf={tasksOf} />


        <div data-sidebar-rail className="flex w-full shrink-0 flex-col items-center gap-1 py-2">
          {updateBadge.show && onOpenUpdate && (
            <button
              type="button"
              data-update-badge
              onClick={onOpenUpdate}
              className="icon-btn relative h-8 w-8 text-accent"
              title={updateBadge.title}
              aria-label={updateBadge.title}
            >
              <ArrowUpCircle size={15} />
              <span className={`absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full ${updateState?.phase === 'downloaded' ? 'bg-success' : 'bg-accent'}`} aria-hidden="true" />
            </button>
          )}
          <button type="button" onClick={onAddFolder} className="icon-btn h-8 w-8" title={t('新建项目')} aria-label={t('新建项目')}>
            <FolderPlus size={15} className="text-accent" />
          </button>
          <button type="button" onClick={onOpenSettings} data-sidebar-settings className="icon-btn h-8 w-8" title={t('设置 (Ctrl+,)')} aria-label={t('设置')}>
            <Settings size={15} />
          </button>
          {onStartScreenshot && (
            <button type="button" onClick={onStartScreenshot} data-sidebar-screenshot className="icon-btn h-8 w-8" title={t('区域截图')} aria-label={t('截图')}>
              <Scissors size={15} />
            </button>
          )}
          {onToggleCollapse && (
            <button type="button" onClick={onToggleCollapse} className="icon-btn h-8 w-8" title={`${t('展开左侧导航栏')} (Ctrl+Shift+B)`} aria-label={t('展开左侧导航栏')}>
              <PanelLeftOpen size={15} />
            </button>
          )}
        </div>
        {contextMenu}
        {/* 与展开状态使用同一个 key：两种状态的根都是同一个 aside，React 会复用这个播放器实例，折叠时只隐藏、播放不中断 */}
        {showMusicPlayer && <MusicPlayer key="music-player" directory={musicDirectory} streams={musicStreams} hidden />}
      </aside>
    );
  }

  return (
    <aside ref={asideRef} id="oneai-sidebar" style={width ? { width } : undefined} className={`glass-surface relative flex ${width ? '' : 'w-80'} border-r border-line/70 flex-col h-full select-none shrink-0 text-fg-muted`}>
      <SidebarHeader updateState={updateState} updateBadge={updateBadge} onOpenUpdate={onOpenUpdate}
        greeting={<HomeGreeting workStartTime={workStartTime} workEndTime={workEndTime} greetingMessages={greetingMessages} />} />

      {/* 入口卡片一行排开：数据面板、运行中与主页；设置在底栏 */}
      <div className={`sidebar-nav-cards grid shrink-0 gap-1.5 px-2.5 pb-2 pt-1 ${[onOpenDashboard, onOpenRunning, onOpenHome].filter(Boolean).length >= 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
          {onOpenDashboard && <button
            type="button"
            data-dashboard-nav
            onClick={onOpenDashboard}
            aria-current={isDashboardActive ? 'page' : undefined}
            title={t('数据面板 (Ctrl+Shift+D)')}
            className={`sidebar-nav-card ${isDashboardActive ? 'sidebar-nav-card-active' : ''}`}
          >
            <LayoutDashboard size={15} className="shrink-0 text-accent" aria-hidden="true" />
            <span className="min-w-0 truncate">{t('数据面板')}</span>
          </button>}
          {runningButton}
          {homeButton}
      </div>

      {/* 文件夹与任务树 */}
      <div data-sidebar-scroll className="flex-1 overflow-y-auto px-2 pb-3">
        <AttentionTasks tasks={attention} unreadTaskIds={unreadTaskIds} waitingSince={attentionSince} cliOf={cliOf} onSelectTask={onSelectTask} />
        {/* 「项目」分区标题：项目数、全部展开 / 折叠、历史会话与新建项目 */}
        <div data-sidebar-projects className="sidebar-section-head pr-0">
          <button
            type="button"
            data-sidebar-projects-toggle
            onClick={() => setProjectsCollapsed((prev) => !prev)}
            aria-expanded={!projectsCollapsed}
            title={projectsCollapsed ? t('展开项目') : t('收起项目')}
            aria-label={projectsCollapsed ? t('展开项目') : t('收起项目')}
            className="flex min-w-0 shrink-0 items-center gap-1 rounded-md px-0.5 hover:text-fg"
          >
            <ChevronRight size={13} className={`shrink-0 transition-transform ${projectsCollapsed ? '' : 'rotate-90'}`} aria-hidden="true" />
            <span data-sidebar-projects-title className="min-w-0 truncate">{t('项目（{n}）', { n: folders.length })}</span>
          </button>
          <span className="sidebar-section-rule" aria-hidden="true" />
          <span className="flex shrink-0 items-center gap-0.5">
            {folders.length > 0 && onToggleAllFolders && !projectsCollapsed && (
              <button
                type="button"
                onClick={() => onToggleAllFolders(!allFoldersExpanded)}
                className="sidebar-section-btn w-6"
                title={allFoldersExpanded ? t('折叠所有文件夹') : t('展开所有文件夹')}
                aria-label={allFoldersExpanded ? t('折叠所有文件夹') : t('展开所有文件夹')}
              >
                {allFoldersExpanded ? <ChevronsDownUp size={14} /> : <ChevronsUpDown size={14} />}
              </button>
            )}
            {onOpenHistory && (
              <button
                type="button"
                data-sidebar-history
                onClick={onOpenHistory}
                aria-label={t('查看历史会话')}
                title={t('查看所有 CLI 的历史会话 (Ctrl+Shift+H)')}
                className="sidebar-section-btn gap-1 px-1.5"
              >
                <History size={14} aria-hidden="true" />
                {!compactHistory && <span>{t('历史')}</span>}
              </button>
            )}
            <button
              type="button"
              data-sidebar-new-project
              onClick={onAddFolder}
              aria-label={t('新建项目')}
              title={t('创建新项目或打开已有文件夹加入侧栏；不会结束已在运行的终端')}
              className={`sidebar-section-btn gap-1 ${isNarrow ? 'w-7' : 'px-1.5'}`}
            >
              <Plus size={15} aria-hidden="true" />
              {!isNarrow && <span>{t('新建项目')}</span>}
            </button>
          </span>
        </div>

        {!projectsCollapsed && folders.length === 0 && (
          <div className="px-2 py-3">
            <p className="text-xs leading-relaxed text-fg-faint">{t('还没有项目。点击下方「新建项目」，再在项目里新建任务。')}</p>
            <button
              type="button"
              onClick={onAddFolder}
              className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-line-strong py-2 text-xs font-medium text-fg-muted transition-colors hover:border-accent hover:bg-hover hover:text-accent"
            >
              <FolderPlus size={14} className="text-accent" />
              <span>{t('新建项目')}</span>
            </button>
          </div>
        )}

        {!projectsCollapsed && <div className="space-y-2">
          {folders.map((folder) => (
            <FolderSection
              key={folderKey(folder.path)}
              folder={folder}
              folderTasks={tasksOf(folder.path)}
              ctx={treeCtx}
            />
          ))}
        </div>}

        <RecentTasks
          recentFolders={recentFolders}
          gitBranches={gitBranches}
          recent={recent}
          menuTriggerRef={menuTriggerRef}
          setMenu={setMenu}
          onOpenHistory={onOpenHistory}
          onResumeHistory={onResumeHistory}
        />
      </div>

      {showMusicPlayer && <MusicPlayer key="music-player" directory={musicDirectory} streams={musicStreams} />}
      {/* 底栏：轻玻璃工具坞，左侧区域截图、右侧设置，收口侧栏底部重心 */}
      <div data-sidebar-footer className="shrink-0 px-2.5 pb-2.5 pt-2">
        <div className="sidebar-footer-dock flex items-center gap-1 rounded-xl p-1">
          {onStartScreenshot && (
            <button type="button" onClick={onStartScreenshot} data-sidebar-screenshot className="sidebar-footer-btn" title={t('区域截图')}>
              <Scissors size={15} className="shrink-0 text-accent" aria-hidden="true" />
              <span className="min-w-0 truncate">{t('截图')}</span>
            </button>
          )}
          {onStartScreenshot && <span className="sidebar-footer-divider" aria-hidden="true" />}
          <button type="button" onClick={onOpenSettings} data-sidebar-settings className="sidebar-footer-btn" title={t('设置 (Ctrl+,)')}>
            <Settings size={15} className="shrink-0 text-accent" aria-hidden="true" />
            <span className="min-w-0 truncate">{t('设置')}</span>
          </button>
        </div>
      </div>
      {contextMenu}
      {onResizeWidth && (
        <div
          ref={resizeHandleRef}
          role="separator"
          tabIndex={0}
          aria-orientation="vertical"
          aria-label={t('调整侧栏宽度')}
          aria-valuemin={240}
          aria-valuemax={SIDEBAR_MAX_WIDTH}
          title={t('拖动或按左右方向键调整侧栏宽度，双击或按 Enter 恢复默认')}
          onMouseDown={startSidebarResize}
          onDoubleClick={() => onResetWidth?.()}
          onKeyDown={(e) => {
            if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
            if (e.key === 'Enter') {
              e.preventDefault();
              onResetWidth?.();
            } else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && asideRef.current) {
              e.preventDefault();
              const step = e.key === 'ArrowLeft' ? -16 : 16;
              onResizeWidth(clampSidebarWidth(asideRef.current.getBoundingClientRect().width + step));
            }
          }}
          className="absolute -right-1 top-0 z-20 h-full w-2 cursor-col-resize transition-colors hover:bg-accent/35 focus-visible:bg-accent/50 active:bg-accent/50"
        />
      )}
    </aside>
  );
});

Sidebar.displayName = 'Sidebar';

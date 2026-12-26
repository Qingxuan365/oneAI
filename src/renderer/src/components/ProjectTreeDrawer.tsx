import { CreativeTools } from './CreativeTools';
import { GitBrowser } from './GitBrowser';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, ChevronsDownUp, FolderOpen, FolderTree, GitBranch, GitCommitHorizontal, GitMerge, Maximize2, Minimize2, RefreshCw, Search, X } from 'lucide-react';
import { FilePreviewPanel, type PreviewGitGuard } from './FilePreviewPanel';
import type { ReviewTargets } from './AnnotationPanel';
import type { ProjectWorkflow } from '../../../shared/workflows';
import type { TerminalPrompt } from '../previewSelection';
import { DRAWER_WIDTH_CLASS, Modal } from './Modal';
import { folderKey, folderName } from '../workspaceState';
import { relativeToCwd } from '../previewSelection';
import { t } from '../i18n';
import type { ProjectFileMatch } from '../../../shared/types';
import { buildFlatRows, opensInSplitView, type ContextMenuState, type FlatRow } from '../projectTreeModel';
import { useProjectTreeCache } from '../hooks/useProjectTreeCache';
import { useProjectGit } from '../hooks/useProjectGit';
import { useProjectSearch, type ProjectSearchScope } from '../hooks/useProjectSearch';
import { useTreeFeedback } from '../hooks/useTreeFeedback';
import { getTreeItemButtons } from './projectTree/treeDom';
import { TreeSearchResults } from './projectTree/TreeSearchResults';
import { TreeRows } from './projectTree/TreeRows';
import { ImageGrid } from './ImageGrid';
import { TreeContextMenu } from './projectTree/TreeContextMenu';
import { FileWorkspace } from './projectTree/FileWorkspace';
import { EntryNameDialog } from './projectTree/EntryNameDialog';
import { ConfirmDialog } from './ConfirmDialog';
import { useConfirmDialog } from '../hooks/useConfirmDialog';
import { isSameOrInside, useTreeEntryOps } from '../hooks/useTreeEntryOps';
import { useTreePaneResize } from '../hooks/useTreePaneResize';
import { PREVIEW_PANE_MIN_WIDTH, TREE_PANE_MAX_WIDTH, TREE_PANE_MIN_WIDTH } from '../projectTreeModel';

interface ProjectTreeDrawerProps {
  gitGuardRef?: React.RefObject<PreviewGitGuard>;
  beforeBranchSwitch?: (root: string) => Promise<boolean>;
  onDirtyChange?: (dirty: boolean) => void;
  minimap?: boolean;
  previewBackgroundColor?: string;
  isOpen: boolean;
  onClose: () => void;
  rootPath: string;
  gitBranch?: string | null;
  onGitBranchChanged?: (dir: string, branch: string) => void;
  onOpenGitCommit?: () => void;
  onOpenGitConflicts?: () => void;
  activePreviewPath?: string | null;
  hasActiveTerminal: boolean;
  onPreviewFile: (cwd: string, filePath: string) => void;
  /** 返回 false 表示没有插入成功（例如当前任务已停止），目录树改为提示失败 */
  onInsertPath?: (relPath: string) => boolean | void | Promise<boolean | void>;
  /** 最大化时内嵌的文件预览把选中内容 / 时间点发给当前任务 */
  workflowOf?: (cwd: string) => ProjectWorkflow;
  reviewTargetsFor?: (cwd: string) => ReviewTargets;
  onSendPrompt?: (prompt: TerminalPrompt) => boolean | Promise<boolean>;
  onRevealInExplorer?: (targetPath: string) => void;
  /** 传入当前语言，使 React.memo 在切换语言时同步重绘 */
  language?: string;
  /** 每次递增都直接以最大化（嵌入主区域三栏视图）展示，用于从侧栏文件夹打开 */
  maximizeRequest?: number;
  /** 最大化嵌入状态变化时通知外层，用于切换右侧 CLI 交互面板 */
  onMaximizedChange?: (maximized: boolean) => void;
  /** 最大化模式下从外部（如终端链接）触发打开或定位的文件 */
  externalPreview?: { cwd: string; path: string; line?: number; openedAt: number } | null;
  /** 最大化模式下当前中栏打开的文件变化时通知外层 */
  onEditorFileChange?: (file: { cwd: string; path: string; line?: number; openedAt: number } | null) => void;
  /** 同步中栏文件预览的未保存草稿状态 */
  onActiveContentChange?: (info: { cwd: string; path: string; dirty: boolean; unsavedContent?: string }) => void;
  /** 请求在文件树中展开并定位高亮指定文件 */
  revealRequest?: { cwd: string; path: string; seq: number } | null;
}

/** 项目目录树抽屉：组合目录缓存、Git、搜索与反馈 hooks；行、搜索结果与右键菜单在 ./projectTree/ */
export const ProjectTreeDrawer: React.FC<ProjectTreeDrawerProps> = React.memo(({
  isOpen,
  gitGuardRef, beforeBranchSwitch, onDirtyChange,
  onClose,
  rootPath,
  gitBranch,
  onGitBranchChanged,
  onOpenGitCommit,
  onOpenGitConflicts,
  activePreviewPath,
  hasActiveTerminal,
  onPreviewFile,
  onInsertPath,
  onSendPrompt,
  workflowOf,
  reviewTargetsFor,
  onRevealInExplorer,
  language,
  minimap,
  previewBackgroundColor,
  maximizeRequest = 0,
  onMaximizedChange,
  externalPreview,
  onEditorFileChange,
  onActiveContentChange,
  revealRequest,
}) => {
  const [maximized, setMaximized] = useState(maximizeRequest > 0);
  useEffect(() => { if (maximizeRequest > 0) setMaximized(true); }, [maximizeRequest]);
  const isEmbedded = isOpen && maximized;
  useLayoutEffect(() => {
    onMaximizedChange?.(isEmbedded);
  }, [isEmbedded, onMaximizedChange]);
  useLayoutEffect(() => () => { onMaximizedChange?.(false); }, [onMaximizedChange]);
  const [editorPath, setEditorPath] = useState<string | null>(null);
  const [editorLine, setEditorLine] = useState<number | undefined>(undefined);
  const [editorOpenedAt, setEditorOpenedAt] = useState<number>(0);
  const editorCwdRef = useRef(rootPath);
  const [imageGrid, setImageGrid] = useState<{ root: string; relative: string } | null>(null);
  const [editorDirty, setEditorDirty] = useState(false);
  useLayoutEffect(() => { onDirtyChange?.(editorDirty); }, [editorDirty, onDirtyChange]);
  useEffect(() => { if (!editorDirty) setEditorPath(null); }, [rootPath]);
  useEffect(() => {
    onEditorFileChange?.(isEmbedded && editorPath ? { cwd: editorCwdRef.current, path: editorPath, line: editorLine, openedAt: editorOpenedAt } : null);
  }, [isEmbedded, editorPath, editorLine, editorOpenedAt, onEditorFileChange]);
  const previewFile = (cwd: string, target: string, line?: number, openedAt = Date.now()) => {
    // 音视频素材常要连续切换对比，PDF、表格、幻灯片需要较大版面：直接展开为左侧目录树、右侧预览的分栏，不收起目录树
    if (maximized || opensInSplitView(target)) {
      if (!editorDirty) { editorCwdRef.current = cwd; setEditorPath(target); setEditorLine(line); setEditorOpenedAt(openedAt); setMaximized(true); }
    }
    else { onPreviewFile(cwd, target); onClose(); }
  };
  const treeRef = useRef<HTMLDivElement>(null);
  const filterInputRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const [filter, setFilter] = useState('');
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  // 搜索范围：只筛选已展开的目录，或搜索整个项目（主进程遍历，跳过依赖与构建目录）
  const [searchScope, setSearchScope] = useState<ProjectSearchScope>('expanded');
  const tree = useProjectTreeCache(isOpen, rootPath);
  const { version, refreshing, projKey, projectCache, expanded, dirs, rootState, refreshAll, toggleFolder } = tree;
  const refreshTree = useCallback((root: string) => refreshAll(root, false), [refreshAll]);
  const localGuard = useRef<PreviewGitGuard>(null);
  const editorGuard = gitGuardRef ?? localGuard;
  const git = useProjectGit({ isOpen, rootPath, gitBranch, refreshTree,
    beforeSwitch: async () => {
      if (editorGuard.current && !await editorGuard.current.prepare()) return false;
      return beforeBranchSwitch ? beforeBranchSwitch(rootPath) : true;
    },
    onGitBranchChanged: (dir, branch) => {
      const editor = editorGuard.current;
      if (editor && !editor.dirty && folderKey(editor.cwd) === folderKey(dir)) editor.close();
      onGitBranchChanged?.(dir, branch);
    },
  });
  const { gitBranches, gitSwitchError, switchingGitBranch, gitChangeCount, gitMarks, refreshGitChangeCount, handleSwitchGitBranch } = git;
  const { feedback, copyText, copyFile, handleInsert, statusText, statusOk, statusErr } = useTreeFeedback(rootPath, onInsertPath);
  const [gitView, setGitView] = useState(false);
  const workflow = workflowOf?.(rootPath);
  const creative = maximized && (workflow === 'video' || workflow === 'writing');
  const [collection, setCollection] = useState('');
  const [focusPreview, setFocusPreview] = useState(false);
  const focused = creative && editorPath && focusPreview;
  useEffect(() => {
    setCollection('');
    setFocusPreview(false);
  }, [rootPath, workflow, isOpen]);
  useEffect(() => { if (!editorPath) setFocusPreview(false); }, [editorPath]);
  const shortcuts = workflow === 'video'
    ? [['script.md', t('分镜稿')], ['edit-brief.md', t('剪辑简报')], ['assets', t('创作素材')], ['out', t('输出目录')]]
    : [['ideas.md', t('选题本')], ['drafts', t('草稿箱')], ['final', t('定稿目录')], ['assets', t('创作素材')]];
  const links = shortcuts.flatMap(([name, label]) => {
    const entry = rootState?.entries.find(item => item.name.toLowerCase() === name && item.isDir === !name.endsWith('.md'));
    return entry ? [{ entry, label }] : [];
  });
  const selected = links.find(({ entry }) => entry.relPath === collection);
  const listing = selected ? dirs.get(collection) : rootState;
  useEffect(() => { setGitView(false); }, [rootPath, isOpen, externalPreview?.openedAt]);
  const treePane = useTreePaneResize();
  const { confirmOptions, askConfirm, resolveConfirm, notify } = useConfirmDialog();
  // 右键新建 / 重命名 / 删除：完成后刷新目录树，新建的文件直接打开；被改名或删除的文件若正在编辑，同步编辑面板
  const entryOps = useTreeEntryOps({
    rootPath,
    askConfirm,
    notify,
    editorPath,
    editorDirty,
    onChanged: async (result, change) => {
      if (change.removed && editorPath && isSameOrInside(change.removed, editorPath)) {
        setEditorPath(change.mode === 'rename' && result.kind === 'file' ? result.fullPath : null);
      }
      if (change.mode !== 'delete') await tree.expandTo(result.relPath, false);
      await tree.refreshAll(rootPath, true);
      if (change.mode === 'create' && result.kind === 'file') previewFile(rootPath, result.fullPath);
    },
  });
  const canEditEntries = Boolean(window.electronAPI?.createProjectEntry);

  useEffect(() => {
    if (!isOpen) setContextMenu(null);
  }, [isOpen]);

  useEffect(() => {
    setFilter('');
    setContextMenu(null);
  }, [rootPath]);

  useEffect(() => {
    if (!contextMenu) return;
    const onMouseDown = (e: MouseEvent) => {
      if (menuRef.current && menuRef.current.contains(e.target as Node)) return;
      setContextMenu(null);
    };
    document.addEventListener('mousedown', onMouseDown);
    return () => document.removeEventListener('mousedown', onMouseDown);
  }, [contextMenu]);

  const collapseAll = useCallback(() => {
    tree.collapseAll();
    setContextMenu(null);
  }, [tree.collapseAll]);

  const flatRows = useMemo(
    (): FlatRow[] => buildFlatRows(dirs, expanded, searchScope === 'expanded' ? filter.trim().toLowerCase() : ''),
    // version 代表缓存内容的变化（缓存对象本身原地修改）
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [version, dirs, expanded, filter, searchScope, projKey, projectCache, rootState],
  );

  const searchQuery = filter.trim();
  const projectSearching = searchScope === 'project' && Boolean(searchQuery);
  const projectSearch = useProjectSearch(isOpen, rootPath, searchScope, searchQuery);

  const pendingRevealRelRef = useRef<string | null>(null);
  const [revealTick, setRevealTick] = useState(0);
  const revealHighlightTimerRef = useRef<number>();
  useEffect(() => () => window.clearTimeout(revealHighlightTimerRef.current), []);

  useEffect(() => {
    const relPath = pendingRevealRelRef.current;
    if (!relPath || projectSearching) return;
    const row = treeRef.current?.querySelector<HTMLElement>(`[data-tree-path="${CSS.escape(relPath)}"]`);
    if (!row) return;
    pendingRevealRelRef.current = null;
    row.scrollIntoView({ block: 'center' });
    treeRef.current?.querySelectorAll('[data-tree-revealed]').forEach((el) => el.removeAttribute('data-tree-revealed'));
    row.setAttribute('data-tree-revealed', 'true');
    window.clearTimeout(revealHighlightTimerRef.current);
    revealHighlightTimerRef.current = window.setTimeout(() => {
      row.removeAttribute('data-tree-revealed');
    }, 1400);
  }, [flatRows, projectSearching, revealTick]);

  /** 在目录树中展开上级目录并滚动高亮指定路径 */
  const revealPathInTree = useCallback(async (targetCwd: string, targetPath: string) => {
    setFocusPreview(false);
    if (!targetPath) return;
    const baseCwd = folderKey(targetCwd) === folderKey(rootPath) ? rootPath : targetCwd;
    const relPath = relativeToCwd(targetPath, baseCwd);
    if (!relPath || /^([a-z]:[\\/]|\/|\.\.(?:[\\/]|$))/i.test(relPath)) return;
    setFilter('');
    if (searchScope === 'project') setSearchScope('expanded');
    pendingRevealRelRef.current = relPath;
    await tree.expandTo(relPath, false);
    setRevealTick((tick) => tick + 1);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rootPath, searchScope, tree.expandTo]);

  useEffect(() => {
    if (!isOpen || !externalPreview || !maximized || editorDirty) return;
    editorCwdRef.current = externalPreview.cwd;
    setEditorPath(externalPreview.path);
    setEditorLine(externalPreview.line);
    setEditorOpenedAt(externalPreview.openedAt);
    void revealPathInTree(externalPreview.cwd, externalPreview.path);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalPreview?.openedAt, externalPreview?.path, externalPreview?.line, externalPreview?.cwd, isOpen, maximized, rootPath]);

  useEffect(() => {
    if (!isOpen || !revealRequest) return;
    if (folderKey(revealRequest.cwd) !== folderKey(rootPath)) return;
    void revealPathInTree(revealRequest.cwd, revealRequest.path);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revealRequest?.seq, isOpen, rootPath]);

  /** 在目录树中定位搜索结果：展开所有上级目录、清空搜索并滚动到该行；文件同时打开预览 */
  const revealMatch = useCallback(async (match: ProjectFileMatch) => {
    setFilter('');
    await tree.expandTo(match.relPath, match.isDir);
    if (!match.isDir) previewFile(rootPath, match.fullPath);
    window.requestAnimationFrame(() => {
      const row = treeRef.current?.querySelector<HTMLElement>(`[data-tree-path="${CSS.escape(match.relPath)}"]`);
      row?.scrollIntoView({ block: 'center' });
      row?.querySelector<HTMLButtonElement>('button[role="treeitem"]')?.focus();
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tree.expandTo, rootPath]);

  const handleTreeItemKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    row: Extract<FlatRow, { kind: 'entry' }>,
  ) => {
    const buttons = getTreeItemButtons(treeRef.current);
    const index = buttons.indexOf(e.currentTarget);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (index >= 0 && index + 1 < buttons.length) buttons[index + 1].focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (index > 0) buttons[index - 1].focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      buttons[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      buttons[buttons.length - 1]?.focus();
    } else if (e.key === 'ArrowRight' && row.entry.isDir) {
      e.preventDefault();
      if (!row.isExpanded) {
        toggleFolder(row.entry.relPath);
      } else if (index >= 0 && index + 1 < buttons.length) {
        buttons[index + 1].focus();
      }
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      if (row.entry.isDir && row.isExpanded) {
        toggleFolder(row.entry.relPath);
      } else if (row.parentPath) {
        const parentRow = treeRef.current?.querySelector<HTMLButtonElement>(
          `[data-tree-path="${CSS.escape(row.parentPath)}"] button[role="treeitem"]`,
        );
        parentRow?.focus();
      }
    }
  };

  const handleDrawerClose = useCallback(() => {
    if (contextMenu) setContextMenu(null);
    else if (!editorDirty) onClose();
  }, [contextMenu, onClose, editorDirty]);

  const titleLabel = folderName(rootPath) || rootPath;
  const isInitialLoading = Boolean(rootState?.loading && rootState.entries.length === 0);
  const selectedPath = maximized ? editorPath : activePreviewPath;
  const activeKey = selectedPath ? folderKey(selectedPath) : '';
  const branchOptions = gitBranches?.root === rootPath ? gitBranches.result : null;
  const branchValue = branchOptions?.ok ? branchOptions.currentBranch ?? '' : '';
  const branchError = gitSwitchError?.root === rootPath
    ? [gitSwitchError.switched ? t('Git 分支已切换，后续操作出现错误') : t('无法切换 Git 分支'), gitSwitchError.message].filter(Boolean)
    : branchOptions && !branchOptions.ok
      ? [t('无法读取本地 Git 分支'), branchOptions.error].filter(Boolean)
      : null;


  // 最大化：嵌入主区域终端位置（终端保活在下层），顶栏与状态栏保持可见，不再以弹框覆盖
  const slot = isOpen && maximized ? document.getElementById('workspace-file-slot') : null;
  const body = (
    <>
      {creative && !(gitBranch && gitView) && (
        <nav data-creative-workspace={workflow} aria-label={t('创作工作区')} className="flex shrink-0 flex-wrap items-center gap-1 border-b border-line bg-surface px-3 py-2 text-xs">
          <strong className="mr-2 text-accent">{workflow === 'video' ? t('视频创作') : t('写作')}</strong>
          {links.map(({ entry, label }) => (
            <button key={entry.relPath} data-creative-link={entry.relPath} disabled={editorDirty}
              title={editorDirty ? t('请先保存或放弃当前修改') : entry.fullPath}
              aria-pressed={entry.isDir ? !editorPath && collection === entry.relPath : editorPath === entry.fullPath}
              className="rounded-md px-2 py-1.5 hover:bg-selected aria-pressed:bg-selected aria-pressed:text-accent disabled:opacity-50"
              onClick={() => {
                setFocusPreview(false);
                if (entry.isDir) {
                  setCollection(entry.relPath);
                  setEditorPath(null);
                  setFilter('');
                  void tree.expandTo(entry.relPath, true);
                } else previewFile(rootPath, entry.fullPath);
              }}>{label}</button>
          ))}
          <CreativeTools key={rootPath + workflow} cwd={rootPath} video={workflow === 'video'} send={onSendPrompt} />
          {editorPath && <button data-creative-focus className="btn-secondary ml-auto" aria-pressed={focusPreview}
            onClick={() => setFocusPreview(value => !value)}>{focused ? t('显示文件树') : t('专注预览')}</button>}
        </nav>
      )}
      {maximized && gitBranch && window.electronAPI?.browseGit && (
        <div className="flex shrink-0 items-center gap-1 border-b border-line bg-surface px-2 py-1 text-xs">
          <button className={gitView ? 'btn-secondary' : 'btn-primary'} onClick={() => setGitView(false)}>{t('文件')}</button>
          <button data-git-tab className={gitView ? 'btn-primary' : 'btn-secondary'} onClick={() => setGitView(true)}>Git {gitChangeCount?.root === rootPath ? gitChangeCount.count : ''}</button>
        </div>
      )}
      {maximized && gitBranch && gitView && <GitBrowser key={rootPath} dir={rootPath} branches={branchOptions?.ok ? branchOptions.branches : []} send={onSendPrompt} refresh={() => refreshGitChangeCount(rootPath)} close={() => setGitView(false)} />}
      <div className={maximized && gitBranch && gitView ? 'hidden' : 'flex min-h-0 flex-1'}>
      <div
        ref={maximized ? treePane.paneRef : undefined}
        data-tree-pane
        style={maximized ? ({
          display: focused ? 'none' : undefined,
          width: treePane.width,
          '--tree-min-width': `${TREE_PANE_MIN_WIDTH}px`,
          '--preview-min-width': `${PREVIEW_PANE_MIN_WIDTH}px`,
        } as React.CSSProperties) : undefined}
        className={`flex min-h-0 flex-col ${maximized ? 'relative max-w-[60%] shrink-0 border-r border-line/70' : 'w-full'}`}
      >
      {/* 最大化时右边缘可拖动调宽（240–500 px），双击或 Enter 恢复默认 */}
      {maximized && (
        <div
          role="separator"
          tabIndex={0}
          aria-orientation="vertical"
          aria-label={t('调整目录树宽度')}
          aria-valuemin={TREE_PANE_MIN_WIDTH}
          aria-valuemax={TREE_PANE_MAX_WIDTH}
          aria-valuenow={treePane.width}
          data-tree-pane-resizer
          title={t('拖动或按左右方向键调整目录树宽度，双击或按 Enter 恢复默认')}
          onPointerDown={treePane.startResize}
          onPointerMove={treePane.moveResize}
          onPointerUp={treePane.endResize}
          onPointerCancel={treePane.endResize}
          onLostPointerCapture={treePane.endResize}
          onDoubleClick={treePane.resetWidth}
          onKeyDown={treePane.onResizeKeyDown}
          className="absolute -right-1 top-0 z-20 h-full w-2 touch-none cursor-col-resize transition-colors hover:bg-accent/35 focus-visible:bg-accent/50 active:bg-accent/50 data-[resizing]:after:fixed data-[resizing]:after:inset-0"
        />
      )}
      {editorDirty && <p className="px-3 py-2 text-xs text-warning">{t('请先保存或放弃当前修改')}</p>}
      {/* 顶部工具栏：项目路径、Git 分支、快捷操作与筛选框 */}
      <div className="history-head shrink-0 space-y-2.5 border-b border-line/70 px-4 py-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="min-w-0 flex-1 truncate font-mono text-2xs text-fg-faint" title={rootPath} data-tree-root>
            <span className="home-prompt" aria-hidden="true">›</span> {rootPath}
          </span>
          {gitBranch && (window.electronAPI?.switchLocalGitBranch && window.electronAPI?.listLocalGitBranches ? (
            <div className="relative flex max-w-[8.5rem] shrink-0 items-center rounded-full bg-violet/10 text-2xs text-violet" aria-busy={switchingGitBranch}>
              <GitBranch size={10} className="pointer-events-none absolute left-1.5" aria-hidden="true" />
              <select
                data-git-branch
                value={branchValue}
                onChange={(event) => void handleSwitchGitBranch(event.target.value)}
                disabled={switchingGitBranch || !branchOptions?.ok || branchOptions.branches.length === 0}
                aria-label={t('切换 Git 分支')}
                title={t('Git 分支：{branch}', { branch: branchValue || gitBranch })}
                className="w-full min-w-0 cursor-pointer appearance-none truncate rounded-full bg-transparent pl-5 pr-5 font-mono text-violet focus-visible:outline focus-visible:outline-1 focus-visible:outline-accent disabled:cursor-default"
              >
                {!branchValue && <option className="bg-elevated text-fg" value="" disabled>{gitBranch}</option>}
                {branchOptions?.ok && branchOptions.branches.map((branch) => (
                  <option key={branch} className="bg-elevated text-fg" value={branch}>{branch}</option>
                ))}
              </select>
              <ChevronDown size={10} className="pointer-events-none absolute right-1.5" aria-hidden="true" />
            </div>
          ) : (
            <span
              className="flex max-w-[6.5rem] shrink-0 items-center gap-1 rounded-full bg-muted px-1.5 text-2xs text-fg-subtle"
              title={t('Git 分支：{branch}', { branch: gitBranch })}
              data-git-branch
            >
              <GitBranch size={10} className="shrink-0" aria-hidden="true" />
              <span className="truncate font-mono">{gitBranch}</span>
            </span>
          ))}
          {gitBranch && onOpenGitCommit && (
            <button
              type="button"
              className="icon-btn relative h-6 w-6 shrink-0"
              onClick={onOpenGitCommit}
              aria-label={t('Git 提交')}
              title={
                gitChangeCount?.root === rootPath && gitChangeCount.count > 0
                  ? t('Git 提交（{n} 个变更）', { n: gitChangeCount.count })
                  : t('Git 提交')
              }
              data-git-commit-trigger
            >
              <GitCommitHorizontal size={13} aria-hidden="true" />
              {gitChangeCount?.root === rootPath && gitChangeCount.count > 0 && (
                <span
                  data-git-change-count
                  className="pointer-events-none absolute -right-1 -top-1 flex h-3.5 min-w-[0.875rem] items-center justify-center rounded-full bg-accent px-0.5 text-[9px] font-semibold leading-none text-white"
                >
                  {gitChangeCount.count > 99 ? '99+' : gitChangeCount.count}
                </span>
              )}
            </button>
          )}
          {gitBranch && onOpenGitConflicts && (
            <button type="button" className="icon-btn h-6 w-6 shrink-0" onClick={onOpenGitConflicts}
              aria-label={t('Git 冲突对比')} title={t('Git 冲突对比')}>
              <GitMerge size={13} aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              void refreshAll(rootPath, false);
              refreshGitChangeCount(rootPath);
            }}
            aria-label={t('刷新目录')}
            title={t('刷新目录')}
            className="icon-btn h-6 w-6"
          >
            <RefreshCw size={13} className={refreshing ? 'animate-spin' : ''} />
          </button>
          <button
            type="button"
            onClick={collapseAll}
            disabled={expanded.size === 0}
            aria-label={t('全部折叠')}
            title={t('全部折叠')}
            className="icon-btn h-6 w-6"
          >
            <ChevronsDownUp size={13} />
          </button>
          {onRevealInExplorer && (
            <button
              type="button"
              onClick={() => onRevealInExplorer(rootPath)}
              aria-label={t('在资源管理器中打开')}
              title={t('在资源管理器中打开')}
              className="icon-btn h-6 w-6"
            >
              <FolderOpen size={13} />
            </button>
          )}
        </div>
        {branchError && (
          <p role="status" className="max-h-24 overflow-auto whitespace-pre-wrap break-words text-2xs text-danger">
            {branchError.join('\n')}
          </p>
        )}

        <label className="flex items-center gap-2 rounded-lg border border-line-strong bg-canvas/80 py-1.5 pl-3 pr-1.5 text-fg-subtle">
          <Search size={14} className="shrink-0" />
          <input
            ref={filterInputRef}
            autoFocus
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                const first = projectSearching
                  ? treeRef.current?.querySelector<HTMLButtonElement>('button[data-tree-search-result]')
                  : getTreeItemButtons(treeRef.current)[0];
                if (first) {
                  e.preventDefault();
                  first.focus();
                }
              } else if (e.key === 'Enter' && projectSearching && !e.nativeEvent.isComposing) {
                const first = projectSearch?.result?.matches[0];
                if (first) { e.preventDefault(); void revealMatch(first); }
              }
            }}
            placeholder={searchScope === 'project' ? t('搜索整个项目的文件名，空格分隔多个关键词') : t('筛选已展开的文件与文件夹')}
            className="min-w-0 flex-1 bg-transparent text-ui text-fg !outline-none placeholder:text-fg-faint select-text"
          />
          {filter && (
            <button
              type="button"
              onClick={() => { setFilter(''); filterInputRef.current?.focus(); }}
              aria-label={t('清除筛选')}
              title={t('清除筛选')}
              className="rounded p-0.5 text-fg-faint hover:bg-hover hover:text-fg"
            >
              <X size={12} />
            </button>
          )}
          {window.electronAPI?.searchProjectFiles && (
            <span role="radiogroup" aria-label={t('搜索范围')} className="tree-scope">
              {([
                { id: 'expanded', label: t('已展开') },
                { id: 'project', label: t('全项目') },
              ] as const).map(({ id, label }) => (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={searchScope === id}
                  onClick={() => { setSearchScope(id); filterInputRef.current?.focus(); }}
                  className="tree-scope-option"
                  data-tree-scope={id}
                >
                  {label}
                </button>
              ))}
            </span>
          )}
        </label>
      </div>

      {/* 目录树正文 */}
      <div
        ref={treeRef}
        role="tree"
        aria-label={t('项目目录树')}
        className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden py-1 select-none"
        // 空白处右键：在项目根目录新建文件 / 文件夹（条目自己的右键会阻止冒泡）
        onContextMenu={(e) => {
          if (!canEditEntries || projectSearching) return;
          e.preventDefault();
          setContextMenu({ x: e.clientX, y: e.clientY, entry: { name: folderName(rootPath) || rootPath, relPath: '', fullPath: rootPath, isDir: true }, isExpanded: true, isRoot: true });
        }}
      >
        {isInitialLoading && (
          <p className="p-6 text-center text-xs text-fg-subtle">{t('正在读取…')}</p>
        )}

        {!isInitialLoading && rootState?.error && (
          <p role="alert" className="p-4 text-center text-xs text-danger">{rootState.error}</p>
        )}

        {projectSearching && (
          <TreeSearchResults
            rootPath={rootPath}
            searchQuery={searchQuery}
            projectSearch={projectSearch}
            gitMarks={gitMarks}
            feedback={feedback}
            treeRef={treeRef}
            filterInputRef={filterInputRef}
            hasActiveTerminal={hasActiveTerminal}
            onInsertPath={onInsertPath}
            revealMatch={revealMatch}
            handleInsert={handleInsert}
            copyText={copyText}
          />
        )}

        {!projectSearching && !isInitialLoading && !rootState?.error && flatRows.length === 0 && (
          <p className="p-6 text-center text-xs text-fg-faint">
            {filter.trim() ? t('没有匹配的文件或文件夹') : t('此文件夹为空')}
          </p>
        )}

        {!projectSearching && (
          <TreeRows
            rows={flatRows}
            rootPath={rootPath}
            activeKey={activeKey}
            gitMarks={gitMarks}
            feedback={feedback}
            hasActiveTerminal={hasActiveTerminal}
            onInsertPath={onInsertPath}
            toggleFolder={toggleFolder}
            previewFile={previewFile}
            onTreeItemKeyDown={handleTreeItemKeyDown}
            setContextMenu={setContextMenu}
            handleInsert={handleInsert}
            copyText={copyText}
            copyFile={copyFile}
          />
        )}
      </div>

      {/* 底部提示 / 即时操作反馈；占满主区域时不常驻提示条（会和状态栏叠成两条），只在有操作反馈时出现 */}
      {(!maximized || feedback) && (
        <div data-tree-status className={`flex shrink-0 items-center justify-between border-t border-line/70 px-3 py-1.5 text-2xs ${maximized ? 'bg-transparent' : 'bg-surface/65'}`}>
          <span className={statusErr ? 'text-danger' : statusOk ? 'text-success' : 'text-fg-faint'}>
            {statusText}
          </span>
        </div>
      )}

      </div>
      {maximized && (editorPath ? <FilePreviewPanel gitGuardRef={editorGuard} embedded onSendPrompt={onSendPrompt} onRevealInTree={(cwd, path) => { void revealPathInTree(cwd, path); }} onActiveContentChange={onActiveContentChange} workflow={workflowOf?.(editorCwdRef.current)} reviewTargets={reviewTargetsFor?.(editorCwdRef.current)} minimap={minimap} previewBackgroundColor={previewBackgroundColor} language={language} cwd={editorCwdRef.current} filePath={editorPath} line={editorLine} openedAt={editorOpenedAt} onNavigate={(path, line) => { if (!editorDirty) { setEditorPath(path); setEditorLine(line); setEditorOpenedAt(Date.now()); } }} onFileSaved={() => { void refreshTree(rootPath); }} width={600} onResize={() => {}} onClose={() => { setEditorDirty(false); setEditorPath(null); }} onDirtyChange={setEditorDirty} /> : creative ? (
        <section data-creative-list className="min-w-0 flex-1 overflow-auto px-6 py-6">
          <h2 className="mb-4 text-lg font-semibold">{selected?.label ?? (workflow === 'video' ? t('视频创作') : t('写作'))}</h2>
          {listing?.error || (!listing || listing.loading ? t('读取中…') : !listing.entries.length ? t('此目录暂无文件') :
            listing.entries.map(entry => (
              <button key={entry.relPath} className="flex w-full items-center gap-3 border-b border-line/60 px-2 py-3 text-left text-ui hover:bg-selected"
                onClick={() => entry.isDir ? void revealMatch(entry) : previewFile(rootPath, entry.fullPath)}>
                {entry.isDir ? <FolderOpen size={16} className="shrink-0 text-accent" /> : <span className="w-4 shrink-0 text-center text-fg-faint">·</span>}
                <span className="truncate">{entry.name}</span>
              </button>
            )))}
        </section>
      ) : <div className="flex min-w-0 flex-1 items-center justify-center text-ui text-fg-faint">{t('选择文件以预览或编辑')}</div>)}
      </div>
      {/* 右键菜单 */}
      {contextMenu && (
        <TreeContextMenu
          contextMenu={contextMenu}
          menuRef={menuRef}
          rootPath={rootPath}
          hasActiveTerminal={hasActiveTerminal}
          onInsertPath={onInsertPath}
          onRevealInExplorer={onRevealInExplorer}
          setContextMenu={setContextMenu}
          toggleFolder={toggleFolder}
          previewFile={previewFile}
          handleInsert={handleInsert}
          copyText={copyText}
          onNewEntry={canEditEntries ? entryOps.openCreate : undefined}
          onRename={canEditEntries ? entryOps.openRename : undefined}
          onDelete={canEditEntries ? (entry) => void entryOps.requestDelete(entry) : undefined}
          onOpenImageGrid={workflowOf?.(rootPath) === 'video' ? (relative) => setImageGrid({ root: rootPath, relative }) : undefined}
        />
      )}
      {isOpen && imageGrid?.root === rootPath && <ImageGrid key={imageGrid.relative} cwd={rootPath} directory={imageGrid.relative}
        onClose={() => setImageGrid(null)} onInsert={onSendPrompt} targets={reviewTargetsFor?.(rootPath)}
        onOpen={(entry) => { setImageGrid(null); previewFile(rootPath, entry.fullPath); }} />}
      {entryOps.nameRequest && <EntryNameDialog request={entryOps.nameRequest} onSubmit={entryOps.submitName} onClose={entryOps.closeNameRequest} />}
      <ConfirmDialog options={confirmOptions} onResolve={resolveConfirm} />
    </>
  );

  if (slot) {
    return createPortal(
      <FileWorkspace label={titleLabel} onEscape={handleDrawerClose}>{body}</FileWorkspace>,
      slot,
    );
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleDrawerClose}
      titleId="project-tree-title"
      title={titleLabel}
      icon={<FolderTree size={16} className="shrink-0 text-accent" />}
      widthClass={maximized ? 'max-w-none' : DRAWER_WIDTH_CLASS}
      closeDisabled={editorDirty}
      headerActions={<button type="button" className="icon-btn" disabled={editorDirty} aria-label={maximized ? t('还原目录树') : t('最大化目录树')} title={maximized ? t('还原目录树') : t('最大化目录树')} onClick={() => setMaximized((value) => !value)}>{maximized ? <Minimize2 size={14} /> : <Maximize2 size={14} />}</button>}
      variant="drawer"
      bare
    >
      {body}
    </Modal>
  );
});

ProjectTreeDrawer.displayName = 'ProjectTreeDrawer';

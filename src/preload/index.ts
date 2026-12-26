import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type { DefinitionRequest, DefinitionTarget } from '../shared/definitionRequest';
import type { ActiveOpenFilePayload, GitWorktreeActionResult, GitWorktreeCreateResult, GitWorktreeStats, TaskWorktree } from '../shared/types';
import type {
  CliInstallEvent,
  CreateProjectOptions,
  ElectronTerminalAPI,
  HistoryAccountRef,
  HistoryEntry,
  QuotaData,
  RestartSessionOptions,
  SessionAccount,
  SystemStats,
  UpdateState,
  UsageAccountRef,
} from '../renderer/src/types';

export interface CreateSessionOptions {
  id: string;
  command?: string;
  cwd?: string;
  shell?: boolean;
  account?: SessionAccount;
  cols?: number;
  rows?: number;
}

let cachedHomeDir: string | null = null;
let cachedDefaultAccountDirs: Record<'codex' | 'claude' | 'kimi' | 'grok', string> | null = null;

contextBridge.exposeInMainWorld('electronAPI', {
  isWindowMaximized: () => ipcRenderer.invoke('window:is-maximized'),
  onWindowMaximizedChange: (callback: (maximized: boolean) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, maximized: boolean) => callback(maximized);
    ipcRenderer.on('window:maximized-change', listener);
    return () => ipcRenderer.removeListener('window:maximized-change', listener);
  },
  onWindowCloseRequest: (callback: (aliveCount: number) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, aliveCount: number) => callback(aliveCount);
    ipcRenderer.on('window:close-request', listener);
    return () => ipcRenderer.removeListener('window:close-request', listener);
  },
  confirmWindowClose: () => ipcRenderer.send('window:confirm-close'),
  cancelWindowClose: () => ipcRenderer.send('window:cancel-close'),
  setCloseToTray: (enabled: boolean) => ipcRenderer.send('window:set-close-to-tray', enabled),
  selectWorkspaceDirectory: (currentPath?: string, title?: string) => ipcRenderer.invoke('workspace:select-directory', currentPath, title),
  createProject: (options: CreateProjectOptions) => ipcRenderer.invoke('workspace:create-project', options),
  validateWorkspaceDirectory: (dir: string) => ipcRenderer.invoke('workspace:validate-directory', dir),
  detectProjectWorkflow: (dir: string) => ipcRenderer.invoke('workspace:detect-workflow', dir),
  listProjectActions: (cwd: string) => ipcRenderer.invoke('project:actions', cwd),
  renderQueue: (cwd: string, action?: import('../shared/projectActions').RenderAction) => ipcRenderer.invoke('render:queue', cwd, action),
  writingHistory: (cwd: string, file: string, update?: import('../shared/writingCompare').WritingUpdate) => ipcRenderer.invoke('writing:history', cwd, file, update),
  listRemotionCompositions: (cwd: string) => ipcRenderer.invoke('project:compositions', cwd),
  loadAnnotations: (cwd: string, file: string) => ipcRenderer.invoke('annotations:load', cwd, file),
  saveAnnotations: (cwd: string, file: string, items: unknown, previous: unknown) => ipcRenderer.invoke('annotations:save', cwd, file, items, previous),
  captureAnnotationImage: (cwd: string, bounds: Electron.Rectangle) => ipcRenderer.invoke('annotations:capture', cwd, bounds),
  waveformSource: (url: string) => ipcRenderer.invoke('media:waveform-source', url),
  previewArticle: (source: string, options: import('../shared/richCopy').RichExportOptions) => ipcRenderer.invoke('writing:phone', source, options),
  probeAnnotationFps: (cwd: string, file: string) => ipcRenderer.invoke('annotations:fps', cwd, file),
  readReviewSourceStamp: (cwd: string, file: string) => ipcRenderer.invoke('annotations:source-stamp', cwd, file),
  scanProjectArtifacts: (cwd: string, output: string) => ipcRenderer.invoke('artifacts:scan', cwd, output),
  saveWritingSnapshot: (cwd: string, file: string, text: string) => ipcRenderer.invoke('writing:save-snapshot', cwd, file, text),
  readWritingBaseline: (cwd: string, file: string, gitOnly?: boolean) => ipcRenderer.invoke('writing:baseline', cwd, file, gitOnly),
  saveSubtitleEdits: (cwd: string, file: string, original: string, edits: unknown) => ipcRenderer.invoke('subtitle:save-edits', cwd, file, original, edits),
  copyRichMarkdown: (source: string, options?: import('../shared/richCopy').RichExportOptions) => ipcRenderer.invoke('writing:copy-rich', source, options),
  exportMarkdownHtml: (source: string, name: string, options?: import('../shared/richCopy').RichExportOptions) => ipcRenderer.invoke('writing:export-html', source, name, options),
  readProjectThumbnail: (cwd: string, file: string) => ipcRenderer.invoke('project:image-thumbnail', cwd, file),
  selectWorkspaceBackgroundImage: (currentPath?: string) => ipcRenderer.invoke('workspace:select-background-image', currentPath),
  readWorkspaceBackgroundImage: (filePath: string) => ipcRenderer.invoke('workspace:read-background-image', filePath),
  listMusic: (dir?: string) => ipcRenderer.invoke('music:list', dir),
  readMusic: (filePath: string) => ipcRenderer.invoke('music:read', filePath),
  getMusicTrackUrl: (filePath: string) => `oneai-music://track?file=${encodeURIComponent(filePath)}`,
  selectMusicDirectory: (currentPath?: string) => ipcRenderer.invoke('music:select-directory', currentPath),
  resolveMusicStream: (url: string) => ipcRenderer.invoke('music:resolve-stream', url),
  loadWorkspaceState: () => ipcRenderer.sendSync('state:load') as string | null,
  saveWorkspaceState: (json: string) => ipcRenderer.send('state:save', json),
  getPathForFile: (file: File) => webUtils.getPathForFile(file),
  readPasteContent: () => ipcRenderer.invoke('clipboard:read-paste-content'),
  writeClipboardText: (text: string) => ipcRenderer.invoke('clipboard:write-text', text),
  screenshotCapture: (rect: { x: number; y: number; width: number; height: number }) => ipcRenderer.invoke('screenshot:capture', rect),
  screenshotLongStart: (rect: { x: number; y: number; width: number; height: number }) => ipcRenderer.invoke('screenshot:long-start', rect),
  screenshotLongCapture: () => ipcRenderer.invoke('screenshot:long-capture'),
  screenshotFinish: (action: 'copy' | 'save' | 'task') => ipcRenderer.invoke('screenshot:finish', action),
  screenshotCancel: () => ipcRenderer.invoke('screenshot:cancel'),
  listSessionHistory: (accounts?: HistoryAccountRef[], projectFolder?: string) => ipcRenderer.invoke('history:list', accounts, projectFolder),
  deleteSessionHistory: (items: Array<{ cliId: HistoryEntry['cliId']; id: string; accountId?: string }>) => ipcRenderer.invoke('history:delete', items),
  getUsageStats: (accounts: UsageAccountRef[]) => ipcRenderer.invoke('usage:stats', accounts),
  getDashboardStats: (accounts: UsageAccountRef[]) => ipcRenderer.invoke('dashboard:stats', accounts),
  detectClis: (custom?: Array<{ id: string; command: string }>, refreshPath?: boolean) => ipcRenderer.invoke('cli:detect', custom, refreshPath),
  listKnownClis: () => ipcRenderer.invoke('cli:known'),
  getCliEnvInfo: () => ipcRenderer.invoke('cli:env-info'),
  probeCliInstall: (cliIds: string[]) => ipcRenderer.invoke('cli:probe-install', cliIds),
  installClis: (cliIds: string[]) => ipcRenderer.invoke('cli:install', cliIds),
  checkCliUpdates: (mode?: boolean | 'installed') => ipcRenderer.invoke('cli:check-updates', mode),
  cancelCliInstall: () => ipcRenderer.invoke('cli:install-cancel'),
  onCliInstallEvent: (callback: (event: CliInstallEvent) => void) => {
    const subscription = (_event: Electron.IpcRendererEvent, value: CliInstallEvent) => callback(value);
    ipcRenderer.on('cli:install-event', subscription);
    return () => {
      ipcRenderer.removeListener('cli:install-event', subscription);
    };
  },
  setLanguage: (language: string) => ipcRenderer.invoke('app:set-language', language),
  getHomeDir: () => {
    if (cachedHomeDir === null) cachedHomeDir = ipcRenderer.sendSync('app:home-dir') as string;
    return cachedHomeDir;
  },
  getDefaultAccountDirs: () => {
    if (cachedDefaultAccountDirs === null) cachedDefaultAccountDirs = ipcRenderer.sendSync('app:default-account-dirs') as Record<'codex' | 'claude' | 'kimi' | 'grok', string>;
    return cachedDefaultAccountDirs;
  },

  // PTY 终端管理
  createSession: (options: CreateSessionOptions) =>
    ipcRenderer.invoke('terminal:create', options),

  acknowledgeSession: (id: string, seq: number) => ipcRenderer.send('terminal:acknowledge', { id, seq }),
  getSessionBuffer: (id: string) =>
    ipcRenderer.invoke('terminal:get-buffer', { id }),

  getSessionSnapshot: (id: string) =>
    ipcRenderer.invoke('terminal:get-snapshot', { id }),

  getSessionShellActivity: (ids: string[]) =>
    ipcRenderer.invoke('terminal:shell-activity', ids),
  getSessionPorts: (ids: string[]): Promise<Record<string, number[]> | null> =>
    ipcRenderer.invoke('terminal:ports', ids),

  writeReviewInput: (id: string, data: string, seq: number) => ipcRenderer.invoke('terminal:write-review', { id, data, seq }),
  writeSession: (id: string, data: string) =>
    ipcRenderer.invoke('terminal:write', { id, data }),

  resizeSession: (id: string, cols: number, rows: number) =>
    ipcRenderer.invoke('terminal:resize', { id, cols, rows }),

  killSession: (id: string) =>
    ipcRenderer.invoke('terminal:kill', { id }),

  restartSession: (id: string, options?: RestartSessionOptions) =>
    ipcRenderer.invoke('terminal:restart', { id, ...(options || {}) }),

  clearSessionBuffer: (id: string) =>
    ipcRenderer.invoke('terminal:clear-buffer', { id }),

  setActiveSession: (id: string | null, cliId?: string | null) =>
    ipcRenderer.send('terminal:set-active', id, cliId),
  setActiveOpenFile: (file: ActiveOpenFilePayload | null) =>
    ipcRenderer.send('workspace:set-active-file', file),

  resolvePreviewPaths: (cwd: string, candidates: string[]) =>
    ipcRenderer.invoke('preview:resolve', cwd, candidates),

  allowDroppedPreview: (paths: string[]) =>
    ipcRenderer.invoke('preview:allow-dropped', paths),
  grantImagePreview: (cwd: string, filePath: string) =>
    ipcRenderer.invoke('preview:grant-image', cwd, filePath),

  savePreviewFile: (cwd: string, filePath: string, content: string, original: string) => ipcRenderer.invoke('preview:save', cwd, filePath, content, original),
  readPreviewFile: (cwd: string, filePath: string, options?: { gitChanges?: boolean }) =>
    ipcRenderer.invoke('preview:read', cwd, filePath, options),
  readPreviewSheet: (cwd: string, filePath: string, index: number) =>
    ipcRenderer.invoke('preview:sheet', cwd, filePath, index),
  readPreviewDeckImage: (cwd: string, filePath: string, entry: string) =>
    ipcRenderer.invoke('preview:deck-image', cwd, filePath, entry),
  openPreviewExternally: (cwd: string, filePath: string) =>
    ipcRenderer.invoke('preview:open-default', cwd, filePath),
  locateDefinition: (cwd: string, fromFile: string, request: DefinitionRequest): Promise<DefinitionTarget | null> =>
    ipcRenderer.invoke('preview:locate-definition', cwd, fromFile, request),

  listDirectory: (rootPath: string, relDir?: string) =>
    ipcRenderer.invoke('fs:list-dir', rootPath, relDir),
  copyProjectFile: (rootPath: string, relPath: string) =>
    ipcRenderer.invoke('fs:copy-project-file', rootPath, relPath),
  searchProjectFiles: (rootPath: string, query: string) =>
    ipcRenderer.invoke('fs:search-project', rootPath, query),
  createProjectEntry: (rootPath: string, relDir: string, name: string, kind: 'file' | 'dir') =>
    ipcRenderer.invoke('fs:create-entry', rootPath, relDir, name, kind),
  renameProjectEntry: (rootPath: string, relPath: string, newName: string) =>
    ipcRenderer.invoke('fs:rename-entry', rootPath, relPath, newName),
  trashProjectEntry: (rootPath: string, relPath: string) =>
    ipcRenderer.invoke('fs:trash-entry', rootPath, relPath),

  revealInExplorer: (targetPath: string) =>
    ipcRenderer.invoke('shell:reveal-in-explorer', targetPath),

  openExternal: (url: string) =>
    ipcRenderer.invoke('shell:open-external', url),

  openDirectory: (dir: string) =>
    ipcRenderer.invoke('shell:open-directory', dir),

  saveLogFile: (defaultName: string, content: string) =>
    ipcRenderer.invoke('dialog:save-log-file', { defaultName, content }),

  onSessionData: (callback: (event: { id: string; data: string; seq?: number }) => void) => {
    const subscription = (_event: Electron.IpcRendererEvent, value: { id: string; data: string; seq?: number }) => callback(value);
    ipcRenderer.on('terminal:data', subscription);
    return () => {
      ipcRenderer.removeListener('terminal:data', subscription);
    };
  },

  onSessionExit: (callback: (event: { id: string; exitCode: number }) => void) => {
    const subscription = (_event: Electron.IpcRendererEvent, value: { id: string; exitCode: number }) => callback(value);
    ipcRenderer.on('terminal:exit', subscription);
    return () => {
      ipcRenderer.removeListener('terminal:exit', subscription);
    };
  },

  // 大模型配额
  getQuota: (cliId?: string) => ipcRenderer.invoke('quota:get', cliId),

  getAllQuotas: () => ipcRenderer.invoke('quota:get-all'),

  refreshQuota: (cliId?: string) => ipcRenderer.invoke('quota:refresh', cliId),
  setQuotaAccounts: (accounts: Array<{ key: string; cliId: string; configDir: string }>) => ipcRenderer.invoke('quota:set-accounts', accounts),
  checkAccountLogin: (account: SessionAccount) => ipcRenderer.invoke('account:login-status', account),
  suggestAccountDir: (cliId: 'codex' | 'claude' | 'kimi' | 'grok', usedDirs: string[]) => ipcRenderer.invoke('account:suggest-dir', cliId, usedDirs),
  inspectAccountDir: (dir: string) => ipcRenderer.invoke('account:inspect-dir', dir),
  setTitleBarOverlay: (opts: { color: string; symbolColor: string; height: number; backgroundColor?: string; brightness?: number }) => ipcRenderer.send('window:set-title-bar-overlay', opts),
  getGitBranches: (paths: string[]) => ipcRenderer.invoke('git:branches', paths),
  listLocalGitBranches: (dir: string) => ipcRenderer.invoke('git:list-local-branches', dir),
  switchLocalGitBranch: (dir: string, branch: string) => ipcRenderer.invoke('git:switch-local-branch', dir, branch),
  createGitWorktree: (dir: string, title: string): Promise<GitWorktreeCreateResult> => ipcRenderer.invoke('git:worktree-create', dir, title),
  readGitWorktreeStats: (worktrees: TaskWorktree[]): Promise<Record<string, GitWorktreeStats | null>> => ipcRenderer.invoke('git:worktree-stats', worktrees),
  mergeGitWorktree: (worktree: TaskWorktree): Promise<GitWorktreeActionResult> => ipcRenderer.invoke('git:worktree-merge', worktree),
  removeGitWorktree: (worktree: TaskWorktree, mode?: 'merged' | 'discard'): Promise<GitWorktreeActionResult> => ipcRenderer.invoke('git:worktree-remove', worktree, mode),
  listGitConflicts: (dir: string) => ipcRenderer.invoke('git:list-conflicts', dir),
  readGitConflictDiff: (dir: string, file: string) => ipcRenderer.invoke('git:conflict-diff', dir, file),
  browseGit: (dir: string, query: import('../shared/types').GitBrowseQuery) => ipcRenderer.invoke('git:browse', dir, query),
  readGitStatus: (dir: string) => ipcRenderer.invoke('git:status', dir),
  prepareHandoffFile: (cwd: string, relPath: string) => ipcRenderer.invoke('handoff:prepare', cwd, relPath),
  statHandoffFile: (cwd: string, relPath: string) => ipcRenderer.invoke('handoff:stat', cwd, relPath),
  readGitChangeDiff: (dir: string, file: string) => ipcRenderer.invoke('git:change-diff', dir, file),
  commitGitChanges: (dir: string, files: string[], message: string) => ipcRenderer.invoke('git:commit', dir, files, message),
  getTaskSummaries: (tasks: Array<{ id: string; cliId: string; cwd: string; createdAt: number; historyId?: string; configDir?: string; includeUsage?: boolean; finalCost?: boolean }>) => ipcRenderer.invoke('task:summaries', tasks),
  getTaskPrompts: (request: { taskId: string; tasks: Array<{ id: string; cliId: string; cwd: string; createdAt: number; historyId?: string; configDir?: string }> }) => ipcRenderer.invoke('task:prompts', request),

  onQuotaUpdate: (callback: (quotas: Record<string, QuotaData>) => void) => {
    const subscription = (_event: Electron.IpcRendererEvent, value: Record<string, QuotaData>) => callback(value);
    ipcRenderer.on('quota:update', subscription);
    return () => {
      ipcRenderer.removeListener('quota:update', subscription);
    };
  },

  setSystemStatsEnabled: (enabled: boolean) => ipcRenderer.send('system:set-stats-enabled', enabled),

  onSystemStats: (callback: (stats: SystemStats) => void) => {
    const subscription = (_event: Electron.IpcRendererEvent, value: SystemStats) => callback(value);
    ipcRenderer.on('system:stats', subscription);
    return () => {
      ipcRenderer.removeListener('system:stats', subscription);
    };
  },

  getUpdateState: () => ipcRenderer.invoke('update:get-state'),
  checkForUpdates: (manual?: boolean) => ipcRenderer.invoke('update:check', manual),
  downloadUpdate: () => ipcRenderer.invoke('update:download'),
  installUpdate: () => ipcRenderer.invoke('update:install'),
  openUpdateRelease: () => ipcRenderer.invoke('update:open-release'),
  onUpdateState: (callback: (state: UpdateState) => void) => {
    const subscription = (_event: Electron.IpcRendererEvent, value: UpdateState) => callback(value);
    ipcRenderer.on('update:state', subscription);
    return () => {
      ipcRenderer.removeListener('update:state', subscription);
    };
  },
} satisfies Required<ElectronTerminalAPI>);

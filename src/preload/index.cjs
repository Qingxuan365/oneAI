const { contextBridge, ipcRenderer, webUtils } = require('electron');

let cachedHomeDir = null;
let cachedDefaultAccountDirs = null;

contextBridge.exposeInMainWorld('electronAPI', {
  isWindowMaximized: () => ipcRenderer.invoke('window:is-maximized'),
  onWindowMaximizedChange: (callback) => {
    const listener = (_event, maximized) => callback(maximized);
    ipcRenderer.on('window:maximized-change', listener);
    return () => ipcRenderer.removeListener('window:maximized-change', listener);
  },
  onWindowCloseRequest: (callback) => {
    const listener = (_event, aliveCount) => callback(aliveCount);
    ipcRenderer.on('window:close-request', listener);
    return () => ipcRenderer.removeListener('window:close-request', listener);
  },
  confirmWindowClose: () => ipcRenderer.send('window:confirm-close'),
  cancelWindowClose: () => ipcRenderer.send('window:cancel-close'),
  setCloseToTray: (enabled) => ipcRenderer.send('window:set-close-to-tray', enabled),
  selectWorkspaceDirectory: (currentPath, title) => ipcRenderer.invoke('workspace:select-directory', currentPath, title),
  createProject: (options) => ipcRenderer.invoke('workspace:create-project', options),
  validateWorkspaceDirectory: (dir) => ipcRenderer.invoke('workspace:validate-directory', dir),
  detectProjectWorkflow: (dir) => ipcRenderer.invoke('workspace:detect-workflow', dir),
  listProjectActions: (cwd) => ipcRenderer.invoke('project:actions', cwd),
  renderQueue: (cwd, action) => ipcRenderer.invoke('render:queue', cwd, action),
  writingHistory: (cwd, file, update) => ipcRenderer.invoke('writing:history', cwd, file, update),
  listRemotionCompositions: (cwd) => ipcRenderer.invoke('project:compositions', cwd),
  loadAnnotations: (cwd, file) => ipcRenderer.invoke('annotations:load', cwd, file),
  saveAnnotations: (cwd, file, items, previous) => ipcRenderer.invoke('annotations:save', cwd, file, items, previous),
  captureAnnotationImage: (cwd, bounds) => ipcRenderer.invoke('annotations:capture', cwd, bounds),
  waveformSource: (url) => ipcRenderer.invoke('media:waveform-source', url),
  previewArticle: (source, options) => ipcRenderer.invoke('writing:phone', source, options),
  probeAnnotationFps: (cwd, file) => ipcRenderer.invoke('annotations:fps', cwd, file),
  readReviewSourceStamp: (cwd, file) => ipcRenderer.invoke('annotations:source-stamp', cwd, file),
  scanProjectArtifacts: (cwd, output) => ipcRenderer.invoke('artifacts:scan', cwd, output),
  saveWritingSnapshot: (cwd, file, text) => ipcRenderer.invoke('writing:save-snapshot', cwd, file, text),
  readWritingBaseline: (cwd, file, gitOnly) => ipcRenderer.invoke('writing:baseline', cwd, file, gitOnly),
  saveSubtitleEdits: (cwd, file, original, edits) => ipcRenderer.invoke('subtitle:save-edits', cwd, file, original, edits),
  copyRichMarkdown: (source, options) => ipcRenderer.invoke('writing:copy-rich', source, options),
  exportMarkdownHtml: (source, name, options) => ipcRenderer.invoke('writing:export-html', source, name, options),
  readProjectThumbnail: (cwd, file) => ipcRenderer.invoke('project:image-thumbnail', cwd, file),
  selectWorkspaceBackgroundImage: (currentPath) => ipcRenderer.invoke('workspace:select-background-image', currentPath),
  readWorkspaceBackgroundImage: (filePath) => ipcRenderer.invoke('workspace:read-background-image', filePath),
  loadWorkspaceState: () => ipcRenderer.sendSync('state:load'),
  saveWorkspaceState: (json) => ipcRenderer.send('state:save', json),
  listMusic: (dir) => ipcRenderer.invoke('music:list', dir),
  readMusic: (filePath) => ipcRenderer.invoke('music:read', filePath),
  getMusicTrackUrl: (filePath) => `oneai-music://track?file=${encodeURIComponent(filePath)}`,
  selectMusicDirectory: (currentPath) => ipcRenderer.invoke('music:select-directory', currentPath),
  resolveMusicStream: (url) => ipcRenderer.invoke('music:resolve-stream', url),
  getPathForFile: (file) => webUtils.getPathForFile(file),
  readPasteContent: () => ipcRenderer.invoke('clipboard:read-paste-content'),
  writeClipboardText: (text) => ipcRenderer.invoke('clipboard:write-text', text),
  screenshotCapture: (rect) => ipcRenderer.invoke('screenshot:capture', rect),
  screenshotLongStart: (rect) => ipcRenderer.invoke('screenshot:long-start', rect),
  screenshotLongCapture: () => ipcRenderer.invoke('screenshot:long-capture'),
  screenshotFinish: (action) => ipcRenderer.invoke('screenshot:finish', action),
  screenshotCancel: () => ipcRenderer.invoke('screenshot:cancel'),
  listSessionHistory: (accounts, projectFolder) => ipcRenderer.invoke('history:list', accounts, projectFolder),
  deleteSessionHistory: (items) => ipcRenderer.invoke('history:delete', items),
  getUsageStats: (accounts) => ipcRenderer.invoke('usage:stats', accounts),
  getDashboardStats: (accounts) => ipcRenderer.invoke('dashboard:stats', accounts),
  detectClis: (custom, refreshPath) => ipcRenderer.invoke('cli:detect', custom, refreshPath),
  listKnownClis: () => ipcRenderer.invoke('cli:known'),
  getCliEnvInfo: () => ipcRenderer.invoke('cli:env-info'),
  probeCliInstall: (cliIds) => ipcRenderer.invoke('cli:probe-install', cliIds),
  installClis: (cliIds) => ipcRenderer.invoke('cli:install', cliIds),
  checkCliUpdates: (mode) => ipcRenderer.invoke('cli:check-updates', mode),
  cancelCliInstall: () => ipcRenderer.invoke('cli:install-cancel'),
  onCliInstallEvent: (callback) => {
    const subscription = (_event, value) => callback(value);
    ipcRenderer.on('cli:install-event', subscription);
    return () => {
      ipcRenderer.removeListener('cli:install-event', subscription);
    };
  },
  setLanguage: (language) => ipcRenderer.invoke('app:set-language', language),
  getHomeDir: () => {
    if (cachedHomeDir === null) cachedHomeDir = ipcRenderer.sendSync('app:home-dir');
    return cachedHomeDir;
  },
  getDefaultAccountDirs: () => {
    if (cachedDefaultAccountDirs === null) cachedDefaultAccountDirs = ipcRenderer.sendSync('app:default-account-dirs');
    return cachedDefaultAccountDirs;
  },
  createSession: (options) => ipcRenderer.invoke('terminal:create', options),
  acknowledgeSession: (id, seq) => ipcRenderer.send('terminal:acknowledge', { id, seq }),
  getSessionBuffer: (id) => ipcRenderer.invoke('terminal:get-buffer', { id }),
  getSessionSnapshot: (id) => ipcRenderer.invoke('terminal:get-snapshot', { id }),
  getSessionShellActivity: (ids) => ipcRenderer.invoke('terminal:shell-activity', ids),
  getSessionPorts: (ids) => ipcRenderer.invoke('terminal:ports', ids),
  writeSession: (id, data) => ipcRenderer.invoke('terminal:write', { id, data }),
  writeReviewInput: (id, data, seq) => ipcRenderer.invoke('terminal:write-review', { id, data, seq }),
  resizeSession: (id, cols, rows) => ipcRenderer.invoke('terminal:resize', { id, cols, rows }),
  killSession: (id) => ipcRenderer.invoke('terminal:kill', { id }),
  restartSession: (id, options) => ipcRenderer.invoke('terminal:restart', { id, ...(options || {}) }),
  clearSessionBuffer: (id) => ipcRenderer.invoke('terminal:clear-buffer', { id }),
  setActiveSession: (id, cliId) => ipcRenderer.send('terminal:set-active', id, cliId),
  setActiveOpenFile: (file) => ipcRenderer.send('workspace:set-active-file', file),
  resolvePreviewPaths: (cwd, candidates) => ipcRenderer.invoke('preview:resolve', cwd, candidates),
  allowDroppedPreview: (paths) => ipcRenderer.invoke('preview:allow-dropped', paths),
  grantImagePreview: (cwd, filePath) => ipcRenderer.invoke('preview:grant-image', cwd, filePath),
  savePreviewFile: (cwd, filePath, content, original) => ipcRenderer.invoke('preview:save', cwd, filePath, content, original),
  readPreviewFile: (cwd, filePath, options) => ipcRenderer.invoke('preview:read', cwd, filePath, options),
  readPreviewSheet: (cwd, filePath, index) => ipcRenderer.invoke('preview:sheet', cwd, filePath, index),
  readPreviewDeckImage: (cwd, filePath, entry) => ipcRenderer.invoke('preview:deck-image', cwd, filePath, entry),
  openPreviewExternally: (cwd, filePath) => ipcRenderer.invoke('preview:open-default', cwd, filePath),
  locateDefinition: (cwd, fromFile, request) => ipcRenderer.invoke('preview:locate-definition', cwd, fromFile, request),
  listDirectory: (rootPath, relDir) => ipcRenderer.invoke('fs:list-dir', rootPath, relDir),
  copyProjectFile: (rootPath, relPath) => ipcRenderer.invoke('fs:copy-project-file', rootPath, relPath),
  searchProjectFiles: (rootPath, query) => ipcRenderer.invoke('fs:search-project', rootPath, query),
  createProjectEntry: (rootPath, relDir, name, kind) => ipcRenderer.invoke('fs:create-entry', rootPath, relDir, name, kind),
  renameProjectEntry: (rootPath, relPath, newName) => ipcRenderer.invoke('fs:rename-entry', rootPath, relPath, newName),
  trashProjectEntry: (rootPath, relPath) => ipcRenderer.invoke('fs:trash-entry', rootPath, relPath),
  revealInExplorer: (targetPath) => ipcRenderer.invoke('shell:reveal-in-explorer', targetPath),
  openExternal: (url) => ipcRenderer.invoke('shell:open-external', url),
  openDirectory: (dir) => ipcRenderer.invoke('shell:open-directory', dir),
  saveLogFile: (defaultName, content) => ipcRenderer.invoke('dialog:save-log-file', { defaultName, content }),
  onSessionData: (callback) => {
    const subscription = (_event, value) => callback(value);
    ipcRenderer.on('terminal:data', subscription);
    return () => {
      ipcRenderer.removeListener('terminal:data', subscription);
    };
  },
  onSessionExit: (callback) => {
    const subscription = (_event, value) => callback(value);
    ipcRenderer.on('terminal:exit', subscription);
    return () => {
      ipcRenderer.removeListener('terminal:exit', subscription);
    };
  },
  getQuota: (cliId) => ipcRenderer.invoke('quota:get', cliId),
  getAllQuotas: () => ipcRenderer.invoke('quota:get-all'),
  refreshQuota: (cliId) => ipcRenderer.invoke('quota:refresh', cliId),
  setQuotaAccounts: (accounts) => ipcRenderer.invoke('quota:set-accounts', accounts),
  checkAccountLogin: (account) => ipcRenderer.invoke('account:login-status', account),
  suggestAccountDir: (cliId, usedDirs) => ipcRenderer.invoke('account:suggest-dir', cliId, usedDirs),
  inspectAccountDir: (dir) => ipcRenderer.invoke('account:inspect-dir', dir),
  setTitleBarOverlay: (opts) => ipcRenderer.send('window:set-title-bar-overlay', opts),
  getGitBranches: (paths) => ipcRenderer.invoke('git:branches', paths),
  listLocalGitBranches: (dir) => ipcRenderer.invoke('git:list-local-branches', dir),
  switchLocalGitBranch: (dir, branch) => ipcRenderer.invoke('git:switch-local-branch', dir, branch),
  createGitWorktree: (dir, title) => ipcRenderer.invoke('git:worktree-create', dir, title),
  readGitWorktreeStats: (worktrees) => ipcRenderer.invoke('git:worktree-stats', worktrees),
  mergeGitWorktree: (worktree) => ipcRenderer.invoke('git:worktree-merge', worktree),
  removeGitWorktree: (worktree, mode) => ipcRenderer.invoke('git:worktree-remove', worktree, mode),
  listGitConflicts: (dir) => ipcRenderer.invoke('git:list-conflicts', dir),
  readGitConflictDiff: (dir, file) => ipcRenderer.invoke('git:conflict-diff', dir, file),
  browseGit: (dir, query) => ipcRenderer.invoke('git:browse', dir, query),
  readGitStatus: (dir) => ipcRenderer.invoke('git:status', dir),
  prepareHandoffFile: (cwd, relPath) => ipcRenderer.invoke('handoff:prepare', cwd, relPath),
  statHandoffFile: (cwd, relPath) => ipcRenderer.invoke('handoff:stat', cwd, relPath),
  readGitChangeDiff: (dir, file) => ipcRenderer.invoke('git:change-diff', dir, file),
  commitGitChanges: (dir, files, message) => ipcRenderer.invoke('git:commit', dir, files, message),
  getTaskSummaries: (tasks) => ipcRenderer.invoke('task:summaries', tasks),
  getTaskPrompts: (request) => ipcRenderer.invoke('task:prompts', request),
  onQuotaUpdate: (callback) => {
    const subscription = (_event, value) => callback(value);
    ipcRenderer.on('quota:update', subscription);
    return () => {
      ipcRenderer.removeListener('quota:update', subscription);
    };
  },
  setSystemStatsEnabled: (enabled) => ipcRenderer.send('system:set-stats-enabled', enabled),
  onSystemStats: (callback) => {
    const subscription = (_event, value) => callback(value);
    ipcRenderer.on('system:stats', subscription);
    return () => {
      ipcRenderer.removeListener('system:stats', subscription);
    };
  },
  getUpdateState: () => ipcRenderer.invoke('update:get-state'),
  checkForUpdates: (manual) => ipcRenderer.invoke('update:check', manual),
  downloadUpdate: () => ipcRenderer.invoke('update:download'),
  installUpdate: () => ipcRenderer.invoke('update:install'),
  openUpdateRelease: () => ipcRenderer.invoke('update:open-release'),
  onUpdateState: (callback) => {
    const subscription = (_event, value) => callback(value);
    ipcRenderer.on('update:state', subscription);
    return () => {
      ipcRenderer.removeListener('update:state', subscription);
    };
  },
});

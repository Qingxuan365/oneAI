import fs from 'node:fs/promises';
import { build } from 'esbuild';
import postcss from 'postcss';
import tailwind from 'tailwindcss';
import config from '../tailwind.config.js';
import { spawn } from 'node:child_process';
import electron from 'electron';

const dir = new URL('../.tmp/ui-polish/', import.meta.url);
await fs.mkdir(dir, { recursive: true });
await build({
  stdin: { contents: `
    import React from 'react';
    import { createRoot } from 'react-dom/client';
    import { flushSync } from 'react-dom';
    import { renderRichMarkdown } from './src/shared/richCopy';
    window.renderArticle = async (source, options) => renderRichMarkdown(source, options).document;
    import { Sidebar } from './src/renderer/src/components/Sidebar';
    import { HomeGreeting } from './src/renderer/src/components/HomeGreeting';
    import { HomeStart } from './src/renderer/src/components/HomeStart';
    import { Topbar } from './src/renderer/src/components/Topbar';
    import { StatusBar } from './src/renderer/src/components/StatusBar';
    import { useWorkspaceTools } from './src/renderer/src/hooks/useWorkspaceTools';
    import { WorkspaceTools } from './src/renderer/src/components/WorkspaceTools';
    import { TerminalViewport, attachImeAnchor, IME_ANCHOR_FINDERS, getLogicalLine, matchToLinkRange, disposeTerminalSafely } from './src/renderer/src/components/TerminalViewport';
    import { resolveAmbientDpr } from './src/renderer/src/components/statusTextSurfaces';
    import { FilePreviewPanel } from './src/renderer/src/components/FilePreviewPanel';
    import { ScriptActions } from './src/renderer/src/components/ScriptActions';
    import { ArtifactShelf } from './src/renderer/src/components/ArtifactShelf';
    import { ImageGrid } from './src/renderer/src/components/ImageGrid';
    import { NewTaskModal } from './src/renderer/src/components/NewTaskModal';
    import { Modal } from './src/renderer/src/components/Modal';
    import { useTitleBarOverlay } from './src/renderer/src/hooks/useTitleBarOverlay';
    import { HistoryModal } from './src/renderer/src/components/HistoryModal';
    import { PromptHistoryModal } from './src/renderer/src/components/PromptHistoryModal';
    import { ProjectTreeDrawer } from './src/renderer/src/components/ProjectTreeDrawer';
    import { WorkspaceCliPane } from './src/renderer/src/components/WorkspaceCliPane';
    import { GitCommitModal } from './src/renderer/src/components/GitCommitModal';
    import { GitConflictDiffModal } from './src/renderer/src/components/GitConflictDiffModal';
    import { UsageModal } from './src/renderer/src/components/UsageModal';
    import { DashboardView } from './src/renderer/src/components/DashboardView';
    import { LearningStats } from './src/renderer/src/components/LearningStats';
    import { RunningOverview } from './src/renderer/src/components/RunningOverview';
    import { SettingsModal } from './src/renderer/src/components/SettingsModal';
    import { OnboardingModal } from './src/renderer/src/components/OnboardingModal';
    import { UpdateModal } from './src/renderer/src/components/UpdateModal';
    import { BrandIcon } from './src/renderer/src/components/BrandIcon';
    import { ScreenshotOverlay } from './src/renderer/src/components/ScreenshotOverlay';
    import { WorkspaceAtmosphereLayer } from './src/renderer/src/components/WorkspaceAtmosphereLayer';
    import { DEFAULT_ATMOSPHERE } from './src/renderer/src/workspaceAtmosphere';
    import { WorkspaceBackground } from './src/renderer/src/components/WorkspaceBackground';
    import knownClisFixture from './src/main/known-clis.json';
    import { THEME_IDS } from './src/shared/types';
    import { dateLocale, getLanguage, setLanguage, t } from './src/renderer/src/i18n';
    window.ALL_THEMES = [...THEME_IDS];
    import { Terminal } from '@xterm/xterm';
    import { installDropGuard } from './src/renderer/src/dropGuard';
    import { isUserEcho } from './src/renderer/src/taskStatus';
    window.uncaughtErrors = [];
    window.addEventListener('error', (e) => window.uncaughtErrors.push(e.error?.stack || e.message || String(e)));
    window.addEventListener('unhandledrejection', (e) => window.uncaughtErrors.push(e.reason?.stack || String(e.reason)));
    window.isUserEcho = isUserEcho;
    installDropGuard();
    window.cliEnvFixture = { hasGit: true, hasNode: true, nodeVersion: '22.20.0', platform: 'win32' };
    window.cliInstallHandler = async () => ({ ok: true, results: {}, installedIds: [] });
    window.cliInstallListeners = new Set();
    window.emitCliInstallEvent = (event) => { window.cliInstallListeners.forEach((cb) => cb(event)); };
    window.setMaximized = () => {}; window.electronAPI = { getHomeDir: () => 'C:/Users/tester', onWindowMaximizedChange: callback => { window.setMaximized = callback; return () => {}; }, isWindowMaximized: async () => false,
      setLanguage: async language => { window.mainLanguage = language; },
      onSystemStats: callback => { window.pushStats = callback; return () => {}; },
      // 路径里带 logged 的账号视为已登录；账号相关桩不使用反斜杠，避免外层模板字符串转义
      checkAccountLogin: async account => ({ loggedIn: account.configDir.indexOf('logged') >= 0, detail: account.configDir.indexOf('logged') >= 0 ? 'me@example.com' : undefined }),
      selectWorkspaceDirectory: async () => 'C:/picked/dir',
      selectWorkspaceBackgroundImage: async () => ({ ok: true, path: 'C:/Pictures/custom-wall.png', dataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==' }),
      readWorkspaceBackgroundImage: async () => ({ ok: true, path: 'C:/Pictures/custom-wall.png', dataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==' }),
      listKnownClis: async () => window.knownClisMock ?? [],
      getCliEnvInfo: async () => window.cliEnvFixture,
      installClis: async (ids) => window.cliInstallHandler(ids),
      probeCliInstall: async (ids) => (window.cliProbeHandler ? window.cliProbeHandler(ids) : { checkedAt: 0, probes: ids.map((cliId) => ({ cliId, url: 'https://' + cliId + '.test/i.ps1', host: cliId + '.test', official: true, mirror: null })) }),
      checkCliUpdates: async () => window.cliUpdatesFixture ?? { ok: true, updates: [], checkedAt: 0 },
      cancelCliInstall: async () => { window.events.push('cli-install-cancel'); return true; },
      onCliInstallEvent: (cb) => { window.cliInstallListeners.add(cb); return () => window.cliInstallListeners.delete(cb); },
      writeClipboardText: async (text) => { window.events.push('copy:' + text); },
      openExternal: async (url) => { window.events.push('open:' + url); },
      listSessionHistory: async (accounts) => { const h = (id, cliId, title, cwd, ago, extra = {}) => ({ id, cliId, title, cwd, updatedAt: Date.now() - ago, command: 'x', ...extra }); const base = [h('h1', 'codex', 'Today one', 'D:/GitHub/OneAI', 60000), h('h-agy', 'agy', 'Agy session', 'D:/agy-demo', 90000), h('h-oc', 'opencode', 'OpenCode session', 'D:/opencode-demo', 150000), h('h2', 'claude', 'Yesterday one', 'D:/plan', Date.now() - (new Date().setHours(0, 0, 0, 0) - 3600000 * 2)), h('h2', 'kimi', 'Old one', 'D:/old', 10 * 86400000)]; return Array.isArray(accounts) && accounts.length ? [h('h-acc', 'codex', 'Account session', 'D:/acc', 30000, { accountId: accounts[0].id, accountName: accounts[0].name }), ...base] : base; },
      getGitBranches: async (dirs) => Object.fromEntries(dirs.map((d) => [d, d === 'D:/GitHub/OneAI' ? 'main' : null])),
      getUsageStats: async () => window.usageFixture(window.usageEmpty),
      getDashboardStats: async () => window.dashboardFixture(window.dashboardEmpty),
      deleteSessionHistory: async () => ({ deleted: 0, failed: 0 }) };
    window.dashboardEmpty = false;
    window.dashboardFixture = (empty) => {
      const pad = n => String(n).padStart(2, '0');
      const key = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
      const now = new Date();
      const dayAgo = (n) => { const d = new Date(now.getFullYear(), now.getMonth(), now.getDate()); d.setDate(d.getDate() - n); return key(d); };
      const accounts = empty ? [] : [
        { cliId: 'codex', accountId: 'default', name: t('默认账号') },
        { cliId: 'codex', accountId: 'alt-id', name: 'alt' },
        { cliId: 'claude', accountId: 'default', name: t('默认账号') },
        { cliId: 'agy', accountId: 'default', name: t('默认账号') },
      ];
      const projects = empty ? [] : [
        { key: 'd:/github/oneai', path: 'D:/GitHub/OneAI', name: 'OneAI' },
        { key: 'd:/sports', path: 'D:/sports', name: 'sports' },
      ];
      const sessions = empty ? [] : [
        { id: 0, cliId: 'codex', accountId: 'default', accountName: t('默认账号'), project: 'd:/github/oneai', projectPath: 'D:/GitHub/OneAI', projectName: 'OneAI' },
        { id: 1, cliId: 'codex', accountId: 'alt-id', accountName: 'alt', project: 'd:/sports', projectPath: 'D:/sports', projectName: 'sports' },
        { id: 2, cliId: 'claude', accountId: 'default', accountName: t('默认账号'), project: 'd:/github/oneai', projectPath: 'D:/GitHub/OneAI', projectName: 'OneAI' },
        { id: 3, cliId: 'agy', accountId: 'default', accountName: t('默认账号'), project: '', projectPath: '', projectName: '' },
        { id: 4, cliId: 'claude', accountId: 'default', accountName: t('默认账号'), project: 'd:/github/oneai', projectPath: 'D:/GitHub/OneAI', projectName: 'OneAI' },
      ];
      const records = empty ? [] : [
        // session 0 appears on both today and 5 days ago (tests deduplicated session counting)
        { s: 0, date: dayAgo(0), model: 'gpt-5.3-codex', requests: 10, input: 100_000, output: 10_000, cacheRead: 900_000, cacheWrite: 0, costUsd: 1.40, costPriced: true },
        { s: 0, date: dayAgo(5), model: 'gpt-5.3-codex', requests: 20, input: 200_000, output: 20_000, cacheRead: 1_800_000, cacheWrite: 0, costUsd: 2.80, costPriced: true },
        { s: 1, date: dayAgo(20), model: 'gpt-5.3-codex', requests: 8, input: 50_000, output: 5_000, cacheRead: 400_000, cacheWrite: 0, costUsd: 0.70, costPriced: true },
        { s: 2, date: dayAgo(2), model: 'Sonnet 5.5', requests: 15, input: 50_000, output: 15_000, cacheRead: 500_000, cacheWrite: 20_000, costUsd: 1.50, costPriced: true },
        { s: 3, date: dayAgo(45), model: 'Orchestrator', requests: 12, input: 30_000, output: 3_000, cacheRead: 120_000, cacheWrite: 0, costUsd: 0, costPriced: false },
        { s: 4, date: dayAgo(1), model: 'deepseek-chat', requests: 5, input: 20_000, output: 4_000, cacheRead: 80_000, cacheWrite: 0, costUsd: 0.05, costPriced: true },
      ];
      return {
        generatedAt: Date.now(),
        timezone: 'America/Los_Angeles',
        earliestDate: empty ? null : dayAgo(45),
        accounts,
        projects,
        sessions,
        records,
      };
    };
    // 用量面板夹具：近 26 周的每日请求数（每 3 天一个非零值，最大 39），以及三个 CLI 的模型行
    window.usageEmpty = false;
    window.usageMany = false;
    window.usageFixture = (empty) => {
      const pad = n => String(n).padStart(2, '0');
      const key = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
      const now = new Date();
      const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
      const start = new Date(monday);
      start.setDate(start.getDate() - 7 * 25);
      const days = [];
      for (let i = 0; i < 182; i++) {
        const d = new Date(start);
        d.setDate(d.getDate() + i);
        const requests = empty ? 0 : (i % 3 === 0 ? i % 40 : 0);
        days.push({ date: key(d), requests, by: requests ? { 'claude:default': requests } : {} });
      }
      // 带账号的夹具：Codex 有默认账号和 alt 账号，Claude 与 Antigravity 只有默认账号
      if (!empty) days[100] = { date: days[100].date, requests: 9, by: { 'claude:default': 2, 'codex:default': 3, 'codex:alt-id': 4 } };
      const accounts = empty ? [] : [
        { cliId: 'claude', accountId: 'default', name: t('默认账号') },
        { cliId: 'codex', accountId: 'default', name: t('默认账号') },
        { cliId: 'codex', accountId: 'alt-id', name: 'alt' },
        { cliId: 'agy', accountId: 'default', name: t('默认账号') },
      ];
      const D = { accountId: 'default', get accountName() { return t('默认账号'); } };
      const rows = empty ? [] : [
        { cliId: 'claude', ...D, model: 'Sonnet 5.5', requests: 246, sessions: 3, input: 546, output: 560666, cacheRead: 104684416, cacheWrite: 1044518 },
        { cliId: 'codex', ...D, model: t('自动审查 (codex-auto-review)'), subagent: true, requests: 21, sessions: 1, input: 93118, output: 1569, cacheRead: 1235456, cacheWrite: 0 },
        { cliId: 'codex', accountId: 'alt-id', accountName: 'alt', model: 'gpt-5.5', requests: 12, sessions: 1, input: 50000, output: 4000, cacheRead: 600000, cacheWrite: 0 },
        { cliId: 'codex', ...D, model: 'gpt-5.5', requests: 30, sessions: 2, input: 193118, output: 11569, cacheRead: 2235456, cacheWrite: 0 },
        { cliId: 'agy', ...D, model: 'Gemini 4 Hydrogen', requests: 103, sessions: 9, input: 1160400, output: 111017, cacheRead: 11419012, cacheWrite: 0 },
      ];
      // 模型很多的情形：再补 17 行，验证弹窗内容超出高度时出现滚动
      if (!empty && window.usageMany) for (let i = 0; i < 17; i++) rows.push({ cliId: 'claude', ...D, model: 'Model ' + i, requests: 5, sessions: 1, input: 1000, output: 2000, cacheRead: 3000, cacheWrite: 0 });
      return { generatedAt: Date.now(), weekStart: monday.getTime(), accounts, rows, days };
    };
    // 状态栏系统资源的宽值：CPU 100%、内存 31.9 GiB、上行 999 KiB/s、下行 99.9 MiB/s
    window.fakeStats = { cpuPercent: 100, gpuPercent: 100, memUsedBytes: 31.9 * 1024 ** 3, memTotalBytes: 32 * 1024 ** 3, netUpBytesPerSec: 999 * 1024, netDownBytesPerSec: 99.9 * 1024 ** 2 };
    const root = createRoot(document.getElementById('root'));
    function CaptionProbe({ depth, color }) {
      useTitleBarOverlay([color]);
      return <>
        <header className="h-11" style={{ backgroundColor: color }} />
        <Modal isOpen variant="drawer" title="Drawer" titleId="drawer" onClose={() => {}}>Drawer</Modal>
        {Array.from({ length: depth }, (_, i) => <Modal key={i} isOpen title="Dialog" titleId={'dialog-' + i} onClose={() => {}}>Dialog</Modal>)}
      </>;
    }
    window.probeCaption = (depth, color = '#323232') => {
      flushSync(() => root.render(<CaptionProbe depth={depth} color={color} />));
    };
    window.drawLearning = () => {
      flushSync(() => root.render(<div />));
      flushSync(() => root.render(<main className="workbench-ui h-screen overflow-auto bg-canvas p-6 text-fg"><LearningStats /></main>));
    };
    window.events = [];
    const CLIS = [
      { id: 'codex', name: 'Codex', icon: 'codex', defaultCommand: 'codex' },
      { id: 'claude', name: 'Claude Code', icon: 'claude', defaultCommand: 'claude' },
      { id: 'terminal', get name() { return t('系统终端'); }, icon: 'terminal', defaultCommand: 'powershell.exe' },
    ];
    window.draw = (status = 'running', accountName, quotaOverride) => {
      const task = { id: 'task', groupId: 'codex', title: 'Task 1: UI regression', status, cwd: 'D:/GitHub/OneAI', createdAt: 1 };
      const group = CLIS[0];
      const baseQuota = { status: 'normal', cliName: 'Codex', model: 'gpt-5-codex', effort: 'high', tokens: 823_000, tokenInput: 335_000, tokenOutput: 167_000, tokenCache: 321_000, cacheHitPercent: 99, ctxPercent: 62, ctxTokens: 292_617, ctxWindow: 475_000, costUsd: 0.24, fiveHourPercent: 82, sevenDayPercent: 65, fiveHourResetsIn: '2h 45m', sevenDayResetsOn: '3d 22h 16m', fiveHourResetAt: new Date(2040, 10, 25, 6, 43).getTime(), sevenDayResetAt: new Date(2040, 10, 30, 20, 52).getTime() };
      const quota = quotaOverride ? { ...baseQuota, ...quotaOverride } : baseQuota;
      flushSync(() => root.render(<div className="workbench-ui flex h-screen">
        <Sidebar isCollapsed={false} clis={CLIS} folders={[{ path: task.cwd, isExpanded: true }]} tasks={[task]} activeTaskId={task.id}
          onAddFolder={() => {}} onSelectTask={() => window.events.push('select')} onToggleFolder={() => window.events.push('toggle')}
          onReorderFolder={() => {}} onNewTask={() => {}} onCloseTask={() => window.events.push('close')} onRenameTask={(_id, title) => window.events.push('rename:' + title)} />
        <div className="flex flex-1 min-w-0 flex-col"><Topbar onWorkspaceTools={() => {}} isSidebarCollapsed={false} onToggleSidebar={() => {}} currentGroup={group} activeTask={task} accountName={accountName} language={getLanguage()}
          onOpenSearch={() => window.events.push('search')}
          onClearScreen={() => {}} onRestartSession={async () => {}} onExportLogs={async () => ({ success: true })} onOpenHistory={() => {}} onToggleFileTree={() => window.events.push('file-tree')} />
          <div className="flex-1" />
          <StatusBar quota={quota} showQuota taskTitle="Task 1" taskStatus={status} dateVisible={!window.hideDate} onRefreshQuota={async () => {}}
            onHandoffTask={() => window.events.push('statusbar-handoff')}
            onDismissHandoffHint={() => window.events.push('statusbar-handoff-dismiss')}
            relayHint={window.relayHint}
            language={getLanguage()} /></div>
      </div>));
      window.pushStats?.(window.fakeStats);
    };
    window.drawQuota = (quota) => window.draw('running', undefined, quota);
    // 截图遮罩：假的截图接口，发送时记录目标任务
    window.drawScreenshot = (targets) => {
      Object.assign(window.electronAPI, {
        screenshotCapture: async () => ({ ok: true }),
        screenshotFinish: async () => ({ ok: true, path: 'C:/Temp/OneAI_Images/paste_1.png' }),
        screenshotCancel: async () => ({ ok: true }),
      });
      flushSync(() => root.render(<div />));
      flushSync(() => root.render(<div className="workbench-ui h-screen"><ScreenshotOverlay canSendToTask sendTargets={targets}
        onSendToTask={(filePath, taskId) => window.events.push('shot-send:' + filePath + ':' + (taskId || 'current'))}
        onClose={() => window.events.push('shot-close')} /></div>));
    };
    window.draw();
    // Kimi 风格界面：输入框、底边框和状态栏；真实光标停在输入行最右端（line）或状态栏右下角（status）。
    // 记录 textarea 每次样式变化后的位置，供输入法定位回归检查使用。
    window.imeProbe = async (mode, kind = 'kimi') => {
      const host = document.body.appendChild(document.createElement('div'));
      host.style.cssText = 'position:fixed;left:0;top:0;width:1000px;height:600px';
      const term = new Terminal({ cols: 100, rows: 30 });
      term.open(host);
      attachImeAnchor(term, host, IME_ANCHOR_FINDERS[kind]);
      const cursor = mode === 'line' ? '\x1b[21;99H' : '\x1b[23;100H';
      const screenText = '\x1b[?25l\x1b[20;1H╭' + '─'.repeat(98) + '╮\x1b[21;1H│ > 你好\x1b[21;100H│\x1b[22;1H╰' + '─'.repeat(98) + '╯\x1b[23;1H kimi-k2' + cursor;
      await new Promise(done => term.write(screenText, done));
      term.focus();
      await new Promise(r => setTimeout(r, 100));
      const cell = host.querySelector('.xterm-screen').clientWidth / term.cols;
      const seen = new Set();
      const read = () => seen.add(Math.round(term.textarea.getBoundingClientRect().left / cell) + ',' + Math.round(term.textarea.getBoundingClientRect().top / (host.querySelector('.xterm-screen').clientHeight / term.rows)));
      read();
      new MutationObserver(read).observe(term.textarea, { attributes: true, attributeFilter: ['style'] });
      window.imeProbeDone = () => { host.remove(); disposeTerminalSafely(term); return [...seen]; };
    };
    // 侧栏交互：OneAI 文件夹里 a 为当前任务、b 为后台待查看任务；sports 里有一个 Claude 任务；empty 没有任务
    const keyOf = (p) => p.toLowerCase().split('/').join(String.fromCharCode(92));
    const mkTask = (id, groupId, cwd, extra = {}) => ({ id, groupId, title: id, status: 'idle', cwd, createdAt: 1, ...extra });
    // withMusic：带一条在线音乐，用于检查折叠侧栏时播放器不被卸载
    const MUSIC_STREAMS = [{ id: 'm1', name: 'Test radio', url: 'https://example.com/test.mp3' }];
    // 「运行中」总览：r1 当前任务有快照，r2 待查看且暂无输出，r3 从未打开（无快照）
    window.drawRunningOverview = (empty = false) => {
      const tasks = empty ? [] : [
        mkTask('r1', 'codex', 'D:/GitHub/OneAI', { title: 'Fix login', status: 'running' }),
        mkTask('r2', 'claude', 'D:/sports', { title: 'Write docs', status: 'waiting' }),
        mkTask('r3', 'codex', 'D:/GitHub/OneAI', { title: 'Never opened', status: 'idle' }),
      ];
      const cliMap = new Map(CLIS.map((c) => [c.id, c]));
      flushSync(() => root.render(<div className="workbench-ui relative flex h-screen w-[1100px]">
        <RunningOverview tasks={tasks} cliOf={(task) => cliMap.get(task.groupId)} activeTaskId="r1" unreadTaskIds={new Set(['r2'])}
          snapshots={{ r1: ['> npm test', '', 'all 75 passed'], r2: [] }}
          gitBranches={{ [keyOf('D:/GitHub/OneAI')]: 'main' }} taskModels={{ r1: { model: 'gpt-6-codex', effort: 'high' }, r2: { model: 'claude-sonnet-4-6' } }} summaries={{ r1: { text: 'run the tests' } }}
          onSelectTask={(id) => window.events.push('select:' + id)} onClose={() => window.events.push('close-running')} />
      </div>));
    };
    window.drawHomeGreeting = (greetingMessages) => flushSync(() => root.render(<div className="workbench-ui"><HomeGreeting greetingMessages={greetingMessages} /></div>));
    window.drawHomeStart = (paused = false) => flushSync(() => root.render(
      <div className="workbench-ui home-viewport relative flex h-[760px] w-[1100px] items-center justify-center overflow-hidden">
        <HomeStart
          folderName="OneAI"
          branch="main"
          recent={[]}
          clis={CLIS.slice(0, 4).map((cli) => ({ id: cli.id, name: cli.name, icon: cli.icon, command: cli.defaultCommand, onStart: () => {}, onCustomize: () => {} }))}
          paused={paused}
          onNewProject={() => {}}
        />
      </div>
    ));
    window.drawSidebar = (isCollapsed = false, withMusic = false, customWidth = null, isDashboardActive = false, runningIds = [], greetingOpts = null) => {
      const runningSet = new Set(runningIds);
      const st = (id, fallback = 'idle') => runningSet.has(id) ? 'running' : fallback;
      const tasks = [mkTask('side-a', 'codex', 'D:/GitHub/OneAI', { title: 'Side a', status: st('side-a') }), mkTask('side-b', 'codex', 'D:/GitHub/OneAI', { title: 'Side b', status: st('side-b') }), mkTask('side-c', 'claude', 'D:/sports', { title: 'Side c', status: st('side-c') }), mkTask('side-d', 'claude', 'D:/sports', { title: 'Side d', status: st('side-d', 'stopped') }), mkTask('side-t', 'terminal', 'D:/sports', { title: 'Side t', status: st('side-t') })];
      const folders = window.sidebarFolders ?? [{ path: 'D:/GitHub/OneAI', isExpanded: true }, { path: 'D:/sports', isExpanded: true }, { path: 'D:/empty', isExpanded: true }];
      flushSync(() => root.render(<div className="workbench-ui flex h-screen">
        <Sidebar isCollapsed={isCollapsed} isDashboardActive={isDashboardActive} width={customWidth} clis={CLIS} folders={folders} tasks={tasks} activeTaskId="side-a" unreadTaskIds={new Set(['side-a', 'side-b'])}
          gitBranches={{ [keyOf('D:/GitHub/OneAI')]: 'main', [keyOf('D:/sports')]: 'feature/x' }}
          workStartTime={greetingOpts?.workStartTime}
          workEndTime={greetingOpts?.workEndTime}
          greetingMessages={greetingOpts?.greetingMessages}
          onOpenHome={greetingOpts?.home ? () => window.events.push('home') : undefined}
          onOpenRunning={greetingOpts?.running ? () => window.events.push('open-running') : undefined} isRunningActive={greetingOpts?.runningActive === true}
          summaries={{ 'side-a': { text: 'Fix the login bug', sessionId: 'sess-side-a' }, 'side-b': { text: null }, 'side-c': { text: 'long '.repeat(40).trim() } }}
          taskModels={{ 'side-a': { model: 'gpt-6-codex', effort: 'high' }, 'side-c': { model: 'model-' + 'x'.repeat(80) } }}
          onResizeWidth={(w) => window.events.push('resize:' + w)} onResetWidth={() => window.events.push('reset-width')}
          onToggleCollapse={() => window.events.push('toggle-collapse')}
          onToggleAllFolders={(expand) => window.events.push('toggle-all:' + expand)}
          onClearStoppedTasks={(p) => window.events.push('clear-stopped:' + p)}
          onAddFolder={() => window.events.push('add-folder')} onOpenSettings={() => window.events.push('open-settings')} onStartScreenshot={() => window.events.push('screenshot')} onOpenDashboard={() => window.events.push('open-dashboard')} onSelectTask={(id) => window.events.push('select:' + id)}
          onToggleFolder={(p) => window.events.push('toggle:' + p)} onOpenFolderTree={(p) => window.events.push('open-tree:' + p)} onReorderFolder={(s, t) => window.events.push('reorder-folder:' + s + '>' + t)}
          onToggleFolderPin={(p) => window.events.push('pin-folder:' + p)}
          onNewTask={(p, cli, acc) => window.events.push('quick:' + p + ':' + cli + (acc ? ':' + acc : ''))} onCustomNewTask={(p) => window.events.push('custom:' + p)}
          onCloseTask={(id) => window.events.push('close:' + id)} onRenameTask={() => {}}
          onReviewTask={(taskId, cliId, acc, _status, opts) => window.events.push('review:' + taskId + ':' + cliId + (acc ? ':' + acc : '') + (opts ? '|' + opts.scope + '|' + (opts.focus || '') : ''))}
          onHandoffTask={(taskId, cliId, acc) => window.events.push('handoff:' + taskId + ':' + cliId + (acc ? ':' + acc : ''))}
          onOpenPromptHistory={(id) => window.events.push('prompt-history:' + id)} canOpenPromptHistory={(task) => task.groupId !== 'terminal'}
          onReorderTask={(s, t) => window.events.push('reorder:' + s + '>' + t)}
          onRestartTask={(id) => window.events.push('restart:' + id)} onOpenFolder={(p) => window.events.push('open:' + p)} onRemoveFolder={(p) => window.events.push('remove:' + p)}
          onOpenHistory={() => window.events.push('history')}
          musicStreams={withMusic ? MUSIC_STREAMS : undefined} />
      </div>));
    };
    // 多账号：侧栏徽标与菜单、新建任务弹窗、设置页账号管理
    window.accountsFixture = [{ id: 'acc-alt', cliId: 'codex', name: 'alt', configDir: 'C:/Users/me/.codex-alt' }];
    window.drawAccountSidebar = () => {
      const tasks = [mkTask('acc-plain', 'codex', 'D:/GitHub/OneAI'), mkTask('acc-with', 'codex', 'D:/GitHub/OneAI', { accountId: 'acc-alt' }), mkTask('acc-gone', 'codex', 'D:/GitHub/OneAI', { accountId: 'acc-deleted' })];
      flushSync(() => root.render(<div className="workbench-ui flex h-screen">
        <Sidebar isCollapsed={false} clis={CLIS} folders={[{ path: 'D:/GitHub/OneAI', isExpanded: true }]} tasks={tasks} activeTaskId="acc-plain" accounts={window.accountsFixture}
          onAddFolder={() => {}} onSelectTask={() => {}} onToggleFolder={() => {}} onReorderFolder={() => {}}
          onNewTask={(p, cli, acc) => window.events.push('quick:' + p + ':' + cli + (acc ? ':' + acc : ''))} onCustomNewTask={() => {}} onCloseTask={() => {}}
          onHandoffTask={(taskId, cliId, acc) => window.events.push('handoff:' + taskId + ':' + cliId + (acc ? ':' + acc : ''))} />
      </div>));
    };
    window.drawRuntimeSidebar = () => {
      const wt = { path: 'D:/GitHub/OneAI.worktrees/fix-1a2b', root: 'D:/GitHub/OneAI', folder: 'D:/GitHub/OneAI', branch: 'oneai/fix-1a2b', base: 'main' };
      const tasks = [
        mkTask('rt-wt', 'codex', wt.path, { title: 'Worktree task', status: 'waiting', worktree: wt, busyMs: 12 * 60000 + 3000 }),
        mkTask('rt-plain', 'terminal', 'D:/GitHub/OneAI', { title: 'Plain task', status: 'idle' }),
        mkTask('rt-running', 'terminal', 'D:/GitHub/OneAI', { title: 'Running task', status: 'running' }),
        mkTask('rt-idle', 'terminal', 'D:/GitHub/OneAI', { title: 'Idle task', status: 'stopped' }),
      ];
      window.electronAPI.readGitWorktreeStats = async (list) => Object.fromEntries(list.map((w) => [w.path, { added: 120, deleted: 34, files: 5, uncommitted: 0, commits: 2 }]));
      window.electronAPI.getSessionPorts = async (ids) => (ids.includes('rt-plain') ? { 'rt-plain': [3000, 5173, 8080] } : {});

      flushSync(() => root.render(<div className="workbench-ui flex h-screen">
        <Sidebar isCollapsed={false} clis={CLIS} folders={[{ path: 'D:/GitHub/OneAI', isExpanded: true }]} tasks={tasks} activeTaskId="rt-idle"
          unreadTaskIds={new Set(['rt-plain', 'rt-running'])}
          attentionSince={{ 'rt-wt': Date.now() - 10 * 60000, 'rt-plain': Date.now() - 2 * 60000 }}
          summaries={{ 'rt-wt': { text: 'Refactor auth', costUsd: 0.4234 } }}
          onAddFolder={() => {}} onSelectTask={(id) => window.events.push('select:' + id)} onToggleFolder={() => {}} onReorderFolder={() => {}}
          onNewTask={() => {}} onCustomNewTask={() => {}} onCloseTask={() => {}} onWorktreeAction={(id, action) => window.events.push('worktree:' + action + ':' + id)} />
      </div>));
    };
    window.drawNewTask = (accounts, initialAccountId, gitBranch = null) => {
      const existing = [mkTask('n1', 'codex', 'D:/GitHub/OneAI', { title: 'Task 4' }), mkTask('n2', 'codex', 'D:/other', { title: 'Task 9' })];
      flushSync(() => root.render(<div className="workbench-ui h-screen">
        <button id="outside-modal-btn" type="button">outside</button>
        <NewTaskModal isOpen onClose={() => {}} clis={CLIS} initialCliId="codex" initialAccountId={initialAccountId} folderPath="D:/GitHub/OneAI" tasks={existing} accounts={accounts} gitBranch={gitBranch}
          onCreate={async (cli, title, command, cwd, accountId, useWorktree) => { window.events.push('create:' + cli + ':' + (accountId || 'default') + ':' + title + ':' + command + ':' + cwd + (useWorktree ? ':worktree' : '')); return { success: true }; }} />
      </div>));
    };
    function SettingsHarness({ initialCustomClis = [], detected = { codex: true, claude: true, grok: true, kimi: false } }) {
      const [settings, setSettings] = React.useState({ theme: 'dark', glassMaterial: 'tinted', workspaceAtmosphere: DEFAULT_ATMOSPHERE, workspaceBackgroundPreset: 'none', workspaceBackgroundImage: '', workspaceBackgroundOpacity: 32, workspaceBackgroundBlur: 0, voiceReminderEnabled: true, workReminderHours: 1, workStartTime: '09:00', workEndTime: '18:00', greetingMessages: { morning: '', noon: '', afternoon: '', evening: '' }, terminalFontSize: 15, terminalLineHeight: 1.3, uiScale: 'comfortable', terminalCursorStyle: 'bar', terminalCursorBlink: true, previewMinimap: true, treeCliDefaultCollapsed: true, musicDirectory: '', musicPlayerVisible: true, musicStreams: [], topbarDateVisible: true, language: 'zh-CN', onboardingDone: true, accounts: [], customClis: initialCustomClis });
      setLanguage(settings.language);
      window.currentSettings = () => settings;
      window.currentCustomClis = () => settings.customClis;
      window.currentAccounts = () => settings.accounts;
      const customBgUrl = settings.workspaceBackgroundPreset === 'custom' && settings.workspaceBackgroundImage
        ? 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
        : null;
      return <>
        <WorkspaceBackground preset={settings.workspaceBackgroundPreset} customImageUrl={customBgUrl} opacity={settings.workspaceBackgroundOpacity} blur={settings.workspaceBackgroundBlur} />
        <WorkspaceAtmosphereLayer atmosphere={settings.workspaceAtmosphere} theme={settings.theme === 'system' ? 'dark' : settings.theme} />
        <SettingsModal isOpen onClose={() => {}} settings={settings} onUpdateSettings={setSettings} onResetDefault={() => {}} onLoginAccount={(a) => window.events.push('login:' + a.name)} onSwitchAgyAccount={() => window.events.push('agy-switch')}
          fallbackKnownClis={[{ id: 'codex', name: 'Codex', command: 'codex' }, { id: 'claude', name: 'Claude Code', command: 'claude' }, { id: 'opencode', name: 'OpenCode', command: 'opencode' }, { id: 'grok', name: 'Grok Build', command: 'grok' }]} installed={detected}
          onCustomClisChange={(list) => setSettings((prev) => ({ ...prev, customClis: list }))} onRedetectClis={() => window.events.push('redetect')} onOpenCliInstaller={() => window.events.push('open-cli-installer')}
          onRunCliUpdate={(update) => window.events.push('settings-cli-update:' + update.cliId + ':' + update.command)} />
      </>;
    }
    function OnboardingHarness({ clis, mode = 'onboarding', initialLanguage = 'en' }) {
      const [language, setLang] = React.useState(initialLanguage);
      setLanguage(language);
      return <OnboardingModal isOpen mode={mode} language={language} onLanguageChange={(l) => { window.events.push('lang:' + l); setLang(l); }} detectedClis={clis} knownClis={knownClisFixture} defaultFolder="C:/Users/tester" onAddFolder={() => window.events.push('add-folder')} onRedetectClis={() => window.events.push('onboarding-redetect')} onRunCliUpdate={(update) => window.events.push('cli-update:' + update.cliId + ':' + update.command)} onFinish={() => window.events.push('onboarding-finish')} />;
    }
    window.setUiLanguage = setLanguage;
    window.getDateLocale = dateLocale;
    window.drawOnboarding = (clis, opts = {}) => flushSync(() => root.render(<div className="workbench-ui h-screen"><OnboardingHarness key={opts.resetKey} clis={clis} mode={opts.mode} initialLanguage={opts.initialLanguage} /></div>));
    window.drawBrandIcons = () => flushSync(() => root.render(
      <div id="brand-icon-grid" data-known-count={knownClisFixture.length} className="flex flex-wrap gap-2 p-2">
        {knownClisFixture.map((cli) => (
          <span key={cli.id} data-brand-icon={cli.id}><BrandIcon icon={cli.id} size={20} /></span>
        ))}
      </div>,
    ));
    window.drawSettings = (options) => flushSync(() => root.render(<div className="workbench-ui h-screen"><SettingsHarness {...options} /></div>));
    window.drawUsage = () => flushSync(() => root.render(<div className="workbench-ui h-screen"><UsageModal key={String(window.usageEmpty) + String(window.usageMany)} isOpen onClose={() => {}} accounts={[]} /></div>));
    window.drawDashboard = (withTasks = true) => {
      const clis = [...CLIS, { id: 'agy', name: 'Antigravity', icon: 'agy', defaultCommand: 'agy' }];
      const quotas = {
        agy: {
          cliId: 'agy', cliName: 'Antigravity', model: 'Orchestrator', effort: 'neon',
          fiveHourPercent: 93, fiveHourResetsIn: '2h 39m', sevenDayPercent: 98, sevenDayResetsOn: '5d 12h',
          quotaGroups: [
            { group: 'Gemini Models', fiveHourPercent: 93, fiveHourResetsIn: '2h 39m', sevenDayPercent: 98, sevenDayResetsOn: '5d 12h' },
            { group: 'Claude and GPT models', fiveHourPercent: 80, fiveHourResetsIn: '3h 10m', sevenDayPercent: 65, sevenDayResetsOn: '4d 1h' },
            { group: 'Gemini 4 Argon', fiveHourPercent: -1, fiveHourResetsIn: '--', sevenDayPercent: 100, sevenDayResetsOn: '6d 18h' },
          ],
          lastUpdated: Date.now(), status: 'normal',
        },
        codex: { cliId: 'codex', cliName: 'Codex', model: 'gpt-5.3-codex', fiveHourPercent: 85, fiveHourResetsIn: '1h 20m', sevenDayPercent: 72, sevenDayResetsOn: '3d 5h', lastUpdated: Date.now(), status: 'normal' },
        'acc-alt': { cliId: 'codex', cliName: 'Codex', model: 'gpt-5.3-codex', fiveHourPercent: 95, fiveHourResetsIn: '4h 0m', sevenDayPercent: 90, sevenDayResetsOn: '6d 0h', lastUpdated: Date.now(), status: 'normal' },
      };
      const tasks = withTasks ? [mkTask('dash-t1', 'codex', 'D:/GitHub/OneAI', { title: 'Task 1' })] : [];
      flushSync(() => root.render(<div className="workbench-ui flex h-screen">
        <Sidebar isCollapsed={false} isDashboardActive clis={clis} folders={[{ path: 'D:/GitHub/OneAI', isExpanded: true }]} tasks={tasks} activeTaskId={tasks[0]?.id ?? null}
          onAddFolder={() => {}} onOpenDashboard={() => window.events.push('open-dashboard')} onSelectTask={(id) => window.events.push('dashboard-task:' + id)}
          onToggleFolder={() => {}} onReorderFolder={() => {}} onNewTask={() => {}} onCloseTask={() => {}} />
        <div className="flex flex-1 flex-col min-w-0 h-full overflow-hidden">
          <Topbar onWorkspaceTools={() => {}} isSidebarCollapsed={false} onToggleSidebar={() => {}} currentGroup={clis[0]} activeTask={tasks[0] ?? null}
            isDashboardOpen onOpenHistory={() => {}} onToggleFileTree={() => {}} />
          <div className="flex-1 min-h-0 overflow-hidden">
            <DashboardView key={String(window.dashboardEmpty)} isActive accounts={window.accountsFixture} quotas={quotas} visibleClis={clis} tasks={tasks}
              onRefreshQuotas={async () => { window.events.push('dashboard-refresh-quotas'); }}
              onSelectTask={(id) => window.events.push('dashboard-task:' + id)}
              onBackToTerminal={() => window.events.push('dashboard-back')} />
          </div>
        </div>
      </div>));
    };
    window.drawHistory = (open, accounts, projectFolder) => flushSync(() => root.render(<div className="workbench-ui h-screen"><HistoryModal key={projectFolder} isOpen onClose={() => {}} onResume={(e) => window.events.push('resume:' + e.id + (e.accountId ? ':' + e.accountId : ''))} onEntriesChange={(list) => window.events.push('history-sync:' + list.length)} openHistoryIds={new Set(open)} accounts={accounts} projectFolder={projectFolder} /></div>));
    window.drawPromptHistory = (result, alive) => flushSync(() => root.render(<div className="workbench-ui h-screen"><PromptHistoryModal isOpen onClose={() => window.events.push('prompt-close')} taskTitle="Side a" icon="codex" lastOnly={false} loading={false} result={result} onReload={() => window.events.push('prompt-reload')} onInsert={alive ? (text) => window.events.push('prompt-insert:' + text) : undefined} /></div>));
    window.drawUpdateModal = (state) => flushSync(() => root.render(<div className="workbench-ui h-screen">
      <UpdateModal isOpen state={state} onClose={() => window.events.push('update-close')}
        onCheck={() => window.events.push('update-check')}
        onDownload={() => window.events.push('update-download')}
        onInstall={() => window.events.push('update-install')}
        onIgnoreVersion={(v) => window.events.push('update-ignore:' + v)}
        onOpenRelease={() => window.events.push('update-release')} />
    </div>));
    window.drawSidebarUpdate = (isCollapsed, updateState, ignoredUpdateVersion = '') => flushSync(() => root.render(<div className="workbench-ui flex h-screen">
      <Sidebar isCollapsed={isCollapsed} clis={[{ id: 'codex', name: 'Codex', icon: 'codex', defaultCommand: 'codex' }]}
        folders={[{ path: 'D:/GitHub/OneAI', isExpanded: true }]} tasks={[]} activeTaskId={null}
        updateState={updateState} ignoredUpdateVersion={ignoredUpdateVersion}
        onOpenUpdate={() => window.events.push('open-update')}
        onAddFolder={() => {}} onSelectTask={() => {}} onToggleFolder={() => {}} onReorderFolder={() => {}} onNewTask={() => {}} onCloseTask={() => {}} />
    </div>));
    window.drawFileTree = (isOpen = true, activePreviewPath = null, hasActiveTerminal = true, rootPath = 'D:/GitHub/OneAI', showModal = false) => flushSync(() => root.render(<div id="workspace-main" style={{ marginLeft: 240 }} className="workbench-ui relative flex h-screen">
      <div id="workspace-file-slot" className="contents" />
      <button id="tree-sidebar-probe" style={{ position: 'fixed', left: 20, top: 120 }} onClick={() => window.events.push('sidebar-click')}>Sidebar</button>
      <Modal isOpen={showModal} title="Overlay probe" titleId="tree-overlay-probe" onClose={() => window.events.push('overlay-close')}><button>Inside modal</button></Modal>
      <ProjectTreeDrawer isOpen={isOpen} onClose={() => window.events.push('tree-close')} rootPath={rootPath} gitBranch="main"
        onSendPrompt={prompt => { window.gitQuote = prompt; return true; }} activePreviewPath={activePreviewPath} hasActiveTerminal={hasActiveTerminal}
        onGitBranchChanged={(dir, branch) => window.events.push('tree-branch-changed:' + dir + '|' + branch)}
        onOpenGitCommit={() => window.events.push('tree-open-commit')}
        onOpenGitConflicts={() => window.events.push('tree-open-conflicts')}
        onPreviewFile={(cwd, filePath) => window.events.push('tree-preview:' + cwd + '|' + filePath)}
        onInsertPath={(relPath) => window.events.push('tree-insert:' + relPath)}
        onRevealInExplorer={(targetPath) => window.events.push('tree-reveal:' + targetPath)} />
    </div>));
    window.drawTreeCliPane = (collapsed = false, insertResult = undefined, workflow = 'code', projectRoot = 'D:/GitHub/OneAI') => flushSync(() => root.render(<div id="workspace-main" style={{ marginLeft: 240 }} className="workbench-ui relative flex h-screen">
      <div id="workspace-file-slot" className="contents" />
      <ProjectTreeDrawer isOpen onClose={() => window.events.push('tree-close')} rootPath={projectRoot} gitBranch="main"
        maximizeRequest={1} workflowOf={() => workflow} onSendPrompt={workflow === 'code' ? undefined : prompt => { window.creativePrompt = prompt; return true; }}
        hasActiveTerminal onPreviewFile={() => {}} onInsertPath={() => insertResult} />
      <WorkspaceCliPane
        embedded
        collapsed={collapsed}
        onToggleCollapse={() => window.events.push('cli-toggle')}
        activeTask={{ id: 't1', groupId: 'codex', title: 'Task 1', status: 'running', cwd: 'D:/GitHub/OneAI', createdAt: 1 }}
        activeCli={{ id: 'codex', name: 'Codex', icon: 'codex', defaultCommand: 'codex' }}
        switchableTasks={[]}
        onSelectTask={() => {}}
      >
        <div className="term-host flex-1 bg-canvas" />
      </WorkspaceCliPane>
    </div>));
    window.drawGitCommit = () => flushSync(() => root.render(<div className="workbench-ui h-screen">
      <GitCommitModal rootPath="D:/GitHub/OneAI"
        onClose={() => window.events.push('close-git-commit')}
        onOpenConflicts={() => window.events.push('commit-open-conflicts')}
        onCommitted={(branch) => window.events.push('git-committed:' + (branch || ''))} />
    </div>));
    window.drawGitConflicts = () => flushSync(() => root.render(<div className="workbench-ui h-screen">
      <GitConflictDiffModal rootPath="D:/GitHub/OneAI" onClose={() => window.events.push('close-git-conflicts')} />
    </div>));
    const splitRef = React.createRef();
    function FlowFixture({ tasks, ids, stacked, active }) {
      const refs = React.useRef(tasks);
      const [status, setStatus] = React.useState('waiting');
      const scopedTasks = [tasks[0], { ...tasks[1], id: 'foreign', cwd: 'D:/elsewhere' }, ...tasks.slice(1)];
      scopedTasks[0] = { ...tasks[0], status };
      const tools = useWorkspaceTools(refs, splitRef, id => window.selectedPane = id, scopedTasks);
      window.flowStatus = setStatus;
      window.flowInput = tools.onFlowInput;
      window.deliveryTest = { refs, view: splitRef, deliver: tools.props.deliver };
      const [flow, onFlow] = React.useState(false);
      const { steps, update } = tools.props;
      window.currentFlowSteps = steps;
      return <WorkspaceTools git={{ clis: [{ id: 'codex', name: 'Codex' }, { id: 'agy', name: 'Antigravity' }], accounts: [], pinned: ['agy'], run: (...args) => window.gitCall = args }} active={ids[active]} tasks={scopedTasks} layout={{ ids, stacked }} onClose={() => {}} onLayout={() => {}}
        flow={flow} onFlow={onFlow} steps={steps} update={update} snapshot={() => ['reviewed']}
        deliver={async (id, text) => { window.events.push(id + ':' + text); if (window.pauseFill) await new Promise(resolve => window.finishFill = resolve); return true; }} />;
    }
    window.drawSplit = (count, active, stacked = false, tools = false) => {
      const tasks = Array.from({ length: count }, (_, i) => ({ id: 'pane-' + i, groupId: i ? 'agy' : 'codex', title: 'Terminal ' + (i + 1), status: window.splitWaiting ? 'waiting' : 'running', cwd: 'D:/project', createdAt: 1 }));
      const ids = tasks.map(task => task.id);
      flushSync(() => root.render(<div className="workbench-ui flex h-screen">
        <TerminalViewport onFlowInput={(id, sent) => window.flowInput?.(id, sent)} ref={splitRef} tasks={tasks} activeTaskId={ids[active]} panes={ids} stacked={stacked} theme="dark"
          onPaneSelect={id => window.drawSplit(count, ids.indexOf(id), stacked)} />
        {tools && <FlowFixture tasks={tasks} ids={ids} stacked={stacked} active={active} />}
      </div>));
    };
    window.drawTermMany = (count, active) => {
      const tasks = Array.from({ length: count }, (_, i) => ({ id: 'many-' + i, groupId: 'terminal', title: 'm' + i, status: 'running', cwd: 'D:/GitHub/OneAI', createdAt: 1 }));
      flushSync(() => root.render(<div className="workbench-ui flex h-screen"><TerminalViewport theme="dark" tasks={tasks} activeTaskId={'many-' + active} /></div>));
    };
    window.termRef = React.createRef();
    // 记录 xterm 的每次写入（内容与时间），用来检查回显是否立即写入、隐藏终端是否延后写入
    window.xtermWrites = [];
    const originalWrite = Terminal.prototype.write;
    Terminal.prototype.write = function (data, callback) {
      if (typeof data === 'string' && data) window.xtermWrites.push({ data, at: performance.now() });
      return originalWrite.call(this, data, callback);
    };
    // 卸载当前界面：TerminalViewport 在挂载时订阅数据流，换掉 onSessionData 桩后需重新挂载
    window.clearRoot = () => flushSync(() => root.render(<div />));
    window.drawWorkbench = async () => {
      const { App } = await import('./src/renderer/src/App');
      flushSync(() => root.render(<App />));
    };
    // 两个任务：active 可见，另一个隐藏；用于检查隐藏终端的合并写入
    window.drawTermPair = (active) => {
      const tasks = ['pair-a', 'pair-b'].map((id) => ({ id, groupId: 'codex', title: id, status: 'running', cwd: 'D:/GitHub/OneAI', createdAt: 1 }));
      flushSync(() => root.render(<div className="workbench-ui flex h-screen"><TerminalViewport theme="dark" tasks={tasks} activeTaskId={active} /></div>));
    };
    window.drawTerm = (id, groupId = 'codex', status = 'running') => {
      const tasks = [{ id, groupId, title: id, status, cwd: 'D:/GitHub/OneAI', createdAt: 1 }];
      flushSync(() => root.render(<div className="workbench-ui flex h-screen">
        <button id="outside-button" type="button">outside</button>
        <TerminalViewport ref={window.termRef} theme="dark" tasks={tasks} activeTaskId={id} onQueuedPromptBlocked={(taskId, prompt, reason) => window.events.push('blocked:' + reason + ':' + prompt)} />
      </div>));
    };
    window.drawPreview = (line, openedAt, minimap = true, width = 400, containerWidth = null, filePath = "a.ts") => {
      flushSync(() => root.render(<div className="workbench-ui flex h-screen" style={containerWidth ? { width: containerWidth + 'px' } : undefined}>
        {containerWidth && <main id="narrow-term-probe" className="flex-1 min-w-0 h-full" />}
        <FilePreviewPanel cwd="D:/x" filePath={filePath} line={line} openedAt={openedAt} minimap={minimap} width={width} onResize={(w) => window.events.push('preview-resize:' + w)} onResetWidth={() => window.events.push('preview-reset')} onClose={() => {}} />
      </div>));
    };
    window.drawReviewPreview = (file, workflow, at, overrides) => flushSync(() => root.render(
      <div className="workbench-ui flex h-screen justify-center">
        <FilePreviewPanel key={at} cwd="D:/review" filePath={file} width={620} onResize={() => {}} onClose={() => {}} workflow={workflow}
          reviewTargets={{ activeId: 'main', tasks: [{ id: 'main', title: 'Main' }, { id: 'reviewer', title: 'Reviewer' }],
            insert: (id, prompt) => { window.reviewInsert = { id, prompt }; return true; }, ...overrides }} />
      </div>
    ));
    window.drawScriptActions = () => flushSync(() => root.render(
      <div className="workbench-ui flex h-screen">
        <ScriptActions cwd="D:/review" onClose={() => window.events.push('actions-close')}
          onRun={async (label, command) => { window.events.push('action:' + label + ':' + command); return true; }} />
      </div>
    ));
    window.drawArtifactShelf = (scan, reviewTargets) => flushSync(() => root.render(
      <div className="workbench-ui flex h-screen">
        <ArtifactShelf cwd="D:/review" output="out" scan={scan} reviewTargets={reviewTargets}
          onChangeOutput={(folder) => { window.events.push('artifact-dir:' + folder); return folder === 'exports'; }}
          onClose={() => window.events.push('artifact-close')} onOpenFile={(file) => window.events.push('artifact-open:' + file)} />
      </div>
    ));
    window.drawImageGrid = () => flushSync(() => root.render(<div className="workbench-ui h-screen">
      <ImageGrid cwd="D:/review" directory="images" onClose={() => {}}
        onOpen={(entry) => window.events.push('grid-open:' + entry.relPath)}
        onInsert={(prompt) => { window.gridPrompt = prompt; return true; }} />
    </div>));
    // 发送到任务：记录预览面板交给任务终端的提示词，sendOk 模拟当前任务是否在运行
    window.drawSendPreview = (filePath, openedAt, sendOk = true) => {
      window.sentPrompts = [];
      flushSync(() => root.render(<div className="workbench-ui flex h-screen">
        <FilePreviewPanel key={openedAt} cwd="D:/x" filePath={filePath} openedAt={openedAt} width={520} onResize={() => {}} onClose={() => {}} onSendPrompt={(prompt) => { window.sentPrompts.push(prompt); return sendOk; }} />
      </div>));
    };
    // 跨文件跳转：面板按 onNavigate 换文件，模拟 App 的行为
    function NavPreviewHarness({ start }) {
      const [target, setTarget] = React.useState({ path: start, line: undefined, at: 1 });
      return <FilePreviewPanel cwd="D:/x" filePath={target.path} line={target.line} openedAt={target.at} width={500} onResize={() => {}} onClose={() => {}}
        onNavigate={(path, line) => { window.events.push('navigate:' + path + ':' + line); setTarget((t) => ({ path, line, at: t.at + 1 })); }} />;
    }
    window.drawNavPreview = (start) => flushSync(() => root.render(<div className="workbench-ui flex h-screen"><NavPreviewHarness key={start + Math.random()} start={start} /></div>));
    // 链接定位：返回 text 中 needle 对应的链接范围
    window.linkProbe = async (cols, text, needle, row) => {
      const host = document.body.appendChild(document.createElement('div'));
      host.style.cssText = 'position:fixed;left:0;top:0;width:1000px;height:600px';
      const term = new Terminal({ cols, rows: 10 });
      term.open(host);
      await new Promise(done => term.write(text, done));
      const logical = getLogicalLine(term, row);
      const range = logical && matchToLinkRange(logical, logical.text.indexOf(needle), needle.length, row);
      host.remove(); disposeTerminalSafely(term);
      return range;
    };
    window.resolveAmbientDpr = resolveAmbientDpr;
    window.disposeTerminalSafely = disposeTerminalSafely;
    window.TerminalCtor = Terminal;
  `, resolveDir: process.cwd(), loader: 'tsx' },
  bundle: true, outfile: new URL('fixture.js', dir).pathname.replace(/^\/(\w:)/, '$1'), platform: 'browser',
});
await build({
  entryPoints: ['src/main/usage-stats.ts'],
  bundle: true, platform: 'node', format: 'cjs', external: ['electron', 'fzstd'],
  outfile: new URL('usage-stats.cjs', dir).pathname.replace(/^\/(\w:)/, '$1'),
});
const css = await postcss([tailwind(config)]).process(await fs.readFile('src/renderer/src/index.css', 'utf8'), { from: 'src/renderer/src/index.css' });
await fs.writeFile(new URL('fixture.css', dir), css.css + await fs.readFile('node_modules/@xterm/xterm/css/xterm.css', 'utf8'));
await fs.writeFile(new URL('fixture.html', dir), '<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="fixture.css"></head><body><div id="root"></div><script src="fixture.js"></script></body></html>');
await fs.writeFile(new URL('electron-check.cjs', dir), `
const { app, BrowserWindow } = require('electron');
const testProfile = require('node:fs').mkdtempSync(require('node:path').join(__dirname, 'profile-'));
app.setPath('userData', testProfile);
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: 1440, height: 900, webPreferences: { backgroundThrottling: false } });
  win.webContents.setAudioMuted(true);
  win.webContents.on('console-message', (_event, level, message) => { if (level >= 3) console.error(message); });
  const origExecJs = win.webContents.executeJavaScript.bind(win.webContents);
  win.webContents.executeJavaScript = async (code, ...args) => {
    try { return await origExecJs(code, ...args); }
    catch (error) { console.error('FAILED_SCRIPT_START>>>' + String(code).slice(0, 400) + '<<<FAILED_SCRIPT_END'); throw error; }
  };
  try {
    await win.loadFile(require('node:path').join(__dirname, 'fixture.html'));
    if (process.env.ONEAI_CHECK_SPLIT) {
      const run = code => win.webContents.executeJavaScript('(async () => {' + code + '})()');
      const snap = async name => {
        await win.webContents.capturePage();
        await run("document.querySelectorAll('.modal-overlay, .modal-panel').forEach(el => el.getAnimations().forEach(a => a.finish()))");
        await new Promise(resolve => setTimeout(resolve, 360));
        require('node:fs').writeFileSync(require('node:path').join(__dirname, name + '.png'), (await win.webContents.capturePage()).resize({ width: 800 }).toPNG());
      };
      await run(\`
        Object.assign(window.electronAPI, {
          getSessionBuffer: async id => 'PS D:/project> echo ' + id, writeSession: async () => true,
          resizeSession: async () => {}, onSessionData: () => () => {}, onSessionExit: () => () => {}
        });
        drawSplit(4, 0);
      \`);
      await snap('split');
      await run(\`
        const panes = document.querySelectorAll('[data-pane]');
        if (panes.length !== 4 || panes[3].offsetTop < 300 || panes[3].offsetLeft < 500) throw Error('grid');
        window.firstPane = panes[0];
        panes[2].dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      \`);
      await snap('focus');
      await run(\`
        if (!document.activeElement.closest('#terminal-pane-2')) throw Error('focus');
        drawSplit(2, 0, true);
      \`);
      await snap('stack');
      await run(\`
        if (firstPane.clientWidth < 1000 || document.querySelectorAll('[data-pane]').length !== 2) throw Error('stack');
        drawSplit(2, 0);
      \`);
      await snap('columns');
      await run(\`
        if (firstPane.clientWidth > 800 || firstPane.clientHeight < 600) throw Error('columns');
        drawSplit(1, 0);
      \`);
      await snap('single');
      await run(\`
        if (firstPane !== document.querySelector('[data-pane]') || firstPane.clientWidth < 1000) throw Error('restore');
        drawSplit(4, 0, false, true);
      \`);
      await snap('tools');
      await run(\`
        window.clickFlow = async label => {
          const button = [...document.querySelectorAll('[role=dialog] button')].find(item => item.textContent === label);
          if (!button || button.disabled) throw Error(label);
          button.click();
          await new Promise(resolve => setTimeout(resolve, 30));
        };
        window.fillFlow = (label, value) => {
          const input = document.querySelector('[aria-label="' + label + '"]');
          Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value').set.call(input, value);
          input.dispatchEvent(new Event('input', { bubbles: true }));
        };
        await clickFlow('协作流程');
        await clickFlow('添加步骤');
        fillFlow('步骤名称', '实现功能');
        fillFlow('步骤提示词', '完成开发');
        await new Promise(resolve => setTimeout(resolve, 30));
        await clickFlow('填入任务，不发送');
        if (!document.body.textContent.includes('待发送') || document.querySelector('[aria-label="交接结果"]')) throw Error('unsubmitted draft treated as result');
      \`);
      await snap('flow-filled');
      await run(\`
        await clickFlow('标记失败');
        await clickFlow('重新填入');
        const write = window.electronAPI.writeSession;
        await deliveryTest.view.current.insertTextToTerminal('pane-0', 'failed step');
        window.electronAPI.writeSession = async () => false;
        const enter = () => document.querySelector('#terminal-pane-0 textarea').dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Enter', code: 'Enter', keyCode: 13 }));
        enter();
        await new Promise(resolve => setTimeout(resolve, 80));
        if (!document.body.textContent.includes('待重试')) throw Error('failed write advanced');
        window.electronAPI.writeSession = write;
        await clickFlow('重新填入');
        await deliveryTest.view.current.insertTextToTerminal('pane-0', 'cancel me');
        document.querySelector('#terminal-pane-0 textarea').dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'u', code: 'KeyU', keyCode: 85, ctrlKey: true }));
        await new Promise(resolve => setTimeout(resolve, 80));
        if (!document.body.textContent.includes('待重试')) throw Error('draft cancellation');
        await clickFlow('重新填入');
        if (document.querySelector('[aria-label="接收任务"] option[value=foreign]')) throw Error('foreign project visible');
        await deliveryTest.view.current.insertTextToTerminal('pane-0', 'first step');
        const input = document.querySelector('#terminal-pane-0 textarea');
        input.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Enter', code: 'Enter', keyCode: 13 }));
        await new Promise(resolve => setTimeout(resolve, 100));
        if (!document.body.textContent.includes('已发送')) throw Error('missing sent state');
        flowStatus('running');
        await new Promise(resolve => setTimeout(resolve, 80));
        if (!document.body.textContent.includes('运行中') || document.querySelector('[aria-label="交接结果"]')) throw Error('premature approval');
      \`);
      await snap('flow-running');
      await run(\`
        flowStatus('waiting');
        await new Promise(resolve => setTimeout(resolve, 80));
        await clickFlow('读取当前屏幕');
      \`);
      await snap('flow-pending');
      await run(\`
        await clickFlow('确认结果');
        await clickFlow('添加步骤');
        fillFlow('步骤名称', '复核改动');
        fillFlow('步骤提示词', '检查边界条件，给出测试建议。');
        document.querySelector('[role=dialog] details').open = true;
      \`);
      await snap('flow');
      await run(\`
        await clickFlow('填入任务，不发送');
        if (!window.events.at(-1).startsWith('pane-1:') || !window.events.at(-1).includes('reviewed')) throw Error('handoff');
        await clickFlow('添加步骤');
        fillFlow('步骤名称', '测试');
        fillFlow('步骤提示词', '测试');
        await new Promise(resolve => setTimeout(resolve, 30));
        const button = [...document.querySelectorAll('button')].find(el => el.textContent === '填入任务，不发送');
        if (!button.disabled) throw Error('pending dependency');
        document.querySelector('fieldset input[type=checkbox]:checked').click();
        window.pauseFill = true;
        await clickFlow('填入任务，不发送');
        window.flowInput('pane-1', true);
        await new Promise(resolve => setTimeout(resolve, 80));
        if (window.currentFlowSteps[1].status !== 'running') throw Error('peer submission not observed');
        window.pauseFill = false;
        window.finishFill();
        await new Promise(resolve => setTimeout(resolve, 80));
        if (window.currentFlowSteps[1].status !== 'running' || window.currentFlowSteps[2].status !== 'filled') throw Error('late fill overwrote peer');
        if (window.events.at(-1).includes('reviewed')) throw Error('unexpected result');
      \`);
      await run(\`
        const { refs, view, deliver } = window.deliveryTest;
        const target = refs.current[1];
        const writes = [];
        window.electronAPI.writeSession = async (id, data) => { writes.push([id, data]); return true; };
        const send = () => deliver(target.id, 'review' + String.fromCharCode(13, 10, 27) + 'this', 'D:/project');
        if (await send()) throw Error('busy destination');
        target.status = 'waiting';
        if (await deliver(target.id, 'wrong directory', 'D:/other')) throw Error('cross-project write');
        const original = view.current.readScreenSnapshot;
        view.current.readScreenSnapshot = () => ['Press enter to approve'];
        if (await send()) throw Error('approval destination');
        view.current.readScreenSnapshot = original;
        if (writes.length || !await send()) throw Error('idle destination');
        if (writes.length !== 1 || writes[0][0] !== 'pane-1' || writes[0][1] !== 'review  this'
          || window.selectedPane !== 'pane-1') throw Error('unexpected terminal input');
        if (await send() || writes.length !== 1) throw Error('draft overwrite');
        window.splitWaiting = true;
        drawSplit(4, 0, false, true);
        await new Promise(resolve => setTimeout(resolve, 60));
        const before = writes.length;
        if (!await view.current.sendPromptToTask('pane-0', 'write note') || writes.length !== before + 2
          || writes.at(-1)[1] !== String.fromCharCode(13)) throw Error('handoff submission');
        const interrupted = view.current.sendPromptToTask('pane-2', 'write note');
        await new Promise(resolve => setTimeout(resolve, 40));
        await view.current.insertTextToTerminal('pane-2', 'manual');
        if (await interrupted || writes.at(-1)[1] !== 'manual') throw Error('handoff interrupted');
      \`);
      await run(\`
        window.electronAPI.listLocalGitBranches = async () => ({ ok: true, currentBranch: 'main', branches: ['main', 'dev'] });
        window.electronAPI.readGitStatus = async () => ({ ok: true, branch: 'main', insertions: 1, deletions: 1, entries: [{}] });
        window.electronAPI.browseGit = async (_, q) => q.kind === 'log'
          ? { commits: [{ hash: 'abc12345', title: 'Update project settings', date: '2026-12-01', refs: 'main', parents: [] }] }
          : q.kind === 'files' ? { root: 'D:/project', files: [{ path: q.hash ? 'history.ts' : 'settings.ts', code: 'M', plus: '1', minus: '1' }] }
          : { diff: ['@@ -1,3 +1,3 @@', ' export const settings = {', '-  limit: 1000,', '+  limit: 2000,', ' };'].join(String.fromCharCode(10)) };
        await clickFlow('Git 管理');
        await new Promise(resolve => setTimeout(resolve, 100));
        const agent = document.querySelector('[aria-label="选择接收 Agent"]');
        if (!agent.options[1].text.includes('Antigravity')) throw Error('pin order');
        agent.selectedIndex = 1;
        agent.dispatchEvent(new Event('change', { bubbles: true }));
        await clickFlow('一键审核');
        if (gitCall[0] !== 'review' || gitCall[2] !== 'agy' || !gitCall[4].includes('settings.ts')) throw Error('review context');
        document.querySelector('[data-git-parents]').closest('button').click();
      \`);
      await snap('git-tools');
      await run(\`
        await clickFlow('一键审核');
        if (gitCall[5] !== 'abc12345') throw Error('missing review revision');
        await clickFlow('一键交接');
        if (gitCall[0] !== 'handoff' || !gitCall[4].includes('abc12345') || !gitCall[4].includes('history.ts')) throw Error('handoff reference');
        await clickFlow('差异加入流程');
        const draft = document.querySelector('[aria-label="步骤提示词"]').value;
        if (!draft.includes('2000') || !draft.includes('history.ts')) throw Error('diff to workflow');
      \`);
      if (await run('return window.uncaughtErrors.length')) throw Error('renderer errors');
      console.log('Split checks passed');
      return app.exit(0);
    }
    if (process.env.ONEAI_CHECK_REVIEW_VIDEO) {
      const clip = require('node:fs').readFileSync(process.env.ONEAI_CHECK_REVIEW_VIDEO).toString('base64');
      await win.webContents.executeJavaScript('window.clipBytes = Uint8Array.from(atob(' + JSON.stringify(clip) + '), c => c.charCodeAt(0))');
      const run = code => win.webContents.executeJavaScript('(async () => {' + code + '})()');
      const shot = async name => {
        await run("document.querySelectorAll('.modal-overlay,.modal-panel').forEach(el=>el.getAnimations().forEach(a=>a.finish()))");
        await win.webContents.capturePage();
        await new Promise(r => setTimeout(r, 300));
        require('node:fs').writeFileSync(require('node:path').join(__dirname, name + '.png'), (await win.webContents.capturePage()).toPNG());
      };
      await run(\`
        window.q = s => document.querySelector(s);
        window.check = (ok, name) => { if (!ok) throw new Error(name); console.log(name); };
        window.wait = (ms = 120) => new Promise(r => setTimeout(r, ms));
        window.tap = async s => { if (!q(s)) throw new Error(s); q(s).click(); await wait(); };
        window.fill = async (s, value) => {
          const el = q(s);
          Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, value);
          el.dispatchEvent(new Event('input', { bubbles: true })); await wait();
        };
        const api = window.electronAPI;
        const url = URL.createObjectURL(new Blob([clipBytes], { type: 'video/mp4' }));
        const lines = ['# 一页书的旅行', '', '## 从一段文字开始', '', '晨光照进书房。我翻开昨天读到的那一页，页角还留着一行铅笔写的小字。', '', '> 读到喜欢的地方，停一停。'];
        api.readPreviewFile = async (_, path) => path.endsWith('.mp4') ? { kind:'video', path, url, size:clipBytes.length } :
          { kind:'text', path, size:200, content: (path.endsWith('.srt') ? ['1','00:00:00,300 --> 00:00:02,500','第一镜'] : lines).join(String.fromCharCode(10)) };
        api.previewArticle = window.renderArticle;
        api.copyRichMarkdown = async (_, opts) => { window.copyOptions = opts; return true; };
        api.savePreviewFile = async (_, file, text) => { window.savedText = text; return { ok:true }; };
        api.probeAnnotationFps = async () => 30;
        api.loadAnnotations = async () => [];
        api.saveAnnotations = async (_, file, rows) => { window.notes = rows; return true; };
        api.waveformSource = async () => clipBytes;
        window.drawReviewPreview('book.md', 'writing', 1); await wait(300);
        await tap('[data-writing-focus]');
        await fill('[data-focus-editor]', q('[data-focus-editor]').value + '再读一遍。');
        await tap('[data-focus-save]');
        check(window.savedText?.endsWith('再读一遍。'), 'focus save');
      \`);
      await shot('focus');
      await run(\`
        await tap('[role=dialog] button[aria-label="关闭"]');
        await tap('[data-phone-open]');
        await fill('[data-article-range=size]', '19'); await wait(400);
        check(q('[data-phone-preview]')?.srcdoc.includes('font-size:19px'), 'phone style');
      \`);
      await shot('phone');
      await run(\`
        await tap('[role=dialog] button[aria-label="关闭"]');
        await tap('[data-writing-rich-copy]'); check(window.copyOptions.style.size === 19, 'copy style');
        window.drawReviewPreview('clip.mp4', 'video', 2); await wait(600);
        window.vid = q('video'); check(vid?.readyState >= 2, 'video loaded');
        await tap('[data-timeline-toggle]');
        await tap('[data-frame-next]'); check(Math.floor(vid.currentTime * 30) === 1, 'next frame');
        await tap('[data-frame-prev]'); check(Math.floor(vid.currentTime * 30) === 0, 'previous frame');
        await fill('[data-review-seek]', '0.5'); await tap('[data-in-point]'); await tap('[data-out-point]');
        check(q('[data-review-timeline] [role=alert]'), 'reject zero range');
        await fill('[data-review-seek]', '1.5'); await tap('[data-out-point]');
        await tap('[data-review-loop]'); await wait(1150);
        check(!vid.paused && vid.currentTime >= 0.5 && vid.currentTime < 1.5, 'loop playback');
        await tap('[data-review-loop]');
        await tap('[data-waveform-load]'); await wait(400);
        check(q('[data-waveform]'), 'waveform decode');
        await tap('[data-annotation-add]'); await fill('[data-annotation-note]', '调整转场');
        await tap('[data-annotation-panel] button[type=submit]');
        check(window.notes?.[0].anchor.seconds === 0.5 && notes[0].anchor.endSeconds === 1.5 && q('[data-note-marker]'), 'range annotation');
        await tap('[data-note-marker]');
        check(vid.currentTime === 0.5 && !window.uncaughtErrors.length, 'marker seek');
      \`);
      await shot('timeline');
      await run(\`
        const path = 'out/clip.mp4';
        const versions = [path, 'old.mp4'].map((previewPath, n) => ({ id: 'v' + n, previewPath, size: 500, modifiedAt: 1000, observedAt: 1000 }));
        window.drawArtifactShelf({ state:'ready', limited:false, items:[{ path, kind:'video', versions }] });
        await wait(250); await tap('[data-artifact-compare]'); await wait(400);
        const [left, right] = document.querySelectorAll('[data-artifact-versions] video');
        right.currentTime = 1; await wait(250);
        await tap('[data-frame-next]'); await wait(200);
        check(Math.floor(right.currentTime * 30) === 31 && Math.abs(left.currentTime-right.currentTime) < 0.001, 'paired frame step');
        await tap('[data-artifact-sync]'); left.currentTime = 0.3; await wait();
        await tap('[data-artifact-align-time]');
        check(Math.abs(left.currentTime-right.currentTime) < 0.001, 'align versions');
      \`);
      console.log('Stage 3 review and writing passed');
      return app.exit(0);
    }
    if (process.env.ONEAI_CHECK_CREATIVE) {
      const captureCreative = async name => {
        await win.webContents.executeJavaScript("document.querySelectorAll('.modal-overlay, .modal-panel').forEach(el => el.getAnimations().forEach(a => a.finish()))");
        await win.webContents.capturePage();
        await new Promise(resolve => setTimeout(resolve, 250));
        require('node:fs').writeFileSync(require('node:path').join(__dirname, name + '.png'), (await win.webContents.capturePage()).toPNG());
      };
      for (const kind of ['writing', 'video', 'code']) {
        await win.reload();
        await new Promise(resolve => win.webContents.once('did-finish-load', resolve));
        await win.webContents.executeJavaScript(\`(async () => {
          const kind = '\${kind}';
          const wait = () => new Promise(r => setTimeout(r, 120));
          const check = (ok, name) => { if (!ok) throw new Error(kind + ' ' + name); };
          const file = kind === 'writing' ? 'ideas.md' : 'script.md';
          const folder = kind === 'writing' ? 'drafts' : 'out';
          const names = kind === 'writing' ? [file, folder, 'assets', 'final'] : [file, folder, 'assets'];
          window.electronAPI.listDirectory = async (root, dir) => ({ ok: true, entries: (dir ? ['chapter.md'] : names).map(name => {
            const relPath = dir ? dir + '/' + name : name;
            return { name, relPath, fullPath: root + '/' + relPath, isDir: !name.includes('.') };
          }) });
          const gap = String.fromCharCode(10, 10);
          window.electronAPI.readPreviewFile = async (_, path) => ({ kind: 'text', path, size: 36, content: '创作笔记' + gap + '正文' });
          window.drawTreeCliPane(true, undefined, kind);
          await wait();
          const q = s => document.querySelector(s);
          check(q('[data-tree-pane]'), 'tree mounted');
          if (kind === 'code') return check(!q('[data-creative-workspace]'), 'code unchanged');
          check(document.querySelectorAll('[data-creative-link]').length === names.length, 'available links');
          q('[data-creative-link="' + folder + '"]').click(); await wait();
          check(q('[data-creative-list]').textContent.includes('chapter.md'), 'folder');
          q('[data-creative-list] button').click(); await wait();
          q('[data-creative-focus]').click(); await wait();
          check(!q('[data-tree-pane]').offsetWidth, 'hide files');
          q('[data-creative-focus]').click(); await wait();
          check(q('[data-tree-pane]').offsetWidth, 'restore files');
          q('[data-creative-link="' + file + '"]').click(); await wait();
          check(q('[data-creative-link][aria-pressed=true]')?.dataset.creativeLink === file, 'open file');
          const click = async selector => { check(q(selector), selector); q(selector).click(); await wait(); };
          const fill = async (selector, value) => {
            const el = q(selector);
            Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, value);
            el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
            await new Promise(r => setTimeout(r, 25));
          };
          const open = tool => click('[data-creative-tool="' + tool + '"]');
          const close = () => click('[role=dialog] button[aria-label="关闭"]');
          const title = value => fill('[data-creative-field=title]', value);
          const save = () => click('[data-planner-save]');
          if (kind === 'writing') {
            await open('templates');
            await title('提纲'); await fill('[data-creative-field=notes]', '给{{主题}}拟提纲，围绕{{主题}}');
            await save();
            check(!q('[data-creative-insert]'), 'missing variable');
            await fill('[data-template-variable]', '读书'); await click('[data-creative-insert]');
            check(window.creativePrompt.multiline === '给读书拟提纲，围绕读书', 'repeated variable');
            await click('[data-planner-new]');
            await title('选题拆解'); await fill('[data-creative-field=notes]', '给{{主题}}拟提纲，面向{{受众}}');
            await save();
            await click('[data-template-mode=batch]');
            const nl = String.fromCharCode(10);
            const tab = String.fromCharCode(9);
            await fill('[data-template-batch]', '读书 | 新手' + nl + '缺一列');
            check(q('[role=dialog] [role=alert]')?.textContent.includes('2') && !q('[data-creative-insert]'), 'invalid batch row');
            await fill('[data-template-batch]', '读书 | 新手' + nl + nl + '写作' + tab + '作者');
            check(q('[data-planner]').textContent.includes('2'), 'batch parsed count');
            await click('[data-creative-insert]');
            check(window.creativePrompt.multiline === '[1/2]' + nl + '给读书拟提纲，面向新手' + nl + nl + '---' + nl + nl + '[2/2]' + nl + '给写作拟提纲，面向作者', 'batch template insert');
            await close();
            await open('tasks'); await title('核对引文'); await fill('[data-creative-stage]', '3'); await save(); await close();
            await open('tasks'); check(q('[data-planner]').textContent.includes('1/1'), 'task progress'); await close();
            await click('[aria-label="编辑文件"]');
            const editor = 'textarea[aria-label="编辑文件内容"]';
            q(editor).setSelectionRange(0, 0); await click('[data-rewrite-start]');
            check(!q('[data-rewrite-reply]'), 'empty selection');
            q(editor).select(); await click('[data-rewrite-start]'); await click('[data-creative-insert]');
            check(window.creativePrompt.multiline.includes('创作笔记'), 'rewrite prompt');
            await fill('[data-rewrite-reply]', '一段'); check(!q('[data-accept-rewrite]'), 'mismatched paragraphs');
            await fill('[data-rewrite-reply]', '开篇' + gap + '第二段');
            await click('[data-accept-rewrite]'); check(q(editor).value === '开篇' + gap + '正文', 'first paragraph');
            await click('[data-accept-rewrite]'); check(q(editor).value === '开篇' + gap + '第二段', 'second paragraph');
            q(editor).select(); await click('[data-rewrite-start]'); await fill(editor, '新版');
            check(!q('[data-rewrite-reply]'), 'stale draft');
            await open('ideas'); await title('如何读一本书'); await fill('[data-creative-stage]', '2'); await save();
            await close(); await open('ideas');
            check(q('[data-planner-row]').closest('section').textContent.includes('写作中'), 'idea stage persisted');
            await click('[data-planner-row]');
          } else {
            window.drawTreeCliPane(true, undefined, kind, 'D:/Other'); await wait();
            await open('tasks'); check(!q('[data-planner-row]'), 'project isolation'); await close();
            await open('templates'); check(q('[data-planner-row]')?.textContent.includes('提纲'), 'template persisted'); await close();
            const key = 'oneai-creative-v1:tasks:d:' + String.fromCharCode(92) + 'other';
            localStorage.setItem(key, '{');
            await open('tasks'); check(q('[role=dialog] [role=alert]') && localStorage.getItem(key) === '{', 'protect damaged storage'); await close();
            window.drawTreeCliPane(true, undefined, kind); await wait();
            await open('shots'); check(q('[data-planner-save]').disabled, 'empty name');
            await title('翻开书页'); await fill('[data-creative-field=seconds]', '-1');
            check(q('[data-planner-save]').disabled, 'invalid duration');
            await fill('[data-creative-field=seconds]', '3'); await save();
            await click('[data-planner-new]'); await title('书桌全景'); await fill('[data-creative-field=notes]', '晨光落在摊开的书上'); await save();
            await click('[aria-label="下移镜头"]');
            check(q('[data-planner-row]').textContent.includes('书桌全景') && q('[data-planner]').textContent.includes('8 s'), 'shot order and duration');
            const rows = [...document.querySelectorAll('[data-planner-row]')].map(el => el.parentElement);
            const dataTransfer = new DataTransfer();
            for (const [el, type] of [[rows[0], 'dragstart'], [rows[1], 'dragover'], [rows[1], 'drop']]) {
              el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer })); await wait();
            }
            check(q('[data-planner-row]').textContent.includes('翻开书页'), 'drag shot');
            await click('[aria-label="下移镜头"]');
          }
          check(!window.uncaughtErrors.length, 'renderer errors');
        })()\`);
        await captureCreative(kind);
        if (kind === 'writing') {
          for (const name of ['tasks', 'templates', 'rewrite']) {
            await win.webContents.executeJavaScript(\`(async () => {
              const q = s => document.querySelector(s);
              const wait = () => new Promise(r => setTimeout(r, 100));
              q('[role=dialog] button[aria-label="关闭"]').click(); await wait();
              if ('\${name}' === 'rewrite') {
                q('textarea[aria-label="编辑文件内容"]').select();
                q('[data-rewrite-start]').click(); await wait();
                const reply = q('[data-rewrite-reply]');
                Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(reply, '第一版草稿');
                reply.dispatchEvent(new Event('input', { bubbles: true })); await wait();
                if (!q('[data-accept-rewrite]')) throw new Error('missing rewrite');
              } else {
                q('[data-creative-tool="\${name}"]').click(); await wait();
                const rows = document.querySelectorAll('[data-planner-row]');
                (rows[rows.length - 1] || rows[0]).click(); await wait();
                if ('\${name}' === 'templates') {
                  q('[data-template-mode=batch]')?.click(); await wait();
                  const batch = q('[data-template-batch]');
                  if (batch) {
                    const nl = String.fromCharCode(10);
                    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(batch, '读书 | 职场新人' + nl + '写作 | 自媒体作者');
                    batch.dispatchEvent(new Event('input', { bubbles: true })); await wait();
                  }
                }
              }
            })()\`);
            await captureCreative(name);
          }
        }
        console.log(kind + ' passed');
      }
      await win.webContents.executeJavaScript(\`(async () => {
        window.clearRoot(); window.drawSettings();
        await new Promise(r => setTimeout(r, 250));
        document.getElementById('settings-tab-guide').click();
        await new Promise(r => setTimeout(r, 250));
        const guide = document.querySelector('[data-guide]')?.textContent;
        if (!['专注预览', '分镜管理', '选题看板', '选区 AI 改写', '创作任务', '提示词模板库'].every(label => guide?.includes(label))) throw new Error('missing creative guide');
      })()\`);
      console.log('creative guide passed');
      return app.exit(0);
    }
    if (process.env.ONEAI_CHECK_LEARNING) {
      const results = await win.webContents.executeJavaScript(\`(async () => {
        const results = [];
        const check = (name, ok) => { results.push({ name, ok }); if (!ok) throw new Error(name); };
        const wait = () => new Promise(r => setTimeout(r, 40));
        const fill = (selector, value) => { const el = document.querySelector(selector); Object.getOwnPropertyDescriptor(el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, 'value').set.call(el, value); el.dispatchEvent(new Event('input', { bubbles: true })); };
        const submit = (index) => document.querySelectorAll('form')[index].dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
        localStorage.removeItem('oneai-learning-v1'); window.drawLearning(); await wait();
        check('learning empty state', document.body.textContent.includes('还没有学习记录'));
        fill('textarea', 'TypeScript 学习与练习'); await wait(); submit(1); await wait();
        check('learning record persisted', JSON.parse(localStorage.getItem('oneai-learning-v1')).records[0].minutes === 30);
        fill('form input[type=number]', '25'); await wait(); submit(0); await wait();
        check('learning goal saved', JSON.parse(localStorage.getItem('oneai-learning-v1')).goal === 25);
        check('learning summary reflects goal', document.body.textContent.includes('1 / 7'));
        window.drawLearning(); await wait();
        check('learning survives remount', document.body.textContent.includes('TypeScript 学习与练习'));
        [...document.querySelectorAll('article button')][0].click(); await wait();
        fill('textarea', '更新后的学习内容'); await wait(); submit(1); await wait();
        check('learning edit updates original', JSON.parse(localStorage.getItem('oneai-learning-v1')).records.length === 1 && document.body.textContent.includes('更新后的学习内容'));
        const select = document.querySelector('select'); select.value = '30'; select.dispatchEvent(new Event('change', { bubbles: true })); await wait();
        check('learning thirty day chart', document.querySelector('[role=img]').children.length === 31);
        const original = Storage.prototype.setItem; Storage.prototype.setItem = () => { throw new Error('quota'); };
        fill('textarea', '不能保存'); await wait(); submit(1); await wait(); Storage.prototype.setItem = original;
        check('learning storage failure is visible', document.querySelector('[role=alert]').textContent.includes('保存失败'));
        check('learning failed save retains draft', document.querySelector('textarea').value === '不能保存');
        fill('textarea', '   '); await wait(); submit(1); await wait();
        check('learning whitespace rejected', document.querySelector('[role=alert]').textContent.includes('记录无效') && JSON.parse(localStorage.getItem('oneai-learning-v1')).records.length === 1);
        window.drawLearning(); await wait();
        check('learning no horizontal overflow', document.documentElement.scrollWidth <= innerWidth);
        window.drawDashboard(); await wait();
        [...document.querySelectorAll('button')].find(b => b.textContent === '学习统计').click(); await wait();
        check('learning dashboard navigation', !document.querySelector('section[aria-label="学习统计"]').parentElement.hidden);
        return results;
      })()\`);
      await new Promise(r => setTimeout(r, 250));
      require('node:fs').writeFileSync(require('node:path').join(__dirname, 'learning.png'), (await win.webContents.capturePage()).toPNG());
      await win.webContents.executeJavaScript("document.querySelector('[data-dashboard-scroll]').scrollTop = 600");
      await new Promise(r => setTimeout(r, 150));
      await win.webContents.capturePage();
      await new Promise(r => setTimeout(r, 100));
      require('node:fs').writeFileSync(require('node:path').join(__dirname, 'learning-trend.png'), (await win.webContents.capturePage()).toPNG());
      await win.setSize(760, 900);
      const narrow = await win.webContents.executeJavaScript('document.documentElement.scrollWidth <= innerWidth');
      results.push({ name: 'learning narrow layout', ok: narrow });
      await win.reload();
      await new Promise(resolve => win.webContents.once('did-finish-load', resolve));
      const restored = await win.webContents.executeJavaScript(\`(async () => { window.drawLearning(); await new Promise(r => setTimeout(r, 40)); return document.body.textContent.includes('更新后的学习内容') && document.querySelector('form input[type=number]').value === '25'; })()\`);
      results.push({ name: 'learning survives page reload', ok: restored });
      const corrupt = await win.webContents.executeJavaScript(\`(async () => { localStorage.setItem('oneai-learning-v1', '{'); window.drawLearning(); await new Promise(r => setTimeout(r, 40)); return document.querySelector('[role=alert]').textContent.includes('读取失败') && document.querySelector('button[type=submit]').disabled && localStorage.getItem('oneai-learning-v1') === '{'; })()\`);
      results.push({ name: 'learning corrupt storage protected', ok: corrupt });
      console.log(JSON.stringify(results, null, 2));
      app.exit(results.every(r => r.ok) ? 0 : 1); return;
    }
    if (process.env.ONEAI_P1_VIDEO) {
      const video = require('node:fs').readFileSync(process.env.ONEAI_P1_VIDEO).toString('base64');
      await win.webContents.executeJavaScript('window.p1Video = ' + JSON.stringify('data:video/mp4;base64,' + video));
    }
    const result = await win.webContents.executeJavaScript(\`(async () => {
      const results = [];
      const check = (name, ok) => results.push({ name, ok });
      const byTitle = text => [...document.querySelectorAll('button')].find(b => b.title.includes(text));
      const task = () => document.querySelector('button[aria-current]');
      check('task title >= 13px', parseFloat(getComputedStyle(task()).fontSize) >= 13);
      const brand = document.querySelector('aside > div').textContent;
      check('sidebar header shows the app name and version on one compact row, without the tagline', brand.includes('OneAI') && /v[0-9]+[.][0-9]+[.][0-9]+/.test(brand) && !brand.includes('All agents in one.'));
      check('search visible by default', byTitle('搜索关键词').getClientRects().length > 0);
      check('topbar and sidebar brand header are drag regions, their buttons are not', getComputedStyle(document.querySelector('header')).webkitAppRegion === 'drag' && getComputedStyle(document.querySelector('aside > div')).webkitAppRegion === 'drag' && getComputedStyle(byTitle('搜索关键词')).webkitAppRegion === 'no-drag');
      task().focus();
      await new Promise(r => setTimeout(r, 250));
      check('close visible when task focused', getComputedStyle(document.querySelector('button[aria-label="关闭 Task 1: UI regression"]')).opacity === '1');
      const colors = [];
      // 全部内置主题：正文、次要文字与点缀色在面板 / 画布上的对比度（WCAG 相对亮度）须达到下限
      const ALL_THEMES = window.ALL_THEMES;
      const rgbOf = name => getComputedStyle(document.documentElement).getPropertyValue('--color-' + name).trim().split(' ').map(Number);
      const lum = ([r, g, b]) => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
      const ratio = (a, b) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
      for (const theme of ALL_THEMES) {
        document.documentElement.dataset.theme = theme;
        const low = [['fg', 'canvas', 6], ['fg', 'panel', 5.5], ['fg-muted', 'canvas', 4.5], ['fg-subtle', 'panel', 4], ['fg-faint', 'panel', 3.5], ['accent', 'panel', 3.5], ['accent', 'canvas', 3.5], ['success', 'canvas', 3.5], ['danger', 'canvas', 3.5], ['warning', 'canvas', 3.5]]
          .filter(([fg, bg, min]) => ratio(rgbOf(fg), rgbOf(bg)) < min).map(([fg, bg, min]) => fg + ' on ' + bg + ' ' + ratio(rgbOf(fg), rgbOf(bg)).toFixed(2) + ' < ' + min);
        check(theme + ' text and accent colors keep enough contrast' + (low.length ? ' [' + low.join('; ') + ']' : ''), low.length === 0);
      }
      for (const theme of ALL_THEMES) {
        document.documentElement.dataset.theme = theme;
        const panel = getComputedStyle(document.querySelector('header')).backgroundColor;
        colors.push(panel);
        check(theme + ' sidebar header blends into the sidebar material instead of a separate bar', getComputedStyle(document.querySelector('aside > div')).backgroundColor === 'rgba(0, 0, 0, 0)');
      }
      check('all built-in theme panel colors differ', new Set(colors).size === colors.length);
      const statusLabels = { starting: ['启动中', 'Starting'], running: ['运行中', 'Running'], idle: ['空闲', 'Free'], waiting: ['等待输入', 'Waiting'], stopped: ['已停止', 'Stopped'], error: ['启动失败', 'Failed'] };
      const statusBarLabel = () => document.getElementById('oneai-statusbar-status');
      for (const [status, [label, englishLabel]] of Object.entries(statusLabels)) {
        window.draw(status);
        check(status + ' Chinese label in the sidebar row', task().textContent.includes(label));
        check(status + ' topbar shows no task status', !document.querySelector('header').textContent.includes(label));
        check(status + ' status bar shows the English task status', statusBarLabel().textContent === englishLabel && statusBarLabel().dataset.taskStatus === status);
        check(status + ' accessible task button', task().tagName === 'BUTTON');
        check(status + ' restart disabled', [...document.querySelectorAll('header button')].find(b => b.title.includes('当前终端') || b.title.includes('正在启动')).disabled === (status === 'starting'));
        const dot = () => task().querySelector('span.rounded-full');
        // 运行中是静态空心圆：持续动画会让窗口以 60 fps 重绘，多任务时 CPU / GPU 占用明显上升
        if (status === 'running') check('running dot is a static hollow ring', getComputedStyle(dot()).animationName === 'none' && getComputedStyle(dot()).backgroundColor === 'rgba(0, 0, 0, 0)' && getComputedStyle(dot()).borderTopWidth !== '0px');
        if (status === 'idle') check('idle dot is hollow', getComputedStyle(dot()).backgroundColor === 'rgba(0, 0, 0, 0)' && getComputedStyle(dot()).borderTopWidth !== '0px');
        if (status === 'waiting') check('waiting dot is solid', getComputedStyle(dot()).backgroundColor !== 'rgba(0, 0, 0, 0)');
        if (status === 'starting') {
          const restart = byTitle('正在启动');
          check('starting restart visibly disabled', restart.disabled && Number(getComputedStyle(restart).opacity) < 1);
        }
        if (status === 'error') check('error colors match', getComputedStyle(dot()).backgroundColor === getComputedStyle(dot().parentElement).color);
        const neonTrack = document.querySelector('header [data-topbar-neon]');
        const neonWings = neonTrack?.querySelectorAll('.topbar-pulse-wing') ?? [];
        const neonBeam = neonTrack?.querySelector('.topbar-neon-beam-left');
        const neonBeamRight = neonTrack?.querySelector('.topbar-neon-beam-right');
        const taskRow = document.querySelector('[data-task-id="task"]');
        const taskRing = taskRow?.querySelector('[data-task-neon="running"]');
        const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (status === 'running') {
          check('running topbar renders a segmented data bus with a center node emitting a main and echo packet each way, keeping 44px height and no box shadow', neonTrack?.dataset.topbarNeon === 'running'
            && neonTrack.classList.contains('is-running')
            && neonWings.length === 2
            && Boolean(neonTrack.querySelector('.topbar-bus') && neonTrack.querySelector('.topbar-bus-node'))
            && Boolean(neonBeam && neonBeamRight)
            && neonTrack.querySelectorAll('.topbar-neon-beam').length === 4
            && neonTrack.querySelectorAll('.topbar-neon-beam-echo').length === 2
            && Math.round(document.querySelector('header').getBoundingClientRect().height) === 44
            && Math.round(neonTrack.getBoundingClientRect().height) === 8
            && Math.abs(neonTrack.getBoundingClientRect().bottom - document.querySelector('header').getBoundingClientRect().bottom) <= 1
            && getComputedStyle(neonBeam).boxShadow === 'none'
            && getComputedStyle(neonBeamRight).boxShadow === 'none'
            && (reducedMotion || (getComputedStyle(neonBeam).animationName === 'topbar-pulse-left'
              && getComputedStyle(neonBeamRight).animationName === 'topbar-pulse-right'
              && getComputedStyle(neonBeam, '::after').animationName === 'topbar-pulse-size'
              && getComputedStyle(neonTrack.querySelector('.topbar-bus-node')).animationName === 'topbar-node-flash'
              && getComputedStyle(neonTrack.querySelector('.topbar-neon-beam-echo')).animationDelay === '0.2s'
              && getComputedStyle(neonBeam).animationDuration === '2.4s')));
          document.documentElement.dataset.motionPaused = 'true';
          check('unattended window freezes the running topbar into its static look',
            getComputedStyle(neonBeam).animationName === 'none'
            && getComputedStyle(neonBeam, '::after').animationName === 'none'
            && getComputedStyle(neonTrack.querySelector('.topbar-bus-node')).animationName === 'none'
            && getComputedStyle(neonTrack.querySelector('.topbar-bus-node')).opacity === '1');
          delete document.documentElement.dataset.motionPaused;
          const taskCircuit = document.querySelector('[data-folder-task-pulse="task"]');
          check('running sidebar task row shows single monochrome folder-to-card pulse dot without neon ring or card laser bars', Boolean(taskRow?.classList.contains('task-neon-running'))
            && Boolean(taskRing)
            && Boolean(taskCircuit)
            && !document.querySelector('[data-task-card-laser-pulses]')
            && getComputedStyle(taskRow, '::after').animationName === 'none'
            && getComputedStyle(taskRing, '::before').content === 'none'
            && getComputedStyle(taskRing, '::before').animationName === 'none'
            && (reducedMotion || getComputedStyle(taskCircuit).animationName === 'folder-task-pulse-flow-y'));
        } else {
          check(status + ' topbar glass beam stays idle', neonTrack?.dataset.topbarNeon === 'idle'
            && !neonTrack.classList.contains('is-running')
            && getComputedStyle(neonBeam).animationName === 'none');
          check(status + ' sidebar task row has no breathing glass aura', !taskRow?.classList.contains('task-neon-running') && !taskRing);
        }
      }
      for (const language of ['zh-TW', 'en']) {
        window.setUiLanguage(language);
        check(language + ' status bar keeps English task statuses', Object.entries(statusLabels).every(([status, [, label]]) => {
          window.draw(status);
          return statusBarLabel().textContent === label;
        }));
      }
      window.setUiLanguage('zh-CN');
      window.draw();
      task().focus();
      return results;
    })()\`);
    // DevTools 输入直接进入 Chromium，避免隐藏窗口无法获得 Windows 前台焦点。
    win.webContents.debugger.attach('1.3');
    const key = async (key, code, virtualKey, text) => {
      await win.webContents.debugger.sendCommand('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: virtualKey, ...(text ? { text } : {}) });
      await win.webContents.debugger.sendCommand('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: virtualKey });
    };
    await key('Enter', 'Enter', 13, '\\r');
    await new Promise(r => setTimeout(r, 100));
    result.push({ name: 'Enter selects task', ok: await win.webContents.executeJavaScript("window.events.includes('select')") });
    await key('Tab', 'Tab', 9);
    result.push({ name: 'Tab reaches close button', ok: await win.webContents.executeJavaScript("document.activeElement.getAttribute('aria-label') === '关闭 Task 1: UI regression'") });
    await key(' ', 'Space', 32, ' ');
    result.push({ name: 'Space closes task', ok: await win.webContents.executeJavaScript("window.events.includes('close')") });
    await win.webContents.executeJavaScript("document.querySelector('[data-folder-toggle]').focus()");
    await key('Enter', 'Enter', 13, '\\r');
    result.push({ name: 'Enter toggles folder', ok: await win.webContents.executeJavaScript("window.events.includes('toggle')") });
    result.push(...await win.webContents.executeJavaScript(\`(async () => {
      const out = [];
      const check = (name, ok) => out.push({ name, ok: Boolean(ok) });
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const key = (k) => window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
      const groups = [
        { folder: 'D:/b', name: 'b', tasks: [{ id: 'b1', title: 'Task 1', icon: 'claude', status: 'waiting' }, { id: 'b2', title: 'Task 2', icon: 'codex', status: 'running' }] },
        { folder: 'D:/a', name: 'a', tasks: [{ id: 'a1', title: 'Task 3', icon: 'terminal', status: 'idle' }] },
      ];
      window.events = [];
      window.drawScreenshot(groups);
      const overlay = document.querySelector('[data-screenshot-overlay]');
      overlay.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, clientX: 200, clientY: 150, button: 0 }));
      window.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 500, clientY: 350 }));
      window.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, clientX: 500, clientY: 350 }));
      await wait(50);
      const toggle = document.querySelector('[data-screenshot-send-other]');
      check('screenshot toolbar offers a labeled Other tasks button when other tasks are running', toggle && toggle.textContent.includes('其他任务'));
      const shotToolbar = document.querySelector('[data-screenshot-toolbar]').getBoundingClientRect();
      check('the screenshot toolbar with the Other tasks button stays inside the window', shotToolbar.left >= 0 && shotToolbar.right <= innerWidth);
      toggle.click(); await wait(30);
      const items = [...document.querySelectorAll('[data-screenshot-task-target]')];
      check('the menu lists the other running tasks grouped by folder', items.map((item) => item.dataset.screenshotTaskTarget).join() === 'b1,b2,a1'
        && document.querySelectorAll('[data-screenshot-task-menu] [role=group]').length === 2);
      const menu = document.querySelector('[data-screenshot-task-menu]').getBoundingClientRect();
      check('the menu stays inside the window', menu.left >= 0 && menu.right <= innerWidth && menu.top >= 0 && menu.bottom <= innerHeight);
      key('ArrowDown'); key('ArrowDown'); await wait(30);
      check('arrow keys move the highlight', document.querySelector('[data-screenshot-task-target="a1"]').className.includes('bg-selected'));
      key('Escape'); await wait(30);
      check('Esc closes only the menu and keeps the screenshot', !document.querySelector('[data-screenshot-task-menu]') && document.querySelector('[data-screenshot-overlay]') && !window.events.includes('shot-close'));
      toggle.click(); await wait(30); key('ArrowDown'); key('Enter');
      for (let i = 0; i < 100 && !window.events.some((e) => e.startsWith('shot-send:')); i++) await wait(20);
      check('Enter sends the screenshot path to the chosen task without touching the current one', window.events.includes('shot-send:C:/Temp/OneAI_Images/paste_1.png:b2'));
      check('the done notice names the target task', document.querySelector('[data-screenshot-overlay]')?.textContent.includes('已发送到 Task 2'));
      await wait(1000);
      window.events = [];
      window.drawScreenshot([]);
      document.querySelector('[data-screenshot-overlay]').dispatchEvent(new MouseEvent('mousedown', { bubbles: true, clientX: 200, clientY: 150, button: 0 }));
      window.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, clientX: 500, clientY: 350 }));
      await wait(50);
      check('without other running tasks the menu button is hidden', document.querySelector('[data-screenshot-toolbar]') && !document.querySelector('[data-screenshot-send-other]'));
      // 长截图：选区高 200，两帧之间最多放行 100 像素的向下滚动，超出的滚轮被拦下，截完一帧后重新放行
      const api = window.electronAPI;
      const longCalls = [];
      let longStatus = 'appended';
      api.screenshotLongStart = async (rect) => { longCalls.push('start:' + rect.height); return { ok: true, height: 200 }; };
      api.screenshotLongCapture = async () => { longCalls.push('capture'); return { ok: true, status: longStatus, height: 200 + 50 * longCalls.length }; };
      const plainCapture = api.screenshotCapture;
      api.screenshotCapture = async () => { longCalls.push('plain-capture'); return { ok: true }; };
      const longButton = [...document.querySelectorAll('[data-screenshot-toolbar] button')].find((b) => b.textContent.includes('长截图'));
      check('the screenshot toolbar offers a scrolling screenshot', longButton);
      longButton.click();
      for (let i = 0; i < 150 && !document.querySelector('[data-screenshot-overlay]')?.textContent.includes('已拼接 200 px'); i++) await wait(20);
      const longOverlay = document.querySelector('[data-screenshot-overlay]');
      check('scrolling screenshot starts on the selection and lets the mouse reach the content below',
        longCalls[0] === 'start:200' && longOverlay.className.includes('pointer-events-none') && longOverlay.textContent.includes('长截图 · 已拼接 200 px'));
      check('scrolling screenshot hides the animated rain / snow layer so frames stay comparable',
        document.documentElement.hasAttribute('data-screenshot-long')
        && [...document.styleSheets].some((sheet) => { try { return [...sheet.cssRules].some((rule) => rule.cssText.includes('data-screenshot-long') && rule.cssText.includes('data-ambient-layer') && rule.cssText.includes('hidden')); } catch { return false; } }));
      const wheel = (deltaY) => { const e = new WheelEvent('wheel', { deltaY, deltaMode: 0, bubbles: true, cancelable: true }); document.body.dispatchEvent(e); return e.defaultPrevented; };
      const firstBlocked = wheel(60);
      const secondBlocked = wheel(60);
      const upBlocked = wheel(-60);
      check('the wheel gate lets the first scroll through and holds back scrolling beyond half the selection until the next frame',
        !firstBlocked && secondBlocked && !upBlocked);
      for (let i = 0; i < 100 && !longCalls.includes('capture'); i++) await wait(20);
      await wait(30);
      check('after a frame is captured and stitched the wheel is let through again', longCalls.includes('capture') && !wheel(60));
      for (let i = 0; i < 100 && !document.querySelector('[data-screenshot-overlay]').textContent.includes('已拼接 2'); i++) await wait(20);
      longStatus = 'lost';
      wheel(10);
      for (let i = 0; i < 100 && !document.querySelector('[data-screenshot-overlay]').textContent.includes('往回滚'); i++) await wait(20);
      check('a frame that cannot be stitched asks to scroll back a little', document.querySelector('[data-screenshot-overlay]').textContent.includes('往回滚一点'));
      await wait(700);
      window.events = [];
      key('Enter');
      const copiedNotice = () => document.querySelector('[data-screenshot-overlay]')?.textContent.includes('已复制到剪贴板');
      for (let i = 0; i < 100 && !copiedNotice(); i++) await wait(20);
      check('Enter finishes the scrolling screenshot with the stitched image and takes no extra single capture',
        !longCalls.includes('plain-capture') && copiedNotice());
      // 等浮层关闭、截帧循环收尾后再还原接口
      await wait(1200);
      api.screenshotCapture = plainCapture;
      delete api.screenshotLongStart;
      delete api.screenshotLongCapture;
      window.draw(); await wait(50);
      check('closing the screenshot shows the rain / snow layer again', !document.querySelector('[data-screenshot-overlay]') && !document.documentElement.hasAttribute('data-screenshot-long'));
      return out;
    })()\`));
    result.push(...await win.webContents.executeJavaScript(\`(() => {
      const checks = [];
      let last;
      window.electronAPI.setTitleBarOverlay = opts => { last = opts; };
      const probe = (name, depth, brightness, color = '#323232') => {
        window.probeCaption(depth, color);
        checks.push({ name, ok: last?.color === color && last.brightness === brightness });
      };
      probe('drawer leaves caption unchanged', 0, 1);
      probe('modal dims caption', 1, 0.6);
      probe('stacked masks compound', 2, 0.36);
      probe('closing one modal keeps caption dimmed', 1, 0.6);
      probe('theme changes preserve dimming', 1, 0.6, '#eeeeee');
      probe('closing restores new theme', 0, 1, '#eeeeee');
      delete window.electronAPI.setTitleBarOverlay;
      return checks;
    })()\`));
    // 带账号徽标和近期用量标签时扫描各宽度，检查顶栏和状态栏的布局
    await win.webContents.executeJavaScript("window.draw('starting', '工作账号', { cliId: 'codex', sessionScope: 'latest' })");
    // 窗口尺寸异步生效：先等页面的 innerWidth 追上窗口内容宽度，再留一点时间给容器查询重新布局，避免固定等待造成偶发失败
    const settleSize = async () => {
      for (let i = 0; i < 100; i++) {
        if (await win.webContents.executeJavaScript('window.innerWidth') === win.getContentSize()[0]) break;
        await new Promise(r => setTimeout(r, 30));
      }
      await new Promise(r => setTimeout(r, 200));
    };
    for (const width of [900, 1100, 1280, 1320, 1440, 1500, 1600, 1750, 1840, 1920, 2400, 2800]) {
      win.setSize(width, 900);
      await win.webContents.executeJavaScript('window.setMaximized(' + (width >= 1920) + ')');
      await settleSize();
      // 顶栏的终端工具不超出顶栏；历史会话入口已移到侧栏「项目区」
      result.push({ name: width + ' topbar blocks do not overlap', ok: await win.webContents.executeJavaScript(\`(() => {
        const header = document.querySelector('header').getBoundingClientRect();
        const rects = [document.getElementById('oneai-terminal-tools')].map(el => el.getBoundingClientRect()).filter(rect => rect.width > 0);
        return rects.length >= 1 && !document.querySelector('header button[aria-label="查看历史会话"]') && rects.every((rect, i) => rect.left >= header.left && rect.right <= (rects[i + 1]?.left ?? header.right));
      })()\`) });
      // 状态栏两行：仍然可见的块依次排开，行内容不被裁剪，状态与时间始终可见
      result.push({ name: width + ' status bar rows do not overflow or overlap', ok: await win.webContents.executeJavaScript(\`(() => {
        const bar = document.getElementById('oneai-statusbar');
        const rowOk = row => {
          const rect = row.getBoundingClientRect();
          const kids = [...row.children].filter(c => c.getBoundingClientRect().width > 0);
          return row.scrollWidth <= row.clientWidth + 1 && kids.every((k, i) => k.getBoundingClientRect().left >= rect.left - 1 && k.getBoundingClientRect().right <= (kids[i + 1]?.getBoundingClientRect().left ?? rect.right) + 1);
        };
        return bar.children.length === 2 && [...bar.children].every(rowOk)
          && ['oneai-statusbar-quota', 'oneai-statusbar-usage'].every(id => { const el = document.getElementById(id); return el.scrollWidth <= el.clientWidth + 1; })
          && document.getElementById('oneai-statusbar-status').getClientRects().length > 0
          && document.getElementById('oneai-statusbar-clock').getBoundingClientRect().width > 0;
      })()\`) });
      if (width === 900) result.push({ name: '900 status bar collapses the clock date but keeps the time', ok: await win.webContents.executeJavaScript("(() => { const c = document.getElementById('oneai-statusbar-clock'); return [...c.querySelectorAll('.statusbar-clock-date')].every(el => el.getClientRects().length === 0) && c.getBoundingClientRect().width > 0; })()") });
      if (width === 1280 || width === 1440) result.push({ name: width + ' topbar keeps the account badge and status bar keeps Ctx (visible, not just in the DOM)', ok: await win.webContents.executeJavaScript("document.querySelector('.topbar-account').getClientRects().length > 0 && document.querySelector('.quota-ctx').getClientRects().length > 0") });
      if (width > 900) result.push({ name: width + ' task title keeps at least 48px', ok: await win.webContents.executeJavaScript("document.querySelector('header .truncate[title]').getBoundingClientRect().width >= 48") });
    }
    result.push({ name: 'topbar no longer renders the weekly usage button, quota or clock', ok: await win.webContents.executeJavaScript(\`!document.querySelector('header button[aria-label="查看本周用量"]') && !document.querySelector('header .quota-bar') && !document.querySelector('header #oneai-statusbar-clock')\`) });
    result.push({ name: 'status bar at 2800 shows clock, usage and all system stats', ok: await win.webContents.executeJavaScript(\`
      ['#oneai-statusbar-clock', '.quota-usage', '.quota-tokens-breakdown', '.statusbar-sys-cpu', '.statusbar-sys-mem', '.statusbar-sys-net'].every(sel => document.querySelector(sel).getClientRects().length > 0)\`) });
    result.push({ name: 'status bar at 2800 maximized shows full date-time clock', ok: await win.webContents.executeJavaScript("(() => { const c = document.getElementById('oneai-statusbar-clock'); const t = c.textContent.trim(); return c.getAttribute('data-clock-mode') === 'full' && c.getBoundingClientRect().width > 0 && t.includes('-') && t.includes(':'); })()") });
    result.push({ name: 'status bar clock renders in regular font weight', ok: await win.webContents.executeJavaScript("parseInt(getComputedStyle(document.getElementById('oneai-statusbar-clock')).fontWeight, 10) < 600") });
    result.push({ name: 'status bar matches canvas background with no top border', ok: await win.webContents.executeJavaScript("(() => { const bar = document.getElementById('oneai-statusbar'); const s = getComputedStyle(bar); return s.borderTopWidth === '0px' && s.backgroundColor === getComputedStyle(document.body).backgroundColor; })()") });
    result.push({ name: 'status bar distinguishes unavailable and idle GPU readings', ok: await win.webContents.executeJavaScript(\`(async () => {
      const update = async gpuPercent => {
        window.pushStats({ ...window.fakeStats, gpuPercent });
        await new Promise(resolve => setTimeout(resolve, 40));
        return document.querySelector('span.statusbar-sys-gpu:not([aria-hidden])').textContent;
      };
      const unavailable = await update(null);
      const idle = await update(0);
      await update(window.fakeStats.gpuPercent);
      return unavailable === 'GPU: --' && idle === 'GPU: 0%';
    })()\`) });
    win.setSize(1920, 900);
    await win.webContents.executeJavaScript('window.setMaximized(true)');
    await settleSize();
    result.push({ name: 'maximized 1920 status bar keeps the date clock, usage breakdown, Ctx, system stats and reset time', ok: await win.webContents.executeJavaScript(\`
      ['#oneai-statusbar-sys', '.quota-usage', '.quota-tokens-breakdown', '.quota-reset', '.quota-ctx', '.topbar-account', '.statusbar-clock-date'].every(sel => document.querySelector(sel).getClientRects().length > 0)\`) });
    result.push({ name: 'status bar shows usage, limits and system text content', ok: await win.webContents.executeJavaScript(\`(() => {
      const limits = document.getElementById('oneai-statusbar-quota').textContent;
      const usage = document.getElementById('oneai-statusbar-usage').textContent;
      const sys = document.getElementById('oneai-statusbar-sys').textContent;
      const ctx = document.querySelector('.quota-ctx');
      return usage.includes('Tokens: in 335k, out 167k, cache 321k') && usage.includes('Cache: 99%') && usage.includes('Cost: $0.24') && limits.includes('5h limit:') && limits.includes('82% left') && limits.includes('Weekly limit:') && limits.includes('65% left') && limits.includes('Model: gpt-5-codex')
        && ctx?.firstElementChild.textContent.trim() === 'Ctx:' && ctx.lastElementChild.textContent === '62%'
        && sys.includes('CPU: 100%') && sys.includes('GPU: 100%') && sys.includes('Memory: 31.9 GiB') && sys.includes('↑999KiB/s') && sys.includes('↓99.9MiB/s');
    })()\`) });
    result.push({ name: 'status bar shares thin rounded bars for quota and Ctx, with remaining quota above and context occupancy below', ok: await win.webContents.executeJavaScript(\`(() => {
      const bars = () => [...document.querySelectorAll('#oneai-statusbar-quota [role="progressbar"], #oneai-statusbar-usage [role="progressbar"]')];
      const track = bar => bar.querySelector('.quota-track');
      const fill = bar => track(bar).firstElementChild;
      const first = bars();
      const basicOk = first.length === 3 && first.map(b => b.getAttribute('aria-valuenow')).join() === '82,65,62' && first.map(b => fill(b).style.width).join() === '82%,65%,62%';
      const shapeOk = first.length === 3 && first.every(bar => {
        const trackStyle = getComputedStyle(track(bar));
        const fillStyle = getComputedStyle(fill(bar));
        return getComputedStyle(bar).width === getComputedStyle(first[0]).width
          && trackStyle.borderRadius !== '0px' && fillStyle.borderRadius !== '0px'
          && trackStyle.height === '4px' && fillStyle.height === trackStyle.height && trackStyle.backgroundImage === 'none'
          && !bar.textContent.includes('[') && !bar.textContent.includes(']') && fill(bar).classList.contains('bg-accent')
          && !getComputedStyle(bar.parentElement).fontFamily.toLowerCase().includes('mono');
      });
      const layoutOk = first[0].getBoundingClientRect().right < first[1].getBoundingClientRect().left
        && first[0].getBoundingClientRect().top === first[1].getBoundingClientRect().top
        && first[0].parentElement.textContent.endsWith('82% left(resets 06:43)')
        && first[1].parentElement.textContent.endsWith('65% left(resets 20:52 on 30 Nov)');
      window.drawQuota({ ctxPercent: 65 });
      const warningOk = fill(bars()[2]).classList.contains('bg-warning');
      window.drawQuota({ fiveHourPercent: 0, sevenDayPercent: 100, ctxPercent: 85 });
      const edge = bars();
      const edgeOk = fill(edge[0]).style.width === '0%' && fill(edge[1]).style.width === '100%' && fill(edge[2]).classList.contains('bg-danger');
      window.drawQuota({ fiveHourPercent: -1, fiveHourResetsIn: '--' });
      const unknown = bars()[0];
      const unknownOk = unknown.getAttribute('aria-valuenow') === null && !fill(unknown)
        && unknown.nextElementSibling.textContent === '--' && !unknown.parentElement.querySelector('.quota-reset');
      // 上下文超过 50% 显示新建交接提醒，<= 50% 不显示，点击触发回调
      window.drawQuota({ ctxPercent: 50 });
      const hiddenAt50 = !document.querySelector('[data-handoff-ctx-hint]');
      window.drawQuota({ ctxPercent: 51 });
      const hint51 = document.querySelector('[data-handoff-ctx-hint]');
      const beforeEvents = window.events.length;
      hint51?.querySelector('button[aria-label="上下文已超过 50%，新建交接"]')?.click();
      const handoffOk = hiddenAt50 && Boolean(hint51) && window.events.slice(beforeEvents).includes('statusbar-handoff');
      return basicOk && shapeOk && layoutOk && warningOk && edgeOk && unknownOk && handoffOk;
    })()\`) });
    result.push({ name: 'status bar dims labels, emphasizes key values and colors quota only past thresholds', ok: await win.webContents.executeJavaScript(\`(() => {
      const pct = () => [...document.querySelectorAll('#oneai-statusbar-quota [data-quota-tone]')];
      const fills = () => [...document.querySelectorAll('#oneai-statusbar-quota [role="progressbar"]')].map((bar) => bar.querySelector('.absolute'));
      const toneOf = (five, seven) => { window.drawQuota({ fiveHourPercent: five, sevenDayPercent: seven }); return pct().map((el) => el.getAttribute('data-quota-tone')).join(','); };
      window.drawQuota({});
      const plain = pct().every((el) => el.classList.contains('text-fg') && el.classList.contains('font-medium')) && fills().every((el) => el.classList.contains('bg-accent'));
      const thresholds = toneOf(20, 19) === 'plain,warn' && toneOf(5, 4.9) === 'warn,bad' && toneOf(0, 100) === 'bad,plain';
      window.drawQuota({ fiveHourPercent: 12, sevenDayPercent: 3 });
      const colored = pct()[0].classList.contains('text-warning') && fills()[0].classList.contains('bg-warning') && pct()[1].classList.contains('text-danger') && fills()[1].classList.contains('bg-danger');
      window.drawQuota({});
      const labels = [...document.querySelectorAll('#oneai-statusbar-quota .quota-window > span:first-child, .quota-reset')].every((el) => el.classList.contains('text-fg-faint'));
      const usage = document.querySelector('#oneai-statusbar-usage .quota-usage');
      const tokenValues = [...usage.querySelectorAll('.quota-tokens-breakdown > span')];
      const secondary = tokenValues.length === 3 && tokenValues.every((el) => el.classList.contains('text-fg-muted'));
      const cost = [...usage.querySelectorAll('span')].find((el) => el.textContent === '$0.24');
      const ctx = usage.querySelector('.quota-ctx > span:last-child');
      const key = cost?.classList.contains('font-medium') && cost.classList.contains('text-fg') && ctx?.classList.contains('font-medium');
      const task = document.getElementById('oneai-statusbar-task')?.classList.contains('font-medium');
      return plain && thresholds && colored && labels && secondary && key && task;
    })()\`) });
    result.push({ name: 'quota relay hint sits in the lower status row, relays to the named account or opens account setup, and can be dismissed', ok: await win.webContents.executeJavaScript(\`(() => {
      window.relayHint = { accountName: '账号 2', onRelay: () => window.events.push('relay'), onDismiss: () => window.events.push('relay-dismiss') };
      window.draw();
      const hint = document.querySelector('[data-quota-relay-hint]');
      const row = document.getElementById('oneai-statusbar-usage').parentElement.getBoundingClientRect();
      const rect = hint?.getBoundingClientRect();
      const modelOk = (() => { const items = [...document.querySelectorAll('#oneai-statusbar-quota *')].filter((el) => el.children.length === 0 && el.getBoundingClientRect().width > 0); return items.length > 0; })();
      const inRow = rect && rect.top >= row.top && rect.bottom <= row.bottom && rect.right <= row.right;
      const before = window.events.length;
      hint?.querySelector('button')?.click();
      hint?.querySelector('button[aria-label="忽略额度用尽提醒"]')?.click();
      const clicks = window.events.slice(before).join('|') === 'relay|relay-dismiss';
      const named = hint?.textContent.includes('用 账号 2 接力');
      window.relayHint = { accountName: null, onRelay: () => window.events.push('relay-add'), onDismiss: () => {} };
      window.draw();
      const addHint = document.querySelector('[data-quota-relay-hint]');
      addHint?.querySelector('button')?.click();
      const addOk = addHint?.textContent.includes('添加账号') && window.events.includes('relay-add');
      const clockVisible = document.querySelector('#oneai-statusbar-quota').nextElementSibling?.getBoundingClientRect().width > 0;
      window.relayHint = undefined;
      window.draw();
      const gone = !document.querySelector('[data-quota-relay-hint]');
      return Boolean(inRow && modelOk && clicks && named && addOk && clockVisible && gone);
    })()\`) });
    result.push({ name: 'Codex with account quota but no task usage shows empty session metrics on the lower left', ok: await win.webContents.executeJavaScript(\`(() => {
      const noUsage = { cliId: 'codex', tokens: undefined, tokenInput: undefined, tokenOutput: undefined, tokenCache: undefined, cacheHitPercent: undefined, costUsd: undefined, ctxPercent: undefined, ctxTokens: undefined };
      window.drawQuota(noUsage);
      const usage = document.querySelector('#oneai-statusbar-usage .quota-usage');
      const top = document.getElementById('oneai-statusbar-quota').parentElement.getBoundingClientRect();
      const rect = usage?.firstElementChild?.getBoundingClientRect();
      const lowerLeft = rect?.width > 0 && rect.left === top.left && rect.top >= top.bottom;
      const placeholders = usage?.children[0]?.innerText === 'Tokens: in --, out --, cache --'
        && usage.children[1]?.innerText === 'Cache: --' && usage.querySelector('.quota-ctx')?.textContent === 'Ctx: --';
      window.drawQuota({ cliId: 'codex' });
      const liveUsage = document.querySelector('#oneai-statusbar-usage .quota-usage');
      return lowerLeft && placeholders && liveUsage?.textContent.includes('Cache: 99%') && liveUsage.querySelector('.quota-ctx').lastElementChild.textContent === '62%';
    })()\`) });
    result.push({ name: 'Codex recent usage is labeled on the lower row while the upper row identifies the configured model', ok: await win.webContents.executeJavaScript(\`(() => {
      window.drawQuota({ cliId: 'codex', sessionScope: 'latest', ctxEstimated: true });
      const usage = document.querySelector('#oneai-statusbar-usage .quota-usage');
      const limits = document.querySelector('#oneai-statusbar-quota');
      const latestOk = usage?.firstElementChild?.textContent === 'Recent'
        && usage.textContent.includes('Cache: 99%')
        && usage.querySelector('.quota-ctx').title.includes('最近活跃会话')
        && limits?.querySelector('.quota-limits')?.title.startsWith('配置模型');
      const otherLanguagesOk = ['zh-TW', 'en'].every(language => {
        window.setUiLanguage(language);
        window.drawQuota({ cliId: 'codex', sessionScope: 'latest' });
        return document.querySelector('#oneai-statusbar-usage .quota-usage > span:first-child[lang="en"]')?.textContent === 'Recent';
      });
      window.setUiLanguage('zh-CN');
      window.drawQuota({ cliId: 'codex', sessionScope: 'task' });
      return latestOk && otherLanguagesOk && document.querySelector('#oneai-statusbar-usage .quota-usage')?.firstElementChild?.textContent.startsWith('Tokens:');
    })()\`) });
    result.push({ name: 'status bar renders Ctx 0%, token-only Ctx, and legacy total Tokens fallback', ok: await win.webContents.executeJavaScript(\`(() => {
      window.drawQuota({ ctxPercent: 0 });
      const zeroCtx = document.querySelector('.quota-ctx');
      const zeroOk = zeroCtx.lastElementChild.textContent === '0%' && zeroCtx.querySelector('[role="progressbar"]').getAttribute('aria-valuenow') === '0';
      window.drawQuota({ ctxPercent: undefined, ctxTokens: 195_000, ctxWindow: undefined });
      const tokenCtx = document.querySelector('.quota-ctx');
      const tokCtxOk = tokenCtx.textContent === 'Ctx: 195k' && !tokenCtx.querySelector('[role="progressbar"]');
      window.drawQuota({ tokens: 866_000, tokenInput: undefined, tokenOutput: undefined, tokenCache: undefined, cacheHitPercent: undefined });
      const legacyOk = document.getElementById('oneai-statusbar-usage').textContent.includes('Tokens: 866k');
      return zeroOk && tokCtxOk && legacyOk;
    })()\`) });
    result.push({ name: 'status bar labels latest-session metrics, estimated context, and unknown quota', ok: await win.webContents.executeJavaScript(\`(() => {
      window.drawQuota({ cliId: 'opencode', sessionScope: 'latest', ctxEstimated: true, fiveHourPercent: -1, fiveHourResetsIn: '--', sevenDayPercent: -1, sevenDayResetsOn: '--' });
      const bar = document.getElementById('oneai-statusbar');
      const limits = [...bar.querySelectorAll('#oneai-statusbar-quota .quota-bar')];
      return bar.querySelector('.quota-usage')?.firstElementChild?.textContent === 'Recent' && limits.length === 2 && limits.every(limit => limit.nextElementSibling.textContent === '--')
        && [...bar.querySelectorAll('[title]')].some(el => el.title.includes('最近活跃会话') && el.title.includes('按最近请求估算'));
    })()\`) });
    await win.webContents.executeJavaScript("window.draw(); document.querySelector('button[aria-current]').focus()");
    await key('F2', 'F2', 113);
    await win.webContents.debugger.sendCommand('Input.insertText', { text: '重命名后的任务' });
    await key('Enter', 'Enter', 13, '\\r');
    result.push({ name: 'F2 renames task without leaving a blue focus outline on the task card', ok: await win.webContents.executeJavaScript("(() => { const btn = document.querySelector('[data-task-id=task] button[data-keep-focus]'); return window.events.includes('rename:重命名后的任务') && document.activeElement === btn && btn?.dataset.renameFocused === 'true' && getComputedStyle(btn).outlineStyle === 'none'; })()") });
    // 侧栏交互：文件夹树、Git 分支、「+」CLI 菜单、右键菜单、中键关闭、键盘与拖拽排序（任务只能在文件夹内、文件夹整体排序）
    result.push(...await win.webContents.executeJavaScript(\`(async () => {
      const checks = [];
      const check = (name, ok) => checks.push({ name, ok: Boolean(ok) });
      const tick = () => new Promise(r => setTimeout(r, 100));
      const row = id => document.querySelector('[data-task-id="side-' + id + '"]');
      const folderRows = () => [...document.querySelectorAll('[data-folder-row]')];
      const menuText = () => document.querySelector('[role="menu"]')?.textContent || '';
      const item = text => [...document.querySelectorAll('[role="menuitem"]')].find(b => b.textContent.includes(text));
      const rightClick = el => el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 60, clientY: 120 }));
      const dt = new DataTransfer();
      const drag = (el, type) => el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt }));
      window.events = [];
      window.drawSidebar(); await tick();
      check('background task shows unread marker', row('b').textContent.includes('待查看'));
      check('active task shows no unread marker', !row('a').textContent.includes('待查看'));
      check('task rows show the CLI name for screen readers', row('c').textContent.includes('Claude Code'));
      check('project section header shows the project count and the running count without a separate task header',
        document.querySelector('[data-sidebar-projects-title]')?.textContent === '项目（3）'
        && !document.querySelector('aside').textContent.includes('当前任务')
        && getComputedStyle(document.querySelector('[data-sidebar-projects]')).fontSize === '13px');
      const summaryOf = id => row(id).querySelector('[data-task-summary]');
      check('a task with a session shows its latest message on a second line', summaryOf('a')?.textContent === 'Fix the login bug');
      check('a task with no message yet shows the new-session line with its start time', /^新会话 · [0-9]{2}:[0-9]{2}$/.test(summaryOf('b')?.textContent || ''));
      const created = new Date(1);
      const localTime = [created.getHours(), created.getMinutes()].map(part => String(part).padStart(2, '0')).join(':');
      check('the new-session time uses system local time', summaryOf('b')?.textContent === '新会话 · ' + localTime);
      check('a task whose summary is not read yet reserves the line without text', summaryOf('d') && summaryOf('d').textContent.trim() === '' && summaryOf('d').getBoundingClientRect().height > 0);
      check('CLIs without readable sessions stay single-line', !summaryOf('t'));
      check('a long message is truncated to one line instead of wrapping', summaryOf('c').scrollWidth > summaryOf('c').clientWidth && summaryOf('c').getBoundingClientRect().height < 24);
      check('badges and the order number stay right-aligned in both single- and two-line rows', ['a', 't'].every(id => { const btn = row(id).querySelector('button'); const num = row(id).querySelector('.font-mono'); return btn.getBoundingClientRect().right - num.getBoundingClientRect().right < 12; }));
      check('second-line text is at least 12px', parseFloat(getComputedStyle(summaryOf('a')).fontSize) >= 12);
      {
        const modelOf = id => row(id).querySelector('[data-task-model]');
        const line = summaryOf('a').parentElement;
        check('the current model and effort show at the right end of the second line', modelOf('a')?.firstElementChild.textContent === 'gpt-6-codex'
          && modelOf('a').lastElementChild.textContent === '· high'
          && modelOf('a').parentElement === line
          && modelOf('a').getBoundingClientRect().left >= summaryOf('a').getBoundingClientRect().right
          && line.getBoundingClientRect().right - modelOf('a').getBoundingClientRect().right < 2
          && Math.abs(modelOf('a').getBoundingClientRect().top - summaryOf('a').getBoundingClientRect().top) < 6);
        const c = modelOf('c');
        check('a long model name is truncated and leaves room for the message', Boolean(c) && c.firstElementChild.scrollWidth > c.firstElementChild.clientWidth
          && c.getBoundingClientRect().width <= c.parentElement.getBoundingClientRect().width * 0.46
          && summaryOf('c').getBoundingClientRect().width > 20 && row('c').getBoundingClientRect().height < 60);
        check('tasks without a model show no model label', !modelOf('b') && !modelOf('t') && !modelOf('d'));
      }
      check('two-line rows are taller than single-line rows', row('a').getBoundingClientRect().height > row('t').getBoundingClientRect().height + 8);
      check('the status dot and label follow the task title', (() => { const dot = row('a').querySelector('button span.rounded-full'); const title = row('a').querySelector('button span.truncate'); return Boolean(dot && title) && dot.getBoundingClientRect().left > title.getBoundingClientRect().right && /空闲|运行中|启动中|等待输入|已停止|启动失败/.test(dot.parentElement.textContent); })());
      check('three folder rows with names and counts', folderRows().length === 3 && folderRows()[0].textContent.includes('OneAI') && folderRows()[1].textContent.includes('sports') && folderRows()[2].textContent.includes('empty'));
      check('git branch badges on folders that are repos only', folderRows()[0].querySelector('[data-git-branch]')?.textContent === 'main' && folderRows()[1].querySelector('[data-git-branch]')?.textContent === 'feature/x' && !folderRows()[2].querySelector('[data-git-branch]'));
      folderRows()[0].querySelector('button[aria-expanded]').click();
      check('clicking a folder toggles it', window.events.includes('toggle:D:/GitHub/OneAI'));
      {
        const before = window.events.length;
        folderRows()[1].querySelector('[data-folder-name]').click();
        folderRows()[1].querySelector('[data-folder-open-tree]').click();
        const added = window.events.slice(before);
        const treeBtn = folderRows()[1].querySelector('[data-folder-open-tree]');
        check('clicking a folder name toggles the folder like the chevron, and the separate tree button opens the project explorer',
          added.join() === 'toggle:D:/sports,open-tree:D:/sports'
          && folderRows()[1].querySelector('[data-folder-toggle]')?.hasAttribute('aria-expanded')
          && treeBtn.getAttribute('aria-label') === '查看 sports 的目录树'
          && getComputedStyle(treeBtn).opacity === '0');
        const grip = folderRows()[1].querySelector('button[draggable]');
        check('the folder drag handle is visible before hover, at least 20 px wide, with a 14 px grip icon',
          !grip.closest('[data-folder-head]').matches(':hover') && getComputedStyle(grip).opacity === '1'
          && grip.getBoundingClientRect().width >= 20 && grip.querySelector('svg').getBoundingClientRect().width >= 14);
        const toggle = folderRows()[1].querySelector('[data-folder-toggle]');
        check('the folder expand target covers the chevron and folder icon with a hit area at least 40 x 28 px',
          toggle.getBoundingClientRect().width >= 40 && toggle.getBoundingClientRect().height >= 28 && Boolean(toggle.querySelector('svg + .folder-card-icon > svg'))
          && !folderRows()[1].querySelector('[data-folder-open-tree] svg.text-accent'));
      }

      document.querySelector('button[aria-label="在 OneAI 中新建任务"]').click(); await tick();
      check('folder plus opens the CLI menu', ['Codex', 'Claude Code', '自定义命令与目录'].every(t => menuText().includes(t)) && !menuText().includes('在资源管理器中打开'));
      item('Claude Code').click(); await tick();
      check('choosing a CLI creates a task in that folder', window.events.includes('quick:D:/GitHub/OneAI:claude') && !document.querySelector('[role="menu"]'));
      rightClick(folderRows()[0].firstElementChild); await tick();
      check('folder menu offers new task and folder actions', ['Codex', '自定义命令与目录', '在资源管理器中打开', '复制路径', '移除项目'].every(t => menuText().includes(t)));
      item('自定义').click(); await tick();
      check('folder menu opens custom create for that folder', window.events.includes('custom:D:/GitHub/OneAI') && !document.querySelector('[role="menu"]'));
      rightClick(folderRows()[0].firstElementChild); await tick();
      item('在资源管理器中打开').click(); await tick();
      check('folder menu opens the folder', window.events.includes('open:D:/GitHub/OneAI'));
      rightClick(folderRows()[1].firstElementChild); await tick();
      check('folder removal uses the standard menu style', !item('移除项目').classList.contains('ctx-menu-item-danger'));
      item('移除项目').click(); await tick();
      check('folder menu removes the clicked folder', window.events.includes('remove:D:/sports'));
      const placeholder = [...folderRows()[2].querySelectorAll('button')].find(b => b.textContent.trim() === '新建任务');
      check('an empty folder offers a create placeholder and uses compact single-line header without task meta',
        Boolean(placeholder)
        && folderRows()[2].dataset.empty === 'true'
        && !folderRows()[2].querySelector('[data-folder-meta]')
        && Boolean(folderRows()[0].querySelector('[data-folder-meta]'))
        && folderRows()[2].querySelector('[data-folder-name]').getBoundingClientRect().height < folderRows()[0].querySelector('[data-folder-name]').getBoundingClientRect().height);
      placeholder.click(); await tick();
      check('the placeholder opens the CLI menu', menuText().includes('Claude Code'));
      document.body.click(); await tick();

      window.events = [];
      rightClick(row('b')); await tick();
      check('task menu lists all actions', ['重命名', '重启终端', '复制工作目录', '在资源管理器中打开', '关闭任务'].every(t => menuText().includes(t)));
      item('重启终端').click(); await tick();
      check('task menu restarts the clicked task', window.events.includes('restart:side-b'));
      rightClick(row('b')); await tick();
      item('在资源管理器中打开').click(); await tick();
      check('task menu opens the task directory', window.events.includes('open:D:/GitHub/OneAI'));
      row('b').dispatchEvent(new MouseEvent('auxclick', { bubbles: true, cancelable: true, button: 1 }));
      check('middle click closes the task', window.events.includes('close:side-b'));
      row('a').querySelector('button').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true, cancelable: true }));
      check('Alt+ArrowDown reorders the task', window.events.includes('reorder:side-a>side-b'));
      window.events = [];
      row('a').querySelector('button').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', altKey: true, bubbles: true, cancelable: true }));
      row('b').querySelector('button').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true, cancelable: true }));
      check('Alt+Arrow at a folder edge does nothing (tasks never leave their folder)', window.events.length === 0);
      drag(row('b'), 'dragstart'); await tick();
      drag(row('a'), 'dragover'); await tick();
      drag(row('a'), 'drop'); await tick();
      check('dragging a task onto another in the same folder reorders them', window.events.includes('reorder:side-b>side-a'));
      window.events = [];
      drag(row('b'), 'dragstart'); await tick();
      drag(row('c'), 'dragover'); await tick();
      drag(row('c'), 'drop'); await tick();
      drag(row('b'), 'dragend'); await tick();
      check('dropping a task onto another folder does nothing', window.events.length === 0);
      const grip = i => folderRows()[i].querySelector('button[draggable]');
      grip(0).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true, cancelable: true }));
      check('Alt+ArrowDown on a folder handle moves the folder', window.events.includes('reorder-folder:D:/GitHub/OneAI>D:/sports'));
      window.events = [];
      drag(grip(0), 'dragstart'); await tick();
      drag(folderRows()[1], 'dragover'); await tick();
      drag(folderRows()[1], 'drop'); await tick();
      check('dragging a folder onto another reorders the folders', window.events.includes('reorder-folder:D:/GitHub/OneAI>D:/sports'));

      check('the sidebar omits the Recent tasks section', !document.querySelector('[data-recent-section]'));
      {
        const projectsToggle = document.querySelector('[data-sidebar-projects-toggle]');
        projectsToggle.click(); await tick();
        const collapsedOk = projectsToggle.getAttribute('aria-expanded') === 'false' && folderRows().length === 0
          && localStorage.getItem('oneai_projects_collapsed') === 'true';
        projectsToggle.click(); await tick();
        check('the Projects section collapses and expands and remembers the state',
          collapsedOk && projectsToggle.getAttribute('aria-expanded') === 'true' && folderRows().length === 3 && localStorage.getItem('oneai_projects_collapsed') === 'false');
      }
      document.querySelector('[data-sidebar-new-project]').click();
      check('new project button asks the app to open the project modal', window.events.includes('add-folder'));
      {
        const footer = document.querySelector('#oneai-sidebar [data-sidebar-footer]');
        const settingsBtn = footer?.querySelector('[data-sidebar-settings]');
        const shotBtn = footer?.querySelector('[data-sidebar-screenshot]');
        const aside = document.querySelector('#oneai-sidebar').getBoundingClientRect();
        check('sidebar footer holds Screenshot on the left and Settings on the right at the bottom, with no settings card at the top',
          settingsBtn?.textContent.trim() === '设置' && shotBtn?.textContent.trim() === '截图'
          && document.querySelectorAll('#oneai-sidebar [data-sidebar-settings]').length === 1
          && Math.abs(settingsBtn.getBoundingClientRect().top - shotBtn.getBoundingClientRect().top) < 1
          && settingsBtn.getBoundingClientRect().left >= shotBtn.getBoundingClientRect().right - 1
          && aside.bottom - footer.getBoundingClientRect().bottom < 1
          && settingsBtn.getBoundingClientRect().top > document.querySelector('[data-sidebar-projects]').getBoundingClientRect().top
          && footer.scrollWidth <= footer.clientWidth + 1);
        window.events = [];
        settingsBtn.click(); shotBtn.click();
        check('footer Settings and Screenshot buttons trigger their actions', window.events.join(',') === 'open-settings,screenshot');
      }
      check('new project is the + in the project header',
        document.querySelector('[data-sidebar-new-project]')?.closest('[data-sidebar-projects]') !== null
        && document.querySelector('[data-sidebar-new-project]').textContent.trim() === '新建项目'
        && (() => { const head = document.querySelector('[data-sidebar-projects]'); return head.scrollWidth <= head.clientWidth + 1; })());

      window.drawSidebar(true); await tick();
      const strip = id => document.querySelector('button[data-task-id="side-' + id + '"]');
      check('collapsed strip marks unread task', strip('b').getAttribute('aria-label').includes('待查看') && !strip('a').getAttribute('aria-label').includes('待查看'));
      check('collapsed strip unread differs from active', getComputedStyle(strip('b')).backgroundColor !== getComputedStyle(strip('a')).backgroundColor);
      check('collapsed strip has one button per folder', document.querySelectorAll('[data-folder-strip]').length === 3);
      {
        const settingsIcon = document.querySelector('#oneai-sidebar [data-sidebar-settings]');
        const shotIcon = document.querySelector('#oneai-sidebar [data-sidebar-screenshot]');
        check('collapsed strip keeps Settings and Screenshot together at the bottom',
          Boolean(settingsIcon && shotIcon) && settingsIcon.nextElementSibling === shotIcon && shotIcon.getAttribute('aria-label') === '截图'
          && shotIcon.getBoundingClientRect().top > document.querySelector('[data-folder-strip]').getBoundingClientRect().bottom);
      }
      window.events = [];
      document.querySelector('[data-folder-strip]').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 20, clientY: 120 })); await tick();
      check('right-clicking a collapsed folder button opens the CLI menu', menuText().includes('Claude Code'));
      document.body.click(); await tick();
      document.querySelector('[data-folder-strip]').click(); await tick();
      check('clicking a collapsed folder button expands the sidebar and jumps to that folder instead of opening a menu',
        window.events.includes('toggle-collapse') && !document.querySelector('[role="menu"]')
        && document.querySelector('[data-folder-strip]').getAttribute('aria-label').startsWith('展开侧栏并定位到')
        && !document.querySelector('[data-folder-strip] svg + svg'));

      // 后台运行中任务（含激活任务空闲、Dashboard 视图、折叠侧栏）环形霓虹效果
      window.drawSidebar(false, false, null, false, ['side-b', 'side-c']); await tick();
      check('background running tasks show neon ring while idle active task does not',
        !row('a').classList.contains('task-neon-running') && !row('a').querySelector('[data-task-neon]')
        && row('b').classList.contains('task-neon-running') && Boolean(row('b').querySelector('[data-task-neon="running"]'))
        && row('c').classList.contains('task-neon-running') && Boolean(row('c').querySelector('[data-task-neon="running"]')));
      check('adjacent selected and running task cards have at least six pixels of vertical separation',
        row('b').getBoundingClientRect().top - row('a').getBoundingClientRect().bottom >= 6);
      const pulse = id => document.querySelector('[data-folder-task-pulse="side-' + id + '"]');
      const runningPulse = pulse('b');
      const runningLead = document.querySelector('[data-folder-task-lead="side-b"]');
      const connector = runningLead.ownerSVGElement;
      const trunk = connector.querySelector('[data-folder-task-trunk]');
      const cardBounds = row('b').getBoundingClientRect();
      const pulseBounds = connector.getBoundingClientRect();
      const circuitStart = runningLead.getPointAtLength(0);
      const circuitEnd = runningLead.getPointAtLength(runningLead.getTotalLength());
      const trunkStart = trunk.getPointAtLength(0);
      const trunkEnd = trunk.getPointAtLength(trunk.getTotalLength());
      const circuitLength = runningLead.getTotalLength();
      check('folder lead line starts at the folder and turns right into the running card left edge without wrapping around the card', Boolean(pulse('c')) && !pulse('a')
        && trunkStart.y === 0 && Math.abs(trunkStart.x - circuitStart.x) <= 0.5 && trunkEnd.y >= cardBounds.y - pulseBounds.y
        && circuitStart.y === 0
        && Math.abs(pulseBounds.y + circuitEnd.y - (cardBounds.y + cardBounds.height / 2)) <= 2.5
        && Math.abs(pulseBounds.x + circuitEnd.x - cardBounds.x) <= 2.5
        && circuitLength < cardBounds.width + cardBounds.height);
      const pulseStyle = getComputedStyle(runningPulse);
      const flowFrom = parseFloat(runningPulse.style.getPropertyValue('--flow-from'));
      const flowTo = parseFloat(runningPulse.style.getPropertyValue('--flow-to'));
      const reducedPulse = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      check('folder lead line animates a single packet into the card or hides it under reduced motion',
        flowTo > flowFrom && (flowTo - flowFrom) >= circuitLength && (reducedPulse
          ? pulseStyle.display === 'none'
          : pulseStyle.animationName === 'folder-task-pulse-flow-y'
            && pulseStyle.animationIterationCount === 'infinite'));
      const pad = document.querySelector('[data-folder-task-pad="side-b"]');
      const circuit = document.querySelector('[data-folder-task-circuit="side-b"]');
      const packets = [...circuit.querySelectorAll('.folder-task-packet')];
      const travelOf = (el) => parseFloat(el.style.getPropertyValue('--flow-to')) - parseFloat(el.style.getPropertyValue('--flow-from'));
      const padBounds = pad.getBoundingClientRect();
      check('folder lead packet runs down the trunk then right into the card on one shared timeline and lands on a card-edge pad that flashes on arrival',
        packets.length === 2
        && packets.every((el) => el.parentElement.classList.contains('folder-task-lane') && getComputedStyle(el.parentElement).overflow === 'hidden')
        && packets.every((el) => Math.abs(travelOf(el) - travelOf(runningPulse)) < 0.2
          && el.style.getPropertyValue('--flow-duration') === runningPulse.style.getPropertyValue('--flow-duration'))
        && Math.abs(padBounds.x + padBounds.width / 2 - cardBounds.x) <= 2.5
        && Math.abs(padBounds.y + padBounds.height / 2 - (cardBounds.y + cardBounds.height / 2)) <= 2.5
        && parseFloat(pad.style.getPropertyValue('--arrive-delay')) > 0
        && parseFloat(pad.style.getPropertyValue('--arrive-delay')) < parseFloat(pad.style.getPropertyValue('--flow-duration'))
        && (reducedPulse || getComputedStyle(pad).animationName === 'folder-task-pad-flash'));
      // 无人观看（data-motion-paused）时切到静态样式：数据包隐藏、焊盘常亮不闪；恢复后动画回来
      document.documentElement.dataset.motionPaused = 'true';
      const pausedPad = getComputedStyle(pad);
      check('unattended window stops the folder pulse: packets hidden, pad lit without animation',
        packets.every((el) => getComputedStyle(el).display === 'none')
        && pausedPad.animationName === 'none' && pausedPad.opacity === '1'
        && document.getAnimations().filter((a) => circuit.contains(a.effect?.target ?? null)).length === 0);
      document.documentElement.dataset.motionPaused = 'false';
      check('attended window resumes the folder pulse',
        reducedPulse || (getComputedStyle(packets[0]).display !== 'none' && getComputedStyle(pad).animationName === 'folder-task-pad-flash'));
      delete document.documentElement.dataset.motionPaused;
      check('folder pulse animates only compositor-friendly HTML layers: static SVG rails, packet keyframes limited to transform and opacity',
        [...connector.querySelectorAll('*')].every((el) => getComputedStyle(el).animationName === 'none')
        && [...document.styleSheets].flatMap((sheet) => { try { return [...sheet.cssRules]; } catch { return []; } })
          .filter((rule) => rule instanceof CSSKeyframesRule && /^folder-task-/.test(rule.name))
          .every((rule) => [...rule.cssRules].every((frame) => [...frame.style].every((prop) => prop === 'transform' || prop === 'opacity'))));
      {
        const target = row('b');
        const rect = target.getBoundingClientRect();
        target.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: rect.left + 20, clientY: rect.top + 5, pointerType: 'mouse' }));
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const activeHud = document.querySelector('[data-hud-active="true"].hud-item');
        check('sidebar rows follow macOS: no pointer spotlight or glow ring on hover, the selected row is a plain rounded fill without corner brackets or shadow',
          target.style.getPropertyValue('--mx') === ''
          && getComputedStyle(target, '::before').content === 'none'
          && getComputedStyle(target, '::after').content === 'none'
          && Boolean(activeHud)
          && getComputedStyle(activeHud).backgroundImage === 'none'
          && getComputedStyle(activeHud).boxShadow === 'none'
          && getComputedStyle(activeHud).borderRadius === '8px');
      }
      check('folder pulse renders clean monochrome without SVG gaussian blur or neon gradient',
        !connector.querySelector('feGaussianBlur') && !connector.querySelector('[filter]') && !connector.querySelector('linearGradient'));
      document.documentElement.dataset.windowHidden = 'true';
      check('running circuit beam pauses when window is minimized or hidden',
        window.matchMedia('(prefers-reduced-motion: reduce)').matches || getComputedStyle(runningPulse).animationPlayState === 'paused');
      document.documentElement.dataset.windowHidden = 'false';
      check('running circuit beam resumes when window is visible again',
        window.matchMedia('(prefers-reduced-motion: reduce)').matches || getComputedStyle(runningPulse).animationPlayState === 'running');
      window.drawSidebar(false, false, null, true, ['side-b', 'side-c']); await tick();
      check('running tasks keep neon ring while Dashboard is active',
        !row('a').querySelector('[data-task-neon]')
        && Boolean(row('b').querySelector('[data-task-neon="running"]'))
        && Boolean(row('c').querySelector('[data-task-neon="running"]')));
      check('background folder pulses stay visible on Dashboard', Boolean(pulse('b') && pulse('c')));
      window.drawSidebar(false, false, null, false, ['side-c']); await tick();
      check('a task that leaves running status loses its pulse', !pulse('b') && Boolean(pulse('c')));
      window.drawSidebar(true, false, null, false, ['side-b', 'side-c']); await tick();
      check('collapsed rail running tasks show neon ring without horizontal overflow',
        !strip('a').classList.contains('task-neon-running') && !strip('a').querySelector('[data-task-neon]')
        && strip('b').classList.contains('task-neon-running') && Boolean(strip('b').querySelector('[data-task-neon="running"]'))
        && strip('c').classList.contains('task-neon-running') && Boolean(strip('c').querySelector('[data-task-neon="running"]'))
        && strip('b').scrollWidth <= strip('b').clientWidth);
      return checks;
    })()\`));
    // 终端按需创建：只为选中过的任务创建 xterm 实例，避免 WebGL 上下文随任务数量溢出
    result.push(...await win.webContents.executeJavaScript(\`(async () => {
      const checks = [];
      const check = (name, ok) => checks.push({ name, ok: Boolean(ok) });
      const tick = (ms = 300) => new Promise(r => setTimeout(r, ms));
      for (const [name, fn] of [['getSessionBuffer', async () => ''], ['writeSession', async () => {}], ['resizeSession', async () => {}], ['onSessionData', () => () => {}], ['onSessionExit', () => () => {}]]) if (!window.electronAPI[name]) window.electronAPI[name] = fn;
      window.drawTermMany(20, 0); await tick();
      check('only the active task gets a terminal instance at startup', document.querySelectorAll('.xterm').length === 1);
      window.drawTermMany(20, 5); await tick();
      check('selecting another task creates its terminal and keeps the first one alive', document.querySelectorAll('.xterm').length === 2);
      const originalSubscribe = window.electronAPI.onSessionData;
      const originalWrite = window.TerminalCtor.prototype.write;
      let emit;
      let originalTerminal;
      try {
        window.clearRoot();
        window.electronAPI.onSessionData = (callback) => { emit = callback; return () => {}; };
        window.TerminalCtor.prototype.write = function(data, callback) {
          if (typeof data === 'string' && data.includes('before-webgl-eviction')) originalTerminal = this;
          return originalWrite.call(this, data, callback);
        };
        window.drawTermMany(5, 0); await tick();
        const newline = String.fromCharCode(13, 10);
        emit({ id: 'many-0', data: 'before-webgl-eviction' + newline + ('scrollback line' + newline).repeat(100) });
        await tick(80);
        const hasWebgl = () => Boolean(originalTerminal?.element?.querySelector('.xterm-screen canvas'));
        const startedWithWebgl = hasWebgl();
        for (let i = 1; i < 5; i++) {
          window.drawTermMany(5, i); await tick(100);
        }
        check('WebGL is released from the fifth most recently used terminal', !hasWebgl());
        emit({ id: 'many-0', data: 'after-webgl-eviction' + newline });
        window.drawTermMany(5, 0); await tick();
        const buffer = originalTerminal?.buffer.active;
        const lines = Array.from({ length: buffer?.length ?? 0 }, (_, i) => buffer.getLine(i)?.translateToString(true));
        check('switching back restores rendering and keeps both terminal messages',
          (!startedWithWebgl || hasWebgl())
          && lines.slice(0, buffer?.baseY ?? 0).some(line => line?.includes('before-webgl-eviction'))
          && lines.some(line => line?.includes('after-webgl-eviction')));
      } finally {
        window.clearRoot();
        window.electronAPI.onSessionData = originalSubscribe;
        window.TerminalCtor.prototype.write = originalWrite;
      }
      return checks;
    })()\`));
    // 提示词历史弹窗
    result.push(...await win.webContents.executeJavaScript(\`(async () => {
      const checks = [];
      const check = (name, ok) => checks.push({ name, ok: Boolean(ok) });
      const tick = (ms = 120) => new Promise(r => setTimeout(r, ms));
      window.events = [];
      const now = Date.now();
      const prompts = [{ text: 'old fix login', at: now - 3 * 86400000 }, { text: 'add tests', at: now - 60000 }, { text: 'fix the build' }];
      window.drawPromptHistory({ ok: true, prompts }, true); await tick();
      const rows = () => [...document.querySelectorAll('[data-prompt-index]')].map((r) => r.querySelector('button').textContent);
      check('prompt history lists newest prompt first', rows().length === 3 && rows()[0].includes('fix the build') && rows()[2].includes('old fix login'));
      const search = document.querySelector('input[placeholder="搜索提示词"]');
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(search, 'fix'); search.dispatchEvent(new Event('input', { bubbles: true })); await tick();
      check('prompt history search filters and highlights keywords', rows().length === 2 && document.querySelectorAll('#prompt-history-list mark').length === 2);
      search.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
      search.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })); await tick();
      search.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); await tick();
      check('arrow keys plus Enter insert the selected prompt into the terminal', window.events.includes('prompt-insert:old fix login'));
      document.querySelector('[data-prompt-index="0"] button').click(); await tick();
      check('clicking a prompt inserts it', window.events.includes('prompt-insert:fix the build'));
      window.drawPromptHistory({ ok: true, prompts }, false); await tick();
      check('stopped task shows copy hint instead of inserting', document.body.textContent.includes('终端未运行，点击复制提示词') && !document.body.textContent.includes('点击填入终端输入框'));
      window.drawPromptHistory({ ok: true, prompts: [], error: 'no-session' }, true); await tick();
      check('prompt history explains a missing session', document.body.textContent.includes('还没有找到这个任务的会话记录'));
      window.drawPromptHistory({ ok: false, prompts: [], error: 'read-failed' }, true); await tick();
      check('prompt history shows read failure as an alert', document.querySelector('[role="alert"]')?.textContent.includes('读取提示词失败'));
      return checks;
    })()\`));
    // 历史会话抽屉
    result.push(...await win.webContents.executeJavaScript(\`(async () => {
      const checks = [];
      const check = (name, ok) => checks.push({ name, ok: Boolean(ok) });
      const tick = (ms = 200) => new Promise(r => setTimeout(r, ms));
      window.events = [];
      window.drawHistory(['claude:default:h2']); await tick(400);
      const groups = [...document.querySelectorAll('[data-history-group]')].map(e => e.textContent);
      check('history is split into today / yesterday / earlier', groups.join('|') === '今天|昨天|更早');
      const rows = [...document.querySelectorAll('[data-history-group] ~ div, [data-history-group] + div')];
      const text = document.body.textContent;
      check('rows show folder name and relative time instead of the full path', text.includes('OneAI') && !text.includes('D:/GitHub/OneAI') && text.includes('分钟前'));
      check('git branch badge only on repositories', document.querySelectorAll('[data-git-branch]').length === 1 && document.querySelector('[data-git-branch]').textContent.includes('main'));
      const openLabels = [...document.querySelectorAll('[data-history-open]')];
      check('history only marks the open CLI when two sessions share the same id', openLabels.length === 1 && openLabels[0].closest('button')?.textContent.includes('Yesterday one'));
      const historySearch = document.querySelector('input[placeholder="搜索标题或目录"]');
      historySearch.blur(); await tick(50);
      const borderBlurred = getComputedStyle(historySearch.parentElement).borderColor;
      historySearch.focus(); await tick(50);
      check('history search box shows no focus outline or highlighted border', (getComputedStyle(historySearch).outlineStyle === 'none' || getComputedStyle(historySearch).outlineColor === 'rgba(0, 0, 0, 0)') && getComputedStyle(historySearch.parentElement).borderColor === borderBlurred);
      const drawerRect = document.querySelector('[role="dialog"]').getBoundingClientRect();
      window.historyDrawerStyle = { width: Math.round(drawerRect.width), search: getComputedStyle(historySearch.parentElement).padding + '|' + getComputedStyle(historySearch).fontSize };
      {
        const dlg = document.querySelector('[role="dialog"]');
        const list = document.getElementById('history-list');
        // 打开动画（缩放）进行中测得的尺寸不准，关掉动画后重新测量
        dlg.style.animation = 'none'; await tick(50);
        const box = dlg.getBoundingClientRect();
        const midX = box.left + box.width / 2, midY = box.top + box.height / 2;
        check('history opens as a centered fixed-height dialog in the new-project style with an in-dialog scrolling list',
          Math.abs(midX - window.innerWidth / 2) <= 2 && Math.abs(midY - window.innerHeight / 2) <= 2
          && Math.round(box.height) === Math.round(Math.min(800, window.innerHeight * 0.85))
          && dlg.classList.contains('hud-surface') && !dlg.classList.contains('drawer-panel')
          && getComputedStyle(list).overflowY === 'auto' && list.getBoundingClientRect().bottom <= box.bottom);
      }
      const cliPills = () => [...document.querySelectorAll('[role="radiogroup"][aria-label="按 CLI 筛选"] [data-history-cli]')];
      check('history CLI filter pills are built from the CLIs present in the history, with counts',
        cliPills().map(b => b.getAttribute('data-history-cli')).join('|') === 'all|agy|claude|codex|kimi|opencode'
        && cliPills()[0].textContent.includes('5') && cliPills()[0].getAttribute('aria-checked') === 'true');
      cliPills().find(b => b.getAttribute('data-history-cli') === 'codex').click(); await tick(60);
      check('clicking a CLI pill filters the list to that CLI', document.querySelectorAll('[data-history-index]').length === 1 && document.body.textContent.includes('Today one') && !document.body.textContent.includes('Agy session'));
      cliPills()[0].click(); await tick(60);
      const typeHistory = async (value) => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(historySearch, value);
        historySearch.dispatchEvent(new Event('input', { bubbles: true }));
        await tick(60);
      };
      await typeHistory('one');
      check('history search highlights matching words in titles', [...document.querySelectorAll('mark.history-mark')].some(m => m.textContent.toLowerCase() === 'one'));
      historySearch.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })); await tick(60);
      historySearch.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })); await tick(60);
      check('arrow keys move the active history row', document.querySelector('[data-history-index="1"]')?.getAttribute('data-hud-active') === 'true');
      window.events = [];
      historySearch.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); await tick(60);
      check('Enter resumes the active history row', window.events.length === 1 && window.events[0].startsWith('resume:'));
      await typeHistory('');
      const clipboardWrites = [];
      const originalClipboard = navigator.clipboard.writeText;
      navigator.clipboard.writeText = async (text) => { clipboardWrites.push(text); };
      document.querySelector('button[aria-label="复制恢复命令"]').click(); await tick(60);
      const todayRow = [...document.querySelectorAll('.history-row')].find((row) => row.textContent.includes('Today one'));
      const copySessionBtn = todayRow?.querySelector('[data-history-copy-session]');
      check('copy session ID is the last action button of each history row', document.querySelectorAll('[data-history-copy-session]').length === document.querySelectorAll('.history-row').length && copySessionBtn === copySessionBtn?.parentElement?.lastElementChild);
      copySessionBtn?.click(); await tick(60);
      navigator.clipboard.writeText = originalClipboard;
      check('each history row can copy its resume command', clipboardWrites.length === 2 && clipboardWrites[0] === 'x');
      check('each history row can copy its session ID', clipboardWrites[1] === 'h1' && copySessionBtn.title === '已复制' && document.querySelector('button[aria-label="复制恢复命令"]').title === '复制恢复命令');
      window.events = [];
      [...document.querySelectorAll('button')].find(b => b.textContent.includes('Today one')).click();
      check('clicking a session resumes it', window.events.includes('resume:h1'));
      [...document.querySelectorAll('button')].find(b => b.textContent.includes('删除列表中全部')).click(); await tick();
      check('delete-all confirmation says it deletes the local session files', document.body.textContent.includes('同时删除本机会话文件'));
      window.events = [];
      window.drawHistory(['codex:acc-alt:h-acc'], window.accountsFixture); await tick(250);
      check('history modal displays configured account sessions with CLI and account label', document.body.textContent.includes('Codex（alt）') && document.body.textContent.includes('Account session'));
      check('history modal marks open sessions by CLI, account and id', document.querySelectorAll('[data-history-open]').length === 1);
      [...document.querySelectorAll('button')].find(b => b.textContent.includes('Account session')).click();
      check('resuming an account history session preserves its accountId', window.events.includes('resume:h-acc:acc-alt'));
      // 单个删除与全部删除：更新列表、同步给父级，并在仍有运行中 agy 会话时提示关闭后重试
      const origList = window.electronAPI.listSessionHistory;
      const origDel = window.electronAPI.deleteSessionHistory;
      try {
        let store = await origList([]);
        window.electronAPI.listSessionHistory = async () => store.slice();
        window.electronAPI.deleteSessionHistory = async (items) => {
          const drop = new Set(items.filter(it => it.id !== 'h-agy').map(it => it.cliId + ':' + it.id));
          store = store.filter(it => !drop.has(it.cliId + ':' + it.id));
          return { deleted: drop.size, failed: items.length - drop.size };
        };
        window.events = [];
        window.drawHistory([]); await tick(250);
        const firstTrash = document.querySelector('button[aria-label="删除该会话"]');
        firstTrash.click(); await tick(50);
        [...document.querySelectorAll('button')].find(b => b.textContent.trim() === '确认删除').click(); await tick(250);
        check('single delete removes the target row and syncs updated entries to parent', !document.body.textContent.includes('Today one') && window.events.includes('history-sync:' + store.length));
        [...document.querySelectorAll('button')].find(b => b.textContent.includes('删除列表中全部')).click(); await tick(50);
        [...document.querySelectorAll('button')].find(b => b.textContent.includes('同时删除本机会话文件')).click(); await tick(250);
        const alertText = document.querySelector('[role="alert"]')?.textContent ?? '';
        check('delete-all removes idle entries and surfaces active-session hint for locked agy session', store.length === 1 && store[0].id === 'h-agy' && alertText.includes('1 条会话删除失败') && alertText.includes('关闭后再删除'));
      } finally {
        window.electronAPI.listSessionHistory = origList;
        window.electronAPI.deleteSessionHistory = origDel;
      }
      // 模拟一次忽略项目参数的读取，项目弹窗在刷新和空项目时仍保持范围约束。
      window.drawHistory([], undefined, 'd:/github/ONEAI/'); await tick(250);
      check('project history only lists matching sessions even if the history reader returns multiple projects',
        document.querySelector('#history-title')?.textContent.includes('项目历史会话')
        && document.querySelectorAll('[data-history-index]').length === 1
        && document.querySelector('[data-history-index]')?.textContent.includes('Today one'));
      window.drawHistory([], undefined, 'D:/empty-project'); await tick(250);
      check('project history stays empty when all returned sessions are from other projects',
        document.querySelector('#history-list')?.textContent.includes('还没有历史会话')
        && document.querySelectorAll('[data-history-index]').length === 0);
      return checks;
    })()\`));
    // 本周用量面板与每日方块图
    result.push(...await win.webContents.executeJavaScript(\`(async () => {
      const checks = [];
      const check = (name, ok) => checks.push({ name, ok: Boolean(ok) });
      const tick = (ms = 200) => new Promise(r => setTimeout(r, ms));
      const pad = n => String(n).padStart(2, '0');
      const today = new Date();
      const todayKey = today.getFullYear() + '-' + pad(today.getMonth() + 1) + '-' + pad(today.getDate());
      window.usageEmpty = false;
      window.drawUsage(); await tick(400);
      const text = document.body.textContent;
      check('usage panel lists each model with its CLI', document.querySelectorAll('[data-usage-row]').length === 5 && text.includes('Sonnet 5.5') && text.includes('Gemini 4 Hydrogen') && text.includes('Antigravity') && text.includes('Codex'));
      const fixture = window.usageFixture(false);
      const requests = fixture.rows.reduce((sum, r) => sum + r.requests, 0);
      const groupNames = [...document.querySelectorAll('[data-usage-cli]')].map(g => g.textContent.trim());
      check('usage models are grouped under one header per CLI, ordered by tokens', groupNames.length === 3 && groupNames[0].startsWith('Claude Code') && groupNames.some(n => n.startsWith('Codex')) && groupNames.some(n => n.startsWith('Antigravity')));
      const codexRows = [...document.querySelectorAll('[data-usage-group="codex"] [data-usage-row]')];
      const defaultRows = [...document.querySelectorAll('[data-usage-group="codex"] tr')].reduce((acc, tr) => { if (tr.hasAttribute('data-usage-account')) acc.current = tr.getAttribute('data-usage-account'); else if (tr.hasAttribute('data-usage-row')) (acc[acc.current] = acc[acc.current] || []).push(tr); return acc; }, {});
      check('codex splits into default and alt account sections, each listing its own models', document.querySelectorAll('[data-usage-group="codex"] [data-usage-account]').length === 2 && (defaultRows['default'] || []).length === 2 && (defaultRows['alt-id'] || []).length === 1 && defaultRows['alt-id'][0].textContent.includes('gpt-5.5'));
      check('within the default account the real model comes first and the auto-review sub-session last, tagged', codexRows.length === 3 && defaultRows['default'][0].textContent.includes('gpt-5.5') && defaultRows['default'][1].textContent.includes('codex-auto-review') && defaultRows['default'][1].textContent.includes('子会话') && !defaultRows['default'][0].textContent.includes('子会话'));
      const alt = document.querySelector('[data-usage-account="alt-id"]');
      check('an account section header shows its name and request subtotal', alt.textContent.includes('alt') && alt.textContent.includes('12'));
      check('CLIs with only the default account show no account sections', document.querySelectorAll('[data-usage-group="claude"] [data-usage-account], [data-usage-group="agy"] [data-usage-account]').length === 0);
      check('a CLI header shows that CLI request subtotal', document.querySelector('[data-usage-group="codex"] [data-usage-cli]').textContent.includes('63'));
      // 每个 CLI 大类前的折叠按钮可收起 / 展开其下的账号与模型列表
      const codexToggle = () => document.querySelector('[data-usage-group="codex"] [data-usage-cli] button[aria-expanded]');
      const agyToggle = () => document.querySelector('[data-usage-group="agy"] [data-usage-cli] button[aria-expanded]');
      check('each CLI group starts expanded with a collapse button', document.querySelectorAll('[data-usage-cli] button[aria-expanded="true"]').length === 3);
      codexToggle().click(); await tick(100);
      check('clicking a CLI collapse button collapses its account and model rows while keeping the CLI subtotal and other groups', codexToggle().getAttribute('aria-expanded') === 'false' && document.querySelectorAll('[data-usage-group="codex"] [data-usage-account]').length === 0 && document.querySelectorAll('[data-usage-group="codex"] [data-usage-row]').length === 0 && document.querySelector('[data-usage-group="codex"] [data-usage-cli]').textContent.includes('63') && document.querySelectorAll('[data-usage-group="agy"] [data-usage-row]').length === 1);
      codexToggle().click(); await tick(100);
      check('clicking the collapse button again expands the CLI model list back', codexToggle().getAttribute('aria-expanded') === 'true' && document.querySelectorAll('[data-usage-group="codex"] [data-usage-account]').length === 2 && document.querySelectorAll('[data-usage-group="codex"] [data-usage-row]').length === 3);
      document.querySelector('[data-usage-group="agy"] [data-usage-cli]').click(); await tick(100);
      check('clicking the CLI header row also collapses its model list', agyToggle().getAttribute('aria-expanded') === 'false' && document.querySelectorAll('[data-usage-group="agy"] [data-usage-row]').length === 0);
      document.querySelector('[data-usage-group="agy"] [data-usage-cli]').click(); await tick(100);
      check('clicking the CLI header row again expands its model list', agyToggle().getAttribute('aria-expanded') === 'true' && document.querySelectorAll('[data-usage-group="agy"] [data-usage-row]').length === 1);
      const toggleAllBtn = () => [...document.querySelectorAll('section[aria-label="各 CLI 的账号与模型用量"] button')].find(b => b.textContent.includes('全部收起') || b.textContent.includes('全部展开'));
      toggleAllBtn().click(); await tick(100);
      check('collapse-all button collapses every CLI group and flips its label to expand-all', document.querySelectorAll('[data-usage-row]').length === 0 && toggleAllBtn().textContent.includes('全部展开'));
      toggleAllBtn().click(); await tick(100);
      check('expand-all button restores every CLI group', document.querySelectorAll('[data-usage-row]').length === 5 && toggleAllBtn().textContent.includes('全部收起'));
      check('usage overview renders cache share and CLI token share bar, and table wrapper is a focusable region', document.querySelector('[data-usage-summary]').textContent.includes('缓存占比') && Boolean(document.querySelector('[aria-label="Tokens 占比"]')) && document.querySelector('[role="region"][aria-labelledby="usage-table-heading"]')?.tabIndex === 0);
      check('usage summary shows the weekly request total', document.querySelector('[data-usage-summary]').textContent.includes(String(requests)));
      check('usage tokens are shown in compact units', text.includes('105.7M'));
      const cells = [...document.querySelectorAll('[data-usage-cell]')];
      check('heatmap has one cell per day for 26 weeks', cells.length === 182);
      const column = document.querySelector('[data-usage-cell]').parentElement;
      check('each heatmap column is one week (7 cells, Monday first)', column.querySelectorAll('[data-usage-cell]').length === 7 && new Date(cells[0].dataset.date + 'T00:00:00').getDay() === 1);
      const levels = new Set(cells.map(c => c.dataset.level));
      check('heatmap uses all four green levels plus the empty level', ['0', '1', '2', '3', '4'].every(l => levels.has(l)));
      const level4 = cells.find(c => c.dataset.level === '4');
      const level0 = cells.find(c => c.dataset.level === '0');
      const level1 = cells.find(c => c.dataset.level === '1');
      check('busier days are drawn in a stronger green than empty days', getComputedStyle(level4).backgroundColor !== getComputedStyle(level0).backgroundColor && getComputedStyle(level4).backgroundColor !== getComputedStyle(level1).backgroundColor);
      check('days after today are marked as future and have no tooltip', cells.filter(c => c.dataset.date > todayKey).every(c => c.dataset.level === 'future' && !c.title) && cells.filter(c => c.dataset.date <= todayKey).every(c => c.dataset.level !== 'future'));
      check('today is outlined', cells.filter(c => c.className.includes('ring-1')).map(c => c.dataset.date).join() === todayKey);
      check('a cell tooltip gives the date and request count', level4.title.includes(level4.dataset.date) && level4.title.includes('次请求'));
      const multi = [...document.querySelectorAll('[data-usage-cell]')].find(c => c.dataset.date === window.usageFixture(false).days[100].date);
      check('a day tooltip lists each CLI account (account name only where a CLI has several)', multi.title.includes('Codex（alt） 4') && multi.title.includes('Codex（默认账号） 3') && multi.title.includes('Claude Code 2') && !multi.title.includes('Claude Code（'));
      const grid = document.querySelector('[data-usage-heatmap]');
      check('heatmap fits inside the modal without horizontal scrolling', grid.parentElement.scrollWidth <= grid.parentElement.clientWidth);
      const gridRect = grid.getBoundingClientRect();
      const cell0Rect = cells[0].getBoundingClientRect();
      const lastCellRect = cells[cells.length - 1].getBoundingClientRect();
      const weekdaySpans = [...grid.firstElementChild.children].slice(1);
      check('heatmap fills the full row width with square cells', Math.abs(gridRect.width - grid.closest('section').getBoundingClientRect().width) <= 4 && Math.abs(lastCellRect.right - gridRect.right) <= 1 && Math.abs(cell0Rect.width - cell0Rect.height) < 1 && cell0Rect.width >= 18);
      check('heatmap weekday labels stay aligned with their rows', [0, 2, 4, 6].every(i => { const a = weekdaySpans[i].getBoundingClientRect(); const b = cells[i].getBoundingClientRect(); return Math.abs((a.top + a.height / 2) - (b.top + b.height / 2)) <= 2; }));
      const panel = document.querySelector('[role="dialog"]');
      check('usage modal is wide enough for the table and the heatmap (at least 700px)', panel.getBoundingClientRect().width >= 700);
      window.usageMany = true;
      window.drawUsage(); await tick(400);
      const scroller = document.querySelector('[role="dialog"] .overflow-y-auto');
      check('with many models the modal stays within the window and its content scrolls vertically', document.querySelectorAll('[data-usage-row]').length === 22 && getComputedStyle(scroller).overflowY === 'auto' && scroller.scrollHeight > scroller.clientHeight && document.querySelector('[role="dialog"]').getBoundingClientRect().height <= window.innerHeight);
      scroller.scrollTop = scroller.scrollHeight; await tick(50);
      check('the heatmap and footnote are reachable by scrolling', scroller.scrollTop > 0 && document.body.textContent.includes('暂不含 Kimi Code'));
      window.usageMany = false;
      window.usageEmpty = true;
      window.drawUsage(); await tick(400);
      check('empty week shows a hint and an all-empty heatmap', Boolean(document.querySelector('[data-usage-empty]')) && [...document.querySelectorAll('[data-usage-cell]')].every(c => c.dataset.level === '0' || c.dataset.level === 'future'));
      window.usageEmpty = false;
      return checks;
    })()\`));
    // 多账号
    result.push(...await win.webContents.executeJavaScript(\`(async () => {
      const checks = [];
      const check = (name, ok) => checks.push({ name, ok: Boolean(ok) });
      const tick = (ms = 120) => new Promise(r => setTimeout(r, ms));
      const item = text => [...document.querySelectorAll('[role="menuitem"]')].find(b => b.textContent.includes(text));
      const row = id => document.querySelector('[data-task-id="' + id + '"]');
      window.events = [];
      window.drawAccountSidebar(); await tick();
      check('task row shows the account name', row('acc-with').textContent.includes('alt'));
      check('default-account task shows no account badge', !row('acc-plain').querySelector('[title^="账号"]') && !row('acc-plain').textContent.includes('账号已删除'));
      check('task whose account was deleted is flagged', row('acc-gone').textContent.includes('账号已删除'));
      document.querySelector('[data-folder-row] > div').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 60, clientY: 120 })); await tick();
      check('folder menu offers create with an account under its CLI', Boolean(item('用 alt 新建')));
      item('用 alt 新建').click(); await tick();
      check('create with an account passes the folder, CLI and account id', window.events.includes('quick:D:/GitHub/OneAI:codex:acc-alt'));
      // 一键交接给当前 CLI：主项沿用原任务账号，另列「默认账号」，不重复列出原账号
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); await tick();
      const openHandoff = async (id) => {
        document.querySelector('[data-task-id="' + id + '"] button').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 80, clientY: 160 })); await tick();
        document.querySelector('[data-task-handoff-trigger]').click(); await tick();
        return [...(document.querySelector('[data-task-handoff-submenu]')?.querySelectorAll('[data-handoff-cli]') ?? [])].map((b) => b.getAttribute('data-handoff-cli'));
      };
      window.events = [];
      const withIds = await openHandoff('acc-with');
      check('handoff menu for an account task offers the default account and does not repeat the same account', withIds[0] === 'codex' && withIds.includes('codex:default') && !withIds.includes('codex:acc-alt'));
      document.querySelector('[data-handoff-cli="codex"]').click(); await tick();
      check('handing off to the current CLI keeps the original account', window.events.includes('handoff:acc-with:codex:acc-alt'));
      await openHandoff('acc-with');
      document.querySelector('[data-handoff-cli="codex:default"]').click(); await tick();
      check('the default-account handoff item passes no account', window.events.includes('handoff:acc-with:codex'));
      const plainIds = await openHandoff('acc-plain');
      check('handoff menu for a default-account task lists other accounts and no default item', plainIds.includes('codex:acc-alt') && !plainIds.includes('codex:default'));
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); await tick();
      window.events = [];
      window.drawNewTask([]); await tick();
      check('no account select when the CLI has no accounts', !document.getElementById('new-task-account'));
      check('new task modal pre-selects the CLI and names the task after the folder', document.getElementById('new-task-cli').value === 'codex' && document.getElementById('new-task-title').value === 'Task 5' && document.getElementById('new-task-cwd').value === 'D:/GitHub/OneAI');
      window.drawNewTask(window.accountsFixture); await tick();
      const select = document.getElementById('new-task-account');
      check('new task modal offers default plus configured accounts', select && [...select.options].map(o => o.textContent).join('|') === '默认账号|alt');
      select.value = 'acc-alt'; select.dispatchEvent(new Event('change', { bubbles: true })); await tick();
      document.getElementById('new-task-form').requestSubmit(); await tick();
      check('new task modal submits the chosen account', window.events.some(e => e.startsWith('create:codex:acc-alt:')));
      window.events = [];
      window.drawNewTask(window.accountsFixture); await tick();
      const cliSelect = document.getElementById('new-task-cli');
      cliSelect.value = 'claude'; cliSelect.dispatchEvent(new Event('change', { bubbles: true })); await tick();
      check('switching the CLI resets the command and hides the other CLI account choice', document.getElementById('new-task-command').value === 'claude' && !document.getElementById('new-task-account'));
      document.getElementById('new-task-form').requestSubmit(); await tick();
      check('new task modal submits the chosen CLI with its default command', window.events.includes('create:claude:default:Task 5:claude:D:/GitHub/OneAI'));
      check('no worktree option outside a Git repository', !document.getElementById('new-task-worktree'));
      window.events = [];
      window.drawNewTask([], undefined, 'main'); await tick();
      {
        const box = document.getElementById('new-task-worktree');
        check('a Git folder offers running the task in a separate worktree, off by default', Boolean(box) && !box.checked && box.closest('label')?.textContent.includes('main'));
        box.click(); await tick();
        document.getElementById('new-task-form').requestSubmit(); await tick();
        check('checking the worktree option is passed to task creation', window.events.some((e) => e.startsWith('create:') && e.endsWith(':D:/GitHub/OneAI:worktree')), window.events.join('|'));
      }

      window.events = [];
      window.drawRuntimeSidebar(); await new Promise((r) => setTimeout(r, 300));
      {
        const attention = [...document.querySelectorAll('[data-attention-task]')].map((el) => el.getAttribute('data-attention-task'));
        check('needs-me orders by longest wait time and excludes running tasks', attention.join(',') === 'rt-wt,rt-plain', attention.join(','));
        document.querySelector('[data-attention-task="rt-wt"]').click();
        check('clicking a needs-me entry selects the task', window.events.includes('select:rt-wt'));
        const wtRow = row('rt-wt');
        check('a worktree task sits under its original folder', wtRow && wtRow.closest('[data-folder-key]')?.getAttribute('data-folder-key') === document.querySelector('[data-folder-row]')?.closest('[data-folder-key]')?.getAttribute('data-folder-key'));
        const diff = wtRow.querySelector('[data-task-diff]');
        check('a worktree task row shows branch name, lines added, deleted and files changed', Boolean(diff) && wtRow.querySelector('[data-task-branch]')?.textContent === 'fix-1a2b' && diff.textContent.includes('+120') && diff.textContent.includes('−34') && diff.textContent.includes('5 文件'), diff?.textContent);
        check('run time and estimated cost show on the meta line', wtRow.querySelector('[data-task-usage]')?.textContent === '12m · $0.42', wtRow.querySelector('[data-task-usage]')?.textContent);
        const folderPorts = [...document.querySelectorAll('[data-folder-port]')];
        check('folder header lists aggregated local listening ports', folderPorts.map((el) => el.textContent).join(' ') === ':3000 :5173 :8080', folderPorts.map((el) => el.textContent).join(' '));
        const ports = [...row('rt-plain').querySelectorAll('[data-task-port]')];
        check('a task row caps inline ports with overflow count and uses real buttons outside the row button', ports.map((el) => el.textContent).join(' ') === ':3000 :5173' && row('rt-plain').querySelector('[data-task-port-more]')?.textContent === '+1' && ports.every((el) => el.tagName === 'BUTTON' && !el.parentElement.closest('button')));
        window.events = [];
        ports[1].click(); await tick();
        check('clicking a port opens it in the browser without switching tasks', window.events.includes('open:http://localhost:5173') && !window.events.some((e) => e.startsWith('select:')), window.events.join('|'));
        window.events = [];
        folderPorts[2].click(); await tick();
        check('clicking a folder port opens it in the browser', window.events.includes('open:http://localhost:8080'), window.events.join('|'));
        check('a task with nothing to report keeps a single-line row', !row('rt-idle').querySelector('[data-task-meta]'));
        const meta = wtRow.querySelector('[data-task-meta]');
        check('the meta line stays inside the row without wrapping', meta.getBoundingClientRect().height < 20 && meta.getBoundingClientRect().right <= wtRow.getBoundingClientRect().right + 1);
        wtRow.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 60, clientY: 120 })); await tick();
        check('a worktree task menu offers merge back and discard', Boolean(item('合并到 main')) && Boolean(item('丢弃工作树')));
        item('合并到 main').click(); await tick();
        check('merge from the menu reports the task and action', window.events.includes('worktree:merge:rt-wt'));
        row('rt-plain').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 60, clientY: 120 })); await tick();
        check('ordinary tasks have no worktree actions', !item('丢弃工作树'));
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await tick();
      }
      delete window.electronAPI.readGitWorktreeStats;
      delete window.electronAPI.getSessionPorts;


      window.drawSettings(); await tick();
      {
        const surface = document.querySelector('[role="dialog"]');
        check('panels carry no decorative accent hairlines or pointer glow (macOS sheets are plain material)',
          Boolean(surface) && !surface.querySelector(':scope > .hud-surface-glow')
          && getComputedStyle(surface, '::after').content === 'none');
      }
      const terminalTab = [...document.querySelectorAll('[role="tab"]')].find(t => t.textContent.includes('终端'));
      terminalTab.click(); await tick(200);
      const minimapSwitch = () => document.querySelector('[role="switch"][aria-label="显示文件预览小地图"]');
      check('settings has a file-preview minimap switch on the terminal page, on by default', Boolean(minimapSwitch()) && minimapSwitch().getAttribute('aria-checked') === 'true' && document.body.textContent.includes('显示代码缩略图'));
      minimapSwitch().click(); await tick(100);
      check('the minimap switch turns the setting off and on again', window.currentSettings().previewMinimap === false && minimapSwitch().getAttribute('aria-checked') === 'false');
      minimapSwitch().click(); await tick(100);
      check('turning the minimap switch back on restores the setting', window.currentSettings().previewMinimap === true);
      const treeCliSwitch = () => document.querySelector('[role="switch"][aria-label="查看目录树时默认收起右侧 CLI"]');
      check('settings has a default-collapse right CLI switch on the terminal page, on by default',
        Boolean(treeCliSwitch()) && treeCliSwitch().getAttribute('aria-checked') === 'true');
      treeCliSwitch().click(); await tick(100);
      check('toggling the default-collapse right CLI switch updates the setting',
        window.currentSettings().treeCliDefaultCollapsed === false && treeCliSwitch().getAttribute('aria-checked') === 'false');
      treeCliSwitch().click(); await tick(100);
      const smoothSwitch = () => document.querySelector('[role="switch"][aria-label="平滑滚动"]');
      check('settings has a smooth-scrolling switch on the terminal page, off by default', Boolean(smoothSwitch()) && smoothSwitch().getAttribute('aria-checked') === 'false');
      smoothSwitch().click(); await tick(100);
      check('the smooth-scrolling switch turns the setting on', window.currentSettings().terminalSmoothScroll === true && smoothSwitch().getAttribute('aria-checked') === 'true');
      smoothSwitch().click(); await tick(100);
      const linkSwitch = () => document.querySelector('[role="switch"][aria-label="单击打开链接"]');
      check('settings has a single-click-links switch, off by default', Boolean(linkSwitch()) && linkSwitch().getAttribute('aria-checked') === 'false');
      linkSwitch().click(); await tick(100);
      check('the single-click-links switch turns the setting on', window.currentSettings().terminalLinkClick === true);
      linkSwitch().click(); await tick(100);
      [...document.querySelectorAll('[role="tab"]')].find(t => t.textContent.includes('外观')).click(); await tick(200);
      const names = label => [...document.querySelectorAll('[aria-label="' + label + '"] button')].map(b => b.textContent.trim()).join('|');
      check('settings lists the eye-care themes', names('护眼主题色') === '豆沙绿|羊皮纸|薰衣草|雾灰|暖夜|北极灰蓝|森夜|墨夜');
      check('settings lists exactly eight classic editor themes', names('编辑器配色主题') === 'Darcula|Monokai|Solarized Dark|Solarized Light|IntelliJ Light|One Dark|GitHub Light|Gruvbox Dark');
      const glassButtons = [...document.querySelectorAll('[aria-label="界面玻璃材质"] button[data-glass-option]')];
      check('appearance settings exposes the 3 macOS 27 glass material tiers with tinted selected by default', glassButtons.map(b => b.dataset.glassOption).join('|') === 'clear|tinted|solid' && glassButtons[1]?.getAttribute('aria-pressed') === 'true');
      glassButtons[0].click(); await tick(100);
      check('clicking clear glass updates settings.glassMaterial to clear', window.currentSettings().glassMaterial === 'clear' && glassButtons[0].getAttribute('aria-pressed') === 'true');
      glassButtons[2].click(); await tick(100);
      check('clicking solid updates settings.glassMaterial to solid', window.currentSettings().glassMaterial === 'solid' && glassButtons[2].getAttribute('aria-pressed') === 'true');
      document.documentElement.dataset.glass = 'clear';
      const clearAlpha = getComputedStyle(document.documentElement).getPropertyValue('--glass-panel-alpha').trim();
      const clearBlur = getComputedStyle(document.documentElement).getPropertyValue('--glass-blur').trim();
      document.documentElement.dataset.glass = 'solid';
      const solidAlpha = getComputedStyle(document.documentElement).getPropertyValue('--glass-panel-alpha').trim();
      const solidBlur = getComputedStyle(document.documentElement).getPropertyValue('--glass-blur').trim();
      const solidDialogBlur = getComputedStyle(document.querySelector('[role="dialog"]')).backdropFilter;
      document.documentElement.dataset.glass = 'tinted';
      glassButtons[1].click(); await tick(100);
      check('data-glass tiers adjust CSS backdrop blur and panel translucency variables and solid disables backdrop-filter', parseFloat(clearAlpha) < parseFloat(solidAlpha) && parseFloat(clearBlur) > 0 && parseFloat(solidBlur) === 0 && solidDialogBlur === 'none');

      // 工作区背景与内置 6 套 macOS 壁纸 + 自定义本地图片 + 清除
      const bgPresets = [...document.querySelectorAll('[aria-label="工作区壁纸预设"] button[data-bg-preset]')];
      check('appearance settings exposes none, 6 built-in macOS wallpapers, and custom image', bgPresets.map(b => b.dataset.bgPreset).join('|') === 'none|tahoe|sequoia|sonoma|ventura|monterey|big-sur|custom');
      check('no workspace background layer is mounted when preset is none', !document.querySelector('[data-workspace-background]'));
      bgPresets[1].click(); await tick(100);
      const bgLayer = () => document.querySelector('[data-workspace-background]');
      check('selecting built-in macOS Tahoe wallpaper mounts background layer and reveals visibility/blur sliders', window.currentSettings().workspaceBackgroundPreset === 'tahoe' && bgLayer()?.dataset.workspaceBackground === 'tahoe' && Boolean(document.querySelector('[data-bg-opacity-slider]')) && Boolean(document.querySelector('[data-bg-blur-slider]')));
      document.querySelector('[data-bg-preset="custom"]').click(); await tick(120);
      check('selecting a custom local image updates preset to custom and mounts custom background layer', window.currentSettings().workspaceBackgroundPreset === 'custom' && window.currentSettings().workspaceBackgroundImage === 'C:/Pictures/custom-wall.png' && bgLayer()?.dataset.workspaceBackground === 'custom');
      document.querySelector('[data-bg-clear]').click(); await tick(100);
      check('clearing workspace background restores none and unmounts background layer', window.currentSettings().workspaceBackgroundPreset === 'none' && !bgLayer());

      const atmosphereSwitch = document.querySelector('[role="switch"][aria-label="开启工作区氛围"]');
      const atmosphereCanvas = () => document.querySelector('[data-ambient-layer]');
      const effects = [...document.querySelectorAll('[data-atmosphere-effect]')];
      check('atmosphere defaults to spring rain with no canvas', effects.length === 4 && effects[0].checked && !atmosphereCanvas());
      atmosphereSwitch.click(); await tick(100);
      check('enabled atmosphere paints one click-through canvas', atmosphereCanvas()?.dataset.rainIntensity === '35'
        && getComputedStyle(atmosphereCanvas()).pointerEvents === 'none');
      document.querySelector('[data-atmosphere-preset="100"]').click(); await tick(100);
      check('the shared preset updates rain intensity', atmosphereCanvas()?.dataset.rainIntensity === '100');
      for (const [effect, expected] of [['fireflies', '35'], ['leaves', '35'], ['snow', '40'], ['rain', '100']]) {
        effects.find((input) => input.dataset.atmosphereEffect === effect).click(); await tick(100);
        check('single selection and saved intensity for ' + effect,
          effects.filter((input) => input.checked).length === 1
          && document.querySelectorAll('[data-ambient-layer]').length === 1
          && atmosphereCanvas()?.getAttribute('data-' + effect + '-intensity') === expected);
      }
      atmosphereSwitch.click(); await tick(100);
      check('switching off removes the canvas and keeps strength',
        !atmosphereCanvas() && window.currentSettings().workspaceAtmosphere.strengths.rain === 100);
      const tab =[...document.querySelectorAll('[role="tab"]')].find(t => t.textContent.includes('账号'));
      check('settings has an accounts tab', Boolean(tab));
      tab.click(); await tick(300);
      const section = name => document.querySelector('section[aria-label="' + name + ' 账号"]');
      check('accounts page lists Codex, Claude Code, Kimi Code and Grok Build', ['Codex', 'Claude Code', 'Kimi Code', 'Grok Build'].every(n => section(n)));
      const agySection = document.querySelector('section[data-agy-account]');
      check('accounts page offers add account for the four isolatable CLIs and only a switch for Antigravity', document.querySelectorAll('button[data-account-quick-add]').length === 4 && agySection && !agySection.querySelector('[data-account-quick-add]') && agySection.textContent.includes('只能切换'));
      agySection.querySelector('button[data-agy-switch]').click(); await tick();
      check('Antigravity switch account asks the app to start the switch flow', window.events.includes('agy-switch'));
      const guide = document.querySelector('[data-account-guide]');
      check('accounts page starts with a collapsed add-account guide', !guide.open && guide.querySelectorAll('li').length === 4);
      guide.querySelector('summary').click(); await tick();
      check('account guide opens on demand', guide.open);
      guide.querySelector('summary').click(); await tick();
      const setValue = (el, v) => { const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); };
      const addBtn = sec => section(sec).querySelector('button[data-account-custom-add]');
      const quickAddBtn = sec => section(sec).querySelector('button[data-account-quick-add]');
      const editor = () => document.querySelector('[aria-labelledby="account-editor-title"][role="dialog"]');
      const saveButton = () => editor().querySelector('button[form="account-editor-form"]');
      const submit = () => saveButton().click();
      const alertText = () => document.querySelector('[role="alert"]')?.textContent || '';
      const li = () => document.querySelector('li[data-account-id]');
      const loginButton = () => [...li().querySelectorAll('button')].find(b => b.textContent.includes('登录'));
      const dirInput = () => document.getElementById('account-dir');
      const dirValue = () => dirInput().value.replaceAll(String.fromCharCode(92), '/');
      const fill = async (name, dir, env = '') => { setValue(document.getElementById('account-name'), name); setValue(document.getElementById('account-dir'), dir); setValue(document.getElementById('account-env'), env); await tick(); };
      addBtn('Codex').focus(); addBtn('Codex').click(); await tick();
      check('Codex add opens a named modal with the account name focused', editor()?.querySelector('h2')?.textContent.includes('Codex') && document.activeElement.id === 'account-name');
      check('new account prefills a directory from the current home', dirValue() === 'C:/Users/tester/.codex-alt');
      check('the Codex account form explains its login is kept as a file in the account folder',
        editor().querySelector('[data-account-credential-note]')?.textContent.includes('cli_auth_credentials_store = "file"'));
      check('advanced fields start collapsed and save belongs to the fixed footer', !editor().querySelector('details').open && !editor().querySelector('form').contains(saveButton()));
      saveButton().focus();
      document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
      check('Tab from Save stays in the account editor', document.activeElement === editor().querySelector('button[aria-label="关闭"]'));
      document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await tick();
      check('Escape closes only the editor and restores focus to its opener', !editor() && document.activeElement === addBtn('Codex'));
      addBtn('Codex').click(); await tick();
      submit(); await tick();
      check('missing account name is shown before saving', alertText().includes('请填写账号名称'));
      [...editor().querySelectorAll('button')].find(b => b.textContent.includes('选择文件夹')).click(); await tick();
      check('folder picker can replace the suggested directory', dirValue() === 'C:/picked/dir');
      await fill('alt', 'relative/dir'); submit(); await tick();
      check('relative config dir is rejected', alertText().includes('绝对路径'));
      await fill('alt', 'C:/Users/tester/.codex'); submit(); await tick();
      check('the default account directory cannot be reused for a new account', alertText().includes('默认账号'));
      await fill('alt', '~/.codex'); submit(); await tick();
      check('a ~ path that points at the default account directory is rejected too', alertText().includes('默认账号'));
      await fill('alt', 'C:/Users/tester/./.codex/../.codex'); submit(); await tick();
      check('path traversal resolving to default account directory is rejected', alertText().includes('默认账号'));
      await fill('alt', '~'); submit(); await tick();
      check('home directory itself cannot be used as config directory', alertText().includes('主目录'));
      await fill('alt', 'C:/'); submit(); await tick();
      check('drive root cannot be used as config directory', alertText().includes('盘符根目录'));
      await fill('alt', 'C:/Users/me/.codex-logged', 'bad line'); submit(); await tick();
      check('invalid extra env line is rejected and expands the env section automatically', alertText().includes('KEY=VALUE') && editor().querySelector('details').open);
      await fill('alt', 'C:/Users/me/.codex-logged', 'HTTPS_PROXY=http://127.0.0.1:7890'); submit(); await tick(300);
      const saved = window.currentAccounts();
      check('saved account is stored with its CLI, dir and env', saved.length === 1 && saved[0].cliId === 'codex' && saved[0].configDir === 'C:/Users/me/.codex-logged' && saved[0].env.includes('HTTPS_PROXY'));
      check('account row shows login status from the CLI', li() && li().textContent.includes('已登录') && li().textContent.includes('me@example.com'));
      check('saving a new account from the form starts its login task right away', window.events.includes('login:alt'));
      window.events = window.events.filter(e => e !== 'login:alt');
      check('save closes the editor and puts the new account login in view and in focus', !editor() && document.activeElement === loginButton() && loginButton().classList.contains('btn-primary') && loginButton().getBoundingClientRect().bottom <= document.querySelector('[role="tabpanel"]').getBoundingClientRect().bottom);
      addBtn('Codex').click(); await tick();
      await fill('ALT', 'C:/Users/me/.codex-other'); submit(); await tick();
      check('duplicate account name is rejected case-insensitively', alertText().includes('同名'));
      await fill('alt2', 'c:/users/me/./.codex-logged/sub/..'); submit(); await tick();
      check('duplicate config dir with dot segments is rejected', alertText().includes('已被'));
      [...editor().querySelectorAll('button')].find(b => b.textContent.trim() === '取消').click(); await tick();
      check('cancel closes the form without adding', !editor() && window.currentAccounts().length === 1);
      loginButton().click();
      check('login button asks the app to start the login task', window.events.includes('login:alt'));
      li().querySelector('button[aria-label^="编辑"]').click(); await tick();
      check('editing an account with extra env opens the env section and shows configured count', editor().querySelector('details').open && editor().querySelector('summary').textContent.includes('已配置 1 项'));
      await fill('alt-renamed', 'C:/Users/me/.codex-logged', 'HTTPS_PROXY=http://127.0.0.1:7890'); submit(); await tick(300);
      check('editing keeps the account id and updates the name', window.currentAccounts().length === 1 && window.currentAccounts()[0].id === saved[0].id && window.currentAccounts()[0].name === 'alt-renamed');
      addBtn('Kimi Code').click(); await tick();
      setValue(document.getElementById('account-name'), 'kimi-b'); await tick();
      submit(); await tick(300);
      const kimi = window.currentAccounts().find(a => a.cliId === 'kimi');
      check('a Kimi account can be saved with just a name and shows not logged in', kimi?.configDir.replaceAll(String.fromCharCode(92), '/') === 'C:/Users/tester/.kimi-code-alt' && section('Kimi Code').textContent.includes('未登录'));
      check('saving an account for a CLI that is not installed keeps the account but does not start a login', !window.events.includes('login:kimi-b') && section('Kimi Code').querySelector('[data-account-cli-missing]')?.textContent.includes('Kimi Code'));
      quickAddBtn('Kimi Code').click(); await tick(300);
      check('Add account for a CLI that is not installed creates nothing and explains why', window.currentAccounts().filter(a => a.cliId === 'kimi').length === 1 && !editor() && section('Kimi Code').querySelector('[data-account-cli-missing]'));
      addBtn('Kimi Code').click(); await tick();
      check('the next account suggestion skips directories assigned to existing accounts', dirValue() === 'C:/Users/tester/.kimi-code-alt-2');
      [...editor().querySelectorAll('button')].find(b => b.textContent.trim() === '取消').click(); await tick();
      li().querySelector('button[aria-label^="删除"]').click(); await tick();
      const confirmDeleteBtn = [...li().querySelectorAll('button')].find(b => b.textContent.includes('确认删除'));
      const cancelDeleteBtn = [...li().querySelectorAll('button')].find(b => b.textContent.trim() === '取消');
      const panelRect = document.querySelector('[role="tabpanel"]').getBoundingClientRect();
      check('delete asks for confirmation first and keeps confirm/cancel buttons within panel bounds', Boolean(confirmDeleteBtn) && Boolean(cancelDeleteBtn) && confirmDeleteBtn.getBoundingClientRect().right <= panelRect.right + 1 && cancelDeleteBtn.getBoundingClientRect().right <= panelRect.right + 1 && window.currentAccounts().length === 2);
      confirmDeleteBtn.click(); await tick();
      check('confirmed delete removes only that account', window.currentAccounts().length === 1 && window.currentAccounts()[0].cliId === 'kimi');
      quickAddBtn('Grok Build').click(); await tick(300);
      const grok = window.currentAccounts().find(a => a.cliId === 'grok');
      check('Add account creates a Grok account with a default name and an unused directory without opening the form', !editor() && grok?.name === '账号 2' && grok.configDir.replaceAll(String.fromCharCode(92), '/') === 'C:/Users/tester/.grok-alt');
      check('Add account immediately starts the login task for the new account', window.events.includes('login:账号 2'));
      quickAddBtn('Grok Build').click(); await tick(300);
      const grokAccounts = window.currentAccounts().filter(a => a.cliId === 'grok');
      check('a second Add account picks the next name and directory', grokAccounts.length === 2 && grokAccounts[1].name === '账号 3' && grokAccounts[1].configDir.replaceAll(String.fromCharCode(92), '/') === 'C:/Users/tester/.grok-alt-2' && window.events.includes('login:账号 3'));
      for (const account of grokAccounts) {
        const row = document.querySelector('li[data-account-id="' + account.id + '"]');
        row.querySelector('button[aria-label^="删除"]').click(); await tick();
        [...row.querySelectorAll('button')].find(btn => btn.textContent.includes('确认删除')).click(); await tick();
      }
      check('auto-added accounts can be deleted like any other account', !window.currentAccounts().some(acc => acc.cliId === 'grok'));
      // 设置 → CLI：自动检测结果与自定义 CLI
      const cliTab = document.querySelector('#settings-tab-clis');
      check('settings has a CLI tab', Boolean(cliTab));
      cliTab.click(); await tick();
      const detectedRows = [...document.querySelectorAll('section[aria-label="自动检测的 CLI"] li')];
      const rowOf = id => document.querySelector('li[data-cli-id="' + id + '"]');
      check('CLI page lists only the installed known CLIs alphabetically, like the welcome page, without the system terminal', detectedRows.length === 3 && !rowOf('terminal') && !rowOf('opencode') && detectedRows.map(li => li.getAttribute('data-cli-id')).join('|') === 'claude|codex|grok');
      check('CLI page marks the listed CLIs as installed', detectedRows.every(li => li.textContent.includes('已安装')) && !document.querySelector('[data-cli-list-empty]'));
      [...document.querySelectorAll('section[aria-label="自动检测的 CLI"] button')].find(b => b.textContent.includes('重新检测')).click();
      check('re-detect button asks the app to detect again', window.events.includes('redetect'));
      const redetectBtn = () => [...document.querySelectorAll('section[aria-label="自动检测的 CLI"] button')].find(b => b.textContent.includes('检测'));
      await tick(50);
      check('re-detect button shows progress while detecting', redetectBtn().disabled && redetectBtn().textContent.includes('检测中'));
      await tick(900);
      check('re-detect button shows a finished hint afterwards', !redetectBtn().disabled && document.querySelector('section[aria-label="自动检测的 CLI"] [role="status"]').textContent.includes('已重新检测'));
      // 数字输入框：可以先清空再输入，时钟可以直接键入负数
      [...document.querySelectorAll('[role="tab"]')].find(t => t.textContent.trim() === '提醒').click(); await tick();
      const hoursInput = () => document.querySelector('input[aria-label="工作时长提醒的小时数"]');
      hoursInput().focus(); setValue(hoursInput(), ''); await tick();
      check('reminder hours input can be cleared while typing', hoursInput().value === '');
      setValue(hoursInput(), '5'); await tick();
      check('typing a new value after clearing keeps it', hoursInput().value === '5');
      setValue(hoursInput(), '99'); hoursInput().blur(); await tick();
      check('an out-of-range value is clamped to 12 on blur', hoursInput().value === '12');
      hoursInput().focus(); setValue(hoursInput(), ''); hoursInput().blur(); await tick();
      check('leaving the reminder input empty restores the last valid value', hoursInput().value === '12');
      [...document.querySelectorAll('[role="tab"]')].find(t => t.textContent.trim() === '时间').click(); await tick();
      const timePanel = document.querySelector('[role="tabpanel"]');
      check('time settings remove clock offsets and still show the date, clock preview and status bar options',
        !timePanel.textContent.includes('增加小时数') && ['显示年月日', '当前状态栏显示', '显示状态栏'].every(label => timePanel.textContent.includes(label)));
      // 设置 → 提醒 → 音乐播放器：在线音乐
      [...document.querySelectorAll('[role="tab"]')].find(t => t.textContent.trim() === '提醒').click(); await tick();
      const streamGroup = () => document.querySelector('[role="group"][aria-label="在线音乐"]');
      const streamRows = () => [...streamGroup().querySelectorAll('li[data-music-stream-id]')];
      const streamForm = () => streamGroup().querySelector('form[aria-label="添加在线音乐"]');
      const addStream = async (name, url) => { setValue(streamForm().querySelector('input[aria-label="名称（可选）"]'), name); setValue(streamForm().querySelector('input[aria-label="音乐网址"]'), url); await tick(); streamForm().requestSubmit(); await tick(); };
      check('music settings shows the online music block with no built-in links', Boolean(streamGroup()) && streamRows().length === 0 && ![...streamGroup().querySelectorAll('button')].some(b => b.textContent.includes('Radio Paradise')));
      await addStream('', 'ftp://example.com/a.mp3');
      check('a non-http URL is rejected with a message', Boolean(streamGroup().querySelector('[role="alert"]')) && streamRows().length === 0);
      await addStream('', 'https://example.com/live.m3u8');
      check('an HLS .m3u8 URL is rejected', streamGroup().querySelector('[role="alert"]').textContent.includes('m3u8') && streamRows().length === 0);
      await addStream('My radio', 'https://example.com/radio.mp3');
      check('a valid URL is added with its name and the form is cleared', streamRows().length === 1 && streamRows()[0].textContent.includes('My radio') && !streamGroup().querySelector('[role="alert"]') && streamForm().querySelector('input[aria-label="音乐网址"]').value === '');
      await addStream('', 'https://example.com/radio.mp3');
      check('adding the same URL twice is rejected', streamRows().length === 1 && Boolean(streamGroup().querySelector('[role="alert"]')));
      for (let i = 1; i <= 4; i++) await addStream('', 'https://example.com/s' + i + '.mp3');
      const streamList = () => streamGroup().querySelector('ul');
      check('five sources are all visible without a scrollbar', streamRows().length === 5 && streamList().scrollHeight <= streamList().clientHeight + 1);
      await addStream('', 'https://example.com/s5.mp3');
      check('the sixth source makes the list scroll and keeps its height at five rows', streamRows().length === 6 && streamList().scrollHeight > streamList().clientHeight + 1 && Math.abs(streamList().clientHeight - streamRows()[0].offsetHeight * 5) < 12);
      streamRows()[5].querySelector('button[aria-label^="删除"]').click(); await tick();
      check('a music source can be deleted', streamRows().length === 5);
      document.querySelector('#settings-tab-clis').click(); await tick();
      const customAdd = () => [...document.querySelectorAll('section[aria-label="自定义 CLI"] button')].find(b => b.textContent.includes('添加 CLI'));
      const customForm = () => document.querySelector('form[aria-label="添加自定义 CLI"], form[aria-label="编辑自定义 CLI"]');
      const customRow = () => document.querySelector('li[data-custom-cli-id]');
      const cliFill = async (name, command) => { setValue(document.getElementById('custom-cli-name'), name); setValue(document.getElementById('custom-cli-command'), command); await tick(); };
      check('custom CLI section starts empty with a hint', !customRow() && document.querySelector('section[aria-label="自定义 CLI"]').textContent.includes('还没有自定义 CLI'));
      customAdd().click(); await tick();
      await cliFill('', 'mycli'); customForm().requestSubmit(); await tick();
      check('custom CLI without a name is rejected', alertText().includes('名称'));
      await cliFill('Codex', 'mycli'); customForm().requestSubmit(); await tick();
      check('custom CLI cannot reuse a built-in name', alertText().includes('已被内置'));
      await cliFill('My Agent', '   '); customForm().requestSubmit(); await tick();
      check('custom CLI without a command is rejected', alertText().includes('启动命令'));
      await cliFill('My Agent', 'mycli --model fast'); customForm().requestSubmit(); await tick(300);
      const customSaved = window.currentCustomClis();
      check('saved custom CLI keeps its name and full command under a custom- id', customSaved.length === 1 && customSaved[0].name === 'My Agent' && customSaved[0].command === 'mycli --model fast' && customSaved[0].id.startsWith('custom-'));
      check('custom CLI row shows name, command and its detection state', customRow().textContent.includes('My Agent') && customRow().textContent.includes('mycli --model fast') && customRow().textContent.includes('未检测到'));
      customAdd().click(); await tick();
      await cliFill('my agent', 'other'); customForm().requestSubmit(); await tick();
      check('duplicate custom CLI name is rejected case-insensitively', alertText().includes('同名'));
      [...customForm().querySelectorAll('button')].find(b => b.textContent.trim() === '取消').click(); await tick();
      customRow().querySelector('button[aria-label^="编辑"]').click(); await tick();
      await cliFill('My Agent 2', 'mycli --model slow'); customForm().requestSubmit(); await tick(300);
      check('editing a custom CLI keeps its id', window.currentCustomClis().length === 1 && window.currentCustomClis()[0].id === customSaved[0].id && window.currentCustomClis()[0].command === 'mycli --model slow');
      customRow().querySelector('button[aria-label^="删除"]').click(); await tick();
      check('deleting a custom CLI asks first and warns about its tasks', customRow().textContent.includes('确认删除') && customRow().textContent.includes('任务') && window.currentCustomClis().length === 1);
      [...customRow().querySelectorAll('button')].find(b => b.textContent.includes('确认删除')).click(); await tick();
      check('confirmed delete removes the custom CLI', window.currentCustomClis().length === 0 && !customRow());
      // 设置 → 外观 → 语言：立即生效，设置页文案跟着切换
      try {
      const tabLabels = () => [...document.querySelectorAll('[role="tab"]')].map(t => t.textContent.trim()).join('|');
      [...document.querySelectorAll('[role="tab"]')].find(t => t.textContent.includes('外观')).click(); await tick();
      const traySwitch = (label) => [...document.querySelectorAll('[role="switch"]')].find(button => button.getAttribute('aria-label') === label);
      const trayLabel = '关闭时隐藏到系统托盘';
      check('settings without a tray preference default to closing normally', traySwitch(trayLabel)?.getAttribute('aria-checked') === 'false');
      traySwitch(trayLabel).click(); await tick();
      check('the tray switch saves the enabled preference', window.currentSettings().closeToTray === true && traySwitch(trayLabel)?.getAttribute('aria-checked') === 'true');
      const langBtn = name => [...document.querySelectorAll('[aria-label="界面语言"] button, [aria-label="介面語言"] button, [aria-label="Interface language"] button')].find(b => b.textContent.trim() === name);
      check('appearance page offers all three languages with the current one pressed', langBtn('简体中文')?.getAttribute('aria-pressed') === 'true' && langBtn('繁體中文')?.getAttribute('aria-pressed') === 'false' && langBtn('English')?.getAttribute('aria-pressed') === 'false');
      langBtn('繁體中文').click(); await tick(150);
      check('the tray switch keeps its state in Traditional Chinese', traySwitch('關閉時隱藏至系統匣')?.getAttribute('aria-checked') === 'true');
      check('Traditional Chinese updates settings, renderer locale, and the main-process bridge', window.currentSettings().language === 'zh-TW' && tabLabels() === '外觀|時間|終端|帳號|CLI 更新|提醒|快速鍵|說明|關於' && document.documentElement.lang === 'zh-TW' && window.mainLanguage === 'zh-TW' && window.getDateLocale() === 'zh-TW');
      langBtn('English').click(); await tick(300);
      const trayLabelEn = 'Hide to the system tray on close';
      traySwitch(trayLabelEn).click(); await tick();
      check('the English tray switch can turn the preference off', window.currentSettings().closeToTray === false && traySwitch(trayLabelEn)?.getAttribute('aria-checked') === 'false');
      check('choosing English stores the language setting', window.currentSettings().language === 'en');
      check('settings tabs switch to English at once', tabLabels() === 'Appearance|Time|Terminal|Account|CLI updates|Reminders|Shortcuts|Guide|About');
      check('theme names follow the language', [...document.querySelectorAll('[aria-label="Eye-care theme colors"] button')].map(b => b.textContent.trim()).join('|') === 'Bean Green|Parchment|Lavender|Mist Gray|Warm Night|Arctic Gray Blue|Forest Night|Ink Night');
      const hasCjkS = (txt) => [...txt].some(c => c.charCodeAt(0) >= 0x2e80);
      for (const tabName of ['Time', 'Terminal', 'Account', 'CLI updates', 'Reminders', 'Shortcuts', 'About']) {
        [...document.querySelectorAll('[role="tab"]')].find(t => t.textContent.trim() === tabName).click(); await tick(250);
        const dlg = document.querySelector('[role="dialog"]');
        const parts = [dlg.textContent, ...[...dlg.querySelectorAll('[title],[aria-label],[placeholder]')].flatMap(e => ['title', 'aria-label', 'placeholder'].map(a => e.getAttribute(a) || ''))];
        const bad = parts.find(hasCjkS) || '';
        check('English settings page ' + tabName + ' has no Chinese' + (bad ? ': ' + bad : ''), !bad);
      }
      [...document.querySelectorAll('[role="tab"]')].find(t => t.textContent.trim() === 'Time').click(); await tick();
      const dateSwitch = () => document.querySelector('button[role="switch"][aria-label="Show date"]');
      check('time page has the status bar date switch, on by default', dateSwitch()?.getAttribute('aria-checked') === 'true');
      dateSwitch().click(); await tick(100);
      check('the date switch turns the setting off', window.currentSettings().topbarDateVisible === false && dateSwitch().getAttribute('aria-checked') === 'false');
      dateSwitch().click(); await tick(100);
      check('the date switch turns it back on', window.currentSettings().topbarDateVisible === true);
      const barSwitch = () => document.querySelector('button[role="switch"][aria-label="Show status bar"]');
      check('time page has the status bar switch, on by default', barSwitch()?.getAttribute('aria-checked') === 'true');
      barSwitch().click(); await tick(100);
      check('the status bar switch turns the setting off', window.currentSettings().statusBarVisible === false);
      barSwitch().click(); await tick(100);
      check('the status bar switch turns it back on', window.currentSettings().statusBarVisible === true);
      [...document.querySelectorAll('[role="tab"]')].find(t => t.textContent.trim() === 'Account').click(); await tick(300);
      check('accounts page shows the real home directory instead of a fixed path', document.body.textContent.includes('C:/Users/tester') && !document.body.textContent.includes('你'));
      [...document.querySelectorAll('[role="tab"]')].find(t => t.textContent.trim() === 'Appearance').click(); await tick();
      langBtn('简体中文').click(); await tick(300);
      check('switching back to Simplified Chinese restores the Chinese labels', tabLabels() === '外观|时间|终端|账号|CLI 更新|提醒|快捷键|说明|关于');
      } catch (e) { check('settings language tests threw: ' + String(e.stack).split(String.fromCharCode(10)).slice(0, 3).join(' | '), false); }
      return checks;
    })()\`));
    // 首次引导（选语言、欢迎页）与状态栏日期开关
    result.push(...await win.webContents.executeJavaScript(\`(async () => {
      const checks = [];
      const check = (name, ok) => checks.push({ name, ok: Boolean(ok) });
      const tick = (ms = 150) => new Promise(r => setTimeout(r, ms));
      window.events.length = 0;
      window.drawOnboarding([{ id: 'codex', name: 'Codex', icon: 'codex' }, { id: 'claude', name: 'Claude Code', icon: 'claude' }]); await tick();
      const dialog = () => document.querySelector('[role="dialog"]');
      const langButtons = () => [...dialog().querySelectorAll('[role="group"] button')];
      check('onboarding opens on the language step with all three languages', dialog().textContent.includes('Interface language') && langButtons().map(b => b.textContent.trim()).join('|') === '简体中文|繁體中文|English');
      check('the preselected language is pressed', langButtons().find(b => b.textContent.trim() === 'English').getAttribute('aria-pressed') === 'true');
      check('onboarding cannot be dismissed with the close button', dialog().querySelector('button[aria-label="Close"]')?.disabled === true);
      langButtons().find(b => b.lang === 'zh-TW').click(); await tick();
      check('Traditional Chinese is selectable in onboarding and translates the language prompt', window.events.includes('lang:zh-TW') && dialog().textContent.includes('選擇介面語言') && dialog().textContent.includes('設定 → 外觀'));
      langButtons().find(b => b.textContent.trim() === '简体中文').click(); await tick();
      check('picking a language applies it to the dialog straight away', window.events.includes('lang:zh-CN') && dialog().querySelector('[data-onboarding-next]').textContent.trim() === '下一步');
      dialog().querySelector('[data-onboarding-next]').click(); await tick();
      check('the welcome step lists the CLIs detected on this machine in alphabetical order', dialog().querySelector('[data-onboarding-step="welcome"]') && [...dialog().querySelectorAll('[data-onboarding-clis] li')].map(li => li.textContent.trim()).join('|') === 'Claude Code|Codex');
      check('the welcome step shows the local default folder', dialog().textContent.includes('C:/Users/tester'));
      [...dialog().querySelectorAll('button')].find(b => b.textContent.includes('添加文件夹')).click();
      check('the add folder button asks the app to pick a folder', window.events.includes('add-folder'));
      dialog().querySelector('[data-onboarding-finish]').click();
      check('get started finishes the onboarding', window.events.includes('onboarding-finish'));
      window.drawOnboarding([]); await tick();
      check('with no CLI found the welcome step explains what to do', dialog().querySelector('[data-onboarding-no-cli]') && !dialog().querySelector('[data-onboarding-clis]'));

      // 欢迎页常用 CLI 自动安装流程：已安装过滤、首字母排序、Git 与 Node.js 提示、多选/全选、复制/文档、队列进度/停止/失败回退、全部已安装态与 install 模式
      window.events.length = 0;
      window.cliEnvFixture = { hasGit: false, hasNode: false, platform: 'win32' };
      window.cliUpdatesFixture = { ok: true, checkedAt: 1, updates: [
        { cliId: 'codex', name: 'Codex', currentVersion: '0.173.0', latestVersion: '0.174.0', command: 'codex update' },
        { cliId: 'agy', name: 'Antigravity', currentVersion: '1.5.23', latestVersion: '1.5.24', command: 'agy update' },
      ] };
      window.drawOnboarding([{ id: 'codex', name: 'Codex', icon: 'codex' }, { id: 'claude', name: 'Claude Code', icon: 'claude' }], { mode: 'install', initialLanguage: 'zh-CN', resetKey: 'install-1' }); await tick();
      const installCards = () => [...dialog().querySelectorAll('[data-installable-cli]')].map(el => el.getAttribute('data-installable-cli'));
      check('install mode opens directly on the welcome installer with dismissible close button and no Back button', dialog().querySelector('[data-onboarding-step="welcome"]') && dialog().querySelector('button[aria-label="关闭"]')?.disabled === false && !dialog().textContent.includes('上一步') && !dialog().textContent.includes('工作文件夹'));
      check('already installed CLIs are filtered out and remaining CLIs are sorted alphabetically', installCards().join('|') === 'agy|grok|kimi|mcode|qoder' && [...dialog().querySelectorAll('[data-showcase-cli]')].map(el => el.getAttribute('data-showcase-cli')).join('|') === 'agy|claude|codex|grok|kimi|mcode|opencode|qoder|zcode');
      const manualInstallCards = () => [...dialog().querySelectorAll('[data-manual-install-cli]')].map(el => el.getAttribute('data-manual-install-cli'));
      const opencodeDocs = dialog().querySelector('[data-manual-install-cli="opencode"] button');
      const zcodeDocs = dialog().querySelector('[data-manual-install-cli="zcode"] button');
      opencodeDocs?.click(); zcodeDocs?.click(); await tick();
      check('OpenCode (no Windows package manager install) and ZCode (no script) appear with official instructions outside the automatic install queue', manualInstallCards().join('|') === 'opencode|zcode' && !dialog().querySelector('#cli-install-check-opencode') && !dialog().querySelector('#cli-install-check-zcode') && window.events.includes('open:https://opencode.ai/docs/') && window.events.includes('open:https://github.com/zai-org/ZCode/blob/main/apps/zcode-cli/docs/usage/01-quickstart.md'));
      const updateBtn = dialog().querySelector('[data-showcase-cli="codex"] [data-cli-update]');
      check('an installed CLI with a newer version shows an Update button with both versions in its tooltip', updateBtn && updateBtn.textContent.trim() === '可更新' && updateBtn.title.includes('0.173.0') && updateBtn.title.includes('0.174.0') && updateBtn.title.includes('codex update'));
      check('CLIs without a newer version or not installed show no Update button', dialog().querySelectorAll('[data-cli-update]').length === 1 && !dialog().querySelector('[data-showcase-cli="agy"] [data-cli-update]'));
      updateBtn.click(); await tick();
      check('clicking Update hands the CLI and its update command to the app', window.events.includes('cli-update:codex:codex update'));
      const updateCheckBtn = () => dialog().querySelector('[data-cli-update-check]');
      check('installer shows a Check for updates button whose label stays idle after the cached auto check', updateCheckBtn()?.textContent.trim() === '检查更新' && updateCheckBtn().getAttribute('data-cli-update-check') === 'idle');
      const originalCheckCliUpdates = window.electronAPI.checkCliUpdates;
      const forcedChecks = [];
      let resolveCheck;
      window.electronAPI.checkCliUpdates = (force) => { forcedChecks.push(force); return new Promise((resolve) => { resolveCheck = resolve; }); };
      updateCheckBtn().click(); await tick();
      check('manual update check bypasses the cache and shows a disabled checking state', forcedChecks.join() === 'true' && updateCheckBtn().textContent.trim() === '检查中…' && updateCheckBtn().disabled);
      resolveCheck({ ok: true, checkedAt: 2, updates: [] }); await tick();
      check('manual check with no newer versions says up to date and clears Update badges', updateCheckBtn().textContent.trim() === '已是最新' && !dialog().querySelector('[data-cli-update]') && !updateCheckBtn().disabled);
      window.electronAPI.checkCliUpdates = async () => ({ ok: true, checkedAt: 3, updates: [{ cliId: 'claude', name: 'Claude Code', currentVersion: '2.1.0', latestVersion: '2.2.0', command: 'claude update' }] });
      updateCheckBtn().click(); await tick();
      check('manual check that finds updates shows the count and the Update badge on that CLI', updateCheckBtn().textContent.trim() === '1 个可更新' && Boolean(dialog().querySelector('[data-showcase-cli="claude"] [data-cli-update]')));
      window.electronAPI.checkCliUpdates = async () => ({ ok: false, checkedAt: 4, updates: [], error: '无法获取 CLI 最新版本，请检查网络连接' });
      updateCheckBtn().click(); await tick();
      check('failed manual check shows Check failed with the reason in the tooltip', updateCheckBtn().textContent.trim() === '检查失败' && updateCheckBtn().title.includes('网络'));
      window.electronAPI.checkCliUpdates = originalCheckCliUpdates;
      window.cliUpdatesFixture = undefined;
      const installListEl = dialog().querySelector('[data-installable-cli-list]');
      check('five remaining installable CLIs need no inner scrollbar', installListEl.scrollHeight <= installListEl.clientHeight && getComputedStyle(installListEl).overflowY !== 'auto');
      check('Git and Node warnings stay hidden until a dependent CLI is checked and no official script needs Node.js', !dialog().querySelector('[data-cli-prereq="git"]') && !dialog().querySelector('[data-cli-prereq="node"]') && !dialog().querySelector('[data-cli-node-badge]'));
      dialog().querySelector('#cli-install-check-kimi').click(); await tick();
      check('checking Kimi without Git shows the auto-install Git notice naming Kimi Code and winget, and updates install button count', Boolean(dialog().querySelector('[data-cli-prereq="git"]')) && dialog().querySelector('[data-cli-prereq="git"]').textContent.includes('Kimi Code') && dialog().querySelector('[data-cli-prereq="git"]').textContent.includes('winget') && dialog().querySelector('[data-cli-install-start]')?.textContent.includes('1'));
      dialog().querySelector('[data-cli-select-all]').click(); await tick();
      check('select all checks every remaining installable CLI', dialog().querySelector('[data-cli-install-start]')?.textContent.includes('5') && dialog().querySelector('[data-cli-select-all]')?.textContent.includes('取消全选'));
      dialog().querySelector('[aria-label="复制 Antigravity 安装命令"]').click(); await tick();
      dialog().querySelector('[aria-label="查看 Antigravity 官方文档"]').click(); await tick();
      check('copy command and open docs actions invoke clipboard and shell APIs', window.events.some(e => e.startsWith('copy:irm https://antigravity.google/cli/install.ps1')) && window.events.includes('open:https://antigravity.google/docs/getting-started'));
      const commandBlock = dialog().querySelector('[data-installable-cli="qoder"] code.block');
      commandBlock.style.width = '165px';
      const commandRange = document.createRange();
      commandRange.selectNodeContents(commandBlock);
      dialog().querySelector('[aria-label="复制 Qoder 安装命令"]').click(); await tick();
      check('long install commands wrap without overflow and copy as one complete line',
        commandRange.getClientRects().length > 1 && commandBlock.scrollWidth <= commandBlock.clientWidth
        && window.events.includes('copy:irm https://qoder.com/install.ps1 | iex'));
      commandBlock.style.removeProperty('width');

      let resolveInstall;
      window.cliInstallHandler = (ids) => new Promise((resolve) => {
        window.events.push('install:' + ids.join(','));
        resolveInstall = resolve;
      });
      dialog().querySelector('[data-cli-select-all]').click(); await tick();
      dialog().querySelector('#cli-install-check-agy').click();
      dialog().querySelector('#cli-install-check-qoder').click(); await tick();
      dialog().querySelector('[data-cli-install-start]').click(); await tick();
      check('starting install locks close button, shows cancel button and calls installClis', window.events.includes('install:agy,qoder') && dialog().querySelector('button[aria-label="关闭"]')?.disabled === true && Boolean(dialog().querySelector('[data-cli-install-cancel]')));
      window.emitCliInstallEvent({ type: 'status', cliId: 'agy', status: 'installing' });
      window.emitCliInstallEvent({ type: 'log', cliId: 'agy', chunk: 'Downloading Antigravity...' });
      await tick();
      check('live status and log stream update the active card and log viewer', dialog().querySelector('[data-installable-cli="agy"]')?.getAttribute('data-install-status') === 'installing' && dialog().querySelector('[data-cli-install-log]')?.textContent.includes('Downloading Antigravity'));
      dialog().querySelector('[data-cli-install-cancel]').click(); await tick();
      check('clicking stop install requests cancellation', window.events.includes('cli-install-cancel'));
      window.emitCliInstallEvent({ type: 'status', cliId: 'agy', status: 'done', detectedAfterInstall: true });
      window.emitCliInstallEvent({ type: 'status', cliId: 'qoder', status: 'error', error: 'Network error', detectedAfterInstall: false });
      resolveInstall({ ok: true, results: { agy: { ok: true, detectedAfterInstall: true }, qoder: { ok: false, error: 'Network error' } }, installedIds: ['codex', 'claude', 'agy'] });
      await tick();
      check('finished batch refreshes detected CLIs, marks done and shows retry on failed item', window.events.includes('onboarding-redetect') && dialog().querySelector('[data-installable-cli="agy"]')?.getAttribute('data-install-status') === 'done' && dialog().querySelector('[data-installable-cli="qoder"]')?.getAttribute('data-install-status') === 'error' && dialog().querySelector('[data-installable-cli="qoder"]')?.textContent.includes('Network error') && dialog().querySelector('[data-installable-cli="qoder"]')?.textContent.includes('重试'));
      check('failed installs explain how to install manually while successful ones omit the hint',
        dialog().querySelector('[data-installable-cli="qoder"]')?.textContent.includes('在 PowerShell 中手动安装')
        && !dialog().querySelector('[data-installable-cli="agy"]')?.textContent.includes('在 PowerShell 中手动安装'));

      // 提前返回 ok: false 时不应卡在 queued，而是转为 error 并展示错误原因
      window.cliInstallHandler = async () => ({ ok: false, error: 'Unsupported platform' });
      dialog().querySelector('#cli-install-check-kimi').click(); await tick();
      dialog().querySelector('[data-cli-install-start]').click(); await tick();
      check('early install rejection marks queued items as error instead of hanging in queued', dialog().querySelector('[data-installable-cli="kimi"]')?.getAttribute('data-install-status') === 'error' && dialog().querySelector('[data-installable-cli="kimi"]')?.textContent.includes('Unsupported platform'));

      // 预检：官方源不可达时，有 npm 镜像包的提示改用镜像（并因此需要 Node.js），没有镜像包的提示可能失败
      window.cliEnvFixture = { hasGit: true, hasNode: false, platform: 'win32' };
      window.events.length = 0;
      const mirrorProbeHandler = (ids) => ({ checkedAt: 9, probes: ids.map((cliId) => ({ cliId, url: 'https://' + cliId + '.test/i.ps1', host: cliId + '.test', official: cliId !== 'codex' && cliId !== 'kimi', mirror: cliId === 'codex' ? true : null })) });
      window.cliProbeHandler = mirrorProbeHandler;
      window.drawOnboarding([], { mode: 'install', initialLanguage: 'zh-CN', resetKey: 'install-probe' }); await tick(300);
      window.cliProbeHandler = undefined;
      const probeHint = (id) => dialog().querySelector('[data-cli-network="' + id + '"]');
      check('preflight tells users an unreachable official host will use the npm mirror', probeHint('codex')?.getAttribute('data-network-tone') === 'accent' && probeHint('codex')?.textContent.includes('codex.test') && probeHint('codex')?.textContent.includes('npm 镜像'));
      check('preflight warns when the official host is unreachable and no mirror package is registered', probeHint('kimi')?.getAttribute('data-network-tone') === 'warning' && probeHint('kimi')?.textContent.includes('kimi.test') && probeHint('kimi')?.textContent.includes('可能失败'));
      check('mirror fallback shows the npm mirror command instead of the official one', dialog().querySelector('[data-installable-cli="codex"]')?.textContent.includes('--registry=https://registry.npmmirror.com'));
      check('reachable official hosts show no network hint', !probeHint('agy') && !probeHint('grok'));
      const scrollListEl = dialog().querySelector('[data-installable-cli-list]');
      check('more than five installable CLIs scroll inside the welcome panel', scrollListEl.scrollHeight > scrollListEl.clientHeight && getComputedStyle(scrollListEl).overflowY === 'auto');

      // 镜像安装同样依赖 Node.js：缺少时提示会先自动安装，并显示依赖自己的安装进度
      dialog().querySelector('#cli-install-check-codex').click(); await tick();
      check('a mirror install without Node.js warns that Node.js LTS will be installed first with a download link', Boolean(dialog().querySelector('[data-cli-prereq="node"]')) && dialog().querySelector('[data-cli-prereq="node"]').textContent.includes('Codex') && dialog().querySelector('[data-cli-prereq="node"]').textContent.includes('Node.js LTS') && (dialog().querySelector('[data-cli-prereq="node"] button').click(), window.events.includes('open:https://nodejs.org/')));
      window.emitCliInstallEvent({ type: 'status', cliId: 'node', status: 'installing' });
      await tick();
      check('Node.js prerequisite shows its own install progress in the notice', dialog().querySelector('[data-cli-prereq="node"]')?.getAttribute('data-phase') === 'installing' && dialog().querySelector('[data-cli-prereq="node"] [data-cli-prereq-status]')?.textContent.includes('正在安装'));
      window.emitCliInstallEvent({ type: 'status', cliId: 'node', status: 'error', error: 'winget not found' });
      await tick();
      check('failed prerequisite shows the error and keeps the manual download link', dialog().querySelector('[data-cli-prereq="node"] [data-cli-prereq-status]')?.textContent.includes('winget not found') && Boolean(dialog().querySelector('[data-cli-prereq="node"] button')));

      // 已安装 Node.js 时，同样的镜像安装不再提示
      window.cliEnvFixture = { hasGit: true, hasNode: true, nodeVersion: '20.18.0', platform: 'win32' };
      window.cliProbeHandler = mirrorProbeHandler;
      window.drawOnboarding([], { mode: 'install', initialLanguage: 'zh-CN', resetKey: 'install-node-ready' }); await tick(300);
      window.cliProbeHandler = undefined;
      dialog().querySelector('#cli-install-check-codex').click(); await tick();
      check('Node.js already installed clears the mirror Node.js warning', !dialog().querySelector('[data-cli-prereq="node"]'));

      // 全部常用 CLI 已安装时显示完成态；其他已安装的 CLI（如 Pi）不出现在欢迎页
      window.drawOnboarding([
        { id: 'claude', name: 'Claude Code', icon: 'claude' },
        { id: 'codex', name: 'Codex', icon: 'codex' },
        { id: 'agy', name: 'Antigravity', icon: 'agy' },
        { id: 'pi', name: 'Pi', icon: 'pi' },
        { id: 'kimi', name: 'Kimi Code', icon: 'kimi' },
        { id: 'opencode', name: 'OpenCode', icon: 'opencode' },
        { id: 'grok', name: 'Grok Build', icon: 'grok' },
        { id: 'mcode', name: 'MiniMax Code', icon: 'mcode' },
        { id: 'qoder', name: 'Qoder', icon: 'qoder' },
        { id: 'zcode', name: 'ZCode', icon: 'zcode' },
      ], { mode: 'install', initialLanguage: 'zh-CN', resetKey: 'install-all-done' }); await tick();
      check('when all featured CLIs are installed the empty-ready panel is shown', Boolean(dialog().querySelector('[data-all-clis-installed]')) && dialog().querySelector('[data-all-clis-installed]').textContent.includes('9') && !dialog().querySelector('[data-manual-install-cli="zcode"]'));
      check('the welcome page lists only featured CLIs among the detected ones', [...dialog().querySelectorAll('[data-onboarding-clis] li')].map(li => li.textContent.trim()).join('|') === 'Antigravity|Claude Code|Codex|Grok Build|Kimi Code|MiniMax Code|OpenCode|Qoder|ZCode' && !dialog().querySelector('[data-showcase-cli="pi"]'));
      window.cliEnvFixture = { hasGit: true, hasNode: true, nodeVersion: '22.20.0', platform: 'win32' };
      window.cliInstallHandler = async () => ({ ok: true, results: {}, installedIds: [] });

      // 设置 → CLI 中的「安装常用 CLI」入口
      window.events.length = 0;
      window.drawSettings(); await tick();
      document.getElementById('settings-tab-clis')?.click(); await tick();
      dialog().querySelector('[data-settings-open-cli-installer]')?.click(); await tick();
      check('Settings CLI tab exposes an Install popular CLIs entry', window.events.includes('open-cli-installer'));

      // 英文界面里不应残留中文：扫描文本与 title / aria-label / placeholder 属性
      const hasCjk = (txt) => [...txt].some(c => c.charCodeAt(0) >= 0x2e80);
      const findCjk = (root) => {
        const parts = [root.textContent, ...[...root.querySelectorAll('[title],[aria-label],[placeholder]')].flatMap(e => ['title', 'aria-label', 'placeholder'].map(a => e.getAttribute(a) || ''))];
        const hit = parts.find(hasCjk);
        if (!hit) return '';
        const at = [...hit].findIndex(c => c.charCodeAt(0) >= 0x2e80);
        return '...' + [...hit].slice(Math.max(0, at - 25), at + 25).join('');
      };
      window.setUiLanguage('en');
      for (const [name, fn] of [['main layout', () => window.draw()], ['sidebar', () => window.drawSidebar()], ['collapsed sidebar', () => window.drawSidebar(true)], ['account sidebar', () => window.drawAccountSidebar()], ['usage', () => window.drawUsage()], ['dashboard', () => window.drawDashboard()], ['history', () => window.drawHistory([])], ['onboarding installer', () => window.drawOnboarding([{ id: 'codex', name: 'Codex', icon: 'codex' }], { mode: 'install', initialLanguage: 'en', resetKey: 'en-cjk-check' })]]) {
        fn(); await tick(300);
        const bad = findCjk(document.body);
        check('English ' + name + ' has no Chinese' + (bad ? ': ' + bad : ''), !bad);
        if (name === 'usage') {
          const g = document.querySelector('[data-usage-heatmap]');
          check('English usage heatmap fills the row without horizontal overflow', Boolean(g) && g.parentElement.scrollWidth <= g.parentElement.clientWidth && Math.abs(g.getBoundingClientRect().width - g.closest('section').getBoundingClientRect().width) <= 4);
        }
      }
      // 英文长文案不得撑破布局：找出被截断却没有省略号的文本，以及超出视口的元素
      const clipped = (root) => [...root.querySelectorAll('*')].filter((el) => {
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || !el.textContent.trim() || el.closest('svg,canvas,pre,code,.xterm,.sr-only') || el.classList.contains('sr-only')) return false;
        const r = el.getBoundingClientRect();
        if (r.width === 0) return false;
        const ellipsis = cs.textOverflow === 'ellipsis' || el.className.toString().includes('truncate');
        const scrolls = cs.overflowX === 'auto' || cs.overflowX === 'scroll';
        return (cs.overflowX !== 'visible' && !ellipsis && !scrolls && el.scrollWidth > el.clientWidth + 1) || r.right > window.innerWidth + (el.closest('.drawer-panel') ? 25 : 1);
      }).slice(0, 5).map((el) => el.tagName.toLowerCase() + '.' + el.className.toString().split(' ').slice(0, 3).join('.') + '[' + el.textContent.trim().slice(0, 30) + ']');
      window.setUiLanguage('en');
      for (const [name, fn] of [['main layout', () => window.draw()], ['sidebar', () => window.drawSidebar()], ['account sidebar', () => window.drawAccountSidebar()], ['usage', () => window.drawUsage()], ['dashboard', () => window.drawDashboard()], ['history', () => window.drawHistory([])], ['settings', () => window.drawSettings()], ['onboarding', () => window.drawOnboarding([{ id: 'codex', name: 'Codex', icon: 'codex' }], { resetKey: 'en-clip-step1' })], ['onboarding installer', () => window.drawOnboarding([{ id: 'codex', name: 'Codex', icon: 'codex' }], { mode: 'install', initialLanguage: 'en', resetKey: 'en-clip-step2' })], ['new task', () => window.drawNewTask([])]]) {
        fn(); await tick(name === 'history' ? 900 : 300);
        const bad = clipped(document.body);
        check('English ' + name + ' has no clipped or overflowing text' + (bad.length ? ': ' + bad.join(' | ') : ''), bad.length === 0);
      }
      // 设置 → 说明：每种界面语言只显示该语言；英文无中文残留、无截断，繁体不混入简体
      {
        const pickGuideLanguage = async (label) => {
          document.getElementById('settings-tab-appearance')?.click(); await tick(150);
          [...document.querySelectorAll('[aria-label="界面语言"] button, [aria-label="介面語言"] button, [aria-label="Interface language"] button')].find((b) => b.textContent.trim() === label)?.click(); await tick(200);
          document.getElementById('settings-tab-guide')?.click(); await tick(200);
        };
        window.clearRoot(); window.drawSettings(); await tick(200);
        await pickGuideLanguage('English');
        const guide = document.querySelector('[data-guide]');
        const items = guide ? guide.querySelectorAll('[data-guide-item]').length : 0;
        const bad = guide ? findCjk(guide) : 'missing';
        check('English Guide tab lists every feature in English only' + (bad ? ': ' + bad : ''), items >= 40 && !bad && document.getElementById('settings-tab-guide').textContent.includes('Guide'));
        const cut = guide ? clipped(guide) : ['missing'];
        check('English Guide tab has no clipped text' + (cut.length ? ': ' + cut.join(' | ') : ''), cut.length === 0);
        await pickGuideLanguage('繁體中文');
        const tw = document.querySelector('[data-guide]')?.textContent || '';
        check('Traditional Chinese Guide tab uses Traditional text only', tw.includes('帳號') && tw.includes('執行中') && !tw.includes('账号') && !tw.includes('运行中') && !tw.includes('Many AI CLIs'));
        await pickGuideLanguage('简体中文');
        const tabIds = [...document.querySelectorAll('[id^="settings-tab-"]')].map((el) => el.id.replace('settings-tab-', ''));
        const zh = document.querySelector('[data-guide]')?.textContent || '';
        check('Simplified Chinese Guide tab sits right above About and shows Simplified text only',
          tabIds.indexOf('guide') === tabIds.indexOf('about') - 1 && tabIds.indexOf('guide') === tabIds.indexOf('shortcuts') + 1
          && zh.includes('账号') && zh.includes('运行中') && !zh.includes('帳號') && !zh.includes('Many AI CLIs'));
        const search = document.querySelector('[data-guide-search]');
        const setNative = (el, val) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, val); el.dispatchEvent(new Event('input', { bubbles: true })); };
        setNative(search, '截图'); await tick(200);
        const found = [...document.querySelectorAll('[data-guide-item]')];
        check('Guide search narrows the list to matching features and hides the chapter chips',
          found.length >= 1 && found.length < 10 && found.every((el) => el.closest('[data-guide-chapter]').textContent.includes('截图'))
          && !document.querySelector('[data-guide-chips]') && document.querySelector('[data-guide-count]')?.textContent === '找到 ' + found.length + ' 项功能');
        setNative(search, 'zzzz-none'); await tick(200);
        check('Guide search explains when nothing matches', document.querySelectorAll('[data-guide-item]').length === 0 && document.querySelector('[data-guide]').textContent.includes('没有找到相关功能'));
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); await tick();
      }
      window.setUiLanguage('zh-CN');
      // 状态栏日期：空间充足时默认显示年月日与星期，设置里关闭后只显示时间
      const lightQuota = { tokens: undefined, tokenInput: undefined, tokenOutput: undefined, tokenCache: undefined, cacheHitPercent: undefined, costUsd: undefined, sevenDayPercent: -1, sevenDayResetsOn: '--', ctxPercent: undefined, ctxTokens: undefined };
      window.hideDate = false; window.drawQuota(lightQuota); await tick();
      window.setMaximized(true); await tick(400);
      const clock = () => document.getElementById('oneai-statusbar-clock').textContent.trim();
      const weekday = new Intl.DateTimeFormat('zh-CN', { weekday: 'long' }).format(new Date());
      check('status bar shows the date and full Chinese weekday by default', clock().indexOf('-') > 0 && clock().indexOf(':') > 0 && clock().includes(weekday));
      window.setUiLanguage('zh-TW'); window.drawQuota(lightQuota); await tick(400);
      check('Traditional Chinese clock shows the lunar month and full weekday', clock().includes('月') && clock().includes(weekday));
      window.setUiLanguage('zh-CN');
      window.hideDate = true; window.drawQuota(lightQuota); await tick(400);
      check('with the date switched off the status bar shows only the time', clock().indexOf('-') < 0 && clock().split(':').length === 3);
      window.hideDate = false; window.setMaximized(false); window.draw(); await tick();
      return checks;
    })()\`));
    result.push(...await win.webContents.executeJavaScript(\`(async () => {
      const checks = [];
      const check = (name, ok) => checks.push({ name, ok });
      const tick = () => new Promise(r => setTimeout(r, 100));
      window.ptyWrites = [];
      Object.assign(window.electronAPI, {
        writeSession: async (id, text) => { window.ptyWrites.push({ id, text }); },
        resizeSession: async () => {}, getSessionBuffer: async () => '',
        onSessionData: () => () => {}, onSessionExit: () => () => {},
      });
      window.drawTerm('paste-a'); await tick();
      window.electronAPI.readPasteContent = async () => ({ content: '粘贴一次' });
      const pasteKey = new KeyboardEvent('keydown', { key: 'v', code: 'KeyV', ctrlKey: true, bubbles: true, cancelable: true });
      [...document.querySelectorAll('.xterm-helper-textarea')].find(t => t.offsetParent).dispatchEvent(pasteKey); await tick();
      check('Ctrl+V blocks native paste so text is written once', pasteKey.defaultPrevented && window.ptyWrites.filter(w => w.text === '粘贴一次').length === 1);
      window.draw(); await tick();
      return checks;
    })()\`));
    // 模拟输入法组合输入：xterm 每次按键后都会把 textarea 写回真实光标，定位点必须始终留在输入框文字末尾（第 20 行第 8 列）。
    await win.webContents.debugger.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true });
    for (const [kind, expected] of [['kimi', '8,20']]) for (const mode of ['line', 'status']) {
      await win.webContents.executeJavaScript('window.imeProbe(' + JSON.stringify(mode) + ',' + JSON.stringify(kind) + ')');
      for (const text of ['n', 'ni', 'nih']) {
        await win.webContents.debugger.sendCommand('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length });
        await new Promise(r => setTimeout(r, 60));
      }
      const seen = await win.webContents.executeJavaScript('window.imeProbeDone()');
      result.push({ name: kind + ' IME anchor stays at input position, real cursor at ' + mode, ok: seen.length === 1 && seen[0] === expected });
    }
    // 终端搜索（高亮、计数、无效正则）与 Shift+Enter 换行
    result.push(...await win.webContents.executeJavaScript(\`(async () => {
      const checks = [];
      const check = (name, ok) => checks.push({ name, ok });
      const wait = (ms = 300) => new Promise(r => setTimeout(r, ms));
      window.ptyWrites = [];
      window.electronAPI.writeSession = async (id, text) => { window.ptyWrites.push({ id, text }); };
      window.electronAPI.getSessionBuffer = async () => 'hello world' + String.fromCharCode(13, 10) + 'hello again' + String.fromCharCode(13, 10);
      window.drawTerm('search-a'); await wait();
      const textarea = () => [...document.querySelectorAll('.xterm-helper-textarea')].find(t => t.offsetParent);
      const press = (init) => { const e = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }); textarea().dispatchEvent(e); return e; };
      const shiftEnter = press({ key: 'Enter', code: 'Enter', keyCode: 13, shiftKey: true }); await wait(100);
      check('Shift+Enter sends ESC+CR instead of submitting', shiftEnter.defaultPrevented && window.ptyWrites.length === 1 && window.ptyWrites[0].text === String.fromCharCode(27, 13));
      press({ key: 'F', code: 'KeyF', keyCode: 70, ctrlKey: true, shiftKey: true }); await wait(100);
      const input = () => document.querySelector('input[aria-label="在终端中搜索"]');
      const type = (value) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input(), value); input().dispatchEvent(new Event('input', { bubbles: true })); };
      const status = () => document.querySelector('[role="search"] [role="status"]')?.textContent || '';
      type('hello'); await wait();
      check('terminal search counts matches', /^[12]\\\\/2$/.test(status()));
      type('zzz'); await wait();
      check('terminal search reports no result', status() === '无结果');
      document.querySelector('button[aria-label="使用正则表达式"]').click(); await wait(100);
      type('('); await wait();
      check('terminal search tolerates invalid regex', status() === '正则无效');
      window.termRef.current.closeSearch(); await wait(100);
      let copied = null;
      window.electronAPI.writeClipboardText = async (text) => { copied = text; return true; };
      const exported = await window.termRef.current.exportActiveTerminalLog('copy');
      check('export copies rendered terminal text', exported.success && copied === 'hello world' + String.fromCharCode(10) + 'hello again');
      window.ptyWrites = [];
      window.drawTerm('plain-a', 'terminal'); await wait();
      const plainEnter = press({ key: 'Enter', code: 'Enter', keyCode: 13, shiftKey: true }); await wait(100);
      check('Shift+Enter is left alone in plain shell tasks', !window.ptyWrites.some(w => w.text === String.fromCharCode(27, 13)));
      const cjk = await window.linkProbe(100, '你好 https://example.com/a', 'https://example.com/a', 1);
      check('link range counts CJK as two columns', cjk && cjk.start.x === 6 && cjk.start.y === 1 && cjk.end.x === 26 && cjk.end.y === 1);
      const longUrl = 'https://example.com/' + 'a'.repeat(50);
      const wrapped = await window.linkProbe(40, 'see ' + longUrl, longUrl, 2);
      check('link range spans wrapped lines', wrapped && wrapped.start.x === 5 && wrapped.start.y === 1 && wrapped.end.x === 34 && wrapped.end.y === 2);
      window.ptyWrites = [];
      window.drawTerm('focus-a'); await wait();
      document.getElementById('outside-button').focus();
      return checks;
    })()\`));
    // 焦点在按钮上时直接打字：焦点交还终端，字符只写入一次
    await key('a', 'KeyA', 65, 'a');
    await new Promise(r => setTimeout(r, 200));
    result.push({ name: 'typing with focus on a button goes to the terminal once', ok: await win.webContents.executeJavaScript("document.activeElement.classList.contains('xterm-helper-textarea') && window.ptyWrites.filter(w => w.text === 'a').length === 1 && window.ptyWrites.length === 1") });
    await win.webContents.executeJavaScript("document.getElementById('outside-button').focus()");
    await key(' ', 'Space', 32, ' ');
    await new Promise(r => setTimeout(r, 100));
    result.push({ name: 'Space on a focused button stays on the button', ok: await win.webContents.executeJavaScript("document.activeElement.id === 'outside-button' && window.ptyWrites.length === 1") });
    // 终端输入交互：回显立即写入、隐藏终端延后合并、Shift+Enter 例外、AltGr、连点粘贴、点按钮后焦点、停止的任务
    result.push(...await win.webContents.executeJavaScript(\`(async () => {
      const checks = [];
      const check = (name, ok) => checks.push({ name, ok: Boolean(ok) });
      const wait = (ms = 150) => new Promise(r => setTimeout(r, ms));
      const textarea = () => [...document.querySelectorAll('.xterm-helper-textarea')].find(t => t.offsetParent);
      const press = (init) => { const e = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }); textarea().dispatchEvent(e); return e; };
      const ESC_CR = String.fromCharCode(27, 13);
      let emit = null;
      window.electronAPI.onSessionData = (callback) => { emit = callback; return () => { emit = null; }; };
      window.clearRoot(); window.drawTermPair('pair-a'); await wait(300);
      const written = (text) => window.xtermWrites.filter(w => w.data.includes(text));
      window.xtermWrites = [];
      emit({ id: 'pair-a', data: 'echo-1' });
      check('active terminal writes a lone echo immediately', written('echo-1').length === 1);
      emit({ id: 'pair-a', data: 'burst-1' }); emit({ id: 'pair-a', data: 'burst-2' });
      const burstSync = written('burst-1').length;
      await wait(60);
      check('output arriving within a frame is merged into one write', burstSync === 0 && window.xtermWrites.filter(w => w.data === 'burst-1burst-2').length === 1);
      // 激活一次 pair-b 让它创建实例，再切回 pair-a，使 pair-b 成为隐藏终端
      window.drawTermPair('pair-b'); await wait(200); window.drawTermPair('pair-a'); await wait(200);
      window.xtermWrites = [];
      emit({ id: 'pair-b', data: 'hidden-1' }); emit({ id: 'pair-b', data: 'hidden-2' });
      await wait(100);
      const hiddenEarly = written('hidden-1').length;
      await wait(300);
      check('hidden terminal defers and merges its output', hiddenEarly === 0 && window.xtermWrites.filter(w => w.data === 'hidden-1hidden-2').length === 1);
      emit({ id: 'pair-b', data: 'hidden-3' });
      window.drawTermPair('pair-b');
      check('switching to a hidden terminal writes its pending output right away', written('hidden-3').length === 1);
      window.clearRoot();
      window.electronAPI.onSessionData = () => () => {};

      {
        // 一键审核 / 交接的提示词队列：遇到信任目录确认暂停并交回提示词；带 gate 时等 gate 完成再发送
        let emitQueue = null;
        window.electronAPI.onSessionData = (callback) => { emitQueue = callback; return () => { emitQueue = null; }; };
        window.ptyWrites = []; window.events = [];
        window.electronAPI.writeSession = async (id, text) => { window.ptyWrites.push({ id, text }); return true; };
        window.clearRoot(); window.drawTerm('queue-a'); await wait(400);
        const sent = (text) => window.ptyWrites.some((w) => w.text.includes(text));
        window.termRef.current.queuePromptOnReady('queue-a', 'REVIEW-PROMPT');
        emitQueue({ id: 'queue-a', data: 'Do you trust the files in this folder?' });
        await wait(2300);
        check('queued prompt pauses on a trust-folder screen and hands the prompt back instead of pressing Enter',
          !sent('REVIEW-PROMPT') && window.events.includes('blocked:auth:REVIEW-PROMPT'));
        window.termRef.current.queuePromptOnReady('queue-a', 'APPROVAL-BLOCKED');
        emitQueue({ id: 'queue-a', data: 'Press enter to approve' });
        await wait(50);
        check('queued review stops on operation approval', !sent('APPROVAL-BLOCKED') && window.events.includes('blocked:auth:APPROVAL-BLOCKED'));
        let releaseGate;
        const gate = new Promise((resolve) => { releaseGate = resolve; });
        window.termRef.current.queuePromptOnReady('queue-a', 'HANDOFF-PROMPT', { gate });
        emitQueue({ id: 'queue-a', data: 'Ready for your next task' });
        await wait(2300);
        const heldWhileGated = !sent('HANDOFF-PROMPT');
        releaseGate(true);
        await wait(1000);
        check('gated prompt waits for the gate (handoff file), then sends once the terminal is ready',
          heldWhileGated && sent('HANDOFF-PROMPT') && window.ptyWrites.some((w) => w.text === String.fromCharCode(13)));
        // 等交接文件期间终端左上角显示等待提示，「立即发送」不再等文件
        window.termRef.current.queuePromptOnReady('queue-a', 'EARLY-PROMPT', { gate: new Promise(() => {}) });
        await wait(80);
        const barShown = Boolean(document.querySelector('[data-queued-prompt-gate]')) && window.termRef.current.isPromptGated('queue-a');
        emitQueue({ id: 'queue-a', data: 'ready while waiting for the file' });
        await wait(2300);
        const heldForFile = !sent('EARLY-PROMPT');
        document.querySelector('[data-queued-prompt-send-now]').click();
        await wait(800);
        check('handoff wait bar shows while gated and Send now releases the prompt without waiting for the file',
          barShown && heldForFile && sent('EARLY-PROMPT') && !document.querySelector('[data-queued-prompt-gate]') && !window.termRef.current.isPromptGated('queue-a'));
        // 用户在投递前自己输入过：不发送，交回提示词并说明原因，而不是悄悄放弃
        window.events = [];
        window.termRef.current.queuePromptOnReady('queue-a', 'TYPED-PROMPT');
        emitQueue({ id: 'queue-a', data: 'ready for typing' });
        await wait(300);
        window.termRef.current.insertTextToTerminal('queue-a', 'my own words');
        await wait(2300);
        check('typing before a queued prompt is sent hands the prompt back with reason input',
          !sent('TYPED-PROMPT') && window.events.includes('blocked:input:TYPED-PROMPT'));
        check('typed but unsent text is tracked as a draft so handoff will not type into it',
          window.termRef.current.hasUnsentInput('queue-a') === true && window.termRef.current.hasUnsentInput('no-such-task') === false);
        // 开启 bracketed paste 后，普通提示词包成粘贴，raw 提示词（agy 的 /logout）按键入方式原样写入
        const ESC = String.fromCharCode(27);
        emitQueue({ id: 'queue-a', data: ESC + '[?2004h' });
        await wait(100);
        window.ptyWrites = [];
        window.termRef.current.queuePromptOnReady('queue-a', 'PASTED-PROMPT');
        emitQueue({ id: 'queue-a', data: 'ready again' });
        await wait(2400);
        window.termRef.current.queuePromptOnReady('queue-a', '/logout', { raw: true });
        emitQueue({ id: 'queue-a', data: 'ready for slash command' });
        await wait(2400);
        check('raw queued prompts are typed without bracketed paste while normal prompts are pasted',
          window.ptyWrites.some((w) => w.text === ESC + '[200~PASTED-PROMPT' + ESC + '[201~') && window.ptyWrites.some((w) => w.text === '/logout'));
        window.clearRoot();
        window.electronAPI.onSessionData = () => () => {};
      }

      window.ptyWrites = [];
      window.electronAPI.writeSession = async (id, text) => { window.ptyWrites.push({ id, text }); return true; };
      // 初次绘制会连续触发几次终端尺寸同步（也算用户动作），等它们过了回显窗口再按键；
      // 隐藏窗口的 rAF / ResizeObserver 按 ~1 Hz 触发，先等首帧完成再等防抖与回显窗口结束，避免依赖时钟相位
      window.drawTerm('custom-shift', 'custom-ab12cd34');
      await new Promise(r => requestAnimationFrame(() => r()));
      await wait(1300);
      const echoBefore = window.isUserEcho('custom-shift');
      press({ key: 'Enter', code: 'Enter', keyCode: 13, shiftKey: true }); await wait(100);
      check('Shift+Enter is left alone in custom CLI tasks', !window.ptyWrites.some(w => w.text === ESC_CR));
      check('output right after a keystroke counts as echo, not task work', !echoBefore && window.ptyWrites.some(w => w.id === 'custom-shift') && window.isUserEcho('custom-shift'));
      await wait(1000);
      check('output more than 1s after the last keystroke counts as task work again', !window.isUserEcho('custom-shift'));
      window.clearRoot(); window.drawTerm('ime-shift'); await wait(300);
      window.ptyWrites = [];
      press({ key: 'Enter', code: 'Enter', keyCode: 229, shiftKey: true, isComposing: true }); await wait(100);
      check('Shift+Enter during IME composition is not rewritten', !window.ptyWrites.some(w => w.text === ESC_CR));

      let reads = 0;
      window.electronAPI.readPasteContent = async () => { reads++; await wait(80); return { content: 'pasted-once' }; };
      press({ key: 'v', code: 'KeyV', keyCode: 86, ctrlKey: true, altKey: true }); await wait(150);
      check('AltGr+V (Ctrl+Alt+V) is not treated as paste', reads === 0);
      window.ptyWrites = [];
      const host = textarea().closest('.xterm').parentElement;
      host.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
      host.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
      await wait(250);
      check('double right-click pastes only once', reads === 1 && window.ptyWrites.filter(w => w.text.includes('pasted-once')).length === 1);
      const notice = () => document.querySelector('[role="status"]')?.textContent;
      check('pasting shows a Pasted notice', notice() === '已粘贴');
      window.electronAPI.readPasteContent = async () => ({ type: 'image-path', content: 'C:/t/paste_1.png' });
      host.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })); await wait(150);
      check('pasting a screenshot says the image path was pasted', notice() === '已粘贴图片路径');
      window.electronAPI.readPasteContent = async () => ({ type: 'none', content: '' });
      host.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })); await wait(150);
      check('pasting an empty clipboard says it is empty', notice() === '剪贴板为空');

      window.clearRoot(); window.drawTerm('focus-click'); await wait(300);
      const button = document.getElementById('outside-button');
      button.focus(); button.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })); await wait(50);
      check('mouse click on a button hands focus back to the terminal', document.activeElement === textarea());
      button.focus(); button.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 0 })); await wait(50);
      check('keyboard-activated button keeps focus', document.activeElement === button);

      window.clearRoot();
      window.electronAPI.writeSession = async () => false;
      window.drawTerm('stopped-a', 'codex', 'stopped'); await wait(300);
      window.xtermWrites = [];
      textarea().focus();
      // 回车在 keydown 时就产生输入（可打印字符要等 keypress / input），用它模拟两次输入
      press({ key: 'Enter', code: 'Enter', keyCode: 13 }); await wait(50);
      press({ key: 'Enter', code: 'Enter', keyCode: 13 }); await wait(100);
      check('typing into a stopped task shows the restart hint once', written('进程已停止').length === 1);

      // 上翻时显示「回到底部」，期间有新输出时提示，点击后回到底部并隐藏
      window.clearRoot();
      let emitScroll = null;
      window.electronAPI.onSessionData = (callback) => { emitScroll = callback; return () => { emitScroll = null; }; };
      window.electronAPI.writeSession = async () => true;
      window.drawTerm('scroll-a'); await wait(300);
      const CRLF = String.fromCharCode(13, 10);
      emitScroll({ id: 'scroll-a', data: Array.from({ length: 200 }, (_, i) => 'line-' + i).join(CRLF) + CRLF }); await wait(150);
      const jump = () => document.querySelector('button[aria-label="回到底部"], button[aria-label="有新输出，回到底部"]');
      check('no back-to-bottom button while the terminal is at the bottom', !jump());
      textarea().focus();
      press({ key: 'PageUp', code: 'PageUp', keyCode: 33, shiftKey: true }); await wait(150);
      check('scrolling up shows the back-to-bottom button without a new-output hint', jump()?.getAttribute('aria-label') === '回到底部');
      emitScroll({ id: 'scroll-a', data: 'more-1' + CRLF + 'more-2' + CRLF }); await wait(150);
      check('new output while scrolled up changes the button to the new-output hint', jump()?.getAttribute('aria-label') === '有新输出，回到底部');
      const pollUntil = async (cond, ms) => { const end = Date.now() + ms; while (!cond() && Date.now() < end) await wait(20); return cond(); };
      jump().click();
      await pollUntil(() => !jump(), 1500);
      check('clicking the button scrolls to the bottom and hides it', !jump());
      const toTop = () => document.querySelector('button[aria-label="回到顶部"]');
      check('content over one screen shows a back-to-top button', Boolean(toTop()));
      {
        const host = document.querySelector('.term-host').getBoundingClientRect();
        const btn = toTop().getBoundingClientRect();
        check('back-to-top is a 28px button in the bottom-right, 18px from the right edge like the status bar date',
          btn.width >= 26 && btn.height >= 26 && Math.abs(host.right - btn.right - 18) <= 1 && host.bottom - btn.bottom < 16 && btn.bottom > host.top + host.height / 2);
      }
      const bouncing = () => Boolean(document.querySelector('.term-host .terminal-top-bounce'));
      toTop().click();
      check('back-to-top plays the rebound animation after reaching the top', await pollUntil(bouncing, 1500));
      await pollUntil(() => !bouncing(), 1500);
      check('clicking back-to-top scrolls to the top: the top button hides', !toTop());
      check('after reaching the top the back-to-bottom button appears', Boolean(jump()));
      check('the rebound class is removed once the animation ends', !document.querySelector('.term-host .terminal-top-bounce'));
      {
        const host = document.querySelector('.term-host').getBoundingClientRect();
        const btn = jump().getBoundingClientRect();
        check('back-to-bottom matches the back-to-top size and right edge at the bottom-right corner', btn.width >= 26 && Math.abs(host.right - btn.right - 18) <= 1 && host.bottom - btn.bottom < 16);
        const top = toTop()?.getBoundingClientRect();
        check('when both show, back-to-top stacks above back-to-bottom without overlapping', !top || top.bottom <= btn.top);
      }
      const bottomBouncing = () => Boolean(document.querySelector('.term-host .terminal-bottom-bounce'));
      jump().click();
      check('back-to-bottom plays the rebound animation after reaching the bottom', await pollUntil(bottomBouncing, 1500));
      await pollUntil(() => !bottomBouncing(), 1500);
      check('clicking back-to-bottom scrolls to the bottom: the bottom button hides', !jump());
      check('the bottom rebound class is removed once the animation ends', !document.querySelector('.term-host .terminal-bottom-bounce'));

      // 真实滚轮 / 拖动 .xterm-viewport 滚动条（xterm 内部传 suppressScrollEvent: true，不触发 term.onScroll）也必须同步按钮
      {
        const vp = document.querySelector('.term-host .xterm-viewport');
        await pollUntil(() => vp.scrollHeight > vp.clientHeight && vp.scrollTop > 0, 2000);
        // 隐藏窗口无合成器帧不会自动派发 scroll 消费 syncScrollArea 置位的 _ignoreNextScrollEvent，手动连发两次模拟真实浏览器滚动
        const scrollViewportTo = (y) => {
          vp.scrollTop = y;
          vp.dispatchEvent(new Event('scroll'));
          vp.scrollTop = y;
          vp.dispatchEvent(new Event('scroll'));
        };
        scrollViewportTo(Math.max(1, Math.floor(vp.scrollHeight / 3)));
        await pollUntil(() => Boolean(jump()) && Boolean(toTop()), 800);
        check('dragging or wheel-scrolling .xterm-viewport upward while idle shows both back-to-top and back-to-bottom',
          Boolean(toTop()) && jump()?.getAttribute('aria-label') === '回到底部');
        scrollViewportTo(vp.scrollHeight);
        await pollUntil(() => !jump(), 800);
        check('scrolling .xterm-viewport back to the bottom hides back-to-bottom while keeping back-to-top',
          Boolean(toTop()) && !jump());
      }

      // 清屏留下的空行进入回滚区、实际内容不足一屏：不显示回到顶部
      window.clearRoot();
      window.drawTerm('blank-a'); await wait(300);
      // 先用 RIS（ESC c）清掉测试框架写入的欢迎行，只留下空行回滚区与一行输出
      emitScroll({ id: 'blank-a', data: String.fromCharCode(27) + 'c' + Array.from({ length: 120 }, () => '').join(CRLF) + 'short output' + CRLF }); await wait(150);
      check('blank scrollback with less than one screen of content shows no back-to-top button', !toTop());
      emitScroll({ id: 'blank-a', data: Array.from({ length: 200 }, (_, i) => 'row-' + i).join(CRLF) + CRLF }); await wait(150);
      check('real content above the viewport shows the back-to-top button', Boolean(toTop()));

      // Claude Code 全屏模式（备用屏）：xterm 无回滚区，回到顶部改为向 CLI 发送 Ctrl+Home；其他 CLI 不显示
      window.clearRoot();
      const altSent = [];
      window.electronAPI.writeSession = async (id, data) => { altSent.push(data); return true; };
      window.drawTerm('alt-codex', 'codex'); await wait(300);
      emitScroll({ id: 'alt-codex', data: String.fromCharCode(27) + '[?1049h' + 'alt screen' + CRLF }); await wait(150);
      check('alternate screen of a non-Claude CLI shows no back-to-top button', !toTop());
      window.clearRoot();
      window.drawTerm('alt-claude', 'claude'); await wait(300);
      check('Claude task on the normal screen shows no back-to-top button', !toTop());
      emitScroll({ id: 'alt-claude', data: String.fromCharCode(27) + '[?1049h' + 'alt screen' + CRLF }); await wait(150);
      check('Claude task on the alternate screen shows a back-to-top button', Boolean(toTop()));
      toTop().click(); await wait(100);
      check('clicking it sends Ctrl+Home to the CLI', altSent.includes(String.fromCharCode(27) + '[1;5H'));
      check('after jumping to top on the alternate screen, the button turns into back-to-bottom', !toTop() && Boolean(jump()));
      jump().click(); await wait(100);
      check('clicking back-to-bottom on the alternate screen sends Ctrl+End and restores back-to-top',
        altSent.includes(String.fromCharCode(27) + '[1;5F') && !jump() && Boolean(toTop()));
      const altBottomGliding = () => Boolean(document.querySelector('.term-host .terminal-bottom-glide'));
      check('clicking back-to-bottom on the alternate screen plays the eased glide-and-rebound animation',
        await pollUntil(altBottomGliding, 400));
      await pollUntil(() => !altBottomGliding(), 1200);
      check('the alternate-screen bottom glide class is removed once the animation ends', !altBottomGliding());
      toTop().click(); await wait(100);
      textarea().focus();
      textarea().value = 'a';
      textarea().dispatchEvent(new InputEvent('input', { data: 'a', inputType: 'insertText', bubbles: true }));
      await wait(100);
      check('typing in the alternate screen resets back-to-bottom to back-to-top', !jump() && Boolean(toTop()));
      // 备用屏开启 SGR 鼠标追踪时 xterm 会在 .xterm 上调用 stopPropagation()；在内部 .xterm-screen 派发滚轮仍须被捕获阶段感知
      emitScroll({ id: 'alt-claude', data: String.fromCharCode(27) + '[?1000h' + String.fromCharCode(27) + '[?1006h' }); await wait(80);
      document.querySelector('.term-host .xterm-screen').dispatchEvent(new WheelEvent('wheel', { deltaY: -120, bubbles: true, cancelable: true }));
      await wait(80);
      check('wheel-scrolling up in Claude alternate screen shows both back-to-top and back-to-bottom',
        Boolean(toTop()) && Boolean(jump()));
      jump().click(); await wait(100);
      check('clicking back-to-bottom after wheel-scroll in alternate screen returns to bottom state',
        Boolean(toTop()) && !jump());
      toTop().click(); await wait(100);
      document.querySelector('.term-host .xterm-screen').dispatchEvent(new WheelEvent('wheel', { deltaY: 120, bubbles: true, cancelable: true }));
      await wait(80);
      check('wheel-scrolling down from top in Claude alternate screen shows both buttons',
        Boolean(toTop()) && Boolean(jump()));
      // 模拟 Claude Code 虚拟滚动分批加载：前两次收到 Ctrl+Home 时顶部内容继续变化，自动补发直到画面稳定不再变化
      {
        const pages = ['batch-2-older', 'batch-1-top'];
        let topSends = 0;
        const prevWrite = window.electronAPI.writeSession;
        window.electronAPI.writeSession = async (id, data) => {
          altSent.push(data);
          if (data === String.fromCharCode(27) + '[1;5H') {
            topSends++;
            const nextPage = pages.shift();
            if (nextPage) emitScroll({ id, data: String.fromCharCode(27) + '[H' + String.fromCharCode(27) + '[2J' + nextPage + CRLF });
          }
          return true;
        };
        toTop().click();
        await pollUntil(() => topSends >= 3, 1200);
        await wait(240);
        check('back-to-top in Claude alternate screen repeats Ctrl+Home while lazy history keeps shifting and stops once stable',
          topSends === 3 && !toTop() && Boolean(jump()));
        window.electronAPI.writeSession = prevWrite;
      }
      // OpenCode 全屏模式（备用屏）：发送官方默认 messages_first (Ctrl+G) / messages_last (Ctrl+Alt+G)
      window.clearRoot();
      altSent.length = 0;
      window.drawTerm('alt-opencode', 'opencode'); await wait(300);
      emitScroll({ id: 'alt-opencode', data: String.fromCharCode(27) + '[?1049h' + 'opencode tui' + CRLF }); await wait(150);
      check('OpenCode task on the alternate screen shows a back-to-top button', Boolean(toTop()));
      toTop().click(); await wait(100);
      check('clicking back-to-top in OpenCode sends Ctrl+G and toggles to back-to-bottom',
        altSent.includes(String.fromCharCode(7)) && !toTop() && Boolean(jump()));
      jump().click(); await wait(100);
      check('clicking back-to-bottom in OpenCode sends Ctrl+Alt+G and restores back-to-top',
        altSent.includes(String.fromCharCode(27, 7)) && !jump() && Boolean(toTop()));
      window.clearRoot();
      window.drawTerm('scroll-a'); await wait(300);

      // 按住 Ctrl 时容器带 ctrl-held（链接手型光标），松开或窗口失焦后移除
      const termHost = document.querySelector('.term-host');
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Control', ctrlKey: true, bubbles: true }));
      check('holding Ctrl marks the terminal host', termHost.classList.contains('ctrl-held'));
      window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Control', ctrlKey: false, bubbles: true }));
      check('releasing Ctrl clears the mark', !termHost.classList.contains('ctrl-held'));

      // 没有终端实例的任务仍要重启底层进程
      let restarted = null;
      window.electronAPI.restartSession = async (id) => { restarted = id; return { success: true }; };
      const restartResult = await window.termRef.current.restartActiveTerminal('never-opened');
      check('restart without a terminal instance still restarts the process', restarted === 'never-opened' && restartResult?.success === true);
      window.clearRoot();
      window.electronAPI.writeSession = async (id, text) => { window.ptyWrites.push({ id, text }); return true; };
      return checks;
    })()\`));
    // 设置页选项卡：方向键 / Home / End 切换，只有当前页可 Tab 聚焦，内容区由当前选项卡标注
    result.push(...await win.webContents.executeJavaScript(\`(async () => {
      const checks = [];
      const check = (name, ok) => checks.push({ name, ok: Boolean(ok) });
      const wait = (ms = 100) => new Promise(r => setTimeout(r, ms));
      window.clearRoot(); window.drawSettings(); await wait(200);
      const tabs = () => [...document.querySelectorAll('[role="tab"]')];
      const selected = () => tabs().find(t => t.getAttribute('aria-selected') === 'true');
      const press = (key) => selected().dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
      selected().focus();
      press('ArrowDown'); await wait();
      check('settings tabs: ArrowDown selects and focuses the next tab', selected() === tabs()[1] && document.activeElement === tabs()[1]);
      press('ArrowUp'); await wait(); press('ArrowUp'); await wait();
      check('settings tabs: ArrowUp wraps to the last tab', selected() === tabs().at(-1));
      press('Home'); await wait();
      check('settings tabs: Home goes to the first tab', selected() === tabs()[0]);
      check('settings tabs: only the selected tab is in the Tab order', tabs().filter(t => t.tabIndex === 0).length === 1 && selected().tabIndex === 0);
      const panel = document.querySelector('[role="tabpanel"]');
      check('settings tab panel is labelled by the selected tab', panel.getAttribute('aria-labelledby') === selected().id && selected().getAttribute('aria-controls') === panel.id);
      window.clearRoot();
      return checks;
    })()\`));
    // 左侧区域：拖放不跳转、折叠不卸载播放器、任务行保留焦点、菜单限高、问候语跟随系统时间
    result.push(...await win.webContents.executeJavaScript(\`(async () => {
      const checks = [];
      const check = (name, ok) => checks.push({ name, ok: Boolean(ok) });
      const wait = (ms = 200) => new Promise(r => setTimeout(r, ms));
      window.clearRoot(); window.drawSidebar(); await wait();
      const dropOn = (target, types) => {
        const dataTransfer = new DataTransfer();
        if (types.includes('Files')) dataTransfer.items.add(new File(['x'], 'a.txt', { type: 'text/plain' }));
        else dataTransfer.setData('text/plain', 'dragged text');
        const e = new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer });
        target.dispatchEvent(e);
        return e.defaultPrevented;
      };
      check('dropping a file on the sidebar does not navigate the window', dropOn(document.getElementById('oneai-sidebar'), ['Files']));
      const field = document.body.appendChild(document.createElement('input'));
      check('dropping text into an input keeps the default insert', !dropOn(field, ['text/plain']));
      check('dropping a file onto an input still does not navigate', dropOn(field, ['Files']));
      field.remove();

      window.electronAPI.resolveMusicStream = async (url) => [{ name: '', url }];
      window.drawSidebar(false, true); await wait(300);
      const player = () => document.querySelector('[role="group"][aria-label="音乐播放器"]');
      const before = player();
      window.drawSidebar(true, true); await wait(300);
      check('collapsing the sidebar keeps the music player mounted (hidden)', before && player() === before && player().hidden);
      window.drawSidebar(false, true); await wait(300);
      check('expanding again shows the same player instance', player() === before && !player().hidden);
      const volSlider = player()?.querySelector('input[aria-label="音量"]');
      if (volSlider) {
        volSlider.focus();
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(volSlider, '0.42');
        volSlider.dispatchEvent(new Event('change', { bubbles: true }));
        volSlider.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
      }
      await wait(50);
      check('music volume persists and releasing slider blurs input', localStorage.getItem('oneai_music_volume') === '0.42' && document.activeElement !== volSlider);

      window.drawSidebar(); await wait();
      window.events = [];
      const row = document.querySelector('[data-task-id="side-a"] button[data-keep-focus]');
      row.focus(); row.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })); await wait(80);
      check('mouse click on a task row keeps focus for F2 / Alt+arrows', document.activeElement === row);

      const rowHeightBefore = document.querySelector('[data-task-id="side-a"]').getBoundingClientRect().height;
      row.dispatchEvent(new KeyboardEvent('keydown', { key: 'F2', bubbles: true, cancelable: true })); await wait(80);
      const renameInput = document.querySelector('[data-task-id="side-a"] input');
      const rowHeightEditing = document.querySelector('[data-task-id="side-a"]').getBoundingClientRect().height;
      check('inline rename on a two-line task preserves row height and keeps summary line', Boolean(renameInput) && Math.abs(rowHeightEditing - rowHeightBefore) <= 1 && Boolean(document.querySelector('[data-task-id="side-a"] [data-task-summary]')));
      renameInput?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); await wait(80);

      const inactiveClose = document.querySelector('button[aria-label="关闭 Side b"]');
      check('inactive unhovered task close button takes zero width so title/summary keep space', inactiveClose && inactiveClose.getBoundingClientRect().width === 0);

      const plusBtn = document.querySelector('[data-folder-row] button[aria-haspopup="menu"]');
      plusBtn.click(); await wait(100);
      const menu = document.querySelector('[role="menu"]');
      const menuRect = menu?.getBoundingClientRect();
      check('folder + radial palette stays inside the window bounds', Boolean(menu?.hasAttribute('data-cli-radial-palette')) && Boolean(menuRect) && menuRect.left >= 8 && menuRect.top >= 48 && menuRect.right <= window.innerWidth - 8 && menuRect.bottom <= window.innerHeight - 8);
      menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true })); await wait(50);
      check('sidebar menu supports ArrowDown keyboard focus navigation', document.activeElement?.getAttribute('role') === 'menuitem');
      plusBtn.click(); await wait(80);
      check('clicking the same folder + button toggles the menu closed', !document.querySelector('[role="menu"]'));
      document.querySelector('[data-folder-row] > div').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 80, clientY: 160 })); await wait(100);
      const ctxMenu = document.querySelector('[role="menu"]');
      const ctxStyle = ctxMenu && getComputedStyle(ctxMenu);
      check('sidebar context menu is capped to the window and scrolls', Boolean(ctxStyle) && ctxStyle.maxHeight !== 'none' && ctxStyle.overflowY === 'auto');
      {
        const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const items = [...ctxMenu.children];
        check('sidebar context menu unfolds from the click point with a scan line and staggered items',
          ctxMenu.classList.contains('menu-unfold')
          && ctxStyle.transformOrigin.split(' ').length === 2
          && Math.abs(parseFloat(ctxStyle.left) + parseFloat(ctxStyle.transformOrigin.split(' ')[0]) - 80) <= 1
          && (reduced || (ctxStyle.animationName === 'menu-unfold-in'
            && getComputedStyle(ctxMenu, '::after').animationName === 'menu-scan'
            && items.length > 1
            && getComputedStyle(items[0]).animationName === 'menu-item-in'
            && parseFloat(getComputedStyle(items[1]).animationDelay) > parseFloat(getComputedStyle(items[0]).animationDelay))));
        document.body.click(); await wait(10);
        const ghost = document.querySelector('.popover-exit[data-exit-ghost]');
        check('closing the context menu leaves an inert exit ghost that plays the collapse animation and removes itself',
          !document.querySelector('[role="menu"]')
          && (reduced || (Boolean(ghost) && ghost.inert && ghost.getAttribute('aria-hidden') === 'true'
            && !ghost.classList.contains('menu-unfold') && getComputedStyle(ghost).animationName === 'popover-exit'
            && !ghost.querySelector('[role], [data-task-review-submenu], [data-task-handoff-submenu], [data-cli-menu-item]'))));
        await wait(320);
        check('exit ghost is cleaned up after the animation', !document.querySelector('[data-exit-ghost]'));

        plusBtn.click(); await wait(100);
        const palette = document.querySelector('[data-cli-radial-palette]');
        const sectors = [...palette.querySelectorAll('[data-radial-sector]')];
        const hub = palette.querySelector('.radial-palette-hub');
        const opaque = (color) => !/rgba\(.*,\s*0?\.\d+\)$/.test(color) && color !== 'transparent' && !color.endsWith(', 0)');
        check('folder + radial palette has opaque sectors and hub so the content below never shows through',
          sectors.length > 0
          && sectors.every((sector) => opaque(getComputedStyle(sector).fill) && getComputedStyle(sector).fillOpacity === '1')
          && Boolean(hub) && opaque(getComputedStyle(hub).backgroundColor)
          && getComputedStyle(hub).backdropFilter === 'none');
        const slots = [...palette.querySelectorAll('.radial-palette-slot')];
        check('radial palette expands a scan ring then pops sectors and flies icons out from the hub in a staggered sequence',
          Boolean(palette.querySelector('.radial-palette-scan'))
          && slots.every((slot) => slot.style.getPropertyValue('--fx') !== '' && slot.style.getPropertyValue('--fy') !== '')
          && (reduced || (getComputedStyle(palette.querySelector('.radial-palette-scan')).animationName === 'radial-scan'
            && getComputedStyle(sectors[0]).animationName === 'radial-sector-in'
            && (sectors.length < 2 || parseFloat(getComputedStyle(sectors[1]).animationDelay) > parseFloat(getComputedStyle(sectors[0]).animationDelay))
            && getComputedStyle(slots[0]).animationName === 'radial-slot-in')));
        const arcs = [...palette.querySelectorAll('[data-radial-arc]')];
        sectors[0].dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
        await wait(40);
        const laserLayer = palette.querySelector('[data-radial-laser]');
        const firstSectorActive = sectors[0].getAttribute('data-active') === 'true';
        const firstLaserActive = laserLayer?.getAttribute('data-active') === 'true' && Boolean(laserLayer?.querySelector('[data-radial-laser-beam]'));
        const hubActiveOnHover = hub.getAttribute('data-active') === 'true';
        if (sectors.length > 1) {
          sectors[1].dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
          await wait(40);
        }
        const rotatesOnSwitch = sectors.length < 2 || palette.querySelector('[data-radial-laser]')?.getAttribute('data-animate-rotate') === 'true';
        palette.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body }));
        await wait(20);
        check('radial palette paints per-CLI brand arcs and connects hovered sector to the center hub with a laser beam',
          arcs.length === sectors.length
          && firstSectorActive
          && firstLaserActive
          && hubActiveOnHover
          && rotatesOnSwitch);
        plusBtn.click(); await wait(10);
        const paletteGhost = document.querySelector('.radial-palette-exit[data-exit-ghost]');
        check('closing the radial palette collapses a ghost without replaying the entry animation',
          !document.querySelector('[data-cli-radial-palette]')
          && (reduced || (Boolean(paletteGhost) && paletteGhost.classList.contains('radial-palette-exit')
            && !paletteGhost.classList.contains('radial-palette-enter'))));
        await wait(320);
      }
      const taskButton = document.querySelector('[data-task-id="side-a"] button[data-keep-focus]');
      taskButton.focus();
      taskButton.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 100, clientY: 200 }));
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      const taskMenu = document.querySelector('[role="menu"]');
      const menuReceivedFocus = document.activeElement === taskMenu;
      // 扫描光线播完后停在菜单底边内侧，不得撑出溢出；菜单本身不显示滚动条
      await wait(520);
      check('task context menu shows no scrollbar and its content does not overflow after the unfold animation',
        Boolean(taskMenu) && taskMenu.scrollHeight <= taskMenu.clientHeight && taskMenu.offsetWidth - taskMenu.clientWidth - 2 <= 0
        && getComputedStyle(taskMenu).scrollbarWidth === 'none');
      taskMenu?.focus();
      taskMenu?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
      await wait(200);
      {
        // 隐藏窗口里过渡动画可能停在起点，这里只验证最终样式
        const noTransition = document.createElement('style');
        noTransition.textContent = '.ctx-menu-item, .cli-menu-neon-item { transition: none !important; }';
        document.head.appendChild(noTransition);
        const focused = document.activeElement;
        const bg = focused ? getComputedStyle(focused).backgroundColor : '';
        const ring = focused ? getComputedStyle(focused).boxShadow : '';
        const radius = focused ? getComputedStyle(focused).borderRadius : '';
        noTransition.remove();
        const channels = bg.slice(bg.indexOf('(') + 1, bg.lastIndexOf(')')).split(',').map(Number);
        const alpha = channels.length === 4 ? channels[3] : channels.length === 3 ? 1 : 0;
        check('task menu item hover/focus matches the submenu style: inset rounded block, accent tint and thin accent ring',
          Boolean(focused?.classList.contains('ctx-menu-item')) && alpha >= 0.12
          && ring.includes('0px 0px 0px 1px') && radius === '8px');
      }
      taskMenu?.focus();
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      check('Escape from expanded task menu restores focus to the task button', menuReceivedFocus && !document.querySelector('[role="menu"]') && document.activeElement === taskButton);

      document.querySelector('button[aria-label="折叠所有文件夹"]').click(); await wait(50);
      check('collapse-all button requests collapsing all folders', window.events.includes('toggle-all:false'));

      const sportsHeader = document.querySelectorAll('[data-folder-row]')[1].firstElementChild;
      sportsHeader.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 60, clientY: 160 })); await wait(80);
      const clearItem = [...document.querySelectorAll('[role="menuitem"]')].find(b => b.textContent.includes('清理已停止任务'));
      check('folder menu offers clearing stopped tasks when present', Boolean(clearItem));
      clearItem?.click(); await wait(50);
      check('clear stopped tasks passes the folder path', window.events.includes('clear-stopped:D:/sports'));

      const resizer = document.querySelector('#oneai-sidebar [role="separator"][aria-orientation="vertical"]');
      resizer?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, clientX: 320 }));
      window.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 350 }));
      window.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
      resizer?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
      await wait(50);
      check('sidebar resize handle updates width and double-click resets it', window.events.includes('resize:350') && window.events.includes('reset-width'));
      resizer?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, clientX: 320 }));
      window.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 1200 }));
      window.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
      await wait(50);
      {
        const cap = Math.min(550, Math.floor(window.innerWidth * 0.45));
        check('sidebar width is capped at 550px (or 45% of a narrower window) when dragged further',
          window.events.includes('resize:' + cap) && !window.events.some((e) => /^resize:d+$/.test(e) && Number(e.slice(7)) > cap) && resizer?.getAttribute('aria-valuemax') === '550');
      }

      window.drawSidebar(false, false, 340); await wait(50);
      check('custom sidebar width applies cleanly', document.getElementById('oneai-sidebar').getBoundingClientRect().width === 340);
      const sidebar = document.getElementById('oneai-sidebar');
      const keyboardResizer = sidebar.querySelector('[role="separator"]');
      const initialResizeCount = window.events.filter(e => e.startsWith('resize:')).length;
      keyboardResizer.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, clientX: 340 }));
      window.dispatchEvent(new MouseEvent('mousemove', { clientX: 300 }));
      const dragPreview = sidebar.getBoundingClientRect().width === 300;
      window.dispatchEvent(new Event('blur'));
      window.dispatchEvent(new MouseEvent('mousemove', { clientX: 320 }));
      window.dispatchEvent(new MouseEvent('mouseup'));
      check('sidebar resize blur cancels the preview and clears mouse listeners', dragPreview && sidebar.getBoundingClientRect().width === 340 && window.events.filter(e => e.startsWith('resize:')).length === initialResizeCount);
      keyboardResizer.focus();
      keyboardResizer.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
      check('sidebar resize handle is focusable and supports arrow keys', document.activeElement === keyboardResizer && keyboardResizer.tabIndex === 0 && window.events.includes('resize:324'));

      window.events = [];
      window.drawSidebar(true); await wait(80);
      const stripB = document.querySelector('button[data-task-id="side-b"]');
      const stripFolder = document.querySelector('[data-folder-strip]');
      const taskRect = stripB.getBoundingClientRect();
      const folderRect = stripFolder.getBoundingClientRect();
      const stripButtons = [...document.querySelectorAll('#oneai-sidebar [data-folder-strip], #oneai-sidebar [data-task-id]')];
      const stripGaps = stripButtons.slice(1).map((el, i) => el.getBoundingClientRect().top - stripButtons[i].getBoundingClientRect().bottom);
      check('collapsed task button is square and matches folder button size', Math.abs(taskRect.width - taskRect.height) < 1 && Math.abs(taskRect.width - folderRect.width) < 1 && Math.abs(taskRect.height - folderRect.height) < 1 && stripB.scrollWidth <= stripB.clientWidth);
      check('collapsed folder and CLI buttons share uniform vertical spacing', stripGaps.length >= 4 && stripGaps[0] >= 3 && stripGaps.every(g => Math.abs(g - stripGaps[0]) < 1));
      check('collapsed unread button still renders status dot and CLI icon', stripB.querySelectorAll('span').length >= 2 && Boolean(stripB.querySelector('svg')));
      stripB.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 20, clientY: 120 })); await wait(80);
      check('collapsed task button supports right-click context menu', Boolean(document.querySelector('[role="menu"]')));
      document.body.click(); await wait(50);
      stripB.dispatchEvent(new MouseEvent('auxclick', { bubbles: true, cancelable: true, button: 1 }));
      check('collapsed task button supports middle-click close', window.events.includes('close:side-b'));
      document.querySelector('button[aria-label="展开左侧导航栏"]').click();
      check('collapsed footer offers expand sidebar button', window.events.includes('toggle-collapse'));

      const originalDateNow = Date.now;
      try {
        Date.now = () => new Date(2026, 0, 5, 2).getTime();
        window.drawHomeGreeting(); await wait();
        check('greeting follows system time at night', document.querySelector('[data-home-greeting]')?.textContent === '晚上好，注意休息');
        window.clearRoot();
        Date.now = () => new Date(2026, 0, 5, 9).getTime();
        window.drawHomeGreeting(); await wait();
        check('greeting follows system time in the morning', document.querySelector('[data-home-greeting]')?.textContent === '上午好，元气满满');
      } finally {
        Date.now = originalDateNow;
        window.clearRoot();
      }
      return checks;
    })()\`));
    result.push(...await win.webContents.executeJavaScript(\`(async () => {
      const checks = [];
      const check = (name, ok) => checks.push({ name, ok });
      const wait = (ms = 150) => new Promise(r => setTimeout(r, ms));
      let reads = 0;
      window.electronAPI.readPreviewFile = async () => { reads++; return { kind: 'text', path: 'a.ts', size: 13, content: ['one', 'two', 'three'].join(String.fromCharCode(10)) }; };
      window.drawPreview(2, 1); await wait();
      const highlighted = () => [...document.querySelectorAll('pre div')].find(d => d.className.includes('bg-accent'));
      check('preview highlights the clicked line', reads === 1 && highlighted()?.textContent === 'two');
      check('preview text is selectable', getComputedStyle(document.querySelector('pre')).userSelect === 'text');
      {
        const pre = document.querySelector('pre');
        const before = document.documentElement.style.getPropertyValue('--code-font-size');
        document.documentElement.style.removeProperty('--code-font-size');
        const fallback = getComputedStyle(pre).fontSize;
        document.documentElement.style.setProperty('--code-font-size', '18px');
        const followed = getComputedStyle(pre).fontSize;
        if (before) document.documentElement.style.setProperty('--code-font-size', before); else document.documentElement.style.removeProperty('--code-font-size');
        check('preview code font follows the terminal font size and defaults to 15px', fallback === '15px' && followed === '18px');
      }
      window.drawPreview(2, 2); await wait();
      check('preview re-reads the file when clicked again', reads === 2);
      document.querySelector('button[aria-label="重新读取文件"]').click(); await wait();
      check('preview refresh button re-reads the file', reads === 3 && highlighted()?.textContent === 'two');
      const syntaxText = ['/* first', 'second */', 'const value = "<img src=x onerror=alert(1)>";', ''].join(String.fromCharCode(10));
      window.electronAPI.readPreviewFile = async () => ({ kind: 'text', path: 'sample.ts', content: syntaxText });
      window.drawPreview(2, 3); await wait();
      check('preview colors keywords and strings without creating HTML elements', document.querySelector('.hljs-keyword')?.textContent === 'const' && Boolean(document.querySelector('.hljs-string')) && !document.querySelector('pre img'));
      check('preview preserves multiline comment scope and target line', highlighted()?.textContent === 'second */' && Boolean(highlighted()?.querySelector('.hljs-comment')));
      check('preview preserves source and trailing line', [...document.querySelectorAll('pre > div')].map(d => d.textContent === ' ' ? '' : d.textContent).join(String.fromCharCode(10)) === syntaxText);
      const keywordColor = getComputedStyle(document.querySelector('.hljs-keyword')).color;
      const oldTheme = document.documentElement.dataset.theme;
      document.documentElement.dataset.theme = oldTheme === 'light' ? 'dark' : 'light';
      check('preview syntax colors follow theme changes', getComputedStyle(document.querySelector('.hljs-keyword')).color !== keywordColor);
      document.documentElement.dataset.theme = oldTheme;
      window.electronAPI.readPreviewFile = async () => ({ kind: 'text', path: 'sample.txt', content: syntaxText });
      window.drawPreview(2, 4); await wait();
      check('unknown preview languages remain plain text', !document.querySelector('pre span') && highlighted()?.textContent === 'second */');
      {
        // Ctrl+单击跳转到定义：悬停下划线、跳到函数与参数定义、成员访问不跳、Alt+← 返回、纯文本不启用
        const NL = String.fromCharCode(10);
        const code = ['function helper(value) {', '  return value * 2;', '}', '', 'const total = helper(3);', 'console.log(total.toFixed(1));'].join(NL);
        window.electronAPI.readPreviewFile = async () => ({ kind: 'text', path: 'jump.ts', content: code });
        window.drawPreview(undefined, 20); await wait();
        const lineEl = (n) => document.querySelector('[data-preview-line="' + n + '"]');
        const pointOf = (n, word) => {
          const el = lineEl(n); const at = el.textContent.indexOf(word);
          const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let offset = 0;
          for (let node = walker.nextNode(); node; node = walker.nextNode()) {
            if (at < offset + node.data.length) { const r = document.createRange(); r.setStart(node, at - offset + 1); r.setEnd(node, at - offset + 2); const b = r.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; }
            offset += node.data.length;
          }
          return null;
        };
        const mouse = (type, p, ctrl = true) => { const target = document.elementFromPoint(p.x, p.y); const ev = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: p.x, clientY: p.y, ctrlKey: ctrl, button: 0 }); target.dispatchEvent(ev); return ev.defaultPrevented; };
        const until = async (fn, ms = 1500) => { const end = Date.now() + ms; while (Date.now() < end) { if (fn()) return true; await wait(30); } return fn(); };
        const scroller = document.querySelector('pre').closest('.overflow-auto');
        mouse('mousemove', pointOf(5, 'helper'));
        check('ctrl+hover underlines a name that has a definition in the file', await until(() => CSS.highlights.has('preview-definition-link') && scroller.dataset.definitionHover === 'true'));
        const jumped = mouse('mousedown', pointOf(5, 'helper'));
        const sel = () => window.getSelection();
        check('ctrl+click jumps to the function definition and selects its name', jumped && sel().toString() === 'helper' && lineEl(1).contains(sel().anchorNode) && lineEl(1).classList.contains('preview-definition-flash') && !CSS.highlights.has('preview-definition-link'));
        check('ctrl+click on a parameter use jumps to the parameter', mouse('mousedown', pointOf(2, 'value')) && sel().toString() === 'value' && lineEl(1).contains(sel().anchorNode));
        check('ctrl+click on a member access or a plain click does not jump', !mouse('mousedown', pointOf(6, 'toFixed')) && !mouse('mousedown', pointOf(5, 'helper'), false) && sel().toString() === 'value');
        const aside = document.querySelector('aside');
        const back = () => { const ev = new KeyboardEvent('keydown', { key: 'ArrowLeft', altKey: true, bubbles: true, cancelable: true }); aside.dispatchEvent(ev); return ev.defaultPrevented; };
        check('Alt+Left steps back once per jump', back() && back() && !back());
        mouse('mousemove', pointOf(5, 'helper'), false);
        check('moving without Ctrl clears the underline', await until(() => !CSS.highlights.has('preview-definition-link') && !scroller.dataset.definitionHover));
        window.electronAPI.readPreviewFile = async () => ({ kind: 'text', path: 'jump.txt', content: code });
        window.drawPreview(undefined, 21); await wait();
        check('plain text files do not offer definition jumps', !mouse('mousedown', pointOf(5, 'helper')));

        // 跨文件：导入的名字打开对应文件并选中定义，Alt+← 回到原文件，找不到时给出提示
        const files = {
          'D:/x/main.ts': ["import { util } from './util';", '', 'util(1);', 'missing();', "import { gone } from './gone';", 'gone();'].join(NL),
          'D:/x/util.ts': ['// helpers', '', 'export function util(n) {', '  return n;', '}'].join(NL),
        };
        const located = [];
        window.electronAPI.readPreviewFile = async (_cwd, p) => ({ kind: 'text', path: p, content: files[p] ?? '' });
        window.electronAPI.locateDefinition = async (cwd, fromFile, req) => {
          located.push(cwd + '|' + fromFile + '|' + req.specifier + '|' + req.name);
          return req.name === 'util' ? { path: 'D:/x/util.ts', line: 2, start: 16, end: 20, sameFile: false } : null;
        };
        window.drawNavPreview('D:/x/main.ts'); await wait();
        mouse('mousemove', pointOf(3, 'util'));
        check('ctrl+hover underlines an imported name', await until(() => CSS.highlights.has('preview-definition-link')));
        mouse('mousedown', pointOf(3, 'util'));
        check('ctrl+click on an imported name asks the main process with the import path', await until(() => located[0] === 'D:/x|D:/x/main.ts|./util|util'));
        check('cross-file jump opens the target file at the definition and selects it', await until(() => window.events.includes('navigate:D:/x/util.ts:3') && lineEl(3)?.textContent.includes('export function util') && sel().toString() === 'util' && lineEl(3).contains(sel().anchorNode)));
        check('Alt+Left after a cross-file jump reopens the previous file', document.querySelector('aside') && (() => { const ev = new KeyboardEvent('keydown', { key: 'ArrowLeft', altKey: true, bubbles: true, cancelable: true }); document.querySelector('aside').dispatchEvent(ev); return ev.defaultPrevented; })() && await until(() => window.events.includes('navigate:D:/x/main.ts:undefined') && lineEl(3)?.textContent === 'util(1);'));
        mouse('mousedown', pointOf(6, 'gone'));
        check('an imported name whose file is not found falls back to its import line', await until(() => sel().toString() === 'gone' && lineEl(5).contains(sel().anchorNode)));
        check('names without a definition or import are not links', !mouse('mousedown', pointOf(4, 'missing')));
        files['D:/x/main.go'] = ['package main', '', 'func main() { helper() }'].join(NL);
        window.drawNavPreview('D:/x/main.go'); await wait();
        mouse('mousedown', pointOf(3, 'helper'));
        check('a same-package name that cannot be found shows a short notice', await until(() => document.querySelector('[data-definition-notice]')?.textContent === '当前项目里没有找到这个定义'));
        delete window.electronAPI.locateDefinition;
      }
      const mediumMultiLine = Array.from({ length: 7000 }, (_, i) => 'const value' + i + ' = ' + i + ';').join(String.fromCharCode(13, 10));
      window.electronAPI.readPreviewFile = async () => ({ kind: 'text', path: 'medium.mjs', content: mediumMultiLine });
      window.drawPreview(1, 5); await wait();
      check('multi-line code files over 100 KB still get syntax highlighting', mediumMultiLine.length > 100000 && document.querySelector('.hljs-keyword')?.textContent === 'const');
      window.electronAPI.readPreviewFile = async () => ({ kind: 'text', path: 'minified.ts', content: 'const value = 1;'.repeat(7000) });
      window.drawPreview(1, 6); await wait();
      check('minified preview skips syntax processing but retains text', !document.querySelector('pre span') && document.querySelector('pre').textContent === 'const value = 1;'.repeat(7000));
      const overMax = ('const value = 1;' + String.fromCharCode(10)).repeat(70000);
      window.electronAPI.readPreviewFile = async () => ({ kind: 'text', path: 'huge.ts', content: overMax });
      window.drawPreview(1, 7); await wait();
      check('over-1MB preview skips syntax processing but retains text', !document.querySelector('pre span') && [...document.querySelectorAll('pre > div')].map(d => d.textContent === ' ' ? '' : d.textContent).join(String.fromCharCode(10)) === overMax);
      // 1~10 MB 的文本（日志、数据、打包产物）只读预览：多行与压缩单行都要在合理时间内渲染出全部文字
      const bigMulti = ('2026-01-01 12:00:00 INFO request handled path=/api/v1/items status=200' + String.fromCharCode(10)).repeat(116000);
      window.electronAPI.readPreviewFile = async () => ({ kind: 'text', path: 'server.log', size: bigMulti.length, content: bigMulti });
      let renderStart = performance.now();
      window.drawPreview(1, 8);
      const bigMultiText = () => [...document.querySelectorAll('pre > div')].map(d => d.textContent === ' ' ? '' : d.textContent).join(String.fromCharCode(10));
      for (let i = 0; i < 200 && (document.querySelector('pre')?.textContent.length ?? 0) < bigMulti.length - 116000; i++) await wait(50);
      const bigMultiMs = Math.round(performance.now() - renderStart);
      window.events.push('big-multi-ms:' + bigMultiMs);
      check('an 8 MB multi-line text file renders every line within 3 s and keeps them in order (' + bigMultiMs + ' ms)', bigMulti.length > 8 * 1000 * 1000 && bigMultiText() === bigMulti && bigMultiMs < 3000);
      check('huge plain files render in chunks, with the target line still a real line element', document.querySelectorAll('[data-preview-chunk]').length > 100 && Boolean(document.querySelector('[data-preview-line="1"]')));
      const bigOneLine = 'var a=1;'.repeat(400000);
      window.electronAPI.readPreviewFile = async () => ({ kind: 'text', path: 'vendor.min.js', size: bigOneLine.length, content: bigOneLine });
      renderStart = performance.now();
      window.drawPreview(1, 9);
      for (let i = 0; i < 200 && document.querySelector('pre')?.textContent.length !== bigOneLine.length; i++) await wait(50);
      const bigOneLineMs = Math.round(performance.now() - renderStart);
      check('a 3 MB minified single-line file renders within 10 s (' + bigOneLineMs + ' ms)', document.querySelector('pre')?.textContent.length === bigOneLine.length && bigOneLineMs < 10000);
      const bigMd = '# title' + String.fromCharCode(10) + 'x'.repeat(2 * 1024 * 1024);
      window.electronAPI.readPreviewFile = async () => ({ kind: 'text', path: 'big.md', size: bigMd.length, content: bigMd });
      window.drawPreview(1, 11, true, 400, null, 'big.md'); await wait(150);
      check('text files over 1 MB are preview-only (no edit button)', Boolean(document.querySelector('pre')) && !document.querySelector('button[aria-label="编辑文件"]'));
      // 音频与视频：原生播放控件，加载元数据后显示时长与大小；解码失败给出提示而不是空白
      const wavBytes = (() => {
        const rate = 8000, samples = 4000, buf = new ArrayBuffer(44 + samples), v = new DataView(buf);
        const str = (o, t) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
        str(0, 'RIFF'); v.setUint32(4, 36 + samples, true); str(8, 'WAVE'); str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
        v.setUint32(24, rate, true); v.setUint32(28, rate, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); str(36, 'data'); v.setUint32(40, samples, true);
        for (let i = 0; i < samples; i++) v.setUint8(44 + i, 128);
        return new Uint8Array(buf);
      })();
      const wavUrl = URL.createObjectURL(new Blob([wavBytes], { type: 'audio/wav' }));
      window.electronAPI.readPreviewFile = async () => ({ kind: 'audio', path: 'voice.wav', size: wavBytes.length, url: wavUrl, mime: 'audio/wav' });
      window.drawPreview(1, 12, true, 400, null, 'voice.wav');
      for (let i = 0; i < 40 && !(document.querySelector('[data-media-facts]')?.textContent.includes('0:01')); i++) await wait(50);
      check('audio files preview with a player and show their duration', Boolean(document.querySelector('[data-media-preview="audio"] audio[controls]')) && document.querySelector('[data-media-facts]').textContent.includes('0:01') && !document.querySelector('pre'));
      window.electronAPI.readPreviewFile = async () => ({ kind: 'video', path: 'clip.mp4', size: 2048, url: 'blob:missing-video', mime: 'video/mp4' });
      window.drawPreview(1, 13, true, 400, null, 'clip.mp4');
      for (let i = 0; i < 40 && !document.querySelector('[data-media-failed]'); i++) await wait(50);
      check('a video that cannot be decoded shows a readable notice instead of a blank player', document.querySelector('[data-media-preview="video"][data-media-failed] [data-external-notice]')?.textContent.includes('无法播放此文件') && document.querySelector('[data-media-failed]').textContent.includes('视频播放器或剪辑软件'));
      // 发送选中内容到任务：源码行、编辑框、Markdown 渲染页三种选区，以及没有选区 / 没有任务的提示
      {
        const NL = String.fromCharCode(10);
        const feedback = () => document.querySelector('[data-preview-send-feedback]')?.textContent || '';
        const sendBtn = () => document.querySelector('[data-preview-send-selection]');
        window.electronAPI.readPreviewFile = async () => ({ kind: 'text', path: 'notes/a.txt', size: 30, content: ['alpha', 'beta line', 'gamma', 'delta'].join(NL) });
        window.drawPreview(1, 41, true, 400, null, 'notes/a.txt'); await wait();
        check('preview without a send handler shows no send-selection button', !sendBtn());
        window.drawSendPreview('notes/a.txt', 42); await wait();
        const range = document.createRange();
        range.setStart(document.querySelector('[data-preview-line="2"]').firstChild, 0);
        range.setEnd(document.querySelector('[data-preview-line="3"]').firstChild, 5);
        getSelection().removeAllRanges(); getSelection().addRange(range);
        sendBtn().dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
        sendBtn().click(); await wait(60);
        const first = window.sentPrompts[0];
        check('selected source lines are sent with path, line range and quoted text',
          window.sentPrompts.length === 1 && first.multiline === ['notes/a.txt:2-3'].map((ref) => String.fromCharCode(96) + ref + String.fromCharCode(96))[0] + NL + '> beta line' + NL + '> gamma' + NL
          && first.singleLine === 'notes/a.txt:2-3 "beta line gamma" ' && feedback() === '已发送到任务终端');
        getSelection().removeAllRanges();
        sendBtn().click(); await wait(60);
        check('sending with nothing selected asks the user to select first and sends nothing', window.sentPrompts.length === 1 && feedback() === '请先选中要发送的内容');
        document.querySelector('button[aria-label="编辑文件"]').click(); await wait(60);
        const ta = document.querySelector('textarea');
        ta.focus(); ta.setSelectionRange(0, 5);
        sendBtn().click(); await wait(60);
        check('selection inside the editor is sent with its line number', window.sentPrompts[1]?.singleLine === 'notes/a.txt:1 "alpha" ' && document.activeElement === ta);
        let acknowledge;
        window.drawSendPreview('notes/a.txt', 43, new Promise((resolve) => { acknowledge = resolve; })); await wait();
        range.setStart(document.querySelector('[data-preview-line="1"]').firstChild, 0);
        range.setEnd(document.querySelector('[data-preview-line="1"]').firstChild, 5);
        getSelection().removeAllRanges(); getSelection().addRange(range);
        sendBtn().click(); await wait(60);
        check('selection send does not show a success or failure while the write is pending', !feedback());
        acknowledge(false); await wait(60);
        check('sending without a running task reports that the terminal did not accept the input', feedback() === '终端未接收内容，请检查任务是否正在运行。');
        getSelection().removeAllRanges();
        const mdText = ['# 标题', '', '第一段正文，讲一件事。', '', '第二段正文，讲另一件事。'].join(NL);
        window.electronAPI.readPreviewFile = async () => ({ kind: 'text', path: 'docs/post.md', size: mdText.length, content: mdText });
        window.drawSendPreview('docs/post.md', 44); await wait(200);
        const frame = document.querySelector('iframe[data-markdown-preview]');
        for (let i = 0; i < 20 && !frame.contentDocument?.querySelectorAll('p')[1]; i++) await wait(50);
        frame.contentWindow.getSelection().selectAllChildren(frame.contentDocument.querySelectorAll('p')[1]);
        sendBtn().click(); await wait(60);
        check('text selected in the rendered Markdown page is located back to its source line',
          window.sentPrompts[0]?.singleLine === 'docs/post.md:5 "第二段正文，讲另一件事。" ');
      }
      // 字幕联动：同名 .srt 自动加载，列表点击跳转并高亮，发送时间点带当前字幕；视频暂停在开头时叠加第一句
      {
        const NL = String.fromCharCode(10);
        const srt = ['1', '00:00:00,000 --> 00:00:00,500', '第一句', '', '2', '00:00:00,500 --> 00:00:01,000', '第二句', ''].join(NL);
        const reads = [];
        const srtOptions = [];
        window.electronAPI.readPreviewFile = async (_cwd, p, options) => {
          reads.push(p);
          if (p.endsWith('.srt')) srtOptions.push(options);
          if (p === 'voice.wav') return { kind: 'audio', path: 'voice.wav', size: wavBytes.length, url: wavUrl, mime: 'audio/wav' };
          if (p === 'voice.srt') return { kind: 'text', path: 'voice.srt', size: srt.length, content: srt };
          return { kind: 'error', path: p, message: 'missing' };
        };
        window.drawSendPreview('voice.wav', 45);
        for (let i = 0; i < 40 && !document.querySelector('[data-subtitle-cues]'); i++) await wait(50);
        const cueRows = [...document.querySelectorAll('[data-cue-index]')];
        check('a same-name .srt next to the media file is loaded (without Git change markers) and listed with timestamps',
          reads.includes('voice.srt') && srtOptions.length > 0 && srtOptions.every((o) => o?.gitChanges === false) && cueRows.length === 2 && cueRows[1].textContent.includes('00:00.5') && cueRows[1].textContent.includes('第二句'));
        const audio = document.querySelector('[data-media-preview="audio"] audio');
        for (let i = 0; i < 40 && !(audio.duration > 0); i++) await wait(50);
        cueRows[1].click(); await wait(120);
        check('clicking a subtitle line seeks to its start and highlights it',
          Math.abs(audio.currentTime - 0.5) < 0.05 && cueRows[1].getAttribute('aria-current') === 'true' && cueRows[0].getAttribute('aria-current') === null);
        document.querySelector('[data-media-send-time]').click(); await wait(60);
        check('sending the timestamp includes the file, time and current subtitle',
          window.sentPrompts[0]?.singleLine === 'voice.wav @ 00:00.5 "第二句" ' && document.querySelector('[data-media-send-time]').textContent === '已发送' && audio.paused);
        window.electronAPI.readPreviewFile = async (_cwd, p) => p === 'plain.wav' ? { kind: 'audio', path: 'plain.wav', size: wavBytes.length, url: wavUrl, mime: 'audio/wav' } : { kind: 'error', path: p };
        window.drawSendPreview('plain.wav', 46); await wait(300);
        check('media without a subtitle file shows no subtitle list', Boolean(document.querySelector('[data-media-preview="audio"]')) && !document.querySelector('[data-subtitle-cues]'));
        const canvas = Object.assign(document.createElement('canvas'), { width: 64, height: 36 });
        const ctx = canvas.getContext('2d');
        const recorder = new MediaRecorder(canvas.captureStream(10), { mimeType: 'video/webm' });
        const chunks = [];
        recorder.ondataavailable = (e) => chunks.push(e.data);
        const stopped = new Promise((r) => { recorder.onstop = r; });
        recorder.start();
        for (let i = 0; i < 6; i++) { ctx.fillStyle = i % 2 ? '#c33' : '#33c'; ctx.fillRect(0, 0, 64, 36); await wait(80); }
        recorder.stop(); await stopped;
        const videoUrl = URL.createObjectURL(new Blob(chunks, { type: 'video/webm' }));
        window.p1FallbackVideo = videoUrl;
        window.electronAPI.readPreviewFile = async (_cwd, p) => p === 'clip.webm' ? { kind: 'video', path: 'clip.webm', size: 100, url: videoUrl, mime: 'video/webm' }
          : p === 'clip.srt' ? { kind: 'text', path: 'clip.srt', size: srt.length, content: srt } : { kind: 'error', path: p };
        window.drawSendPreview('clip.webm', 47);
        for (let i = 0; i < 40 && !document.querySelector('[data-subtitle-overlay]'); i++) await wait(50);
        const overlay = document.querySelector('[data-subtitle-overlay]');
        check('a paused video shows the subtitle at the current time over the picture without blocking clicks',
          overlay?.textContent === '第一句' && getComputedStyle(overlay).pointerEvents === 'none' && Boolean(overlay.closest('.media-preview-stage')));
        getSelection().removeAllRanges();
      }
      // 中文排版检查：列出问题、点击定位到编辑框选区、一键修复只写入草稿不保存，Markdown 列表标记不被改动
      {
        const NL = String.fromCharCode(10);
        const saves = [];
        window.electronAPI.savePreviewFile = async (...args) => { saves.push(args); return { ok: true }; };
        const typoText = ['用Claude写作, 很好', '- 「引用」'].join(NL);
        window.electronAPI.readPreviewFile = async () => ({ kind: 'text', path: 'docs/t.md', size: typoText.length, content: typoText });
        window.drawSendPreview('docs/t.md', 48); await wait();
        document.querySelector('[data-typography-toggle]').click(); await wait(60);
        const summary = () => document.querySelector('[data-typography-summary]')?.textContent;
        const issueRows = [...document.querySelectorAll('[data-typography-issue]')];
        check('typography check lists spacing and punctuation issues with line numbers',
          summary() === '发现 3 处排版问题' && issueRows.map((r) => r.dataset.typographyIssue).join(',') === 'cjk-latin-space,cjk-latin-space,fullwidth-punct' && issueRows[2].textContent.includes('第 1 行'));
        issueRows[2].click(); await wait(80);
        const ta = document.querySelector('textarea');
        check('clicking an issue opens the editor with that text selected', Boolean(ta) && ta.value.slice(ta.selectionStart, ta.selectionEnd) === ', ' && document.activeElement === ta);
        document.querySelector('[data-typography-fix-all]').click(); await wait(80);
        check('fix all rewrites the draft, keeps list markers, and does not save by itself',
          document.querySelector('textarea').value === ['用 Claude 写作，很好', '- 「引用」'].join(NL) && summary() === '没有发现排版问题' && saves.length === 0 && document.body.textContent.includes('有未保存的修改'));
        window.electronAPI.readPreviewFile = async () => ({ kind: 'text', path: 'src/a.ts', size: 3, content: 'a()' });
        window.drawSendPreview('src/a.ts', 49); await wait();
        check('code files offer source editing without the typography check',
          Boolean(document.querySelector('[aria-label="编辑文件"]')) && !document.querySelector('[data-typography-toggle]'));
      }
      // 压缩包：只有一个顶层文件夹时自动展开它，文件夹可折叠，筛选只渲染匹配项
      const archiveEntries = [
        { path: 'pkg', isDir: true, size: 0 },
        { path: 'pkg/src', isDir: true, size: 0 },
        { path: 'pkg/src/index.ts', isDir: false, size: 2048, compressedSize: 512 },
        { path: 'pkg/README.md', isDir: false, size: 1024, compressedSize: 512 },
        { path: 'pkg/docs/guide.md', isDir: false, size: 4096, compressedSize: 1024 },
      ];
      window.electronAPI.readPreviewFile = async () => ({ kind: 'archive', path: 'pkg.zip', size: 4000, archive: { format: 'zip', entries: archiveEntries, total: 5, truncated: false, encrypted: true } });
      window.drawPreview(1, 14, true, 400, null, 'pkg.zip'); await wait(150);
      const archiveRow = (p) => document.querySelector('[data-archive-entry="' + p + '"]');
      check('archive preview shows format, counts, uncompressed size, ratio and the encrypted badge',
        ['ZIP', '3 个文件', '3 个文件夹', '解压后 7.0 KB', '压缩率 71%', '已加密'].every((text) => document.querySelector('[data-archive-facts]')?.textContent.includes(text)));
      check('a single top-level folder is expanded and its subfolders stay collapsed',
        Boolean(archiveRow('pkg/README.md')) && Boolean(archiveRow('pkg/docs')) && !archiveRow('pkg/docs/guide.md') && archiveRow('pkg').getAttribute('aria-expanded') === 'true');
      check('archive folders come first and show their total size', archiveRow('pkg').nextElementSibling.getAttribute('data-archive-entry') === 'pkg/docs' && archiveRow('pkg/docs').textContent.includes('4.0 KB'));
      archiveRow('pkg/docs').click(); await wait(60);
      check('clicking an archive folder expands it', Boolean(archiveRow('pkg/docs/guide.md')));
      const archiveFilter = document.querySelector('input[aria-label="筛选压缩包内的文件"]');
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(archiveFilter, 'index');
      archiveFilter.dispatchEvent(new Event('input', { bubbles: true })); await wait(120);
      check('filtering an archive lists only matching paths with the keyword highlighted',
        document.querySelectorAll('[data-archive-entry]').length === 1 && archiveRow('pkg/src/index.ts')?.querySelector('mark')?.textContent === 'index');
      window.electronAPI.readPreviewFile = async () => ({ kind: 'archive', path: 'bad.rar', size: 10, archive: { format: 'rar', entries: [], total: 0, truncated: false, encrypted: false, error: 'Unrecognized archive format' } });
      window.drawPreview(1, 15, true, 400, null, 'bad.rar'); await wait(150);
      check('an unreadable archive shows the reason inside the preview', document.querySelector('[data-archive-error] [role="alert"]')?.textContent.includes('Unrecognized archive format'));
      // 渲染异常只影响预览区：错误边界给出提示，面板其余部分照常可用
      const errorsBeforeBoundary = window.uncaughtErrors.length;
      window.electronAPI.readPreviewFile = async () => ({ kind: 'archive', path: 'weird.zip', size: 10, archive: null });
      window.drawPreview(1, 16, true, 400, null, 'weird.zip'); await wait(150);
      check('a preview that throws while rendering is contained by the error boundary', Boolean(document.querySelector('[data-preview-render-error]')) && Boolean(document.querySelector('button[aria-label="关闭预览"]')));
      // React 开发模式会把错误边界已捕获的异常再报一次 window error：这是本条测试故意制造的，不计入全局「零未捕获错误」
      window.uncaughtErrors.splice(errorsBeforeBoundary);
      // HTML：默认显示沙箱页面，可切换到源码；页面模式不显示搜索与缩略图
      window.electronAPI.readPreviewFile = async () => ({ kind: 'text', path: 'site/index.html', size: 40, content: '<h1>hello</h1>', pageUrl: 'about:blank' });
      window.drawPreview(1, 17, true, 400, null, 'site/index.html'); await wait(150);
      const pageFrame = document.querySelector('iframe[data-html-preview]');
      const sandboxTokens = (pageFrame?.getAttribute('sandbox') || '').split(' ');
      check('HTML files open as a sandboxed page without same-origin, top navigation or popups',
        Boolean(pageFrame) && sandboxTokens.includes('allow-scripts') && !sandboxTokens.includes('allow-same-origin') && !sandboxTokens.some((token) => token.startsWith('allow-top-navigation') || token.startsWith('allow-popups'))
        && !document.querySelector('button[aria-label="在文件中搜索"]'));
      document.querySelector('[data-view-mode="source"]').click(); await wait(100);
      check('switching an HTML preview to source removes the page and shows the code with search', !document.querySelector('iframe[data-html-preview]') && document.querySelector('pre')?.textContent.includes('<h1>hello</h1>') && Boolean(document.querySelector('button[aria-label="在文件中搜索"]')));
      document.querySelector('[data-view-mode="rendered"]').click(); await wait(100);
      check('switching back to page mode restores the sandboxed page', Boolean(document.querySelector('iframe[data-html-preview]')));
      let htmlSave;
      window.electronAPI.savePreviewFile = async (_cwd, file, content, original) => {
        htmlSave = { file, content, original };
        return { ok: true };
      };
      document.querySelector('[aria-label="编辑文件"]').click(); await wait();
      const htmlEditor = document.querySelector('textarea[aria-label="编辑文件内容"]');
      check('editing HTML from page mode focuses the source editor and removes the frame',
        htmlEditor && htmlEditor.value === '<h1>hello</h1>' && document.activeElement === htmlEditor && !document.querySelector('iframe[data-html-preview]'));
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(htmlEditor, '<h1>edited</h1>');
      htmlEditor.dispatchEvent(new Event('input', { bubbles: true })); await wait();
      htmlEditor.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true, cancelable: true })); await wait();
      check('Ctrl+S saves HTML source against the original and clears the dirty state',
        htmlSave?.file === 'site/index.html' && htmlSave.content === '<h1>edited</h1>' && htmlSave.original === '<h1>hello</h1>'
        && document.querySelector('[aria-label="保存文件"]').disabled);
      document.querySelector('[aria-label="编辑文件"]').click(); await wait();
      check('leaving HTML edit mode restores the page',
        Boolean(document.querySelector('iframe[data-html-preview]')));
      document.querySelector('[data-view-mode="source"]').click(); await wait();
      check('HTML source shows the newly saved content', document.querySelector('pre')?.textContent.includes('<h1>edited</h1>'));
      document.querySelector('[data-view-mode="rendered"]').click(); await wait();
      // Markdown：默认渲染，相对图片换成项目地址，外链新窗口打开，项目内链接不导航，页面不允许脚本
      const nl = String.fromCharCode(10);
      const codeLines = ['/* <one> & two', '    ' + 'long'.repeat(36) + ' */', '', 'const x = 1;'];
      const mdSource = ['# 标题 One', '', '![图](img/a.png) [外链](https://example.com) [本地](other.md) [跳转](#标题-one)', '', '<script>window.parent.hacked = 1</script>', '', '~~~ts', ...codeLines, '~~~', '', '~~~bash', 'npm run build', '~~~', '', '~~~', 'a', 'b', '~~~', '', '~~~', '~~~'].join(nl);
      window.electronAPI.readPreviewFile = async () => ({ kind: 'text', path: 'docs/guide.md', size: mdSource.length, content: mdSource, pageUrl: 'oneai-html://tok/docs/guide.md' });
      window.drawPreview(1, 18, true, 400, null, 'docs/guide.md'); await wait(150);
      const mdFrame = document.querySelector('iframe[data-markdown-preview]');
      const mdDoc = new DOMParser().parseFromString(mdFrame?.getAttribute('srcdoc') || '', 'text/html');
      const mdSandbox = (mdFrame?.getAttribute('sandbox') || '').split(' ');
      check('Markdown renders by default in a sandbox that allows no scripts',
        Boolean(mdFrame) && !mdSandbox.includes('allow-scripts') && mdSandbox.includes('allow-same-origin') && !mdSandbox.some((token) => token.startsWith('allow-top-navigation')) && !window.hacked && !mdFrame.contentWindow?.hacked && !document.querySelector('button[aria-label="在文件中搜索"]'));
      check('Markdown images resolve against the file location and headings get anchor ids',
        mdDoc.querySelector('img')?.getAttribute('src') === 'oneai-html://tok/docs/img/a.png' && mdDoc.querySelector('h1')?.id === '标题-one');
      const mdLinks = [...mdDoc.querySelectorAll('a')];
      check('external Markdown links open in a new window, in-page anchors stay, project links do not navigate',
        mdLinks[0]?.getAttribute('target') === '_blank' && !mdLinks[1]?.hasAttribute('href') && decodeURIComponent(mdLinks[2]?.getAttribute('href') || '') === '#标题-one');
      check('Markdown code blocks are syntax highlighted', Boolean(mdDoc.querySelector('pre code .hljs-keyword')));
      check('a Markdown file with a single heading gets no outline', !mdDoc.querySelector('[data-markdown-outline]'));
      {
        const [multi, single, plain, empty] = mdFrame.contentDocument.querySelectorAll('.md-code');
        const wrap = multi.querySelector('[aria-pressed]');
        const copy = multi.querySelector('button:last-child');
        const pre = multi.querySelector('pre');
        const markers = [...pre.querySelectorAll('[data-md-line]')];
        check('Markdown text and controls use the workspace sans font and code has the same Chinese fallback',
          [mdFrame.contentDocument.body, copy, wrap].every(el => getComputedStyle(el).fontFamily.startsWith('"Microsoft YaHei"'))
          && getComputedStyle(pre.querySelector('code')).fontFamily.includes('Microsoft YaHei'));
        check('Markdown toolbar shows language, logical line count and aligned numbers across wrapped comments and blank lines',
          multi.querySelector('.md-code-lang').textContent === 'ts' && multi.textContent.includes('4 行')
          && markers.map(el => el.dataset.mdLine).join() === '1,2,3,4'
          && markers[2].offsetTop - markers[1].offsetTop > markers[1].offsetTop - markers[0].offsetTop
          && pre.scrollWidth === pre.clientWidth && plain.querySelector('.md-code-lang').textContent === '纯文本');
        wrap.click();
        check('turning off wrap scrolls only that code block horizontally',
          pre.scrollWidth > pre.clientWidth && wrap.getAttribute('aria-pressed') === 'false'
          && plain.querySelector('[aria-pressed]').getAttribute('aria-pressed') === 'true');
        wrap.click();
        check('restoring wrap fits the preview', pre.scrollWidth === pre.clientWidth && wrap.getAttribute('aria-pressed') === 'true');
        check('a single command has only Copy and an empty block cannot clear the clipboard',
          single.querySelectorAll('button').length === 1 && !single.querySelector('[data-md-line]') && empty.querySelector('button').disabled);
        const originalWrite = window.electronAPI.writeClipboardText;
        const writes = [];
        try {
          window.electronAPI.writeClipboardText = async text => { writes.push(text); return true; };
          copy.click(); single.querySelector('button').click(); await wait(20);
          check('copy preserves indentation, blank lines and special characters without UI text or extra newlines',
            writes.length === 2 && writes[0] === codeLines.join(nl) && writes[1] === 'npm run build' && copy.textContent === '已复制');
          window.electronAPI.writeClipboardText = async () => { throw new Error('clipboard unavailable'); };
          copy.click(); await wait(20);
          check('clipboard errors are shown on the affected block', copy.textContent === '复制失败' && single.querySelector('button').textContent === '已复制');
        } finally { window.electronAPI.writeClipboardText = originalWrite; }
        await wait(1750);
        check('both copy notices reset with scripts disabled in the Markdown sandbox',
          copy.textContent === '复制' && single.querySelector('button').textContent === '复制');
        const toggle = document.querySelector('[data-view-mode-toggle="markdown"]');
        const header = toggle.closest('header');
        const panel = header.parentElement;
        const oldWidth = panel.style.width;
        for (const width of [280, 400, 960]) {
          panel.style.width = width + 'px';
          const rect = toggle.getBoundingClientRect();
          const bar = header.getBoundingClientRect();
          const actions = header.querySelector('.md-preview-actions').getBoundingClientRect();
          check('Markdown mode switch is large, centered and clear of actions at ' + width + 'px',
            Math.abs(rect.left + rect.right - bar.left - bar.right) < 2 && toggle.firstElementChild.offsetHeight >= 30
            && (actions.left >= rect.right || actions.top >= rect.bottom) && header.scrollWidth <= header.clientWidth);
        }
        panel.style.width = oldWidth;
      }
      document.querySelector('[data-view-mode="source"]').click(); await wait(100);
      check('switching Markdown to source shows the raw text with search', !document.querySelector('iframe[data-markdown-preview]') && document.querySelector('pre')?.textContent.includes('# 标题 One') && Boolean(document.querySelector('button[aria-label="在文件中搜索"]')));
      document.querySelector('[data-view-mode="rendered"]').click(); await wait(60);
      // Markdown 大纲：两个以上标题时在正文右侧生成，按最高一级缩进，每项是页内锚点
      const outlineSource = ['## 概览', '', 'a', '', '### 细节 <b>&</b>', '', 'b', '', '## 结论', '', 'c', '', '##### 太深'].join(nl);
      window.electronAPI.readPreviewFile = async () => ({ kind: 'text', path: 'docs/outline.md', size: outlineSource.length, content: outlineSource, pageUrl: 'oneai-html://tok/docs/outline.md' });
      window.drawPreview(1, 18, true, 400, null, 'docs/outline.md'); await wait(150);
      const outlineDoc = new DOMParser().parseFromString(document.querySelector('iframe[data-markdown-preview]')?.getAttribute('srcdoc') || '', 'text/html');
      const outlineLinks = [...outlineDoc.querySelectorAll('[data-markdown-outline] a')];
      check('Markdown with several headings shows a right-side outline of h1-h4 linking to each heading',
        Boolean(outlineDoc.querySelector('.md-layout > article.md-body + nav[data-markdown-outline]'))
        && outlineLinks.map((a) => a.textContent).join('|') === '概览|细节 &|结论'
        && outlineLinks.map((a) => a.dataset.level).join('|') === '1|2|1'
        && outlineLinks.every((a) => outlineDoc.getElementById(a.getAttribute('href').slice(1)))
        && !outlineDoc.querySelector('[data-markdown-outline] b'));
      check('Markdown pages use about:srcdoc as base so outline anchors jump within the page, and code blocks wrap long lines',
        outlineDoc.querySelector('head base')?.getAttribute('href') === 'about:srcdoc'
        && /pre, pre code \{ white-space: pre-wrap;/.test(outlineDoc.querySelector('style')?.textContent || ''));
      // 大纲跟随滚动：外层读取同源 iframe 的滚动位置，高亮当前章节
      const filler = Array.from({ length: 40 }, (_, i) => '段落 ' + i).join(nl + nl);
      const spySource = ['## 第一章', '', filler, '', '## 第二章', '', filler, '', '## 第三章', '', filler].join(nl);
      window.electronAPI.readPreviewFile = async () => ({ kind: 'text', path: 'docs/spy.md', size: spySource.length, content: spySource, pageUrl: 'oneai-html://tok/docs/spy.md' });
      window.drawPreview(1, 18, true, 900, null, 'docs/spy.md'); await wait(400);
      const spyFrame = document.querySelector('iframe[data-markdown-preview]');
      const spyDoc = spyFrame?.contentDocument;
      const activeText = () => [...(spyDoc?.querySelectorAll('[data-markdown-outline] a[data-active]') || [])].map((a) => a.textContent).join('|');
      const firstActive = activeText();
      // 隐藏的测试窗口不会自动派发 scroll 事件，滚动后手动派发
      const spyScroll = async (top) => { spyFrame?.contentWindow?.scrollTo(0, top); spyFrame?.contentWindow?.dispatchEvent(new Event('scroll')); await wait(120); };
      await spyScroll((spyDoc?.getElementById('第二章')?.offsetTop || 0) + 10);
      const secondActive = activeText();
      const secondCurrent = spyDoc?.querySelector('[data-markdown-outline] a[aria-current="location"]')?.textContent;
      await spyScroll(spyDoc?.documentElement.scrollHeight || 0);
      const lastActive = activeText();
      check('Markdown outline highlights the section currently scrolled to',
        firstActive === '第一章' && secondActive === '第二章' && secondCurrent === '第二章' && lastActive === '第三章');
      // CSV：RFC 4180 引号、表头固定；十万行级别只挂载可见行
      const csv = ['name,note,qty', 'a,"has, comma",1', 'b,"two' + nl + 'lines",2', 'c,"say ""hi""",3'].join(nl);
      window.electronAPI.readPreviewFile = async () => ({ kind: 'text', path: 'data.csv', size: csv.length, content: csv });
      window.drawPreview(1, 19, true, 600, null, 'data.csv'); await wait(150);
      const cellsOf = (row) => [...(document.querySelector('[data-table-row="' + row + '"]')?.querySelectorAll('.data-table-cell') || [])].map((cell) => cell.textContent);
      check('CSV files open as a table with the first row as a fixed header',
        Boolean(document.querySelector('[data-csv-preview] [data-table-header]')) && document.querySelector('[data-table-header]').textContent.includes('qty') && document.querySelector('[data-table-rows]')?.getAttribute('data-table-rows') === '3');
      check('quoted CSV cells keep commas, line breaks and escaped quotes', cellsOf(2)[1] === 'has, comma' && cellsOf(3)[1] === 'two' + nl + 'lines' && cellsOf(4)[1] === 'say "hi"');
      const bigCsv = ['id,value'].concat(Array.from({ length: 60000 }, (_, i) => i + ',' + 'v' + i)).join(nl);
      window.electronAPI.readPreviewFile = async () => ({ kind: 'text', path: 'big.csv', size: bigCsv.length, content: bigCsv });
      const csvStart = performance.now();
      window.drawPreview(1, 20, true, 600, null, 'big.csv');
      for (let i = 0; i < 60 && document.querySelector('[data-table-rows]')?.getAttribute('data-table-rows') !== '60000'; i++) await wait(50);
      const csvMs = Math.round(performance.now() - csvStart);
      check('a 60,000-row CSV opens within 2 s and mounts only the visible rows (' + csvMs + ' ms, ' + document.querySelectorAll('[data-table-row]').length + ' rows)',
        document.querySelector('[data-table-rows]')?.getAttribute('data-table-rows') === '60000' && document.querySelectorAll('[data-table-row]').length < 120 && csvMs < 2000);
      const tableScroller = document.querySelector('[data-csv-preview] .data-table');
      tableScroller.scrollTop = 26 * 30000; tableScroller.dispatchEvent(new Event('scroll')); await wait(150);
      const mountedRows = [...document.querySelectorAll('[data-csv-preview] [data-table-row]')].map((row) => Number(row.getAttribute('data-table-row')));
      check('scrolling the table renders the rows at the new position (scrollTop ' + Math.round(tableScroller.scrollTop) + ', rows ' + mountedRows[0] + '-' + mountedRows.at(-1) + ')', mountedRows.includes(30001));
      // PDF：交给内置 PDF 查看器（不加沙箱，否则查看器插件无法运行）
      window.electronAPI.readPreviewFile = async () => ({ kind: 'pdf', path: 'paper.pdf', size: 2048, url: 'about:blank' });
      window.drawPreview(1, 21, true, 600, null, 'paper.pdf'); await wait(120);
      check('PDF files open in the built-in viewer frame', Boolean(document.querySelector('iframe[data-pdf-preview]')) && !document.querySelector('iframe[data-pdf-preview]').hasAttribute('sandbox'));
      // Excel：工作表标签按需读取；只显示部分行时提示用 Excel / WPS 打开并提供按钮
      const openedExternally = [];
      window.electronAPI.openPreviewExternally = async (cwd, file) => { openedExternally.push(file); return true; };
      const sheetImageReads = [];
      const samplePng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFElEQVR42mP8z8BQz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC';
      window.electronAPI.readPreviewDeckImage = async (cwd, file, entry) => { sheetImageReads.push(entry); return samplePng; };
      window.electronAPI.readPreviewSheet = async (cwd, file, index) => ({ sheets: ['销售', '汇总'], active: index, data: { rows: [['总计', '12345.678']], truncatedRows: false, truncatedCols: false } });
      window.electronAPI.readPreviewFile = async () => ({
        kind: 'sheet',
        path: 'book.xlsx',
        size: 4096,
        workbook: {
          sheets: ['销售', '汇总'],
          active: 0,
          data: {
            rows: [['日期', '数量', '图片'], ['2026-01-02', '1', '主图']],
            images: [
              { row: 1, col: 2, entry: 'xl/media/item1.png', kind: 'cell', name: '商品图' },
              { entry: 'xl/media/logo.png', kind: 'floating', name: 'Logo' },
            ],
            totalRows: 1500,
            truncatedRows: true,
            truncatedCols: false,
          },
        },
      });
      window.drawPreview(1, 22, true, 600, null, 'book.xlsx'); await wait(150);
      for (let i = 0; i < 30 && document.querySelectorAll('[data-sheet-thumb="loaded"]').length < 2; i++) await wait(50);
      check('xlsx files show the first sheet as a table with sheet tabs', document.querySelector('[data-sheet-preview] [data-table-header]')?.textContent.includes('数量') && document.querySelectorAll('[data-sheet-tab]').length === 2);
      check('xlsx images render cell thumbnails and floating image strip on demand',
        document.querySelectorAll('[data-sheet-thumb="loaded"]').length === 2
        && Boolean(document.querySelector('[data-sheet-floating-strip]'))
        && sheetImageReads.includes('xl/media/item1.png')
        && sheetImageReads.includes('xl/media/logo.png'));
      document.querySelector('[data-table-row="2"] [data-sheet-thumb]')?.click(); await wait(80);
      check('clicking a sheet thumbnail opens the full-size image lightbox with navigation',
        Boolean(document.querySelector('[data-sheet-lightbox] [data-sheet-lightbox-img]'))
        && document.querySelector('[data-sheet-lightbox-counter]')?.textContent?.trim() === '1 / 2');
      document.querySelector('[data-sheet-lightbox-next]')?.click(); await wait(60);
      check('lightbox next button switches to the next sheet image',
        document.querySelector('[data-sheet-lightbox-counter]')?.textContent?.trim() === '2 / 2');
      document.querySelector('[data-sheet-lightbox-close]')?.click(); await wait(60);
      check('lightbox closes cleanly', !document.querySelector('[data-sheet-lightbox]'));
      check('a partially shown sheet suggests Excel or WPS and offers to open it',
        document.querySelector('[data-external-notice]')?.textContent.includes('只显示前 2 行（共约 1500 行）') && document.querySelector('[data-external-notice]').textContent.includes('Excel 或 WPS 表格'));
      document.querySelector('[data-open-external]').click(); await wait(60);
      check('the open button hands the file to the default app', openedExternally[0] === 'book.xlsx');
      document.querySelector('[data-sheet-tab="1"]').click(); await wait(120);
      check('switching sheet tabs loads that sheet', document.querySelector('[data-sheet-tab="1"]').getAttribute('aria-selected') === 'true' && document.querySelector('[data-table-header]')?.textContent.includes('12345.678'));
      // PPT：逐页文字，图片滚动到附近才读取
      const deckImageReads = [];
      window.electronAPI.readPreviewDeckImage = async (cwd, file, entry) => { deckImageReads.push(entry); return 'data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw=='; };
      window.electronAPI.readPreviewFile = async () => ({ kind: 'slides', path: 'deck.pptx', size: 4096, deck: { total: 2, truncated: false, aspect: 16 / 9, slides: [
        { index: 1, title: '季度汇报', lines: ['青色团队'], images: [] },
        { index: 2, title: '图片页', lines: [], images: ['ppt/media/image1.png'] },
      ] } });
      window.drawPreview(1, 23, true, 600, null, 'deck.pptx');
      for (let i = 0; i < 40 && !document.querySelector('[data-slide-image="loaded"]'); i++) await wait(50);
      check('pptx files list each slide with its title and text', document.querySelector('[data-slide="1"]')?.textContent.includes('季度汇报') && document.querySelector('[data-slide="1"]').textContent.includes('青色团队'));
      check('slide images load on demand from the package', deckImageReads[0] === 'ppt/media/image1.png' && Boolean(document.querySelector('[data-slide="2"] [data-slide-image="loaded"] img')));
      check('the slide preview explains that layout is not included and offers PowerPoint or WPS', document.querySelector('[data-deck-preview] [data-external-notice]')?.textContent.includes('PowerPoint 或 WPS 演示'));
      // PPT 排版渲染：有 elements 时按页面坐标绘制，坐标与字号随画布宽度等比换算
      deckImageReads.length = 0;
      window.electronAPI.readPreviewFile = async () => ({ kind: 'slides', path: 'layout.pptx', size: 4096, deck: { total: 2, truncated: false, aspect: 16 / 9, slides: [
        { index: 1, title: '版式页', lines: ['问 · 天空'], images: ['ppt/slides/media/image61.png'], background: { fill: '#F4F8FC' }, elements: [
          { kind: 'shape', x: 0, y: 0, w: 1, h: 0.0594, geometry: 'rect', fill: '#0E3F8C' },
          { kind: 'shape', x: 0.5, y: 0.1, w: 0.4, h: 0.12, geometry: 'roundRect', radius: 0.01, gradient: { angle: 135, stops: [{ pos: 0, color: '#FFFFFF' }, { pos: 1, color: '#E9F1FB' }] },
            line: { color: '#B9CFED', width: 0.001 },
            text: { anchor: 'middle', insets: [0.01, 0, 0.01, 0], wrap: true, paragraphs: [
              { align: 'center', runs: [{ text: '问 · 天空', size: 0.02, color: '#0E3F8C', bold: true }] },
              { bullet: '1.', runs: [{ text: '第一条', size: 0.015 }] },
            ] } },
          { kind: 'image', x: 0.03, y: 0.075, w: 0.5, h: 0.42, geometry: 'roundRect', radius: 0.01, image: 'ppt/slides/media/image61.png', crop: [0.1, 0, 0.1, 0] },
          { kind: 'table', x: 0.05, y: 0.6, w: 0.4, h: 0.1, table: { colWidths: [0.25, 0.75], rows: [[
            { text: { anchor: 'top', insets: [0, 0, 0, 0], wrap: true, paragraphs: [{ runs: [{ text: '甲', size: 0.012 }] }] } },
            { fill: '#FFEEAA', text: { anchor: 'top', insets: [0, 0, 0, 0], wrap: true, paragraphs: [{ runs: [{ text: '乙', size: 0.012 }] }] } },
          ]] } },
          { kind: 'shape', x: 0.6, y: 0.3, w: 0.2, h: 0.1, geometry: 'path', fill: '#3D7BD9', paths: [{ w: 10, h: 10, d: 'M0 0L10 0L10 10Z' }] },
        ] },
        { index: 2, title: '旧页', lines: ['退回文字列表'], images: [] },
      ] } });
      window.drawPreview(1, 23.2, true, 800, null, 'layout.pptx');
      for (let i = 0; i < 40 && !document.querySelector('[data-slide-canvas] [data-slide-image="loaded"]'); i++) await wait(50);
      const canvas = document.querySelector('[data-slide="1"] [data-slide-canvas]');
      const canvasW = canvas?.getBoundingClientRect().width ?? 0;
      const els = canvas ? [...canvas.querySelectorAll(':scope > [data-slide-el]')] : [];
      const near = (a, b) => Math.abs(a - b) < 1.5;
      check('slides with layout data draw on a canvas with every element absolutely placed', Boolean(canvas) && canvasW > 100 && els.length === 5
        && getComputedStyle(canvas).backgroundColor === 'rgb(244, 248, 252)');
      const card = els[1]?.getBoundingClientRect();
      const slideRect = canvas?.getBoundingClientRect();
      check('element position and size scale with the canvas width (' + Math.round(card?.left - slideRect?.left) + ' vs ' + Math.round(canvasW * 0.5) + ')',
        Boolean(card) && near(card.left - slideRect.left, canvasW * 0.5) && near(card.top - slideRect.top, canvasW * 0.1) && near(card.width, canvasW * 0.4));
      const titleRun = [...els[1].querySelectorAll('span')].find((node) => node.textContent === '问 · 天空');
      check('text keeps size, color, weight and alignment from the slide',
        Boolean(titleRun) && near(parseFloat(getComputedStyle(titleRun).fontSize), canvasW * 0.02) && getComputedStyle(titleRun).color === 'rgb(14, 63, 140)'
        && getComputedStyle(titleRun).fontWeight === '700' && titleRun.parentElement.style.textAlign === 'center'
        && els[1].textContent.includes('1.第一条'));
      check('gradients, borders and rounded corners are applied', getComputedStyle(els[1]).backgroundImage.startsWith('linear-gradient') && getComputedStyle(els[1]).borderTopStyle === 'solid'
        && parseFloat(getComputedStyle(els[1]).borderTopLeftRadius) > 0);
      const slideImg = els[2]?.querySelector('img');
      check('images load from the package path on demand and honour the crop', deckImageReads.includes('ppt/slides/media/image61.png') && Boolean(slideImg)
        && near(slideImg.getBoundingClientRect().width, canvasW * 0.5 / 0.8) && near(slideImg.getBoundingClientRect().left - els[2].getBoundingClientRect().left, -(canvasW * 0.5 / 0.8) * 0.1));
      check('tables lay cells out by column width with their fills', els[3]?.querySelectorAll('.slide-el-cell').length === 2
        && getComputedStyle(els[3].querySelectorAll('.slide-el-cell')[1]).backgroundColor === 'rgb(255, 238, 170)');
      const pathSvg = els[4]?.querySelector('svg[data-slide-path]');
      check('custom shapes draw their SVG path stretched to the element box instead of a filled rectangle', Boolean(pathSvg)
        && pathSvg.querySelector('path')?.getAttribute('fill') === '#3D7BD9' && pathSvg.getAttribute('viewBox') === '0 0 10 10'
        && near(pathSvg.getBoundingClientRect().width, canvasW * 0.2) && getComputedStyle(els[4]).backgroundColor === 'rgba(0, 0, 0, 0)');
      check('slides without layout data fall back to the text list', document.querySelector('[data-slide="2"] .slide-lines')?.textContent.includes('退回文字列表') && !document.querySelector('[data-slide="2"] [data-slide-canvas]'));
      check('the notice says the deck is shown with its page layout', document.querySelector('[data-deck-preview] [data-external-notice]')?.textContent.includes('按页面排版显示'));
      // Word：标题、段落格式、编号列表、表格与按需读取的图片
      deckImageReads.length = 0;
      window.electronAPI.readPreviewFile = async () => ({ kind: 'document', path: 'report.docx', size: 4096, document: { truncated: false, blocks: [
        { type: 'paragraph', style: 'title', runs: [{ text: '年度报告' }] },
        { type: 'paragraph', align: 'center', runs: [{ text: '重点：', bold: true }, { text: '增长' }, { text: '官网', link: true }] },
        { type: 'paragraph', list: { id: '3', level: 0, ordered: true }, runs: [{ text: '第一项' }] },
        { type: 'paragraph', list: { id: '3', level: 0, ordered: true }, runs: [{ text: '第二项' }] },
        { type: 'paragraph', list: { id: '5', level: 1, ordered: false }, runs: [{ text: '要点' }] },
        { type: 'table', rows: [['季度', '收入'], ['Q1', '10\\\\n含税']] },
        { type: 'paragraph', runs: [{ image: 'word/media/image1.png', width: 3600, height: 1800 }] },
      ] } });
      window.drawPreview(1, 23.5, true, 600, null, 'report.docx');
      for (let i = 0; i < 40 && !document.querySelector('[data-document-preview] [data-slide-image="loaded"]'); i++) await wait(50);
      const docView = document.querySelector('[data-document-preview]');
      check('docx files render the title as a heading and keep run formatting',
        docView?.querySelector('h1.docx-title')?.textContent === '年度报告' && docView.querySelector('.font-semibold')?.textContent === '重点：'
        && docView.querySelector('.docx-link')?.textContent === '官网' && docView.querySelector('.font-semibold').parentElement.style.textAlign === 'center');
      const docMarkers = [...docView.querySelectorAll('.docx-marker')].map((node) => node.textContent);
      check('docx lists number ordered items and mark bullets (' + docMarkers.join(' ') + ')', docMarkers.join(' ') === '1. 2. ◦');
      check('docx tables keep rows, cells and line breaks', docView.querySelectorAll('.docx-table tr').length === 2 && docView.querySelectorAll('.docx-table td')[3].textContent === '10\\\\n含税');
      const docImgBox = docView.querySelector('.docx-image[data-slide-image="loaded"]');
      const docImgWidth = docImgBox ? parseFloat(docImgBox.style.width) : 0;
      check('docx images load on demand from word/media and respect parsed document width (' + docImgWidth + 'px)',
        deckImageReads[0] === 'word/media/image1.png' && Boolean(docImgBox?.querySelector('img'))
        && docImgBox?.getAttribute('data-docx-sized') === 'true' && docImgWidth > 100 && docImgWidth < 260);
      check('the docx preview renders inside a paper sheet and shows page count', docView.querySelectorAll('[data-docx-page]').length === 1 && docView.querySelector('[data-docx-page-counter]')?.textContent?.includes('1 / 1'));
      check('the docx preview explains that headers and exact layout are not included and offers Word or WPS', docView.querySelector('[data-external-notice]')?.textContent.includes('页眉页脚'));
      // Word 分页：手动分页 / 横向分节、分页/连续切换、以及无显式分页符长文档的自动分页
      window.electronAPI.readPreviewFile = async () => ({
        kind: 'document',
        path: 'paged.docx',
        size: 8192,
        document: {
          truncated: false,
          page: { width: 11906, height: 16838, margins: [1440, 1800, 1440, 1800] },
          blocks: [
            { type: 'paragraph', style: 'h1', runs: [{ text: '第一页标题' }] },
            { type: 'paragraph', runs: [{ text: '第一页正文' }] },
            { type: 'page-break', kind: 'section', page: { width: 16838, height: 11906, margins: [1440, 1440, 1440, 1440] } },
            { type: 'paragraph', style: 'h1', runs: [{ text: '第二页横向节' }] },
          ],
        },
      });
      window.drawPreview(1, 23.52, true, 600, null, 'paged.docx'); await wait(120);
      const pagedDoc = document.querySelector('[data-document-preview]');
      const sheets = [...(pagedDoc?.querySelectorAll('[data-docx-page]') ?? [])];
      check('docx section breaks render separate paper sheets with portrait and landscape orientations',
        sheets.length === 2 && sheets[0].getAttribute('data-docx-orientation') === 'portrait' && sheets[1].getAttribute('data-docx-orientation') === 'landscape'
        && pagedDoc.querySelector('[data-docx-page-counter]')?.textContent?.includes('1 / 2'));
      pagedDoc.querySelector('[data-docx-mode="continuous"]')?.click(); await wait(60);
      check('docx preview switches between paged sheets and continuous reading',
        Boolean(pagedDoc.querySelector('[data-docx-continuous]')) && pagedDoc.querySelectorAll('.docx-break-rule').length === 1);
      pagedDoc.querySelector('[data-docx-mode="paged"]')?.click(); await wait(60);
      check('switching back to paged mode restores paper sheets', pagedDoc.querySelectorAll('[data-docx-page]').length === 2);
      const longDocBlocks = Array.from({ length: 45 }, (_, i) => ({
        type: 'paragraph',
        runs: [{ text: '第 ' + (i + 1) + ' 段：这是一段用于测试自动按纸张高度分页的长文本内容，用来填满一页以上并验证自动切页。' }],
      }));
      window.electronAPI.readPreviewFile = async () => ({ kind: 'document', path: 'auto-paged.docx', size: 12000, document: { truncated: false, blocks: longDocBlocks } });
      window.drawPreview(1, 23.54, true, 600, null, 'auto-paged.docx'); await wait(150);
      const autoSheets = document.querySelectorAll('[data-document-preview] [data-docx-page]');
      check('long docx files without break tags auto-paginate into multiple sheets (' + autoSheets.length + ')', autoSheets.length >= 2);
      window.electronAPI.readPreviewFile = async () => ({ kind: 'document', path: 'broken.docx', size: 10, document: { blocks: [], truncated: false, error: '不是有效的 Word 文档，或文件已损坏' } });
      window.drawPreview(1, 23.6, true, 600, null, 'broken.docx'); await wait(120);
      check('a broken docx explains the error and offers to open it externally', document.querySelector('[data-external-notice]')?.textContent.includes('不是有效的 Word 文档') && Boolean(document.querySelector('[data-open-external]')));
      // 超出上限与旧格式：说明原因、推荐软件、可一键用默认程序打开
      window.electronAPI.readPreviewFile = async () => ({ kind: 'too-large', path: 'huge.mp4.pdf', size: 400 * 1024 * 1024, limit: 300 * 1024 * 1024 });
      window.drawPreview(1, 24, true, 600, null, 'huge.mp4.pdf'); await wait(120);
      check('files over the preview limit name the limit and suggest the right app',
        document.querySelector('[data-external-notice]')?.textContent.includes('超过预览上限 300.0 MB') && document.querySelector('[data-external-notice]').textContent.includes('PDF 阅读器或浏览器') && Boolean(document.querySelector('[data-open-external]')));
      window.electronAPI.readPreviewFile = async () => ({ kind: 'binary', path: 'setup.exe', size: 100 });
      window.drawPreview(1, 25, true, 600, null, 'setup.exe'); await wait(120);
      check('programs never get an open-with-default-app button', Boolean(document.querySelector('[data-external-notice]')) && !document.querySelector('[data-open-external]'));
      // 代码缩略图（minimap）
      const longText = Array.from({ length: 300 }, (_, i) => '  const value' + i + ' = ' + i + ';').join(String.fromCharCode(10));
      window.electronAPI.readPreviewFile = async () => ({ kind: 'text', path: 'long.ts', size: 9000, content: longText });
      window.drawPreview(150, 10);
      for (let i = 0; i < 40 && document.querySelectorAll('pre > div').length !== 300; i++) await wait(50);
      await wait(300);
      const mini = () => document.querySelector('[data-preview-minimap]');
      const slider = () => document.querySelector('[data-preview-minimap-slider]');
      const scroller = () => document.querySelector('aside[aria-label="文件预览"] .overflow-auto');
      check('long preview shows a minimap on the right with a canvas', Boolean(mini()) && mini().querySelector('canvas').height > 0 && mini().getBoundingClientRect().right <= document.querySelector('aside[aria-label="文件预览"]').getBoundingClientRect().right + 1);
      check('the minimap slider covers only the visible part of a scrollable file', Boolean(slider()) && slider().getBoundingClientRect().height < mini().querySelector('canvas').getBoundingClientRect().height && slider().getBoundingClientRect().height >= 10);
      // 检查窗口是隐藏的、不渲染帧，浏览器不会自己派发 scroll 事件，所以设置 scrollTop 后手动派发一次
      const scrollTo = async (top) => { scroller().scrollTop = top; scroller().dispatchEvent(new Event('scroll')); await wait(200); };
      await scrollTo(0);
      const atTop = slider().getBoundingClientRect().top;
      await scrollTo(scroller().scrollHeight);
      const atBottom = slider().getBoundingClientRect().top;
      check('the slider follows the preview scroll position', atBottom > atTop + 5 && atTop <= mini().getBoundingClientRect().top + 2);
      scroller().scrollTop = 0; await wait(100);
      const canvasRect = mini().querySelector('canvas').getBoundingClientRect();
      mini().dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, clientX: canvasRect.left + 20, clientY: canvasRect.top + canvasRect.height / 2 }));
      window.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
      await wait(150);
      const ratio = scroller().scrollTop / Math.max(1, scroller().scrollHeight - scroller().clientHeight);
      check('clicking the middle of the minimap scrolls the preview to about the middle', ratio > 0.35 && ratio < 0.65);
      const wheelBefore = scroller().scrollTop;
      mini().dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 120 })); await wait(100);
      check('wheeling over the minimap scrolls the preview', scroller().scrollTop > wheelBefore);
      window.drawPreview(150, 11, false); await wait(200);
      check('the minimap is not rendered when it is turned off', !mini() && Boolean(document.querySelector('pre')));
      window.electronAPI.readPreviewFile = async () => ({ kind: 'text', path: 'short.ts', size: 13, content: ['one', 'two', 'three'].join(String.fromCharCode(10)) });
      window.drawPreview(undefined, 12, true); await wait(300);
      check('a short file that needs no scrolling shows the minimap without a slider', Boolean(mini()) && !slider());
      window.electronAPI.readPreviewFile = async () => ({ kind: 'binary', path: 'x.bin', size: 5 });
      window.drawPreview(undefined, 13, true); await wait(200);
      check('no minimap for non-text previews', !mini());
      // 预览面板分隔条双击重置与窄窗口下终端最小宽度保护
      window.events = [];
      const previewSep = document.querySelector('aside[aria-label="文件预览"] [role="separator"]');
      previewSep.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
      check('double-clicking preview separator resets width', window.events.includes('preview-reset'));
      window.drawPreview(undefined, 14, false, 420, 540); await wait(100);
      check('narrow window keeps at least 320px for terminal viewport beside preview', document.getElementById('narrow-term-probe').getBoundingClientRect().width >= 320);

      // 预览面板：无行号点击时自动锚定第一处 Git 修改、展示绿底新增与红底删除行、支持多处修改跳转及文件内搜索
      const diffLines = Array.from({ length: 120 }, (_, i) => i === 79 ? 'const TargetToken = 1; // targetToken' : i === 99 ? 'const targetToken = 2;' : 'const line_' + (i + 1) + ' = ' + (i + 1) + ';');
      window.electronAPI.readPreviewFile = async () => ({
        kind: 'text',
        path: 'D:/x/changed.ts',
        size: 3200,
        content: diffLines.join(String.fromCharCode(10)),
        changes: [
          { startLine: 80, endLine: 81, kind: 'change', insertBeforeLine: 80, deletedLines: ['const oldRemoved = 0;'] },
          { startLine: 100, endLine: 100, kind: 'delete', insertBeforeLine: 101, deletedLines: ['const deletedTail = true;'] },
        ],
      });
      window.drawPreview(undefined, 15, true, 520, null, 'D:/x/changed.ts'); await wait(300);
      const addedEl = document.querySelector('[data-preview-line="80"][data-preview-added-line="true"]');
      const deletedEls = document.querySelectorAll('[data-preview-deleted-line]');
      const changeNav = document.querySelector('[data-preview-change-nav]');
      check('file preview auto-anchors to first Git change and renders green added + red deleted diff rows', Boolean(addedEl)
        && addedEl.classList.contains('bg-success/15')
        && deletedEls.length === 2
        && deletedEls[0].classList.contains('bg-danger/15')
        && deletedEls[0].textContent.includes('const oldRemoved = 0;')
        && scroller().scrollTop > 200
        && changeNav?.textContent.includes('1/2 处修改'));
      document.querySelector('aside[aria-label="文件预览"] button[aria-label="下一处修改"]').click(); await wait(150);
      check('next-change button advances change counter to 2/2', document.querySelector('[data-preview-change-nav]')?.textContent.includes('2/2 处修改'));
      document.querySelector('aside[aria-label="文件预览"] button[aria-label="在文件中搜索"]').click(); await wait(80);
      const previewSearchInput = document.querySelector('[data-preview-search-bar] input');
      const setPreviewSearch = (value) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(previewSearchInput, value); previewSearchInput.dispatchEvent(new Event('input', { bubbles: true })); };
      setPreviewSearch('targetToken'); await wait(120);
      check('file preview search highlights matches and counts case-insensitively by default', document.querySelector('[data-preview-search-count]')?.textContent === '1/3'
        && document.querySelectorAll('[data-preview-search-match]').length === 3
        && document.querySelector('[data-preview-search-active="true"]')?.textContent === 'TargetToken');
      document.querySelector('[data-preview-search-bar] button[aria-label="下一个匹配"]').click(); await wait(80);
      check('next match button advances active search highlight', document.querySelector('[data-preview-search-count]')?.textContent === '2/3');
      document.querySelector('[data-preview-search-bar] button[aria-label="区分大小写"]').click(); await wait(80);
      check('case-sensitive toggle narrows preview search matches', document.querySelector('[data-preview-search-count]')?.textContent === '1/2'
        && document.querySelectorAll('[data-preview-search-match]').length === 2);
      previewSearchInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await wait(80);
      check('Escape closes the file preview search bar', !document.querySelector('[data-preview-search-bar]'));

      window.clearRoot();
      let savedContent = null;
      window.electronAPI.readPreviewFile = async () => ({ kind: 'text', path: 'notes.md', size: 5, content: '# old' });
      window.electronAPI.savePreviewFile = async (cwd, file, content, original) => { savedContent = [file, content, original]; return { ok: false, conflict: true, message: 'External change' }; };
      window.drawPreview(undefined, 20, false, 600, null, 'notes.md'); await wait();
      document.querySelector('[aria-label="编辑文件"]').click(); await wait();
      const editor = document.querySelector('textarea');
      const updateEditor = (value) => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(editor, value); editor.dispatchEvent(new Event('input', { bubbles: true })); };
      updateEditor('# updated'); await wait();
      check('Markdown editor accepts source edits and marks unsaved changes', editor.value === '# updated' && document.body.textContent.includes('有未保存的修改'));
      document.querySelector('[aria-label="保存文件"]').click(); await wait();
      check('failed save preserves draft and displays conflict', editor.value === '# updated' && document.querySelector('[role="alert"]').textContent === 'External change' && savedContent[2] === '# old');
      document.querySelector('[aria-label="重新读取文件"]').click(); await wait();
      check('reloading dirty editor requires confirmation', Boolean(document.querySelector('[role="dialog"]')) && editor.value === '# updated');
      [...document.querySelectorAll('button')].find(b => b.textContent === '取消').click(); await wait();
      window.electronAPI.readPreviewFile = async () => ({ kind: 'text', path: 'notes.md', size: 10, content: '# external' });
      [...document.querySelectorAll('button')].find(b => b.textContent === '对比磁盘版本').click(); await wait();
      const [mergedDraft, diskVersion] = document.querySelectorAll('[role="dialog"] textarea');
      check('save conflict opens a comparison with the intact draft and disk copy',
        mergedDraft?.value === '# updated' && diskVersion?.value === '# external' && diskVersion.readOnly);
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(mergedDraft, '# merged');
      mergedDraft.dispatchEvent(new Event('input', { bubbles: true }));
      [...document.querySelectorAll('button')].find(b => b.textContent === '采用合并稿').click(); await wait();
      check('adopting a merged draft leaves it unsaved', editor.value === '# merged' && savedContent[2] === '# old');
      window.electronAPI.savePreviewFile = async (cwd, file, content, original) => { savedContent = [file, content, original]; return { ok: true }; };
      document.querySelector('[aria-label="保存文件"]').click(); await wait();
      check('saving the merged draft checks against the disk copy and clears dirty state', savedContent[1] === '# merged' && savedContent[2] === '# external' && document.querySelector('[aria-label="保存文件"]').disabled && !document.body.textContent.includes('有未保存的修改'));

      window.clearRoot();
      window.electronAPI.readPreviewFile = async () => ({ kind: 'text', path: 'notes.txt', size: 5, content: '# old' });
      window.drawPreview(undefined, 21, false, 600, null, 'notes.txt'); await wait();
      document.querySelector('[aria-label="编辑文件"]').click(); await wait();
      check('TXT files expose the same source editor', Boolean(document.querySelector('textarea')) && document.querySelector('textarea').value === '# old');

      window.clearRoot();
      const codeText = ['def calculate_total():', '    return 1', 'calc'].join(String.fromCharCode(10));
      window.electronAPI.readPreviewFile = async () => ({ kind: 'text', path: 'example.py', size: codeText.length, content: codeText });
      window.drawPreview(undefined, 22, false, 600, null, 'example.py'); await wait();
      document.querySelector('[aria-label="编辑文件"]').click(); await wait();
      const codeEditor = document.querySelector('[data-preview-source-editor] textarea');
      check('source editor displays line numbers and Python highlighting',
        document.querySelector('[data-preview-source-editor] [aria-hidden="true"]').textContent === ['1', '2', '3'].join(String.fromCharCode(10))
        && document.querySelector('[data-preview-source-editor] .hljs-keyword')?.textContent === 'def');
      codeEditor.setSelectionRange(codeText.length, codeText.length);
      codeEditor.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space', ctrlKey: true, bubbles: true, cancelable: true })); await wait();
      codeEditor.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); await wait();
      check('source completion inserts an identifier from the file', codeEditor.value.endsWith('calculate_total'));
      const endOfDeclaration = codeText.indexOf(String.fromCharCode(10));
      codeEditor.setSelectionRange(endOfDeclaration, endOfDeclaration);
      codeEditor.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); await wait();
      check('Python source indents after a block opens', codeEditor.value.includes('():' + String.fromCharCode(10) + '    ' + String.fromCharCode(10)));

      // Modal Tab / Shift+Tab 焦点陷阱 + NewTaskModal 预选账号
      window.clearRoot();
      window.drawNewTask(window.accountsFixture, 'acc-alt'); await wait(100);
      check('NewTaskModal preselects initialAccountId when valid for CLI', document.getElementById('new-task-account')?.value === 'acc-alt');
      const dlg = document.querySelector('[role="dialog"]');
      const focusables = [...dlg.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled)')].filter(el => el.getClientRects().length > 0);
      focusables.at(-1).focus();
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
      const wrappedForward = document.activeElement === focusables[0];
      focusables[0].focus();
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true }));
      const wrappedBackward = document.activeElement === focusables.at(-1);
      check('Modal traps Tab and Shift+Tab focus within dialog', wrappedForward && wrappedBackward && document.activeElement !== document.getElementById('outside-modal-btn'));

      // TerminalViewport 快照 seq 去重与秒退进程退出横幅补打
      window.clearRoot();
      let emitSnapData = null;
      let resolveSnap = null;
      window.electronAPI.onSessionData = (cb) => { emitSnapData = cb; return () => { emitSnapData = null; }; };
      window.electronAPI.getSessionSnapshot = () => new Promise((r) => { resolveSnap = r; });
      window.xtermWrites = [];
      window.drawTerm('snap-dedup');
      emitSnapData({ id: 'snap-dedup', data: 'DUP', seq: 10 });
      emitSnapData({ id: 'snap-dedup', data: '-LIVE', seq: 15 });
      emitSnapData({ id: 'snap-dedup', data: 'LIVE-early', seq: 21 });
      resolveSnap({ buffer: 'SNAP-10', seq: 10, alive: true });
      await wait(120);
      emitSnapData({ id: 'snap-dedup', data: 'early-next', seq: 26 });
      await wait(120);
      const dedupCombined = window.xtermWrites.map(w => w.data).join('');
      check('TerminalViewport deduplicates early chunks with seq <= snapshot.seq and replays newer chunks', dedupCombined === 'SNAP-10-LIVE-early-next');

      window.clearRoot();
      window.xtermWrites = [];
      let emitSnapExit = null;
      window.electronAPI.onSessionExit = (cb) => { emitSnapExit = cb; return () => { emitSnapExit = null; }; };
      window.electronAPI.getSessionSnapshot = async () => ({ buffer: 'fatal-err', seq: 9, alive: false, exitCode: 9 });
      window.drawTerm('snap-fast-exit');
      await wait(120);
      const fastExitOut = window.xtermWrites.map(w => w.data).join('');
      check('TerminalViewport prints exit banner from snapshot when process exited before mount', fastExitOut.includes('fatal-err') && fastExitOut.includes('9'));
      window.xtermWrites = [];
      emitSnapExit({ id: 'snap-fast-exit', exitCode: 3 });
      await wait(60);
      check('TerminalViewport still prints exit banner on subsequent exit after resume', window.xtermWrites.some(w => w.data.includes('3')));
      delete window.electronAPI.getSessionSnapshot;
      window.electronAPI.onSessionData = () => () => {};
      window.electronAPI.onSessionExit = () => () => {};
      window.clearRoot();
      // 项目目录树按钮与右侧抽屉
      window.events = [];
      window.draw(); await wait(80);
      check('topbar no longer has a project tree button; folders in the sidebar open the tree', !document.querySelector('header button[aria-label="项目目录树"]'));
      window.events = [];
      window.electronAPI.writeClipboardText = async (text) => { window.events.push('clip:' + text); return true; };
      window.electronAPI.copyProjectFile = async (root, rel) => {
        window.events.push('copy-file:' + root + '|' + rel);
        return rel !== 'package.json';
      };
      window.electronAPI.listLocalGitBranches = async () => ({ ok: true, branches: ['conflict', 'feature/test', 'main'], currentBranch: 'main' });
      window.electronAPI.switchLocalGitBranch = async (root, branch) => branch === 'conflict'
        ? { ok: false, error: 'Local changes would be overwritten' }
        : { ok: true };
      window.electronAPI.readGitStatus = async () => ({
        ok: true,
        branch: 'main',
        hasConflicts: false,
        entries: [
          { path: 'src/App.tsx', indexStatus: ' ', worktreeStatus: 'M', status: 'modified' },
          { path: 'README.md', indexStatus: '?', worktreeStatus: '?', status: 'untracked' },
        ],
      });
      const searchCalls = [];
      window.electronAPI.searchProjectFiles = async (root, query) => {
        searchCalls.push(query);
        return query.toLowerCase().includes('button')
          ? { ok: true, truncated: false, scanned: 42, matches: [{ name: 'Button.tsx', relPath: 'src/components/Button.tsx', fullPath: root + '/src/components/Button.tsx', isDir: false }] }
          : { ok: true, truncated: false, scanned: 42, matches: [] };
      };
      let dirListCalls = 0;
      window.electronAPI.listDirectory = async (rootPath, relDir = '') => {
        dirListCalls++;
        if (relDir === 'src') {
          return {
            ok: true, rootPath, dirPath: rootPath + '/src',
            entries: [
              { name: 'components', relPath: 'src/components', fullPath: rootPath + '/src/components', isDir: true },
              { name: 'App.tsx', relPath: 'src/App.tsx', fullPath: rootPath + '/src/App.tsx', isDir: false },
            ],
          };
        }
        if (relDir === 'src/components') {
          return {
            ok: true, rootPath, dirPath: rootPath + '/src/components',
            entries: [{ name: 'Button.tsx', relPath: 'src/components/Button.tsx', fullPath: rootPath + '/src/components/Button.tsx', isDir: false }],
          };
        }
        if (relDir === 'big') {
          return {
            ok: true, rootPath, dirPath: rootPath + '/big',
            truncated: true, totalCount: 650,
            entries: [{ name: 'first.ts', relPath: 'big/first.ts', fullPath: rootPath + '/big/first.ts', isDir: false }],
          };
        }
        return {
          ok: true, rootPath, dirPath: rootPath,
          entries: [
            { name: '.git', relPath: '.git', fullPath: rootPath + '/.git', isDir: true, dimmed: true },
            { name: 'big', relPath: 'big', fullPath: rootPath + '/big', isDir: true },
            { name: 'node_modules', relPath: 'node_modules', fullPath: rootPath + '/node_modules', isDir: true, dimmed: true },
            { name: 'src', relPath: 'src', fullPath: rootPath + '/src', isDir: true },
            { name: 'package.json', relPath: 'package.json', fullPath: rootPath + '/package.json', isDir: false },
            { name: 'notes.md', relPath: 'notes.md', fullPath: rootPath + '/notes.md', isDir: false },
          ],
        };
      };
      window.drawFileTree(true, 'D:/GitHub/OneAI/package.json', true); await wait(120);
      const treeDlg = document.querySelector('[role="dialog"]');
      const treeRect = treeDlg.getBoundingClientRect();
      const rowOf = (rel) => document.querySelector('[data-tree-path="' + rel + '"]');
      const itemOf = (rel) => rowOf(rel).querySelector('button[role="treeitem"]');
      const branchSelect = treeDlg.querySelector('select[data-git-branch]');
      const treeSearch = treeDlg.querySelector('input[placeholder="筛选已展开的文件与文件夹"]');
      check('project tree drawer matches the history search box style', Boolean(window.historyDrawerStyle) && getComputedStyle(treeSearch.parentElement).padding + '|' + getComputedStyle(treeSearch).fontSize === window.historyDrawerStyle.search);
      check('project tree drawer renders below 44px topbar with title and a local branch selector', treeRect.top >= 44 && treeDlg.textContent.includes('OneAI') && branchSelect?.value === 'main' && [...branchSelect.options].some(option => option.value === 'feature/test'));
      const commitTrigger = treeDlg.querySelector('button[data-git-commit-trigger]');
      check('project tree toolbar shows Git commit button with change badge and fires onOpenGitCommit', Boolean(commitTrigger) && commitTrigger.querySelector('[data-git-change-count]')?.textContent === '2' && (commitTrigger.click(), window.events.includes('tree-open-commit')));
      const chooseBranch = (branch) => {
        branchSelect.value = branch;
        branchSelect.dispatchEvent(new Event('change', { bubbles: true }));
      };
      const callsBeforeSwitch = dirListCalls;
      chooseBranch('feature/test'); await wait(120);
      check('branch switch updates the selector and refreshes the directory', branchSelect.value === 'feature/test' && window.events.includes('tree-branch-changed:D:/GitHub/OneAI|feature/test') && dirListCalls > callsBeforeSwitch);
      chooseBranch('conflict'); await wait(80);
      check('Git rejection keeps the current branch and exposes the reason', branchSelect.value === 'feature/test' && treeDlg.textContent.includes('Local changes would be overwritten') && !window.events.includes('tree-branch-changed:D:/GitHub/OneAI|conflict'));
      check('project tree dims node_modules and .git entries', rowOf('node_modules').getAttribute('data-tree-dimmed') === 'true' && parseFloat(getComputedStyle(itemOf('node_modules')).opacity) < 0.8 && !rowOf('src').hasAttribute('data-tree-dimmed'));
      check('active preview file is highlighted in tree', itemOf('package.json').getAttribute('aria-selected') === 'true');
      const callsBeforeExpand = dirListCalls;
      itemOf('src').click(); await wait(120);
      check('clicking a folder lazily loads and expands children with indent guides', dirListCalls === callsBeforeExpand + 1 && Boolean(rowOf('src/App.tsx')) && rowOf('src/App.tsx').querySelectorAll('span.w-px').length === 1);
      const filterInput = treeDlg.querySelector('input[placeholder="筛选已展开的文件与文件夹"]');
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(filterInput, 'App.tsx');
      filterInput.dispatchEvent(new Event('input', { bubbles: true }));
      await wait(60);
      check('filter keeps matching file and its ancestor folder while hiding unmatched rows', Boolean(rowOf('src')) && Boolean(rowOf('src/App.tsx')) && !rowOf('package.json'));
      setter.call(filterInput, '');
      filterInput.dispatchEvent(new Event('input', { bubbles: true }));
      await wait(60);
      check('Git change marks: modified files show M and folders with changes show a dot',
        rowOf('src/App.tsx').querySelector('[data-tree-git]')?.textContent === 'M'
        && rowOf('src/App.tsx').querySelector('[data-tree-git]').getAttribute('data-tree-git') === 'modified'
        && Boolean(rowOf('src').querySelector('[data-tree-git-dir]'))
        && !rowOf('package.json').querySelector('[data-tree-git]') && !rowOf('node_modules').querySelector('[data-tree-git-dir]'));
      treeDlg.querySelector('[data-tree-scope="project"]').click(); await wait(60);
      const projectInput = () => treeDlg.querySelector('input[placeholder^="搜索整个项目"]');
      check('switching the search scope to the whole project updates the placeholder', Boolean(projectInput()) && treeDlg.querySelector('[data-tree-scope="project"]').getAttribute('aria-checked') === 'true');
      setter.call(projectInput(), 'button');
      projectInput().dispatchEvent(new Event('input', { bubbles: true }));
      await wait(450);
      const searchHit = () => treeDlg.querySelector('[data-tree-search-result="src/components/Button.tsx"]');
      check('whole-project search lists matches with their folder and hides the tree rows',
        searchCalls.includes('button') && Boolean(searchHit()) && searchHit().textContent.includes('src/components') && !rowOf('package.json'));
      check('search results highlight the keyword', searchHit().querySelector('mark')?.textContent === 'Button');
      setter.call(projectInput(), 'nothing-here');
      projectInput().dispatchEvent(new Event('input', { bubbles: true }));
      await wait(450);
      check('whole-project search shows an empty state when nothing matches', treeDlg.textContent.includes('没有匹配的文件或文件夹'));
      setter.call(projectInput(), 'button');
      projectInput().dispatchEvent(new Event('input', { bubbles: true }));
      await wait(450);
      window.events = window.events.filter((event) => !event.startsWith('tree-preview:'));
      searchHit().click(); await wait(200);
      check('clicking a search result previews the file, clears the search and expands its folders in the tree',
        window.events.includes('tree-preview:D:/GitHub/OneAI|D:/GitHub/OneAI/src/components/Button.tsx')
        && projectInput().value === '' && rowOf('src')?.querySelector('button[role="treeitem"]').getAttribute('aria-expanded') === 'true');
      treeDlg.querySelector('[data-tree-scope="expanded"]').click(); await wait(60);
      window.events = [];
      rowOf('src/App.tsx').querySelector('button[aria-label="插入路径到当前终端"]').click(); await wait(60);
      check('inline insert path triggers onInsertPath without closing the drawer', window.events.includes('tree-insert:src/App.tsx') && !window.events.includes('tree-close') && Boolean(document.querySelector('[role="dialog"]')));
      const relativeCopy = rowOf('src/App.tsx').querySelector('button[aria-label="复制相对路径"]');
      const fileCopy = relativeCopy.nextElementSibling;
      check('copy file appears immediately after copy relative path on file rows only', fileCopy?.getAttribute('aria-label') === '复制文件' && !rowOf('src').querySelector('button[aria-label="复制文件"]'));
      relativeCopy.click(); await wait(60);
      check('copy relative path still writes text', window.events.includes('clip:src/App.tsx') && treeDlg.textContent.includes('已复制相对路径'));
      fileCopy.click(); await wait(60);
      check('copy file sends the root and relative path without previewing or closing', window.events.includes('copy-file:D:/GitHub/OneAI|src/App.tsx') && treeDlg.textContent.includes('已复制文件') && !window.events.some(event => event.startsWith('tree-preview:') || event === 'tree-close'));
      rowOf('package.json').querySelector('button[aria-label="复制文件"]').click(); await wait(60);
      check('copy file rejection shows failure feedback', treeDlg.textContent.includes('复制失败'));
      rowOf('src/App.tsx').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 900, clientY: 220 })); await wait(60);
      const treeMenu = document.querySelector('[role="menu"]');
      check('context menu lists file actions', treeMenu && ['预览文件', '插入路径到终端', '复制相对路径', '复制完整路径', '在资源管理器中显示'].every(label => treeMenu.textContent.includes(label)));
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); await wait(60);
      check('Esc closes context menu first while keeping drawer open', !document.querySelector('[role="menu"]') && !window.events.includes('tree-close') && Boolean(document.querySelector('[role="dialog"]')));
      // 右键新建 / 重命名 / 删除：文件夹与空白处菜单、名称弹窗、删除前警告确认
      {
        const entryCalls = [];
        let createResult = (root, relDir, name, kind) => ({ ok: true, relPath: (relDir ? relDir + '/' : '') + name, fullPath: root + '/' + (relDir ? relDir + '/' : '') + name, kind });
        window.electronAPI.createProjectEntry = async (root, relDir, name, kind) => { entryCalls.push('create:' + relDir + '|' + name + '|' + kind); return createResult(root, relDir, name, kind); };
        window.electronAPI.renameProjectEntry = async (root, relPath, newName) => { entryCalls.push('rename:' + relPath + '|' + newName); return { ok: true, relPath: 'src/' + newName, fullPath: root + '/src/' + newName, kind: 'file' }; };
        window.electronAPI.trashProjectEntry = async (root, relPath) => { entryCalls.push('trash:' + relPath); return { ok: true, relPath, fullPath: root + '/' + relPath, kind: 'file' }; };
        const setInput = (input, value) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value); input.dispatchEvent(new Event('input', { bubbles: true })); };
        const nameDialog = () => document.querySelector('[data-tree-entry-dialog]');
        const dialogByTitle = (title) => [...document.querySelectorAll('[role="dialog"]')].find((d) => document.getElementById(d.getAttribute('aria-labelledby') || '')?.textContent?.trim() === title);
        const menuItem = (key) => document.querySelector('[role="menu"] [data-tree-menu="' + key + '"]');
        const openMenu = (el) => el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 900, clientY: 220 }));

        openMenu(rowOf('src')); await wait(60);
        check('folder context menu offers new file, new folder, rename and delete',
          ['new-file', 'new-folder', 'rename', 'delete'].every((key) => Boolean(menuItem(key))) && ['新建文件', '新建文件夹', '重命名', '删除'].every((label) => document.querySelector('[role="menu"]').textContent.includes(label)));
        menuItem('new-folder').click(); await wait(80);
        check('new folder opens a name dialog showing the target folder', Boolean(nameDialog()) && nameDialog().textContent.includes('src/') && document.activeElement === nameDialog().querySelector('input'));
        createResult = () => ({ ok: false, error: '已存在同名文件或文件夹' });
        setInput(nameDialog().querySelector('input'), 'lib');
        nameDialog().requestSubmit(); await wait(80);
        check('a failed create keeps the name dialog open with the error', entryCalls.includes('create:src|lib|dir') && Boolean(nameDialog()) && nameDialog().textContent.includes('已存在同名文件或文件夹'));
        createResult = (root, relDir, name, kind) => ({ ok: true, relPath: relDir + '/' + name, fullPath: root + '/' + relDir + '/' + name, kind });
        setInput(nameDialog().querySelector('input'), 'lib2');
        nameDialog().requestSubmit(); await wait(120);
        check('creating a folder inside the right-clicked folder closes the dialog and keeps the tree open', entryCalls.includes('create:src|lib2|dir') && !nameDialog() && Boolean(treeDlg.isConnected) && !window.events.includes('tree-close'));

        openMenu(document.querySelector('[role="tree"]')); await wait(60);
        const rootMenu = document.querySelector('[data-tree-root-menu]');
        check('right-clicking the blank tree area offers only new file and new folder', Boolean(rootMenu) && rootMenu.querySelectorAll('[role="menuitem"]').length === 2 && Boolean(menuItem('new-file')) && Boolean(menuItem('new-folder')));
        menuItem('new-file').click(); await wait(80);
        check('new file from the blank area targets the project root', Boolean(nameDialog()) && nameDialog().textContent.includes('项目根目录'));
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); await wait(80);
        check('Esc closes only the name dialog and keeps the project tree open', !nameDialog() && !window.events.includes('tree-close') && Boolean(treeDlg.isConnected));

        openMenu(rowOf('src/App.tsx')); await wait(60);
        check('file context menu offers rename and delete but not new items', Boolean(menuItem('rename')) && Boolean(menuItem('delete')) && !menuItem('new-file'));
        menuItem('rename').click(); await wait(80);
        const renameInput = nameDialog()?.querySelector('input');
        check('rename prefills the current name and selects it without the extension', renameInput?.value === 'App.tsx' && renameInput.selectionStart === 0 && renameInput.selectionEnd === 3);
        setInput(renameInput, 'Main.tsx');
        nameDialog().requestSubmit(); await wait(120);
        check('rename sends the entry and the new name', entryCalls.includes('rename:src/App.tsx|Main.tsx') && !nameDialog());

        openMenu(rowOf('src/App.tsx')); await wait(60);
        menuItem('delete').click(); await wait(100);
        const deleteDialog = dialogByTitle('删除文件');
        check('delete asks for confirmation with a warning that names the file and the Recycle Bin',
          Boolean(deleteDialog) && deleteDialog.textContent.includes('src/App.tsx') && deleteDialog.textContent.includes('回收站') && Boolean(deleteDialog.querySelector('.btn-danger')) && !entryCalls.some((c) => c.startsWith('trash:')));
        [...deleteDialog.querySelectorAll('button')].find((b) => b.textContent.trim() === '取消').click(); await wait(100);
        check('cancelling the delete warning does not delete anything', !entryCalls.some((c) => c.startsWith('trash:')) && !dialogByTitle('删除文件'));
        openMenu(rowOf('src/App.tsx')); await wait(60);
        menuItem('delete').click(); await wait(100);
        dialogByTitle('删除文件').querySelector('.btn-danger').click(); await wait(120);
        check('confirming the delete warning moves the entry to the Recycle Bin', entryCalls.includes('trash:src/App.tsx') && Boolean(treeDlg.isConnected) && !window.events.includes('tree-close'));
        delete window.electronAPI.createProjectEntry;
        delete window.electronAPI.renameProjectEntry;
        delete window.electronAPI.trashProjectEntry;
      }
      itemOf('big').click(); await wait(120);
      check('truncated directory renders truncation notice', treeDlg.textContent.includes('仅显示前 1 / 650 项'));
      itemOf('src').click(); await wait(60);
      check('clicking an expanded folder collapses its children', !rowOf('src/App.tsx'));
      itemOf('package.json').click(); await wait(60);
      check('clicking a file triggers preview and closes drawer', window.events.includes('tree-preview:D:/GitHub/OneAI|D:/GitHub/OneAI/package.json') && window.events.includes('tree-close'));
      // Hidden Electron windows can freeze CSS entrance animations; measure the final layout.
      treeDlg.style.animation = 'none';
      document.querySelector('[aria-label="最大化目录树"]').click(); await wait();
      const fileWs = () => document.querySelector('[data-file-workspace]');
      const wsRect = fileWs()?.getBoundingClientRect();
      check('project tree maximizes into the workspace area without restore or close buttons', Boolean(fileWs()) && !fileWs().querySelector('[aria-label="还原目录树"]') && !fileWs().querySelector('button[aria-label="关闭"]') && Math.abs(wsRect.left - 240) < 1 && Math.abs(wsRect.width - (window.innerWidth - 240)) < 1);
      const sidebarProbe = document.getElementById('tree-sidebar-probe');
      const sidebarRect = sidebarProbe.getBoundingClientRect();
      const sidebarHit = document.elementFromPoint(sidebarRect.x + 5, sidebarRect.y + 5);
      check('maximized tree is embedded in the workspace instead of a modal dialog', sidebarHit === sidebarProbe && !document.querySelector('[role="dialog"]') && !document.querySelector('.modal-overlay') && fileWs().parentElement.id === 'workspace-file-slot' && getComputedStyle(fileWs()).position === 'relative');
      sidebarHit.click(); sidebarProbe.focus();
      const sidebarTab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
      sidebarProbe.dispatchEvent(sidebarTab);
      check('maximized tree allows sidebar clicks and keyboard focus without closing', window.events.includes('sidebar-click') && !sidebarTab.defaultPrevented && document.activeElement === sidebarProbe);
      window.events = [];
      itemOf('package.json').click(); await wait();
      check('maximized tree opens embedded preview without closing', Boolean(fileWs().querySelector('aside[aria-label="文件预览"]')) && !window.events.includes('tree-close'));
      window.events = [];
      fileWs().focus();
      fileWs().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); await wait();
      check('Escape inside the embedded workspace closes the project tree', window.events.includes('tree-close'));
      itemOf('notes.md').click(); await wait();
      fileWs().querySelector('[aria-label="编辑文件"]').click(); await wait();
      const treeEditor = fileWs().querySelector('textarea');
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(treeEditor, '# tree draft');
      treeEditor.dispatchEvent(new Event('input', { bubbles: true })); await wait();
      const originalReadPreview = window.electronAPI.readPreviewFile;
      const originalSavePreview = window.electronAPI.savePreviewFile;
      const dirtyBranch = fileWs().querySelector('select[data-git-branch]');
      const switchDraft = () => {
        dirtyBranch.value = dirtyBranch.value === 'main' ? 'feature/test' : 'main';
        dirtyBranch.dispatchEvent(new Event('change', { bubbles: true }));
      };
      const branchCount = () => window.events.filter(item => item.startsWith('tree-branch-changed:')).length;
      const switchesBeforeDraft = branchCount();
      switchDraft(); await wait();
      const draftDialog = () => document.querySelector('[aria-labelledby="git-draft-title"]');
      check('dirty editor asks before switching branches', !!draftDialog() && branchCount() === switchesBeforeDraft);
      draftDialog().querySelector('.btn-secondary').click(); await wait();
      check('cancel keeps the draft and current branch', !draftDialog() && treeEditor.value === '# tree draft' && branchCount() === switchesBeforeDraft);
      window.electronAPI.savePreviewFile = async () => ({ ok: false, message: 'save blocked' });
      switchDraft(); await wait();
      draftDialog().querySelector('.btn-primary').click(); await wait();
      check('failed save keeps branch switch blocked', draftDialog()?.textContent.includes('save blocked') && treeEditor.value === '# tree draft' && branchCount() === switchesBeforeDraft);
      draftDialog().querySelector('.btn-secondary').click(); await wait();
      const treeReads = [];
      window.electronAPI.readPreviewFile = async (cwd, file) => { treeReads.push(cwd); return originalReadPreview(cwd, file); };
      window.drawFileTree(true, null, true, 'D:/OtherProject'); await wait();
      check('switching sidebar project retains dirty embedded editor and its original file context', treeEditor.isConnected && treeEditor.value === '# tree draft' && treeReads.length === 0);
      let treeSavedCwd;
      window.electronAPI.savePreviewFile = async (cwd) => { treeSavedCwd = cwd; return { ok: true }; };
      fileWs().querySelector('[aria-label="保存文件"]').click(); await wait();
      check('embedded draft saves against original project after sidebar project switch', treeSavedCwd === 'D:/GitHub/OneAI');
      window.electronAPI.readPreviewFile = originalReadPreview;
      window.electronAPI.savePreviewFile = originalSavePreview;
      window.events = [];
      window.drawFileTree(true, null, true, 'D:/OtherProject', true); await wait();
      const overlayDialog = document.querySelector('[aria-labelledby="tree-overlay-probe"]');
      overlayDialog.style.animation = 'none';
      const overlayRect = overlayDialog.getBoundingClientRect();
      check('sidebar dialogs appear above embedded file workspace', overlayDialog.contains(document.elementFromPoint(overlayRect.x + overlayRect.width / 2, overlayRect.y + overlayRect.height / 2)));
      const overlayButtons = overlayDialog.querySelectorAll('button');
      overlayButtons[overlayButtons.length - 1].focus();
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
      check('sidebar modal retains keyboard focus above nonmodal file workspace', document.activeElement === overlayButtons[0]);
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); await wait();
      check('Escape targets sidebar modal rather than underlying file workspace', window.events.includes('overlay-close') && !window.events.includes('tree-close'));
      // 音视频不收起目录树：直接展开为左侧目录树、右侧播放器的分栏
      window.drawHistory([]); await wait();
      const treeListing = window.electronAPI.listDirectory;
      const treePreview = window.electronAPI.readPreviewFile;
      window.electronAPI.listDirectory = async (rootPath) => ({ ok: true, rootPath, dirPath: rootPath, entries: [
        { name: 'promo.mp4', relPath: 'promo.mp4', fullPath: rootPath + '/promo.mp4', isDir: false },
        { name: 'notes.md', relPath: 'notes.md', fullPath: rootPath + '/notes.md', isDir: false },
      ] });
      window.electronAPI.readPreviewFile = async (cwd, file) => ({ kind: 'video', path: file, size: 2048, url: 'blob:missing-video', mime: 'video/mp4' });
      window.events = [];
      window.drawFileTree(true, null, true, 'D:/MediaProject'); await wait(200);
      const mediaDlg = document.querySelector('[role="dialog"]');
      check('the project tree opens as a narrow drawer before choosing media', Boolean(mediaDlg?.querySelector('[aria-label="最大化目录树"]')));
      mediaDlg.querySelector('[data-tree-path="promo.mp4"] button[role="treeitem"]').click(); await wait(300);
      check('clicking a video keeps the tree on the left and plays it on the right instead of closing the drawer',
        !window.events.includes('tree-close') && !window.events.some(event => event.startsWith('tree-preview:'))
        && Boolean(document.querySelector('[data-file-workspace]')) && Boolean(document.querySelector('[data-tree-path="promo.mp4"]'))
        && Boolean(document.querySelector('[data-file-workspace] aside[aria-label="文件预览"] [data-media-preview="video"]')));
      window.electronAPI.listDirectory = treeListing;
      window.electronAPI.readPreviewFile = treePreview;
      delete window.electronAPI.listDirectory;
      delete window.electronAPI.writeClipboardText;
      delete window.electronAPI.copyProjectFile;
      delete window.electronAPI.listLocalGitBranches;
      delete window.electronAPI.switchLocalGitBranch;
      delete window.electronAPI.readGitStatus;
      window.clearRoot();

      // 目录树入口的 Git 提交弹窗：变更清单、勾选、差异查看、提交与冲突阻断
      window.events = [];
      let commitEntries = [
        { path: 'src/App.tsx', indexStatus: ' ', worktreeStatus: 'M', status: 'modified' },
        { path: 'notes.md', indexStatus: '?', worktreeStatus: '?', status: 'untracked' },
      ];
      let commitHasConflicts = false;
      let commitShouldFail = false;
      let lastCommitCall = null;
      window.electronAPI.readGitStatus = async () => ({
        ok: true,
        branch: 'main',
        hasConflicts: commitHasConflicts,
        entries: commitEntries,
      });
      window.electronAPI.readGitChangeDiff = async (_dir, file) => ({
        ok: true,
        diff: ['@@ -1,2 +1,2 @@', '-old ' + file, '+new ' + file].join(String.fromCharCode(10)),
      });
      window.electronAPI.commitGitChanges = async (_dir, files, message) => {
        lastCommitCall = { files, message };
        if (commitShouldFail) return { ok: false, error: 'hook rejected' };
        commitEntries = commitEntries.filter((e) => !files.includes(e.path));
        return { ok: true, hash: 'a1b2c3d', summary: message.split(String.fromCharCode(10))[0] };
      };
      window.drawGitCommit(); await wait(100);
      const commitDialog = () => document.querySelector('[aria-labelledby="git-commit-title"]');
      const commitBtn = () => commitDialog().querySelector('button[data-git-commit-submit]');
      const commitMsgBox = () => commitDialog().querySelector('textarea[aria-label="提交说明"]');
      const setTextarea = (el, val) => {
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(el, val);
        el.dispatchEvent(new Event('input', { bubbles: true }));
      };
      const changeDiff = () => commitDialog().querySelector('[data-git-change-diff]');
      const splitRow = changeDiff()?.lastElementChild;
      check('GitCommitModal lists changed files, checks all by default and previews the first diff side by side', commitDialog()?.textContent.includes('已选 2 / 2 个文件') && splitRow?.firstElementChild?.textContent.includes('old src/App.tsx') && splitRow?.lastElementChild?.textContent.includes('new src/App.tsx') && commitBtn()?.disabled === true);
      commitDialog().querySelector('[data-git-change-row="notes.md"] button').click(); await wait(70);
      check('clicking another changed file switches the diff preview', changeDiff()?.lastElementChild?.lastElementChild?.textContent.includes('new notes.md'));
      [...commitDialog().querySelectorAll('button')].find((button) => button.textContent === '单栏差异').click(); await wait(50);
      check('GitCommitModal can switch to the unified diff', changeDiff()?.tagName === 'PRE' && changeDiff()?.textContent.includes('+new notes.md'));
      commitDialog().querySelector('[data-git-change-row="notes.md"] input[type="checkbox"]').click(); await wait(50);
      check('unchecking a file updates the selection count and commit button count', commitDialog().textContent.includes('已选 1 / 2 个文件') && commitBtn().textContent.includes('提交 (1)'));
      setTextarea(commitMsgBox(), 'feat: commit app'); await wait(50);
      check('commit button enables once files and commit message are present', commitBtn().disabled === false);
      commitShouldFail = true;
      commitBtn().click(); await wait(80);
      check('commit failure shows Git error without clearing the commit message', commitDialog().querySelector('[data-git-commit-error]')?.textContent.includes('hook rejected') && commitMsgBox().value === 'feat: commit app');
      commitShouldFail = false;
      commitMsgBox().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true, cancelable: true })); await wait(120);
      check('Ctrl+Enter commits only checked files, shows hash summary and refreshes remaining files', JSON.stringify(lastCommitCall) === JSON.stringify({ files: ['src/App.tsx'], message: 'feat: commit app' }) && commitDialog().querySelector('[data-git-commit-success]')?.textContent.includes('a1b2c3d') && commitDialog().querySelectorAll('[data-git-change-row]').length === 1 && window.events.includes('git-committed:main'));
      commitHasConflicts = true;
      commitEntries = [{ path: 'clash.ts', indexStatus: 'U', worktreeStatus: 'U', status: 'conflicted' }];
      commitDialog().querySelector('button[aria-label="刷新变更"]').click(); await wait(80);
      const conflictJump = [...commitDialog().querySelectorAll('[data-git-commit-conflict-banner] button')][0];
      check('merge conflicts show blocking banner, disable commit and jump to conflict diff', Boolean(conflictJump) && commitBtn().disabled === true && (conflictJump.click(), window.events.includes('commit-open-conflicts')));
      commitHasConflicts = false;
      commitEntries = [{ path: 'src/App.tsx', indexStatus: ' ', worktreeStatus: 'M', status: 'modified' }];
      window.setUiLanguage('en');
      window.drawGitCommit(); await wait(80);
      const hasCjkCommit = (txt) => [...txt].some(c => c.charCodeAt(0) >= 0x2e80);
      const commitEnParts = [commitDialog().textContent, ...[...commitDialog().querySelectorAll('[title],[aria-label],[placeholder]')].flatMap(e => ['title', 'aria-label', 'placeholder'].map(a => e.getAttribute(a) || ''))];
      const badCommitEn = commitEnParts.find(hasCjkCommit) || '';
      check('English GitCommitModal has no Chinese' + (badCommitEn ? ': ' + badCommitEn : ''), !badCommitEn);
      window.setUiLanguage('zh-CN');
      delete window.electronAPI.readGitStatus;
      delete window.electronAPI.readGitChangeDiff;
      delete window.electronAPI.commitGitChanges;
      window.clearRoot();

      let conflictFiles = ['current.ts', 'incoming.ts'];
      window.electronAPI.listGitConflicts = async () => ({ ok: true, files: conflictFiles });
      window.electronAPI.readGitConflictDiff = async (_dir, file) => ({ ok: true, diff: ['@@@ range @@@', '++ added ' + file, '-- removed'].join(String.fromCharCode(10)) });
      window.drawGitConflicts(); await wait(100);
      const conflictDialog = document.querySelector('[aria-labelledby="git-conflict-title"]');
      check('conflict dialog lists unmerged files and reads the selected diff', conflictDialog?.querySelector('button[aria-pressed=true]')?.textContent.trim() === 'current.ts' && conflictDialog.querySelector('[data-git-conflict-diff]')?.textContent.includes('added current.ts'));
      conflictDialog.querySelector('button[title="incoming.ts"]').click(); await wait(70);
      check('conflict diff can switch files and shows colored changes', conflictDialog.querySelector('[data-git-conflict-diff] .text-success')?.textContent.includes('added incoming.ts') && Boolean(conflictDialog.querySelector('[data-git-conflict-diff] .text-danger')));
      conflictFiles = [];
      conflictDialog.querySelector('button[aria-label="刷新冲突"]').click(); await wait(70);
      check('refresh drops conflicts that have been resolved', conflictDialog.textContent.includes('当前没有未解决的 Git 文件冲突'));
      delete window.electronAPI.listGitConflicts;
      delete window.electronAPI.readGitConflictDiff;
      window.clearRoot();

      // 侧栏数据面板菜单（三语切换）与数据面板全量分析页面
      window.events = [];
      window.drawSidebar(false, false, null, false); await wait(100);
      const navBtn = document.querySelector('[data-dashboard-nav]');
      check('expanded sidebar shows 数据面板 in Simplified Chinese below brand header and triggers onOpenDashboard', Boolean(navBtn) && navBtn.querySelector(':scope > span').textContent.trim() === '数据面板' && navBtn.getBoundingClientRect().top >= document.querySelector('aside > div').getBoundingClientRect().bottom - 1 && (navBtn.click(), window.events.includes('open-dashboard')));
      window.setUiLanguage('zh-TW');
      window.drawSidebar(false, false, null, false); await wait(60);
      check('expanded sidebar shows 數據面板 in Traditional Chinese', document.querySelector('[data-dashboard-nav] > span')?.textContent.trim() === '數據面板');
      window.setUiLanguage('en');
      window.drawSidebar(false, false, null, false); await wait(60);
      check('expanded sidebar shows Dashboard in English', document.querySelector('[data-dashboard-nav] > span')?.textContent.trim() === 'Dashboard');
      window.setUiLanguage('zh-CN');
      window.events = [];
      window.drawSidebar(false, false, null, true); await wait(100);
      check('active Dashboard clears task active highlight', document.querySelector('[data-dashboard-nav]')?.getAttribute('aria-current') === 'page' && !document.querySelector('[data-task-id="side-a"] button[aria-current]'));
      window.events = [];
      window.drawSidebar(true, false, null, false); await wait(100);
      check('collapsed sidebar keeps Dashboard icon entry', Boolean(document.querySelector('[data-dashboard-nav]')) && (document.querySelector('[data-dashboard-nav]').click(), window.events.includes('open-dashboard')));

      window.events = [];
      window.dashboardEmpty = false;
      window.drawDashboard(true); await wait(250);
      const dash = document.getElementById('oneai-dashboard-view');
      check('Dashboard topbar shows 数据面板 breadcrumb and hides terminal tools and quota strip', document.querySelector('header').textContent.includes('数据面板') && !document.getElementById('oneai-terminal-tools') && !document.querySelector('header .quota-bar') && !document.querySelector('header').textContent.includes('Ctx') && document.querySelector('header [data-topbar-neon]')?.dataset.topbarNeon === 'idle' && getComputedStyle(document.querySelector('header .topbar-neon-beam')).animationName === 'none');
      check('Dashboard renders 4 KPI cards with deduplicated session count and estimated USD cost', dash.querySelector('[data-kpi="tokens"]').textContent.includes('4.33 M') && dash.querySelector('[data-kpi="sessions"]').textContent.includes('5') && dash.querySelector('[data-kpi="cost"]').textContent.includes('$6.45') && dash.querySelector('[data-kpi="cache"]').textContent.includes('%'));
      check('Dashboard renders 12-month heatmap with active and hatched missing cells', dash.querySelectorAll('[data-dashboard-cell]').length >= 364 && dash.querySelectorAll('[data-dashboard-cell][data-status="active"]').length === 6 && dash.querySelectorAll('[data-dashboard-cell][data-status="missing"]').length > 200);
      const dashHeader = dash.querySelector('[data-dashboard-header]');
      const dashScroll = dash.querySelector('[data-dashboard-scroll]');
      const dashKpis = dash.querySelector('[data-dashboard-kpis]');
      const dashHeaderBounds = dashHeader.getBoundingClientRect();
      const dashTitleBounds = dashHeader.querySelector('header').getBoundingClientRect();
      const dashKpiBounds = dashKpis.getBoundingClientRect();
      dashScroll.scrollTop = 160;
      check('Dashboard scrolls only the analytics area below the fixed header', dashScroll.scrollTop > 0
        && dash.scrollTop === 0 && dashHeader.getBoundingClientRect().top === dashHeaderBounds.top
        && dashHeader.getBoundingClientRect().bottom === dashHeaderBounds.bottom
        && dashScroll.getBoundingClientRect().top === dashHeaderBounds.bottom
        && Math.abs(dashKpis.getBoundingClientRect().top - (dashKpiBounds.top - dashScroll.scrollTop)) < 1
        && Math.abs(dashKpiBounds.left - dashTitleBounds.left) < 1
        && Math.abs(dashKpiBounds.right - dashTitleBounds.right) < 1);
      dashScroll.scrollTop = 0;
      dash.querySelector('[data-dashboard-range="today"]').click(); await wait(100);
      check('switching range tab to today filters KPIs to today only', dash.querySelector('[data-kpi="tokens"]').textContent.includes('1.01 M') && dash.querySelector('[data-kpi="sessions"]').textContent.includes('1'));
      dash.querySelector('[data-dashboard-range="overview"]').click(); await wait(100);
      dash.querySelector('[data-breakdown-item="codex"]').click(); await wait(100);
      check('clicking breakdown bar filters KPIs and shows clear filter chip', dash.querySelector('[data-kpi="sessions"]').textContent.includes('2') && dash.textContent.includes('清除筛选'));
      [...dash.querySelectorAll('button')].find(b => b.textContent.includes('清除筛选')).click(); await wait(100);
      check('clearing filter restores full overview totals', dash.querySelector('[data-kpi="sessions"]').textContent.includes('5'));
      dash.querySelector('[data-trend-metric="sessions"]').click(); await wait(80);
      check('trend session metric displays non-additive session footnote', dash.textContent.includes('不能直接按日相加'));
      dash.querySelector('[aria-label="选择分布维度"]').value = 'project';
      dash.querySelector('[aria-label="选择分布维度"]').dispatchEvent(new Event('change', { bubbles: true })); await wait(80);
      check('breakdown dimension switches to project and lists OneAI', dash.querySelector('[data-dashboard-breakdown]').textContent.includes('OneAI'));
      const breakdownDimension = dash.querySelector('[aria-label="选择分布维度"]');
      breakdownDimension.value = 'model';
      breakdownDimension.dispatchEvent(new Event('change', { bubbles: true })); await wait(80);
      const modelButton = dash.querySelector('[data-breakdown-item="codex:gpt-5.3-codex"]');
      modelButton.click(); await wait(80);
      const modelChip = [...dash.querySelectorAll('button')].find(b => b.textContent.trim() === 'gpt-5.3-codex ×');
      check('clicking a model selects the model and shows a removable model chip', Boolean(modelChip) && dash.querySelectorAll('[data-dashboard-model-row]').length === 2);
      modelChip?.click(); await wait(80);
      check('removing the model chip restores all model rows', dash.querySelectorAll('[data-dashboard-model-row]').length === 5);
      check('Account quotas panel renders multi-group Antigravity and Codex accounts', dash.querySelector('[data-dashboard-quotas]').textContent.includes('Gemini Models') && dash.querySelector('[data-dashboard-quotas]').textContent.includes('Claude and GPT models') && dash.querySelector('[data-dashboard-quotas]').textContent.includes('Gemini 4 Argon') && dash.querySelector('[data-dashboard-quotas]').textContent.includes('alt'));
      check('Model details table renders rows including unpriced label', dash.querySelectorAll('[data-dashboard-model-row]').length === 5 && dash.querySelector('#dashboard-model-details').textContent.includes('未定价'));
      const dashModels = dash.querySelector('#dashboard-model-details');
      // The hidden test window does not advance the smooth scroll animation.
      dashModels.scrollIntoView = (options) => Element.prototype.scrollIntoView.call(dashModels, { ...options, behavior: 'instant' });
      [...dash.querySelectorAll('button')].find(b => b.textContent.includes('查看模型明细')).click();
      delete dashModels.scrollIntoView;
      const dashModelBounds = dashModels.getBoundingClientRect();
      check('Dashboard model details jump stays below the fixed header', dashScroll.scrollTop > 0
        && dashHeader.getBoundingClientRect().top === dashHeaderBounds.top
        && dashModelBounds.top >= dashHeader.getBoundingClientRect().bottom - 1
        && dashModelBounds.top < dashScroll.getBoundingClientRect().bottom);
      dash.querySelector('[data-dashboard-task="dash-t1"]').click();
      check('clicking a workspace task card jumps back to that task', window.events.includes('dashboard-task:dash-t1'));
      [...dash.querySelectorAll('button')].find(b => b.textContent.includes('返回终端')).click();
      check('back to terminal button invokes onBackToTerminal', window.events.includes('dashboard-back'));
      window.dashboardEmpty = true;
      window.drawDashboard(false); await wait(200);
      const emptyDashText = document.getElementById('oneai-dashboard-view').textContent;
      check('empty Dashboard renders cleanly without NaN', emptyDashText.includes('数据面板') && !emptyDashText.includes('NaN'));
      window.dashboardEmpty = false;

      // 校验全部内置已知 CLI 均有官方矢量图标（无通用终端回退）
      window.drawBrandIcons(); await wait(60);
      const iconNodes = [...document.querySelectorAll('#brand-icon-grid [data-brand-icon]')];
      const fallbackIcons = iconNodes.filter((el) => Boolean(el.querySelector('polyline[points="4 17 10 11 4 5"]'))).map((el) => el.getAttribute('data-brand-icon'));
      check('every known CLI renders a dedicated official brand icon without generic fallback', iconNodes.length === Number(document.getElementById('brand-icon-grid').getAttribute('data-known-count')) && fallbackIcons.length === 0);

      // 右键任务卡片：版本号紧跟 OneAI 右侧；AI 任务按需检测改动并展示角标且短缓存复用，系统终端任务不显示「一键审核」
      window.events = [];
      let reviewGitCalls = 0;
      let sidebarCountFixture = true;
      window.electronAPI.readGitStatus = async (dir) => {
        reviewGitCalls += 1;
        if (String(dir).includes('OneAI')) {
          return {
            ok: true,
            branch: 'main',
            hasConflicts: false,
            ...(sidebarCountFixture ? { truncated: true, totalCount: 1200, insertions: 128, deletions: 45 } : { insertions: 12, deletions: 3 }),
            entries: [
              { path: 'src/a.ts', indexStatus: ' ', worktreeStatus: 'M', status: 'modified' },
              { path: 'src/b.ts', indexStatus: '?', worktreeStatus: '?', status: 'untracked' },
            ],
          };
        }
        return { ok: true, branch: 'feature/x', hasConflicts: false, entries: [], insertions: 0, deletions: 0 };
      };
      window.drawSidebar(false, false, null, false, [], {
        workStartTime: '09:00',
        workEndTime: '18:00',
        greetingMessages: { morning: '自定义早安', noon: '自定义午安', afternoon: '自定义下午', evening: '自定义晚安' },
      }); await wait(80);
      const gitCountRow = (path) => [...document.querySelectorAll('[data-folder-row]')]
        .find((row) => row.dataset.folderKey.replaceAll(String.fromCharCode(92), '/') === path.toLowerCase())?.querySelector('[data-folder-git-changes]');
      const oneAiChangeRow = gitCountRow('D:/GitHub/OneAI');
      const insEl = oneAiChangeRow?.querySelector('[data-folder-git-insertions]');
      const delEl = oneAiChangeRow?.querySelector('[data-folder-git-deletions]');
      check('sidebar change count uses full total when status entries are truncated and renders green +N / red -M before count', Boolean(oneAiChangeRow?.textContent?.includes('1200'))
        && insEl?.textContent === '+128' && delEl?.textContent === '-45'
        && insEl.classList.contains('text-success') && delEl.classList.contains('text-danger')
        && insEl.getBoundingClientRect().right <= delEl.getBoundingClientRect().left + 1);
      check('sidebar clean repository displays zero without +/- stats and non-repository has no change row', gitCountRow('D:/sports')?.textContent?.endsWith('0')
        && !gitCountRow('D:/sports')?.querySelector('[data-folder-git-insertions]')
        && !gitCountRow('D:/empty'));
      const initialCountCalls = reviewGitCalls;
      window.dispatchEvent(new Event('focus')); await wait(40);
      check('sidebar status polling skips non-repositories and throttles focus refreshes', initialCountCalls === 2 && reviewGitCalls === initialCountCalls);
      window.drawSidebar(true); await wait(40);
      window.dispatchEvent(new Event('focus')); await wait(40);
      check('collapsed sidebar stops Git count refresh and hides change rows', reviewGitCalls === initialCountCalls && !document.querySelector('[data-folder-git-changes]'));
      sidebarCountFixture = false;
      window.drawHomeGreeting({ morning: '自定义早安', noon: '自定义午安', afternoon: '自定义下午', evening: '自定义晚安' }); await wait(40);
      check('start page greeting shows the custom message matching the active work period', (document.querySelector('[data-home-greeting]')?.textContent ?? '').startsWith('自定义'));
      window.drawSidebar(false, false, null, false, []); await wait(80);
      reviewGitCalls = 0;
      const sidebarHeader = document.querySelector('[data-sidebar-header]');
      const brandName = sidebarHeader?.querySelector('[data-sidebar-brand-title] > span');
      const brandVersion = sidebarHeader?.querySelector('[data-sidebar-version]');
      check('OneAI brand and sidebar headings use Microsoft YaHei as the first font',
        [document.body, brandName, document.querySelector('.sidebar-section-head')].every(el =>
          el && getComputedStyle(el).fontFamily.startsWith('"Microsoft YaHei"') && getComputedStyle(el).fontFamily.endsWith('sans-serif')));
      check('sidebar brand area left-aligns icon, app name and inline mono version with greeting below, and draws no state arc',
        brandName?.textContent === 'OneAI' && /^v[0-9]+[.][0-9]+[.][0-9]+$/.test(brandVersion?.textContent ?? '')
        && Math.abs((brandVersion.getBoundingClientRect().top + brandVersion.getBoundingClientRect().bottom) / 2 - (brandName.getBoundingClientRect().top + brandName.getBoundingClientRect().bottom) / 2) < 8
        && brandVersion.getBoundingClientRect().left >= brandName.getBoundingClientRect().right - 1
        && brandName.getBoundingClientRect().left - sidebarHeader.getBoundingClientRect().left < 80
        && getComputedStyle(brandVersion).fontFamily.toLowerCase().includes('mono')
        && !sidebarHeader.querySelector('[data-sidebar-arc]')
        && !sidebarHeader.querySelector('[data-sidebar-settings]')
        && Boolean(sidebarHeader.querySelector('[data-home-greeting]'))
        && sidebarHeader.querySelector('[data-home-greeting]').getBoundingClientRect().top >= brandName.getBoundingClientRect().bottom - 1
        && !document.querySelector('aside').textContent.includes('All agents in one.'));
      window.drawSidebar(false, false, null, false, [], { greetingMessages: { morning: '自定义早安', noon: '自定义午安', afternoon: '自定义下午', evening: '自定义晚安' } }); await wait(40);
      check('sidebar brand area shows the custom period greeting under the version', (sidebarHeader.isConnected ? sidebarHeader : document.querySelector('[data-sidebar-header]')).querySelector('[data-home-greeting]')?.textContent.startsWith('自定义'));
      {
        const projectsHead = () => document.querySelector('#oneai-sidebar [data-sidebar-projects-title]');
        window.drawSidebar(false, false, null, false, ['side-b']); await wait(40);
        check('the projects section shows no running-task count line under its title',
          Boolean(projectsHead()) && !document.querySelector('#oneai-sidebar [data-sidebar-running]')
          && !document.querySelector('#oneai-sidebar').textContent.includes('运行中任务'));
      }
      window.drawSidebar(false, false, null, false, []); await wait(40);
      reviewGitCalls = 0;
      window.drawSidebar(false, false, 240, false, []); await wait(60);
      {
        const sportsRow = [...document.querySelectorAll('#oneai-sidebar [data-folder-row]')].find((r) => r.dataset.folderKey.endsWith('sports'));
        const nameEl = sportsRow?.querySelector('[data-folder-name] [data-folder-title]');
        const narrowBranch = sportsRow?.querySelector('[data-git-branch]');
        check('at the narrowest sidebar width the branch badge collapses to its icon and keeps the branch name for hover and screen readers',
          narrowBranch?.dataset.compact === 'true' && narrowBranch.getBoundingClientRect().width <= 26 && narrowBranch.textContent === 'feature/x' && narrowBranch.title.includes('feature/x'));
        const cards = [...document.querySelectorAll('.sidebar-nav-card')];
        check('at the narrowest sidebar width the folder name keeps at least 3.5rem while the branch badge truncates first, and the entry cards stay inside the row',
          nameEl?.textContent === 'sports' && nameEl.getBoundingClientRect().width >= 55
          && cards.length === 1 && cards.every((c) => c.scrollWidth <= c.clientWidth + 1 && c.querySelector('svg').getBoundingClientRect().width > 0)
          && document.querySelector('[data-sidebar-projects]').scrollWidth <= document.querySelector('[data-sidebar-projects]').clientWidth + 1);
      }
      {
        window.events = [];
        window.drawSidebar(false, false, 240, false, ['side-a'], { home: true, running: true }); await wait(60);
        const runBtn = document.querySelector('#oneai-sidebar [data-running-nav]');
        const navCards = [...document.querySelectorAll('#oneai-sidebar .sidebar-nav-card')];
        const homeBtn = document.querySelector('#oneai-sidebar [data-home-nav]');
        check('the Running entry sits left of Home in a three-card row that stays inside the narrowest sidebar',
          navCards.length === 3 && navCards[1] === runBtn && navCards[2] === homeBtn
          && runBtn.getBoundingClientRect().right <= homeBtn.getBoundingClientRect().left
          && Math.abs(runBtn.getBoundingClientRect().top - homeBtn.getBoundingClientRect().top) < 1
          && navCards.every((c) => c.scrollWidth <= c.clientWidth + 1 && c.querySelector('svg').getBoundingClientRect().width > 0));
        check('the Running entry counts alive terminals (stopped ones excluded) and opens the overview',
          runBtn.querySelector('[data-running-count]')?.textContent === '4' && runBtn.getAttribute('aria-label').includes('4')
          && (runBtn.click(), window.events.includes('open-running')));
        check('the Running entry is labelled Session panel and turns its text green while sessions are alive',
          runBtn.querySelector('[data-running-label]')?.textContent === '会话面板'
          && getComputedStyle(runBtn.querySelector('[data-running-label]')).color === getComputedStyle(runBtn.querySelector('[data-running-count]')).backgroundColor);
        window.drawSidebar(false, false, null, false, ['side-a'], { home: true, running: true, runningActive: true }); await wait(40);
        check('while the overview is shown the Running entry is selected and Home is not',
          document.querySelector('#oneai-sidebar [data-running-nav]').getAttribute('aria-current') === 'page'
          && !document.querySelector('#oneai-sidebar [data-home-nav]').hasAttribute('aria-current'));
        window.drawSidebar(true, false, null, false, ['side-a'], { home: true, running: true }); await wait(40);
        check('the collapsed rail keeps a Running icon button with its count',
          document.querySelector('#oneai-sidebar [data-running-nav] [data-running-count]')?.textContent === '4');
      }
      {
        window.events = [];
        window.drawRunningOverview(); await wait(60);
        const overview = document.querySelector('[data-running-overview]');
        const cards = [...document.querySelectorAll('[data-running-card]')];
        const box = (el) => el.getBoundingClientRect();
        check('the running overview shows two cards per row in sidebar order',
          cards.map((c) => c.dataset.runningCard).join() === 'r1,r2,r3'
          && Math.abs(box(cards[0]).top - box(cards[1]).top) < 1 && box(cards[1]).left > box(cards[0]).right
          && box(cards[2]).top >= box(cards[0]).bottom && Math.abs(box(cards[2]).left - box(cards[0]).left) < 1);
        check('the first card row leaves room for the hover lift and focus ring inside the scrolling grid',
          box(cards[0]).top - box(document.querySelector('[data-running-grid]')).top >= 4);
        check('the overview takes keyboard focus so typing does not reach the covered terminal', document.activeElement === overview);
        const screen = (id) => document.querySelector('[data-running-card="' + id + '"] [data-running-snapshot]');
        check('a card shows the terminal screen snapshot, project, branch, model, reasoning effort and latest message',
          screen('r1').textContent.split(String.fromCharCode(10)).join('|') === '> npm test||all 75 passed' && getComputedStyle(screen('r1').firstElementChild).whiteSpace === 'pre'
          && cards[0].textContent.includes('OneAI') && cards[0].querySelector('[data-git-branch]')?.textContent === 'main'
          && cards[0].querySelector('[data-running-model]')?.textContent?.includes('gpt-6-codex')
          && cards[0].querySelector('[data-running-effort]')?.textContent === '· high'
          && cards[0].textContent.includes('run the tests') && cards[0].dataset.current === 'true'
          && cards[1].querySelector('[data-running-model]')?.textContent === 'claude-sonnet-4-6'
          && !cards[1].querySelector('[data-running-effort]'));
        check('a terminal without output and a never-opened terminal show distinct placeholders, and unread tasks are marked',
          screen('r2').textContent === '终端暂无输出' && screen('r3').textContent === '该终端还没打开过，进入后显示画面'
          && cards[1].textContent.includes('待查看') && !cards[0].textContent.includes('待查看'));
        cards[1].click();
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        check('clicking a card enters that task and Esc returns to the terminal',
          window.events.includes('select:r2') && window.events.includes('close-running'));
        window.drawRunningOverview(true); await wait(40);
        check('the overview explains when no terminal is running', !document.querySelector('[data-running-card]')
          && document.querySelector('[data-running-overview]').textContent.includes('当前没有运行中的终端'));
      }
      window.drawSidebar(false, false, null, false, []); await wait(40);
      reviewGitCalls = 0;
      {
        const dash = document.querySelector('[data-dashboard-nav]');
        const settings = document.querySelector('[data-sidebar-settings]');
        check('the entry card row under the brand area has Dashboard but no Settings card (Settings lives in the footer)',
          dash?.classList.contains('sidebar-nav-card') && !settings?.classList.contains('sidebar-nav-card')
          && Boolean(settings?.closest('[data-sidebar-footer]'))
          && !dash.parentElement.querySelector('[data-sidebar-settings]'));
      }
      // 侧栏里的 fixed 浮层（任务右键菜单、新建任务轮盘）不能被关进侧栏：祖先不得是容器、不得有 transform / contain / filter
      {
        const trapped = (el) => {
          for (let node = el?.parentElement; node && node !== document.body; node = node.parentElement) {
            const cs = getComputedStyle(node);
            if (cs.containerType !== 'normal' || cs.transform !== 'none' || (cs.contain && cs.contain !== 'none') || cs.filter !== 'none') return node.id || node.className || node.tagName;
          }
          return null;
        };
        document.querySelector('[data-task-id="side-t"] button').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 200, clientY: 220 }));
        await wait(80);
        const taskMenu = document.querySelector('[role="menu"]');
        const menuTrap = trapped(taskMenu);
        document.body.click(); await wait(60);
        const plusBtn = [...document.querySelectorAll('#oneai-sidebar [data-folder-row] button[aria-haspopup="menu"]')][0];
        plusBtn?.click(); await wait(120);
        const palette = document.querySelector('.radial-palette-enter');
        const paletteTrap = trapped(palette);
        const paletteStays = Boolean(palette?.isConnected);
        document.body.click(); await wait(60);
        check('task context menu and new-task radial palette are not trapped inside the sidebar (no container / transform / contain ancestor), so they float above the main area and stay open',
          Boolean(taskMenu) && menuTrap === null && Boolean(palette) && paletteTrap === null && paletteStays
          && getComputedStyle(document.getElementById('oneai-sidebar')).containerType === 'normal');
      }
      reviewGitCalls = 0;
      // 1) 系统终端任务不显示「一键审核」，也不触发 readGitStatus
      const sideTTaskBtn = document.querySelector('[data-task-id="side-t"] button');
      sideTTaskBtn.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 80, clientY: 220 }));
      await wait(80);
      check('system terminal task context menu omits One-click review and handoff and skips git status check', !document.querySelector('[data-task-review-trigger]') && !document.querySelector('[data-task-handoff-trigger]') && reviewGitCalls === 0);
      check('system terminal task context menu has no prompt history entry', !document.querySelector('[data-task-prompt-history]'));
      check('task without a known session id has no Copy session ID entry', !document.querySelector('[data-task-copy-session]'));
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      await wait(40);
      // 2) AI 任务有未提交改动：显示「2 个改动」并支持展开审核/交接 Agent 列表；当前 CLI 在审核中沉底、在交接中置顶
      const sideATaskBtn = document.querySelector('[data-task-id="side-a"] button');
      sideATaskBtn.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 80, clientY: 160 }));
      await wait(80);
      const taskMenu = document.querySelector('[role="menu"]');
      const menuButtons = [...taskMenu.querySelectorAll('[role="menuitem"]')].map((b) => b.textContent.trim());
      const reviewIdx = menuButtons.findIndex((txt) => txt.includes('一键审核'));
      const handoffIdx = menuButtons.findIndex((txt) => txt.includes('一键交接'));
      const renameIdx = menuButtons.findIndex((txt) => txt.includes('重命名'));
      check('task context menu puts One-click review and handoff above Rename with live change count badge', reviewIdx >= 0 && handoffIdx === reviewIdx + 1 && renameIdx > handoffIdx && taskMenu.querySelector('[data-task-review-badge]')?.textContent?.trim() === '2 个改动' && reviewGitCalls === 1);
      const promptIdx = menuButtons.findIndex((txt) => txt === '历史会话');
      check('AI task context menu lists Prompt history right after Rename', promptIdx === renameIdx + 1);
      taskMenu.querySelector('[data-task-prompt-history]').click();
      await wait(60);
      check('clicking Prompt history fires onOpenPromptHistory for the task and closes the menu', window.events.includes('prompt-history:side-a') && !document.querySelector('[data-task-prompt-history]'));
      sideATaskBtn.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 80, clientY: 160 }));
      await wait(80);
      const copiedSessionIds = [];
      const originalWriteClipboard = window.electronAPI.writeClipboardText;
      window.electronAPI.writeClipboardText = async (text) => { copiedSessionIds.push(text); return true; };
      document.querySelector('[role="menu"] [data-task-copy-session]')?.click();
      await wait(40);
      window.electronAPI.writeClipboardText = originalWriteClipboard;
      check('Copy session ID copies the task session id and closes the menu', copiedSessionIds.join() === 'sess-side-a' && !document.querySelector('[data-task-copy-session]'));
      sideATaskBtn.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 80, clientY: 160 }));
      await wait(80);
      document.querySelector('[role="menu"] [data-task-review-trigger]').click();
      await wait(80);
      const reviewSub = document.querySelector('[data-task-review-submenu]');
      const reviewCliIds = [...(reviewSub?.querySelectorAll('[data-review-cli]') ?? [])].map((b) => b.getAttribute('data-review-cli'));
      check('clicking One-click review opens AI CLI list without terminal and puts current CLI at the bottom', Boolean(reviewSub) && reviewCliIds.length >= 2 && !reviewCliIds.includes('terminal') && reviewCliIds[reviewCliIds.length - 1] === 'codex');
      reviewSub.querySelector('[data-review-cli="claude"]').click();
      await wait(60);
      check('choosing a review agent fires onReviewTask and closes the menu', window.events.includes('review:side-a:claude') && !document.querySelector('[data-task-review-submenu]'));
      // 自定义审核：子菜单最底部的入口打开弹窗，选择 Agent、范围与重点后提交
      sideATaskBtn.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 80, clientY: 160 }));
      await wait(80);
      document.querySelector('[role="menu"] [data-task-review-trigger]').click();
      await wait(80);
      const customSubItems = [...(document.querySelector('[data-task-review-submenu]')?.querySelectorAll('[role="menuitem"]') ?? [])];
      check('review submenu ends with the Custom review entry', customSubItems.length > 1 && customSubItems[customSubItems.length - 1].hasAttribute('data-custom-review-trigger'));
      customSubItems[customSubItems.length - 1].click();
      for (let i = 0; i < 40 && !document.activeElement?.hasAttribute('data-custom-review-focus'); i++) await wait(25);
      const customForm = document.querySelector('[data-custom-review-form]');
      const customClis = [...(customForm?.querySelectorAll('[data-custom-review-cli]') ?? [])].map((b) => b.getAttribute('data-custom-review-cli'));
      console.error('REVIEW_DEBUG ' + JSON.stringify({ form: Boolean(customForm), submenu: Boolean(document.querySelector('[data-task-review-submenu]')), customClis, recent: customForm?.querySelector('[data-custom-review-scope="recent"]')?.getAttribute('aria-checked'), focused: document.activeElement?.hasAttribute('data-custom-review-focus') }));
      check('Custom review opens a dialog with agents (current CLI last), recent scope selected and closes the menu',
        Boolean(customForm) && !document.querySelector('[data-task-review-submenu]') && customClis.length >= 2 && customClis[customClis.length - 1] === 'codex'
        && customForm.querySelector('[data-custom-review-scope="recent"]').getAttribute('aria-checked') === 'true'
        && document.activeElement === customForm.querySelector('[data-custom-review-focus]'));
      customForm.querySelector('[data-custom-review-cli="claude"]').click();
      customForm.querySelector('[data-custom-review-scope="session"]').click();
      await wait(30);
      const focusInput = customForm.querySelector('[data-custom-review-focus]');
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(focusInput, ' 并发 ');
      focusInput.dispatchEvent(new Event('input', { bubbles: true }));
      await wait(30);
      document.querySelector('[data-custom-review-submit]').click();
      await wait(60);
      check('submitting Custom review passes agent, whole-session scope and trimmed focus, then closes the dialog',
        window.events.includes('review:side-a:claude|session|并发') && !document.querySelector('[data-custom-review-form]'));
      sideATaskBtn.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 80, clientY: 160 }));
      await wait(60);
      check('reopening context menu within cache TTL reuses git status without extra git call', reviewGitCalls === 1 && document.querySelector('[data-task-review-badge]')?.textContent?.trim() === '2 个改动');
      document.querySelector('[data-task-handoff-trigger]').click();
      await wait(80);
      const handoffSub = document.querySelector('[data-task-handoff-submenu]');
      const handoffCliIds = [...(handoffSub?.querySelectorAll('[data-handoff-cli]') ?? [])].map((b) => b.getAttribute('data-handoff-cli'));
      check('clicking One-click handoff opens AI CLI list with current CLI at the top', Boolean(handoffSub) && handoffCliIds.length >= 2 && !handoffCliIds.includes('terminal') && handoffCliIds[0] === 'codex');
      handoffSub.querySelector('[data-handoff-cli="codex"]').click();
      await wait(60);
      check('choosing a handoff agent fires onHandoffTask and closes the menu', window.events.includes('handoff:side-a:codex') && !document.querySelector('[data-task-handoff-submenu]'));
      // 3) 工作区干净的 AI 任务：仍保留入口并标明「审最近提交」
      const sideCTaskBtn = document.querySelector('[data-task-id="side-c"] button');
      sideCTaskBtn.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 80, clientY: 200 }));
      await wait(80);
      check('clean Git repo AI task labels One-click review as reviewing latest commit', reviewGitCalls === 2 && document.querySelector('[data-task-review-badge]')?.textContent?.trim() === '审最近提交');
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      delete window.electronAPI.readGitStatus;

      // 设置 → 时间：工作时间段与 4 个时段自定义提示语
      window.drawSettings(); await wait(80);
      document.getElementById('settings-tab-time')?.click(); await wait(80);
      const endInput = document.querySelector('[data-work-end-time]');
      const setNativeValue = (el, val) => {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
        setter.call(el, val);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      };
      setNativeValue(endInput, '20:00'); await wait(80);
      check('changing work end time updates afternoon and evening greeting ranges in Settings', document.querySelector('[data-greeting-range="afternoon"]')?.textContent === '13:30–20:00' && document.querySelector('[data-greeting-range="evening"]')?.textContent === '20:00–05:00');
      const morningInput = document.querySelector('[data-greeting-input="morning"]');
      setNativeValue(morningInput, '早起写代码'); await wait(80);
      const resetMorningBtn = document.querySelector('button[aria-label="恢复早上默认提示语"]');
      check('customizing a period greeting shows a reset button and saves input value', morningInput.value === '早起写代码' && Boolean(resetMorningBtn));
      resetMorningBtn.click(); await wait(60);
      check('resetting a period greeting clears custom text back to default placeholder', morningInput.value === '' && morningInput.placeholder === '上午好，元气满满');
      window.clearRoot();

      // 软件更新：侧栏徽标（可用、忽略、下载中、已下载、折叠态）与更新弹窗各状态
      window.events = [];
      const updAvailable = { phase: 'available', currentVersion: '2.2.7', latestVersion: '2.2.8', releaseNotes: '- Fix A | Feature B', releaseDate: '2026-11-25T00:00:00Z', releaseUrl: 'https://github.com/Qingxuan365/oneAI/releases/tag/v2.2.8', canAutoUpdate: true };
      window.drawSidebarUpdate(false, updAvailable, ''); await wait(60);
      const updBadge = document.querySelector('[data-update-badge]');
      check('expanded sidebar shows clickable update badge for available update', Boolean(updBadge) && updBadge.textContent.includes('v2.2.8') && getComputedStyle(updBadge).webkitAppRegion === 'no-drag' && (updBadge.click(), window.events.includes('open-update')));
      window.drawSidebarUpdate(false, updAvailable, '2.2.8'); await wait(60);
      check('sidebar hides update badge when latest version is ignored', !document.querySelector('[data-update-badge]'));
      window.drawSidebarUpdate(true, updAvailable, ''); await wait(60);
      check('collapsed sidebar shows update badge button', Boolean(document.querySelector('[data-update-badge]')));
      window.drawSidebarUpdate(false, { ...updAvailable, phase: 'downloaded' }, '2.2.8'); await wait(60);
      check('downloaded update badge stays visible even if version was ignored', Boolean(document.querySelector('[data-update-badge]')) && document.querySelector('[data-update-badge]').textContent.includes('重启更新'));

      window.events = [];
      window.drawUpdateModal(updAvailable); await wait(60);
      const updDialog = document.querySelector('[role="dialog"]');
      check('UpdateModal renders version diff, release notes and triggers download/ignore/release actions', updDialog.textContent.includes('v2.2.7') && updDialog.textContent.includes('v2.2.8') && updDialog.textContent.includes('Feature B')
        && ([...updDialog.querySelectorAll('button')].find(b => b.textContent.includes('下载更新')).click(), window.events.includes('update-download'))
        && ([...updDialog.querySelectorAll('button')].find(b => b.textContent.includes('忽略此版本')).click(), window.events.includes('update-ignore:2.2.8'))
        && ([...updDialog.querySelectorAll('button')].find(b => b.textContent.includes('发布页')).click(), window.events.includes('update-release')));
      window.drawUpdateModal({ ...updAvailable, phase: 'downloading', progress: { percent: 45, transferred: 45 * 1024 * 1024, total: 100 * 1024 * 1024, bytesPerSecond: 5 * 1024 * 1024 } }); await wait(60);
      check('UpdateModal shows download progress bar and speed', document.querySelector('[data-update-progress]')?.textContent.includes('45%') && document.querySelector('[data-update-progress]')?.textContent.includes('5.0 MiB/s'));
      window.events = [];
      window.drawUpdateModal({ ...updAvailable, phase: 'downloaded' }); await wait(60);
      check('UpdateModal triggers install on downloaded state', ([...document.querySelectorAll('[role="dialog"] button')].find(b => b.textContent.includes('立即重启并安装')).click(), window.events.includes('update-install')));
      window.clearRoot();
      return checks;
    })()\`));
    result.push(...await win.webContents.executeJavaScript(\`(async () => {
      const checks = [];
      const check = (name, ok) => checks.push({ name, ok: Boolean(ok) });
      const wait = () => new Promise(resolve => setTimeout(resolve, 30));
      const clis = ['claude', 'codex', 'agy', 'kimi'];
      const cwd = 'D:/workbench-shell-check';
      const row = id => document.querySelector('[data-task-id="' + id + '"]');
      const running = id => row(id)?.querySelector('[data-task-neon="running"]');
      const api = window.electronAPI;
      // 只有 workbench-shell-check 是 Git 仓库，用来核对目录树按自身文件夹取分支
      const originalGetGitBranches = api.getGitBranches;
      const isRepoFolder = (dir) => dir.toLowerCase().split(String.fromCharCode(92)).join('/') === 'd:/workbench-shell-check';
      api.getGitBranches = async (dirs) => Object.fromEntries(dirs.map((d) => [d, isRepoFolder(d) ? 'main' : null]));
      const oldDateNow = Date.now;
      const oldSetInterval = window.setInterval;
      const oldClearInterval = window.clearInterval;
      const originalCreateOscillator = AudioContext.prototype.createOscillator;
      let now = Date.now();
      let tones = 0;
      let sampledIds = [];
      let activeShells = [];
      let delayedSample;
      let delaySample = false;
      let killedSessions = 0;
      const pickerWrites = [];
      const output = new Set();
      const exits = new Set();
      const subscribe = listeners => callback => { listeners.add(callback); return () => listeners.delete(callback); };
      let tickId = 0;
      const ticks = new Map();
      Date.now = () => now;
      window.setInterval = (fn, ms, ...args) => {
        if (ms !== 1000) return oldSetInterval(fn, ms, ...args);
        const id = --tickId;
        ticks.set(id, () => fn(...args));
        return id;
      };
      window.clearInterval = id => { if (!ticks.delete(id)) oldClearInterval(id); };
      AudioContext.prototype.createOscillator = function () {
        tones++;
        return originalCreateOscillator.call(this);
      };
      const advance = async (ms) => {
        now += ms;
        for (const tick of ticks.values()) tick();
        await wait();
      };
      try {
        localStorage.setItem('oneai_state_v2', JSON.stringify({
          tasks: clis.map(id => ({ id, groupId: id, title: id, status: 'stopped', cwd, createdAt: now })),
          folders: [{ path: cwd, isExpanded: true }],
          activeTaskId: clis[0], lastFolder: cwd, extraClis: [],
        }));
        localStorage.setItem('onedesktop_settings', JSON.stringify({ language: 'zh-CN', onboardingDone: true, taskDoneSoundEnabled: true }));
        localStorage.setItem('oneai_sidebar_collapsed', 'false');
        window.electronAPI = {
          ...api, detectClis: async () => [
            ...clis.map(id => ({ id, name: { agy: 'Antigravity' }[id] ?? id, command: id })),
            { id: 'opencode', name: 'OpenCode', command: 'opencode' },
            { id: 'qwen', name: 'Qwen Code', command: 'qwen' },
            { id: 'aider', name: 'Aider', command: 'aider' },
          ],
          selectWorkspaceDirectory: async () => cwd + '-second',
          // 「taken-app」视为已存在的同名文件夹；其余以 demo- 开头的新项目路径视为不存在
          validateWorkspaceDirectory: async (dir) => ({ ok: Boolean(dir) && !/demo-/.test(dir), path: dir }),
          createProject: async ({ parentDir, name, initGit, starterFiles, workflow, scaffold }) => {
            window.__createdProjects = (window.__createdProjects || []).concat([{ parentDir, name, initGit, starterFiles, workflow, scaffold }]);
            const bs = String.fromCharCode(92);
            const sep = parentDir.includes('/') ? '/' : bs;
            let trimmed = parentDir;
            while (trimmed.endsWith('/') || trimmed.endsWith(bs)) trimmed = trimmed.slice(0, -1);
            return { ok: true, path: trimmed + sep + name, gitInitialized: Boolean(initGit), ...(scaffold ? { scaffold: true } : {}) };
          },
          createSession: async () => ({ success: true }),
          killSession: () => { killedSessions++; },
          getAllQuotas: async () => ({
            codex: { cliId: 'codex', cliName: 'Codex', model: 'Codex Fixture', effort: 'high', status: 'normal', fiveHourPercent: 51, sevenDayPercent: 43 },
            agy: { cliId: 'agy', cliName: 'Antigravity', model: 'Gemini 4 Neon', effort: 'medium', status: 'normal', fiveHourPercent: 100, sevenDayPercent: 54 },
          }),
          onQuotaUpdate: () => () => {},
          getTaskSummaries: async tasks => Object.fromEntries(tasks.filter(task => task.includeUsage).map(task => [task.id, { usage: { model: undefined, effort: undefined, tokens: 123456, ctxPercent: 33 }, usageScope: 'task' }])),
          onSessionData: subscribe(output), onSessionExit: subscribe(exits),
          getSessionBuffer: async () => '', writeSession: async (id, text) => { pickerWrites.push([id, text]); return true; },
          resizeSession: async () => {}, setTitleBarOverlay: () => {},
          getSessionShellActivity: async ids => {
            sampledIds = ids;
            if (delaySample) return new Promise(resolve => { delayedSample = resolve; });
            return activeShells;
          },
        };
        await window.drawWorkbench();
        await wait();
        for (const id of clis.slice(1)) {
          row(id).querySelector('button').click();
          await wait();
        }
        activeShells = clis;
        for (let i = 0; i < 12; i++) await advance(1000);
        check('all four CLI sessions remain running for a silent shell', sampledIds.length === 4 && clis.every(id => running(id)));
        check('silent running shells suppress completion sounds and review marks', tones === 0 && clis.every(id => !row(id)?.textContent.includes('待查看')));
        activeShells = clis.slice(1);
        await advance(2000);
        await advance(5000);
        await advance(1000);
        check('ending a shell returns only its own session to waiting and plays one chime', row('claude')?.textContent.includes('等待输入') && clis.slice(1).every(id => running(id)) && tones === 2);
        await advance(6000);
        await advance(1000);
        check('finished background shell gets its review mark without repeating the chime', row('claude')?.textContent.includes('待查看') && tones === 2);
        now += 1100; // Let any terminal resize echo window expire before simulating command output.
        for (const callback of output) callback({ id: 'claude', data: 'Command started' });
        await wait();
        await advance(2000);
        delaySample = true;
        await advance(3000);
        check('a pending shell sample prevents a premature waiting state and chime', delayedSample && running('claude') && tones === 2);
        delaySample = false;
        activeShells = clis;
        delayedSample(activeShells);
        await wait();
        check('a positive shell result keeps the session in running without an extra chime', running('claude') && tones === 2);
        delaySample = true;
        await advance(2000);
        for (const callback of exits) callback({ id: 'codex', exitCode: 0 });
        await wait();
        check('terminal exit takes precedence immediately while a shell sample is pending', row('codex')?.textContent.includes('已停止') && !running('codex'));
        now += 1;
        row('codex').querySelector('button').click();
        await wait();
        delaySample = false;
        activeShells = clis.filter(id => id !== 'codex');
        delayedSample(clis);
        await wait();
        check('a pre-exit sample cannot promote a relaunched session from idle to running', row('codex')?.textContent.includes('空闲') && !running('codex'));
        check('terminal exit plays its own chime once while a sample is pending', tones === 4);
        await advance(6000);
        now += 1100;
        for (const callback of output) callback({ id: 'codex', data: 'Command started' });
        await wait();
        await advance(2000);
        delaySample = true;
        await advance(3000);
        delaySample = false;
        delayedSample(activeShells);
        await wait();
        check('a negative sample settles an already quiet session without waiting for another timer tick', row('codex')?.textContent.includes('等待输入') && tones === 6);
        activeShells = [];
        await advance(2000);
        await advance(15000);
        sampledIds = null;
        await advance(6000);
        check('settled idle/waiting sessions pause background WMI shell polling until new activity arrives', sampledIds === null);
        const modelPicker = document.querySelector('#oneai-statusbar button[aria-label="切换模型"]');
        const statusbar = document.getElementById('oneai-statusbar');
        check('Codex model and effort remain visible when the usage summary lacks model metadata', modelPicker?.textContent.includes('Codex Fixture') && statusbar.textContent.includes('high') && statusbar.textContent.includes('33%'));
        const previousWrites = pickerWrites.length;
        modelPicker.click(); await wait();
        const pickerConfirmation = () => statusbar.querySelector('button[aria-label="确认输入框为空后打开"]');
        check('native model picker prompts inline for an empty composer without writing any keys', Boolean(pickerConfirmation()) && pickerWrites.length === previousWrites);
        statusbar.querySelector('button[aria-label="取消切换模型"]').click(); await wait();
        check('canceling the model picker leaves terminal input intact', pickerWrites.length === previousWrites);
        const escape = String.fromCharCode(27);
        for (const callback of output) callback({ id: 'codex', data: escape + '[?1004h' });
        await wait();
        modelPicker.click(); await wait();
        const confirmation = pickerConfirmation();
        confirmation.focus();
        const beforeConfirmation = pickerWrites.length;
        confirmation.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
        await wait();
        const terminalInput = [...document.querySelectorAll('.xterm-helper-textarea')].find(node => node.closest('.xterm').getClientRects().length);
        terminalInput.dispatchEvent(new FocusEvent('focus'));
        await new Promise(resolve => setTimeout(resolve, 260));
        const confirmationWrites = pickerWrites.slice(beforeConfirmation);
        check('the terminal reports focus during mouse confirmation', confirmationWrites.some(([id, text]) => id === 'codex' && text === escape + '[I'));
        const dispatched = confirmationWrites.filter(([, text]) => text !== escape + '[I' && text !== escape + '[O');
        check('confirming the model picker submits only the native command to the current task', dispatched.length === 2 && dispatched[0][0] === 'codex' && dispatched[0][1] === '/model' && dispatched[1][0] === 'codex' && dispatched[1][1] === String.fromCharCode(13));
        check('model picker confirmation shows no command failure dialog', !document.querySelector('[role="dialog"]')?.textContent.includes('命令未发送'));
        row('agy').querySelector('button').click(); await wait();
        const geminiPicker = statusbar.querySelector('button[aria-label="切换模型"]');
        check('Antigravity exposes the displayed Gemini model as a clickable picker', geminiPicker?.textContent.includes('Gemini 4 Neon') && !geminiPicker.disabled);
        const beforeGeminiPicker = pickerWrites.length;
        geminiPicker?.click(); await wait();
        check('Antigravity waits for empty input confirmation before sending /model', Boolean(pickerConfirmation()) && pickerWrites.length === beforeGeminiPicker);
        pickerConfirmation()?.click();
        await new Promise(resolve => setTimeout(resolve, 260));
        check('Antigravity sends /model and Enter to its own terminal', JSON.stringify(pickerWrites.slice(beforeGeminiPicker)) === JSON.stringify([['agy', '/model'], ['agy', String.fromCharCode(13)]]));
        document.querySelector('button[aria-label="在 workbench-shell-check 中新建任务"]').click(); await wait();
        const radialPalette = document.querySelector('[data-cli-radial-palette]');
        const radialSectors = [...document.querySelectorAll('[data-radial-sector]')];
        const cliMenuButtons = [...document.querySelectorAll('[role="menuitem"][data-cli-menu-item]')];
        const paletteRect = radialPalette?.getBoundingClientRect();
        const paletteCenter = paletteRect ? { x: paletteRect.left + paletteRect.width / 2, y: paletteRect.top + paletteRect.width / 2 } : null;
        const radii = paletteCenter ? cliMenuButtons.map((node) => {
          const r = node.getBoundingClientRect();
          return Math.hypot(r.left + r.width / 2 - paletteCenter.x, r.top + r.height / 2 - paletteCenter.y);
        }) : [];
        check('folder plus opens a circular radial palette with evenly spaced CLI slots', Boolean(radialPalette) && radialSectors.length === cliMenuButtons.length && radii.length >= 2 && (Math.max(...radii) - Math.min(...radii)) < 3);
        const cliMenuNames = cliMenuButtons.map(node => node.querySelector('span.truncate')?.textContent);
        check('folder plus sorts CLIs alphabetically by name and ends the list with the terminal', cliMenuNames.join('|') === 'Aider|Antigravity|Claude Code|Codex|Kimi Code|OpenCode|Qwen Code|系统终端');
        const firstCliItem = cliMenuButtons[0];
        const neonRing = firstCliItem?.querySelector('[data-cli-menu-neon]');
        const menuEl = document.querySelector('[role="menu"]');
        check('folder plus CLI items carry a neon ring element that stays hidden until hover/focus without horizontal overflow', Boolean(firstCliItem?.classList.contains('cli-menu-neon-item')) && Boolean(neonRing) && getComputedStyle(neonRing).opacity === '0' && menuEl.scrollWidth <= menuEl.clientWidth);
        const pin = name => document.querySelector('[role="menuitemcheckbox"][aria-label="置顶 ' + name + '"]');
        const menuCliIds = () => [...document.querySelectorAll('[role="menuitem"][data-cli-menu-item]')].map(node => node.dataset.cliMenuItem);
        const taskCount = document.querySelectorAll('aside [data-task-id]').length;
        menuEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
        firstCliItem.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
        check('the CLI pin button is reachable with menu arrow keys', document.activeElement === pin('Aider'));
        pin('Qwen Code').click(); await wait();
        pin('Codex').click(); await wait();
        check('pinning keeps the menu open and floats selected CLIs to the top without launching a task',
          menuCliIds().slice(0, 3).join('|') === 'codex|qwen|aider' && pin('Qwen Code').getAttribute('aria-checked') === 'true'
            && document.querySelectorAll('aside [data-task-id]').length === taskCount);
        document.body.click(); await wait();
        document.querySelector('[data-sidebar-new-project]').click();
        await wait();
        const projectDialog = () => document.querySelector('[role="dialog"][aria-labelledby="new-project-modal-title"]');
        check('clicking sidebar New project opens the create project modal', Boolean(projectDialog()));
        projectDialog().querySelector('[data-project-mode="existing"]').click(); await wait();
        [...projectDialog().querySelectorAll('button')].find(button => button.textContent.includes('浏览')).click(); await wait();
        [...projectDialog().querySelectorAll('button')].find(button => button.textContent.includes('打开文件夹')).click(); await wait();
        check('opening an existing folder closes the project modal', !projectDialog());
        document.querySelector('button[aria-label="在 workbench-shell-check-second 中新建任务"]').click(); await wait();
        check('another folder shares the CLI pin order', menuCliIds().slice(0, 3).join('|') === 'codex|qwen|aider');
        pin('Codex').click(); await wait();
        check('unpinning restores the CLI to its alphabetical position',
          menuCliIds().slice(0, 5).join('|') === 'qwen|aider|agy|claude|codex' && pin('Codex').getAttribute('aria-checked') === 'false');
        document.body.click(); await wait();
        row('codex').querySelector('button').click(); await wait();
        const tonesBeforeExit = tones;
        for (const callback of exits) callback({ id: 'codex', exitCode: 0 });
        await wait();
        check('a task that already reached waiting can emit a separate chime on exit', row('codex')?.textContent.includes('已停止') && tones === tonesBeforeExit + 2);
        row('codex').querySelector('button').click(); await wait();
        const dashboardNav = document.querySelector('[data-dashboard-nav]');
        const homeNav = document.querySelector('[data-home-nav]');
        const terminal = [...document.querySelectorAll('.xterm')].find(node => node.getClientRects().length);
        const runningNav = document.querySelector('[data-running-nav]');
        check('Dashboard, Running and Home sit in one row in that order and fill it', dashboardNav.nextElementSibling === runningNav && runningNav.nextElementSibling === homeNav
          && runningNav.getBoundingClientRect().left >= dashboardNav.getBoundingClientRect().right && homeNav.getBoundingClientRect().left >= runningNav.getBoundingClientRect().right
          && !homeNav.nextElementSibling && Math.abs(homeNav.getBoundingClientRect().top - dashboardNav.getBoundingClientRect().top) < 1);
        runningNav.click(); await wait();
        const overviewCard = document.querySelector('[data-running-overview] [data-running-card]');
        check('in the app the Running entry opens the overview over a still-mounted terminal',
          Boolean(overviewCard) && runningNav.getAttribute('aria-current') === 'page' && Boolean(terminal?.isConnected));
        overviewCard?.click(); await wait();
        check('clicking an overview card closes the overview and shows that task terminal',
          !document.querySelector('[data-running-overview]') && !runningNav.hasAttribute('aria-current') && Boolean([...document.querySelectorAll('.xterm')].find(node => node.getClientRects().length)));
        document.querySelector('header button[aria-label="在终端中搜索"]').click(); await wait();
        homeNav.click(); await wait();
        check('Home from a task shows the start page and keeps the terminal mounted', homeNav.getAttribute('aria-current') === 'page' && document.querySelector('main h2')?.textContent === 'OneAI 工作台' && !document.querySelector('main input[aria-label="在终端中搜索"]') && terminal?.isConnected && !terminal.getClientRects().length && killedSessions === 0);
        check('the Home card shows the same selected state as Dashboard while on the start page',
          homeNav.getAttribute('aria-current') === 'page' && homeNav.classList.contains('sidebar-nav-card-active') && !dashboardNav.classList.contains('sidebar-nav-card-active'));
        dashboardNav.click(); await wait();
        check('Dashboard and Home have mutually exclusive active states', dashboardNav.getAttribute('aria-current') === 'page' && !homeNav.hasAttribute('aria-current')
          && dashboardNav.classList.contains('sidebar-nav-card-active') && !homeNav.classList.contains('sidebar-nav-card-active'));
        homeNav.click(); await wait();
        check('Home returns from Dashboard to the start page', homeNav.getAttribute('aria-current') === 'page' && !dashboardNav.hasAttribute('aria-current') && document.querySelector('main h2')?.getClientRects().length > 0);
        const homeWorkflowCards = [...document.querySelectorAll('[data-home-workflow]')];
        check('start page New project section shows coding, video and writing cards',
          document.querySelector('[data-empty-new-project]')?.textContent.includes('新建项目')
          && homeWorkflowCards.map(node => node.dataset.homeWorkflow).join('|') === 'code|video|writing'
          && homeWorkflowCards[1].textContent.includes('视频创作') && homeWorkflowCards[2].textContent.includes('写作'));
        homeWorkflowCards[1].click(); await wait();
        check('the video card opens the project dialog with Video preselected and the video template listed',
          projectDialog()?.querySelector('[data-project-workflow="video"]')?.getAttribute('aria-checked') === 'true'
          && projectDialog().querySelector('[data-project-template-files]')?.textContent.includes('script.md')
          && !projectDialog().querySelector('[data-project-option="agents"]')
          && Boolean(projectDialog().querySelector('[data-project-option="remotion-scaffold"]')));
        projectDialog().querySelector('[data-project-option="remotion-scaffold"]').click(); await wait();
        projectDialog().querySelector('[data-video-workflow="openchatcut"]').click(); await wait();
        check('switching to OpenChatCut replaces the template and clears the Remotion scaffold',
          projectDialog().querySelector('[data-video-workflow="openchatcut"]').getAttribute('aria-checked') === 'true'
          && projectDialog().querySelector('[data-project-template-files]')?.textContent.includes('edit-brief.md')
          && !projectDialog().querySelector('[data-project-option="remotion-scaffold"]'));
        projectDialog().querySelector('[data-video-workflow="remotion"]').click(); await wait();
        check('switching back to Remotion restores the template without re-enabling its scaffold',
          projectDialog().querySelector('[data-project-template-files]')?.textContent.includes('script.md')
          && projectDialog().querySelector('[data-project-option="remotion-scaffold"]')?.getAttribute('aria-checked') === 'false');
        [...projectDialog().querySelectorAll('button')].find(button => button.textContent.trim() === '取消').click(); await wait();
        document.querySelector('[data-home-workflow="code"]').click(); await wait();
        check('clicking the coding card opens the create project modal in create mode with Coding selected',
          Boolean(projectDialog()) && projectDialog().querySelector('[data-project-mode="create"]')?.getAttribute('aria-selected') === 'true'
          && projectDialog().querySelector('[data-project-workflow="code"]')?.getAttribute('aria-checked') === 'true'
          && !projectDialog().querySelector('[data-project-option="remotion-scaffold"]'));
        const nameInput = projectDialog().querySelector('#new-project-name');
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(nameInput, 'demo-project');
        nameInput.dispatchEvent(new Event('input', { bubbles: true })); await wait();
        check('create project modal shows full target path preview',
          Boolean(projectDialog().querySelector('[data-project-preview-path]')?.textContent.includes('demo-project')));
        const typeProjectName = async (value) => {
          const input = projectDialog().querySelector('#new-project-name');
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
          input.dispatchEvent(new Event('input', { bubbles: true }));
          await settleTarget();
        };
        const targetStatus = () => projectDialog().querySelector('[data-project-target-status]')?.getAttribute('data-project-target-status');
        const settleTarget = async () => {
          await new Promise(resolve => setTimeout(resolve, 300));
          for (let i = 0; i < 40 && targetStatus() === 'checking'; i++) await new Promise(resolve => setTimeout(resolve, 100));
        };
        const projectSubmit = () => projectDialog().querySelector('[data-project-submit]');
        await settleTarget();
        check('a free project path is reported as available [' + targetStatus() + ']', targetStatus() === 'available' && !projectSubmit().disabled);
        await typeProjectName('bad:name');
        check('invalid project names are flagged while typing and block submit', targetStatus() === 'invalid-name' && projectSubmit().disabled
          && projectDialog().querySelector('#new-project-name').getAttribute('aria-invalid') === 'true');
        await typeProjectName('taken-app');
        check('an existing folder with the same name is detected before submit [' + targetStatus() + ']', targetStatus() === 'exists' && projectSubmit().disabled);
        projectDialog().querySelector('[data-project-open-existing]')?.click(); await wait();
        check('"open it instead" switches to the existing-folder mode with the path filled in',
          projectDialog().querySelector('[data-project-mode="existing"]').getAttribute('aria-selected') === 'true'
          && projectDialog().querySelector('#existing-project-dir').value.endsWith('taken-app'));
        projectDialog().querySelector('[data-project-mode="create"]').click(); await wait();
        await typeProjectName('demo-project');
        projectDialog().querySelector('[data-project-option="readme"]').click();
        projectDialog().querySelector('[data-project-option="agents"]').click(); await wait();
        check('starter file cards toggle independently, even when clicked back to back',
          projectDialog().querySelector('[data-project-option="readme"]').getAttribute('aria-checked') === 'true'
          && projectDialog().querySelector('[data-project-option="agents"]').getAttribute('aria-checked') === 'true'
          && projectDialog().querySelector('[data-project-option="gitignore"]').getAttribute('aria-checked') === 'false');
        const startCli = projectDialog().querySelector('[data-project-start-cli] [data-project-cli]:not([data-project-cli=""])');
        const startCliId = startCli.getAttribute('data-project-cli');
        startCli.click(); await wait();
        check('choosing a CLI to start turns the submit button into create-and-start',
          startCli.getAttribute('aria-checked') === 'true' && projectSubmit().textContent.includes('创建并启动'));
        const tasksBeforeCreate = document.querySelectorAll('aside [data-task-id]').length;
        projectSubmit().click(); await new Promise(resolve => setTimeout(resolve, 300));
        check('submitting create project closes modal and adds folder to sidebar',
          !projectDialog()
          && Boolean(window.__createdProjects?.some(item => item.name === 'demo-project' && item.initGit === true && item.starterFiles?.join(',') === 'readme,agents' && item.workflow === 'code'))
          && Boolean(document.querySelector('button[aria-label="在 demo-project 中新建任务"]')));
        check('create-and-start launches the chosen CLI as a task in the new project',
          document.querySelectorAll('aside [data-task-id]').length === tasksBeforeCreate + 1
          && Boolean(document.querySelector('[data-task-id^="' + startCliId + '-task-"]')));
        document.querySelector('[data-home-workflow="code"]')?.click(); await wait();
        if (!projectDialog()) { document.querySelector('[data-sidebar-new-project]').click(); await wait(); }
        check('the project dialog remembers starter files and the CLI choice for next time',
          projectDialog().querySelector('[data-project-option="readme"]').getAttribute('aria-checked') === 'true'
          && projectDialog().querySelector('[data-project-cli="' + startCliId + '"]').getAttribute('aria-checked') === 'true');
        projectDialog().querySelector('[data-project-cli=""]').click(); await wait();
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await wait();
        if (projectDialog()) [...projectDialog().querySelectorAll('button')].find(button => button.textContent.trim() === '取消').click();
        await wait();
        {
          // 视频项目 + Remotion 脚手架：只建空目录、不 git init，创建后在系统终端里运行 create-video；侧栏显示类型标记，右键可改类型
          document.querySelector('[data-sidebar-new-project]').click(); await wait();
          check('the sidebar New project dialog defaults to the Coding type', projectDialog()?.querySelector('[data-project-workflow="code"]')?.getAttribute('aria-checked') === 'true');
          projectDialog().querySelector('[data-project-workflow="video"]').click(); await wait();
          projectDialog().querySelector('[data-video-aspect="9:16"]')?.click();
          projectDialog().querySelector('[data-video-fps="60"]')?.click(); await wait();
          check('video project dialog offers aspect ratio and frame rate presets before enabling scaffold',
            projectDialog()?.querySelector('[data-video-aspect="9:16"]')?.getAttribute('aria-checked') === 'true'
            && projectDialog()?.querySelector('[data-video-fps="60"]')?.getAttribute('aria-checked') === 'true');
          projectDialog().querySelector('[data-project-option="remotion-scaffold"]').click(); await wait();
          check('turning on Remotion scaffold hides manual video format presets', !projectDialog()?.querySelector('[data-video-format-picker]'));
          const gitCard = projectDialog().querySelector('[data-project-option="git"]');
          check('turning on the Remotion scaffold disables Git and starter files, hides start-CLI and explains why',
            gitCard.disabled && gitCard.getAttribute('aria-checked') === 'false'
            && !projectDialog().querySelector('[data-project-start-cli]')
            && Boolean(projectDialog().querySelector('[data-project-scaffold-note]'))
            && projectSubmit().textContent.includes('创建并运行脚手架'));
          await typeProjectName('demo clip');
          check('a project name create-video would reject blocks submit while the scaffold is on', targetStatus() === 'invalid-name' && projectSubmit().disabled);
          await typeProjectName('demo-clip');
          const tasksBeforeScaffold = document.querySelectorAll('aside [data-task-id]').length;
          projectSubmit().click(); await new Promise(resolve => setTimeout(resolve, 300));
          const created = window.__createdProjects?.find(item => item.name === 'demo-clip');
          check('the scaffold creates an empty video project without Git or starter files',
            !projectDialog() && created?.workflow === 'video' && created.scaffold === true && created.initGit === false && created.starterFiles?.length === 0);
          const clipRow = () => [...document.querySelectorAll('#oneai-sidebar [data-folder-row]')].find(node => node.querySelector('[data-folder-title]')?.textContent === 'demo-clip');
          check('the scaffold runs create-video in a new system terminal task inside the project',
            document.querySelectorAll('aside [data-task-id]').length === tasksBeforeScaffold + 1
            && Boolean(clipRow()?.querySelector('[data-task-id^="terminal-task-"]')));
          check('the new video project shows a Video badge in the sidebar', Boolean(clipRow()?.querySelector('[data-workflow-badge="video"]')));
          const clipHead = clipRow().querySelector('[data-folder-head]');
          clipHead.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 120, clientY: 200 })); await wait();
          const typeItems = [...document.querySelectorAll('[data-folder-workflow-menu] [role="menuitemradio"]')];
          check('the folder menu offers the three project types with the current one checked',
            typeItems.map(node => node.dataset.folderWorkflow).join('|') === 'code|video|writing'
            && typeItems.find(node => node.dataset.folderWorkflow === 'video')?.getAttribute('aria-checked') === 'true');
          typeItems.find(node => node.dataset.folderWorkflow === 'writing').click(); await wait();
          check('choosing Writing in the folder menu switches the sidebar badge',
            !document.querySelector('[data-folder-workflow-menu]') && Boolean(clipRow()?.querySelector('[data-workflow-badge="writing"]')));
          clipRow().querySelector('[data-folder-head]').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 120, clientY: 200 })); await wait();
          document.querySelector('[data-folder-workflow="code"]').click(); await wait();
          check('a coding project shows no type badge', !clipRow()?.querySelector('[data-workflow-badge]'));
        }
        row('codex').querySelector('button').click(); await wait();
        check('selecting a task after Home brings back the same terminal', !homeNav.hasAttribute('aria-current') && terminal?.getClientRects().length > 0 && killedSessions === 0);
        document.querySelector('header button[aria-label="折叠左侧导航栏"]').click(); await wait();
        const collapsedHome = document.querySelector('[data-home-nav]');
        collapsedHome.click(); await wait();
        check('collapsed sidebar keeps the Home icon and opens the start page', collapsedHome.getAttribute('aria-label') === '主页' && collapsedHome.getAttribute('aria-current') === 'page' && document.querySelector('main h2')?.getClientRects().length > 0);
        window.dispatchEvent(new Event('pagehide'));
        check('the exit save stores only the CLIs that are still pinned',
          JSON.parse(localStorage.getItem('onedesktop_settings')).pinnedCliIds.join('|') === 'qwen');
        window.clearRoot();
        localStorage.setItem('oneai_sidebar_collapsed', 'false');
        await window.drawWorkbench(); await wait();
        document.querySelector('button[aria-label="在 workbench-shell-check 中新建任务"]').click(); await wait();
        check('a fresh app mount restores the saved CLI pins and order',
          menuCliIds()[0] === 'qwen' && pin('Qwen Code').getAttribute('aria-checked') === 'true');
        {
          // 历史会话与项目目录树都是右侧抽屉：打开其中一个时关闭另一个，不得叠在一起
          const dialogTitles = () => [...document.querySelectorAll('[role="dialog"]')].filter((d) => !d.closest('[data-exit-ghost]')).map((d) => document.getElementById(d.getAttribute('aria-labelledby') || '')?.textContent?.trim() || '');
          const treeOpen = () => Boolean(document.querySelector('[role="dialog"] button[aria-label="最大化目录树"]'));
          check('sidebar shows the Projects title with the open project count, a labeled History button and a labeled Settings button',
            document.querySelector('[data-sidebar-projects-title]')?.textContent === '项目（' + document.querySelectorAll('#oneai-sidebar [data-folder-row]').length + '）'
            && document.querySelector('[data-sidebar-history]')?.textContent.trim() === '历史'
            && document.querySelector('[data-sidebar-settings]')?.textContent.trim() === '设置');
          document.querySelector('[data-sidebar-history]').click(); await wait(400);
          const historyFirst = dialogTitles().includes('历史会话');
          document.querySelector('[data-folder-open-tree]').click(); await wait(500);
          check('opening a folder project tree while history is open closes history instead of stacking drawers',
            historyFirst && document.getElementById('workspace-file-slot')?.childElementCount > 0 && !dialogTitles().includes('历史会话'));
          document.querySelector('[data-folder-open-tree]').click(); await wait(400);
          window.dispatchEvent(new KeyboardEvent('keydown', { key: 'E', code: 'KeyE', ctrlKey: true, shiftKey: true, bubbles: true })); await wait(500);
          check('Ctrl+Shift+E also opens the project tree maximized in the main area', document.getElementById('workspace-file-slot')?.childElementCount > 0 && !document.querySelector('.drawer-panel'));
          document.querySelector('[data-sidebar-history]').click(); await wait(500);
          check('opening history while the project tree is open closes the tree',
            dialogTitles().includes('历史会话') && !treeOpen() && document.getElementById('workspace-file-slot')?.childElementCount === 0);
          window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await wait(300);
          // 点侧栏文件夹名：目录树直接最大化占满右侧主区域（不弹抽屉），再点同一文件夹关闭
          const slot = () => document.getElementById('workspace-file-slot');
          const folderBtn = document.querySelector('[data-folder-open-tree]');
          folderBtn.click(); await wait(500);
          check('clicking a sidebar folder name shows its project tree maximized in the main area without a drawer dialog',
            slot()?.childElementCount > 0 && !document.querySelector('[role="dialog"] button[aria-label="最大化目录树"]') && !document.querySelector('.drawer-panel'));
          check('the maximized project tree has no standing hint bar above the status bar', slot()?.childElementCount > 0 && !slot().querySelector('[data-tree-status]'));
          folderBtn.click(); await wait(500);
          check('clicking the same folder name again closes the maximized project tree', slot()?.childElementCount === 0);
          folderBtn.click(); await wait(500);
          const taskCard = document.querySelector('#oneai-sidebar [data-task-id] button');
          taskCard?.click(); await wait(500);
          check('clicking a task card while the project tree fills the main area returns to that task CLI panel', Boolean(taskCard) && slot()?.childElementCount === 0);
          // 目录树占满主区域时，点「主页」要关掉目录树并回到启动页
          folderBtn.click(); await wait(500);
          const treeShownBeforeHome = slot()?.childElementCount > 0;
          document.querySelector('[data-home-nav]')?.click(); await wait(500);
          check('clicking Home while the project tree fills the main area closes the tree and shows the start page',
            treeShownBeforeHome && slot()?.childElementCount === 0 && document.querySelector('main h2')?.textContent === 'OneAI 工作台' && document.querySelector('main h2').getClientRects().length > 0);
          taskCard?.click(); await wait(500);
          // 目录树占满主区域时，从文件夹「+」新建任务也要切回新任务的终端
          folderBtn.click(); await wait(500);
          const treeShownBeforeCreate = slot()?.childElementCount > 0;
          const taskCountBefore = document.querySelectorAll('#oneai-sidebar [data-task-id]').length;
          folderBtn.closest('[data-folder-row]').querySelector('button[aria-haspopup="menu"]').click(); await wait(300);
          const newTaskItem = [...document.querySelectorAll('[role="menuitem"][data-cli-menu-item]')].pop();
          newTaskItem?.click(); await wait(800);
          check('creating a task from the folder plus while the project tree fills the main area switches to the new task CLI panel',
            treeShownBeforeCreate && Boolean(newTaskItem) && document.querySelectorAll('#oneai-sidebar [data-task-id]').length === taskCountBefore + 1 && slot()?.childElementCount === 0);
          // 当前任务在 Git 仓库里时，打开另一个非 Git 文件夹的目录树：不显示分支、不读取分支列表、不显示报错
          {
            const isRepoRow = (rowEl) => rowEl.dataset.folderKey.endsWith('workbench-shell-check');
            const repoRow = [...document.querySelectorAll('#oneai-sidebar [data-folder-row]')].find(isRepoRow);
            const repoTaskBtn = repoRow?.querySelector('[data-task-id] button');
            repoTaskBtn?.click(); await wait(400);
            // 用「新建项目 → 打开已有文件夹」再加一个非 Git 文件夹
            if (![...document.querySelectorAll('#oneai-sidebar [data-folder-row]')].some((rowEl) => !isRepoRow(rowEl))) {
              document.querySelector('[data-sidebar-new-project]')?.click(); await wait(200);
              const dialog = document.querySelector('[role="dialog"][aria-labelledby="new-project-modal-title"]');
              dialog?.querySelector('[data-project-mode="existing"]')?.click(); await wait(100);
              [...(dialog?.querySelectorAll('button') || [])].find((button) => button.textContent.includes('浏览'))?.click(); await wait(100);
              [...(dialog?.querySelectorAll('button') || [])].find((button) => button.textContent.includes('打开文件夹'))?.click(); await wait(300);
            }
            repoRow?.querySelector('[data-task-id] button')?.click(); await wait(400);
            const listedRoots = [];
            const originalList = api.listLocalGitBranches;
            api.listLocalGitBranches = async (root) => { listedRoots.push(root); return { ok: false, error: 'fatal: not a git repository' }; };
            const otherFolderBtn = [...document.querySelectorAll('#oneai-sidebar [data-folder-row]')]
              .find((rowEl) => !isRepoRow(rowEl))?.querySelector('[data-folder-open-tree]');
            otherFolderBtn?.click(); await wait(600);
            const slotText = slot()?.textContent || '';
            check('the project tree of a non-Git folder shows no branch and no branch error even when the current task is in a Git repository',
              Boolean(repoTaskBtn) && Boolean(otherFolderBtn) && slot()?.childElementCount > 0
              && !slot().querySelector('select[title^="Git 分支"], [title^="Git 分支"]') && !slotText.includes('无法读取本地 Git 分支') && listedRoots.length === 0);
            otherFolderBtn?.click(); await wait(400);
            const repoFolderBtn = repoRow?.querySelector('[data-folder-open-tree]');
            repoFolderBtn?.click(); await wait(600);
            check('the project tree of a Git folder still shows its own branch', Boolean(slot()?.querySelector('[title="Git 分支：main"]')));
            repoFolderBtn?.click(); await wait(400);
            api.listLocalGitBranches = originalList;

            // 目录树三栏视图与右侧可折叠 CLI 面板（默认收缩、点击展开、三栏几何、Escape 隔离、插入路径自动展开、设置默认展开）
            const prevTreeList = window.electronAPI.listDirectory;
            const prevTreeRead = window.electronAPI.readPreviewFile;
            window.electronAPI.listDirectory = async (rootPath) => ({
              ok: true,
              rootPath,
              dirPath: rootPath,
              entries: [
                { name: 'notes.md', relPath: 'notes.md', fullPath: rootPath + '/notes.md', isDir: false },
                { name: 'app.ts', relPath: 'app.ts', fullPath: rootPath + '/app.ts', isDir: false },
              ],
            });
            window.electronAPI.readPreviewFile = async (_cwd, file) => ({
              kind: 'text',
              path: file,
              size: 32,
              content: file.endsWith('.md') ? '# Notes' + String.fromCharCode(10, 10) + 'Hello world' : 'export const x = 1;',
            });
            try {
              const termHostBefore = document.querySelector('[data-workspace-cli-pane] .term-host');
              repoFolderBtn?.click(); await wait(500);
              const cliPane = () => document.querySelector('[data-workspace-cli-pane]');
              const cliToggle = () => document.querySelector('[data-cli-pane-toggle]');
              check('opening the project tree collapses the right CLI pane by default while keeping TerminalViewport mounted',
                Boolean(document.querySelector('[data-file-workspace]'))
                && cliPane()?.getAttribute('data-collapsed') === 'true'
                && cliToggle()?.getAttribute('aria-expanded') === 'false'
                && document.querySelector('[data-workspace-cli-pane] .term-host') === termHostBefore);

              document.querySelector('[data-tree-path="notes.md"] button[role="treeitem"]')?.click(); await wait(300);
              cliToggle()?.click(); await wait(250);
              const treeRect = document.querySelector('[data-tree-pane]')?.getBoundingClientRect();
              const previewRect = document.querySelector('[data-file-workspace] aside[aria-label="文件预览"]')?.getBoundingClientRect();
              const cliPaneRect = cliPane()?.getBoundingClientRect();
              check('expanding the right CLI pane arranges tree, preview and CLI side by side without horizontal overflow',
                cliToggle()?.getAttribute('aria-expanded') === 'true'
                && Boolean(treeRect && previewRect && cliPaneRect)
                && treeRect.width > 100 && previewRect.width > 100 && cliPaneRect.width >= 320
                && treeRect.right <= previewRect.left + 1 && previewRect.right <= cliPaneRect.left + 1
                && document.documentElement.scrollWidth <= window.innerWidth
                && document.querySelector('[data-workspace-cli-pane] .term-host') === termHostBefore);

              const activeBar = () => document.querySelector('[data-cli-active-file-bar]');
              const autoAttachBtn = () => document.querySelector('[data-cli-auto-attach]');
              const autoAttachBefore = autoAttachBtn()?.getAttribute('aria-pressed');
              autoAttachBtn()?.click(); await wait(120);
              const autoAttachAfter = autoAttachBtn()?.getAttribute('aria-pressed');
              autoAttachBtn()?.click(); await wait(120);
              check('CLI pane shows active open file bar and toggles auto-attach state',
                Boolean(activeBar()?.textContent?.includes('notes.md'))
                && autoAttachBefore === 'true' && autoAttachAfter === 'false'
                && autoAttachBtn()?.getAttribute('aria-pressed') === 'true');

              document.querySelector('[data-preview-reveal-in-tree]')?.click(); await wait(200);
              check('clicking filename in preview header highlights the target file in the tree',
                document.querySelector('[data-tree-path="notes.md"]')?.getAttribute('data-tree-revealed') === 'true');

              const writesBefore = pickerWrites.length;
              document.querySelector('[data-cli-insert-active-file]')?.click(); await wait(120);
              check('clicking active-file insert button writes the relative path into the active terminal',
                pickerWrites.slice(writesBefore).some(([, text]) => String(text || '').includes('notes.md')));

              document.querySelector('[data-cli-active-file-jump]')?.click(); await wait(200);
              check('clicking active-file chip in CLI pane highlights the target file in the tree',
                document.querySelector('[data-tree-path="notes.md"]')?.getAttribute('data-tree-revealed') === 'true');

              termHostBefore?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); await wait(150);
              check('Escape inside the right CLI pane does not close the embedded file workspace',
                slot()?.childElementCount > 0);
              const fwEl = document.querySelector('[data-file-workspace]');
              fwEl?.focus();
              fwEl?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); await wait(350);
              check('Escape inside the file workspace closes the project tree',
                slot()?.childElementCount === 0);

              repoFolderBtn?.click(); await wait(500);
              check('reopening the project tree resets the right CLI pane back to collapsed default',
                cliToggle()?.getAttribute('aria-expanded') === 'false');
              document.querySelector('[data-tree-path="notes.md"] button[aria-label="插入路径到当前终端"]')?.click(); await wait(250);
              check('inserting a path from the project tree automatically expands the collapsed right CLI pane',
                cliToggle()?.getAttribute('aria-expanded') === 'true');

              // 从 Git 提交窗口返回目录树：保留用户手动展开的 CLI 面板，不重置为默认收起
              const treeCommitTrigger = document.querySelector('[data-file-workspace] button[data-git-commit-trigger]');
              treeCommitTrigger?.click(); await wait(500);
              const treeClosedForCommit = slot()?.childElementCount === 0;
              window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await wait(500);
              check('returning from the Git commit dialog keeps the manually expanded right CLI pane',
                Boolean(treeCommitTrigger) && treeClosedForCommit && slot()?.childElementCount > 0
                && cliToggle()?.getAttribute('aria-expanded') === 'true');

              // 目录树换到另一个项目：该项目有存活任务时 CLI 面板切到它；没有时保留当前任务、提示不一致，插入路径改用绝对路径
              const otherRow = otherFolderBtn?.closest('[data-folder-row]');
              const otherHasAliveTask = Boolean(otherRow?.querySelector('[data-task-id]'));
              otherFolderBtn?.click(); await wait(500);
              const mismatchNotice = () => document.querySelector('[data-cli-pane-mismatch]');
              if (otherHasAliveTask) {
                check('switching the tree to another project switches the CLI pane to that project task',
                  slot()?.childElementCount > 0 && !mismatchNotice());
              } else {
                check('a tree of a project without running tasks warns that the CLI task belongs to another project',
                  slot()?.childElementCount > 0 && cliToggle()?.getAttribute('aria-expanded') === 'true' && Boolean(mismatchNotice()));
                const crossWritesBefore = pickerWrites.length;
                document.querySelector('[data-tree-path="notes.md"] button[aria-label="插入路径到当前终端"]')?.click(); await wait(200);
                check('inserting a path from another project tree writes an absolute path instead of a misleading relative one',
                  pickerWrites.slice(crossWritesBefore).some(([, text]) => {
                    const written = String(text || '').trim();
                    return written.includes('notes.md') && written !== 'notes.md';
                  }));
              }
              repoFolderBtn?.click(); await wait(500);
              check('switching the tree back to the task project clears the mismatch warning',
                slot()?.childElementCount > 0 && !mismatchNotice());

              repoFolderBtn?.click(); await wait(350);
              document.querySelector('[data-sidebar-settings]')?.click(); await wait(250);
              [...document.querySelectorAll('[role="tab"]')].find((el) => el.textContent.includes('终端'))?.click(); await wait(120);
              const defaultCollapseSwitch = document.querySelector('[role="switch"][aria-label="查看目录树时默认收起右侧 CLI"]');
              defaultCollapseSwitch?.click(); await wait(120);
              [...document.querySelectorAll('[role="dialog"] button')].find((b) => b.textContent.trim() === '完成')?.click(); await wait(200);
              repoFolderBtn?.click(); await wait(500);
              check('disabling default collapse in Settings opens the right CLI pane expanded immediately',
                cliToggle()?.getAttribute('aria-expanded') === 'true');

              repoFolderBtn?.click(); await wait(350);
              document.querySelector('[data-sidebar-settings]')?.click(); await wait(200);
              [...document.querySelectorAll('[role="tab"]')].find((el) => el.textContent.includes('终端'))?.click(); await wait(120);
              document.querySelector('[role="switch"][aria-label="查看目录树时默认收起右侧 CLI"]')?.click(); await wait(120);
              [...document.querySelectorAll('[role="dialog"] button')].find((b) => b.textContent.trim() === '完成')?.click(); await wait(200);

              // 插入路径失败（当前任务未运行）：目录树提示失败，不再显示「已插入」
              window.drawTreeCliPane(false, Promise.resolve(false)); await wait(400);
              document.querySelector('[data-tree-path="notes.md"] button[aria-label="插入路径到当前终端"]')?.click(); await wait(120);
              const insertStatus = document.querySelector('[data-tree-status]')?.textContent || '';
              check('a failed path insert shows an error instead of the inserted confirmation',
                insertStatus.includes('终端未接收内容') && !insertStatus.includes('已插入路径到终端'));
            } finally {
              window.electronAPI.listDirectory = prevTreeList;
              window.electronAPI.readPreviewFile = prevTreeRead;
            }
          }
        }
        window.clearRoot();
        // 高频创建、reset 并立即移除终端：xterm 5 Viewport 的 setTimeout / rAF 同步回调不得抛出 dimensions 异常
        const errorsBeforeDisposeStress = window.uncaughtErrors.length;
        for (let i = 0; i < 30; i++) {
          window.drawTerm('dispose-stress-' + i);
          window.drawTerm('dispose-replace-' + i);
          const host = document.body.appendChild(document.createElement('div'));
          host.style.cssText = 'position:fixed;left:0;top:0;width:400px;height:200px';
          const rawTerm = new window.TerminalCtor({ cols: 40, rows: 10 });
          rawTerm.open(host);
          rawTerm.reset();
          host.remove();
          window.disposeTerminalSafely(rawTerm);
          if (i % 5 === 0) await new Promise(r => setTimeout(r, 1));
        }
        await new Promise(r => setTimeout(r, 120));
        check('rapid terminal create, reset and disposal triggers no xterm dimensions error',
          window.uncaughtErrors.length === errorsBeforeDisposeStress);
        const dpr4k = window.resolveAmbientDpr(3840, 2160);
        const dpr1440 = window.resolveAmbientDpr(1440, 900);
        check('ambient weather DPR caps 4K backing pixel budget while keeping 1440p sharp',
          3840 * 2160 * dpr4k * dpr4k <= 2_500_000 && dpr4k >= 0.5 && dpr1440 >= 1);

        // 1. Markdown 字数与阅读时长：预览头部展示字数与估算时间
        window.events.length = 0;
        const prevReadPreviewFile = window.electronAPI.readPreviewFile;
        window.electronAPI.readPreviewFile = async (_cwd, filePath) => ({
          kind: 'text',
          path: filePath,
          size: 512,
          content: '# 标题' + String.fromCharCode(10, 10) + '文'.repeat(420),
        });
        window.drawPreview(undefined, 1, false, 420, null, 'draft.md');
        await wait(250);
        const mdBadge = document.querySelector('[data-preview-md-stats]');
        check('Markdown preview header shows word count and reading time',
          Boolean(mdBadge) && mdBadge.textContent.includes('422') && mdBadge.textContent.includes('2'));
        window.electronAPI.readPreviewFile = prevReadPreviewFile;

        // 2. 侧栏「新建项目」右对齐项目卡片，非首位项目带一键置顶按钮
        window.events.length = 0;
        window.drawSidebar();
        await wait(100);
        const newProjRect = document.querySelector('[data-sidebar-new-project]')?.getBoundingClientRect();
        const firstFolderRow = document.querySelectorAll('[data-folder-row]')[0];
        const secondFolderRow = document.querySelectorAll('[data-folder-row]')[1];
        const firstFolderRect = firstFolderRow?.getBoundingClientRect();
        check('Sidebar new-project button aligns flush with project cards right edge',
          Boolean(newProjRect && firstFolderRect) && Math.abs(newProjRect.right - firstFolderRect.right) <= 1);
        check('Every project row has a pin toggle, unpinned ones are not pressed',
          Boolean(firstFolderRow?.querySelector('[data-folder-pin-top]')) && secondFolderRow?.querySelector('[data-folder-pin-top]')?.getAttribute('aria-pressed') === 'false');
        secondFolderRow?.querySelector('[data-folder-pin-top]')?.click();
        check('Clicking the pin toggle asks to pin that folder', window.events.includes('pin-folder:D:/sports'));
        // 已置顶的项目常显实心图钉，再点一次是取消置顶；右键菜单显示「取消置顶项目」
        window.sidebarFolders = [{ path: 'D:/sports', isExpanded: true, pinned: true }, { path: 'D:/GitHub/OneAI', isExpanded: true }];
        window.events.length = 0;
        window.drawSidebar();
        await wait(100);
        const pinnedBtn = document.querySelectorAll('[data-folder-row]')[0]?.querySelector('[data-folder-pin-top]');
        check('A pinned project shows a pressed, always-visible pin that unpins on click',
          pinnedBtn?.getAttribute('aria-pressed') === 'true' && pinnedBtn?.getAttribute('data-pinned') === 'true' && !pinnedBtn.className.includes('opacity-0'));
        pinnedBtn?.click();
        check('Clicking a pinned project pin toggles it back', window.events.includes('pin-folder:D:/sports'));
        document.querySelectorAll('[data-folder-row]')[0]?.querySelector('[data-folder-head]')?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 60, clientY: 60 }));
        await wait(100);
        const unpinItem = [...document.querySelectorAll('[role=menuitem]')].find((el) => el.textContent.includes('取消置顶项目'));
        check('Context menu of a pinned project offers unpin', Boolean(unpinItem));
        unpinItem?.click();
        check('Unpin menu item toggles the folder pin', window.events.filter((e) => e === 'pin-folder:D:/sports').length === 2);
        window.sidebarFolders = undefined;
      } catch (error) {
        console.error(error.stack);
        throw error;
      } finally {
        window.clearRoot();
        window.electronAPI = api;
        api.getGitBranches = originalGetGitBranches;
        Date.now = oldDateNow;
        window.setInterval = oldSetInterval;
        window.clearInterval = oldClearInterval;
        AudioContext.prototype.createOscillator = originalCreateOscillator;
      }
      return checks;
    })()\`));
    {
      const { extractAgyModelChange } = require(require('node:path').join(__dirname, 'usage-stats.cjs'));
      const bt = String.fromCharCode(96), bs = String.fromCharCode(92);
      const mkTag = (from, to) => '<USER_SETTINGS_CHANGE>\\nThe user changed setting ' + bt + 'Model Selection' + bt + ' from ' + from + ' to ' + to + '. No need to comment on this change if the user doesn\\'t ask about it.\\n</USER_SETTINGS_CHANGE>';
      const mkUser = (req, tail) => JSON.stringify({ source: 'USER_EXPLICIT', type: 'USER_INPUT', content: '<USER_REQUEST>\\n' + req + '\\n</USER_REQUEST>\\n<ADDITIONAL_METADATA>\\nt\\n</ADDITIONAL_METADATA>' + (tail ? '\\n' + tail : '') });
      result.push({
        name: 'Antigravity model parser extracts trailing USER_INPUT setting changes and ignores source/tool regex noise',
        ok: extractAgyModelChange(mkUser('hi', mkTag('None', 'Gemini 4 Carbon (High)'))) === 'Gemini 4 Carbon'
          && extractAgyModelChange(mkUser('reset', mkTag('Gemini 4 Carbon (High)', 'None'))) === ''
          && extractAgyModelChange(JSON.stringify({ source: 'MODEL', type: 'PLANNER_RESPONSE', tool_calls: [{ args: '/' + bt + 'Model Selection' + bt + ' from .+? to (.+?)' + bs + '. No need/' }] })) === null
          && extractAgyModelChange(JSON.stringify({ source: 'MODEL', type: 'GENERIC', content: '{"type":"USER_INPUT","content":' + JSON.stringify(mkTag('a', '(.+?)' + bs)) + '}' })) === null
          && extractAgyModelChange(mkUser('pasted:\\n' + mkTag('None', '(.+?)' + bs), '')) === null
          && extractAgyModelChange(mkUser('pasted:\\n' + mkTag('None', 'FakeModel (Low)'), mkTag('None', 'Gemini 4 Hydrogen (XHigh)'))) === 'Gemini 4 Hydrogen',
      });
    }
    result.push(...await win.webContents.executeJavaScript(\`(async () => {
      const checks = [];
      const check = (name, ok) => checks.push({ name, ok: Boolean(ok) });
      const wait = (ms = 70) => new Promise((resolve) => setTimeout(resolve, ms));
      const $ = (selector) => document.querySelector(selector);
      const button = (label) => [...document.querySelectorAll('button')].find((node) => node.textContent.trim() === label);
      const setText = (el, text) => {
        const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, text);
        el.dispatchEvent(new Event('input', { bubbles: true }));
      };
      const writeNote = async (reply) => {
        for (let i = 0; i < 30 && !$('[data-annotation-note]'); i++) await wait();
        const note = $('[data-annotation-note]');
        if (!note) throw new Error('Annotation editor did not open');
        setText(note, reply); await wait();
        button('保存批注').click(); await wait();
      };
      const api = window.electronAPI;
      const saved = new Map();
      const baselines = new Map();
      const snap = '.tmp/oneai-annotations/fd81b92c-c08e-4c97-8ceb-e41bcf123db1.png';
      let shouldFail = false;
      let captureBounds;
      const reviewVideo = window.p1Video ? 'Feedback.mp4' : 'clip.webm';
      const reviewTime = window.p1Video ? 1 : 0.2;
      const reviewFrame = Math.round(reviewTime * 30);
      let revised = false;
      api.readPreviewFile = async (cwd, path) => path === reviewVideo
        ? { kind: 'video', path, size: 6077, url: window.p1Video || window.p1FallbackVideo }
        : { kind: 'text', path, size: 70, content: ['# Draft', '', revised ? 'Revised line' : 'Original line', '', 'Concluding line'].join(String.fromCharCode(10)) };
      api.loadAnnotations = async (cwd, path) => saved.get(path) || [];
      api.saveAnnotations = async (cwd, path, items) => { if (shouldFail) return false; saved.set(path, items); return true; };
      api.probeAnnotationFps = async () => 30;
      api.captureAnnotationImage = async (cwd, bounds) => { captureBounds = bounds; return snap; };
      api.saveWritingSnapshot = async (cwd, file, text) => { baselines.set(file, text); return true; };
      api.readWritingBaseline = async (cwd, file, gitOnly) => gitOnly
        ? { text: 'Committed draft', source: 'git' }
        : baselines.has(file) ? { text: baselines.get(file), source: 'snapshot', savedAt: 1700000000000 } : null;
      window.drawReviewPreview('story.md', 'writing', 1); await wait(250);
      const selectParagraph = (index) => {
        const frame = $('iframe[data-markdown-preview]');
        const doc = frame.contentDocument;
        const range = doc.createRange();
        range.selectNodeContents(doc.querySelectorAll('p')[index]);
        const selection = frame.contentWindow.getSelection();
        selection.removeAllRanges(); selection.addRange(range);
      };
      $('[data-annotation-add]').click(); await wait();
      check('Markdown review requires selected text', $('[role=alert]')?.textContent.includes('选中'));
      selectParagraph(0); $('[data-annotation-add]').click(); await wait();
      shouldFail = true;
      await writeNote('Tighten the opening');
      check('annotation save failure retains the typed note', $('[data-annotation-note]')?.value === 'Tighten the opening' && $('[role=alert]')?.textContent.includes('保存失败'));
      shouldFail = false;
      button('保存批注').click(); await wait();
      selectParagraph(1); $('[data-annotation-add]').click(); await wait();
      await writeNote('Clarify the ending');
      const picker = $('select[aria-label="批注目标任务"]');
      picker.value = 'reviewer'; picker.dispatchEvent(new Event('change', { bubbles: true })); await wait();
      $('[data-annotation-send]').click(); await wait();
      check('Markdown review batches two anchored notes for the selected task', window.reviewInsert?.id === 'reviewer'
        && window.reviewInsert?.prompt?.multiline.includes('story.md:3 | Original line')
        && window.reviewInsert?.prompt?.multiline.includes('story.md:5 | Concluding line'));
      $('[data-annotation-jump]').click(); await wait();
      check('Markdown review jumps from rendered view to the source line', $('[data-preview-line="3"]')?.textContent.includes('Original line'));
      window.drawReviewPreview('story.md', 'writing', 2); await wait();
      $('[data-annotation-panel] button').click(); await wait();
      check('reopening the same file restores both annotations', document.querySelectorAll('[data-annotation-jump]').length === 2);
      button('编辑').click(); await wait(); await writeNote('Rephrase the opening');
      check('saved annotations can be edited', saved.get('story.md')?.[0]?.note === 'Rephrase the opening');
      $('button[aria-label="删除批注"]').click(); await wait();
      check('deleting a note preserves the other annotation', saved.get('story.md')?.length === 1);
      check('sending the writing annotations captures the original draft', baselines.get('story.md')?.includes('Original line'));
      revised = true;
      $('[data-writing-compare-toggle]').click(); await wait(250);
      check('the writing compare toggle reloads and marks old and new words in the preview',
        $('[data-writing-diff=removed]')?.textContent === 'Original'
        && $('[data-writing-diff=added]')?.textContent === 'Revised');
      const baselinePicker = $('[data-writing-compare] select');
      baselinePicker.value = 'git'; baselinePicker.dispatchEvent(new Event('change', { bubbles: true })); await wait();
      check('the baseline picker can switch from a snapshot to Git HEAD',
        $('[data-writing-compare]')?.dataset.writingSource === 'git'
        && $('[data-writing-compare]')?.textContent.includes('Committed'));
      let confirmed = null;
      api.readReviewSourceStamp = async () => 'fixture-stamp';
      window.drawReviewPreview('story.md', 'writing', 5, {
        defaultId: 'reviewer',
        tasks: [{ id: 'main', title: 'Main', generation: 'm1' }, { id: 'reviewer', title: 'Reviewer', generation: 'r1' }],
        enqueue: (request) => { confirmed = request; return true; },
      });
      await wait(250);
      $('[data-annotation-panel] button').click(); await wait();
      $('[data-annotation-send]').click(); await wait();
      const confirmedPrompt = $('[data-review-confirmed-prompt]')?.textContent;
      check('review confirmation shows the preferred target and actual prompt before queuing',
        $('[data-review-approval]')?.textContent.includes('Reviewer') && confirmedPrompt?.includes('story.md:5') && confirmed === null);
      button('取消').click(); await wait();
      check('closing the review confirmation does not queue a delivery', !$('[data-review-approval]') && confirmed === null);
      $('[data-annotation-send]').click(); await wait();
      $('[data-review-approval-submit]').click(); await wait();
      check('confirmed review queues only the selected session, file stamp and approved text',
        confirmed?.targetId === 'reviewer' && confirmed?.generation === 'r1' && confirmed?.sourceStamp === 'fixture-stamp'
        && confirmed?.prompt === confirmedPrompt);
      window.reviewInsert = null;
      let queuedNonAuto = false;
      window.drawReviewPreview('story.md', 'writing', 6, {
        defaultId: 'agy-task',
        tasks: [{ id: 'agy-task', title: 'Antigravity', generation: 'a1', autoSubmit: false }],
        enqueue: () => { queuedNonAuto = true; return true; },
      });
      await wait(250);
      $('[data-annotation-panel] button').click(); await wait();
      $('[data-annotation-send]').click(); await wait();
      check('non-auto-submit CLIs insert review annotations directly into the task composer instead of stalling in queue',
        !queuedNonAuto && !$('[data-review-approval]') && window.reviewInsert?.id === 'agy-task');
      window.drawReviewPreview('story.md', 'code', 3); await wait();
      check('coding Markdown preview has no writing annotation panel', !$('[data-annotation-panel]'));

      {
        window.drawReviewPreview(reviewVideo, 'video', 4);
        for (let i = 0; i < 40 && ($('video')?.readyState ?? 0) < 2; i++) await wait();
        const video = $('video');
        check('review video loads in Electron media preview', video?.readyState >= 2);
        $('[data-annotation-panel] button').click(); await wait();
        $('[data-annotation-panel] input[type=checkbox]').click();
        video.currentTime = reviewTime;
        for (let i = 0; i < 40 && video.seeking; i++) await wait();
        video.dispatchEvent(new KeyboardEvent('keydown', { ctrlKey: true, shiftKey: true, code: 'KeyM', bubbles: true }));
        await wait();
        await writeNote('Move the title earlier');
        check('video shortcut captures the frame number and optional screenshot', saved.get(reviewVideo)?.[0]?.anchor.frame === reviewFrame
          && saved.get(reviewVideo)?.[0]?.anchor.image === snap && captureBounds?.width > 100);
        video.currentTime = 0; await wait();
        $('[data-annotation-jump]').click(); await wait();
        check('video review jumps back to the saved time', Math.abs(video.currentTime - reviewTime) < 0.02);
        $('[data-annotation-send]').click(); await wait();
        check('video review sends the frame and screenshot reference', window.reviewInsert?.prompt?.multiline.includes('frame ' + reviewFrame)
          && window.reviewInsert.prompt.multiline.includes(snap));
      }
      return checks;
    })()\`));
    result.push(...await win.webContents.executeJavaScript(\`(async () => {
      const wait = () => new Promise((resolve) => setTimeout(resolve, 90));
      const button = (label) => [...document.querySelectorAll('button')].find((node) => node.textContent.trim() === label);
      const api = window.electronAPI;
      api.listProjectActions = async () => ({ actions: [{ label: 'qa', command: 'npm run qa' }], remotion: true, invalidManifest: false });
      api.listRemotionCompositions = async () => [{ id: 'Feedback', fps: 30, frames: 60 }];
      window.drawScriptActions(); await wait();
      button('读取合成列表').click(); await wait();
      const option = document.querySelector('#project-compositions option');
      const configured = button('渲染合成').disabled && option?.value === 'Feedback' && option?.textContent.includes('30 fps');
      document.querySelector('[data-project-action]').click(); await wait();
      return [
        { name: 'Remotion script actions list compositions and guard empty IDs', ok: Boolean(configured) },
        { name: 'clicking a project script hands the shown command to a new task', ok: window.events.includes('action:qa:npm run qa') },
      ];
    })()\`));
    result.push(...await win.webContents.executeJavaScript(\`(async () => {
      const results = [];
      const check = (name, ok) => results.push({ name, ok: Boolean(ok) });
      const wait = () => new Promise((resolve) => setTimeout(resolve, 110));
      const $ = (selector) => document.querySelector(selector);
      const read = [];
      const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
      window.electronAPI.readPreviewFile = async (cwd, path) => { read.push(path); return { kind: 'image', path, size: 64, dataUrl: png }; };
      window.drawArtifactShelf({ state: 'ready', limited: false, items: [
        { path: 'out/title.png', kind: 'image', versions: [
          { id: 'latest', previewPath: 'out/title.png', size: 640, modifiedAt: 1700000000020, observedAt: 1700000000020 },
          { id: 'prior', previewPath: '.tmp/oneai-artifacts/previous.png', size: 560, modifiedAt: 1699999999990, observedAt: 1699999999990 },
        ] },
      ] });
      await wait();
      check('artifact shelf loads the current version through file preview', read.includes('out/title.png') && Boolean($('[data-artifact-shelf] img')));
      $('[data-artifact-compare]').click(); await wait();
      check('artifact shelf displays two same-name stills at once', document.querySelectorAll('[data-artifact-versions] img').length === 2
        && read.includes('.tmp/oneai-artifacts/previous.png'));
      const picker = $('[data-artifact-versions] select');
      picker.value = 'prior'; picker.dispatchEvent(new Event('change', { bubbles: true })); await wait();
      check('a historical copy has no action to open the current file', ![...document.querySelectorAll('[data-artifact-versions] button')].some((button) => button.textContent.includes('打开文件预览')));
      const folder = $('[data-artifact-shelf] input');
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(folder, '../escape');
      folder.dispatchEvent(new Event('input', { bubbles: true })); await wait();
      $('[data-artifact-shelf] button[type=submit]').click(); await wait();
      check('artifact shelf shows an invalid directory explanation', $('[data-artifact-shelf] [role=alert]')?.textContent.includes('相对目录'));

      window.electronAPI.readPreviewFile = async (cwd, path) => {
        read.push(path);
        return { kind: 'video', path, size: 6077, url: window.p1Video || window.p1FallbackVideo };
      };
      window.electronAPI.loadAnnotations = async () => [];
      window.drawArtifactShelf({ state: 'ready', limited: false, items: [
        { path: 'out/intro.mp4', kind: 'video', versions: [
          { id: 'v2', previewPath: 'out/intro.mp4', size: 20480, modifiedAt: 1700000000050, observedAt: 1700000000050 },
          { id: 'v1', previewPath: '.tmp/oneai-artifacts/intro-v1.mp4', size: 18432, modifiedAt: 1700000000010, observedAt: 1700000000010 },
        ] },
      ] }, { activeId: 'main', tasks: [{ id: 'main', title: 'Main' }], insert: () => true });
      await wait();
      check('artifact shelf mounts in-place video annotations on the current cut', Boolean($('[data-artifact-shelf] [data-annotation-panel="video"]')));
      $('[data-artifact-compare]').click(); await wait();
      check('artifact shelf compares two video versions side by side with sync playback controls',
        document.querySelectorAll('[data-artifact-versions] video').length === 2
        && Boolean($('[data-artifact-sync]')?.checked)
        && Boolean($('[data-artifact-align-time]')));
      return results;
    })()\`));
    // Settings → CLI updates: one detected list, version checks and the update action.
    result.push(...await win.webContents.executeJavaScript(\`(async () => {
      const checks = [];
      const check = (name, ok) => checks.push({ name, ok: Boolean(ok) });
      const wait = () => new Promise((resolve) => setTimeout(resolve, 90));
      const $ = (selector) => document.querySelector(selector);
      const api = window.electronAPI;
      const original = api.checkCliUpdates;
      const originalKnown = api.listKnownClis;
      const log = [];
      let finishCheck;
      api.checkCliUpdates = (force) => { log.push(force); return new Promise((resolve) => { finishCheck = resolve; }); };
      api.listKnownClis = async () => [
        { id: 'codex', name: 'Codex', command: 'codex' },
        { id: 'claude', name: 'Claude Code', command: 'claude' },
        { id: 'pi', name: 'Pi', command: 'pi' },
      ];
      window.clearRoot();
      window.drawSettings({ detected: { codex: true, claude: true, pi: true, 'custom-helper': true },
        initialCustomClis: [{ id: 'custom-helper', name: 'Local Helper', command: 'local-helper' }] });
      $('#settings-tab-about').click(); await wait();
      check('About only offers OneAI software updates and does not check CLI versions',
        !log.length && !$('[data-settings-cli-updates]')
        && [...document.querySelectorAll('#settings-tabpanel h3')].map((heading) => heading.textContent.trim()).join('|') === '软件更新');
      const cliTab = $('#settings-tab-clis');
      cliTab.click(); await wait();
      const rows = () => [...document.querySelectorAll('#settings-tabpanel [data-cli-id]')];
      const checkButton = () => $('[data-settings-check-cli-updates]');
      check('CLI updates shows one detected list, separate custom management, and only reads local versions on entry',
        cliTab.textContent.trim() === 'CLI 更新'
        && rows().map((row) => row.dataset.cliId).join() === 'claude,codex,pi'
        && document.querySelectorAll('#settings-tabpanel li').length === 4
        && $('[data-custom-cli-id="custom-helper"]')?.textContent.includes('已安装') && log.join() === 'installed');
      check('the update button stays available during the local read', !checkButton().disabled);
      finishCheck({ ok: true, checkedAt: 0, updates: [], versions: { codex: '1.2.3', claude: '2.1.0' } }); await wait();
      check('the same detected rows show both commands and available local versions before a network check',
        rows()[0]?.querySelector('[data-cli-version]')?.textContent.trim() === '2.1.0'
        && rows()[1]?.querySelector('[data-cli-version]')?.textContent.trim() === '1.2.3'
        && rows()[1]?.querySelector('.font-mono')?.textContent.trim() === 'codex'
        && !rows()[2]?.querySelector('[data-cli-version]') && !rows().some((row) => row.querySelector('button')));
      checkButton().click(); await wait();
      check('a CLI update check refreshes detection, bypasses cache and locks the button',
        log.join() === 'installed,true' && window.events.includes('redetect') && checkButton().disabled);
      const codex = { cliId: 'codex', name: 'Codex', currentVersion: '1.2.3', latestVersion: '1.3.0', command: 'codex update' };
      finishCheck({ ok: true, checkedAt: 1, updates: [codex], versions: { codex: '1.2.3', claude: '2.1.0' } }); await wait();
      check('CLI updates displays current versions and the update action only where available',
        rows()[0]?.textContent.includes('2.1.0') && rows()[1]?.textContent.includes('1.2.3 → 1.3.0')
        && rows().filter((row) => row.querySelector('button')).length === 1);
      rows()[1]?.querySelector('button').click(); await wait();
      check('clicking the installed CLI update forwards its trusted command to the app',
        window.events.includes('settings-cli-update:codex:codex update'));
      checkButton().click(); await wait();
      finishCheck({ ok: false, checkedAt: 2, updates: [], versions: { codex: '1.2.3' }, error: 'Network offline' }); await wait();
      check('a failed update check keeps the installed list and shows the failure',
        $('[data-settings-cli-updates] [role=status]')?.textContent.includes('Network offline') && rows().length === 3
        && !rows().some((row) => row.querySelector('button')));
      checkButton().click(); await wait();
      finishCheck({ ok: true, checkedAt: 3, updates: [], versions: { codex: '1.2.3' } }); await wait();
      check('a successful check with no available update keeps the installed list',
        $('[data-settings-cli-updates] [role=status]')?.textContent.includes('未发现可用的 CLI 更新') && rows().length === 3);
      window.clearRoot(); window.drawSettings({ detected: {} });
      $('#settings-tab-clis').click(); await wait();
      check('CLI updates shows one empty state and keeps the install action accessible',
        rows().length === 0 && $('[data-cli-list-empty]') && $('[data-settings-open-cli-installer]'));
      api.checkCliUpdates = original;
      api.listKnownClis = originalKnown;
      return checks;
    })()\`));
    // P3 editing and export behavior through the preview and grid.
    result.push(...await win.webContents.executeJavaScript(\`(async () => {
      const results = [];
      const check = (name, ok) => results.push({ name, ok: Boolean(ok) });
      const wait = (ms = 100) => new Promise((resolve) => setTimeout(resolve, ms));
      const $ = (selector) => document.querySelector(selector);
      const type = (element, value) => {
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(element, value);
        element.dispatchEvent(new Event('input', { bubbles: true }));
      };
      const api = window.electronAPI;
      const nl = String.fromCharCode(10);
      const draft = ['# Draft', '', '~~~js', 'const a = 1;', 'const b = 2;', '~~~'].join(nl) + (nl + nl + 'Paragraph to scroll.').repeat(80);
      let copied, copiedOpts, exported, saved;
      api.readPreviewFile = async (cwd, file) => ({ kind: 'text', path: file, content: draft, size: draft.length });
      api.copyRichMarkdown = async (content, opts) => { copied = content; copiedOpts = opts; return true; };
      api.exportMarkdownHtml = async (content, name) => { exported = { content, name }; return { ok: true }; };
      api.savePreviewFile = async (cwd, file, next, previous) => { saved = { next, previous }; return { ok: true }; };
      window.drawReviewPreview('draft.md', 'writing', 3); await wait(230);
      $('[data-writing-split-toggle]').click(); await wait(230);
      const input = $('[data-markdown-split-source]');
      const frame = () => $('iframe[data-markdown-preview]');
      check('Markdown split mode uses the existing draft with a live preview', input?.value === draft && Boolean(frame()));
      type(input, draft + nl + nl + 'Claim needing check [source?] — Live editing'); await wait(280);
      check('editing updates the rendered pane before any save and surfaces unverified [source?] badge',
        frame().contentDocument.body.textContent.includes('Live editing') && !saved
        && $('[data-writing-unverified-sources]')?.getAttribute('data-writing-unverified-sources') === '1');
      const splitBlock = frame().contentDocument.querySelector('.md-code');
      splitBlock.querySelector('[aria-pressed]').click();
      check('the refreshed split preview keeps its code tools', splitBlock.querySelectorAll('button').length === 2 && splitBlock.classList.contains('nowrap'));
      input.scrollTop = 320;
      input.dispatchEvent(new Event('scroll')); await wait();
      check('the Markdown preview scrolls when the source scrolls', frame().contentDocument.scrollingElement.scrollTop > 0);
      const before = input.scrollTop;
      frame().contentDocument.scrollingElement.scrollTop = 80;
      frame().contentWindow.dispatchEvent(new Event('scroll')); await wait();
      check('the Markdown source also follows preview scrolling', input.scrollTop !== before);
      const richThemeSelect = $('[data-writing-rich-theme]');
      richThemeSelect.value = 'column';
      richThemeSelect.dispatchEvent(new Event('change', { bubbles: true })); await wait();
      $('[data-writing-rich-copy]').click(); await wait();
      $('[data-writing-export-html]').click(); await wait();
      check('copy and export use the current unsaved Markdown draft and pass typography theme and project context',
        copied?.endsWith('Live editing')
        && copiedOpts?.theme === 'column' && copiedOpts?.cwd === 'D:/review' && copiedOpts?.filePath === 'draft.md'
        && exported?.name === 'draft.md' && exported.content === copied);
      $('button[aria-label="保存文件"]').click(); await wait();
      check('saving a split draft sends its original for conflict protection', saved?.previous === draft && saved?.next === copied);

      const srt = ['1', '00:00:00,000 --> 00:00:03,000', '<b>用AI字幕, 开场</b>', ''].join(nl);
      api.readPreviewFile = async (cwd, file) => ({ kind: 'text', path: file, content: srt, size: srt.length });
      let subtitleSave, failSave = true;
      api.saveSubtitleEdits = async (cwd, file, previous, edits) => {
        subtitleSave = { file, previous, edits };
        return failSave ? { ok: false, message: 'Conflict' } : { ok: true };
      };
      window.drawReviewPreview('clip.srt', 'video', 4); await wait(160);
      $('button[aria-label="编辑字幕"]').click(); await wait();
      $('[data-subtitle-fix]').click(); await wait();
      check('subtitle typography fixes only cue text and preserves inline tags',
        $('[data-subtitle-text]')?.value === '<b>用 AI 字幕，开场</b>');
      $('[data-subtitle-save]').click(); await wait();
      check('a subtitle save conflict retains the cue draft', $('[data-subtitle-editor] [role=alert]')?.textContent === 'Conflict'
        && $('[data-subtitle-text]')?.value === '<b>用 AI 字幕，开场</b>');
      failSave = false;
      $('[data-subtitle-save]').click(); await wait();
      check('subtitle save submits only changed cue ranges and their original', subtitleSave?.previous === srt
        && subtitleSave.edits.length === 1 && subtitleSave.edits[0]?.text === '<b>用 AI 字幕，开场</b>'
        && !$('[data-subtitle-editor]'));

      const image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
      api.listDirectory = async () => ({ ok: true, entries: ['one.png', 'two image.png', 'ignored.txt'].map((name) => ({
        name, relPath: 'images/' + name, fullPath: 'D:/review/images/' + name, isDir: false,
      })) });
      api.readProjectThumbnail = async () => image;
      window.drawImageGrid(); await wait(170);
      const boxes = [...document.querySelectorAll('[data-image-grid-select]')];
      check('the image grid requests thumbnails and skips non-image entries', boxes.length === 2 && document.querySelectorAll('[data-image-grid] img').length === 2);
      boxes.forEach((box) => box.click()); await wait();
      $('[data-image-grid-insert]').click(); await wait();
      check('the grid inserts multiple quoted paths together', window.gridPrompt?.singleLine === 'D:/review/images/one.png "D:/review/images/two image.png" ');
      $('[data-image-grid] button[title="one.png"]').click();
      check('the image grid can open the original in file preview', window.events.includes('grid-open:images/one.png'));
      return results;
    })()\`));
    await win.webContents.executeJavaScript(\`
      (async () => {
        window.clearRoot();
        window.electronAPI.listDirectory = async () => ({ ok: true, entries: [] });
        window.electronAPI.browseGit = async (_, q) => q.kind === 'log'
          ? { commits: [{ hash: 'abc12345', title: 'Update project settings', date: '2026-12-01', refs: 'main', parents: ['aaa','bbb'] }, ...['aaa','bbb','ccc'].map((hash,i) => ({ hash, title: ['Main changes','Feature branch','Common ancestor'][i], parents: i < 2 ? ['ccc'] : [], date: '2026-11-30', refs: '' }))] }
          : q.kind === 'files' ? { root: 'D:/repo', files: [{ path: q.hash ? 'history.ts' : 'src/settings.ts', code: 'M', plus: '1', minus: '1' }] }
          : { diff: ['@@ -1,3 +1,3 @@', ' export const settings = {', '-  limit: 1000,', '+  limit: 2000,', ' };'].join(String.fromCharCode(10)) };
        window.drawFileTree();
        const wait = () => new Promise(resolve => setTimeout(resolve,120));
        await wait(); document.querySelector('[aria-label="最大化目录树"]').click();
        await wait(); document.querySelector('[data-git-tab]').click(); await wait();
      })()\`);
    await win.webContents.capturePage();
    await new Promise(resolve => setTimeout(resolve, 300));
    require('node:fs').writeFileSync(require('node:path').join(__dirname, 'git-browser.png'), (await win.webContents.capturePage()).toPNG());
    result.push({ name: 'Git workspace displays split changes and loads a historical file', ok: await win.webContents.executeJavaScript(\`
      (async () => {
        const panel = document.querySelector('[data-git-browser]');
        panel.querySelector('section .text-accent.btn-secondary').click();
        const split = window.gitQuote?.multiline.includes('settings.ts') && panel.querySelector('[data-git-change-diff]')?.textContent.includes('2000');
        panel.querySelector('aside button[title^="Update"]').click();
        await new Promise(resolve => setTimeout(resolve,150));
        delete window.electronAPI.browseGit;
        return split && panel.querySelector('[data-git-parents=\"2\"]') !== null && panel.textContent.includes('history.ts');
      })()\`) });
    // Real Chromium input is needed here: synthetic DOM events bypass iframe hit testing.
    const resizeStart = await win.webContents.executeJavaScript(\`
      (async () => {
        window.clearRoot();
        localStorage.setItem('oneai_tree_pane_width', '320');
        window.electronAPI.listDirectory = async (rootPath) => ({ ok: true, entries: [
          { name: 'notes.md', fullPath: rootPath + '/notes.md', relPath: 'notes.md', isDir: false },
        ] });
        window.electronAPI.readPreviewFile = async (_, file) => ({ kind: 'text', path: file, size: 24, content: '# Markdown preview' });
        window.drawFileTree();
        const waitFor = async (selector) => {
          for (let i = 0; i < 50; i++) {
            const element = document.querySelector(selector);
            if (element) return element;
            await new Promise(resolve => setTimeout(resolve, 20));
          }
          throw new Error('Missing resize fixture: ' + selector);
        };
        (await waitFor('[aria-label="最大化目录树"]')).click();
        (await waitFor('[data-tree-path="notes.md"] button[role="treeitem"]')).click();
        const frame = await waitFor('iframe[data-markdown-preview]');
        const handle = await waitFor('[data-tree-pane-resizer]');
        const x = Math.round(handle.getBoundingClientRect().left + 2);
        const y = Math.ceil(frame.getBoundingClientRect().top + 80);
        if (document.elementFromPoint(x, y) !== handle || document.elementFromPoint(x + 120, y) !== frame) {
          throw new Error('Resize fixture did not place the pointer over the handle and preview');
        }
        return { x, y };
      })()
    \`);
    const resizeMouse = (type, dx, button, buttons) => win.webContents.debugger.sendCommand('Input.dispatchMouseEvent', {
      type, x: resizeStart.x + dx, y: resizeStart.y, button, buttons, clickCount: 1,
    });
    const treeWidth = () => win.webContents.executeJavaScript("document.querySelector('[data-tree-pane]').getBoundingClientRect().width");
    const initialTreeWidth = await treeWidth();
    await resizeMouse('mousePressed', 0, 'left', 1);
    await resizeMouse('mouseMoved', 120, 'none', 1);
    const expandedTreeWidth = await treeWidth();
    result.push({ name: 'tree divider follows the pointer across the Markdown iframe', ok: expandedTreeWidth === initialTreeWidth + 120 });
    await resizeMouse('mouseMoved', 240, 'none', 1);
    result.push({ name: 'dragging beyond the project tree width cap stops at 500 px', ok: await treeWidth() === 500 });
    await resizeMouse('mouseReleased', 240, 'left', 0);
    await resizeMouse('mouseMoved', -40, 'none', 0);
    const previewReceivesInput = await win.webContents.executeJavaScript(
      'document.elementFromPoint(' + (resizeStart.x + 240) + ', ' + resizeStart.y + ')?.matches("iframe[data-markdown-preview]")',
    );
    result.push({ name: 'releasing over Markdown restores preview input and persists the new width', ok: previewReceivesInput && await treeWidth() === 500
      && await win.webContents.executeJavaScript("localStorage.getItem('oneai_tree_pane_width')") === '500' });
    const movedHandle = 500 - initialTreeWidth;
    await resizeMouse('mousePressed', movedHandle, 'right', 2);
    const dragActive = () => win.webContents.executeJavaScript("Boolean(document.querySelector('[data-tree-pane-resizer][data-resizing]'))");
    result.push({ name: 'right-click does not start resizing', ok: !await dragActive() });
    await resizeMouse('mouseReleased', movedHandle, 'right', 0);
    await resizeMouse('mousePressed', movedHandle, 'left', 1);
    const wasDragging = await dragActive();
    await win.webContents.executeJavaScript("window.dispatchEvent(new Event('blur'))");
    await resizeMouse('mouseMoved', 30, 'none', 1);
    await resizeMouse('mouseReleased', 30, 'left', 0);
    result.push({ name: 'losing window focus cancels resizing and removes the drag layer', ok: wasDragging && !await dragActive() && await treeWidth() === 500 });
    // 右侧 CLI 面板左边缘真实指针拖拽（含跨越 Markdown iframe）与双击重置
    const cliResizeStart = await win.webContents.executeJavaScript(\`
      (async () => {
        window.clearRoot();
        localStorage.setItem('oneai_tree_cli_pane_width', '420');
        window.electronAPI.listDirectory = async (rootPath) => ({ ok: true, entries: [
          { name: 'notes.md', fullPath: rootPath + '/notes.md', relPath: 'notes.md', isDir: false },
        ] });
        window.electronAPI.readPreviewFile = async (_, file) => ({ kind: 'text', path: file, size: 24, content: '# Markdown preview' });
        window.drawTreeCliPane(false);
        const waitFor = async (selector) => {
          for (let i = 0; i < 50; i++) {
            const element = document.querySelector(selector);
            if (element) return element;
            await new Promise(resolve => setTimeout(resolve, 20));
          }
          throw new Error('Missing CLI resize fixture: ' + selector);
        };
        (await waitFor('[data-tree-path="notes.md"] button[role="treeitem"]')).click();
        const frame = await waitFor('iframe[data-markdown-preview]');
        const handle = await waitFor('[data-cli-pane-resizer]');
        const x = Math.round(handle.getBoundingClientRect().left + 2);
        const y = Math.ceil(frame.getBoundingClientRect().top + 80);
        if (document.elementFromPoint(x, y) !== handle || document.elementFromPoint(x - 120, y) !== frame) {
          throw new Error('CLI resize fixture did not place the pointer over the handle and preview');
        }
        return { x, y };
      })()
    \`);
    const cliResizeMouse = (type, dx, button, buttons, clickCount = 1) => win.webContents.debugger.sendCommand('Input.dispatchMouseEvent', {
      type, x: cliResizeStart.x + dx, y: cliResizeStart.y, button, buttons, clickCount,
    });
    const cliPaneWidth = () => win.webContents.executeJavaScript("document.querySelector('[data-workspace-cli-pane]').getBoundingClientRect().width");
    const initialCliWidth = await cliPaneWidth();
    await cliResizeMouse('mousePressed', 0, 'left', 1);
    await cliResizeMouse('mouseMoved', -100, 'none', 1);
    const expandedCliWidth = await cliPaneWidth();
    result.push({ name: 'right CLI divider widens smoothly across the Markdown iframe', ok: Math.abs(expandedCliWidth - (initialCliWidth + 100)) < 2 });
    await cliResizeMouse('mouseReleased', -100, 'left', 0);
    await cliResizeMouse('mouseMoved', -120, 'none', 0);
    const cliPreviewReceivesInput = await win.webContents.executeJavaScript(
      'document.elementFromPoint(' + (cliResizeStart.x - 120) + ', ' + cliResizeStart.y + ')?.matches("iframe[data-markdown-preview]")',
    );
    result.push({ name: 'releasing CLI divider restores Markdown preview input and persists width', ok: cliPreviewReceivesInput
      && Math.abs(await cliPaneWidth() - 520) < 2
      && await win.webContents.executeJavaScript("localStorage.getItem('oneai_tree_cli_pane_width')") === '520' });
    await cliResizeMouse('mousePressed', -100, 'left', 1, 1);
    await cliResizeMouse('mouseReleased', -100, 'left', 0, 1);
    await cliResizeMouse('mousePressed', -100, 'left', 1, 2);
    await cliResizeMouse('mouseReleased', -100, 'left', 0, 2);
    result.push({ name: 'double-clicking the right CLI divider resets width to 420 px', ok: Math.abs(await cliPaneWidth() - 420) < 2 });
    const initialSize = win.getContentSize();
    win.setContentSize(1040, initialSize[1]);
    const narrowCli = await win.webContents.executeJavaScript(\`
      (async () => {
        window.clearRoot();
        localStorage.setItem('oneai_tree_cli_pane_width', '720');
        localStorage.setItem('oneai_tree_pane_width', '320');
        window.drawTreeCliPane(false);
        const wait = () => new Promise(resolve => setTimeout(resolve, 150));
        await wait();
        const rail = document.querySelector('[data-cli-pane-resizer]');
        const cli = () => document.querySelector('[data-workspace-cli-pane]').getBoundingClientRect().width;
        const preview = document.querySelector('[data-file-workspace]').getBoundingClientRect().width
          - document.querySelector('[data-tree-pane]').getBoundingClientRect().width;
        const before = cli();
        rail.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
        await wait();
        return { preview, before, after: cli(), current: Number(rail.getAttribute('aria-valuenow')),
          stored: localStorage.getItem('oneai_tree_cli_pane_width') };
      })()
    \`);
    win.setContentSize(...initialSize);
    result.push({ name: 'restoring a wide CLI preference reserves the middle preview at 800 px and keeps the stored preference',
      ok: narrowCli.preview >= 319 && narrowCli.before >= 239 && narrowCli.after === narrowCli.before
        && narrowCli.current === narrowCli.before && narrowCli.stored === '720' });
    const homeHeroCheck = await win.webContents.executeJavaScript(\`
      (async () => {
        window.drawHomeStart(false);
        await new Promise((r) => setTimeout(r, 60));
        const canvas = document.querySelector('canvas[data-home-hero-backdrop]');
        const header = document.querySelector('.home-header');
        const orbit = document.querySelector('.home-emblem-orbit');
        const glow = document.querySelector('.home-emblem-glow');
        if (!canvas || !header || !orbit || !glow || canvas.width <= 0 || canvas.height <= 0) {
          return { mounted: false, pausedStopsAnimations: false };
        }
        const ctx = canvas.getContext('2d');
        const data = ctx.getImageData(0, 0, Math.min(canvas.width, 240), Math.min(canvas.height, 160)).data;
        let hasInk = false;
        for (let i = 3; i < data.length; i += 16) {
          if (data[i] > 0) { hasInk = true; break; }
        }
        const activeAttr = header.getAttribute('data-home-paused');
        const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
        let cancels = 0;
        const origCancel = window.cancelAnimationFrame;
        window.cancelAnimationFrame = (id) => { cancels++; return origCancel(id); };
        window.drawHomeStart(true);
        await new Promise((r) => setTimeout(r, 40));
        window.cancelAnimationFrame = origCancel;
        const pausedAttr = header.getAttribute('data-home-paused');
        let pausedDraws = 0;
        const origClear = ctx.clearRect.bind(ctx);
        ctx.clearRect = (...args) => { pausedDraws++; return origClear(...args); };
        await new Promise((r) => setTimeout(r, 80));
        ctx.clearRect = origClear;
        const orbitPaused = getComputedStyle(orbit).animationPlayState === 'paused';
        const glowPaused = getComputedStyle(glow).animationPlayState === 'paused';
        const cssPaused = reduced || (orbitPaused && glowPaused);
        let resumes = 0;
        const origRaf = window.requestAnimationFrame;
        window.requestAnimationFrame = (cb) => { resumes++; return origRaf(cb); };
        window.drawHomeStart(false);
        await new Promise((r) => setTimeout(r, 40));
        window.requestAnimationFrame = origRaf;
        return {
          mounted: hasInk && activeAttr === null,
          pausedStopsAnimations: pausedAttr === 'true' && header.getAttribute('data-home-paused') === null && cssPaused && pausedDraws === 0 && (reduced || (cancels > 0 && resumes > 0)),
        };
      })()
    \`);
    result.push({ name: 'HomeStart mounts the neural hero backdrop canvas and paints pixels', ok: homeHeroCheck.mounted });
    result.push({ name: 'pausing HomeStart halts orbit, glow and hero canvas animation frames', ok: homeHeroCheck.pausedStopsAnimations });
    const uncaughtErrors = await win.webContents.executeJavaScript('window.uncaughtErrors');
    result.push({
      name: 'zero uncaught renderer errors across the entire UI check suite' + (uncaughtErrors.length ? ' [' + uncaughtErrors[0].split('\\n')[0] + ']' : ''),
      ok: uncaughtErrors.length === 0,
    });
    console.log(JSON.stringify(result, null, 2));
    app.exit(result.every(r => r.ok) ? 0 : 1);
  } catch (error) { console.error(error); app.exit(1); }
});
`);
const child = spawn(electron, [new URL('electron-check.cjs', dir).pathname.replace(/^\/(\w:)/, '$1')], { stdio: 'inherit', windowsHide: true });
process.exitCode = await new Promise((resolve, reject) => {
  child.on('error', reject);
  child.on('exit', code => resolve(code ?? 1));
});

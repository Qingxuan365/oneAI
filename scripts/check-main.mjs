// 主进程与共享核心逻辑回归测试：使用 esbuild 打包并在隔离临时目录下执行 node:test
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { build } from 'esbuild';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(rootDir, '.tmp', `check-main-${process.pid}`);
await fs.mkdir(outDir, { recursive: true });

const stubPlugin = {
  name: 'test-stubs',
  setup(b) {
    b.onResolve({ filter: /^electron$/ }, () => ({ path: 'electron', namespace: 'stub' }));
    b.onLoad({ filter: /^electron$/, namespace: 'stub' }, () => ({
      contents: `
        const path = require('node:path');
        module.exports = {
          app: {
            isReady: () => true,
            isPackaged: false,
            getVersion: () => '2.2.7',
            getPath: (name) => {
              const paths = globalThis.__ONEAI_TEST_PATHS__ || {};
              return paths[name] || path.join(paths.root || process.cwd(), name);
            },
          },
          ipcMain: { handle() {}, on() {} },
          net: { fetch: async () => { throw new Error('network disabled in tests'); } },
          shell: { openExternal: async () => {}, openPath: async () => '' },
          protocol: { handle() {}, registerSchemesAsPrivileged() {} },
          dialog: { showOpenDialog: async () => ({ canceled: true, filePaths: [] }) },
          BrowserWindow: class {},
        };
      `,
      loader: 'js',
    }));
    b.onResolve({ filter: /^electron-updater$/ }, () => ({ path: 'electron-updater', namespace: 'stub' }));
    b.onLoad({ filter: /^electron-updater$/, namespace: 'stub' }, () => ({
      contents: `
        module.exports = {
          autoUpdater: {
            autoDownload: false,
            autoInstallOnAppQuit: true,
            allowPrerelease: false,
            allowDowngrade: false,
            on() {},
            checkForUpdates: async () => null,
            downloadUpdate: async () => [],
            quitAndInstall() {},
          },
        };
      `,
      loader: 'js',
    }));
    b.onResolve({ filter: /^node-pty$/ }, () => ({ path: 'node-pty', namespace: 'stub' }));
    b.onLoad({ filter: /^node-pty$/, namespace: 'stub' }, () => ({
      contents: `
        module.exports = {
          spawn(file, args, options) {
            return globalThis.__ONEAI_MOCK_PTY_SPAWN__(file, args, options);
          },
        };
      `,
      loader: 'js',
    }));
  },
};

const suiteFile = path.join(outDir, 'suite.cjs');

try {
  await build({
    stdin: {
      resolveDir: rootDir,
      loader: 'ts',
      contents: `
        import test from 'node:test';
        import {
          extractTemplateVariables,
          MAX_BATCH_TEMPLATE_ROWS,
          parseBatchTemplateRows,
          renderBatchTemplates,
          renderTemplate,
        } from './src/renderer/src/creativeTemplates';
        test('creative templates parse single and multi-variable batch rows with validation', () => {
          assert.deepEqual(extractTemplateVariables('给{{主题}}拟提纲，面向{{受众}}，围绕{{主题}}'), ['主题', '受众']);
          assert.equal(renderTemplate('给{{主题}}拟提纲，围绕{{主题}}', { 主题: '读书' }), '给读书拟提纲，围绕读书');
          assert.deepEqual(parseBatchTemplateRows('  \\n \\n', ['主题']), { ok: false, entries: [], errorKind: 'empty' });
          assert.deepEqual(parseBatchTemplateRows('读书 | 笔记\\n\\n写作', ['主题']), {
            ok: true,
            entries: [{ 主题: '读书 | 笔记' }, { 主题: '写作' }],
          });
          assert.deepEqual(parseBatchTemplateRows('读书 | 新手\\n写作\\t自媒体', ['主题', '受众']), {
            ok: true,
            entries: [{ 主题: '读书', 受众: '新手' }, { 主题: '写作', 受众: '自媒体' }],
          });
          assert.deepEqual(parseBatchTemplateRows('读书 | 新手\\n\\n缺少第二列', ['主题', '受众']), {
            ok: false,
            entries: [],
            errorKind: 'invalidRow',
            line: 3,
            expected: 2,
          });
          assert.deepEqual(parseBatchTemplateRows('读书 | ', ['主题', '受众']), {
            ok: false,
            entries: [],
            errorKind: 'invalidRow',
            line: 1,
            expected: 2,
          });
          const overLimit = Array.from({ length: MAX_BATCH_TEMPLATE_ROWS + 1 }, (_, i) => '主题' + i).join('\\n');
          assert.deepEqual(parseBatchTemplateRows(overLimit, ['主题']), {
            ok: false,
            entries: [],
            errorKind: 'limit',
            count: MAX_BATCH_TEMPLATE_ROWS + 1,
            max: MAX_BATCH_TEMPLATE_ROWS,
          });
          assert.equal(renderBatchTemplates('写{{主题}}', [{ 主题: '读书' }]), '写读书');
          assert.equal(
            renderBatchTemplates('给{{受众}}写{{主题}}', [{ 主题: '读书', 受众: '新手' }, { 主题: '写作', 受众: '作者' }]),
            '[1/2]\\n给新手写读书\\n\\n---\\n\\n[2/2]\\n给作者写写作',
          );
        });
        import { learningDate, learningTrend, parseLearningData, validLearningRecord } from './src/renderer/src/learningStats';
        test('learning statistics validate records, preserve dates and aggregate zero-filled trends', () => {
          const record = { id: 'one', date: '2026-03-01', content: 'TypeScript', minutes: 30 };
          assert.equal(validLearningRecord(record, '2026-03-01'), true);
          for (const patch of [{ minutes: 0 }, { minutes: 1441 }, { minutes: 1.5 }, { content: ' ' }, { date: '2026-02-30' }, { date: '2026-03-02' }]) assert.equal(validLearningRecord({ ...record, ...patch }, '2026-03-01'), false);
          assert.deepEqual(parseLearningData(null), { goal: 60, records: [] });
          assert.throws(() => parseLearningData('{'));
          assert.throws(() => parseLearningData(JSON.stringify({ goal: 0, records: [] })));
          assert.throws(() => parseLearningData(JSON.stringify({ goal: 60, records: [record, record] })));
          const raw = JSON.stringify({ goal: 45, records: [record] });
          assert.deepEqual(parseLearningData(raw), { goal: 45, records: [record] });
          const trend = learningTrend([record, { ...record, id: 'two', minutes: 20 }], 7, new Date(2026, 2, 1, 12));
          assert.equal(trend.length, 7);
          assert.equal(trend[0].date, '2026-02-23');
          assert.equal(trend[6].minutes, 50);
          assert.equal(trend[5].minutes, 0);
          assert.equal(learningDate(new Date(2026, 0, 1)), '2026-01-01');
        });
        import assert from 'node:assert/strict';
        import fs from 'node:fs';
        import fsp from 'node:fs/promises';
        import os from 'node:os';
        import path from 'node:path';
        import { execFileSync } from 'node:child_process';

        const fixtureRoot = process.env.ONEAI_CHECK_FIXTURE_ROOT!;
        (globalThis as any).__ONEAI_TEST_PATHS__ = {
          root: fixtureRoot,
          temp: path.join(fixtureRoot, 'temp'),
          music: path.join(fixtureRoot, 'music'),
          userData: path.join(fixtureRoot, 'userData'),
        };
        fs.mkdirSync(path.join(fixtureRoot, 'temp', 'OneAI_Images'), { recursive: true });
        fs.mkdirSync(path.join(fixtureRoot, 'music'), { recursive: true });
        fs.mkdirSync(path.join(fixtureRoot, 'userData'), { recursive: true });

        import { PtyManager, PtyOutputBatcher, withClaudeMcpConfig, withCodexInlineMode, withCodexMcpFlags } from './src/main/pty-manager';
        import { handleMcpJsonRpc, readActiveOpenFileDetail, registerWorkspaceMcpFile, setActiveOpenFile } from './src/main/active-file-context';
        import { findActiveShellRoots, terminalShellReader } from './src/main/terminal-shell-activity';
        import { QuotaService, computeSessionUsage, inferAgyContextWindow, parseAgyUsage, parseAgyUsageGroups, parseTomlStrings, readCodexRateWindows } from './src/main/quota-service';
        import { altScrollKeysFor } from './src/renderer/src/terminalScrollTop';
        import { estimateModelCostUsd } from './src/main/model-pricing';
        import { parseClaude, buildDashboardStats, readDiskCache, scheduleSaveDiskCache } from './src/main/usage-stats';
        import { computeDashboardView, dashboardFilterOptions, reconcileDashboardFilter } from './src/renderer/src/dashboardMetrics';
        import { startOutcome, isTerminalProtocolReply, isCliApprovalPrompt, isCliBlockingPrompt, isQuotaExhaustedOutput, terminalPlainText } from './src/renderer/src/taskStatus';
        import { isQuotaExhausted, isRelayCli, pickRelayAccount } from './src/renderer/src/quotaRelay';
        import { StallProfiler, formatStallSummary, summarizeStallProfile } from './src/main/stall-profiler';
        import { detectLanguage, isLanguage, translate } from './src/shared/i18n';
        import { getLanguage, setLanguage, t } from './src/main/i18n';
        import { isLocalOrLinkLocalHost, listTracks, parsePlaylist, readBodyTextCapped, resolveAllowedTrack, serveMusicTrack } from './src/main/music-library';
        import { readTaskSummaries, readSessionDirectory } from './src/main/task-summary';
        import { allowPreviewFilePaths, openPreviewExternally, parseDiffChangeHunks, readPreview, resolveInside, resolvePreviewCandidates, savePreview } from './src/main/file-preview';
        import { applyEditorText } from './src/renderer/src/previewEditorText';
        import { classifyNumberFormat, columnIndex, decodeXmlText, DOCX_IMAGE_PREFIXES, formatExcelDate, previewWorkbook, readDeckImage, WORKBOOK_IMAGE_PREFIXES } from './src/main/office-preview';
        import { parseDocumentXml, parseNumbering, parseStylePageBreaks, parseStyles } from './src/main/docx-preview';
        import { DOCX_CONTINUOUS_PX_PER_TWIP, docxImageRenderSize, docxListLabels, docxSheetMetrics, normalizeDocxPageSetup, paginateItemsByHeights, splitDocxHardPages } from './src/renderer/src/docxModel';
        import { parseXml } from './src/main/ooxml';
        import { parseCustomGeometry } from './src/main/pptx-geometry';
        import { cssGradient, slideUnit, svgGradient } from './src/renderer/src/slideLayout';
        import { extractWrappedPathMatches, parseTerminalFileUri } from './src/shared/paths';
        import { nextDraftText } from './src/renderer/src/terminalSession';
        import { buildAutoAttachPromptSuffix, buildSelectionPrompt, buildTimestampPrompt, formatMediaTime, lineRangeOfOffsets, locateLinesInSource, relativeToCwd, MAX_QUOTE_CHARS } from './src/renderer/src/previewSelection';
        import { findCueIndex, parseSubtitleTime, parseSubtitles, subtitleCandidates } from './src/renderer/src/subtitles';
        import { externalAppKindOf } from './src/shared/external-apps';
        import { columnName, delimiterOf, parseDelimited } from './src/renderer/src/delimitedText';
        import { activeOutlineIndex, outlineScrollTopFor } from './src/renderer/src/markdownOutline';
        import { runningOverviewTasks, sameSnapshot, trimSnapshotLines, SNAPSHOT_LINES } from './src/renderer/src/runningOverview';
        import { filterGuide, GUIDE_CHAPTERS } from './src/renderer/src/guideContent';
        import { LongScreenshotStitcher } from './src/main/screenshot-stitch';
        import { LongShotWheelGate, wheelDeltaPx } from './src/renderer/src/longScreenshot';
        import { resolveShortcut } from './src/renderer/src/shortcuts';
        import { buildFlatRows, buildGitMarks, clampCliPaneWidth, clampTreePaneWidth, CLI_PANE_DEFAULT_WIDTH, CLI_PANE_FLOOR_WIDTH, CLI_PANE_MAX_WIDTH, CLI_PANE_MIN_WIDTH, TREE_PANE_MAX_WIDTH, TREE_PANE_MIN_WIDTH } from './src/renderer/src/projectTreeModel';
        import { joinPath, pickTreeTask, resolveInsertPath, resolveTreeEntryCollapse, taskBelongsToTree, treeProjectRoot } from './src/renderer/src/treeCliPane';
        import { loadSavedSettings, SETTINGS_STORAGE_KEY } from './src/renderer/src/appSettings';
        import { appendTerminalChunk, sanitizeTerminalData } from './src/renderer/src/terminalBuffer';
        import { resolveXtermTheme } from './src/renderer/src/terminalThemes';
        import { THEME_IDS } from './src/shared/types';
        import { buildTaskLeadPath, clampSidebarWidth, describeUpdateBadge, groupTasksByFolder, orderHandoffClis, orderReviewClis, SIDEBAR_MAX_WIDTH, SIDEBAR_MIN_WIDTH } from './src/renderer/src/sidebarModel';
        import { copyProjectFile, listProjectDirectory } from './src/main/project-tree';
        import { createProjectEntry, renameProjectEntry, trashProjectEntry, validateEntryName } from './src/main/project-entry-ops';
        import { createProjectSearch, searchProjectFiles } from './src/main/project-search';
        import { resolveMediaGrant } from './src/main/media-preview';
        import { normalizeEntryPath, parseTarListLine } from './src/main/archive-preview';
        import { resolveHtmlRequest } from './src/main/html-preview';
        import { serveFileRange } from './src/main/music-library';
        import { createProjectDirectory, detectProjectWorkflow, validateProjectName, validateWorkspaceDirectory } from './src/main/project-create';
        import { listProjectActions, parseRemotionCompositions, videoFileFrameRate } from './src/main/project-scripts';
        import { scanProjectArtifacts } from './src/main/artifact-watch';
        import { readWritingBaseline, saveWritingSnapshot } from './src/main/writing-compare';
        import { saveSubtitleEdits } from './src/main/subtitle-edit';
        import { applySubtitleTextEdits, extractEditableSubtitles, mapSubtitleText } from './src/shared/subtitleEdits';
        import { countUnverifiedSources, renderRichMarkdown } from './src/shared/richCopy';
        import { renderRichExport } from './src/main/writing-export';
        import { readWaveformSource } from './src/main/media-preview';
        import { diffWriting } from './src/renderer/src/textDiff';
        import { loadAnnotations, readReviewSourceStamp, saveAnnotations } from './src/main/annotation-files';
        import { canSubmitReviewPrompt, reviewWaitReason, supportsReviewAutoSubmit } from './src/renderer/src/reviewDelivery';
        import { remotionCommand } from './src/shared/projectActions';
        import { buildReviewPrompt as buildAnnotationPrompt, videoFrameAt } from './src/renderer/src/annotations';
        import { effectiveWorkflow, formatVideoSpec, hasOpenChatCutAction, hasRemotionDependency, isProjectWorkflow, isRemotionProjectName, workflowEntryFile, workflowTemplate } from './src/shared/workflows';
        import { MOTION_IDLE_MS, msUntilIdle, shouldPauseMotion } from './src/renderer/src/motionPause';
        import { ensureFolder, normalizeState as normalizeFolderState, reorderFolders, setFolderWorkflow, suggestProjectParentDir, togglePinFolder } from './src/renderer/src/workspaceState';
        import { hasGitMarker, listLocalGitBranches, readGitBranch, switchLocalGitBranch } from './src/main/git-branch';
        import { gitGraph } from './src/renderer/src/gitGraph';
        import { browseGit } from './src/main/git-browse';
        import { commitGitChanges, parseGitDiffNumstat, parseGitStatusPorcelain, readGitChangeDiff, readGitStatus } from './src/main/git-commit';
        import { listGitConflicts, readGitConflictDiff } from './src/main/git-conflicts';
        import { setBoundedMap } from './src/main/fs-utils';
        import { folderKey, quoteTerminalPath, extractPathMatches } from './src/shared/paths';
        import { advanceShortestAngle, buildArcPath, buildRoundedSectorPath, computeLaserSegment, computeRadialWheelGeometry, resolveCliBrandRgb } from './src/renderer/src/radialPalette';
        import { buildReleaseUrl, canUseAutoUpdater, compareSemver, extractVersionFromReleaseUrl, normalizeReleaseNotes, selectLocalizedReleaseNotes } from './src/main/updater';
        import { detectInstalledClis, isNodeVersionAtLeast, listKnownClis, mergePathStrings, parseNodeVersion } from './src/main/cli-detect';
        import { buildInstallQueue, cleanInstallLogChunk, CliInstallerService, INSTALL_STALL_TIMEOUT_MS, INSTALL_TIMEOUT_MS, prepareInstallClis, selectInstallableClis } from './src/main/cli-installer';
        import { chooseInstallSource, hostOfUrl, npmMirrorCommandOf, npmMirrorUrlOf, officialProbeUrlOf } from './src/shared/cliInstallSource';
        import { probeCliInstallSources } from './src/main/cli-install-network';
        import { checkCliUpdates, compareVersions, latestSourceOf, LATEST_CACHE_TTL_MS, parseCliVersion, parseLatestVersion } from './src/main/cli-updates';
        import { CLI_PREREQUISITES, planCliPrerequisites } from './src/shared/cliPrerequisites';
        import { buildHandoffFilePath, buildHandoffNotePrompt, buildHandoffPrompt, buildHandoffTaskTitle, buildReviewPrompt, buildReviewTaskTitle, firstSessionPrompt, formatSessionPrompts, handoffNoteBlocker, reviewGitContext } from './src/renderer/src/reviewPrompt';
        import { prepareHandoffFile, statHandoffFile } from './src/main/handoff-files';
        import { nextDraftState } from './src/renderer/src/terminalSession';
        import { describeGreetingSlotRanges, normalizeTimeString, resolveWorkGreeting } from './src/renderer/src/workGreeting';
        import { readWorkspaceBackgroundImage } from './src/main/workspace-background';
        import { BUILTIN_MACOS_WALLPAPERS, clampBackgroundBlur, clampBackgroundOpacity } from './src/renderer/src/workspaceBackgrounds';
        import { clampRainIntensity } from './src/renderer/src/components/WorkspaceRain';
        import { clampSnowIntensity } from './src/renderer/src/components/WorkspaceSnow';
        import { buildAccountEnv, inspectAccountDir, mergeProcessEnv, suggestUnusedAccountDir } from './src/main/account-env';
        import { applyCredentialIsolation, ensureConfigSetting, hasTopLevelTomlKey, prependTomlLine } from './src/main/account-credentials';
        import { countEnvLines, nextAccountName, normalizeAccountDirPath, validateAccount } from './src/renderer/src/accounts';
        import { checkAccountLogin } from './src/main/account-login';
        import { setLanguage as setRendererLanguage } from './src/renderer/src/i18n';
        import { quotaCliOf, sanitizeCustomClis, toCliDef } from './src/renderer/src/customClis';
        import { buildPromptHistoryRequest, summaryFormatOf } from './src/renderer/src/taskSummary';
        import { parseCodexUserLine, readTaskPrompts } from './src/main/task-prompts';
        import { parseCreateTableColumns, readSqliteTable } from './src/main/sqlite-reader';
        import { execFile as execFileOffThread } from './src/main/exec-worker';
        import { buildScreenshotTargets } from './src/renderer/src/screenshotTargets';
        import { buildTaskModels, taskModelOf, taskQuotaOf } from './src/renderer/src/taskModel';
        import { findDefinition, identifierAt, supportsDefinitionJump } from './src/shared/definition';
        import { buildEditMenuTemplate } from './src/main/edit-context-menu';
        import { buildDefinitionRequest } from './src/shared/definitionRequest';
        import { buildNebula, mixColor, parseRgbTriplet } from './src/renderer/src/homeNebula';
        import { buildHeroBackdrop, sampleTechColor } from './src/renderer/src/homeHeroBackdrop';
        import { locateDefinition } from './src/main/definition-locate';
        import { createWorktree, isManagedWorktree, mergeWorktree, readWorktreeStats, readWorktreeStatsMany, removeWorktree, worktreeSlug, worktreesDirOf } from './src/main/git-worktree';
        import { parseListeningPorts, portsByRoot } from './src/main/task-ports';
        import { costOfEntries, sessionCostUsd } from './src/main/task-cost';
        import { addBusyTime, clampBusyDelta, formatBusy, formatCost, formatDiff, formatWaitDuration, localUrl, MAX_BUSY_SLICE_MS } from './src/renderer/src/taskMeta';
        import { attentionTasks } from './src/renderer/src/sidebarModel';
        import { normalizeState, taskFolder } from './src/renderer/src/workspaceState';
        import { computeMarkdownStats, isMarkdownFile } from './src/shared/markdownStats';
        import { findTypographyIssues, fixTypography } from './src/shared/cjkTypography';
        import { promisify } from 'node:util';
        import { deleteSessionHistory, listAgySessions, listOpencodeSessions } from './src/main/session-history';
        import { playRestReminderVoice, resolveRestReminderAudioPath, stopRestReminderVoice } from './src/renderer/src/restReminderVoice';
        import { grantImagePreview } from './src/main/file-preview';
        import { resolveMediaGrant } from './src/main/media-preview';
        import { canRemoveImageFromDraft, clampLightboxZoom, computeHoverPopoverPos, extractSingleInsertedImagePath, imageFileName, isImagePath, planDraftImageRemoval, removePastedImage, upsertPastedImage } from './src/renderer/src/terminalImagePreview';

        test('Traditional Chinese is detected, translated, and accepted by main-process i18n', () => {
          for (const locale of ['zh-TW', 'zh-HK', 'zh_MO', 'zh-Hant', 'zh-Hant-CN']) assert.equal(detectLanguage(locale), 'zh-TW');
          for (const locale of ['zh', 'zh-CN', 'zh-SG', 'zh-Hans-TW']) assert.equal(detectLanguage(locale), 'zh-CN');
          assert.equal(detectLanguage('en-US'), 'en');
          assert.equal(detectLanguage(undefined), 'en');
          assert.equal(isLanguage('zh-TW'), true);
          assert.equal(isLanguage('zh-HK'), false);
          assert.equal(translate('zh-TW', '工作目录不存在或不是文件夹：{dir}', { dir: 'D:/我的项目' }), '工作目錄不存在或不是資料夾：D:/我的项目');
          assert.equal(translate('zh-TW', 'constructor'), 'constructor');
          setLanguage('zh-TW');
          assert.equal(getLanguage(), 'zh-TW');
          assert.equal(t('选择工作目录'), '選擇工作目錄');
          setLanguage('zh-CN');
        });

        import { newStep, readyStep, stepMessage, syncStep } from './src/renderer/src/agentFlow';
        test('agent flow requires submission, activity and manual confirmation', () => {
          const step = { ...newStep(1, 'a', [], 'D:/repo'), status: 'filled' };
          const task = { id: 'a', cwd: 'd:/Repo/', status: 'running' };
          assert.equal(syncStep(step, [task]).status, 'filled');
          assert.equal(syncStep(step, []).status, 'failed');
          assert.equal(syncStep(step, [{ ...task, cwd: 'D:/repo.worktrees/b' }]).status, 'failed');
          const sent = { ...step, status: 'sent' };
          const waiting = { ...task, status: 'waiting' };
          assert.equal(syncStep(sent, [waiting]).status, 'sent');
          const running = syncStep(sent, [task]);
          assert.equal(running.status, 'running');
          assert.equal(syncStep(running, [{ ...task, status: 'stopped' }]).status, 'failed');
          const pending = syncStep(running, [waiting]);
          assert.equal(pending.status, 'pending');
          assert.equal(syncStep(pending, [task]).status, 'running');
          assert.equal(syncStep({ ...pending, status: 'done' }, []).status, 'done');
        });
        test('agent flow rejects a dependency from a different working directory', () => {
          const a = { ...newStep(1, 'codex', [], 'D:/a'), status: 'done', result: 'private' };
          const b = { ...newStep(2, 'agy', [1], 'D:/b'), name: 'B', prompt: 'review' };
          assert.equal(readyStep([a,b], b), false);
          assert.ok(!stepMessage([a,b], b).includes('private'));
        });
        test('agent flow historical review uses only the selected revision', () => {
          const gitRevision = 'a'.repeat(40);
          for (const worktreeBase of [undefined, 'main']) {
            const prompt = buildReviewPrompt({ taskTitle: 'A', gitRevision, gitReference: gitRevision + ' src/a.ts', worktreeBase });
            assert.ok(!/HEAD|git status|git diff --cached/.test(prompt), prompt);
            assert.ok(prompt.includes(gitRevision) && prompt.includes('src/a.ts'));
          }
        });
        test('agent flow blocks stale gates, permits parallel tasks and passes approved results only', () => {
          const a = { ...newStep(1, 'codex', [], 'D:/project'), name: 'A', prompt: 'implement' };
          const b = { ...newStep(2, 'agy', [1], 'D:/project/'), name: 'B', prompt: 'review' };
          const steps = [a, b];
          assert.equal(readyStep(steps, a), true);
          assert.equal(readyStep(steps, { ...a, prompt: ' ' }), false);
          assert.equal(readyStep(steps, b), false);
          a.status = 'pending';
          assert.equal(readyStep(steps, { ...b, dependencies: [] }), true);
          assert.equal(readyStep(steps, { ...b, dependencies: [], target: a.target }), false);
          a.status = 'done';
          assert.equal(readyStep(steps, b), false);
          a.result = 'approved';
          assert.equal(readyStep(steps, b), true);
          assert.equal(readyStep(steps, { ...b, dependencies: [1, 99] }), false);
          assert.equal(readyStep(steps, { ...b, dependencies: [2] }), false);
          assert.ok(stepMessage(steps, b).includes('approved'));
          assert.ok(!stepMessage(steps, { ...b, dependencies: [] }).includes('approved'));
        });

        test('guide content has unique entries and search needs every keyword to match', () => {
          const titles = GUIDE_CHAPTERS.flatMap((c) => c.items.map((i) => i.title));
          assert.ok(GUIDE_CHAPTERS.length >= 10 && titles.length >= 40);
          assert.equal(new Set(titles).size, titles.length);
          assert.equal(new Set(GUIDE_CHAPTERS.map((c) => c.id)).size, GUIDE_CHAPTERS.length);
          assert.ok(GUIDE_CHAPTERS.every((c) => c.items.length > 0 && c.items.every((i) => i.title && i.desc)));
          const id = (s) => s;
          assert.equal(filterGuide(GUIDE_CHAPTERS, '   ', id), GUIDE_CHAPTERS);
          const shots = filterGuide(GUIDE_CHAPTERS, '截图', id);
          assert.ok(shots.length >= 1 && shots.every((c) => c.items.length > 0));
          assert.deepEqual(filterGuide(GUIDE_CHAPTERS, '截图 不存在的词', id), []);
          const upper = filterGuide(GUIDE_CHAPTERS, 'GIT', id);
          assert.ok(upper.some((c) => c.items.length > 0));
          const english = filterGuide(GUIDE_CHAPTERS, 'screenshot', (s) => (s === '区域截图与长截图' ? 'Region and scrolling screenshots' : s));
          assert.equal(english.flatMap((c) => c.items).length, 1);
        });

        test('runningOverview lists alive tasks in sidebar order and trims terminal snapshots', () => {
          const mk = (id, cwd, status) => ({ id, groupId: 'codex', title: id, status, cwd, createdAt: 1 });
          const folders = [{ path: 'D:/b', isExpanded: true }, { path: 'D:/a', isExpanded: false }];
          const tasks = [mk('a1', 'D:/a', 'running'), mk('b1', 'D:/b', 'idle'), mk('b2', 'D:/b', 'stopped'), mk('a2', 'D:/a', 'error'), mk('b3', 'D:/b', 'waiting'), mk('a3', 'D:/a', 'starting')];
          assert.deepEqual(runningOverviewTasks(folders, tasks).map((t) => t.id), ['b1', 'b3', 'a1', 'a3']);
          assert.deepEqual(runningOverviewTasks(folders, []), []);
          assert.deepEqual(trimSnapshotLines(['', '  ', 'a  ', '', '', '', 'b', '\t', '']), ['a', '', 'b']);
          assert.deepEqual(trimSnapshotLines([]), []);
          assert.deepEqual(trimSnapshotLines(['   ', '']), []);
          const many = Array.from({ length: 40 }, (_, i) => 'line ' + i);
          assert.equal(trimSnapshotLines(many).length, SNAPSHOT_LINES);
          assert.equal(trimSnapshotLines(many).at(-1), 'line 39');
          assert.deepEqual(trimSnapshotLines(many, 2), ['line 38', 'line 39']);
          assert.deepEqual(trimSnapshotLines(many, 0), []);
          const snap = ['x', 'y'];
          assert.equal(sameSnapshot(snap, snap), true);
          assert.equal(sameSnapshot(snap, ['x', 'y']), true);
          assert.equal(sameSnapshot(snap, ['x', 'z']), false);
          assert.equal(sameSnapshot(snap, ['x']), false);
          assert.equal(sameSnapshot(null, null), true);
          assert.equal(sameSnapshot(null, []), false);
          assert.equal(sameSnapshot(undefined, null), false);
        });

        test('previewSelection builds multi-line and single-line prompts with path and line refs', () => {
          assert.equal(relativeToCwd('D:\\\\Proj\\\\docs\\\\a.md', 'd:/proj/'), 'docs/a.md');
          assert.equal(relativeToCwd('D:/Other/a.md', 'D:/Proj'), 'D:/Other/a.md');
          assert.equal(relativeToCwd('./notes/b.md', 'D:/Proj'), 'notes/b.md');
          const prompt = buildSelectionPrompt({ text: '第一段\\n\\n第二段\\n', startLine: 12, endLine: 14 }, 'D:/Proj/docs/a.md', 'D:/Proj');
          assert.equal(prompt.multiline, '\\u0060docs/a.md:12-14\\u0060\\n> 第一段\\n>\\n> 第二段\\n');
          assert.equal(prompt.singleLine, 'docs/a.md:12-14 "第一段 第二段" ');
          assert.equal(prompt.forTerminalCwd('d:/proj/').singleLine, prompt.singleLine);
          assert.equal(prompt.forTerminalCwd('D:/Other').singleLine, 'D:/Proj/docs/a.md:12-14 "第一段 第二段" ');
          assert.ok(prompt.forTerminalCwd('D:/Proj.worktrees/feature').multiline.startsWith(String.fromCharCode(96) + 'D:/Proj/docs/a.md:12-14'));
          assert.equal(buildSelectionPrompt({ text: 'x', startLine: 3, endLine: 3 }, 'a.md', '').singleLine, 'a.md:3 "x" ');
          assert.equal(buildSelectionPrompt({ text: 'x' }, 'D:/Proj/my notes.md', 'D:/Proj').singleLine, '"my notes.md" "x" ');
          assert.equal(buildSelectionPrompt({ text: '  \\n\\t' }, 'a.md', ''), null);
          const long = buildSelectionPrompt({ text: 'a'.repeat(MAX_QUOTE_CHARS + 50) }, 'a.md', '');
          assert.ok(long.multiline.endsWith('\\n> …\\n'));
          assert.ok(long.singleLine.length < 260);
          assert.ok(!long.singleLine.includes('\\n'));
        });

        test('previewSelection maps offsets and rendered text back to source lines and formats media time', () => {
          const content = 'l1\\nl2\\nl3\\n';
          assert.deepEqual(lineRangeOfOffsets(content, 0, 2), { startLine: 1, endLine: 1 });
          assert.deepEqual(lineRangeOfOffsets(content, 3, 9), { startLine: 2, endLine: 3 });
          assert.deepEqual(lineRangeOfOffsets(content, 0, 6), { startLine: 1, endLine: 2 }, 'selection ending at a line start excludes that line');
          const source = '# 标题\\n\\n这是第一段文字，讲了很多事情。\\n\\n- 列表项一\\n- 列表项二\\n';
          assert.deepEqual(locateLinesInSource(source, '这是第一段文字，讲了很多事情。'), { startLine: 3, endLine: 3 });
          assert.deepEqual(locateLinesInSource(source, '这是第一段文字，讲了很多事情。\\n列表项一\\n列表项二'), { startLine: 3, endLine: 6 });
          assert.equal(locateLinesInSource('重复\\n重复\\n', '重复'), undefined, 'ambiguous first line is not located');
          assert.equal(locateLinesInSource(source, '不存在的句子'), undefined);
          assert.equal(formatMediaTime(0), '00:00.0');
          assert.equal(formatMediaTime(12.34), '00:12.3');
          assert.equal(formatMediaTime(3725.06), '1:02:05.0');
          assert.equal(formatMediaTime(Number.NaN), '00:00.0');
          const ts = buildTimestampPrompt('D:/Proj/out/v1.mp4', 'D:/Proj', 12.34, '第一句\\n字幕');
          assert.equal(ts.singleLine, 'out/v1.mp4 @ 00:12.3 "第一句 字幕" ');
          assert.equal(ts.multiline, ts.singleLine);
          assert.equal(ts.forTerminalCwd('D:/Other').singleLine, 'D:/Proj/out/v1.mp4 @ 00:12.3 "第一句 字幕" ');
          assert.equal(buildTimestampPrompt('v.mp4', '', 1).singleLine, 'v.mp4 @ 00:01.0 ');
        });

        test('subtitles parse SRT, WebVTT and ASS timing and text and find the active cue', () => {
          assert.equal(parseSubtitleTime('01:02:03,456'), 3723.456);
          assert.equal(parseSubtitleTime('02:03.5'), 123.5);
          assert.equal(parseSubtitleTime('0:00:01.20'), 1.2);
          assert.ok(Number.isNaN(parseSubtitleTime('abc')));
          const srt = '\\uFEFF1\\r\\n00:00:01,000 --> 00:00:02,500\\r\\n<i>你好</i>\\r\\n世界\\r\\n\\r\\n2\\r\\n00:00:03,000 --> 00:00:04,000\\r\\nSecond\\r\\n\\r\\n3\\r\\nbroken --> line\\r\\nskip\\r\\n';
          const cues = parseSubtitles(srt, 'a.srt');
          assert.deepEqual(cues, [{ start: 1, end: 2.5, text: '你好\\n世界' }, { start: 3, end: 4, text: 'Second' }]);
          const vtt = 'WEBVTT\\n\\nNOTE 注释\\n\\n00:05.000 --> 00:06.000 position:10% align:start\\nLater\\n\\nintro\\n00:01.000 --> 00:02.000\\nFirst\\n';
          assert.deepEqual(parseSubtitles(vtt, 'a.vtt').map((cue) => [cue.start, cue.end, cue.text]), [[1, 2, 'First'], [5, 6, 'Later']]);
          const ass = '[Script Info]\\nTitle: x\\n\\n[V4+ Styles]\\nFormat: Name, Fontname\\n\\n[Events]\\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\\nDialogue: 0,0:00:01.50,0:00:03.00,Default,,0,0,0,,{\\\\an8}第一行\\\\N第二行, 含逗号\\nComment: 0,0:00:04.00,0:00:05.00,Default,,0,0,0,,忽略\\nDialogue: 0,0:00:04.00,0:00:05.00,Default,,0,0,0,,a\\\\hb\\n';
          assert.deepEqual(parseSubtitles(ass, 'a.ass'), [{ start: 1.5, end: 3, text: '第一行\\n第二行, 含逗号' }, { start: 4, end: 5, text: 'a b' }]);
          assert.deepEqual(parseSubtitles('', 'a.srt'), []);
          assert.equal(findCueIndex(cues, 0.5), -1);
          assert.equal(findCueIndex(cues, 1), 0);
          assert.equal(findCueIndex(cues, 2.6), -1, 'gap between cues shows nothing');
          assert.equal(findCueIndex(cues, 3.5), 1);
          assert.equal(findCueIndex(cues, 9), -1);
          assert.equal(findCueIndex([], 1), -1);
          const overlap = [{ start: 0, end: 10, text: 'long' }, { start: 2, end: 3, text: 'short' }];
          assert.equal(findCueIndex(overlap, 5), 0, 'an earlier long cue stays active after a short one ends');
          assert.deepEqual(subtitleCandidates('D:/p/clip.v2.mp4'), ['D:/p/clip.v2.srt', 'D:/p/clip.v2.vtt', 'D:/p/clip.v2.ass', 'D:/p/clip.v2.ssa']);
          assert.deepEqual(subtitleCandidates('D:\\\\p.d\\\\clip'), ['D:\\\\p.d\\\\clip.srt', 'D:\\\\p.d\\\\clip.vtt', 'D:\\\\p.d\\\\clip.ass', 'D:\\\\p.d\\\\clip.ssa']);
        });

        test('Terminal snapshot deduplicates overlapping PTY batches before sanitization', () => {
          const target = { lastSeq: 3, pendingData: 'ABC' };
          const batch = new PtyOutputBatcher((_id, data, seq) => appendTerminalChunk(target, data, seq));
          batch.setActive('left');
          batch.push('right', 'ABC', 0);
          batch.push('right', 'DEF', 3);
          batch.flush('right');
          assert.deepEqual(target, { lastSeq: 6, pendingData: 'ABCDEF' });
          assert.equal(appendTerminalChunk(target, 'EF', 6), '');
          assert.equal(appendTerminalChunk(target, 'old', 3), '');
          assert.equal(appendTerminalChunk(target, 'DEF中文🌱', 10), '中文🌱');
          assert.equal(appendTerminalChunk(target, 'gap', 17), 'gap');
          assert.equal(appendTerminalChunk(target, 'invalid', NaN), '');
          assert.equal(appendTerminalChunk(target, 'legacy'), 'legacy');
          assert.equal(target.pendingData, 'ABCDEF中文🌱gaplegacy');
          assert.equal(target.lastSeq, 17);
        });

        test('PtyOutputBatcher emits monotonic seq and preserves surrogate pairs', async () => {
          const events: Array<{ id: string; data: string; seq: number }> = [];
          const batcher = new PtyOutputBatcher((id, data, seq) => events.push({ id, data, seq }));
          batcher.setActive('s1');

          batcher.push('s1', 'abc', 0);
          assert.equal(events.length, 1);
          assert.deepEqual(events[0], { id: 's1', data: 'abc', seq: 3 });

          // Burst within the same millisecond batches together and advances seq; discard drops pending without emitting
          batcher.push('s1', 'de', 3);
          batcher.push('s1', 'fgh', 5);
          batcher.flush('s1');
          assert.equal(events.length, 2);
          assert.deepEqual(events[1], { id: 's1', data: 'defgh', seq: 8 });
          batcher.push('s1', 'stale-chunk', 8);
          batcher.discard('s1');
          assert.equal(events.length, 2);

          // Surrogate pair at 64 KB split boundary stays intact
          const prefix = 'x'.repeat(65535);
          const emoji = '😀'; // length 2 surrogate pair
          const big = prefix + emoji + 'z';
          batcher.push('s2', big, 100);
          batcher.flush('s2');
          const s2Text = events.filter((e) => e.id === 's2').map((e) => e.data).join('');
          const s2LastSeq = events.filter((e) => e.id === 's2').at(-1)!.seq;
          assert.equal(s2Text, big);
          assert.equal(s2LastSeq, 100 + big.length);
        });

        test('shell activity belongs to its PTY and ignores service branches and recycled parents', () => {
          const root = (id: number) => [id + ',1,100,shell', (id + 1) + ',' + id + ',101,cli'];
          const records = [
            ...root(10), '12,11,102,shell', '13,11,103,shell',
            ...root(20), '22,21,102,service', '23,22,103,shell',
            ...root(30), '32,31,110,other', '33,32,105,shell',
            ...root(40), '42,41,102,other', '43,42,103,shell',
            ...root(50), '52,50,102,shell', '53,52,103,cli',
            '70,71,100,shell', '71,72,100,other', '72,71,100,other',
          ];
          const roots = [10, 20, 30, 40, 50];
          assert.deepEqual([...findActiveShellRoots(records.join(';'), roots)], [10, 40]);
          assert.deepEqual([...findActiveShellRoots(records.filter((row) => !row.startsWith('12,')).join(';'), roots)], [10, 40]);
          assert.deepEqual([...findActiveShellRoots(records.filter((row) => !/^1[23],/.test(row)).join(';'), roots)], [40]);
        });

        test('PtyManager snapshot, fast-exit tracking, restart fresh options and command wrapping', async () => {
          const spawned: Array<{ file: string; args: string[]; options: any; emitData: (d: string) => void; emitExit: (code: number) => void }> = [];
          let nextPid = 900000; // non-existent high PID
          (globalThis as any).__ONEAI_MOCK_PTY_SPAWN__ = (file: string, args: string[], options: any) => {
            let onDataCb: ((d: string) => void) | null = null;
            let onExitCb: ((e: { exitCode: number }) => void) | null = null;
            const proc = {
              pid: ++nextPid,
              onData(cb: (d: string) => void) { onDataCb = cb; return { dispose() {} }; },
              onExit(cb: (e: { exitCode: number }) => void) { onExitCb = cb; return { dispose() {} }; },
              write() {},
              resize() {},
              kill() {},
            };
            spawned.push({
              file,
              args,
              options,
              emitData: (d) => onDataCb?.(d),
              emitExit: (exitCode) => onExitCb?.({ exitCode }),
            });
            return proc;
          };

          const workDir = path.join(fixtureRoot, 'proj');
          const accDir1 = path.join(fixtureRoot, 'acc-codex-1');
          const accDir2 = path.join(fixtureRoot, 'acc-codex-2');
          fs.mkdirSync(workDir, { recursive: true });

          const mgr = new PtyManager(async (...args) => (globalThis as any).__ONEAI_MOCK_PTY_SPAWN__(...args));
          const sent: Array<{ channel: string; payload: any }> = [];
          mgr.setWindow({
            isDestroyed: () => false,
            webContents: { send: (channel: string, payload: any) => sent.push({ channel, payload }) },
          } as any);

          // Unconfigured restart fails cleanly instead of falling back to plain PowerShell in OneAI cwd
          const missingRestart = await mgr.restartSession('never-seen');
          assert.equal(missingRestart.success, false);
          assert.ok(missingRestart.error);

          // Quoted executable path gets PowerShell call operator (&) and account env
          const prevOpenAiKey = process.env.OPENAI_API_KEY;
          process.env.OPENAI_API_KEY = 'global-test-value';
          const createRes = await mgr.createSession({
            id: 'task-1',
            command: '"C:\\\\Program Files\\\\Tool\\\\cli.cmd" --flag',
            cwd: workDir,
            account: { cliId: 'codex', configDir: accDir1, env: { CUSTOM_VAR: 'v1' } },
          });
          assert.equal(createRes.success, true);
          assert.equal(createRes.reused, undefined);
          assert.equal(spawned.length, 1);
          assert.equal(spawned[0].file, 'powershell.exe');
          assert.match(spawned[0].args.at(-1)!, /& "C:\\\\Program Files\\\\Tool\\\\cli\.cmd" --flag/);
          assert.equal(spawned[0].options.env.CODEX_HOME, accDir1);
          assert.equal(spawned[0].options.env.CUSTOM_VAR, 'v1');
          // Account sessions skip the PowerShell profile and drop inherited global API keys
          assert.equal(spawned[0].args[0], '-NoProfile');
          assert.equal(Object.keys(spawned[0].options.env).some((key) => key.toUpperCase() === 'OPENAI_API_KEY'), false);
          if (prevOpenAiKey === undefined) delete process.env.OPENAI_API_KEY; else process.env.OPENAI_API_KEY = prevOpenAiKey;

          spawned[0].emitData('boot-line\\r\\n');
          const liveSnap = mgr.getSessionSnapshot('task-1');
          assert.equal(liveSnap.alive, true);
          assert.equal(liveSnap.buffer, 'boot-line\\r\\n');
          assert.equal(liveSnap.seq, 'boot-line\\r\\n'.length);
          assert.equal(liveSnap.exitCode, undefined);
          const paste = String.fromCharCode(27) + '[200~revise' + String.fromCharCode(27) + '[201~';
          assert.equal(mgr.writeReviewInput('task-1', paste, liveSnap.seq - 1), false);
          assert.equal(mgr.writeReviewInput('task-1', 'arbitrary input', liveSnap.seq), false);
          assert.equal(mgr.writeReviewInput('task-1', paste, liveSnap.seq), true);
          spawned[0].emitData('permission prompt');
          assert.equal(mgr.writeReviewInput('task-1', String.fromCharCode(13), liveSnap.seq), false);

          const selected = await mgr.createSession({ id: 'task-1' });
          assert.equal(selected.reused, true);
          assert.equal(selected.buffer, liveSnap.buffer + 'permission prompt');
          assert.equal(spawned.length, 1);
          assert.equal(startOutcome(selected, 'running').status, 'running');
          assert.equal(startOutcome(selected, 'waiting').status, 'waiting');
          assert.equal(startOutcome(createRes, 'running').status, 'idle');
          assert.equal(startOutcome(missingRestart, 'waiting').status, 'error');
          assert.equal(isTerminalProtocolReply('\\x1b[I'), true);
          assert.equal(isTerminalProtocolReply('\\x1b[O'), true);
          assert.equal(isTerminalProtocolReply('\\x1b[1;1R'), true);
          assert.equal(isTerminalProtocolReply('\\x1b[?62;4c'), true);
          assert.equal(isTerminalProtocolReply('\\x1b]11;rgb:1e1e/1e1e/1e1e\\x1b\\\\'), true);
          assert.equal(isTerminalProtocolReply('\\x1b[?0u'), true);
          assert.equal(isTerminalProtocolReply('a'), false);
          assert.equal(isTerminalProtocolReply('\\r'), false);
          assert.equal(isTerminalProtocolReply('\\x1b[A'), false);
          assert.equal(isTerminalProtocolReply('\\x1b[200~hello\\x1b[201~'), false);

          // Fast exit records exitCode in snapshot
          spawned[0].emitExit(17);
          const deadSnap = mgr.getSessionSnapshot('task-1');
          assert.equal(deadSnap.alive, false);
          assert.equal(deadSnap.exitCode, 17);
          assert.equal(deadSnap.buffer, liveSnap.buffer + 'permission prompt');

          // Restart with updated account env refreshes env and keeps seq monotonic
          const restartRes = await mgr.restartSession('task-1', {
            account: { cliId: 'codex', configDir: accDir2, env: { CUSTOM_VAR: 'v2' } },
          });
          assert.equal(restartRes.success, true);
          assert.equal(spawned.length, 2);
          assert.equal(spawned[1].options.env.CODEX_HOME, accDir2);
          assert.equal(spawned[1].options.env.CUSTOM_VAR, 'v2');
          spawned[1].emitData('hi');
          assert.ok(mgr.getSessionSnapshot('task-1').seq > deadSnap.seq);

          // pwsh / wsl open interactive shells directly
          await mgr.createSession({ id: 'task-pwsh', command: 'pwsh', cwd: workDir });
          assert.equal(spawned.at(-1)!.file, 'pwsh.exe');
          assert.deepEqual(spawned.at(-1)!.args, ['-NoExit', '-ExecutionPolicy', 'Bypass']);
          await mgr.createSession({ id: 'task-wsl', command: 'wsl', cwd: workDir });
          assert.equal(spawned.at(-1)!.file, 'wsl.exe');
          await mgr.createSession({ id: 'task-comment', command: 'mycli --fast # trailing comment', cwd: workDir, shell: true });
          assert.match(spawned.at(-1)!.args.at(-1)!, /mycli --fast # trailing comment\\nif \\(\\$null -ne \\$LASTEXITCODE\\)/);

          // Codex interactive launches get --no-alt-screen so OneAI scrollback / back-to-top work natively
          assert.equal(withCodexInlineMode('codex'), 'codex --no-alt-screen');
          assert.equal(withCodexInlineMode('codex resume abc-123'), 'codex --no-alt-screen resume abc-123');
          assert.equal(withCodexInlineMode('codex --model gpt-5.4'), 'codex --no-alt-screen --model gpt-5.4');
          assert.equal(withCodexInlineMode('codex --no-alt-screen'), 'codex --no-alt-screen');
          assert.equal(withCodexInlineMode('codex -c tui.alternate_screen=always'), 'codex -c tui.alternate_screen=always');
          assert.equal(withCodexInlineMode('codex login'), 'codex login');
          assert.equal(withCodexInlineMode('codex update'), 'codex update');
          assert.equal(withCodexInlineMode('codex exec "hi"'), 'codex exec "hi"');
          assert.equal(withCodexInlineMode('claude'), 'claude');

          const codexRes = await mgr.createSession({ id: 'task-codex', command: 'codex', cwd: workDir });
          assert.equal(codexRes.success, true);
          assert.ok(spawned.at(-1)!.args.at(-1)!.includes('\\ncodex --no-alt-screen\\n'));
          const codexResumeRes = await mgr.createSession({ id: 'task-codex-resume', command: 'codex resume sess-1', cwd: workDir });
          assert.equal(codexResumeRes.success, true);
          assert.ok(spawned.at(-1)!.args.at(-1)!.includes('\\ncodex --no-alt-screen resume sess-1\\n'));
          mgr.destroyAll();
        });

        test('PTY acknowledgements ignore invalid values and survive clear and restart', async () => {
          const processes: any[] = [];
          const mgr = new PtyManager(async () => {
            const state: any = { ack: [], emit: null };
            processes.push(state);
            return { pid: 0, onData(cb: any) { state.emit = cb; }, onExit() {}, resize() {}, kill() {}, acknowledge(n: number) { state.ack.push(n); } } as any;
          });
          await mgr.createSession({ id: 'flow', cwd: fixtureRoot });
          processes[0].emit('abc');
          assert.deepEqual(processes[0].ack, [3]);
          mgr.getSessionSnapshot('flow');
          processes[0].emit('def');
          for (const n of [-1, NaN, Infinity, 7, 3.5]) mgr.acknowledge('flow', n);
          assert.deepEqual(processes[0].ack, [3]);
          mgr.acknowledge('flow', 6);
          mgr.acknowledge('flow', 6);
          assert.deepEqual(processes[0].ack, [3, 3]);
          processes[0].emit('ghi');
          mgr.clearSessionBuffer('flow');
          assert.deepEqual(processes[0].ack, [3, 3, 3]);
          assert.equal(mgr.getSessionSnapshot('flow').buffer, '');
          await mgr.restartSession('flow');
          processes[0].emit('stale');
          processes[1].emit('new');
          assert.equal(mgr.getSessionSnapshot('flow').buffer, 'new');
          mgr.acknowledge('flow', 9);
          assert.deepEqual(processes[1].ack, []);
          mgr.acknowledge('flow', 12);
          assert.deepEqual(processes[1].ack, [3]);
          mgr.destroyAll();
        });

        test('PTY creation cancellation and duplicate requests preserve lifecycle', async () => {
          let finish: any;
          let killed = false;
          const mgr = new PtyManager(() => new Promise(resolve => { finish = resolve; }));
          const first = mgr.createSession({ id: 'pending', cwd: fixtureRoot });
          assert.equal(mgr.createSession({ id: 'pending', cwd: fixtureRoot }), first);
          while (!finish) await new Promise(resolve => setTimeout(resolve, 1));
          mgr.killSession('pending');
          finish({ pid: 0, kill() { killed = true; } } as any);
          assert.equal((await first).success, false);
          assert.equal(killed, true);
          assert.equal(mgr.aliveCount(), 0);
        });

        test('Usage cache isolates changed files and rejects incomplete or stale data', async () => {
          const file = path.join(fixtureRoot, 'cache-source.jsonl');
          await fsp.writeFile(file, 'fixture');
          const stat = await fsp.stat(file);
          const value = { mtimeMs: stat.mtimeMs, size: stat.size, sessionId: 'cached-session', entries: Array.from({ length: 600 }, (_, ts) => ({ ts, model: 'test', input: 1, output: 2, cacheRead: 0, cacheWrite: 0 })) };
          scheduleSaveDiskCache(file, value);
          let read;
          for (let i = 0; i < 100 && !read; i++) {
            await new Promise(resolve => setTimeout(resolve, 10));
            read = await readDiskCache(file, stat);
          }
          assert.deepEqual(read, value);
          assert.equal(await readDiskCache(file, { ...stat, size: stat.size + 1 } as any), undefined);
          const cacheDir = path.join(fixtureRoot, 'userData', 'usage-cache-v6');
          const cacheFiles = await fsp.readdir(cacheDir);
          assert.equal(cacheFiles.length, 1);
          const target = path.join(cacheDir, cacheFiles[0]);
          await fsp.writeFile(target, JSON.stringify({ mtimeMs: stat.mtimeMs, size: stat.size }) + '\\n');
          assert.equal(await readDiskCache(file, stat), undefined);
          scheduleSaveDiskCache(file, value);
          for (let i = 0; i < 100; i++) {
            await new Promise(resolve => setTimeout(resolve, 10));
            if (await readDiskCache(file, stat)) break;
          }
          assert.deepEqual(await readDiskCache(file, stat), value);
        });

        test('Summary directory cache reuses enumeration and detects entry changes', async () => {
          const dir = path.join(fixtureRoot, 'directory-cache');
          await fsp.mkdir(dir);
          await fsp.writeFile(path.join(dir, 'a.jsonl'), 'a');
          const first = await readSessionDirectory(dir);
          assert.equal(await readSessionDirectory(dir), first);
          await fsp.appendFile(path.join(dir, 'a.jsonl'), 'more');
          assert.deepEqual((await readSessionDirectory(dir)).map(e => e.name), ['a.jsonl']);
          await fsp.writeFile(path.join(dir, 'b.jsonl'), 'b');
          const future = new Date(Date.now() + 1000);
          await fsp.utimes(dir, future, future);
          assert.equal((await readSessionDirectory(dir)).length, 2);
        });

        test('parseTomlStrings strips comments and isolates sections accurately', () => {
          const toml = [
            '# model = "commented-out"',
            'fallback_model = "wrong-suffix"',
            'model = "gpt-5.5" # inline comment',
            'model_reasoning_effort = \\'high\\'',
            'endpoint = "https://api.example.com/v1#keep-hash" # strip this',
            '',
            '[profiles.fast]',
            'model = "gpt-5-mini"',
            'model_reasoning_effort = "low"',
            '',
            '[models."kimi-k3"]',
            'model = "k3-pro"',
            '',
            '[model]',
            'default = "grok-4.7"',
          ].join('\\n');

          const parsed = parseTomlStrings(toml);
          assert.equal(parsed.get('')?.get('model'), 'gpt-5.5');
          assert.equal(parsed.get('')?.get('model_reasoning_effort'), 'high');
          assert.equal(parsed.get('')?.get('endpoint'), 'https://api.example.com/v1#keep-hash');
          assert.equal(parsed.get('profiles.fast')?.get('model'), 'gpt-5-mini');
          assert.equal(parsed.get('models.kimi-k3')?.get('model'), 'k3-pro');
          assert.equal(parsed.get('model')?.get('default'), 'grok-4.7');
        });

        test('music-library enforces realpath containment, SSRF guards and body size cap', async () => {
          const musicDir = path.join(fixtureRoot, 'music-box');
          const outsideDir = path.join(fixtureRoot, 'outside-box');
          await fsp.mkdir(musicDir, { recursive: true });
          await fsp.mkdir(outsideDir, { recursive: true });
          const trackFile = path.join(musicDir, 'song.mp3');
          const secretAudio = path.join(outsideDir, 'secret.mp3');
          await fsp.writeFile(trackFile, Buffer.from('ID3-demo-track-bytes'));
          await fsp.writeFile(secretAudio, Buffer.from('ID3-secret'));

          // Junction inside musicDir pointing outside must not expose tracks
          const junctionPath = path.join(musicDir, 'linked-dir');
          try { await fsp.symlink(outsideDir, junctionPath, 'junction'); } catch {}

          const listed = await listTracks(musicDir);
          assert.equal(listed.tracks.length, 1);
          assert.equal(listed.tracks[0].name, 'song');

          // Case-variant path on Windows still resolves cleanly
          const toggledCase = trackFile.replace(/^[A-Za-z]/, (c) => (c === c.toLowerCase() ? c.toUpperCase() : c.toLowerCase()));
          const allowed = await resolveAllowedTrack(toggledCase);
          assert.ok(allowed);
          assert.equal(allowed.mime, 'audio/mpeg');

          // Traversal and outside paths are rejected
          assert.equal(await resolveAllowedTrack(secretAudio), null);
          assert.equal(await resolveAllowedTrack(path.join(junctionPath, 'secret.mp3')), null);
          const forbiddenResp = await serveMusicTrack(new Request('oneai-music://track?file=' + encodeURIComponent(secretAudio)));
          assert.equal(forbiddenResp.status, 403);

          const rangeResp = await serveMusicTrack(new Request('oneai-music://track?file=' + encodeURIComponent(trackFile), {
            headers: { Range: 'bytes=0-2' },
          }));
          assert.equal(rangeResp.status, 206);
          assert.equal(rangeResp.headers.get('Access-Control-Allow-Origin'), '*');
          assert.equal(await rangeResp.text(), 'ID3');

          // SSRF guard on remote playlists
          assert.equal(isLocalOrLinkLocalHost('127.0.0.1'), true);
          assert.equal(isLocalOrLinkLocalHost('localhost'), true);
          assert.equal(isLocalOrLinkLocalHost('169.254.169.254'), true);
          assert.equal(isLocalOrLinkLocalHost('[::1]'), true);
          assert.equal(isLocalOrLinkLocalHost('stream.example.com'), false);

          const m3u = [
            '#EXTM3U',
            '#EXTINF:-1,Internal Probe',
            'http://127.0.0.1:8080/admin.mp3',
            '#EXTINF:-1,Metadata Probe',
            'http://169.254.169.254/latest/meta-data',
            '#EXTINF:-1,HLS Unsupported',
            'https://cdn.example.com/live.m3u8',
            '#EXTINF:-1,Public Stream',
            '/channels/lofi.mp3',
          ].join('\\n');
          const parsedRemote = parsePlaylist(m3u, new URL('https://radio.example.com/list.m3u'), '.m3u');
          assert.deepEqual(parsedRemote, [{ name: 'Public Stream', url: 'https://radio.example.com/channels/lofi.mp3' }]);

          // Streaming byte cap aborts oversized chunked response without Content-Length
          let cancelled = false;
          const bigStream = new ReadableStream<Uint8Array>({
            pull(controller) {
              controller.enqueue(new Uint8Array(600 * 1024));
            },
            cancel() {
              cancelled = true;
            },
          });
          const capped = await readBodyTextCapped(new Response(bigStream), 1024 * 1024);
          assert.equal(capped, null);
          assert.equal(cancelled, true);
        });

        test('task-summary resolves resumed Codex archived sessions and resumed Kimi sessions despite older mtime', async () => {
          const codexHome = path.join(fixtureRoot, 'codex-home');
          const kimiHome = path.join(fixtureRoot, 'kimi-home');
          const projectDir = path.join(fixtureRoot, 'workspace-a');
          await fsp.mkdir(path.join(codexHome, 'archived_sessions'), { recursive: true });
          await fsp.mkdir(path.join(kimiHome, 'sessions', 'proj-hash', 'kimi-sess-old'), { recursive: true });
          await fsp.mkdir(path.join(kimiHome, 'sessions', 'proj-hash', 'kimi-unrelated-old'), { recursive: true });
          await fsp.mkdir(projectDir, { recursive: true });

          const oldTime = new Date(Date.now() - 7 * 24 * 3600_000);
          const archivedRollout = path.join(codexHome, 'archived_sessions', 'rollout-2026-01-01-codex-archived-123.jsonl');
          const codexLines = [
            JSON.stringify({ type: 'session_meta', payload: { id: 'codex-archived-123', cwd: projectDir, source: 'cli', timestamp: oldTime.toISOString() } }),
            JSON.stringify({ type: 'event_msg', payload: { type: 'user_message', message: 'Resume archived Codex work' } }),
            JSON.stringify({ type: 'turn_context', payload: { model: 'gpt-5.4', effort: 'medium' } }),
            JSON.stringify({ type: 'event_msg', payload: { type: 'token_count', info: {
              total_token_usage: { input_tokens: 100, cached_input_tokens: 80, output_tokens: 15, total_tokens: 115 },
              last_token_usage: { input_tokens: 75 }, model_context_window: 100,
            } } }),
          ].join('\\n') + '\\n';
          await fsp.writeFile(archivedRollout, codexLines);
          await fsp.utimes(archivedRollout, oldTime, oldTime);

          const kimiStateFile = path.join(kimiHome, 'sessions', 'proj-hash', 'kimi-sess-old', 'state.json');
          await fsp.writeFile(kimiStateFile, JSON.stringify({
            id: 'kimi-sess-old',
            cwd: projectDir,
            createdAt: oldTime.getTime(),
            lastPrompt: 'Resume old Kimi session',
          }));
          await fsp.utimes(kimiStateFile, oldTime, oldTime);

          const kimiUnrelatedFile = path.join(kimiHome, 'sessions', 'proj-hash', 'kimi-unrelated-old', 'state.json');
          await fsp.writeFile(kimiUnrelatedFile, JSON.stringify({
            id: 'kimi-unrelated-old',
            cwd: projectDir,
            createdAt: oldTime.getTime(),
            lastPrompt: 'Should not leak into new Kimi task',
          }));
          await fsp.utimes(kimiUnrelatedFile, oldTime, oldTime);

          const now = Date.now();
          const summaries = await readTaskSummaries([
            { id: 't-codex-resumed', cliId: 'codex', cwd: projectDir, createdAt: now, historyId: 'codex-archived-123', configDir: codexHome, includeUsage: true },
            { id: 't-codex-other', cliId: 'codex', cwd: projectDir, createdAt: now, configDir: codexHome, includeUsage: true },
            { id: 't-kimi-resumed', cliId: 'kimi', cwd: projectDir, createdAt: now, historyId: 'kimi-sess-old', configDir: kimiHome },
            { id: 't-kimi-fresh', cliId: 'kimi', cwd: projectDir, createdAt: now, configDir: kimiHome },
          ]);

          assert.equal(summaries['t-codex-resumed']?.text, 'Resume archived Codex work');
          assert.equal(summaries['t-codex-resumed']?.usage?.model, 'gpt-5.4');
          assert.equal(summaries['t-codex-resumed']?.usage?.ctxPercent, 75);
          assert.equal(summaries['t-codex-resumed']?.usage?.tokenInput, 20);
          assert.equal(summaries['t-codex-other']?.usage, undefined);
          assert.equal(summaries['t-kimi-resumed']?.text, 'Resume old Kimi session');
          assert.equal(summaries['t-kimi-fresh']?.text, null);
        });

        test('Codex task usage falls back to the latest token event in the same project and account', async () => {
          const home = path.join(fixtureRoot, 'codex-recent-usage');
          const otherHome = path.join(fixtureRoot, 'codex-other-account');
          const project = path.join(fixtureRoot, 'codex-project');
          const otherProject = path.join(fixtureRoot, 'other-project');
          const now = Date.now();
          const iso = (offset: number) => new Date(now + offset).toISOString();
          const writeRollout = async (id: string, cwd: string, options: {
            home?: string; birth: number; tokenAt?: number; total?: number; mtime: number; review?: boolean;
          }) => {
            const birth = new Date(now + options.birth);
            const dir = path.join(options.home ?? home, 'sessions', String(birth.getFullYear()),
              String(birth.getMonth() + 1).padStart(2, '0'), String(birth.getDate()).padStart(2, '0'));
            await fsp.mkdir(dir, { recursive: true });
            const log = path.join(dir, 'rollout-' + id + '.jsonl');
            const rows: unknown[] = [
              { type: 'session_meta', payload: { id, cwd, source: 'cli', timestamp: birth.toISOString() } },
              { type: 'turn_context', timestamp: birth.toISOString(), payload: { model: options.review ? 'codex-auto-review' : 'gpt-codex' } },
            ];
            if (options.tokenAt !== undefined) {
              rows.push({ type: 'event_msg', timestamp: iso(options.tokenAt), payload: { type: 'token_count', info: {
                total_token_usage: { input_tokens: 80, cached_input_tokens: 20, output_tokens: 10, total_tokens: options.total },
                last_token_usage: { input_tokens: 40 }, model_context_window: 100,
              } } });
            }
            await fsp.writeFile(log, rows.map(row => JSON.stringify(row)).join('\\n') + '\\n');
            const mtime = new Date(now + options.mtime);
            await fsp.utimes(log, mtime, mtime);
          };
          await writeRollout('older-thread', project, { birth: -80_000, tokenAt: -20_000, total: 210, mtime: -1_000 });
          await writeRollout('newest-usage', project, { birth: -60_000, tokenAt: -10_000, total: 310, mtime: -9_000 });
          await writeRollout('no-usage', project, { birth: -8_000, mtime: -500 });
          await writeRollout('review', project, { birth: -7_000, tokenAt: -6_000, total: 410, mtime: -5_000, review: true });
          await writeRollout('other-project', otherProject, { birth: -6_000, tokenAt: -4_000, total: 510, mtime: -3_000 });
          await writeRollout('other-account', project, { home: otherHome, birth: -5_000, tokenAt: -3_000, total: 610, mtime: -2_000 });

          const active = { id: 'active', cliId: 'codex', cwd: project, createdAt: now - 90_000, configDir: home, includeUsage: true };
          const peer = { ...active, id: 'peer', createdAt: now - 70_000, includeUsage: false };
          const result = await readTaskSummaries([
            active, peer,
            { ...active, id: 'other-account-task', configDir: otherHome },
            { ...active, id: 'invalid-account-task', configDir: 'relative' },
          ]);
          assert.equal(result.active?.usageScope, 'latest');
          assert.equal(result.active?.usage?.tokens, 310);
          assert.equal(result.active?.usage?.cacheHitPercent, 25);
          assert.equal(result.active?.usage?.ctxPercent, 40);
          assert.equal(result.active?.usage?.model, undefined);
          assert.equal(result.peer?.usage, undefined);
          assert.equal(result['other-account-task']?.usage?.tokens, 610);
          assert.equal(result['invalid-account-task'], undefined);

          const resumed = await readTaskSummaries([{ ...active, historyId: 'older-thread' }, peer]);
          assert.equal(resumed.active?.usageScope, 'task');
          assert.equal(resumed.active?.usage?.tokens, 210);
          assert.equal(resumed.active?.usage?.model, 'gpt-codex');

          const justCreated = await readTaskSummaries([{ ...active, createdAt: now }]);
          assert.equal(justCreated.active?.usageScope, 'latest');
          assert.equal(justCreated.active?.usage?.tokens, 310);

          const missing = await readTaskSummaries([
            { ...active, historyId: 'missing-thread' },
            { ...active, id: 'empty', cwd: path.join(fixtureRoot, 'empty-project') },
          ]);
          assert.equal(missing.active?.usage, undefined);
          assert.equal(missing.empty?.usage, undefined);
          assert.equal(missing.empty?.usageScope, undefined);
        });

        test('task prompt history lists every user prompt of the task session in order', async () => {
          const project = path.join(fixtureRoot, 'prompt-project');
          await fsp.mkdir(project, { recursive: true });
          const now = Date.now();
          const iso = (offset: number) => new Date(now + offset).toISOString();

          // Claude：只收用户真正输入的文字，跳过命令标签、工具结果与 meta 消息，并带上时间
          const claudeHome = path.join(fixtureRoot, 'prompt-claude');
          const claudeDir = path.join(claudeHome, 'projects', project.replace(/[^a-zA-Z0-9]/g, '-'));
          await fsp.mkdir(claudeDir, { recursive: true });
          const claudeRows = [
            { type: 'user', timestamp: iso(-3_000), message: { content: 'first prompt\\nsecond line' } },
            { type: 'assistant', message: { content: 'ok' } },
            { type: 'user', timestamp: iso(-2_500), message: { content: '<command-name>/clear</command-name>' } },
            { type: 'user', timestamp: iso(-2_400), isMeta: true, message: { content: 'meta' } },
            { type: 'user', timestamp: iso(-2_300), message: { content: [{ type: 'tool_result', content: 'x' }] } },
            { type: 'user', timestamp: iso(-2_000), message: { content: [{ type: 'text', text: 'second prompt' }] } },
          ];
          await fsp.writeFile(path.join(claudeDir, 'claude-sess.jsonl'), 'partial-line\\n' + claudeRows.map((row) => JSON.stringify(row)).join('\\n') + '\\n');
          const claudeTask = { id: 'c1', cliId: 'claude', cwd: project, createdAt: now - 60_000, configDir: claudeHome };
          const claude = await readTaskPrompts({ taskId: 'c1', tasks: [claudeTask] });
          assert.equal(claude.ok, true);
          assert.deepEqual(claude.prompts.map((p) => p.text), ['first prompt\\nsecond line', 'second prompt']);
          assert.equal(claude.prompts[1].at, now - 2_000);
          assert.equal(claude.truncated, undefined);

          await fsp.appendFile(path.join(claudeDir, 'claude-sess.jsonl'), Array.from({ length: 501 }, (_, i) => JSON.stringify({ type: 'user', message: { content: 'extra ' + i } })).join('\\n') + '\\n');
          const clippedHistory = await readTaskPrompts({ taskId: 'c1', tasks: [claudeTask] });
          assert.equal(clippedHistory.truncated, true);
          assert.equal(clippedHistory.prompts.length, 500);
          assert.equal(firstSessionPrompt(clippedHistory), null);

          // Codex：只认 event_msg/user_message；同文件夹两个任务按创建时间各自归属
          const codexHome = path.join(fixtureRoot, 'prompt-codex');
          const writeRollout = async (id: string, birthOffset: number, prompts: string[]) => {
            const birth = new Date(now + birthOffset);
            const dir = path.join(codexHome, 'sessions', String(birth.getFullYear()),
              String(birth.getMonth() + 1).padStart(2, '0'), String(birth.getDate()).padStart(2, '0'));
            await fsp.mkdir(dir, { recursive: true });
            const rows = [
              { type: 'session_meta', payload: { id, cwd: project, source: 'cli', timestamp: birth.toISOString() } },
              { type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'AGENTS.md instructions' }] } },
              ...prompts.map((message, i) => ({ type: 'event_msg', timestamp: iso(birthOffset + i + 1), payload: { type: 'user_message', message } })),
            ];
            await fsp.writeFile(path.join(dir, 'rollout-' + id + '.jsonl'), rows.map((row) => JSON.stringify(row)).join('\\n') + '\\n');
          };
          await writeRollout('codex-a', -50_000, ['a1', 'a2']);
          await writeRollout('codex-b', -20_000, ['b1']);
          const taskA = { id: 'xa', cliId: 'codex', cwd: project, createdAt: now - 55_000, configDir: codexHome };
          const taskB = { id: 'xb', cliId: 'codex', cwd: project, createdAt: now - 25_000, configDir: codexHome };
          const codexA = await readTaskPrompts({ taskId: 'xa', tasks: [taskA, taskB] });
          const codexB = await readTaskPrompts({ taskId: 'xb', tasks: [taskA, taskB] });
          assert.deepEqual(codexA.prompts.map((p) => p.text), ['a1', 'a2']);
          assert.deepEqual(codexB.prompts.map((p) => p.text), ['b1']);
          assert.equal(parseCodexUserLine('{"type":"event_msg","payload":{"type":"user_message","message":"   "}}'), null);
          assert.equal(parseCodexUserLine('{"type":"event_msg","payload":{"type":"user_message"'), null);

          // Kimi：本机只有 state.json 里的最后一条，取完整原文而不是摘要截断版
          const kimiHome = path.join(fixtureRoot, 'prompt-kimi');
          await fsp.mkdir(path.join(kimiHome, 'sessions', 'p', 'k1'), { recursive: true });
          const longPrompt = 'k'.repeat(300);
          await fsp.writeFile(path.join(kimiHome, 'sessions', 'p', 'k1', 'state.json'), JSON.stringify({ id: 'k1', cwd: project, createdAt: now - 1_000, lastPrompt: longPrompt }));
          const kimi = await readTaskPrompts({ taskId: 'k', tasks: [{ id: 'k', cliId: 'kimi', cwd: project, createdAt: now - 2_000, configDir: kimiHome }] });
          assert.deepEqual(kimi.prompts.map((p) => p.text), [longPrompt]);

          // 没有会话、参数无效、不支持的 CLI
          const none = await readTaskPrompts({ taskId: 'n', tasks: [{ id: 'n', cliId: 'claude', cwd: path.join(fixtureRoot, 'no-such'), createdAt: now, configDir: claudeHome }] });
          assert.deepEqual(none, { ok: true, prompts: [], error: 'no-session' });
          assert.equal((await readTaskPrompts(null)).error, 'unsupported');
          assert.equal((await readTaskPrompts({ taskId: 'g', tasks: [{ id: 'g', cliId: 'grok', cwd: project, createdAt: now }] })).error, 'unsupported');
          assert.equal((await readTaskPrompts({ taskId: 'r', tasks: [{ id: 'r', cliId: 'claude', cwd: 'relative', createdAt: now }] })).error, 'unsupported');

          // 渲染进程请求：只带同 CLI 的任务，账号被删除或 CLI 不支持时返回 null
          const accounts = [{ id: 'acc', configDir: codexHome }];
          const clis = [{ id: 'wrap', sessionFormat: 'codex' }];
          const tasks = [
            { id: 't1', groupId: 'codex', cwd: project, createdAt: 1, accountId: 'acc' },
            { id: 't2', groupId: 'wrap', cwd: project, createdAt: 2, historyId: 'h' },
            { id: 't3', groupId: 'claude', cwd: project, createdAt: 3 },
            { id: 't4', groupId: 'codex', cwd: project, createdAt: 4, accountId: 'gone' },
            { id: 't5', groupId: 'terminal', cwd: project, createdAt: 5 },
          ];
          assert.deepEqual(buildPromptHistoryRequest('t1', tasks, accounts, clis), {
            taskId: 't1',
            tasks: [
              { id: 't1', cliId: 'codex', cwd: project, createdAt: 1, configDir: codexHome },
              { id: 't2', cliId: 'codex', cwd: project, createdAt: 2, historyId: 'h' },
            ],
          });
          assert.equal(buildPromptHistoryRequest('t4', tasks, accounts, clis), null);
          assert.equal(buildPromptHistoryRequest('t5', tasks, accounts, clis), null);
          assert.equal(buildPromptHistoryRequest('missing', tasks, accounts, clis), null);
        });

        test('file-preview, path helpers, LRU bounded map and terminal path extractor handle edge cases', async () => {
          const cwd = path.join(fixtureRoot, 'preview-cwd');
          const externalDir = path.join(fixtureRoot, 'external');
          await fsp.mkdir(cwd, { recursive: true });
          await fsp.mkdir(externalDir, { recursive: true });

          const insideText = path.join(cwd, 'notes.md');
          const extImg = path.join(externalDir, 'diagram.png');
          const extSecret = path.join(externalDir, 'secret.txt');
          await fsp.writeFile(insideText, '# hello');
          await fsp.writeFile(extImg, Buffer.from([0x89, 0x50, 0x4e, 0x47]));
          await fsp.writeFile(extSecret, 'top-secret');

          assert.ok(await resolveInside(cwd, 'notes.md'));
          assert.equal(await resolveInside(cwd, extImg), null);
          await allowPreviewFilePaths([extImg, extSecret]);
          assert.ok(await resolveInside(cwd, extImg));
          assert.equal(await resolveInside(cwd, extSecret), null);
          const imgPreview = await readPreview(cwd, extImg);
          assert.equal(imgPreview.kind, 'image');

          assert.equal((await savePreview(cwd, 'notes.md', '# edited', '# hello')).ok, true);
          assert.equal(await fsp.readFile(insideText, 'utf8'), '# edited');
          assert.equal((await savePreview(cwd, 'notes.md', 'stale', '# hello')).ok, false);

          const parsedHunks = parseDiffChangeHunks([
            'diff --git a/demo.ts b/demo.ts',
            '--- a/demo.ts',
            '+++ b/demo.ts',
            '@@ -2,1 +2,2 @@',
            '-const oldVal = 1;',
            '+const newVal = 2;',
            '+const extraVal = 3;',
            '@@ -10,2 +11,0 @@',
            '-removedA();',
            '-removedB();',
          ].join('\\n'), 20);
          assert.deepEqual(parsedHunks, [
            { startLine: 2, endLine: 3, kind: 'change', insertBeforeLine: 2, deletedLines: ['const oldVal = 1;'] },
            { startLine: 11, endLine: 11, kind: 'delete', insertBeforeLine: 12, deletedLines: ['removedA();', 'removedB();'] },
          ]);
          assert.equal((await savePreview(cwd, extSecret, 'bad', 'top-secret')).ok, false);
          for (const [file, original, edited] of [
            ['index.html', '<h1>Original</h1>\\r\\n', '<h1>Edited</h1>\\r\\n'],
            ['script.ts', 'const x = 1;', 'const x = 2;'],
            ['Makefile', '', 'all:'],
          ]) {
            await fsp.writeFile(path.join(cwd, file), original);
            assert.equal((await readPreview(cwd, file)).readOnly, undefined);
            assert.equal((await savePreview(cwd, file, edited, original)).ok, true);
            assert.equal((await savePreview(cwd, file, 'stale', original)).ok, false);
            assert.equal((await savePreview(cwd, file, 'bad' + String.fromCharCode(0), edited)).ok, false);
            assert.equal(await fsp.readFile(path.join(cwd, file), 'utf8'), edited);
          }
          await fsp.writeFile(path.join(cwd, 'binary.dat'), Buffer.from([65, 0, 66]));
          assert.equal((await readPreview(cwd, 'binary.dat')).kind, 'binary');
          assert.equal((await savePreview(cwd, 'binary.dat', 'bad', 'A' + String.fromCharCode(0) + 'B')).ok, false);
          await fsp.writeFile(path.join(cwd, 'paper.pdf'), '%PDF-1.4');
          assert.equal((await savePreview(cwd, 'paper.pdf', 'bad', '%PDF-1.4')).ok, false);
          const competing = await Promise.all([savePreview(cwd, 'notes.md', 'first', '# edited'), savePreview(cwd, 'notes.md', 'second', '# edited')]);
          assert.equal(competing.filter((result) => result.ok).length, 1);
          assert.equal(competing.filter((result) => result.conflict).length, 1);
          await fsp.writeFile(path.join(cwd, 'legacy.txt'), Buffer.from([0xff, 0xfe, 0x61]));
          assert.equal((await readPreview(cwd, 'legacy.txt')).readOnly, true);
          assert.equal((await savePreview(cwd, 'legacy.txt', 'bad', 'bad')).ok, false);
          assert.deepEqual(await fsp.readFile(path.join(cwd, 'legacy.txt')), Buffer.from([0xff, 0xfe, 0x61]));
          assert.equal((await savePreview(cwd, 'notes.md', 'x'.repeat(1024 * 1024 + 1), 'first')).ok, false);
          assert.equal((await savePreview(cwd, 'notes.md', '', 'first')).ok, true);
          // 1 MB 以上、10 MB 以内的文本可只读预览，超过 10 MB 仍提示过大；保存仍限 1 MB
          const bigJs = 'var a = 1;\\n'.repeat(Math.ceil((1.5 * 1024 * 1024) / 11));
          await fsp.writeFile(path.join(cwd, 'bundle.js'), bigJs);
          const bigPreview = await readPreview(cwd, 'bundle.js');
          assert.equal(bigPreview.kind, 'text');
          assert.equal(bigPreview.readOnly, true);
          assert.equal(bigPreview.content.length, bigJs.length);
          assert.equal((await savePreview(cwd, 'bundle.js', bigJs + 'x', bigJs)).ok, false);
          const hugeFile = path.join(cwd, 'huge.js');
          await fsp.writeFile(hugeFile, Buffer.alloc(10 * 1024 * 1024 + 1, 0x61));
          assert.equal((await readPreview(cwd, 'huge.js')).kind, 'too-large');
          await fsp.writeFile(path.join(cwd, 'edge.js'), Buffer.alloc(10 * 1024 * 1024, 0x61));
          assert.equal((await readPreview(cwd, 'edge.js')).kind, 'text');
          // 音视频不受 10 MB 文本上限限制：经流式协议按需读取，URL 只含随机令牌
          const clip = Buffer.alloc(12 * 1024 * 1024, 7);
          clip.write('ftypisom', 4);
          await fsp.writeFile(path.join(cwd, 'clip.MP4'), clip);
          const videoPreview = await readPreview(cwd, 'clip.MP4');
          assert.equal(videoPreview.kind, 'video');
          assert.equal(videoPreview.mime, 'video/mp4');
          assert.ok(videoPreview.url.startsWith('oneai-media://file/') && videoPreview.url.split('/').pop().length === 36);
          assert.ok(!videoPreview.url.includes('clip'));
          await fsp.writeFile(path.join(cwd, 'voice.wav'), Buffer.from('RIFF0000WAVEfmt '));
          const audioPreview = await readPreview(cwd, 'voice.wav');
          assert.equal(audioPreview.kind, 'audio');
          assert.equal(audioPreview.mime, 'audio/wav');
          assert.equal((await readPreview(cwd, 'voice.wav')).url, audioPreview.url, 'the same file reuses its grant');
          const grant = resolveMediaGrant(videoPreview.url);
          assert.deepEqual(await readWaveformSource(videoPreview.url), clip);
          assert.equal(await readWaveformSource(audioPreview.url), null);
          assert.equal(await readWaveformSource('oneai-media://file/unknown'), null);
          await fsp.writeFile(path.join(cwd, 'large.mp4'), clip.subarray(0, 512));
          await fsp.truncate(path.join(cwd, 'large.mp4'), 32 * 1024 * 1024 + 1);
          const largePreview = await readPreview(cwd, 'large.mp4');
          assert.equal(largePreview.kind, 'video');
          assert.equal(await readWaveformSource(largePreview.url), null);
          assert.equal(grant.path, await fsp.realpath(path.join(cwd, 'clip.MP4')));
          assert.equal(resolveMediaGrant('oneai-media://file/00000000-0000-0000-0000-000000000000'), null);
          assert.equal(resolveMediaGrant('oneai-music://file/' + videoPreview.url.split('/').pop()), null);
          const ranged = serveFileRange(new Request(videoPreview.url, { headers: { range: 'bytes=4-11' } }), { ...grant, size: clip.length });
          assert.equal(ranged.status, 206);
          assert.equal(ranged.headers.get('content-range'), 'bytes 4-11/' + clip.length);
          assert.equal(Buffer.from(await ranged.arrayBuffer()).toString(), 'ftypisom');
          assert.equal(serveFileRange(new Request(videoPreview.url, { headers: { range: 'bytes=' + clip.length + '-' } }), { ...grant, size: clip.length }).status, 416);
          const outside = await readPreview(cwd, '../outside.mp4');
          assert.equal(outside.kind, 'error');

          // 压缩包：只列目录不解压；zip 解析中央目录（含中文文件名），tar 系走系统 tar.exe
          if (process.platform === 'win32') {
            const { execFileSync } = await import('node:child_process');
            const tarExe = path.join(process.env.SystemRoot || 'C:/Windows', 'System32', 'tar.exe');
            const pack = path.join(cwd, 'pack-src');
            await fsp.mkdir(path.join(pack, '资料', 'deep'), { recursive: true });
            await fsp.writeFile(path.join(pack, '资料', '说明.txt'), 'x'.repeat(5000));
            await fsp.writeFile(path.join(pack, '资料', 'deep', 'a.bin'), Buffer.alloc(300, 1));
            await fsp.writeFile(path.join(pack, 'readme.md'), '# hi');
            execFileSync(tarExe, ['-a', '-cf', path.join(cwd, 'bundle.zip'), '-C', pack, '.'], { windowsHide: true });
            execFileSync(tarExe, ['-czf', path.join(cwd, 'bundle.tar.gz'), '-C', pack, '.'], { windowsHide: true });
            const zipPreview = await readPreview(cwd, 'bundle.zip');
            assert.equal(zipPreview.kind, 'archive');
            assert.equal(zipPreview.archive.format, 'zip');
            assert.equal(zipPreview.archive.error, undefined);
            const zipFiles = zipPreview.archive.entries.filter((entry) => !entry.isDir).map((entry) => (entry.path.startsWith('./') ? entry.path.slice(2) : entry.path)).sort();
            assert.deepEqual(zipFiles, ['readme.md', '资料/deep/a.bin', '资料/说明.txt']);
            const zipText = zipPreview.archive.entries.find((entry) => entry.path.endsWith('说明.txt'));
            assert.equal(zipText.size, 5000);
            assert.ok(zipText.compressedSize > 0 && zipText.compressedSize < 5000, 'zip reports the compressed size');
            assert.ok(zipPreview.archive.total >= 3 && !zipPreview.archive.truncated);
            const tgzPreview = await readPreview(cwd, 'bundle.tar.gz');
            assert.equal(tgzPreview.kind, 'archive');
            assert.equal(tgzPreview.archive.format, 'tar.gz');
            assert.equal(tgzPreview.archive.error, undefined);
            const tgzFiles = tgzPreview.archive.entries.filter((entry) => !entry.isDir).map((entry) => entry.path).sort();
            assert.deepEqual(tgzFiles, ['readme.md', '资料/deep/a.bin', '资料/说明.txt']);
            assert.equal(tgzPreview.archive.entries.find((entry) => entry.path === '资料/deep/a.bin').size, 300);
            assert.equal((await readPreview(cwd, 'bundle.tar.gz')).archive, tgzPreview.archive, 'unchanged archives are served from the cache');
            await fsp.writeFile(path.join(cwd, 'broken.zip'), 'not a zip at all');
            const broken = await readPreview(cwd, 'broken.zip');
            assert.equal(broken.kind, 'archive');
            assert.ok(broken.archive.error && broken.archive.entries.length === 0);
            await fsp.writeFile(path.join(cwd, 'broken.rar'), 'not a rar');
            const brokenRar = await readPreview(cwd, 'broken.rar');
            assert.ok(brokenRar.archive.error, 'an unreadable rar reports an error instead of hanging');

            // Excel / PPT：由 XML 部件打包成真实的 xlsx / pptx（tar.exe 生成 deflate 压缩的 zip）
            const writeParts = async (dir, parts) => {
              for (const [name, body] of Object.entries(parts)) {
                await fsp.mkdir(path.dirname(path.join(dir, name)), { recursive: true });
                await fsp.writeFile(path.join(dir, name), body);
              }
            };
            const relsXml = (items) => '<?xml version="1.0"?><Relationships>' + items.map(([id, type, target]) => '<Relationship Id="' + id + '" Type="http://x/' + type + '" Target="' + target + '"/>').join('') + '</Relationships>';
            const bookSrc = path.join(cwd, 'book-src');
            const sheetRows = ['<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="inlineStr"><is><t>备注</t></is></c></row>'];
            for (let r = 2; r <= 1500; r++) sheetRows.push('<row r="' + r + '"><c r="A' + r + '" s="1"><v>' + (46022 + r) + '</v></c><c r="B' + r + '"><v>0.30000000000000004</v></c><c r="C' + r + '" t="str"><v>a &amp; &lt;b&gt;</v></c><c r="D' + r + '"><f>SUM(B2:B3)</f><v></v></c></row>');
            await writeParts(bookSrc, {
              'xl/workbook.xml': '<workbook><sheets><sheet name="销售" sheetId="1" r:id="rId1"/><sheet name="空表" sheetId="2" r:id="rId2"/></sheets></workbook>',
              'xl/_rels/workbook.xml.rels': relsXml([['rId1', 'worksheet', 'worksheets/sheet1.xml'], ['rId2', 'worksheet', 'worksheets/sheet2.xml'], ['rId3', 'sharedStrings', 'sharedStrings.xml'], ['rId4', 'styles', 'styles.xml']]),
              'xl/sharedStrings.xml': '<sst><si><t>日期</t></si><si><r><t>数</t></r><r><t>量</t></r><rPh><t>すう</t></rPh></si></sst>',
              'xl/styles.xml': '<styleSheet><numFmts><numFmt numFmtId="164" formatCode="yyyy/mm/dd"/></numFmts><cellXfs><xf numFmtId="0"/><xf numFmtId="164"/></cellXfs></styleSheet>',
              'xl/worksheets/sheet1.xml': '<worksheet><dimension ref="A1:D1500"/><sheetData>' + sheetRows.join('') + '</sheetData></worksheet>',
              'xl/worksheets/sheet2.xml': '<worksheet><sheetData/></worksheet>',
            });
            execFileSync(tarExe, ['-a', '-cf', path.join(cwd, 'book.zip'), '-C', bookSrc, 'xl'], { windowsHide: true });
            await fsp.rename(path.join(cwd, 'book.zip'), path.join(cwd, 'book.xlsx'));
            const book = await readPreview(cwd, 'book.xlsx');
            assert.equal(book.kind, 'sheet');
            assert.equal(book.workbook.error, undefined);
            assert.deepEqual(book.workbook.sheets, ['销售', '空表']);
            assert.deepEqual(book.workbook.data.rows[0], ['日期', '数量', '备注'], 'shared strings join rich-text runs and skip phonetic hints');
            assert.deepEqual(book.workbook.data.rows[1], ['2026-01-02', '0.3', 'a & <b>', '=SUM(B2:B3)'], 'dates, float noise, entities and uncached formulas');
            assert.equal(book.workbook.data.rows.length, 1000, 'only the first 1000 rows are read');
            assert.ok(book.workbook.data.truncatedRows && book.workbook.data.totalRows === 1500);
            const emptySheet = await previewWorkbook(book.path, book.size, (await fsp.stat(book.path)).mtimeMs, 1);
            assert.equal(emptySheet.active, 1);
            assert.deepEqual(emptySheet.data.rows, []);

            // Excel 图片：浮动图（twoCellAnchor + absoluteAnchor）、WPS 嵌图（DISPIMG + cellimages.xml）与 Excel 365 Rich Data 嵌图
            const imgBookSrc = path.join(cwd, 'img-book-src');
            await writeParts(imgBookSrc, {
              'xl/workbook.xml': '<workbook><sheets><sheet name="商品" sheetId="1" r:id="rId1"/></sheets></workbook>',
              'xl/_rels/workbook.xml.rels': relsXml([
                ['rId1', 'worksheet', 'worksheets/sheet1.xml'],
                ['rId2', 'cellimages', 'cellimages.xml'],
                ['rId3', 'sheetMetadata', 'metadata.xml'],
                ['rId4', 'rdRichValue', 'richData/rdrichvalue.xml'],
                ['rId5', 'rdRichValueStructure', 'richData/rdrichvaluestructure.xml'],
                ['rId6', 'richValueRel', 'richData/richValueRel.xml'],
              ]),
              'xl/worksheets/sheet1.xml': [
                '<worksheet><sheetData>',
                '<row r="1"><c r="A1" t="inlineStr"><is><t>品名</t></is></c><c r="B1" t="inlineStr"><is><t>图片</t></is></c></row>',
                '<row r="2"><c r="A2" t="inlineStr"><is><t>WPS图</t></is></c><c r="B2" t="str"><f>_xlfn.DISPIMG("ID_WPS_1",1)</f><v>=DISPIMG("ID_WPS_1",1)</v></c></row>',
                '<row r="3"><c r="A3" t="inlineStr"><is><t>M365图</t></is></c><c r="B3" t="e" vm="1"><v>#VALUE!</v></c></row>',
                '</sheetData></worksheet>',
              ].join(''),
              'xl/worksheets/_rels/sheet1.xml.rels': relsXml([['rId1', 'drawing', '../drawings/drawing1.xml']]),
              'xl/drawings/drawing1.xml': [
                '<xdr:wsDr>',
                '<xdr:twoCellAnchor><xdr:from><xdr:col>1</xdr:col><xdr:row>3</xdr:row></xdr:from><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="2" name="商品主图" descr="浮动主图"/></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rId1"/></xdr:blipFill></xdr:pic></xdr:twoCellAnchor>',
                '<xdr:absoluteAnchor><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="3" name="Logo"/></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rId2"/></xdr:blipFill></xdr:pic></xdr:absoluteAnchor>',
                '</xdr:wsDr>',
              ].join(''),
              'xl/drawings/_rels/drawing1.xml.rels': relsXml([
                ['rId1', 'image', '../media/float%201.png'],
                ['rId2', 'image', '/media/logo.png'],
              ]),
              'xl/cellimages.xml': '<etc:cellImages><etc:cellImage><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="1" name="ID_WPS_1" descr="WPS主图"/></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rId1"/></xdr:blipFill></xdr:pic></etc:cellImage></etc:cellImages>',
              'xl/_rels/cellimages.xml.rels': relsXml([['rId1', 'image', 'media/wps.png']]),
              'xl/metadata.xml': '<metadata><valueMetadata count="1"><bk><rc t="1" v="0"/></bk></valueMetadata></metadata>',
              'xl/richData/rdrichvaluestructure.xml': '<rvStructures><s t="_localImage"><k n="_rvRel:LocalImageIdentifier" t="i"/><k n="AltText" t="s"/></s></rvStructures>',
              'xl/richData/rdrichvalue.xml': '<rvData><rv s="0"><v>0</v><v>365内嵌图</v></rv></rvData>',
              'xl/richData/richValueRel.xml': '<richValueRels><rel r:id="rId1"/></richValueRels>',
              'xl/richData/_rels/richValueRel.xml.rels': relsXml([['rId1', 'image', '../media/m365.png']]),
              'xl/media/wps.png': Buffer.from('89504e470d0a1a0a', 'hex'),
              'xl/media/m365.png': Buffer.from('89504e470d0a1a0a', 'hex'),
              'xl/media/float 1.png': Buffer.from('89504e470d0a1a0a', 'hex'),
              'media/logo.png': Buffer.from('89504e470d0a1a0a', 'hex'),
            });
            execFileSync(tarExe, ['-a', '-cf', path.join(cwd, 'img-book.zip'), '-C', imgBookSrc, 'xl', 'media'], { windowsHide: true });
            await fsp.rename(path.join(cwd, 'img-book.zip'), path.join(cwd, 'img-book.xlsx'));
            const imgBook = await readPreview(cwd, 'img-book.xlsx');
            assert.equal(imgBook.kind, 'sheet');
            assert.equal(imgBook.workbook.error, undefined);
            assert.deepEqual(imgBook.workbook.data.rows[1], ['WPS图', ''], 'DISPIMG placeholder text is cleared once resolved');
            assert.deepEqual(imgBook.workbook.data.rows[2], ['M365图', ''], 'Excel 365 #VALUE! placeholder is cleared once resolved');
            assert.equal(imgBook.workbook.data.rows.length, 4, 'floating image row extends rows so anchored image is visible');
            assert.deepEqual(imgBook.workbook.data.images, [
              { row: 1, col: 1, entry: 'xl/media/wps.png', kind: 'cell', name: 'WPS主图' },
              { row: 2, col: 1, entry: 'xl/media/m365.png', kind: 'cell', name: '365内嵌图' },
              { row: 3, col: 1, entry: 'xl/media/float 1.png', kind: 'floating', name: '浮动主图' },
              { entry: 'media/logo.png', kind: 'floating', name: 'Logo' },
            ]);
            const imgBookStat = await fsp.stat(imgBook.path);
            assert.ok((await readDeckImage(imgBook.path, imgBook.size, imgBookStat.mtimeMs, 'xl/media/wps.png', WORKBOOK_IMAGE_PREFIXES)).startsWith('data:image/png;base64,'));
            assert.ok((await readDeckImage(imgBook.path, imgBook.size, imgBookStat.mtimeMs, 'xl/media/float 1.png', WORKBOOK_IMAGE_PREFIXES)).startsWith('data:image/png;base64,'), 'URL-decoded workbook image path is readable');
            assert.ok((await readDeckImage(imgBook.path, imgBook.size, imgBookStat.mtimeMs, 'media/logo.png', WORKBOOK_IMAGE_PREFIXES)).startsWith('data:image/png;base64,'), 'root-level media/ image in xlsx is readable');
            assert.equal(await readDeckImage(imgBook.path, imgBook.size, imgBookStat.mtimeMs, 'xl/workbook.xml', WORKBOOK_IMAGE_PREFIXES), null);
            assert.equal(await readDeckImage(imgBook.path, imgBook.size, imgBookStat.mtimeMs, 'xl/media/../workbook.png', WORKBOOK_IMAGE_PREFIXES), null);

            const deckSrc = path.join(cwd, 'deck-src');
            const shape = (ph, texts) => '<p:sp>' + (ph ? '<p:nvSpPr><p:nvPr><p:ph type="' + ph + '"/></p:nvPr></p:nvSpPr>' : '') + '<p:txBody>' + texts.map((text) => '<a:p><a:r><a:t>' + text + '</a:t></a:r></a:p>').join('') + '</p:txBody></p:sp>';
            await writeParts(deckSrc, {
              'ppt/presentation.xml': '<p:presentation><p:sldIdLst><p:sldId id="257" r:id="rId3"/><p:sldId id="256" r:id="rId2"/></p:sldIdLst><p:sldSz cx="12192000" cy="6858000"/></p:presentation>',
              'ppt/_rels/presentation.xml.rels': relsXml([['rId2', 'slide', 'slides/slide1.xml'], ['rId3', 'slide', 'slides/slide2.xml']]),
              'ppt/slides/slide1.xml': '<p:sld>' + shape('title', ['第二页']) + '</p:sld>',
              'ppt/slides/slide2.xml': '<p:sld>' + shape('ctrTitle', ['季度汇报']) + shape(null, ['增长 30%', '', 'Q &amp; A']) + '<p:pic><p:blipFill><a:blip r:embed="rId9"/></p:blipFill></p:pic></p:sld>',
              'ppt/slides/_rels/slide2.xml.rels': relsXml([['rId9', 'image', '../media/image1.png']]),
              'ppt/media/image1.png': Buffer.from('89504e470d0a1a0a', 'hex'),
            });
            execFileSync(tarExe, ['-a', '-cf', path.join(cwd, 'deck.zip'), '-C', deckSrc, 'ppt'], { windowsHide: true });
            await fsp.rename(path.join(cwd, 'deck.zip'), path.join(cwd, 'deck.pptx'));
            const deck = await readPreview(cwd, 'deck.pptx');
            assert.equal(deck.kind, 'slides');
            assert.equal(deck.deck.error, undefined);
            assert.equal(deck.deck.total, 2);
            assert.ok(Math.abs(deck.deck.aspect - 16 / 9) < 0.01);
            const s0 = deck.deck.slides[0];
            assert.deepEqual({ index: s0.index, title: s0.title, lines: s0.lines, images: s0.images }, { index: 1, title: '季度汇报', lines: ['增长 30%', 'Q & A'], images: ['ppt/media/image1.png'] }, 'slides follow presentation order, not file names');
            assert.equal(deck.deck.slides[1].title, '第二页');
            const deckStat = await fsp.stat(deck.path);
            assert.ok((await readDeckImage(deck.path, deck.size, deckStat.mtimeMs, 'ppt/media/image1.png')).startsWith('data:image/png;base64,'));
            assert.equal(await readDeckImage(deck.path, deck.size, deckStat.mtimeMs, 'ppt/slides/slide1.xml'), null, 'only images under ppt/media can be read');
            assert.equal(await readDeckImage(deck.path, deck.size, deckStat.mtimeMs, 'ppt/media/../slides/x.png'), null);

            // PPTX 排版解析：主题、母版/版式继承、修饰色、圆角、渐变、组合嵌套、svgBlip、表格、图表占位、编号、showMasterSp、损坏页与 400 上限
            const layoutSrc = path.join(cwd, 'layout-deck-src');
            const spBox = (id, x, y, cx, cy, bodyXml = '') =>
              '<p:sp><p:nvSpPr><p:cNvPr id="' + id + '" name=""/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>' +
              '<p:spPr><a:xfrm><a:off x="' + x + '" y="' + y + '"/><a:ext cx="' + cx + '" cy="' + cy + '"/></a:xfrm>' +
              '<a:prstGeom prst="rect"/></p:spPr>' + bodyXml + '</p:sp>';
            const manyShapes = Array.from({ length: 410 }, (_, i) => spBox(100 + i, i * 1000, 0, 50000, 50000)).join('');
            await writeParts(layoutSrc, {
              'ppt/presentation.xml': '<p:presentation><p:sldIdLst>' +
                '<p:sldId id="256" r:id="rId1"/><p:sldId id="257" r:id="rId2"/>' +
                '<p:sldId id="258" r:id="rId3"/><p:sldId id="259" r:id="rId4"/>' +
                '</p:sldIdLst><p:sldSz cx="10000000" cy="5625000"/></p:presentation>',
              'ppt/_rels/presentation.xml.rels': relsXml([
                ['rId1', 'slide', 'slides/slide1.xml'],
                ['rId2', 'slide', 'slides/slide2.xml'],
                ['rId3', 'slide', 'slides/slide3.xml'],
                ['rId4', 'slide', 'slides/slide4.xml'],
              ]),
              'ppt/theme/theme1.xml': [
                '<a:theme><a:themeElements>',
                '<a:clrScheme name="Test">',
                '<a:dk1><a:srgbClr val="112233"/></a:dk1>',
                '<a:lt1><a:sysClr val="window" lastClr="FFFFFF"/></a:lt1>',
                '<a:dk2><a:srgbClr val="445566"/></a:dk2>',
                '<a:lt2><a:srgbClr val="EEEEEE"/></a:lt2>',
                '<a:accent1><a:srgbClr val="4472C4"/></a:accent1>',
                '</a:clrScheme>',
                '<a:fontScheme name="Test">',
                '<a:majorFont><a:latin typeface="Georgia"/><a:ea typeface="SimHei"/></a:majorFont>',
                '<a:minorFont><a:latin typeface="Calibri"/><a:ea typeface="Microsoft YaHei"/></a:minorFont>',
                '</a:fontScheme>',
                '</a:themeElements></a:theme>',
              ].join(''),
              'ppt/slideMasters/slideMaster1.xml': [
                '<p:sldMaster><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg><p:spTree>',
                '<p:sp><p:nvSpPr><p:cNvPr id="1" name="logo"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>',
                '<p:spPr><a:xfrm><a:off x="100000" y="100000"/><a:ext cx="500000" cy="200000"/></a:xfrm><a:prstGeom prst="rect"/><a:solidFill><a:srgbClr val="FF0000"/></a:solidFill></p:spPr></p:sp>',
                '<p:sp><p:nvSpPr><p:cNvPr id="2" name="titlePh"/><p:cNvSpPr/><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr>',
                '<p:spPr><a:xfrm><a:off x="1000000" y="500000"/><a:ext cx="8000000" cy="1000000"/></a:xfrm></p:spPr></p:sp>',
                '</p:spTree></p:cSld>',
                '<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1"/>',
                '<p:txStyles><p:titleStyle><a:lvl1pPr algn="ctr"><a:defRPr sz="4000"><a:latin typeface="+mj-lt"/><a:ea typeface="+mj-ea"/></a:defRPr></a:lvl1pPr></p:titleStyle></p:txStyles>',
                '</p:sldMaster>',
              ].join(''),
              'ppt/slideMasters/_rels/slideMaster1.xml.rels': relsXml([['rId1', 'theme', '../theme/theme1.xml']]),
              'ppt/slideLayouts/slideLayout1.xml': [
                '<p:sldLayout><p:cSld><p:spTree>',
                '<p:sp><p:nvSpPr><p:cNvPr id="3" name="bodyPh"/><p:cNvSpPr/><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr>',
                '<p:spPr><a:xfrm><a:off x="1000000" y="1600000"/><a:ext cx="8000000" cy="3000000"/></a:xfrm></p:spPr></p:sp>',
                '</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>',
              ].join(''),
              'ppt/slideLayouts/_rels/slideLayout1.xml.rels': relsXml([['rId1', 'slideMaster', '../slideMasters/slideMaster1.xml']]),
              'ppt/slides/slide1.xml': [
                '<p:sld><p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="F5F7FA"/></a:solidFill></p:bgPr></p:bg><p:spTree>',
                '<p:sp><p:nvSpPr><p:cNvPr id="10" name=""/><p:cNvSpPr/><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:p><a:r><a:t>主标题</a:t></a:r></a:p></p:txBody></p:sp>',
                '<p:sp><p:nvSpPr><p:cNvPr id="11" name=""/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="1000000" y="1500000"/><a:ext cx="2000000" cy="1000000"/></a:xfrm><a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val 25000"/></a:avLst></a:prstGeom><a:solidFill><a:schemeClr val="accent1"><a:lumMod val="60000"/><a:lumOff val="40000"/><a:alpha val="50000"/></a:schemeClr></a:solidFill></p:spPr></p:sp>',
                '<p:sp><p:nvSpPr><p:cNvPr id="12" name=""/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="1000000" cy="1000000"/></a:xfrm><a:prstGeom prst="rect"/><a:gradFill><a:gsLst><a:gs pos="0"><a:srgbClr val="FF0000"/></a:gs><a:gs pos="100000"><a:srgbClr val="0000FF"/></a:gs></a:gsLst><a:lin ang="5400000"/></a:gradFill></p:spPr></p:sp>',
                '<p:sp><p:nvSpPr><p:cNvPr id="13" name=""/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="500000" y="500000"/><a:ext cx="1000000" cy="300000"/></a:xfrm></p:spPr><p:txBody><a:bodyPr wrap="none"/><a:p><a:r><a:rPr b="1" spc="200"/><a:t>ABC</a:t></a:r></a:p></p:txBody></p:sp>',
                '<p:grpSp><p:grpSpPr><a:xfrm><a:off x="1000000" y="1000000"/><a:ext cx="4000000" cy="2000000"/><a:chOff x="0" y="0"/><a:chExt cx="2000000" cy="1000000"/></a:xfrm></p:grpSpPr>',
                '<p:grpSp><p:grpSpPr><a:xfrm><a:off x="100000" y="50000"/><a:ext cx="500000" cy="500000"/><a:chOff x="0" y="0"/><a:chExt cx="1000000" cy="1000000"/></a:xfrm></p:grpSpPr>',
                spBox(14, 200000, 400000, 400000, 200000),
                '</p:grpSp></p:grpSp>',
                '<p:pic><p:nvPicPr><p:cNvPr id="15" name=""/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId2"><a:extLst><a:ext uri="{x}"><asvg:svgBlip r:embed="rId3"/></a:ext></a:extLst></a:blip><a:srcRect l="10000" t="20000" r="30000" b="0"/></p:blipFill><p:spPr><a:xfrm><a:off x="6000000" y="1000000"/><a:ext cx="1000000" cy="1000000"/></a:xfrm></p:spPr></p:pic>',
                '<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="16" name=""/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="1000000" y="3000000"/><a:ext cx="8000000" cy="1000000"/></p:xfrm><a:graphic><a:graphicData><a:tbl><a:tblGrid><a:gridCol w="2000000"/><a:gridCol w="6000000"/></a:tblGrid><a:tr><a:tc><a:txBody><a:bodyPr/><a:p><a:r><a:t>A1</a:t></a:r></a:p></a:txBody><a:tcPr><a:solidFill><a:srgbClr val="EEEEEE"/></a:solidFill></a:tcPr></a:tc><a:tc><a:txBody><a:bodyPr/><a:p><a:r><a:t>B1</a:t></a:r></a:p></a:txBody></a:tc></a:tr><a:tr><a:tc><a:txBody><a:bodyPr/><a:p><a:r><a:t>A2</a:t></a:r></a:p></a:txBody></a:tc><a:tc><a:txBody><a:bodyPr/><a:p><a:r><a:t>B2</a:t></a:r></a:p></a:txBody></a:tc></a:tr></a:tbl></a:graphicData></a:graphic></p:graphicFrame>',
                '<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="17" name=""/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="1000000" y="4200000"/><a:ext cx="2000000" cy="800000"/></p:xfrm><a:graphic><a:graphicData uri="http://chart"><c:chart/></a:graphicData></a:graphic></p:graphicFrame>',
                '<p:sp><p:nvSpPr><p:cNvPr id="18" name=""/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="4000000" y="4200000"/><a:ext cx="4000000" cy="1000000"/></a:xfrm></p:spPr><p:txBody><a:bodyPr/>',
                '<a:p><a:pPr><a:buAutoNum type="arabicPeriod"/></a:pPr><a:r><a:t>一</a:t></a:r></a:p>',
                '<a:p><a:pPr><a:buAutoNum type="arabicPeriod"/></a:pPr><a:r><a:t>二</a:t></a:r></a:p>',
                '<a:p><a:pPr><a:buAutoNum type="arabicPeriod"/></a:pPr><a:r><a:t>三</a:t></a:r></a:p>',
                '</p:txBody></p:sp>',
                '</p:spTree></p:cSld></p:sld>',
              ].join(''),
              'ppt/slides/_rels/slide1.xml.rels': relsXml([
                ['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml'],
                ['rId2', 'image', 'media/fallback.png'],
                ['rId3', 'image', 'media/icon.svg'],
              ]),
              'ppt/slides/media/fallback.png': Buffer.from('89504e470d0a1a0a', 'hex'),
              'ppt/slides/media/icon.svg': '<svg xmlns="http://www.w3.org/2000/svg"/>',
              'ppt/slides/slide2.xml': '<p:sld><p:cSld showMasterSp="0"><p:spTree><p:sp><p:nvSpPr><p:cNvPr id="20" name=""/><p:cNvSpPr/><p:nvPr><p:ph idx="1"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr><a:normAutofit fontScale="50000" lnSpcReduction="20000"/></a:bodyPr><a:p><a:pPr><a:lnSpc><a:spcPct val="150000"/></a:lnSpc></a:pPr><a:r><a:rPr sz="2000"/><a:t>正文</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>',
              'ppt/slides/_rels/slide2.xml.rels': relsXml([['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml']]),
              'ppt/slides/slide3.xml': '<p:sld><p:cSld><p:spTree><p:sp><broken',
              'ppt/slides/slide4.xml': '<p:sld><p:cSld><p:spTree>' + manyShapes + '</p:spTree></p:cSld></p:sld>',
            });
            execFileSync(tarExe, ['-a', '-cf', path.join(cwd, 'layout-deck.zip'), '-C', layoutSrc, 'ppt'], { windowsHide: true });
            await fsp.rename(path.join(cwd, 'layout-deck.zip'), path.join(cwd, 'layout-deck.pptx'));
            const layoutDeck = await readPreview(cwd, 'layout-deck.pptx');
            assert.equal(layoutDeck.kind, 'slides');
            assert.equal(layoutDeck.deck.error, undefined);
            const ls1 = layoutDeck.deck.slides[0];
            assert.deepEqual(ls1.background, { fill: '#f5f7fa' });
            const els1 = ls1.elements;
            assert.ok(els1 && els1.length === 10);
            assert.equal(els1[0].fill, '#ff0000', 'master non-placeholder logo is drawn first');
            assert.equal(els1[1].x, 0.1);
            assert.equal(els1[1].y, 0.05);
            assert.equal(els1[1].w, 0.8);
            assert.equal(els1[1].h, 0.1);
            assert.equal(els1[1].text.paragraphs[0].align, 'center');
            assert.ok(Math.abs(els1[1].text.paragraphs[0].runs[0].size - 40 * 12700 / 10000000) < 1e-9);
            assert.equal(els1[1].text.paragraphs[0].runs[0].font, 'SimHei');
            assert.equal(els1[2].geometry, 'roundRect');
            assert.ok(Math.abs(els1[2].radius - 0.025) < 1e-9);
            assert.equal(els1[2].fill, 'rgba(143,170,220,0.5)');
            assert.deepEqual(els1[3].gradient, { angle: 180, stops: [{ pos: 0, color: '#ff0000' }, { pos: 1, color: '#0000ff' }] });
            assert.equal(els1[4].text.wrap, false);
            assert.equal(els1[4].text.paragraphs[0].runs[0].bold, true);
            assert.ok(Math.abs(els1[4].text.paragraphs[0].runs[0].spacing - 2 * 12700 / 10000000) < 1e-9);
            assert.ok(Math.abs(els1[5].x - 0.14) < 1e-9 && Math.abs(els1[5].y - 0.15) < 1e-9 && Math.abs(els1[5].w - 0.04) < 1e-9 && Math.abs(els1[5].h - 0.02) < 1e-9);
            assert.equal(els1[6].kind, 'image');
            assert.equal(els1[6].image, 'ppt/slides/media/icon.svg');
            assert.deepEqual(els1[6].crop, [0.1, 0.2, 0.3, 0]);
            assert.deepEqual(ls1.images, ['ppt/slides/media/icon.svg']);
            assert.equal(els1[7].kind, 'table');
            assert.deepEqual(els1[7].table.colWidths, [0.25, 0.75]);
            assert.equal(els1[7].table.rows[0][0].fill, '#eeeeee');
            assert.equal(els1[8].kind, 'shape');
            assert.equal(els1[8].fill, 'rgba(127,127,127,0.12)');
            assert.deepEqual(els1[9].text.paragraphs.map((p) => p.bullet), ['1.', '2.', '3.']);
            const ls2 = layoutDeck.deck.slides[1];
            assert.equal(ls2.elements.length, 1, 'showMasterSp="0" omits master logo');
            assert.equal(ls2.elements[0].y, 0.16);
            assert.ok(Math.abs(ls2.elements[0].text.paragraphs[0].runs[0].size - 10 * 12700 / 10000000) < 1e-9);
            assert.ok(Math.abs(ls2.elements[0].text.paragraphs[0].lineHeight - 1.2) < 1e-9);
            assert.equal(layoutDeck.deck.slides[2].elements, undefined, 'corrupted slide XML omits elements without breaking deck');
            assert.equal(layoutDeck.deck.slides[3].elements.length, 400, 'elements beyond 400 are truncated');

            const noThemeSrc = path.join(cwd, 'no-theme-src');
            await writeParts(noThemeSrc, {
              'ppt/presentation.xml': '<p:presentation><p:sldIdLst><p:sldId id="256" r:id="rId1"/></p:sldIdLst><p:sldSz cx="10000000" cy="5625000"/></p:presentation>',
              'ppt/_rels/presentation.xml.rels': relsXml([['rId1', 'slide', 'slides/slide1.xml']]),
              'ppt/slides/slide1.xml': '<p:sld><p:cSld><p:spTree><p:sp><p:nvSpPr><p:cNvPr id="1" name=""/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="1000000" cy="500000"/></a:xfrm><a:solidFill><a:schemeClr val="accent1"/></a:solidFill></p:spPr></p:sp></p:spTree></p:cSld></p:sld>',
            });
            execFileSync(tarExe, ['-a', '-cf', path.join(cwd, 'no-theme.zip'), '-C', noThemeSrc, 'ppt'], { windowsHide: true });
            await fsp.rename(path.join(cwd, 'no-theme.zip'), path.join(cwd, 'no-theme.pptx'));
            const noThemeDeck = await readPreview(cwd, 'no-theme.pptx');
            assert.equal(noThemeDeck.kind, 'slides');
            assert.equal(noThemeDeck.deck.slides[0].elements.length, 1);
            assert.equal(noThemeDeck.deck.slides[0].elements[0].fill, undefined);

            await fsp.writeFile(path.join(cwd, 'fake.xlsx'), 'not a zip');
            const fakeBook = await readPreview(cwd, 'fake.xlsx');
            assert.equal(fakeBook.kind, 'sheet');
            assert.ok(fakeBook.workbook.error, 'a damaged workbook reports the reason');

            // Word (.docx)：样式、列表、表格、内嵌图片、修订与兼容块
            const docSrc = path.join(cwd, 'doc-src');
            await writeParts(docSrc, {
              'word/styles.xml': [
                '<w:styles>',
                '<w:style w:type="paragraph" w:styleId="1"><w:name w:val="heading 1"/></w:style>',
                '<w:style w:type="paragraph" w:styleId="TitleStyle"><w:name w:val="Title"/></w:style>',
                '</w:styles>',
              ].join(''),
              'word/numbering.xml': [
                '<w:numbering>',
                '<w:abstractNum w:abstractNumId="10"><w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/></w:lvl><w:lvl w:ilvl="1"><w:numFmt w:val="bullet"/></w:lvl></w:abstractNum>',
                '<w:num w:numId="5"><w:abstractNumId w:val="10"/></w:num>',
                '</w:numbering>',
              ].join(''),
              'word/_rels/document.xml.rels': relsXml([
                ['rId1', 'image', 'media/image1.png'],
                ['rId2', 'image', '/media/image2.png'],
                ['rId3', 'image', '/other/image3.png'],
              ]),
              'word/media/image1.png': Buffer.from('89504e470d0a1a0a', 'hex'),
              'media/image2.png': Buffer.from('89504e470d0a1a0a', 'hex'),
              'other/image3.png': Buffer.from('89504e470d0a1a0a', 'hex'),
              'word/document.xml': [
                '<w:document><w:body>',
                '<w:p><w:pPr><w:pStyle w:val="TitleStyle"/><w:jc w:val="center"/></w:pPr><w:r><w:t>文档标题</w:t></w:r></w:p>',
                '<w:p><w:pPr><w:pStyle w:val="1"/></w:pPr><w:r><w:t>第一节</w:t></w:r></w:p>',
                '<w:p><w:r><w:rPr><w:b/></w:rPr><w:t>粗</w:t></w:r><w:r><w:rPr><w:b/></w:rPr><w:t>体</w:t></w:r><w:r><w:rPr><w:i/></w:rPr><w:t>斜体</w:t></w:r><w:hyperlink><w:r><w:t>A &amp; B</w:t></w:r></w:hyperlink><w:del><w:r><w:delText>删掉</w:delText></w:r></w:del></w:p>',
                '<w:p></w:p>',
                '<w:p><w:pPr><w:pStyle w:val="Normal"/></w:pPr></w:p>',
                '<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="5"/></w:numPr></w:pPr><w:r><w:t>有序项</w:t></w:r></w:p>',
                '<w:p><w:pPr><w:numPr><w:ilvl w:val="1"/><w:numId w:val="5"/></w:numPr></w:pPr><w:r><w:t>无序项</w:t></w:r></w:p>',
                '<mc:AlternateContent><mc:Choice Requires="wps"><w:p><w:r><w:t>Choice内容</w:t></w:r></w:p></mc:Choice><mc:Fallback><w:p><w:r><w:t>Fallback重复内容</w:t></w:r></w:p></mc:Fallback></mc:AlternateContent>',
                '<w:p><w:r><w:drawing><a:blip r:embed="rId1"/></w:drawing></w:r><w:r><w:drawing><a:blip r:embed="rId2"/></w:drawing></w:r><w:r><w:drawing><a:blip r:embed="rId3"/></w:drawing></w:r></w:p>',
                '<w:tbl>',
                '<w:tr><w:tc><w:p><w:r><w:t>A1</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>第一行</w:t></w:r></w:p><w:p><w:r><w:t>第二行</w:t></w:r></w:p></w:tc></w:tr>',
                '<w:tr><w:tc><w:p><w:r><w:t>B1</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>B2</w:t></w:r></w:p></w:tc></w:tr>',
                '</w:tbl>',
                '</w:body></w:document>',
              ].join(''),
            });
            execFileSync(tarExe, ['-a', '-cf', path.join(cwd, 'doc.zip'), '-C', docSrc, 'word', 'media', 'other'], { windowsHide: true });
            await fsp.rename(path.join(cwd, 'doc.zip'), path.join(cwd, 'doc.docx'));
            const doc = await readPreview(cwd, 'doc.docx');
            assert.equal(doc.kind, 'document');
            assert.equal(doc.document.error, undefined);
            assert.equal(doc.document.truncated, false);
            assert.deepEqual(doc.document.blocks, [
              { type: 'paragraph', style: 'title', align: 'center', runs: [{ text: '文档标题' }] },
              { type: 'paragraph', style: 'h1', runs: [{ text: '第一节' }] },
              { type: 'paragraph', runs: [{ text: '粗体', bold: true }, { text: '斜体', italic: true }, { text: 'A & B', link: true }] },
              { type: 'paragraph', list: { id: '5', level: 0, ordered: true }, runs: [{ text: '有序项' }] },
              { type: 'paragraph', list: { id: '5', level: 1, ordered: false }, runs: [{ text: '无序项' }] },
              { type: 'paragraph', runs: [{ text: 'Choice内容' }] },
              { type: 'paragraph', runs: [{ image: 'word/media/image1.png' }, { image: 'media/image2.png' }] },
              { type: 'table', rows: [['A1', '第一行\\n第二行'], ['B1', 'B2']] },
            ]);
            const docStat = await fsp.stat(doc.path);
            assert.ok((await readDeckImage(doc.path, doc.size, docStat.mtimeMs, 'word/media/image1.png', DOCX_IMAGE_PREFIXES)).startsWith('data:image/png;base64,'));
            assert.ok((await readDeckImage(doc.path, doc.size, docStat.mtimeMs, 'media/image2.png', DOCX_IMAGE_PREFIXES)).startsWith('data:image/png;base64,'), 'root-level media/ image in docx is readable');
            assert.equal(await readDeckImage(doc.path, doc.size, docStat.mtimeMs, 'other/image3.png', DOCX_IMAGE_PREFIXES), null, 'unrelated root directory is rejected');
            assert.equal(await readDeckImage(doc.path, doc.size, docStat.mtimeMs, 'word/document.xml', DOCX_IMAGE_PREFIXES), null);
            assert.equal(await readDeckImage(doc.path, doc.size, docStat.mtimeMs, 'word/media/../x.png', DOCX_IMAGE_PREFIXES), null);
            assert.equal(await readDeckImage(doc.path, doc.size, docStat.mtimeMs, 'media/../x.png', DOCX_IMAGE_PREFIXES), null);
            assert.equal(await readDeckImage(deck.path, deck.size, deckStat.mtimeMs, 'ppt/media/image1.png', DOCX_IMAGE_PREFIXES), null, 'docx prefixes reject pptx media');

            const emptyDocSrc = path.join(cwd, 'empty-doc-src');
            await writeParts(emptyDocSrc, { 'word/styles.xml': '<w:styles/>' });
            execFileSync(tarExe, ['-a', '-cf', path.join(cwd, 'missing-doc.zip'), '-C', emptyDocSrc, 'word'], { windowsHide: true });
            await fsp.rename(path.join(cwd, 'missing-doc.zip'), path.join(cwd, 'missing-doc.docx'));
            const missingDoc = await readPreview(cwd, 'missing-doc.docx');
            assert.equal(missingDoc.kind, 'document');
            assert.ok(missingDoc.document.error);

            await fsp.writeFile(path.join(cwd, 'fake.docx'), 'not a zip');
            const fakeDoc = await readPreview(cwd, 'fake.docx');
            assert.equal(fakeDoc.kind, 'document');
            assert.ok(fakeDoc.document.error, 'a damaged docx reports error instead of throwing');
          }
          // docx 纯函数边界：3000 块截断、样式继承环与大纲级别
          const manyParas = Array.from({ length: 3005 }, (_, i) => '<w:p><w:r><w:t>P' + i + '</w:t></w:r></w:p>').join('');
          const truncatedDoc = parseDocumentXml('<w:document><w:body>' + manyParas + '</w:body></w:document>', {
            styles: new Map(),
            numbering: new Map(),
            images: new Map(),
          });
          assert.equal(truncatedDoc.blocks.length, 3000);
          assert.equal(truncatedDoc.truncated, true);
          const inheritedStyles = parseStyles([
            '<w:styles>',
            '<w:style w:type="paragraph" w:styleId="BaseH2"><w:name w:val="Heading 2"/></w:style>',
            '<w:style w:type="paragraph" w:styleId="Child"><w:name w:val="CustomChild"/><w:basedOn w:val="BaseH2"/></w:style>',
            '<w:style w:type="paragraph" w:styleId="LoopA"><w:name w:val="LoopA"/><w:basedOn w:val="LoopB"/></w:style>',
            '<w:style w:type="paragraph" w:styleId="LoopB"><w:name w:val="LoopB"/><w:basedOn w:val="LoopA"/></w:style>',
            '<w:style w:type="paragraph" w:styleId="Outline"><w:name w:val="OutlineOnly"/><w:pPr><w:outlineLvl w:val="2"/></w:pPr></w:style>',
            '</w:styles>',
          ].join(''));
          assert.equal(inheritedStyles.get('Child'), 'h2');
          assert.equal(inheritedStyles.get('LoopA'), undefined);
          assert.equal(inheritedStyles.get('Outline'), 'h3');
          assert.equal(parseNumbering('').size, 0);
          // Excel 数字格式、序列日期与列名
          assert.equal(classifyNumberFormat('yyyy-mm-dd'), 'date');
          assert.equal(classifyNumberFormat('[h]:mm:ss'), 'time');
          assert.equal(classifyNumberFormat('#,##0.00'), null);
          assert.equal(classifyNumberFormat('"Day" 0'), null, 'quoted text is ignored');
          assert.equal(classifyNumberFormat('General'), null);
          assert.equal(formatExcelDate(45658, false, false), '2025-01-01');
          assert.equal(formatExcelDate(45658.5, false, false), '2025-01-01 12:00:00');
          assert.equal(formatExcelDate(0.75, false, true), '18:00:00');
          assert.equal(formatExcelDate(0, true, false), '1904-01-01');
          assert.equal(formatExcelDate(59, false, false), '1900-02-28');
          assert.equal(formatExcelDate(61, false, false), '1900-03-01', 'serials after the fictional 1900-02-29 shift by one day');
          assert.equal(columnIndex('A1'), 0);
          assert.equal(columnIndex('AA10'), 26);
          assert.equal(decodeXmlText('&lt;a&gt; &amp;amp; &#x4E2D;&#25991; &bogus;'), '<a> &amp; 中文 &bogus;');
          // 旧格式与超限：说明原因，交给外部软件
          await fsp.writeFile(path.join(cwd, 'old.xls'), Buffer.alloc(16, 0));
          const oldXls = await readPreview(cwd, 'old.xls');
          assert.equal(oldXls.kind, 'binary');
          assert.ok(oldXls.message.includes('.xlsx'));
          await fsp.writeFile(path.join(cwd, 'old.doc'), Buffer.alloc(16, 0));
          const oldDoc = await readPreview(cwd, 'old.doc');
          assert.equal(oldDoc.kind, 'binary');
          assert.equal(oldDoc.message, '旧版 Word 文件（.doc）不支持预览，可在 Word 或 WPS 中另存为 .docx 后再预览。');
          await fsp.writeFile(path.join(cwd, 'paper.pdf'), '%PDF-1.4');
          const pdf = await readPreview(cwd, 'paper.pdf');
          assert.equal(pdf.kind, 'pdf');
          assert.equal(resolveMediaGrant(pdf.url).mime, 'application/pdf');
          // 用默认程序打开：只接受工作目录内的数据文件，程序与脚本一律拒绝
          await fsp.writeFile(path.join(cwd, 'setup.exe'), 'MZ');
          await fsp.writeFile(path.join(cwd, 'run.bat'), 'echo hi');
          assert.equal(await openPreviewExternally(cwd, 'paper.pdf'), true);
          assert.equal(await openPreviewExternally(cwd, 'setup.exe'), false);
          assert.equal(await openPreviewExternally(cwd, 'run.bat'), false);
          assert.equal(await openPreviewExternally(cwd, '../outside.mp4'), false);
          assert.equal(externalAppKindOf('a/B.XLSX'), 'sheet');
          assert.equal(externalAppKindOf('clip.mov'), 'video');
          assert.equal(externalAppKindOf('tool.ps1'), null);
          assert.equal(externalAppKindOf('noext'), null);
          // CSV：引号、转义、引号内换行、BOM、分号分隔与行列上限
          const lf = String.fromCharCode(10);
          assert.deepEqual(parseDelimited(String.fromCharCode(0xfeff) + 'a,b' + lf + '"x, y","say ""hi"""' + lf + '"multi' + lf + 'line",2', ',').rows, [['a', 'b'], ['x, y', 'say "hi"'], ['multi' + lf + 'line', '2']]);
          assert.deepEqual(parseDelimited('a,b' + String.fromCharCode(13) + lf + 'c,d' + String.fromCharCode(13) + lf, ',').rows, [['a', 'b'], ['c', 'd']], 'CRLF and a trailing newline add no empty row');
          assert.equal(delimiterOf('data.csv', 'a;b;c' + lf + '1;2;3'), ';');
          assert.equal(delimiterOf('data.tsv', 'a,b'), String.fromCharCode(9));
          const capped = parseDelimited(Array.from({ length: 10 }, (_, i) => i + ',x,y').join(lf), ',', 5, 2);
          assert.equal(capped.rows.length, 5);
          assert.ok(capped.truncatedRows && capped.truncatedCols);
          assert.deepEqual(capped.rows[0], ['0', 'x']);
          assert.equal(columnName(0), 'A');
          assert.equal(columnName(27), 'AB');
          // Markdown 大纲跟随滚动：最后一个滚过判定线的标题；未到第一个标题时高亮第一项；滚到底时优先仍在视口里的点击项
          const spy = (tops, extra = {}) => activeOutlineIndex({ tops, viewportHeight: 600, atBottom: false, clicked: -1, ...extra });
          assert.equal(spy([]), -1, 'no headings, nothing active');
          assert.equal(spy([120, 900, 1600]), 0, 'before the first heading the first item is active');
          assert.equal(spy([-500, 30, 700]), 1, 'heading inside the offset counts as entered');
          assert.equal(spy([-900, -300, 200]), 1);
          assert.equal(spy([-900, Infinity, -10]), 2, 'missing heading is skipped');
          assert.equal(spy([-900, 200, 400], { atBottom: true }), 2, 'at the bottom the last item wins');
          assert.equal(spy([-900, 200, 400], { atBottom: true, clicked: 1 }), 1, 'a clicked item still on screen is kept at the bottom');
          assert.equal(spy([-900, -20, 400], { atBottom: true, clicked: 1 }), 2, 'a clicked item scrolled off screen is not kept');
          assert.equal(outlineScrollTopFor(100, 20, 0, 300), 0, 'visible item keeps scroll');
          assert.equal(outlineScrollTopFor(400, 20, 0, 300), 144, 'item below scrolls into view with margin');
          assert.equal(outlineScrollTopFor(10, 20, 200, 300), 0, 'item above scrolls up, never below 0');
          // 全局快捷键判定：只认单独的 Ctrl 组合；弹窗打开时全部让出；目录树打开时只保留 Ctrl+Shift+E
          const keyOf = (key, extra = {}) => ({ ctrlKey: true, altKey: false, metaKey: false, shiftKey: false, key, code: /^[0-9]$/.test(key) ? 'Digit' + key : 'Key' + key.toUpperCase(), ...extra });
          const shortcutState = (extra = {}) => ({ blocked: false, fileTreeOpen: false, orderedTaskIds: () => ['a', 'b', 'c'], activeTaskId: 'c', ...extra });
          assert.deepEqual(resolveShortcut(keyOf('Tab', { code: 'Tab' }), shortcutState()), { type: 'select-task', id: 'a' }, 'Ctrl+Tab wraps to the first task');
          assert.deepEqual(resolveShortcut(keyOf('Tab', { code: 'Tab', shiftKey: true }), shortcutState({ activeTaskId: 'a' })), { type: 'select-task', id: 'c' }, 'Ctrl+Shift+Tab wraps backwards');
          assert.deepEqual(resolveShortcut(keyOf('Tab', { code: 'Tab' }), shortcutState({ orderedTaskIds: () => ['a'] })), { type: 'none' }, 'a single task still swallows Ctrl+Tab');
          assert.deepEqual(resolveShortcut(keyOf('2'), shortcutState()), { type: 'select-task', id: 'b' });
          assert.deepEqual(resolveShortcut(keyOf('9'), shortcutState()), { type: 'none' }, 'Ctrl+digit beyond the list is swallowed without action');
          assert.equal(resolveShortcut(keyOf('0'), shortcutState()), null, 'Ctrl+0 is left for font reset');
          assert.equal(resolveShortcut(keyOf('c'), shortcutState()), null, 'plain Ctrl+letter stays with the terminal');
          assert.equal(resolveShortcut(keyOf('T', { shiftKey: true, altKey: true }), shortcutState()), null, 'AltGr combinations are ignored');
          assert.deepEqual(resolveShortcut(keyOf('T', { shiftKey: true }), shortcutState()), { type: 'new-task', quick: true });
          assert.deepEqual(resolveShortcut(keyOf('N', { shiftKey: true }), shortcutState()), { type: 'new-task', quick: false });
          assert.deepEqual(resolveShortcut(keyOf(','), shortcutState()), { type: 'open-settings' });
          assert.equal(resolveShortcut(keyOf('T', { shiftKey: true }), shortcutState({ blocked: true })), null, 'open dialogs keep their keys');
          assert.equal(resolveShortcut(keyOf('Tab', { code: 'Tab' }), shortcutState({ fileTreeOpen: true })), null);
          assert.deepEqual(resolveShortcut(keyOf('E', { shiftKey: true }), shortcutState({ fileTreeOpen: true })), { type: 'toggle-file-tree' });
          assert.equal(resolveShortcut(keyOf('Q', { shiftKey: true }), shortcutState()), null, 'unassigned Ctrl+Shift letters pass through');
          // 目录树扁平行：按展开状态递归、筛选时保留命中项的上级目录、空目录 / 失败 / 截断提示、只向真正的下级递归
          const treeEntry = (relPath, isDir = false, extra = {}) => ({ name: relPath.split('/').pop(), relPath, isDir, ...extra });
          const treeDirs = new Map([
            ['', { entries: [treeEntry('src', true), treeEntry('vendor', true, { dimmed: true }), treeEntry('README.md')], truncated: true, totalCount: 9 }],
            ['src', { entries: [treeEntry('src/a.ts'), treeEntry('src/empty', true), treeEntry('src/bad', true), treeEntry('README.md', true)] }],
            ['src/empty', { entries: [] }],
            ['src/bad', { entries: [], error: 'denied' }],
            ['vendor', { entries: [treeEntry('vendor/lib.js')] }],
            ['README.md', { entries: [treeEntry('README.md/loop', true)] }],
          ]);
          const treeExpanded = new Set(['src', 'src/empty', 'src/bad', 'vendor', 'README.md']);
          const allRows = buildFlatRows(treeDirs, treeExpanded, '');
          assert.deepEqual(allRows.map((r) => r.kind + ':' + r.key), ['entry:src', 'entry:src/a.ts', 'entry:src/empty', 'empty:empty:src/empty', 'entry:src/bad', 'error:err:src/bad', 'entry:README.md', 'entry:vendor', 'entry:vendor/lib.js', 'entry:README.md', 'truncated:trunc:'], 'tree rows follow expansion order');
          assert.equal(allRows.find((r) => r.key === 'vendor/lib.js').dimmed, true, 'dimmed folders dim their children');
          assert.equal(allRows.find((r) => r.key === 'src/a.ts').depth, 1);
          assert.equal(allRows[6].isExpanded, false, 'an entry that is not a real child path is never expanded');
          assert.deepEqual(allRows.at(-1), { kind: 'truncated', key: 'trunc:', depth: 0, shown: 3, total: 9 });
          const filteredRows = buildFlatRows(treeDirs, treeExpanded, 'a.ts');
          assert.deepEqual(filteredRows.map((r) => r.key), ['src', 'src/a.ts'], 'filtering keeps ancestors of matches and hides empty / truncated hints');
          assert.deepEqual(buildFlatRows(new Map(), new Set(), ''), [], 'no cached root yields no rows');
          const marks = buildGitMarks('D:/p', [{ path: 'src\\\\ui\\\\App.tsx', status: 'modified' }, { path: 'docs/', status: 'untracked' }]);
          assert.equal(marks.files.get('src/ui/App.tsx'), 'modified', 'backslashes are normalized');
          assert.equal(marks.files.get('docs'), 'untracked', 'trailing slash is dropped');
          assert.deepEqual([...marks.dirs].sort(), ['src', 'src/ui'], 'every ancestor folder is marked');
          // 侧栏纯逻辑：任务按文件夹分组并按侧栏顺序编号、宽度上限随窗口收窄、更新徽标、审核 / 交接 Agent 排序
          const sideTask = (id, cwd) => ({ id, cwd, groupId: 'codex', title: id, status: 'idle', createdAt: 0 });
          const grouped = groupTasksByFolder(
            [{ path: 'D:\\\\b', isExpanded: true }, { path: 'D:\\\\a', isExpanded: false }],
            [sideTask('a1', 'd:/a'), sideTask('b1', 'D:\\\\b'), sideTask('a2', 'D:\\\\A\\\\'), sideTask('x1', 'D:\\\\other')],
          );
          assert.deepEqual(grouped.tasksByFolder.get('d:\\\\a')?.map((task) => task.id), ['a1', 'a2'], 'folder grouping ignores case and slashes');
          assert.deepEqual(Object.fromEntries(grouped.taskOrder), { b1: 1, a1: 2, a2: 3, x1: 4 }, 'task numbers follow sidebar folder order');
          assert.equal(clampSidebarWidth(100, 1600), SIDEBAR_MIN_WIDTH);
          assert.equal(SIDEBAR_MAX_WIDTH, 550);
          assert.equal(clampSidebarWidth(800, 1600), SIDEBAR_MAX_WIDTH);
          assert.equal(clampSidebarWidth(800, 1000), 450, 'below about 1223px the 45% viewport cap applies before the 550px maximum');
          assert.equal(clampSidebarWidth(330.4, 600), 270, 'narrow windows cap the sidebar at 45% of the viewport');
          assert.equal(clampSidebarWidth(330.4, 400), SIDEBAR_MIN_WIDTH, 'the cap never goes below the minimum width');
          assert.equal(clampSidebarWidth(330.4, 1600), 330);
          assert.equal(clampTreePaneWidth(100, 1600), TREE_PANE_MIN_WIDTH, 'the maximized tree pane never goes below 240px');
          assert.equal(clampTreePaneWidth(800, 1600), TREE_PANE_MAX_WIDTH, 'the maximized tree pane is capped at 500px');
          assert.equal(clampTreePaneWidth(800, 600), 360, 'narrow file workspaces cap the tree pane at 60% of the container');
          assert.equal(clampTreePaneWidth(330.4, 1600), 330);
          assert.equal(clampTreePaneWidth(330, 300), TREE_PANE_MIN_WIDTH, 'the cap never goes below the minimum width');
          assert.equal(clampCliPaneWidth(100, 1600), CLI_PANE_MIN_WIDTH, 'the right CLI pane never goes below 320px');
          assert.equal(clampCliPaneWidth(900, 1600), CLI_PANE_MAX_WIDTH, 'the right CLI pane is capped at 720px');
          assert.equal(clampCliPaneWidth(600, 900), 405, 'narrow containers cap the right CLI pane at 45% of container width');
          assert.equal(clampCliPaneWidth(300, 600), 270, 'the 45% cap wins over the preferred minimum in narrow windows');
          assert.equal(clampCliPaneWidth(400, 500), CLI_PANE_FLOOR_WIDTH, 'very narrow containers keep the CLI pane at the 240px floor');
          assert.equal(clampCliPaneWidth(450.4, 1600), 450);
          assert.equal(clampCliPaneWidth(Number.NaN, 1600), CLI_PANE_DEFAULT_WIDTH);
          assert.equal(clampCliPaneWidth(700, 1200, 820), 380, 'the CLI pane leaves room for the tree pane plus the minimum preview width');
          assert.equal(clampCliPaneWidth(900, 1600, 820), CLI_PANE_MAX_WIDTH, 'reserved room only matters when it is tighter than the other caps');
          assert.equal(clampCliPaneWidth(100, 1000, 900), CLI_PANE_FLOOR_WIDTH, 'reserved room never pushes the CLI pane below the floor');
          // 目录树三栏视图：目录树项目与 CLI 任务的归属、进入时选用的任务、插入路径相对 / 绝对、进入时折叠状态
          {
            const repo = 'D:/GitHub/app';
            const wt = 'D:/GitHub/app.worktrees/feat';
            const mk = (id, cwd, status = 'running', extra = {}) => ({ id, cwd, status, groupId: 'codex', title: id, createdAt: 0, ...extra });
            const a = mk('a', repo);
            const w = mk('w', wt, 'idle', { worktree: { folder: repo, branch: 'oneai/feat', baseBranch: 'main' } });
            const o = mk('o', 'D:/other');
            const s = mk('s', repo, 'stopped');
            const review = mk('r', 'D:/GitHub/app.worktrees/review', 'running', { folder: repo });
            const all = [a, w, o, s, review];
            assert.equal(treeProjectRoot(wt, all), repo, 'a worktree tree root belongs to its original repository');
            assert.equal(treeProjectRoot('D:/GitHub/app.worktrees/review', all), repo, 'a review task cwd with a folder override belongs to that folder');
            assert.equal(treeProjectRoot('D:/other', all), 'D:/other');
            assert.equal(taskBelongsToTree(w, repo, all), true, 'worktree tasks are switchable from the original repository tree');
            assert.equal(taskBelongsToTree(a, wt, all), true, 'repository tasks are switchable from a worktree tree');
            assert.equal(taskBelongsToTree(a, 'd:/github/APP/', all), true, 'project matching ignores case and trailing slashes');
            assert.equal(taskBelongsToTree(o, repo, all), false, 'tasks of other projects do not belong to the tree');
            assert.equal(taskBelongsToTree(a, '', all), false);
            assert.equal(pickTreeTask(a, repo, all), null, 'no switch when the current task already belongs to the tree project');
            assert.equal(pickTreeTask(w, repo, all), null, 'a worktree task stays active in its repository tree');
            assert.equal(pickTreeTask(s, repo, all), 'a', 'replaces a stopped task with a live task from the same project');
            assert.equal(pickTreeTask(s, repo, [s, o]), null, 'retains the current task if there is no live candidate from the same project');
            assert.equal(pickTreeTask(o, repo, [s, w, a], all), 'w', 'switches to the first alive task of the tree project, skipping stopped ones');
            assert.equal(pickTreeTask(null, wt, all), 'a', 'with no active task, picks the first alive task of the project');
            assert.equal(pickTreeTask(o, 'D:/empty', all), null, 'a project without alive tasks keeps the current task');
            assert.equal(resolveInsertPath(repo, repo, 'src/a.ts'), 'src/a.ts', 'same cwd keeps the relative path');
            assert.equal(resolveInsertPath('d:/github/APP/', repo, 'src/a.ts'), 'src/a.ts', 'cwd comparison ignores case and trailing slashes');
            assert.equal(resolveInsertPath('D:/other', repo, 'src/a.ts'), 'D:/GitHub/app/src/a.ts', 'cross-project inserts use an absolute path');
            assert.equal(resolveInsertPath(wt, repo, './src/a.ts'), 'D:/GitHub/app/src/a.ts', 'a worktree task gets the absolute path of the file shown in the tree');
            assert.equal(resolveInsertPath('D:/other', undefined, 'src/a.ts'), 'src/a.ts', 'no base keeps the path unchanged');
            assert.equal(resolveInsertPath('D:/other', repo, 'C:/shots/a.png'), 'C:/shots/a.png', 'absolute paths are kept as is');
            assert.equal(joinPath('D:\\\\repo\\\\', 'src/ui/a.ts'), 'D:\\\\repo\\\\src\\\\ui\\\\a.ts', 'backslash bases join with backslashes');
            assert.equal(resolveTreeEntryCollapse('default', true, false), true, 'new entries follow the default-collapse setting');
            assert.equal(resolveTreeEntryCollapse('default', false, true), false);
            assert.equal(resolveTreeEntryCollapse('keep', true, false), false, 'returning from Git dialogs keeps the manual expand state');
            assert.equal(resolveTreeEntryCollapse('keep', false, true), true, 'returning from Git dialogs keeps the manual collapse state');
            assert.equal(resolveTreeEntryCollapse('expanded', true, true), false, 'entering from the terminal side opens the CLI pane expanded');
          }
          {
            const prevStorage = (globalThis as any).localStorage;
            const store = new Map<string, string>();
            (globalThis as any).localStorage = {
              getItem: (k: string) => store.get(k) ?? null,
              setItem: (k: string, v: string) => store.set(k, v),
              removeItem: (k: string) => store.delete(k),
            };
            try {
              assert.equal(loadSavedSettings().treeCliDefaultCollapsed, true, 'treeCliDefaultCollapsed defaults to true when missing');
              store.set(SETTINGS_STORAGE_KEY, JSON.stringify({ treeCliDefaultCollapsed: false }));
              assert.equal(loadSavedSettings().treeCliDefaultCollapsed, false, 'explicit false is preserved');
              for (const bad of ['false', 0, null, 123]) {
                store.set(SETTINGS_STORAGE_KEY, JSON.stringify({ treeCliDefaultCollapsed: bad }));
                assert.equal(loadSavedSettings().treeCliDefaultCollapsed, true, 'invalid types fall back to true');
              }
            } finally {
              if (prevStorage === undefined) delete (globalThis as any).localStorage;
              else (globalThis as any).localStorage = prevStorage;
            }
          }
          const updateOf = (extra) => ({ phase: 'available', currentVersion: '1.0.0', latestVersion: '2.0.0', releaseUrl: '', canAutoUpdate: true, ...extra });
          assert.equal(describeUpdateBadge(updateOf({}), '', true).show, true);
          assert.equal(describeUpdateBadge(updateOf({}), '', true).text, 'v2.0.0');
          assert.equal(describeUpdateBadge(updateOf({}), '2.0.0', true).show, false, 'an ignored version hides the badge');
          assert.equal(describeUpdateBadge(updateOf({}), '', false).show, false, 'no update handler, no badge');
          assert.equal(describeUpdateBadge(updateOf({ phase: 'downloading', progress: { percent: 42 } }), '2.0.0', true).text, '42%', 'downloads show even for an ignored version');
          assert.equal(describeUpdateBadge(null, '', true).show, false);
          const reviewCandidates = [{ id: 'claude' }, { id: 'codex' }, { id: 'kimi' }];
          assert.deepEqual(orderReviewClis(reviewCandidates, 'codex').map((cli) => cli.id), ['claude', 'kimi', 'codex'], 'review sinks the current CLI');
          assert.deepEqual(orderHandoffClis(reviewCandidates, 'codex').map((cli) => cli.id), ['codex', 'claude', 'kimi'], 'handoff lifts the current CLI');
          assert.equal(orderReviewClis(reviewCandidates), reviewCandidates);
          const lead = buildTaskLeadPath(20, 10, 30);
          assert.equal(lead.cy, 25);
          assert.ok(lead.d.startsWith('M 1 0 V ') && lead.d.endsWith('H 20.00'), 'lead path runs down then right into the card edge');
          // 终端：ConPTY 误插的「显示光标」被去掉，正常的显示光标保留；每个内置主题都有终端配色，透明模式只清底色
          assert.equal(sanitizeTerminalData('\\x1b[?25l\\x1b[9;1H\\x1b[?25h'), '\\x1b[?25l\\x1b[9;1H', 'a cursor flash between hide and reposition is dropped');
          assert.equal(sanitizeTerminalData('\\x1b[11;3H\\x1b[?25h\\x1b[0 q'), '\\x1b[11;3H\\x1b[0 q');
          assert.equal(sanitizeTerminalData('ok\\x1b[?25h'), 'ok\\x1b[?25h', 'ordinary cursor shows are kept');
          for (const themeId of THEME_IDS) assert.ok(resolveXtermTheme(themeId, false)?.background, 'terminal palette for ' + themeId);
          assert.equal(resolveXtermTheme('dark', true).background, 'rgba(0, 0, 0, 0)');
          assert.equal(resolveXtermTheme('dark', true).foreground, resolveXtermTheme('dark', false).foreground);
          // tar -tv 的行格式：月份随系统语言变化，文件名可含空格
          assert.deepEqual(parseTarListLine('-rw-rw-rw-  0 0      0        1234 12月 03 15:10 dir/a b.txt'), { path: 'dir/a b.txt', isDir: false, size: 1234 });
          assert.deepEqual(parseTarListLine('drwxr-xr-x  0 user   group       0 Jan 01  2024 ./src/'), { path: 'src', isDir: true, size: 0 });
          assert.equal(parseTarListLine('tar: Error opening archive'), null);
          // 异常深的路径被截断到 64 层，避免目录树递归过深
          assert.equal(normalizeEntryPath('a/'.repeat(5000) + 'end.txt').split('/').length, 64);
          assert.equal(normalizeEntryPath('./x//y/./z/'), 'x/y/z');

          // HTML 页面预览：只开放任务工作目录，路径穿越与编码穿越一律 404
          await fsp.mkdir(path.join(cwd, 'site', 'assets'), { recursive: true });
          await fsp.writeFile(path.join(cwd, 'site', 'index.html'), '<h1>hi</h1>');
          await fsp.writeFile(path.join(cwd, 'site', 'assets', 'a.css'), 'h1{}');
          const htmlPreview = await readPreview(cwd, 'site/index.html');
          assert.equal(htmlPreview.kind, 'text');
          assert.ok(htmlPreview.pageUrl.startsWith('oneai-html://'));
          assert.ok(!htmlPreview.pageUrl.toLowerCase().includes(path.basename(cwd).toLowerCase()), 'page URLs do not expose local paths');
          const base = new URL(htmlPreview.pageUrl);
          const realCwd = await fsp.realpath(cwd);
          assert.equal(await resolveHtmlRequest(new URL('assets/a.css', base).href), path.join(realCwd, 'site', 'assets', 'a.css'));
          assert.equal(await resolveHtmlRequest(new URL('/site/', base).href), path.join(realCwd, 'site', 'index.html'));
          assert.equal(await resolveHtmlRequest(base.origin + '/..%2f..%2foutside.txt'), null);
          assert.equal(await resolveHtmlRequest(base.origin + '/%2e%2e/%2e%2e/outside.txt'), null);
          assert.equal(await resolveHtmlRequest(base.origin + '/missing.css'), null);
          assert.equal(await resolveHtmlRequest('oneai-html://00000000-0000-0000-0000-000000000000/site/index.html'), null);
          assert.equal((await readPreview(cwd, 'notes-for-html.txt')).pageUrl, undefined);
          assert.equal(await fsp.readFile(insideText, 'utf8'), '');

          const bomText = String.fromCharCode(0xfeff) + 'first' + String.fromCharCode(13, 10);
          const nextBomText = bomText + 'second';
          await fsp.writeFile(path.join(cwd, 'bom.txt'), bomText);
          assert.equal((await savePreview(cwd, 'bom.txt', nextBomText, bomText)).ok, true);
          assert.equal(await fsp.readFile(path.join(cwd, 'bom.txt'), 'utf8'), nextBomText);

          // quoteTerminalPath & folderKey
          assert.equal(folderKey('D:/GitHub/OneAI///'), 'd:\\\\github\\\\oneai');
          assert.equal(quoteTerminalPath('D:\\\\plain\\\\a.png'), 'D:\\\\plain\\\\a.png');
          assert.equal(quoteTerminalPath('D:\\\\dir (1)\\\\a&b.png'), '"D:\\\\dir (1)\\\\a&b.png"');
          assert.equal(quoteTerminalPath('D:\\\\q"x.png', true), '"D:\\\\q""x.png"');

          // setBoundedMap LRU behavior
          const lru = new Map<string, number>();
          setBoundedMap(lru, 'a', 1, 3);
          setBoundedMap(lru, 'b', 2, 3);
          setBoundedMap(lru, 'c', 3, 3);
          setBoundedMap(lru, 'a', 10, 3); // refresh 'a'
          setBoundedMap(lru, 'd', 4, 3);  // should evict 'b'
          assert.deepEqual([...lru.keys()], ['c', 'a', 'd']);

          // extractPathMatches (including Claude Read(...) and Markdown [label](path:line) alongside Next.js routes)
          const sample = 'Read(src/App.tsx) [App.tsx](src/App.tsx:12) at (src/(auth)/[id]/page.tsx:42:9) and packages/@scope/pkg/index.ts(18,5) plus Dockerfile:7 and "D:\\\\My Dir\\\\a.ts":99 vs https://example.com/a/b.ts';
          const matches = extractPathMatches(sample);
          assert.deepEqual(
            matches.map((m) => ({ file: m.file, line: m.line })),
            [
              { file: 'src/App.tsx', line: undefined },
              { file: 'App.tsx', line: undefined },
              { file: 'src/App.tsx', line: 12 },
              { file: 'src/(auth)/[id]/page.tsx', line: 42 },
              { file: 'packages/@scope/pkg/index.ts', line: 18 },
              { file: 'Dockerfile', line: 7 },
              { file: 'D:\\\\My Dir\\\\a.ts', line: 99 },
            ],
          );
        });

        test('file-preview stages a complete replacement and retains the original if rename fails', async (context) => {
          const cwd = path.join(fixtureRoot, 'preview-atomic');
          const file = path.join(cwd, 'example.ts');
          await fsp.mkdir(cwd);
          await fsp.writeFile(file, 'original content');
          context.mock.method(fsp, 'rename', async (temporary: string, target: string) => {
            assert.equal(target, file);
            assert.equal(await fsp.readFile(temporary, 'utf8'), 'new');
            assert.equal(await fsp.readFile(target, 'utf8'), 'original content');
            throw new Error('replacement denied');
          });
          assert.deepEqual(await savePreview(cwd, file, 'new', 'original content'), { ok: false, message: 'replacement denied' });
          assert.equal(await fsp.readFile(file, 'utf8'), 'original content');
          assert.deepEqual(await fsp.readdir(cwd), ['example.ts']);
        });

        test('file-preview rechecks the original after staging the replacement', async (context) => {
          const cwd = path.join(fixtureRoot, 'preview-atomic-conflict');
          const file = path.join(cwd, 'example.ts');
          await fsp.mkdir(cwd);
          await fsp.writeFile(file, 'original content');
          const open = fsp.open;
          context.mock.method(fsp, 'open', async (temporary: string, flags: string, mode: number) => {
            if (flags === 'wx') await fsp.writeFile(file, 'external content');
            return open(temporary, flags, mode);
          });
          assert.equal((await savePreview(cwd, file, 'my changes', 'original content')).conflict, true);
          assert.equal(await fsp.readFile(file, 'utf8'), 'external content');
          assert.deepEqual(await fsp.readdir(cwd), ['example.ts']);
        });

        test('file-preview preserves individual line endings across edits and inserted lines', () => {
          const mixed = 'a\\r\\nb\\nc\\rd';
          assert.equal(applyEditorText(mixed, 'a\\nB\\nc\\nd'), 'a\\r\\nB\\nc\\rd');
          assert.equal(applyEditorText(mixed, 'a\\nb\\ninserted\\nc\\nd'), 'a\\r\\nb\\ninserted\\nc\\rd');
          assert.equal(applyEditorText(mixed, 'a\\nc\\nd'), 'a\\r\\nc\\rd');
          assert.equal(applyEditorText('a\\r\\nb', 'a\\nB\\nc'), 'a\\r\\nB\\r\\nc');
        });

        test('project search walks the whole project, skips dependency folders, ranks names and respects limits', async () => {
          const os = await import('node:os');
          const root = await fsp.mkdtemp(path.join(os.tmpdir(), 'oneai-search-'));
          try {
            const touch = async (rel) => { await fsp.mkdir(path.dirname(path.join(root, rel)), { recursive: true }); await fsp.writeFile(path.join(root, rel), 'x'); };
            for (const rel of ['src/app/Button.tsx', 'src/app/button-utils.ts', 'docs/my-button-guide.md', 'button', 'node_modules/pkg/button.js', '.git/button', 'dist/button.js', '.github/workflows/button.yml', 'src/deep/a/b/c/Button.tsx']) await touch(rel);
            const res = await searchProjectFiles(root, 'button');
            assert.equal(res.ok, true);
            const rels = res.matches.map((m) => m.relPath);
            assert.ok(!rels.some((r) => r.startsWith('node_modules/') || r.startsWith('.git/') || r.startsWith('dist/')), 'dependency and build folders are skipped');
            assert.ok(rels.includes('.github/workflows/button.yml'), 'other dot folders are searched');
            assert.equal(rels[0], 'button', 'exact name match ranks first');
            assert.ok(rels.indexOf('src/app/Button.tsx') < rels.indexOf('src/deep/a/b/c/Button.tsx'), 'shallower path ranks higher within the same tier');
            assert.ok(rels.indexOf('src/app/button-utils.ts') < rels.indexOf('docs/my-button-guide.md'), 'prefix match ranks above substring match');
            const multi = await searchProjectFiles(root, 'APP   btn'.replace('btn', 'button'));
            assert.deepEqual(multi.matches.map((m) => m.relPath).sort(), ['src/app', 'src/app/Button.tsx', 'src/app/button-utils.ts'].sort().filter((r) => r !== 'src/app'), 'all keywords must match, case-insensitive');
            const dirHit = await searchProjectFiles(root, 'workflows');
            assert.equal(dirHit.matches[0].isDir, true);
            const limited = await searchProjectFiles(root, 'button', { limit: 2 });
            assert.equal(limited.matches.length, 2);
            assert.equal(limited.truncated, true);
            const scanCapped = await searchProjectFiles(root, 'button', { maxScan: 3 });
            assert.equal(scanCapped.truncated, true);
            assert.ok(scanCapped.scanned <= 3);
            assert.deepEqual(await searchProjectFiles(root, '   '), { ok: true, matches: [], truncated: false, scanned: 0 });
            assert.equal((await searchProjectFiles(path.join(root, 'missing'), 'x')).ok, false);

            // 带缓存的搜索：并发查询共用一次扫描；有效期内只在内存过滤（看不到新文件），过期后重新扫描
            const cachedSearch = createProjectSearch({ ttlMs: 80 });
            const [first, second] = await Promise.all([cachedSearch(root, 'button'), cachedSearch(root, 'workflows')]);
            assert.deepEqual(first.matches.map((m) => m.relPath), res.matches.map((m) => m.relPath), 'cached search ranks exactly like a fresh scan');
            assert.equal(second.matches[0].relPath, '.github/workflows');
            await touch('src/app/button-new.ts');
            assert.ok(!(await cachedSearch(root, 'button')).matches.some((m) => m.relPath === 'src/app/button-new.ts'), 'queries inside the TTL reuse the cached file list');
            await new Promise((r) => setTimeout(r, 120));
            assert.ok((await cachedSearch(root, 'button')).matches.some((m) => m.relPath === 'src/app/button-new.ts'), 'the list is rescanned after the TTL');
            assert.deepEqual(await cachedSearch(root, ' '), { ok: true, matches: [], truncated: false, scanned: 0 });
            assert.equal((await cachedSearch(path.join(root, 'missing'), 'x')).ok, false);
            const cappedCache = createProjectSearch({ maxScan: 3 });
            assert.equal((await cappedCache(root, 'button')).truncated, true, 'an incomplete cached list still reports truncation');
          } finally {
            await fsp.rm(root, { recursive: true, force: true });
          }
        });

        test('project-tree lazily lists directories with natural sort, dimmed flags, symlink containment and truncation', async () => {
          const projRoot = path.join(fixtureRoot, 'tree-proj');
          const outsideDir = path.join(fixtureRoot, 'tree-outside');
          await fsp.mkdir(path.join(projRoot, '.git'), { recursive: true });
          await fsp.mkdir(path.join(projRoot, 'node_modules', 'pkg'), { recursive: true });
          await fsp.mkdir(path.join(projRoot, 'src', 'nested'), { recursive: true });
          await fsp.mkdir(path.join(projRoot, 'docs'), { recursive: true });
          await fsp.mkdir(outsideDir, { recursive: true });

          await fsp.writeFile(path.join(projRoot, '.env'), 'KEY=1');
          await fsp.writeFile(path.join(projRoot, 'item10.txt'), '10');
          await fsp.writeFile(path.join(projRoot, 'item2.txt'), '2');
          await fsp.writeFile(path.join(projRoot, 'README.md'), '# hi');
          await fsp.writeFile(path.join(projRoot, 'src', 'App.tsx'), 'export {}');
          await fsp.writeFile(path.join(projRoot, 'src', 'nested', 'index.ts'), 'export {}');
          await fsp.writeFile(path.join(outsideDir, 'leak.txt'), 'nope');

          let hasExtLink = false;
          let hasLoopLink = false;
          try {
            await fsp.symlink(outsideDir, path.join(projRoot, 'ext-link'), 'junction');
            hasExtLink = true;
          } catch {}
          try {
            await fsp.symlink(path.join(projRoot, 'src'), path.join(projRoot, 'src', 'nested', 'loop-up'), 'junction');
            hasLoopLink = true;
          } catch {}

          const rootRes = await listProjectDirectory(projRoot, '');
          assert.equal(rootRes.ok, true);
          assert.deepEqual(
            rootRes.entries.map((e) => ({ name: e.name, isDir: e.isDir, dimmed: Boolean(e.dimmed), relPath: e.relPath })),
            [
              { name: '.git', isDir: true, dimmed: true, relPath: '.git' },
              { name: 'docs', isDir: true, dimmed: false, relPath: 'docs' },
              { name: 'node_modules', isDir: true, dimmed: true, relPath: 'node_modules' },
              { name: 'src', isDir: true, dimmed: false, relPath: 'src' },
              { name: '.env', isDir: false, dimmed: true, relPath: '.env' },
              { name: 'item2.txt', isDir: false, dimmed: false, relPath: 'item2.txt' },
              { name: 'item10.txt', isDir: false, dimmed: false, relPath: 'item10.txt' },
              { name: 'README.md', isDir: false, dimmed: false, relPath: 'README.md' },
            ],
          );

          const nestedRes = await listProjectDirectory(projRoot, 'src/nested');
          assert.equal(nestedRes.ok, true);
          assert.deepEqual(
            nestedRes.entries.map((e) => e.relPath),
            ['src/nested/index.ts'],
          );
          if (hasLoopLink) {
            assert.ok(!nestedRes.entries.some((e) => e.name === 'loop-up'));
          }

          const traversal = await listProjectDirectory(projRoot, '../tree-outside');
          assert.equal(traversal.ok, false);
          assert.equal(traversal.entries.length, 0);

          if (hasExtLink) {
            const extTraversal = await listProjectDirectory(projRoot, 'ext-link');
            assert.equal(extTraversal.ok, false);
            assert.equal(extTraversal.entries.length, 0);
          }

          const capped = await listProjectDirectory(projRoot, '', 3);
          assert.equal(capped.ok, true);
          assert.equal(capped.truncated, true);
          assert.equal(capped.totalCount, 8);
          assert.deepEqual(capped.entries.map((e) => e.name), ['.git', 'docs', 'node_modules']);
        });

        test('project-tree file copy rejects missing files, folders, and paths outside the project', async () => {
          const root = path.join(fixtureRoot, 'tree-copy');
          await fsp.mkdir(root);
          const outside = path.join(fixtureRoot, 'tree-copy-outside');
          await fsp.mkdir(outside);
          const outsideFile = path.join(outside, 'file.txt');
          await fsp.writeFile(outsideFile, 'outside');
          await fsp.symlink(outside, path.join(root, 'link'), 'junction');
          for (const relPath of ['', '.', 'missing.txt', outsideFile, '../tree-copy-outside/file.txt', 'link/file.txt', 'file.txt:stream']) {
            assert.equal(await copyProjectFile(root, relPath), false, relPath);
          }
        });

        test('project tree creates, renames and trashes entries only inside the project and never overwrites', async () => {
          const root = path.join(fixtureRoot, 'tree-entry-ops');
          await fsp.mkdir(path.join(root, 'src'), { recursive: true });
          const outside = path.join(fixtureRoot, 'tree-entry-outside');
          await fsp.mkdir(outside);
          await fsp.symlink(outside, path.join(root, 'out-link'), 'junction');

          // 新建：根目录与子目录、文件为空文件、同名拒绝
          const file = await createProjectEntry(root, '', 'notes.md', 'file');
          assert.ok(file.ok && file.relPath === 'notes.md' && file.kind === 'file');
          assert.equal(await fsp.readFile(path.join(root, 'notes.md'), 'utf8'), '');
          await fsp.writeFile(path.join(root, 'notes.md'), 'keep');
          const dup = await createProjectEntry(root, '', 'notes.md', 'file');
          assert.ok(!dup.ok && dup.error === '已存在同名文件或文件夹');
          assert.equal(await fsp.readFile(path.join(root, 'notes.md'), 'utf8'), 'keep');
          const dir = await createProjectEntry(root, 'src', 'lib', 'dir');
          assert.ok(dir.ok && dir.relPath === 'src/lib' && dir.kind === 'dir');
          assert.ok((await fsp.stat(path.join(root, 'src', 'lib'))).isDirectory());

          // 非法名称与越界目录
          for (const bad of ['', ' a', 'a ', '.', '..', 'a/b', 'a\b', 'x:y', 'q?', 'dot.', 'CON', 'nul.txt', 'x'.repeat(256)]) {
            assert.ok(validateEntryName(bad), JSON.stringify(bad));
            const res = await createProjectEntry(root, '', bad, 'file');
            assert.ok(!res.ok, JSON.stringify(bad));
          }
          assert.equal(validateEntryName('README.zh-CN.md'), null);
          for (const relDir of ['.', '..', 'src/./..', 'src/../..', '../tree-entry-outside', 'out-link', outside, 'missing']) {
            const res = await createProjectEntry(root, relDir, 'x.txt', 'file');
            assert.ok(!res.ok, relDir);
          }
          assert.deepEqual(await fsp.readdir(outside), []);
          assert.ok(!(await createProjectEntry(root, '', 'x', 'link')).ok);

          // 重命名：同目录改名、目标已存在拒绝、只改大小写允许、根目录与越界路径拒绝
          await fsp.writeFile(path.join(root, 'other.md'), 'other');
          const taken = await renameProjectEntry(root, 'notes.md', 'other.md');
          assert.ok(!taken.ok && taken.error === '已存在同名文件或文件夹');
          assert.equal(await fsp.readFile(path.join(root, 'other.md'), 'utf8'), 'other');
          const renamed = await renameProjectEntry(root, 'notes.md', 'todo.md');
          assert.ok(renamed.ok && renamed.relPath === 'todo.md' && renamed.kind === 'file');
          assert.equal(await fsp.readFile(path.join(root, 'todo.md'), 'utf8'), 'keep');
          const caseOnly = await renameProjectEntry(root, 'todo.md', 'TODO.md');
          assert.ok(caseOnly.ok && caseOnly.relPath === 'TODO.md');
          assert.ok((await fsp.readdir(root)).includes('TODO.md'));
          const dirRenamed = await renameProjectEntry(root, 'src/lib', 'core');
          assert.ok(dirRenamed.ok && dirRenamed.relPath === 'src/core' && dirRenamed.kind === 'dir');
          for (const relPath of ['', '.', './', 'src/.', 'src/..', '..', 'missing.md', '../tree-entry-outside', 'out-link/x', outside]) {
            assert.ok(!(await renameProjectEntry(root, relPath, 'renamed')).ok, relPath);
          }
          assert.ok(!(await renameProjectEntry(root, 'TODO.md', '../escape.md')).ok);

          // 删除：交给回收站函数，只接受项目内已有条目，根目录与越界路径拒绝
          const trashed: string[] = [];
          const trash = async (full: string) => { trashed.push(full); };
          const del = await trashProjectEntry(root, 'src/core', trash);
          assert.ok(del.ok && del.kind === 'dir');
          assert.deepEqual(trashed, [path.join(await fsp.realpath(root), 'src', 'core')]);
          for (const relPath of ['', '.', './', 'src/.', 'src/..', '..', 'missing.md', '../tree-entry-outside', 'out-link/x', outside]) {
            assert.ok(!(await trashProjectEntry(root, relPath, trash)).ok, relPath);
          }
          assert.equal(trashed.length, 1);
          const failing = await trashProjectEntry(root, 'TODO.md', async () => { throw Object.assign(new Error('busy'), { code: 'EBUSY' }); });
          assert.ok(!failing.ok && failing.error === '文件正被其他程序占用');
        });

        test('project tree switches local branches through Git and preserves conflicting worktree files', async () => {
          const repo = path.join(fixtureRoot, 'git-branch-switch');
          const subdir = path.join(repo, 'nested');
          await fsp.mkdir(subdir, { recursive: true });
          const git = (...args: string[]) => execFileSync('git', ['-C', repo, ...args], { stdio: 'pipe', windowsHide: true });
          const commit = () => git('-c', 'user.name=OneAI Check', '-c', 'user.email=check@example.invalid', '-c', 'commit.gpgSign=false', 'commit', '-qm', 'fixture');
          git('init', '-q', '-b', 'main');
          const tracked = path.join(repo, 'tracked.txt');
          const ignored = path.join(repo, 'ignored.txt');
          await fsp.writeFile(path.join(repo, '.gitignore'), 'ignored.txt\\n');
          await fsp.writeFile(tracked, 'main');
          git('add', '.gitignore', 'tracked.txt');
          commit();
          git('switch', '-qc', 'feature/nested');
          await fsp.writeFile(tracked, 'feature');
          await fsp.writeFile(ignored, 'tracked in feature');
          git('add', '-f', 'tracked.txt', 'ignored.txt');
          commit();
          git('switch', '-q', 'main');
          git('update-ref', 'refs/remotes/origin/remote-only', 'HEAD');

          assert.deepEqual(await listLocalGitBranches(subdir), { ok: true, branches: ['feature/nested', 'main'], currentBranch: 'main' });
          for (const invalid of ['remote-only', '--discard-changes', 'HEAD~1']) {
            assert.equal((await switchLocalGitBranch(subdir, invalid)).ok, false);
          }
          await fsp.writeFile(tracked, 'uncommitted work');
          assert.equal((await switchLocalGitBranch(subdir, 'feature/nested')).ok, false);
          assert.equal(await readGitBranch(subdir), 'main');
          assert.equal(await fsp.readFile(tracked, 'utf8'), 'uncommitted work');
          await fsp.writeFile(tracked, 'main');
          await fsp.writeFile(ignored, 'local ignored file');
          assert.equal((await switchLocalGitBranch(subdir, 'feature/nested')).ok, false);
          assert.equal(await fsp.readFile(ignored, 'utf8'), 'local ignored file');
          await fsp.unlink(ignored);

          git('switch', '--detach', '-q', 'HEAD');
          assert.deepEqual(await listLocalGitBranches(subdir), { ok: true, branches: ['feature/nested', 'main'], currentBranch: null });
          assert.deepEqual(await switchLocalGitBranch(subdir, 'feature/nested'), { ok: true });
          assert.equal(await readGitBranch(subdir), 'feature/nested');
          assert.equal(await fsp.readFile(tracked, 'utf8'), 'feature');
          git('config', 'core.hooksPath', '.git/hooks');
          await fsp.writeFile(path.join(repo, '.git', 'hooks', 'post-checkout'), '#!/bin/sh\\necho "fixture hook failed" >&2\\nexit 1\\n', { mode: 0o755 });
          assert.deepEqual(await switchLocalGitBranch(subdir, 'main'), { ok: false, error: 'fixture hook failed', currentBranch: 'main' });
          assert.equal(await readGitBranch(subdir), 'main');
        });

        test('Git conflict diff follows the unmerged index and treats filenames literally', async () => {
          const repo = path.join(fixtureRoot, 'git-conflict-diff');
          const subdir = path.join(repo, 'nested');
          await fsp.mkdir(subdir, { recursive: true });
          const git = (...args: string[]) => execFileSync('git', ['-C', repo, ...args], { stdio: 'pipe', windowsHide: true });
          const commit = () => git('-c', 'user.name=OneAI Check', '-c', 'user.email=check@example.invalid', '-c', 'commit.gpgSign=false', 'commit', '-qam', 'fixture');
          git('init', '-q', '-b', 'main');
          const file = 'with [brackets].txt';
          const target = path.join(subdir, file);
          await fsp.writeFile(target, 'base content\\n');
          await fsp.writeFile(path.join(repo, 'outside.txt'), 'base outside\\n');
          git('add', '.');
          commit();
          assert.deepEqual(await listGitConflicts(subdir), { ok: true, files: [] });
          git('switch', '-qc', 'incoming');
          await fsp.writeFile(target, 'incoming content\\n');
          await fsp.writeFile(path.join(repo, 'outside.txt'), 'incoming outside\\n');
          commit();
          git('switch', '-q', 'main');
          await fsp.writeFile(target, 'current content\\n');
          await fsp.writeFile(path.join(repo, 'outside.txt'), 'current outside\\n');
          commit();
          assert.throws(() => git('-c', 'user.name=OneAI Check', '-c', 'user.email=check@example.invalid', 'merge', 'incoming'));
          assert.deepEqual(await listGitConflicts(subdir), { ok: true, files: [file] });
          assert.equal((await readGitConflictDiff(subdir, '../outside.txt')).ok, false);
          const result = await readGitConflictDiff(subdir, file);
          assert.equal(result.ok, true);
          if (!result.ok) return;
          assert.match(result.diff, /@@@/);
          assert.match(result.diff, /current content/);
          assert.match(result.diff, /incoming content/);
          git('--literal-pathspecs', 'add', 'nested/with [brackets].txt');
          assert.deepEqual(await listGitConflicts(subdir), { ok: true, files: [] });
          assert.equal((await readGitConflictDiff(subdir, file)).ok, false);
        });

        test('Git full selection leaves files staged by a concurrent writer out of the commit', async () => {
          const repo = path.join(fixtureRoot, 'commit-concurrent');
          await fsp.mkdir(repo);
          const git = (...args) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8', windowsHide: true, stdio: 'pipe' });
          git('init', '-q', '-b', 'main');
          git('config', 'user.name', 'OneAI Check');
          git('config', 'user.email', 'check@example.invalid');
          git('config', 'commit.gpgSign', 'false');
          git('commit', '--allow-empty', '-qm', 'base');
          await fsp.writeFile(path.join(repo, 'pick[1].txt'), 'selected');
          const child = require('node:child_process');
          const spawn = child.spawn;
          let injected = false;
          try {
            child.spawn = (bin, args, opts) => {
              if (bin === 'git' && args.includes('commit') && !injected) {
                injected = true;
                fs.writeFileSync(path.join(repo, 'late.txt'), 'other agent');
                git('add', '--', 'late.txt');
              }
              return spawn(bin, args, opts);
            };
            const result = await commitGitChanges(repo, ['pick[1].txt'], 'full selection');
            assert.ok(result.ok, result.error);
          } finally { child.spawn = spawn; }
          assert.ok(injected);
          assert.equal(git('ls-tree', '--name-only', 'HEAD').trim(), 'pick[1].txt');
          assert.equal(git('show', ':late.txt'), 'other agent');
          assert.equal(git('diff', '--cached', '--name-only').trim(), 'late.txt');
        });

        test('Git initial selection preserves partial staging when a hook rejects the first commit', async () => {
          const repo = path.join(fixtureRoot, 'initial-hook');
          await fsp.mkdir(repo);
          const git = (...args) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8', windowsHide: true, stdio: 'pipe' });
          git('init', '-q', '-b', 'main');
          git('config', 'user.name', 'OneAI Check');
          git('config', 'user.email', 'check@example.invalid');
          git('config', 'commit.gpgSign', 'false');
          git('config', 'core.hooksPath', '.git/hooks');
          const hook = path.join(repo, '.git', 'hooks', 'pre-commit');
          await fsp.writeFile(hook, '#!/bin/sh\\necho "initial rejected" >&2\\nexit 1\\n', { mode: 0o755 });
          const keep = path.join(repo, 'keep.txt');
          await fsp.writeFile(keep, 'staged');
          git('add', '--', 'keep.txt');
          await fsp.writeFile(keep, 'working');
          await fsp.writeFile(path.join(repo, 'pick[1].txt'), 'new');
          const before = git('ls-files', '--stage');
          const failed = await commitGitChanges(repo, ['pick[1].txt'], 'initial');
          assert.equal(failed.ok, false);
          assert.match(failed.error, /initial rejected/);
          assert.equal(git('ls-files', '--stage'), before);
          assert.equal(await fsp.readFile(keep, 'utf8'), 'working');
          await fsp.unlink(hook);
          assert.equal((await commitGitChanges(repo, ['pick[1].txt'], 'retry')).ok, true);
          assert.equal(git('ls-tree', '--name-only', 'HEAD').trim(), 'pick[1].txt');
          assert.equal(git('show', ':keep.txt'), 'staged');
          assert.equal(await fsp.readFile(keep, 'utf8'), 'working');
        });

        test('Git initial selection never includes staged files beyond the display limit', async () => {
          const repo = path.join(fixtureRoot, 'initial-selection');
          await fsp.mkdir(repo);
          const git = (...args) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8', windowsHide: true, stdio: 'pipe' });
          git('init', '-q', '-b', 'main');
          git('config', 'user.name', 'OneAI Check');
          git('config', 'user.email', 'check@example.invalid');
          git('config', 'commit.gpgSign', 'false');
          const files = Array.from({ length: 1001 }, (_, i) => 'f' + String(i).padStart(4, '0'));
          for (const file of files) fs.writeFileSync(path.join(repo, file), 'staged');
          git('add', '--', ...files);
          await fsp.writeFile(path.join(repo, 'f1000'), 'different working copy');
          const status = await readGitStatus(repo);
          assert.equal(status.truncated, true);
          assert.equal(status.totalCount, 1001);
          assert.equal(status.entries.some(entry => entry.path === 'f1000'), false);
          const result = await commitGitChanges(repo, ['f0000'], 'first');
          assert.ok(result.ok, result.error);
          assert.equal(git('ls-tree', '--name-only', 'HEAD').trim(), 'f0000');
          assert.equal(git('show', ':f1000'), 'staged');
          assert.equal(git('show', ':f0001'), 'staged');
          assert.equal(git('diff', '--cached', '--name-only', '-z').split(String.fromCharCode(0)).filter(Boolean).length, 1000);
          assert.equal(await fsp.readFile(path.join(repo, 'f1000'), 'utf8'), 'different working copy');
        });

        test('Git commit lists status, previews diffs, commits selected files without sweeping other staged files, and enforces guards', async () => {
          // Porcelain parser handles rename pairs, conflicts, untracked and ignores ignored entries
          const parsed = parseGitStatusPorcelain('R  new.ts\\0old.ts\\0?? untracked.txt\\0UU clash.ts\\0!! ignored.log\\0 M mod.ts\\0');
          assert.equal(parsed.hasConflicts, true);
          assert.equal(parsed.entries[0].path, 'clash.ts');
          assert.equal(parsed.entries[0].status, 'conflicted');
          assert.deepEqual(
            parsed.entries.find((e) => e.path === 'new.ts'),
            { path: 'new.ts', originalPath: 'old.ts', indexStatus: 'R', worktreeStatus: ' ', status: 'renamed' },
          );
          assert.ok(!parsed.entries.some((e) => e.path === 'ignored.log'));

          const graphRoot = path.join(fixtureRoot, 'history-graph');
          await fsp.mkdir(graphRoot);
          const graphGit = (...args: string[]) => execFileSync('git', ['-C', graphRoot, '-c', 'user.name=Check', '-c', 'user.email=check@example.invalid', '-c', 'commit.gpgSign=false', ...args], { windowsHide:true, stdio:'pipe' });
          graphGit('init', '-q', '-b', 'main');
          graphGit('commit','--allow-empty','-m','base');
          graphGit('switch','-c','feature');
          graphGit('commit','--allow-empty','-m','feature');
          graphGit('switch','main');
          graphGit('commit','--allow-empty','-m','main');
          graphGit('merge','--no-ff','feature','-m','merge');
          const firstPage = await browseGit(graphRoot, {kind:'log', branch:'main'});
          const secondPage = await browseGit(graphRoot, {kind:'log', branch:'main', skip:2});
          const graph = gitGraph(firstPage.commits.slice(0,2));
          assert.deepEqual(graph.rows[0].parents, [0,1]);
          const rest = gitGraph(secondPage.commits, graph.lanes);
          assert.ok(rest.rows.every(row => row.connected));
          assert.equal(rest.rows[0].width, 2);
          assert.deepEqual(rest.lanes, []);
          const repo = path.join(fixtureRoot, 'git-commit-flow');
          const subdir = path.join(repo, 'sub');
          await fsp.mkdir(subdir, { recursive: true });
          const git = (...args: string[]) => execFileSync('git', ['-C', repo, ...args], { stdio: 'pipe', encoding: 'utf8', windowsHide: true });
          git('init', '-q', '-b', 'main');
          git('config', 'user.name', 'OneAI Check');
          git('config', 'user.email', 'check@example.invalid');
          git('config', 'commit.gpgSign', 'false');

          // Unborn HEAD (initial commit): partial selection keeps another pre-staged file in the index
          await fsp.writeFile(path.join(repo, 'keep-staged.txt'), 'keep me staged\\n');
          await fsp.writeFile(path.join(repo, 'first.txt'), 'hello initial\\n');
          git('add', 'keep-staged.txt');
          const unbornStatus = await readGitStatus(subdir);
          assert.equal(unbornStatus.ok, true);
          if (!unbornStatus.ok) return;
          assert.equal(unbornStatus.entries.length, 2);
          assert.equal(unbornStatus.insertions, 2);
          assert.equal(unbornStatus.deletions, 0);
          assert.equal(unbornStatus.entries.find((e) => e.path === 'first.txt')?.status, 'untracked');
          const firstDiff = await readGitChangeDiff(subdir, 'first.txt');
          assert.equal(firstDiff.ok, true);
          if (firstDiff.ok) assert.match(firstDiff.diff, /\\+hello initial/);

          // Invalid inputs rejected cleanly
          assert.equal((await commitGitChanges(subdir, ['first.txt'], '   ')).ok, false);
          assert.equal((await commitGitChanges(subdir, [], 'msg')).ok, false);
          assert.equal((await commitGitChanges(subdir, ['../outside.txt'], 'msg')).ok, false);

          const initialCommit = await commitGitChanges(subdir, ['first.txt'], 'init: add first file');
          assert.equal(initialCommit.ok, true);
          if (initialCommit.ok) {
            assert.ok(initialCommit.hash.length >= 7);
            assert.equal(initialCommit.summary, 'init: add first file');
          }
          // keep-staged.txt was NOT committed and remains staged
          assert.equal(git('show', '--name-only', '--format=', 'HEAD').trim(), 'first.txt');
          const afterInitial = await readGitStatus(subdir);
          assert.equal(afterInitial.ok, true);
          if (afterInitial.ok) {
            assert.equal(afterInitial.entries.length, 1);
            assert.equal(afterInitial.entries[0].path, 'keep-staged.txt');
            assert.equal(afterInitial.entries[0].indexStatus, 'A');
          }

          // Existing HEAD: partial selection commits modified + untracked literal path while preserving staged keep-staged.txt
          await fsp.writeFile(path.join(repo, 'first.txt'), 'updated first\\nsecond line\\n');
          const bracketFile = 'sub/note [1].txt';
          await fsp.writeFile(path.join(repo, bracketFile), 'literal path\\n');
          const midStatus = await readGitStatus(subdir);
          assert.equal(midStatus.ok, true);
          if (midStatus.ok) {
            // keep-staged.txt (+1) + first.txt (+2/-1) + untracked bracketFile (+1) => +4 / -1
            assert.equal(midStatus.insertions, 4);
            assert.equal(midStatus.deletions, 1);
          }
          assert.deepEqual(parseGitDiffNumstat('12\\t3\\tsrc/a.ts\\n-\\t-\\timg.png\\n4\\t0\\tsrc/b.ts\\n'), { insertions: 16, deletions: 3 });
          const history = await browseGit(subdir, { kind: 'log' });
          const hash = history.commits[0].hash;
          assert.ok((await browseGit(repo, { kind: 'files', hash })).files.some(f => f.path === 'first.txt' && f.plus === '1'));
          assert.match((await browseGit(repo, { kind: 'diff', hash, file: 'first.txt', full: true })).diff, /hello initial/);
          assert.ok((await browseGit(repo, { kind: 'diff', file: '../outside' })).error);
          assert.ok((await browseGit(repo, { kind: 'files', hash: '--all' })).error);
          const modDiff = await readGitChangeDiff(subdir, 'first.txt');
          assert.equal(modDiff.ok, true);
          if (modDiff.ok) {
            assert.match(modDiff.diff, /-hello initial/);
            assert.match(modDiff.diff, /\\+updated first/);
          }
          const previewWithChanges = await readPreview(repo, 'first.txt');
          assert.equal(previewWithChanges.kind, 'text');
          if (previewWithChanges.kind === 'text') {
            assert.deepEqual(previewWithChanges.changes, [
              { startLine: 1, endLine: 2, kind: 'change', insertBeforeLine: 1, deletedLines: ['hello initial'] },
            ]);
          }
          // 字幕等只取内容的读取可以跳过 Git 修改标记，内容不变
          const previewNoGit = await readPreview(repo, 'first.txt', false);
          assert.equal(previewNoGit.kind, 'text');
          if (previewNoGit.kind === 'text' && previewWithChanges.kind === 'text') {
            assert.equal(previewNoGit.changes, undefined);
            assert.equal(previewNoGit.content, previewWithChanges.content);
          }
          const partialCommit = await commitGitChanges(subdir, ['first.txt', bracketFile], 'feat: update first and add bracket note');
          assert.equal(partialCommit.ok, true);
          const committedFiles = git('show', '--name-only', '--format=', 'HEAD').trim().split(/\\r?\\n/).sort();
          assert.deepEqual(committedFiles, ['first.txt', bracketFile]);
          // keep-staged.txt is still staged and untouched
          const remaining = await readGitStatus(subdir);
          assert.equal(remaining.ok, true);
          if (remaining.ok) {
            assert.equal(remaining.entries.length, 1);
            assert.equal(remaining.entries[0].path, 'keep-staged.txt');
            assert.equal(remaining.entries[0].indexStatus, 'A');
          }

          // Commit remaining staged file (full selection) and verify clean repo rejects commit
          const cleanCommit = await commitGitChanges(subdir, ['keep-staged.txt'], 'chore: commit remaining');
          assert.equal(cleanCommit.ok, true);
          const emptyStatus = await readGitStatus(subdir);
          assert.equal(emptyStatus.ok, true);
          if (emptyStatus.ok) {
            assert.equal(emptyStatus.entries.length, 0);
            assert.equal(emptyStatus.insertions, 0);
            assert.equal(emptyStatus.deletions, 0);
          }
          assert.equal((await commitGitChanges(subdir, ['keep-staged.txt'], 'noop')).ok, false);

          // Pre-commit hook failure surfaces hook stderr and cleans up intent-to-add on untracked files
          git('config', 'core.hooksPath', '.git/hooks');
          await fsp.writeFile(path.join(repo, '.git', 'hooks', 'pre-commit'), '#!/bin/sh\\necho "blocked by hook" >&2\\nexit 1\\n', { mode: 0o755 });
          await fsp.writeFile(path.join(repo, 'hook-new.txt'), 'new\\n');
          await fsp.writeFile(path.join(repo, 'first.txt'), 'hook-mod\\n');
          const hookFail = await commitGitChanges(subdir, ['hook-new.txt'], 'should fail');
          assert.equal(hookFail.ok, false);
          if (!hookFail.ok) assert.match(hookFail.error, /blocked by hook/);
          const afterHookFail = await readGitStatus(subdir);
          assert.equal(afterHookFail.ok, true);
          if (afterHookFail.ok) {
            assert.equal(afterHookFail.entries.find((e) => e.path === 'hook-new.txt')?.status, 'untracked');
          }
          await fsp.unlink(path.join(repo, '.git', 'hooks', 'pre-commit'));
          await fsp.unlink(path.join(repo, 'hook-new.txt'));
          git('checkout', '--', 'first.txt');

          // Merge conflicts block commit
          git('switch', '-qc', 'side');
          await fsp.writeFile(path.join(repo, 'first.txt'), 'side change\\n');
          git('commit', '-qam', 'side');
          git('switch', '-q', 'main');
          await fsp.writeFile(path.join(repo, 'first.txt'), 'main change\\n');
          git('commit', '-qam', 'main');
          assert.throws(() => git('merge', 'side'));
          const conflictStatus = await readGitStatus(subdir);
          assert.equal(conflictStatus.ok, true);
          if (conflictStatus.ok) assert.equal(conflictStatus.hasConflicts, true);
          const blockedByConflict = await commitGitChanges(subdir, ['first.txt'], 'try commit');
          assert.equal(blockedByConflict.ok, false);
        });

        test('quota-service parses Antigravity usage groups and computes universal session metrics', () => {
          const now = Date.parse('2026-11-21T14:00:00Z');
          const raw = [
            'Gemini Models\\tWeekly Limit Remaining\\t75%\\t2026-11-28T10:03:45Z',
            'Gemini Models\\tFive Hour Limit Remaining\\t12%\\t2026-11-21T15:03:45Z',
            'Claude and GPT models\\tWeekly Limit Remaining\\t48%\\t2026-11-25T12:14:20Z',
            'Claude and GPT models\\tFive Hour Limit Remaining\\t100%\\t2026-11-21T18:58:52Z',
            'Gemini 4 Argon\\tGemini 4 Argon Weekly Limit\\t100%\\t2026-11-28T13:58:52Z',
          ].join('\\n');

          const neonOrch = parseAgyUsage(raw, 'Orchestrator (Neon)', now);
          assert.equal(neonOrch.group, 'Gemini Models');
          assert.equal(neonOrch.five.pct, 12);
          assert.equal(neonOrch.seven.pct, 75);

          const neon = parseAgyUsage(raw, 'Gemini 4 Neon (High)', now);
          assert.equal(neon.group, 'Gemini Models');
          assert.equal(neon.five.pct, 12);

          const claude = parseAgyUsage(raw, 'Claude Opus 5.5 (High)', now);
          assert.equal(claude.group, 'Claude and GPT models');
          assert.equal(claude.five.pct, 100);
          assert.equal(claude.seven.pct, 48);

          const gpt = parseAgyUsage(raw, 'GPT-OSS 120B (Medium)', now);
          assert.equal(gpt.group, 'Claude and GPT models');
          assert.equal(gpt.seven.pct, 48);

          const argon = parseAgyUsage(raw, 'Gemini 4 Argon (High)', now);
          assert.equal(argon.group, 'Gemini 4 Argon');
          assert.equal(argon.five.pct, -1);
          assert.equal(argon.seven.pct, 100);

          const argonOrch = parseAgyUsage(raw, 'Orchestrator (Argon)', now);
          assert.equal(argonOrch.group, 'Gemini 4 Argon');
          assert.equal(argonOrch.five.pct, -1);
          assert.equal(argonOrch.seven.pct, 100);

          // An expired snapshot does not establish the new window's balance.
          const expiredRaw = 'Gemini Models\\tFive Hour Limit Remaining\\t12%\\t2026-11-21T13:59:00Z';
          assert.equal(parseAgyUsage(expiredRaw, 'Orchestrator (Neon)', now).five.pct, -1);
          assert.equal(parseAgyUsage(raw, 'Auto', now).seven.pct, -1);

          // computeSessionUsage breakdown + zero preservation
          const full = computeSessionUsage({
            input: 335_000,
            output: 167_000,
            cacheRead: 32_100_000,
            cacheWrite: 0,
            lastCtxTokens: 292_617,
            ctxWindow: 475_000,
            costUsd: 0.24,
          });
          assert.equal(full.tokenInput, 335_000);
          assert.equal(full.tokenOutput, 167_000);
          assert.equal(full.tokenCache, 32_100_000);
          assert.equal(full.tokens, 32_602_000);
          assert.equal(full.cacheHitPercent, 99);
          assert.equal(full.ctxPercent, 62);
          assert.equal(full.ctxTokens, 292_617);
          assert.equal(full.ctxWindow, 475_000);
          assert.equal(full.costUsd, 0.24);

          const zeroCtx = computeSessionUsage({ input: 1000, output: 100, cacheRead: 0, ctxWindow: 1_000_000, ctxPercent: 0 });
          assert.equal(zeroCtx.ctxPercent, 0);
          assert.equal(zeroCtx.cacheHitPercent, 0);

          const agyUsage = computeSessionUsage({ input: 9_000, output: 2_500, cacheRead: 186_000, lastCtxTokens: 195_000 });
          assert.equal(agyUsage.ctxTokens, 195_000);
          assert.equal(agyUsage.ctxPercent, undefined);
          assert.equal(agyUsage.cacheHitPercent, 95);

          // inferAgyContextWindow maps known Antigravity models to public windows and keeps Auto/unknown undefined
          assert.equal(inferAgyContextWindow('gemini-4-neon-high'), 1_048_576);
          assert.equal(inferAgyContextWindow('Gemini 4 Carbon (Medium)'), 1_048_576);
          assert.equal(inferAgyContextWindow('Orchestrator (Neon)'), 1_048_576);
          assert.equal(inferAgyContextWindow('gemini-2.5-pro'), 1_048_576);
          assert.equal(inferAgyContextWindow('Claude Opus 5.5 (High)'), 200_000);
          assert.equal(inferAgyContextWindow('claude-sonnet-4-6-1m'), 1_000_000);
          assert.equal(inferAgyContextWindow('GPT-5 (High)'), 400_000);
          assert.equal(inferAgyContextWindow('GPT-4.1'), 1_000_000);
          assert.equal(inferAgyContextWindow('GPT-OSS 120B (Medium)'), 131_072);
          assert.equal(inferAgyContextWindow('Auto'), undefined);
          assert.equal(inferAgyContextWindow('unknown-custom-model'), undefined);

          const agyWithWindow = computeSessionUsage({
            input: 2_251,
            output: 323,
            cacheRead: 186_255,
            lastCtxTokens: 188_506,
            ctxWindow: inferAgyContextWindow('gemini-4-neon-high'),
          });
          assert.equal(agyWithWindow.ctxWindow, 1_048_576);
          assert.equal(agyWithWindow.ctxPercent, 18);

          // Alternate screen top/bottom key mappings for supported full-screen CLIs
          assert.deepEqual(altScrollKeysFor('claude'), { top: '\\x1b[1;5H', bottom: '\\x1b[1;5F' });
          assert.deepEqual(altScrollKeysFor('opencode'), { top: '\\x07', bottom: '\\x1b\\x07' });
          assert.equal(altScrollKeysFor('codex'), null);
          assert.equal(altScrollKeysFor('kimi'), null);
          assert.equal(altScrollKeysFor(undefined), null);
        });

        test('Codex quota keeps long turn context, reads partial appends and orders accounts by event time', async () => {
          const service = new QuotaService();
          const home = path.join(fixtureRoot, 'quota-long');
          const dir = path.join(home, 'sessions', '2026', '12', '26');
          await fsp.mkdir(dir, { recursive: true });
          const log = path.join(dir, 'a.jsonl');
          const other = path.join(dir, 'b.jsonl');
          const ctx = (effort) => JSON.stringify({ type: 'turn_context', payload: { model: 'astra', effort } });
          const event = (used, time) => JSON.stringify({ type: 'event_msg', timestamp: new Date(time).toISOString(), payload: {
            type: 'token_count', rate_limits: { limit_id: 'codex', primary: { window_minutes: 300, used_percent: used } },
            info: { total_token_usage: { input_tokens: 826291, cached_input_tokens: 771423, output_tokens: 2513, total_tokens: 828804 },
              last_token_usage: { input_tokens: 66418 }, model_context_window: 258400 },
          } });
          const nl = String.fromCharCode(10);
          const now = Date.now();
          await fsp.writeFile(log, [ctx('low'), ctx('high'), JSON.stringify({ text: '中'.repeat(500000) }), event(5, now), ''].join(nl));
          const read = async () => service.readCodexTaskUsage(log, await fsp.stat(log));
          const current = await read();
          assert.equal(current?.effort, 'high');
          assert.equal(current?.cacheHitPercent, 93);
          assert.equal(current?.tokenInput, 54868);
          assert.equal(current?.ctxPercent, 26);
          await fsp.appendFile(log, ctx('medium').slice(0, -3));
          assert.equal((await read())?.effort, 'high');
          await fsp.appendFile(log, ctx('medium').slice(-3) + nl);
          assert.equal((await read())?.effort, 'medium');
          await fsp.writeFile(other, event(72, now - 4000) + nl);
          await fsp.utimes(other, new Date(now + 2000), new Date(now + 2000));
          service.setAccounts([{ key: 'acct', cliId: 'codex', configDir: home }]);
          assert.equal((await service.refreshQuota('acct')).acct.fiveHourPercent, 95);
          await fsp.appendFile(log, event(8, now + 3000) + nl);
          assert.equal((await service.refreshQuota('acct')).acct.fiveHourPercent, 92);
          assert.equal((await read())?.effort, 'medium');
          for (let i = 0; i < 11; i++) {
            const extra = path.join(dir, 'extra-' + i + '.jsonl');
            await fsp.writeFile(extra, event(30, now - 8000) + nl);
            await fsp.utimes(extra, new Date(now + i + 6000), new Date(now + i + 6000));
          }
          assert.equal((await service.refreshQuota('acct')).acct.fiveHourPercent, 92, 'newer mtimes must not hide the latest rate event');
          const oldDir = path.join(dir, '..', '01');
          await fsp.mkdir(oldDir, { recursive: true });
          const resumed = path.join(oldDir, 'resumed.jsonl');
          await fsp.writeFile(resumed, ctx('high') + nl + event(17, now + 20000) + nl);
          await service.readCodexTaskUsage(resumed, await fsp.stat(resumed), home);
          assert.equal((await service.refreshQuota('acct')).acct.fiveHourPercent, 83, 'include the active session from a different day');
          const otherHome = path.join(fixtureRoot, 'quota-other');
          await fsp.mkdir(path.join(otherHome, 'sessions'), { recursive: true });
          service.setAccounts([{ key: 'acct', cliId: 'codex', configDir: otherHome }]);
          assert.equal((await service.refreshQuota('acct')).acct.fiveHourPercent, -1, 'a changed account must not inherit the pinned session');
          service.setAccounts([{ key: 'acct', cliId: 'codex', configDir: home }]);
          await fsp.writeFile(log, 'broken' + nl);
          assert.equal((await read())?.effort, undefined);
        });

        test('quota account isolation discards late results, removals and same-key directory changes for all account CLIs', async () => {
          for (const [cliId, method] of [['codex', 'fetchCodexQuota'], ['claude', 'fetchClaudeQuota'], ['kimi', 'fetchKimiQuota'], ['grok', 'fetchGrokQuota']]) {
            const service = new QuotaService();
            const entry = (name) => ({ key: 'acct', cliId, configDir: path.join(fixtureRoot, name) });
            let release;
            const pending = new Promise(resolve => { release = resolve; });
            let count = 0;
            service[method] = async () => ++count === 1 ? pending : { cliId, model: 'B', fiveHourPercent: 32 };
            service.setAccounts([entry('A')]);
            const first = service.refreshQuota('acct');
            service.setAccounts([entry('B')]);
            assert.equal(service.getQuota('acct'), undefined);
            await service.refreshQuota('acct');
            release({ cliId, model: 'A', fiveHourPercent: 96 });
            await first;
            assert.equal(service.getQuota('acct')?.model, 'B');
            assert.equal(service.getQuota('acct')?.fiveHourPercent, 32);
            service.setAccounts([entry('C')]);
            assert.equal(service.getQuota('acct'), undefined);
            await service.refreshQuota('acct');
            service.setAccounts([]);
            assert.equal(service.getQuota('acct'), undefined);
            assert.equal(service.getQuota('missing'), undefined);
          }
        });

        test('Claude quota and dashboard deduplicate the same valid records and isolate transcripts', async () => {
          const service = new QuotaService();
          const file = path.join(fixtureRoot, 'claude-usage.jsonl');
          const message = (id, model, output) => JSON.stringify({ type: 'assistant', timestamp: new Date().toISOString(),
            message: { id, model, usage: { input_tokens: 20, output_tokens: output, cache_read_input_tokens: 60, cache_creation_input_tokens: 20 } } });
          const nl = String.fromCharCode(10);
          await fsp.writeFile(file, [message('x', 'opus', 2), message('x', 'opus', 9), message('y', '<synthetic>', 999), ''].join(nl));
          const usage = await service.readClaudeSessionTokens(file);
          const stats = await parseClaude(file);
          assert.equal(stats.entries.length, 1);
          assert.equal(usage.tokens, 109);
          assert.equal(usage.tokenOutput, stats.entries[0].output);
          assert.equal(usage.cacheHitPercent, 60);
          const next = path.join(fixtureRoot, 'claude-usage-next.jsonl');
          await fsp.writeFile(next, message('x', 'sonnet', 3) + nl);
          assert.equal((await service.readClaudeSessionTokens(next)).tokens, 103);
          assert.equal((await service.readClaudeSessionTokens(file)).tokens, 109);
        });

        test('quota selection keeps CLI and account boundaries on task switches', async () => {
          const quotas = { one: { cliId: 'codex', effort: 'low', model: 'astra', fiveHourPercent: 95 },
            two: { cliId: 'codex', effort: 'medium', model: 'astra', fiveHourPercent: 32 } };
          const task = { groupId: 'codex', status: 'running', accountId: 'one' };
          const summary = { usage: { model: 'astra', effort: 'high' }, usageScope: 'task' };
          assert.equal(taskQuotaOf(task, { id: 'codex' }, quotas, summary).effort, 'high');
          assert.equal(taskModelOf(task, { id: 'codex' }, quotas, summary).effort, 'high');
          assert.equal(taskQuotaOf({ ...task, accountId: 'two' }, { id: 'codex' }, quotas).fiveHourPercent, 32);
          assert.equal(taskQuotaOf(task, { id: 'claude' }, quotas), undefined);
          assert.equal(taskQuotaOf({ ...task, accountId: 'gone' }, { id: 'codex' }, quotas, summary), undefined);
          const service = new QuotaService();
          let release;
          service.fetchOpenCodeQuota = () => new Promise(resolve => { release = resolve; });
          const first = service.refreshQuota('opencode');
          service.fetchOpenCodeQuota = async () => ({ cliId: 'opencode', model: 'new' });
          await service.refreshQuota('opencode');
          release({ cliId: 'opencode', model: 'old' });
          await first;
          assert.equal(service.getQuota('opencode').model, 'new');
        });

        test('Codex quota uses window duration and keeps missing or expired balances unknown', () => {
          const now = Date.parse('2026-11-21T14:00:00Z');
          const future = now / 1000 + 3600;
          const data = readCodexRateWindows({
            primary: { window_minutes: 10_080, used_percent: 61, resets_at: future },
            secondary: { window_minutes: 300, used_percent: 7, resets_at: future },
          }, now);
          assert.equal(data.fiveHourPercent, 93);
          assert.equal(data.sevenDayPercent, 39);
          assert.equal(data.fiveHourResetsIn, '1h 0m');
          assert.equal(data.fiveHourResetAt, future * 1000);
          assert.equal(data.sevenDayResetAt, future * 1000);
          assert.equal(readCodexRateWindows({ primary: { used_percent: 12 } }, now).fiveHourPercent, -1);
          const expired = readCodexRateWindows({ secondary: { window_minutes: 300, used_percent: 12, resets_at: now / 1000 } }, now);
          assert.equal(expired.fiveHourPercent, -1);
          assert.equal(expired.fiveHourResetAt, undefined);
          assert.equal(readCodexRateWindows({ primary: { window_minutes: 300, used_percent: 0 } }, now).fiveHourPercent, 100);
        });

        test('model-pricing, parseAgyUsageGroups and buildDashboardStats aggregate multi-day metrics accurately', () => {
          // Public API pricing vs internal/unpriced models
          const sonnetCost = estimateModelCostUsd('Sonnet 4.6', { input: 1_000_000, output: 100_000, cacheRead: 2_000_000, cacheWrite: 0 });
          assert.ok(sonnetCost !== null && Math.abs(sonnetCost - (3 + 1.5 + 0.6)) < 1e-6);
          const codexCost = estimateModelCostUsd('gpt-5.3-codex', { input: 1_000_000, output: 1_000_000, cacheRead: 0, cacheWrite: 0 });
          assert.ok(codexCost !== null && Math.abs(codexCost - 17.5) < 1e-6);
          assert.equal(estimateModelCostUsd('Orchestrator (Neon)', { input: 1000, output: 100, cacheRead: 0, cacheWrite: 0 }), null);
          assert.equal(estimateModelCostUsd('Gemini 4 Argon', { input: 1000, output: 100, cacheRead: 0, cacheWrite: 0 }), null);
          assert.equal(estimateModelCostUsd('codex-auto-review', { input: 1000, output: 100, cacheRead: 0, cacheWrite: 0 }), null);

          // parseAgyUsageGroups extracts every group in order and handles expired reset windows
          const now = Date.parse('2026-11-21T14:00:00Z');
          const rawGroups = [
            'Gemini Models\\tFive Hour Limit Remaining\\t83%\\t2026-11-21T18:30:00Z',
            'Gemini Models\\tWeekly Limit Remaining\\t67%\\t2026-11-28T08:30:00Z',
            'Claude and GPT models\\tFive Hour Limit Remaining\\t10%\\t2026-11-21T13:59:00Z',
            'Claude and GPT models\\tWeekly Limit Remaining\\t48%\\t2026-11-25T12:14:20Z',
            'Gemini 4 Argon\\tGemini 4 Argon Weekly Limit\\t100%\\t2026-11-28T13:58:52Z',
          ].join('\\n');
          const groups = parseAgyUsageGroups(rawGroups, now);
          assert.deepEqual(groups.map((g) => g.group), ['Gemini Models', 'Claude and GPT models', 'Gemini 4 Argon']);
          assert.equal(groups[0].five.pct, 83);
          assert.equal(groups[1].five.pct, -1);
          assert.equal(groups[1].seven.pct, 48);
          assert.equal(groups[2].five.pct, -1);
          assert.equal(groups[2].seven.pct, 100);

          // buildDashboardStats deduplicates by entry.key, normalizes project paths, and separates unpriced models
          const day1 = new Date(2026, 10, 20, 10, 0, 0).getTime();
          const day2 = new Date(2026, 10, 21, 10, 0, 0).getTime();
          const stats = buildDashboardStats([
            {
              cliId: 'claude',
              accountId: 'default',
              accountName: '默认账号',
              cwd: 'D:\\\\GitHub\\\\OneAI',
              fallbackModel: '',
              entries: [
                { key: 'dup-1', ts: day1, model: 'Sonnet 4.6', input: 100_000, output: 10_000, cacheRead: 200_000, cacheWrite: 0 },
                { key: 'dup-1', ts: day1, model: 'Sonnet 4.6', input: 100_000, output: 10_000, cacheRead: 200_000, cacheWrite: 0 },
                { key: 'msg-2', ts: day2, model: 'Sonnet 4.6', input: 50_000, output: 5_000, cacheRead: 100_000, cacheWrite: 0 },
              ],
            },
            {
              cliId: 'agy',
              accountId: 'default',
              accountName: '默认账号',
              cwd: undefined,
              fallbackModel: 'Orchestrator',
              entries: [
                { ts: day2, model: 'Orchestrator', input: 25_000, output: 410, cacheRead: 0, cacheWrite: 0 },
              ],
            },
            {
              cliId: 'codex',
              accountId: 'default',
              accountName: '默认账号',
              cwd: 'd:/github/oneai/',
              fallbackModel: '',
              entries: [
                { ts: day2, model: 'custom-unlisted', input: 1000, output: 200, cacheRead: 0, cacheWrite: 0 },
              ],
            },
          ], day2);
          assert.equal(stats.sessions.length, 3);
          assert.equal(stats.projects.length, 1);
          assert.equal(stats.projects[0].name, 'OneAI');
          assert.equal(stats.earliestDate, '2026-11-20');
          assert.equal(stats.records.length, 4);
          const claudeDay1 = stats.records.find((r) => r.date === '2026-11-20' && r.model === 'Sonnet 4.6');
          assert.ok(claudeDay1 && claudeDay1.requests === 1 && claudeDay1.input === 100_000 && claudeDay1.costPriced);
          const agyRec = stats.records.find((r) => r.model === 'Orchestrator');
          assert.ok(agyRec && !agyRec.costPriced && agyRec.costUsd === 0);
          const unpricedRec = stats.records.find((r) => r.model === 'custom-unlisted');
          assert.ok(unpricedRec && !unpricedRec.costPriced && unpricedRec.costUsd === 0);
        });

        test('Dashboard deduplicates Codex copies and prices requests individually', () => {
          const now = new Date(2026, 10, 23, 12).getTime();
          const entry = { ts: now, model: 'gpt-5.4', input: 1_000_000, output: 0, cacheRead: 0, cacheWrite: 0 };
          const account = { accountId: 'default', accountName: 'Default', fallbackModel: '' };
          const codex = { ...account, cliId: 'codex' as const, sessionId: 'shared-id', entries: [entry] };
          const unknown = { ...entry, model: 'custom-unlisted' };
          const stats = buildDashboardStats([
            codex,
            { ...codex, entries: [entry, { ...entry, ts: now - 1000 }] },
            { ...codex, accountId: 'other' },
            { ...account, cliId: 'claude', entries: [
              entry, { ...entry, ts: now - 1000 },
              unknown, { ...unknown, ts: now - 2000 },
            ] },
          ], now);
          assert.equal(stats.sessions.filter((s) => s.cliId === 'codex').length, 2);
          assert.equal(stats.records[0].requests, 2);
          const claude = computeDashboardView(stats, { range: 'today', cliId: 'claude', projectKey: 'all', accountKey: 'all' }, now);
          assert.equal(claude.estimatedCostUsd, 5);
          assert.equal(claude.priceCoveragePct, 50);
        });

        test('Dashboard scopes coverage to matching records and keeps the full monthly trend', () => {
          const now = new Date(2026, 10, 23, 12).getTime();
          const entry = { ts: now, model: 'model-a', input: 10, output: 0, cacheRead: 0, cacheWrite: 0 };
          const account = { accountId: 'default', accountName: 'Default', fallbackModel: '' };
          const stats = buildDashboardStats([
            { ...account, cliId: 'claude', entries: [{ ...entry, ts: new Date(2020, 0, 1, 12).getTime() }] },
            { ...account, cliId: 'codex', entries: [
              entry,
              { ...entry, ts: new Date(2026, 10, 15, 12).getTime() },
              { ...entry, model: 'model-b', input: 20 },
            ] },
          ], now);
          const filter = { range: 'all' as const, cliId: 'all' as const, accountKey: 'all', projectKey: 'all' };
          const all = computeDashboardView(stats, filter, now);
          assert.equal(all.trend.buckets.at(-1)?.key, '2026-11');
          assert.equal(all.trend.buckets.reduce((sum, b) => sum + b.tokens, 0), all.totalTokens);
          const model = all.breakdowns.model.find((m) => m.key === 'codex:model-a');
          assert.ok(model?.filterPatch);
          const modelView = computeDashboardView(stats, { ...filter, ...model.filterPatch }, now);
          assert.equal(modelView.totalTokens, 20);
          assert.equal(modelView.modelRows.length, 1);
          assert.equal(modelView.heatmap.weeks.flat().find((cell) => cell.date === '2026-11-14')?.status, 'missing');
          const week = computeDashboardView(stats, { ...filter, range: '7d', cliId: 'codex' }, now);
          assert.equal(week.comparison.prevTokens, 10);
          assert.equal(week.comparison.deltaPct, null);
        });

        test('Dashboard compares like-for-like periods, groups models by id, flags partial months and reconciles filters', () => {
          // 2026-11-23 18:00：今天已过去 75%
          const now = new Date(2026, 10, 23, 18).getTime();
          const at = (m, d) => new Date(2026, m, d, 12).getTime();
          const entry = (ts, model, input) => ({ ts, model, input, output: 0, cacheRead: 0, cacheWrite: 0 });
          const stats = buildDashboardStats([
            { cliId: 'claude', accountId: 'default', accountName: 'Default', fallbackModel: '', cwd: 'd:/work/alpha', entries: [
              entry(at(10, 1), 'model-a', 1000),             // 上一周期中段（7d 区间：11-10..11-16 之外，30d 之内）
              entry(at(10, 16), 'model-a', 400),             // 7d 上一周期的最后一天，应按 75% 折算
              entry(at(10, 13), 'model-a', 100),             // 7d 上一周期中间的一天，全额计入
              entry(at(10, 20), 'claude-x-20260101', 50),    // 两个不同 id……
              entry(at(10, 21), 'claude-x-20260301', 70),    // ……显示名可能相同，明细按 id 分开
              entry(now - 3600_000, 'model-a', 300),         // 今天
            ] },
            { cliId: 'codex', accountId: 'work', accountName: 'Work', fallbackModel: '', cwd: 'd:/work/beta', entries: [
              entry(at(10, 22), 'gpt-y', 10),
            ] },
          ], now);
          const base = { range: '7d', cliId: 'claude', projectKey: 'all', accountKey: 'all' };
          const week = computeDashboardView(stats, base, now);
          assert.equal(week.comparison.prevTokens, 100 + 400 * 0.75, 'the last previous day is scaled to how much of today has passed');
          const today = computeDashboardView(stats, { ...base, range: 'today' }, now);
          assert.equal(today.comparison.comparable, false);
          assert.equal(today.comparison.reason, 'partial-day', 'today is never compared with a whole yesterday');
          assert.deepEqual(week.modelRows.map((row) => [row.model, row.tokens]).sort(),
            [['claude-x-20260101', 50], ['claude-x-20260301', 70], ['model-a', 300]],
            'model details are grouped by model id, the same key as the Top 5');

          const overview = computeDashboardView(stats, { ...base, range: 'overview', cliId: 'all' }, now);
          assert.equal(overview.trend.buckets[0].key, '2025-11');
          assert.equal(overview.trend.buckets[0].partial, true, 'the first month of a rolling year is only partly covered');
          assert.equal(overview.trend.buckets.filter((b) => b.partial).length, 1);
          const all = computeDashboardView(stats, { ...base, range: 'all', cliId: 'all' }, now);
          assert.ok(all.trend.buckets.every((b) => !b.partial), 'the all-time range starts where data starts, so nothing is flagged');

          const alphaKey = stats.sessions.find((s) => s.cliId === 'claude').project;
          const facets = dashboardFilterOptions(stats, { ...base, range: 'all' });
          assert.deepEqual([...facets.accountKeys], ['claude:default'], 'account choices follow the selected agent');
          assert.deepEqual([...facets.projectKeys], [alphaKey], 'project choices follow the selected agent');
          const prev = { range: 'all', cliId: 'all', projectKey: alphaKey, accountKey: 'claude:default', modelKey: 'claude:model-a' };
          const switched = reconcileDashboardFilter(stats, prev, { ...prev, cliId: 'codex' });
          assert.deepEqual([switched.cliId, switched.projectKey, switched.accountKey, switched.modelKey], ['codex', 'all', 'all', undefined],
            'choosing another agent drops the project, account and model that cannot match it');
          const kept = reconcileDashboardFilter(stats, prev, { ...prev, cliId: 'claude' });
          assert.deepEqual([kept.projectKey, kept.accountKey, kept.modelKey], [alphaKey, 'claude:default', 'claude:model-a'], 'compatible filters are kept');
          const picked = reconcileDashboardFilter(stats, { ...prev, accountKey: 'all', projectKey: 'all', modelKey: undefined, cliId: 'claude' },
            { ...prev, accountKey: 'codex:work', projectKey: 'all', modelKey: undefined, cliId: 'claude' });
          assert.equal(picked.accountKey, 'codex:work', 'the condition just chosen always wins');
          assert.equal(reconcileDashboardFilter(null, prev, { ...prev, cliId: 'codex' }).projectKey, alphaKey, 'without stats nothing is reconciled');
        });

        test('Updater compares semver, normalizes release notes, builds release URLs and gates auto-update', () => {
          assert.equal(compareSemver('2.2.8', '2.2.7'), 1);
          assert.equal(compareSemver('v2.3.0', '2.2.99'), 1);
          assert.equal(compareSemver('2.2.7', 'v2.2.7'), 0);
          assert.equal(compareSemver('2.2.7', '2.2.8'), -1);
          assert.equal(compareSemver('2.2.8', '2.2.8-beta.1'), 1);
          assert.equal(compareSemver('2.2.8-beta.2', '2.2.8-beta.1'), 1);
          assert.equal(compareSemver('invalid', '2.2.7'), 0);

          assert.equal(buildReleaseUrl('2.2.8'), 'https://github.com/Qingxuan365/oneAI/releases/tag/v2.2.8');
          assert.equal(buildReleaseUrl('v2.2.8'), 'https://github.com/Qingxuan365/oneAI/releases/tag/v2.2.8');
          assert.equal(buildReleaseUrl(), 'https://github.com/Qingxuan365/oneAI/releases');
          assert.equal(extractVersionFromReleaseUrl('https://github.com/Qingxuan365/oneAI/releases/tag/v2.2.8'), '2.2.8');
          assert.equal(extractVersionFromReleaseUrl('https://github.com/Qingxuan365/oneAI/releases'), null);

          assert.equal(normalizeReleaseNotes('<p>Hello &amp; <b>world</b></p><ul><li>Fix 1</li><li>Fix 2</li></ul>'), 'Hello & world\\n- Fix 1\\n- Fix 2');
          assert.equal(normalizeReleaseNotes([{ version: '2.2.8', note: 'Added updater' }]), 'v2.2.8\\nAdded updater');
          assert.equal(normalizeReleaseNotes(null), '');
          const trilingual = '## 简体中文\\n- 简体条目\\n\\n## 繁體中文\\n- 繁體條目\\n\\n## English\\n- English item';
          assert.equal(selectLocalizedReleaseNotes(trilingual, 'zh-CN'), '- 简体条目');
          assert.equal(selectLocalizedReleaseNotes(trilingual, 'zh-TW'), '- 繁體條目');
          assert.equal(selectLocalizedReleaseNotes(trilingual, 'en'), '- English item');
          const bilingual = '## 更新内容\\n- 中文条目\\n\\n## What\\'s New\\n- English item';
          assert.equal(selectLocalizedReleaseNotes(bilingual, 'zh-CN'), '- 中文条目');
          assert.equal(selectLocalizedReleaseNotes(bilingual, 'zh-TW'), '- 中文条目');
          assert.equal(selectLocalizedReleaseNotes(bilingual, 'en'), '- English item');
          assert.equal(selectLocalizedReleaseNotes('- Single language note', 'zh-CN'), '- Single language note');

          assert.equal(canUseAutoUpdater({ isPackaged: true, appUpdateYmlExists: true }), true);
          assert.equal(canUseAutoUpdater({ isPackaged: false, appUpdateYmlExists: true }), false);
          assert.equal(canUseAutoUpdater({ isPackaged: true, portableDir: 'D:/portable', appUpdateYmlExists: true }), false);
          assert.equal(canUseAutoUpdater({ isPackaged: true, appUpdateYmlExists: false }), false);
        });

        test('CLI installer validates known-clis manifest, queues installable IDs, cleans logs and merges PATH', () => {
          const known = listKnownClis();
          const featured = known
            .filter((cli) => Boolean(cli.installer?.powershellCommand))
            .sort((a, b) => a.installer!.featuredOrder - b.installer!.featuredOrder);
          assert.deepEqual(
            featured.map((cli) => cli.id),
            ['claude', 'codex', 'agy', 'kimi', 'grok', 'qoder', 'mcode'],
          );
          const validInstallerCmd = (cmd: string) =>
            /^irm ['"]?https:\\/\\/[^'"]+['"]? \\| iex$/.test(cmd)
            || /^npm install -g [@a-z0-9\\/_.-]+$/i.test(cmd)
            || /^winget install --id [A-Za-z0-9._-]+ -e --accept-package-agreements --accept-source-agreements$/.test(cmd);
          for (const cli of featured) {
            assert.equal(validInstallerCmd(cli.installer!.powershellCommand), true, 'valid installer command for ' + cli.id);
            assert.equal(cli.installer!.docsUrl.startsWith('https://'), true);
          }
          assert.equal(featured.find((cli) => cli.id === 'claude')?.installer?.requiresGit, true);
          assert.equal(featured.find((cli) => cli.id === 'kimi')?.installer?.requiresGit, true);
          assert.equal(known.find((cli) => cli.id === 'opencode')?.manualInstallDocsUrl, 'https://opencode.ai/docs/');

          // Node.js version parsing and minimum version comparison
          assert.equal(parseNodeVersion('v22.19.0\\n'), '22.19.0');
          assert.equal(parseNodeVersion('20.11.1'), '20.11.1');
          assert.equal(parseNodeVersion('not-a-version'), undefined);
          assert.equal(isNodeVersionAtLeast('22.19.0', '22.19.0'), true);
          assert.equal(isNodeVersionAtLeast('22.20.1', '22.19.0'), true);
          assert.equal(isNodeVersionAtLeast('23.0.0', '22.19.0'), true);
          assert.equal(isNodeVersionAtLeast('22.18.9', '22.19.0'), false);
          assert.equal(isNodeVersionAtLeast('20.18.0', '22.19.0'), false);
          assert.equal(isNodeVersionAtLeast(undefined, '22.19.0'), false);

          // Preserves request order, deduplicates, and rejects unknown or non-installable IDs
          const selected = selectInstallableClis(['kimi', 'aider', 'claude', 'opencode', 'mcode', 'qoder', 'zcode', 'kimi', 'not-a-cli', 42, null]);
          assert.deepEqual(selected.map((cli) => cli.id), ['kimi', 'claude', 'mcode', 'qoder']);
          assert.deepEqual(selectInstallableClis('claude'), []);

          // Strips CSI and OSC sequences and normalizes carriage returns
          assert.equal(
            cleanInstallLogChunk('\\x1b]0;Installing\\x07\\x1b[32mDone\\x1b[0m\\r\\nline2\\rline3'),
            'Done\\nline2\\nline3',
          );

          // Windows PATH merge prefers fresh registry entries, strips trailing slashes/quotes and deduplicates case-insensitively
          const mergedWin = mergePathStrings(
            'C:\\\\Users\\\\dev\\\\bin;D:\\\\OldTool\\\\',
            ['"C:\\\\Users\\\\dev\\\\bin\\\\";C:\\\\Users\\\\dev\\\\.local\\\\bin;'],
            'win32',
          );
          assert.equal(mergedWin, 'C:\\\\Users\\\\dev\\\\bin\\\\;C:\\\\Users\\\\dev\\\\.local\\\\bin;D:\\\\OldTool\\\\');

          // POSIX PATH merge stays case-sensitive
          assert.equal(
            mergePathStrings('/usr/bin:/Custom/Bin', ['/usr/local/bin:/custom/bin:/usr/bin/'], 'linux'),
            '/usr/local/bin:/custom/bin:/usr/bin/:/Custom/Bin',
          );
        });

        test('CLI prerequisites plan winget installs for missing Git, missing or outdated Node.js, only on Windows', () => {
          const kimi = { name: 'Kimi Code', installer: { requiresGit: true } };
          const pi = { name: 'Pi', installer: { requiresNode: true, minNodeVersion: '22.19.0' } };
          const node20 = { name: 'Node 20 CLI', installer: { requiresNode: true, minNodeVersion: '20.0.0' } };
          const plain = { name: 'Plain', installer: {} };
          const bare = { hasGit: false, hasNode: false, platform: 'win32' };
          assert.deepEqual(planCliPrerequisites([kimi, pi, node20], bare), [
            { id: 'git', neededBy: ['Kimi Code'], outdated: false },
            { id: 'node', neededBy: ['Pi', 'Node 20 CLI'], outdated: false, minVersion: '22.19.0' },
          ]);
          // 已满足、或所选 CLI 不需要依赖时不安装
          assert.deepEqual(planCliPrerequisites([kimi, pi], { hasGit: true, hasNode: true, nodeVersion: '22.20.0', platform: 'win32' }), []);
          assert.deepEqual(planCliPrerequisites([plain], bare), []);
          // 版本过低时只点名版本不够的 CLI
          assert.deepEqual(planCliPrerequisites([pi, node20], { hasGit: true, hasNode: true, nodeVersion: 'v20.18.0', platform: 'win32' }), [
            { id: 'node', neededBy: ['Pi'], outdated: true, minVersion: '22.19.0' },
          ]);
          // 非 Windows、或环境未知时不自动安装
          assert.deepEqual(planCliPrerequisites([kimi, pi], { ...bare, platform: 'darwin' }), []);
          assert.deepEqual(planCliPrerequisites([kimi, pi], null), []);
          for (const prereq of Object.values(CLI_PREREQUISITES)) {
            assert.equal(prereq.command, 'winget install --id ' + prereq.wingetId + ' -e --source winget --silent --accept-package-agreements --accept-source-agreements');
          }
        });

        test('install source probes the official host and falls back to the npm mirror only when needed', async () => {
          // 官方地址优先取登记值，否则取安装命令里的第一个 https 地址
          assert.equal(officialProbeUrlOf({ powershellCommand: 'irm https://a.test/x.ps1 | iex' }), 'https://a.test/x.ps1');
          assert.equal(officialProbeUrlOf({ powershellCommand: 'npm install -g p', probeUrl: 'https://b.test/p/latest' }), 'https://b.test/p/latest');
          assert.equal(officialProbeUrlOf({ powershellCommand: 'npm install -g p' }), null);
          assert.equal(hostOfUrl('https://a.test/x.ps1'), 'a.test');
          assert.equal(hostOfUrl('not a url'), 'not a url');
          assert.equal(npmMirrorUrlOf('@openai/codex'), 'https://registry.npmmirror.com/@openai%2Fcodex/latest');
          assert.equal(
            npmMirrorCommandOf('@openai/codex'),
            'npm install -g @openai/codex --registry=https://registry.npmmirror.com --no-fund --no-audit',
          );

          const codexInstaller = { powershellCommand: 'irm https://chatgpt.com/codex/install.ps1', npmMirrorPackage: '@openai/codex' };
          const probe = (official, mirror) => ({ cliId: 'codex', url: 'https://chatgpt.com/codex/install.ps1', host: 'chatgpt.com', official, mirror });
          // 官方可达、未登记镜像包、镜像也不可达时都保持官方脚本
          assert.equal(chooseInstallSource(codexInstaller, undefined).source, 'official');
          assert.equal(chooseInstallSource(codexInstaller, probe(true, true)).source, 'official');
          assert.equal(chooseInstallSource(codexInstaller, probe(false, false)).source, 'official');
          assert.equal(chooseInstallSource({ powershellCommand: 'irm https://k.test' }, probe(false, true)).source, 'official');
          // 只有官方不可达 + 镜像可达才切换，并要求 Node.js
          assert.deepEqual(chooseInstallSource(codexInstaller, probe(false, true)), {
            source: 'mirror',
            command: npmMirrorCommandOf('@openai/codex'),
            requiresNode: true,
          });

          const known = [
            { id: 'codex', name: 'Codex', command: 'codex', installer: codexInstaller },
            { id: 'kimi', name: 'Kimi Code', command: 'kimi', installer: { powershellCommand: 'irm https://code.kimi.com/i.ps1' } },
          ];
          const prepared = prepareInstallClis(known, { checkedAt: 1, probes: [probe(false, true)] });
          assert.deepEqual(prepared.map((cli) => [cli.id, cli.source]), [['codex', 'mirror'], ['kimi', 'official']]);
          assert.equal(prepared[0].installer.requiresNode, true);
          assert.equal(prepared[1].installer.requiresNode, undefined);
          // 没有预检报告时保持官方安装，不因为网络抖动误装 Node.js
          assert.deepEqual(prepareInstallClis(known, null).map((cli) => cli.source), ['official', 'official']);

          // 登记清单必须能预检，镜像包只登记受支持的 Windows 安装包
          const installers = listKnownClis().filter((cli) => cli.installer);
          for (const cli of installers) assert.ok(cli.installer!.probeUrl?.startsWith('https://'), cli.id + ' has a probe URL');
          assert.deepEqual(
            installers.filter((cli) => cli.installer!.npmMirrorPackage).map((cli) => cli.id).sort(),
            ['claude', 'codex'],
          );

          // 网络不可用时探测返回不可达而不是抛错（测试环境的 net.fetch 会直接失败）
          const report = await probeCliInstallSources([{ id: 'codex', installer: codexInstaller }]);
          assert.equal(report.probes.length, 1);
          assert.equal(report.probes[0].official, false);
          assert.equal(report.probes[0].mirror, false);
          assert.ok(report.probes[0].error);
        });

        test('installBatch uses the npm mirror with Node.js when the official source is down, and official scripts otherwise', async () => {
          const runInstall = async (probeResult) => {
            const ran = [];
            const events = [];
            let nodeInstalled = false;
            const service = new CliInstallerService({
              runCommand: async (id, command) => {
                ran.push([id, command]);
                if (id === 'node') nodeInstalled = true;
                return { ok: true, exitCode: 0 };
              },
              detectInstalledIds: async () => new Set(ran.filter(([id]) => id !== 'node').map(([id]) => id)),
              refreshPath: async () => {},
              environment: async () => ({
                hasGit: true,
                hasNode: nodeInstalled,
                ...(nodeInstalled ? { nodeVersion: '22.19.0' } : {}),
                platform: 'win32',
              }),
              probe: async () => ({ checkedAt: 1, probes: probeResult }),
            });
            service.setWindowGetter(() => ({ isDestroyed: () => false, webContents: { send: (_channel, event) => events.push(event) } }));
            const result = await service.installBatch(['codex']);
            return { ran, events, result };
          };

          // 官方源不可达：先装 Node.js，再用镜像安装 Codex，并向前端说明安装方式
          const mirrored = await runInstall([
            { cliId: 'codex', url: 'https://chatgpt.com/codex/install.ps1', host: 'chatgpt.com', official: false, mirror: true },
          ]);
          assert.equal(mirrored.result.ok, true);
          assert.deepEqual(mirrored.ran.map(([id]) => id), ['node', 'codex']);
          assert.match(mirrored.ran[1][1], /registry\\.npmmirror\\.com/);
          assert.ok(mirrored.events.some((event) => event.type === 'source' && event.cliId === 'codex' && event.source === 'mirror'));
          assert.ok(mirrored.events.some((event) => event.type === 'log' && /npm 镜像/.test(event.chunk)));

          // 官方源可达：保持官方脚本，不额外安装 Node.js
          const official = await runInstall([
            { cliId: 'codex', url: 'https://chatgpt.com/codex/install.ps1', host: 'chatgpt.com', official: true, mirror: true },
          ]);
          assert.deepEqual(official.ran.map(([id]) => id), ['codex']);
          assert.match(official.ran[0][1], /chatgpt\\.com/);
          assert.ok(official.events.some((event) => event.type === 'source' && event.source === 'official'));
        });

        test('install timeouts allow slow large downloads while still detecting a stalled installer', () => {
          // Codex 安装包约 188 MB：十分钟一刀切会误杀，改为总时长 30 分钟 + 连续无输出 10 分钟
          assert.equal(INSTALL_TIMEOUT_MS, 30 * 60 * 1000);
          assert.equal(INSTALL_STALL_TIMEOUT_MS, 10 * 60 * 1000);
          assert.ok(INSTALL_STALL_TIMEOUT_MS < INSTALL_TIMEOUT_MS);
        });

        test('install queue skips CLIs whose prerequisite failed while unrelated CLIs keep installing', async () => {
          const plans = [
            { id: 'git', neededBy: ['Kimi Code'], outdated: false },
            { id: 'node', neededBy: ['Pi'], outdated: false, minVersion: '22.19.0' },
          ];
          const nodeDetected = { value: false };
          const queue = buildInstallQueue(
            [
              { id: 'kimi', name: 'Kimi Code', installer: { powershellCommand: 'install kimi' } },
              { id: 'pi', name: 'Pi', installer: { powershellCommand: 'install pi' } },
              { id: 'codex', name: 'Codex', installer: { powershellCommand: 'install codex' } },
            ],
            plans,
            (plan) => async () => (plan.id === 'node' ? nodeDetected.value : true),
          );
          assert.deepEqual(queue.map((item) => [item.id, item.needs ?? []]), [['git', []], ['node', []], ['kimi', ['git']], ['pi', ['node']], ['codex', []]]);

          const ran = [];
          const events = [];
          const run = async (outcomes) => {
            ran.length = 0;
            events.length = 0;
            const service = new CliInstallerService({
              runCommand: async (id) => { ran.push(id); return outcomes[id] ?? { ok: true, exitCode: 0 }; },
              detectInstalledIds: async () => new Set(ran.filter((id) => id !== 'git' && id !== 'node')),
              refreshPath: async () => {},
            });
            service.setWindowGetter(() => ({ isDestroyed: () => false, webContents: { send: (_channel, event) => events.push(event) } }));
            return service.runQueue(queue, { skipInstalled: true });
          };

          // Node.js 安装失败：Pi 被跳过并说明原因，Git、Kimi Code、Codex 照常安装
          let result = await run({ node: { ok: false, exitCode: 1 } });
          assert.deepEqual(ran, ['git', 'node', 'kimi', 'codex']);
          assert.equal(result.results.pi.ok, false);
          assert.match(result.results.pi.error, /Node\.js/);
          assert.equal(result.results.codex.ok, true);
          assert.ok(events.some((e) => e.type === 'status' && e.cliId === 'pi' && e.status === 'error'));

          // winget 返回成功但仍检测不到可用的 Node.js：依赖记为失败，Pi 同样跳过
          result = await run({});
          assert.deepEqual(ran, ['git', 'node', 'kimi', 'codex']);
          assert.equal(result.results.node.ok, false);
          assert.equal(result.results.pi.ok, false);

          // 依赖装好后 Pi 正常安装
          nodeDetected.value = true;
          result = await run({});
          assert.deepEqual(ran, ['git', 'node', 'kimi', 'pi', 'codex']);
          assert.equal(result.results.pi.ok, true);
        });
        test('CLI install fails when the script succeeds but its command is missing', async () => {
          const service = new CliInstallerService({
            runCommand: async () => ({ ok: true, exitCode: 0 }),
            detectInstalledIds: async () => new Set<string>(),
            refreshPath: async () => {},
          });
          const result = await service.runQueue([{ id: 'codex', command: 'mock' }], { skipInstalled: true });
          assert.equal(result.results.codex.ok, false);
          assert.equal(result.results.codex.detectedAfterInstall, false);
        });

        test('CLI update check parses versions, resolves npm or manifest sources, returns update commands and caches latest versions', async () => {
          assert.equal(parseCliVersion('2.1.334 (Claude Code)'), '2.1.334');
          assert.equal(parseCliVersion('codex-cli 0.173.0'), '0.173.0');
          assert.equal(parseCliVersion('opencode v2.4.3'), '2.4.3');
          assert.equal(parseCliVersion('1.7.0' + String.fromCharCode(10)), '1.7.0');
          assert.equal(parseCliVersion('no version'), undefined);
          assert.equal(parseCliVersion(''), undefined);

          assert.ok(compareVersions('2.1.336', '2.1.334') > 0);
          assert.ok(compareVersions('0.10.0', '0.9.9') > 0);
          assert.ok(compareVersions('1.2.3', '1.10.0') < 0);
          assert.equal(compareVersions('2.4.3', '2.4.3'), 0);

          // Manifest URLs win over npm and get the platform for the CPU architecture
          assert.equal(latestSourceOf({ command: 'x', npmPackage: 'p', versionUrl: 'https://h/m/{platform}.json' }, 'x64'), 'https://h/m/windows_amd64.json');
          assert.equal(latestSourceOf({ command: 'x', versionUrl: 'https://h/m/{platform}.json' }, 'arm64'), 'https://h/m/windows_arm64.json');
          assert.equal(latestSourceOf({ command: 'x', npmPackage: '@a/b' }), '@a/b');
          assert.equal(latestSourceOf({ command: 'x' }), undefined);
          // Version endpoints answer with JSON or a bare version string
          assert.equal(parseLatestVersion('{"version":"1.5.24","url":"x"}'), '1.5.24');
          assert.equal(parseLatestVersion('1.0.100' + String.fromCharCode(10)), '1.0.100');
          assert.equal(parseLatestVersion('{}'), undefined);
          assert.equal(parseLatestVersion('<html>302 Found</html>'), undefined);

          // Every registered update has a command and a version source
          const registered = listKnownClis().filter((item) => item.update);
          assert.deepEqual(registered.map((cli) => cli.id).sort(), ['agy', 'claude', 'codex', 'grok', 'kimi', 'opencode']);
          for (const cli of registered) {
            assert.ok(cli.update.command.startsWith(cli.command + ' ') || cli.update.command === cli.installer?.powershellCommand, cli.id + ' updates with its own command or the official installer');
            assert.ok(latestSourceOf(cli.update), cli.id + ' has a latest-version source');
            if (cli.update.versionUrl) assert.ok(cli.update.versionUrl.startsWith('https://'), cli.id + ' manifest uses https');
          }

          const known = [
            { id: 'alpha', name: 'Alpha', command: 'alpha', update: { npmPackage: '@x/alpha', command: 'alpha update' } },
            { id: 'beta', name: 'Beta', command: 'beta', aliases: ['beta2'], update: { npmPackage: 'beta-pkg', command: 'beta upgrade' } },
            { id: 'gamma', name: 'Gamma', command: 'gamma', update: { npmPackage: 'gamma-pkg', command: 'gamma update' } },
            { id: 'delta', name: 'Delta', command: 'delta', update: { npmPackage: 'delta-pkg', command: 'delta update' } },
            { id: 'man', name: 'Man', command: 'man', update: { versionUrl: 'https://example.test/{platform}.json', command: 'man update' } },
            { id: 'nosrc', name: 'NoSrc', command: 'nosrc', update: { command: 'nosrc update' } },
            { id: 'plain', name: 'Plain', command: 'plain' },
          ];
          const manifest = latestSourceOf(known[4].update);
          const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'oneai-cli-updates-'));
          const cacheFile = path.join(dir, 'cache.json');
          let clock = 1_000_000;
          const fetched = [];
          const latest = { '@x/alpha': '2.0.0', 'beta-pkg': '1.0.0', 'gamma-pkg': '3.0.0', 'delta-pkg': '1.0.0', [manifest]: '1.5.25' };
          const versionsRead = [];
          const deps = {
            knownClis: known,
            cacheFile,
            now: () => clock,
            // gamma is not installed; beta is reached through its alias; nosrc has no version source
            detectInstalled: async () => ['alpha', 'delta', 'man', 'nosrc', 'plain'].map((id) => ({ id, command: id })).concat([{ id: 'beta', command: 'beta2' }]),
            readVersion: async (command) => { versionsRead.push(command); return { alpha: '1.9.9', beta2: '1.0.0', delta: undefined, man: '1.5.24', nosrc: '1.0.0' }[command]; },
            fetchLatest: async (source) => { fetched.push(source); if (latest[source] instanceof Error) throw latest[source]; return latest[source]; },
          };

          const local = await checkCliUpdates({ localOnly: true, deps: {
            ...deps,
            detectInstalled: async () => [...await deps.detectInstalled(), { id: 'custom-test', command: 'user-defined-command' }],
            readVersion: async (command) => {
              if (command === 'delta') throw new Error('version command failed');
              return deps.readVersion(command);
            },
          } });
          assert.equal(local.ok, true);
          assert.deepEqual(local.versions, { alpha: '1.9.9', beta: '1.0.0', man: '1.5.24', nosrc: '1.0.0' });
          assert.deepEqual(local.updates, []);
          assert.deepEqual(fetched, []);
          assert.ok(versionsRead.includes('plain') && versionsRead.includes('beta2'));
          assert.ok(!versionsRead.includes('user-defined-command') && !versionsRead.includes('gamma'));
          assert.equal(fs.existsSync(cacheFile), false);
          versionsRead.length = 0;

          const first = await checkCliUpdates({ deps });
          assert.equal(first.ok, true);
          assert.deepEqual(first.versions, { alpha: '1.9.9', beta: '1.0.0', man: '1.5.24' });
          assert.deepEqual(first.updates, [
            { cliId: 'alpha', name: 'Alpha', currentVersion: '1.9.9', latestVersion: '2.0.0', command: 'alpha update' },
            { cliId: 'man', name: 'Man', currentVersion: '1.5.24', latestVersion: '1.5.25', command: 'man update' },
          ]);
          assert.ok(!fetched.includes('gamma-pkg'), 'not-installed CLIs are not queried');
          assert.ok(!versionsRead.includes('nosrc'), 'CLIs without a version source are skipped');
          assert.ok(versionsRead.includes('beta2'), 'reads the version through the detected alias');
          assert.equal(fetched.length, 4);

          // Within 12 hours the cache is reused; force and expiry query again
          fetched.length = 0;
          clock += 60 * 60 * 1000;
          await checkCliUpdates({ deps });
          assert.equal(fetched.length, 0);
          await checkCliUpdates({ deps, force: true });
          assert.equal(fetched.length, 4);
          fetched.length = 0;
          clock += LATEST_CACHE_TTL_MS + 1;
          await checkCliUpdates({ deps });
          assert.equal(fetched.length, 4);

          // One failing lookup does not hide the others; all failing reports an error without throwing
          latest['beta-pkg'] = new Error('timeout');
          latest[manifest] = new Error('timeout');
          const partial = await checkCliUpdates({ deps, force: true });
          assert.equal(partial.ok, true);
          assert.deepEqual(partial.updates.map((item) => item.cliId), ['alpha']);
          for (const key of Object.keys(latest)) latest[key] = new Error('offline');
          const offline = await checkCliUpdates({ deps, force: true });
          assert.equal(offline.ok, false);
          assert.ok(offline.error && offline.error.length > 0);
          assert.deepEqual(offline.updates, []);
          assert.deepEqual(offline.versions, first.versions);

          // A corrupt cache file is treated as empty
          await fsp.writeFile(cacheFile, '{not json', 'utf8');
          latest['@x/alpha'] = '2.0.0';
          const recovered = await checkCliUpdates({ deps });
          assert.deepEqual(recovered.updates.map((item) => item.cliId), ['alpha']);

          // Nothing installed with update metadata means nothing to check
          const none = await checkCliUpdates({ deps: { ...deps, detectInstalled: async () => [{ id: 'plain', command: 'plain' }] } });
          assert.deepEqual(none, { ok: true, updates: [], checkedAt: clock });
          await fsp.rm(dir, { recursive: true, force: true });
        });


        test('Known CLI manifest detects supported commands and aliases and ignores others on PATH', async () => {
          const ids = listKnownClis().map((cli) => cli.id);
          assert.deepEqual([...ids].sort(), ['agy', 'claude', 'codex', 'grok', 'kimi', 'mcode', 'opencode', 'qoder', 'zcode']);

          const origPath = process.env.PATH;
          const origPathAlt = process.env.Path;
          const ext = process.platform === 'win32' ? '.cmd' : '';
          const binDir = path.join(fixtureRoot, 'path-known-clis');
          await fsp.mkdir(binDir, { recursive: true });
          for (const f of ['codex', 'kimi', 'pi', 'qwen', 'aider', 'kilocode']) await fsp.writeFile(path.join(binDir, f + ext), '@echo off');
          try {
            process.env.PATH = binDir;
            process.env.Path = binDir;
            assert.deepEqual((await detectInstalledClis()).map((c) => c.id).sort(), ['codex', 'kimi']);

            for (const command of ['zcode-windows-x64.exe', 'qodercn' + ext, 'mcode' + ext]) {
              await fsp.writeFile(path.join(binDir, command), '@echo off');
            }
            const newIds = new Set(['mcode', 'qoder', 'zcode']);
            const detectNew = async () => (await detectInstalledClis()).filter((cli) => newIds.has(cli.id));
            assert.deepEqual(await detectNew(), [
              { id: 'zcode', name: 'ZCode', command: 'zcode-windows-x64.exe' },
              { id: 'qoder', name: 'Qoder', command: 'qodercn' },
              { id: 'mcode', name: 'MiniMax Code', command: 'mcode' },
            ]);

            for (const command of ['zcode', 'qoder']) {
              await fsp.writeFile(path.join(binDir, command + ext), '@echo off');
            }
            assert.deepEqual((await detectNew()).map((cli) => cli.command), ['zcode', 'qoder', 'mcode']);
          } finally {
            process.env.PATH = origPath;
            process.env.Path = origPathAlt;
          }
        });

        test('One-click review builds single-line localized prompts and non-duplicating review titles', () => {
          assert.match(buildReviewPrompt({ taskTitle: 'A' }), /git diff --cached/);
          assert.match(buildReviewPrompt({ taskTitle: 'A', scope: 'session', historyTruncated: true }), /历史记录读取不完整/);
          setRendererLanguage('zh-CN');
          assert.equal(buildReviewTaskTitle('Auth Refactor'), '审核：Auth Refactor');
          assert.equal(buildReviewTaskTitle('审核：Auth Refactor'), '审核：Auth Refactor');
          const zhPrompt = buildReviewPrompt({
            taskTitle: 'Auth\\nRefactor',
            sourceCliName: 'Claude Code',
            summary: '实现多账号登录与令牌刷新\\n补充单元测试',
            branch: 'feat/auth',
            changedFiles: ['a.ts', 'b.ts', 'c.ts', 'd.ts', 'e.ts', 'f.ts', 'g.ts', 'h.ts', 'i.ts'],
          });
          assert.equal(zhPrompt.includes('\\n'), false);
          assert.equal(zhPrompt.includes('Auth Refactor'), true);
          assert.equal(zhPrompt.includes('Claude Code'), true);
          assert.equal(zhPrompt.includes('feat/auth'), true);
          assert.equal(zhPrompt.includes('等 9 个文件'), true);
          assert.equal(zhPrompt.includes('{'), false);

          setRendererLanguage('zh-TW');
          assert.equal(buildReviewTaskTitle('Auth Refactor'), '審核：Auth Refactor');
          const twPrompt = buildReviewPrompt({ taskTitle: 'Auth Refactor', sourceCliName: 'Codex' });
          assert.equal(twPrompt.includes('程式碼審核'), true);
          assert.equal(twPrompt.includes('{'), false);

          setRendererLanguage('en');
          assert.equal(buildReviewTaskTitle('Auth Refactor'), 'Review: Auth Refactor');
          assert.equal(buildReviewTaskTitle('Review: Auth Refactor'), 'Review: Auth Refactor');
          const enPrompt = buildReviewPrompt({ taskTitle: 'Auth Refactor', sourceCliName: 'Codex', changedFiles: ['src/app.ts'] });
          assert.equal(enPrompt.includes('code review'), true);
          assert.equal(enPrompt.includes('src/app.ts'), true);
          assert.equal(enPrompt.includes('{'), false);

          setRendererLanguage('zh-CN');
          assert.equal(buildHandoffTaskTitle('Auth Refactor'), '交接：Auth Refactor');
          assert.equal(buildHandoffTaskTitle('交接：Auth Refactor'), '交接：Auth Refactor');
          const zhHandoff = buildHandoffPrompt({
            taskTitle: 'Auth\\nRefactor',
            sourceCliName: 'Claude Code',
            summary: '剩余接口联调与测试',
            branch: 'feat/auth',
            changedFiles: ['src/auth.ts'],
          });
          assert.equal(zhHandoff.includes('\\n'), false);
          assert.equal(zhHandoff.includes('未完成'), true);
          assert.equal(zhHandoff.includes('src/auth.ts'), true);
          assert.equal(zhHandoff.includes('{'), false);

          setRendererLanguage('en');
          assert.equal(buildHandoffTaskTitle('Auth Refactor'), 'Handoff: Auth Refactor');
          assert.equal(buildHandoffTaskTitle('Handoff: Auth Refactor'), 'Handoff: Auth Refactor');
          const enHandoff = buildHandoffPrompt({ taskTitle: 'Auth Refactor', sourceCliName: 'Codex' });
          assert.equal(enHandoff.includes('unfinished development'), true);
          assert.equal(enHandoff.includes('{'), false);

          // 视频与写作专属一键审核与交接提示词（三语 + Git / 非 Git / worktree / session）
          setRendererLanguage('zh-CN');
          const videoReview = buildReviewPrompt({ taskTitle: 'Intro Animation', workflow: 'video', changedFiles: ['script.md', 'src/Intro.tsx'], focus: '检查开头 3 秒黄金钩子' });
          assert.match(videoReview, /审片与脚本审核/);
          assert.match(videoReview, /字幕与旁白时间轴对齐/);
          assert.match(videoReview, /检查开头 3 秒黄金钩子/);
          assert.equal(videoReview.includes('\\n'), false);
          assert.equal(videoReview.includes('{'), false);

          const writingReview = buildReviewPrompt({ taskTitle: 'AI Weekly', workflow: 'writing', isGitRepo: false, changedFiles: ['drafts/issue-12.md'] });
          assert.match(writingReview, /审稿与校对/);
          assert.equal(writingReview.includes('[source?]'), true);
          assert.equal(writingReview.includes('git '), false);
          assert.equal(writingReview.includes('{'), false);

          const videoHandoff = buildHandoffPrompt({ taskTitle: 'Intro Animation', workflow: 'video', handoffFile: '.tmp/handoffs/intro.md' });
          assert.match(videoHandoff, /视频创作项目/);
          assert.equal(videoHandoff.includes('script.md 或 edit-brief.md'), true);
          assert.equal(videoHandoff.includes('{'), false);

          const writingHandoff = buildHandoffPrompt({ taskTitle: 'AI Weekly', workflow: 'writing', isGitRepo: false });
          assert.match(writingHandoff, /写作与改稿任务/);
          assert.match(writingHandoff, /延续作者原有文风/);
          assert.equal(writingHandoff.includes('git '), false);

          const noteVideo = buildHandoffNotePrompt('.tmp/handoffs/v.md', 'video');
          assert.equal(noteVideo.includes('目标画幅与时长规格') && noteVideo.includes('ONEAI_HANDOFF_COMPLETE'), true);
          const noteWriting = buildHandoffNotePrompt('.tmp/handoffs/w.md', 'writing');
          assert.equal(noteWriting.includes('[source?]') && noteWriting.includes('ONEAI_HANDOFF_COMPLETE'), true);

          setRendererLanguage('en');
          const enVideoWorktree = buildReviewPrompt({ taskTitle: 'Clip', workflow: 'video', worktreeBase: 'main' });
          assert.equal(enVideoWorktree.includes('video and storyboard review') && enVideoWorktree.includes('main...HEAD'), true);
          assert.match(buildReviewPrompt({ taskTitle: 'Essay', workflow: 'writing' }), /editorial review and proofread/);
          assert.match(buildHandoffPrompt({ taskTitle: 'Essay', workflow: 'writing' }), /writing and revision work/);

          setRendererLanguage('zh-CN');
        });

        test('Custom review prompts cover the whole session, keep recent prompts within budget and append the focus', () => {
          setRendererLanguage('zh-CN');
          const since = new Date(2026, 11, 5, 8, 3).getTime();
          const session = buildReviewPrompt({ taskTitle: 'A', summary: '最后一条', changedFiles: ['a.ts'], scope: 'session', sessionPrompts: ['先做登录', '再补测试\\n并修复'], sessionSince: since });
          assert.equal(session.includes('git log --since="2026-12-05 08:03"'), true);
          assert.equal(session.includes('1) 先做登录 2) 再补测试 并修复'), true);
          assert.equal(session.includes('最后一条'), false, 'session prompts replace the single-summary context');
          assert.equal(session.includes('\\n'), false);
          const sessionPlain = buildReviewPrompt({ taskTitle: 'A', isGitRepo: false, scope: 'session', sessionPrompts: [], sessionSince: since });
          assert.equal(sessionPlain.includes('2026-12-05 08:03'), true);
          assert.equal(sessionPlain.includes('git '), false, 'non-Git session review must not ask for git commands');
          // 没有会话起点时退回普通审核
          assert.equal(buildReviewPrompt({ taskTitle: 'A', scope: 'session' }), buildReviewPrompt({ taskTitle: 'A' }));

          const many = Array.from({ length: 30 }, (_, i) => 'p' + (i + 1) + ' ' + 'x'.repeat(100));
          const listed = formatSessionPrompts(many);
          assert.equal(listed.startsWith('（前 '), true);
          assert.equal(listed.includes('30) p30'), true, 'latest prompt is always kept');
          assert.equal(listed.includes('1) p1 '), false, 'oldest prompts are dropped first');
          assert.equal(listed.length < 1400, true);
          assert.equal(formatSessionPrompts(['  ', '']), '');

          const focused = buildReviewPrompt({ taskTitle: 'A', focus: '  并发\\n与错误处理 ' });
          assert.equal(focused.endsWith('本次审核请额外重点关注：并发 与错误处理'), true);
          assert.equal(buildReviewPrompt({ taskTitle: 'A', focus: '' }), buildReviewPrompt({ taskTitle: 'A' }));
          setRendererLanguage('en');
          const enSession = buildReviewPrompt({ taskTitle: 'A', scope: 'session', sessionPrompts: ['do x'], sessionSince: since, focus: 'perf' });
          assert.equal(enSession.includes('whole session') && enSession.includes('pay extra attention to: perf') && !enSession.includes('{'), true);
          setRendererLanguage('zh-CN');
        });

        test('Review and handoff prompts adapt to non-Git folders, handoff files and shared workspaces', () => {
          setRendererLanguage('zh-CN');
          const gitReview = buildReviewPrompt({ taskTitle: 'A', changedFiles: ['a.ts'] });
          assert.equal(gitReview.includes('git diff'), true);
          assert.equal(gitReview.includes('可能包含同目录其他任务的改动'), true, 'changed files are labelled as workspace-wide');
          const plainReview = buildReviewPrompt({ taskTitle: 'A', isGitRepo: false });
          assert.equal(plainReview.includes('不是 Git 仓库'), true);
          assert.equal(plainReview.includes('git diff'), false, 'non-Git review must not ask for git commands');

          const file = '.tmp/handoffs/20261203-0815-auth-refactor.md';
          const withFile = buildHandoffPrompt({ taskTitle: 'A', handoffFile: file });
          assert.equal(withFile.includes(file), true);
          assert.equal(withFile.includes('git log'), true);
          const withFilePlain = buildHandoffPrompt({ taskTitle: 'A', handoffFile: file, isGitRepo: false });
          assert.equal(withFilePlain.includes(file), true);
          assert.equal(withFilePlain.includes('git '), false);
          const plainHandoff = buildHandoffPrompt({ taskTitle: 'A', isGitRepo: false });
          assert.equal(plainHandoff.includes('不是 Git 仓库'), true);
          assert.equal(plainHandoff.includes('git '), false);
          for (const prompt of [plainReview, withFile, withFilePlain, plainHandoff]) assert.equal(prompt.includes('{'), false);

          const note = buildHandoffNotePrompt(file);
          assert.equal(note.includes(file), true);
          assert.equal(note.includes('只写这一个文件'), true);

          const at = new Date(2026, 11, 3, 8, 5);
          assert.equal(buildHandoffFilePath('Auth Refactor!', at), '.tmp/handoffs/20261203-0805-auth-refactor.md');
          assert.equal(buildHandoffFilePath('登录重构', at), '.tmp/handoffs/20261203-0805-登录重构.md', 'CJK titles keep their words');
          assert.equal(buildHandoffFilePath('***', at), '.tmp/handoffs/20261203-0805-task.md');
          assert.equal(buildHandoffFilePath('x'.repeat(80), at).length <= '.tmp/handoffs/20261203-0805-'.length + 40 + 3, true);

          setRendererLanguage('en');
          const enPlain = buildHandoffPrompt({ taskTitle: 'A', isGitRepo: false, handoffFile: file });
          assert.equal(enPlain.includes('not a Git repository'), true);
          assert.equal(enPlain.includes(file), true);
          assert.equal(enPlain.includes('{'), false);
          setRendererLanguage('zh-CN');
        });

        test('Review and handoff context: Git failures stay unknown, worktree diffs, first prompt and total file count', () => {
          setRendererLanguage('zh-CN');
          // Git 状态：null 是已知非仓库；读取失败只有 notRepo 才算非仓库，其他失败不下结论
          for (const build of [buildReviewPrompt, buildHandoffPrompt]) {
            const scoped = build({ taskTitle: 'A', branch: 'main', gitReference: 'abc12345 src/a.ts' });
            assert.ok(scoped.includes('abc12345 src/a.ts') && scoped.includes('main'));
          }
          assert.equal(reviewGitContext(null).isGitRepo, false);
          assert.equal(reviewGitContext(undefined).isGitRepo, undefined);
          assert.equal(reviewGitContext({ ok: false, error: 'git: not found' }).isGitRepo, undefined);
          assert.equal(reviewGitContext({ ok: false, error: 'x', notRepo: true }).isGitRepo, false);
          const entries = Array.from({ length: 3 }, (_, i) => ({ path: 'f' + i + '.ts', indexStatus: ' ', worktreeStatus: 'M', status: 'modified' }));
          const truncated = reviewGitContext({ ok: true, branch: 'main', entries, hasConflicts: false, truncated: true, totalCount: 1500 });
          assert.deepEqual([truncated.isGitRepo, truncated.branch, truncated.changedFiles.length, truncated.changedCount], [true, 'main', 3, 1500]);
          // 读取失败时提示词按 Git 仓库处理，不能告诉 Agent「不是 Git 仓库」
          const unknownReview = buildReviewPrompt({ taskTitle: 'A', ...reviewGitContext({ ok: false, error: 'timeout' }) });
          assert.equal(unknownReview.includes('不是 Git 仓库'), false);
          assert.equal(unknownReview.includes('git diff'), true);
          const unknownHandoff = buildHandoffPrompt({ taskTitle: 'A', ...reviewGitContext(undefined) });
          assert.equal(unknownHandoff.includes('不是 Git 仓库'), false);
          // 变更文件数取总数，而不是截断后的条数
          const many = buildReviewPrompt({ taskTitle: 'A', changedFiles: Array.from({ length: 9 }, (_, i) => 'x' + i), changedCount: 1500 });
          assert.equal(many.includes('等 1500 个文件'), true);

          // 独立工作树：按相对原分支的全部提交审核，不只看 HEAD
          const wt = buildReviewPrompt({ taskTitle: 'A', isGitRepo: true, worktreeBase: 'main' });
          assert.equal(wt.includes('git diff main...HEAD') && wt.includes('git log main..HEAD'), true);
          assert.equal(wt.includes('git show HEAD'), false);
          assert.equal(buildReviewPrompt({ taskTitle: 'A', isGitRepo: false, worktreeBase: 'main' }).includes('git '), false, 'non-Git wins over worktree');

          // 「整个会话」读不到指令：不再要求逐条核对指令
          const since = new Date(2026, 11, 5, 8, 3).getTime();
          const noPrompts = buildReviewPrompt({ taskTitle: 'A', scope: 'session', sessionPrompts: [], sessionSince: since });
          assert.equal(noPrompts.includes('git log --since="2026-12-05 08:03"'), true);
          assert.equal(noPrompts.includes('逐条核对'), false);
          assert.equal(buildReviewPrompt({ taskTitle: 'A', scope: 'session', sessionPrompts: ['做登录'], sessionSince: since }).includes('逐条核对'), true);

          // 最近一条指令与最初需求
          const ctx = buildReviewPrompt({ taskTitle: 'A', summary: '继续', firstPrompt: '实现多账号登录' });
          assert.equal(ctx.includes('最初需求：实现多账号登录') && ctx.includes('最近一条指令：继续'), true);
          assert.equal(buildReviewPrompt({ taskTitle: 'A', summary: '同一句', firstPrompt: '同一句' }).includes('最初需求'), false);
          assert.equal(firstSessionPrompt({ ok: true, prompts: [{ text: 'first' }, { text: 'last' }] }), 'first');
          assert.equal(firstSessionPrompt({ ok: true, truncated: true, prompts: [{ text: 'mid' }, { text: 'last' }] }), null, 'truncated history has no real first prompt');
          assert.equal(firstSessionPrompt({ ok: true, prompts: [{ text: 'only' }] }), null);
          assert.equal(firstSessionPrompt({ ok: false, prompts: [], error: 'no-session' }), null);
          assert.equal(firstSessionPrompt(null), null);

          // 没有交接文件时不再让新会话去读整个 .tmp/handoffs/（可能是别的任务的旧文件）
          for (const p of [buildHandoffPrompt({ taskTitle: 'A' }), buildHandoffPrompt({ taskTitle: 'A', isGitRepo: false }), buildHandoffPrompt({ taskTitle: 'A', handoffReason: 'quota' })]) {
            assert.equal(p.includes('.tmp/handoffs'), false);
          }
          setRendererLanguage('en');
          assert.equal(buildHandoffPrompt({ taskTitle: 'A' }).includes('.tmp/handoffs'), false);
          assert.equal(buildReviewPrompt({ taskTitle: 'A', isGitRepo: true, worktreeBase: 'main' }).includes('git diff main...HEAD'), true);
          setRendererLanguage('zh-CN');
        });

        test('Handoff note guard: busy source, approval prompts and unsent drafts block automatic typing', () => {
          const idleScreen = ['╭───╮', '│ > │', '╰───╯', '  ? for shortcuts'];
          assert.equal(handoffNoteBlocker('waiting', idleScreen, false), null);
          assert.equal(handoffNoteBlocker('idle', idleScreen, false), null);
          assert.equal(handoffNoteBlocker('running', idleScreen, false), 'busy');
          assert.equal(handoffNoteBlocker('starting', idleScreen, false), 'busy');
          assert.equal(handoffNoteBlocker('waiting', null, false), 'approval', 'no screen means we cannot rule out a prompt');
          assert.equal(handoffNoteBlocker('waiting', idleScreen, true), 'draft');
          for (const line of ['Do you trust this workspace?', 'Select a login method', 'Usage limit reached']) {
            assert.equal(handoffNoteBlocker('waiting', [line], false), 'approval', line);
          }

          const claude = ['Bash command', '  rm -rf dist', 'Do you want to proceed?', '❯ 1. Yes', '  2. Yes, and don\\'t ask again', '  3. No'];
          const codex = ['Would you like to run the following command?', '$ npm test', '› 1. Yes, proceed', '  2. No, and tell Codex what to do differently', 'Press enter to confirm or esc to cancel'];
          assert.equal(isCliApprovalPrompt(claude), true);
          assert.equal(isCliApprovalPrompt(codex), true);
          assert.equal(isCliApprovalPrompt(['Overwrite file? (y/n)']), true);
          assert.equal(handoffNoteBlocker('waiting', claude, false), 'approval');
          assert.equal(isCliApprovalPrompt(idleScreen), false);
          assert.equal(isCliApprovalPrompt(['已完成登录页重构，测试全部通过。', '> ']), false);
          // 只看末尾：很早以前出现过的确认框不算
          assert.equal(isCliApprovalPrompt(['Do you want to proceed?', ...Array.from({ length: 20 }, (_, i) => 'output ' + i)]), false);

          assert.equal(nextDraftState(false, 'h'), true);
          assert.equal(nextDraftState(false, '你好'), true, 'IME commit');
          assert.equal(nextDraftState(true, '\\r'), false, 'Enter submits');
          assert.equal(nextDraftState(true, '\\x03'), false, 'Ctrl+C clears');
          assert.equal(nextDraftState(true, '\\x15'), false, 'Ctrl+U clears');
          assert.equal(nextDraftState(false, '\\x1b[200~pasted\\x1b[201~'), true, 'bracketed paste');
          assert.equal(nextDraftState(false, '\\x1b\\r'), true, 'Shift+Enter newline');
          assert.equal(nextDraftState(true, '\\x1b[A'), true, 'arrow keys keep state');
          assert.equal(nextDraftState(false, '\\x1b[A'), false);
          assert.equal(nextDraftState(true, '\\x7f'), true, 'backspace cannot prove the box is empty');
          assert.equal(nextDraftState(false, ''), false);
        });

        test('Handoff files: ignored directory, unique names, path guards and stat', async () => {
          const root = await fsp.mkdtemp(path.join(os.tmpdir(), 'oneai-handoff-'));
          try {
            const rel = '.tmp/handoffs/20261205-0900-登录重构.md';
            const first = await prepareHandoffFile(root, rel);
            assert.deepEqual(first, { ok: true, path: rel });
            assert.equal(await fsp.readFile(path.join(root, '.tmp', 'handoffs', '.gitignore'), 'utf8'), '*\\n');
            assert.equal(await statHandoffFile(root, rel), null, 'not written yet');
            await fsp.writeFile(path.join(root, rel), '# notes\\n');
            assert.equal(await statHandoffFile(root, rel), null, 'partial file must not release gate');
            await fsp.appendFile(path.join(root, rel), '<!-- ONEAI_HANDOFF_COMPLETE -->');
            const stat = await statHandoffFile(root, rel);
            assert.equal(stat?.size, 8 + Buffer.byteLength('<!-- ONEAI_HANDOFF_COMPLETE -->'));
            // 同名文件已存在：换一个新名字，不会读到旧内容
            assert.deepEqual(await prepareHandoffFile(root, rel), { ok: true, path: '.tmp/handoffs/20261205-0900-登录重构-2.md' });
            // 已有的 .gitignore 不覆盖
            await fsp.writeFile(path.join(root, '.tmp', 'handoffs', '.gitignore'), 'custom\\n');
            await prepareHandoffFile(root, '.tmp/handoffs/a.md');
            assert.equal(await fsp.readFile(path.join(root, '.tmp', 'handoffs', '.gitignore'), 'utf8'), 'custom\\n');

            for (const bad of ['../x.md', '.tmp/handoffs/../../x.md', '.tmp/handoffs/a/b.md', '.tmp/other/x.md', '.tmp/handoffs/x.txt', 'C:/x.md', 42]) {
              assert.equal((await prepareHandoffFile(root, bad)).ok, false, String(bad));
              assert.equal(await statHandoffFile(root, bad), null, String(bad));
            }
            assert.equal((await prepareHandoffFile('relative', rel)).ok, false);
            assert.equal((await prepareHandoffFile(path.join(root, 'missing'), rel)).ok, false);
          } finally {
            await fsp.rm(root, { recursive: true, force: true });
          }
        });

        test('Git status failures report notRepo only when no .git exists above the directory', async () => {
          const outside = await fsp.mkdtemp(path.join(os.tmpdir(), 'oneai-status-nogit-'));
          try {
            assert.equal(await hasGitMarker(outside), false);
            const status = await readGitStatus(outside);
            assert.equal(status.ok, false);
            assert.equal(!status.ok && status.notRepo, true);
            // 有 .git 但 git 读取失败（这里是损坏的 .git 文件）：不能当成非仓库
            await fsp.writeFile(path.join(outside, '.git'), 'gitdir: ./missing-dir\\n');
            assert.equal(await hasGitMarker(path.join(outside)), true);
            const broken = await readGitStatus(outside);
            assert.equal(broken.ok, false);
            assert.equal(!broken.ok && broken.notRepo, undefined);
          } finally {
            await fsp.rm(outside, { recursive: true, force: true });
          }
        });

        test('Quota relay recognises CLI usage-limit messages, exhausted quota and picks the best other account', () => {
          setRendererLanguage('zh-CN');
          const esc = String.fromCharCode(27);
          const seen = (raw) => isQuotaExhaustedOutput(terminalPlainText(raw));
          assert.equal(seen("You've hit your usage limit. Upgrade to Pro or try again in 2 hours."), true, 'Codex');
          assert.equal(seen('You' + String.fromCharCode(0x2019) + 've hit your usage limit. Upgrade to Plus'), true, 'Codex curly apostrophe');
          assert.equal(seen("You've reached your usage limit. Increase your limits to continue"), true);
          assert.equal(seen('Your workspace is out of credits.'), true);
          assert.equal(seen("You've hit your limit · resets 3pm"), true, 'Claude Code');
          assert.equal(seen(esc + "[31mYou've hit your session limit" + esc + '[0m'), true);
          assert.equal(seen('Claude usage limit reached. Your limit will reset at 5pm'), true);
          assert.equal(seen('Approaching usage limit · resets at 3pm'), false);
          assert.equal(seen('Rate limit exceeded, retrying in 5s'), false);
          assert.equal(seen('Set the limit to 10 items'), false);

          assert.equal(isQuotaExhausted({ fiveHourPercent: 0, sevenDayPercent: 40 }), true);
          assert.equal(isQuotaExhausted({ fiveHourPercent: 60, sevenDayPercent: 0.4 }), true);
          assert.equal(isQuotaExhausted({ fiveHourPercent: -1, sevenDayPercent: -1 }), false, 'unknown is not exhausted');
          assert.equal(isQuotaExhausted({ fiveHourPercent: 3, sevenDayPercent: 50 }), false);
          assert.equal(isQuotaExhausted(null), false);
          assert.equal(isRelayCli('codex') && isRelayCli('grok') && !isRelayCli('agy') && !isRelayCli('terminal'), true);

          const q = (five, seven) => ({ fiveHourPercent: five, sevenDayPercent: seven });
          const accounts = [
            { id: 'a1', cliId: 'codex', name: 'A1', configDir: 'x1' },
            { id: 'a2', cliId: 'codex', name: 'A2', configDir: 'x2' },
            { id: 'k1', cliId: 'kimi', name: 'K1', configDir: 'x3' },
          ];
          // 默认账号用尽：A2 剩余更多，优先于 A1
          assert.deepEqual(pickRelayAccount('codex', undefined, accounts, { codex: q(0, 50), a1: q(20, 30), a2: q(70, 80) }), { accountId: 'a2', name: 'A2' });
          // 当前是 A2：用尽的 A1 跳过，回到默认账号
          assert.deepEqual(pickRelayAccount('codex', 'a2', accounts, { codex: q(90, 90), a1: q(0, 10), a2: q(0, 0) }), { accountId: undefined, name: '默认账号' });
          // 额度未知的账号排在已知有余额的后面，但仍可接力
          assert.deepEqual(pickRelayAccount('codex', 'a1', accounts, { codex: q(0, 0) }), { accountId: 'a2', name: 'A2' });
          // 没有其他账号可用
          assert.equal(pickRelayAccount('kimi', 'k1', accounts, { kimi: q(0, 5) }), null);

          const relayPrompt = buildHandoffPrompt({ taskTitle: 'A', isGitRepo: true, handoffReason: 'quota' });
          assert.equal(relayPrompt.includes('额度已用完'), true);
          assert.equal(relayPrompt.includes('上下文较长'), false);
          assert.equal(buildHandoffPrompt({ taskTitle: 'A', isGitRepo: true }).includes('上下文较长'), true);
          setRendererLanguage('en');
          const enRelay = buildHandoffPrompt({ taskTitle: 'A', isGitRepo: false, handoffReason: 'quota' });
          assert.equal(enRelay.includes('ran out of usage') && !enRelay.includes('{'), true);
          setRendererLanguage('zh-CN');
        });

        test('Queued prompts recognise CLI trust-folder and sign-in screens but not ordinary banners', () => {
          const esc = String.fromCharCode(27);
          const seen = (raw) => isCliBlockingPrompt(terminalPlainText(raw));
          assert.equal(seen('Do you trust the files in this folder?'), true);
          assert.equal(seen(esc + '[1mDo' + esc + '[1Cyou' + esc + '[1Ctrust' + esc + '[0m this folder?'), true, 'cursor moves between words still match');
          assert.equal(seen('Do you trust the contents of this directory?'), true);
          assert.equal(seen('Select login method:'), true);
          assert.equal(seen('Sign in with ChatGPT'), true);
          assert.equal(seen('Not logged in · Run /login'), true);
          assert.equal(seen('是否信任此文件夹？'), true);
          assert.equal(seen('Welcome to Claude Code! /help for help, /status for your current setup'), false);
          assert.equal(seen('To get started, describe a task or try one of these commands'), false);
          assert.equal(seen('Trusted folder: D:/proj · model: gpt-5'), false);
        });

        test('Work schedule greeting resolves periods, custom messages, localized defaults, and overnight shifts', () => {
          assert.equal(normalizeTimeString('9:05', '09:00'), '09:05');
          assert.equal(normalizeTimeString('25:00', '09:00'), '09:00');
          assert.equal(normalizeTimeString('bad', '18:00'), '18:00');

          const defaultRanges = describeGreetingSlotRanges('09:00', '18:00');
          assert.deepEqual(defaultRanges, {
            morning: '05:00–12:00',
            noon: '12:00–13:30',
            afternoon: '13:30–18:00',
            evening: '18:00–05:00',
          });

          const at = (h: number, m = 0) => new Date(2026, 10, 27, h, m, 0).getTime();
          setRendererLanguage('zh-CN');
          assert.equal(resolveWorkGreeting({ workStartTime: '09:00', workEndTime: '18:00', nowMs: at(9, 0) }).text, '上午好，元气满满');
          assert.equal(resolveWorkGreeting({ workStartTime: '09:00', workEndTime: '18:00', nowMs: at(12, 30) }).text, '中午好，小憩一下');
          assert.equal(resolveWorkGreeting({ workStartTime: '09:00', workEndTime: '18:00', nowMs: at(15, 0) }).text, '下午好，聚精会神');
          assert.equal(resolveWorkGreeting({ workStartTime: '09:00', workEndTime: '18:00', nowMs: at(18, 0) }).text, '晚上好，注意休息');
          assert.equal(resolveWorkGreeting({ workStartTime: '09:00', workEndTime: '20:00', nowMs: at(19, 0) }).text, '下午好，聚精会神');
          assert.equal(resolveWorkGreeting({ workStartTime: '09:00', workEndTime: '18:00', greetingMessages: { afternoon: '冲刺交付' }, nowMs: at(15, 0) }).text, '冲刺交付');

          // Overnight shift (22:00 - 06:00): off-work daytime shows evening rest greeting
          assert.equal(resolveWorkGreeting({ workStartTime: '22:00', workEndTime: '06:00', nowMs: at(23, 0) }).slot, 'morning');
          assert.equal(resolveWorkGreeting({ workStartTime: '22:00', workEndTime: '06:00', nowMs: at(14, 0) }).slot, 'evening');

          setRendererLanguage('zh-TW');
          assert.equal(resolveWorkGreeting({ workStartTime: '09:00', workEndTime: '18:00', nowMs: at(15, 0) }).text, '下午好，聚精會神');
          setRendererLanguage('en');
          assert.equal(resolveWorkGreeting({ workStartTime: '09:00', workEndTime: '18:00', nowMs: at(9, 0) }).text, 'Good morning!');
          assert.equal(resolveWorkGreeting({ workStartTime: '09:00', workEndTime: '18:00', nowMs: at(19, 0) }).text, 'Time to rest');
          setRendererLanguage('zh-CN');
        });

        test('Workspace background image reader validates extensions, reads data URLs, and rain/wallpaper helpers clamp cleanly', async () => {
          const bgDir = path.join(fixtureRoot, 'bg-images');
          await fsp.mkdir(bgDir, { recursive: true });
          const pngFile = path.join(bgDir, 'sample.png');
          const txtFile = path.join(bgDir, 'not-image.txt');
          const tinyPng = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082', 'hex');
          await fsp.writeFile(pngFile, tinyPng);
          await fsp.writeFile(txtFile, 'plain text');

          const ok = await readWorkspaceBackgroundImage(pngFile);
          assert.equal(ok.ok, true);
          if (ok.ok) {
            assert.equal(ok.dataUrl.startsWith('data:image/png;base64,'), true);
          }
          const badExt = await readWorkspaceBackgroundImage(txtFile);
          assert.equal(badExt.ok, false);
          const missing = await readWorkspaceBackgroundImage(path.join(bgDir, 'missing.png'));
          assert.equal(missing.ok, false);

          assert.equal(BUILTIN_MACOS_WALLPAPERS.length, 6);
          assert.equal(new Set(BUILTIN_MACOS_WALLPAPERS.map((w) => w.id)).size, 6);
          assert.equal(BUILTIN_MACOS_WALLPAPERS.every((w) => w.dataUrl.startsWith('data:image/svg+xml;charset=utf-8,')), true);
          assert.equal(clampBackgroundOpacity(120), 85);
          assert.equal(clampBackgroundOpacity(-5), 5);
          assert.equal(clampBackgroundBlur(99), 24);
          assert.equal(clampRainIntensity(0), 0);
          assert.equal(clampRainIntensity(150), 100);
          assert.equal(clampRainIntensity(Number.NaN, 35), 35);
          assert.equal(clampSnowIntensity(0), 0);
          assert.equal(clampSnowIntensity(-10), 0);
          assert.equal(clampSnowIntensity(150), 100);
          assert.equal(clampSnowIntensity(Number.NaN, 40), 40);
          assert.equal(clampSnowIntensity(42.6), 43);
        });

        test('custom CLIs keep a valid session format and only mapped ones show task summaries', () => {
          const [wrapped, plain, bogus] = sanitizeCustomClis([
            { id: 'custom-a', name: 'A', command: 'a', sessionFormat: 'claude' },
            { id: 'custom-b', name: 'B', command: 'b' },
            { id: 'custom-c', name: 'C', command: 'c', sessionFormat: 'opencode' },
          ]);
          assert.equal(wrapped.sessionFormat, 'claude');
          assert.equal('sessionFormat' in plain, false);
          assert.equal('sessionFormat' in bogus, false);
          assert.equal(summaryFormatOf('custom-a', toCliDef(wrapped)), 'claude');
          assert.equal(summaryFormatOf('custom-b', toCliDef(plain)), undefined);
          assert.equal(summaryFormatOf('codex'), 'codex');
          assert.equal(summaryFormatOf('opencode'), undefined);
          assert.equal(quotaCliOf(toCliDef(wrapped)), 'claude');
          assert.equal(quotaCliOf(toCliDef(plain)), 'custom-b');
          assert.equal(quotaCliOf({ id: 'opencode' }), 'opencode');
        });

        test('account env protects target home variable case-insensitively and merges Windows env without duplicate keys', () => {
          const accDir = path.join(fixtureRoot, 'acc-case-env');
          const built = buildAccountEnv({
            cliId: 'codex',
            configDir: accDir,
            env: {
              codex_home: path.join(fixtureRoot, 'hijack'),
              Codex_Home: path.join(fixtureRoot, 'hijack-2'),
              https_proxy: 'http://127.0.0.1:7890',
              HTTPS_PROXY: 'http://127.0.0.1:7891',
            },
          });
          assert.equal('env' in built, true);
          if ('env' in built) {
            assert.equal(built.env.CODEX_HOME, path.resolve(accDir));
            assert.equal('codex_home' in built.env, false);
            assert.equal('Codex_Home' in built.env, false);
            assert.equal(built.env.HTTPS_PROXY, 'http://127.0.0.1:7891');
            assert.equal('https_proxy' in built.env, false);
            const merged = mergeProcessEnv({ codex_home: 'C:/old', PATH: 'C:/bin' }, built.env, true);
            assert.equal(merged.CODEX_HOME, path.resolve(accDir));
            assert.equal('codex_home' in merged, false);
            assert.equal(merged.PATH, 'C:/bin');
          }
        });

        test('account env lists inherited credential vars to drop unless the account sets them, including Grok', async () => {
          const codexDir = path.join(fixtureRoot, 'acc-unset-codex');
          const plain = buildAccountEnv({ cliId: 'codex', configDir: codexDir });
          assert.equal('env' in plain, true);
          if ('env' in plain) {
            assert.deepEqual(plain.unset, ['OPENAI_API_KEY', 'CODEX_API_KEY']);
            const merged = mergeProcessEnv({ openai_api_key: 'global', PATH: 'C:/bin' }, plain.env, true, plain.unset);
            assert.equal(Object.keys(merged).some((key) => key.toUpperCase() === 'OPENAI_API_KEY'), false);
            assert.equal(merged.PATH, 'C:/bin');
          }
          const own = buildAccountEnv({ cliId: 'codex', configDir: codexDir, env: { OPENAI_API_KEY: 'account-value' } });
          if ('env' in own) {
            assert.deepEqual(own.unset, ['CODEX_API_KEY']);
            assert.equal(mergeProcessEnv({ OPENAI_API_KEY: 'global' }, own.env, true, own.unset).OPENAI_API_KEY, 'account-value');
          } else assert.fail(own.error);

          const grokDir = path.join(fixtureRoot, 'acc-grok');
          const grok = buildAccountEnv({ cliId: 'grok', configDir: grokDir });
          if ('env' in grok) {
            assert.equal(grok.env.GROK_HOME, path.resolve(grokDir));
            assert.deepEqual(grok.unset, ['XAI_API_KEY']);
          } else assert.fail(grok.error);
          assert.match(suggestUnusedAccountDir('grok', [])!, /[.]grok-alt/);
          assert.equal(await checkAccountLogin({ cliId: 'grok', configDir: grokDir }).then((r) => 'loggedIn' in r && r.loggedIn), false);
          fs.mkdirSync(grokDir, { recursive: true });
          fs.writeFileSync(path.join(grokDir, 'auth.json'), '{}');
          assert.equal(await checkAccountLogin({ cliId: 'grok', configDir: grokDir }).then((r) => 'loggedIn' in r && r.loggedIn), true);
          fs.writeFileSync(path.join(grokDir, 'auth.json'), '');
          assert.equal(await checkAccountLogin({ cliId: 'grok', configDir: grokDir }).then((r) => 'loggedIn' in r && r.loggedIn), false);
        });

        test('account credential isolation keeps every CLI login inside the account directory without logging existing accounts out', () => {
          const setting = { file: 'config.toml', key: 'cli_auth_credentials_store', line: 'cli_auth_credentials_store = "file"', credentialFile: 'auth.json' };
          const read = (dir) => fs.readFileSync(path.join(dir, 'config.toml'), 'utf8');
          // TOML 顶层判断：表头之后的同名项不算
          assert.equal(hasTopLevelTomlKey('model = "x"' + String.fromCharCode(10) + 'cli_auth_credentials_store = "keyring"', 'cli_auth_credentials_store'), true);
          assert.equal(hasTopLevelTomlKey('[profiles.a]' + String.fromCharCode(10) + 'cli_auth_credentials_store = "file"', 'cli_auth_credentials_store'), false);
          const crlf = String.fromCharCode(13, 10);
          assert.equal(prependTomlLine(String.fromCharCode(0xfeff) + 'a = 1' + crlf, 'b = 2'), String.fromCharCode(0xfeff) + 'b = 2' + crlf + 'a = 1' + crlf, 'keeps BOM and CRLF');

          // Codex 新账号：创建 config.toml 并写入文件存储
          const freshCodex = path.join(fixtureRoot, 'cred-codex-fresh');
          const built = buildAccountEnv({ cliId: 'codex', configDir: freshCodex });
          assert.equal('env' in built, true);
          assert.equal(read(freshCodex).trim(), 'cli_auth_credentials_store = "file"');
          assert.equal(fs.readdirSync(freshCodex).some((name) => name.includes('oneai-')), false, 'no temp file left behind');
          buildAccountEnv({ cliId: 'codex', configDir: freshCodex });
          assert.equal(read(freshCodex).match(/cli_auth_credentials_store/g).length, 1, 'idempotent');

          // 已有 auth.json 的账号：插到顶层，原有表与 CRLF 保留
          const fileLogin = path.join(fixtureRoot, 'cred-codex-file-login');
          fs.mkdirSync(fileLogin, { recursive: true });
          fs.writeFileSync(path.join(fileLogin, 'auth.json'), '{}');
          fs.writeFileSync(path.join(fileLogin, 'config.toml'), 'model = "gpt"' + crlf + '[mcp_servers.x]' + crlf + 'command = "y"' + crlf);
          assert.equal(ensureConfigSetting(fileLogin, setting, false), 'added');
          assert.equal(read(fileLogin), 'cli_auth_credentials_store = "file"' + crlf + 'model = "gpt"' + crlf + '[mcp_servers.x]' + crlf + 'command = "y"' + crlf);

          // 用户已设置（哪怕是 keyring）：不改
          const userChoice = path.join(fixtureRoot, 'cred-codex-user');
          fs.mkdirSync(userChoice, { recursive: true });
          fs.writeFileSync(path.join(userChoice, 'config.toml'), 'cli_auth_credentials_store = "keyring"' + String.fromCharCode(10));
          assert.equal(ensureConfigSetting(userChoice, setting, false), 'present');
          assert.equal(read(userChoice), 'cli_auth_credentials_store = "keyring"' + String.fromCharCode(10));

          // 已在用、却没有 auth.json：登录可能在系统凭据库里，改了会被登出，所以不写
          const keyringLogin = path.join(fixtureRoot, 'cred-codex-keyring');
          fs.mkdirSync(path.join(keyringLogin, 'sessions'), { recursive: true });
          buildAccountEnv({ cliId: 'codex', configDir: keyringLogin });
          assert.equal(fs.existsSync(path.join(keyringLogin, 'config.toml')), false);
          assert.equal(ensureConfigSetting(keyringLogin, setting, false), 'skipped-existing-login');

          // 指向默认目录的账号等同默认账号：不写配置、不加变量
          const defaultDir = path.join(fixtureRoot, 'cred-default');
          assert.deepEqual(applyCredentialIsolation('codex', defaultDir, { freshDir: true, isDefaultDir: true, provided: new Set() }), {});
          assert.equal(fs.existsSync(path.join(defaultDir, 'config.toml')), false);
          assert.deepEqual(applyCredentialIsolation('claude', defaultDir, { freshDir: true, isDefaultDir: true, provided: new Set() }), {});

          // Claude：Console 免 Key 登录的 Anthropic profile 指向账号目录；账号自己设置的不覆盖；全局 ANTHROPIC_PROFILE 不继承
          const claudeDir = path.join(fixtureRoot, 'cred-claude');
          const claude = buildAccountEnv({ cliId: 'claude', configDir: claudeDir });
          if ('env' in claude) {
            assert.equal(claude.env.ANTHROPIC_CONFIG_DIR, path.join(path.resolve(claudeDir), 'anthropic'));
            assert.equal(claude.env.CLAUDE_CONFIG_DIR, path.resolve(claudeDir));
            assert.ok(claude.unset.includes('ANTHROPIC_PROFILE'));
            assert.equal(claude.unset.includes('ANTHROPIC_CONFIG_DIR'), false);
          } else assert.fail(claude.error);
          const claudeOwn = buildAccountEnv({ cliId: 'claude', configDir: claudeDir, env: { anthropic_config_dir: 'D:/shared/anthropic' } });
          if ('env' in claudeOwn) {
            assert.equal(claudeOwn.env.anthropic_config_dir, 'D:/shared/anthropic');
            assert.equal('ANTHROPIC_CONFIG_DIR' in claudeOwn.env, false);
          } else assert.fail(claudeOwn.error);

          // Kimi / Grok：凭据本来就在目录里，不写配置、不加变量
          for (const cliId of ['kimi', 'grok']) {
            const dir = path.join(fixtureRoot, 'cred-' + cliId);
            assert.deepEqual(applyCredentialIsolation(cliId, dir, { freshDir: true, isDefaultDir: false, provided: new Set() }), {});
            assert.equal(fs.existsSync(path.join(dir, 'config.toml')), false);
          }
        });

        test('account directory inspection and path validation reject traversal, roots and incomplete UNC paths', () => {
          const missingDir = path.join(fixtureRoot, 'acc-inspect-missing');
          const emptyDir = path.join(fixtureRoot, 'acc-inspect-empty');
          const filledDir = path.join(fixtureRoot, 'acc-inspect-filled');
          const filePath = path.join(fixtureRoot, 'acc-inspect-file.txt');
          fs.mkdirSync(emptyDir, { recursive: true });
          fs.mkdirSync(filledDir, { recursive: true });
          fs.writeFileSync(path.join(filledDir, 'auth.json'), '{}');
          fs.writeFileSync(filePath, 'not a dir');

          assert.deepEqual(inspectAccountDir(missingDir), {
            resolved: path.resolve(missingDir),
            exists: false,
            isDirectory: false,
            isFile: false,
            hasEntries: false,
          });
          assert.equal(inspectAccountDir(emptyDir).isDirectory, true);
          assert.equal(inspectAccountDir(emptyDir).hasEntries, false);
          assert.equal(inspectAccountDir(filledDir).hasEntries, true);
          assert.equal(inspectAccountDir(filePath).isFile, true);
          assert.equal(inspectAccountDir(filePath).isDirectory, false);

          const suggested = suggestUnusedAccountDir('codex', []);
          assert.equal(typeof suggested, 'string');
          assert.equal(fs.existsSync(suggested!), false);

          const prevWindow = (globalThis as any).window;
          (globalThis as any).window = {
            electronAPI: {
              getHomeDir: () => 'C:/Users/tester',
              getDefaultAccountDirs: () => ({
                codex: 'D:/custom-codex-home',
                claude: 'C:/Users/tester/.claude',
                kimi: 'C:/Users/tester/.kimi-code',
              }),
            },
          };
          try {
            setRendererLanguage('zh-CN');
            assert.equal(normalizeAccountDirPath('C:/Users/tester/./.codex/../.codex-alt', 'C:/Users/tester').key, 'c:\\\\users\\\\tester\\\\.codex-alt');
            assert.equal(normalizeAccountDirPath('\\\\\\\\nas\\\\share\\\\codex-alt', 'C:/Users/tester').valid, true);
            assert.equal(normalizeAccountDirPath('\\\\\\\\nas', 'C:/Users/tester').invalidUnc, true);
            assert.equal(nextAccountName('grok', []), '账号 2');
            assert.equal(nextAccountName('grok', [{ id: 'a', cliId: 'grok', name: '账号 2', configDir: 'x' }, { id: 'b', cliId: 'codex', name: '账号 3', configDir: 'y' }]), '账号 3');
            assert.equal(countEnvLines('# comment\\n\\nHTTPS_PROXY=http://127.0.0.1:7890\\nFOO=bar'), 2);

            assert.match(validateAccount({ cliId: 'codex', name: 'a', configDir: '~', env: '' }, []), /主目录/);
            assert.match(validateAccount({ cliId: 'codex', name: 'a', configDir: 'C:/Users/tester/.codex/..', env: '' }, []), /主目录/);
            assert.match(validateAccount({ cliId: 'codex', name: 'a', configDir: 'C:/', env: '' }, []), /盘符根目录/);
            assert.match(validateAccount({ cliId: 'codex', name: 'a', configDir: 'C:/foo/..', env: '' }, []), /盘符根目录/);
            assert.match(validateAccount({ cliId: 'codex', name: 'a', configDir: '\\\\\\\\only-server', env: '' }, []), /网络路径不完整/);
            assert.match(validateAccount({ cliId: 'codex', name: 'a', configDir: 'D:/custom-codex-home/./sub/..', env: '' }, []), /默认账号/);
            assert.match(
              validateAccount(
                { cliId: 'claude', name: 'b', configDir: 'C:/Users/tester/./.claude-alt//sub/..', env: '' },
                [{ id: 'acc-1', cliId: 'claude', name: 'a', configDir: '~/.claude-alt' }],
              ),
              /已被/,
            );
            assert.equal(validateAccount({ cliId: 'codex', name: 'ok', configDir: '\\\\\\\\nas\\\\share\\\\codex-alt', env: '' }, []), '');
          } finally {
            (globalThis as any).window = prevWindow;
          }
        });

        test('subtitle editing preserves timing, inline styles, metadata and legacy encodings', async () => {
          const cwd = await fsp.mkdtemp(path.join(fixtureRoot, 'subtitle-edit-'));
          const nl = String.fromCharCode(13, 10);
          const bom = String.fromCharCode(0xfeff);
          const vtt = bom + ['WEBVTT', '', 'NOTE ignored --> marker', 'notes', '', 'STYLE', '::cue { color: gold }', '', 'scene-one', '00:00.100 --> 00:01.500 position:20%', '<b>做AI字幕, 示例</b>', '', '00:02.000 --> 00:03.000', '保持不变。', ''].join(nl);
          const [first, second] = extractEditableSubtitles(vtt, 'clip.vtt');
          assert.equal(first.text, '<b>做AI字幕, 示例</b>');
          assert.equal(second.text, '保持不变。');
          const text = mapSubtitleText('clip.vtt', first.text, (part) => fixTypography(part));
          assert.equal(text, '<b>做 AI 字幕，示例</b>');
          assert.equal(applySubtitleTextEdits(vtt, 'clip.vtt', [{ offset: first.offset, text }]), vtt.replace(first.text, text));
          assert.equal(applySubtitleTextEdits(vtt, 'clip.vtt', [{ offset: first.offset, text: 'removed style' }]), null);
          assert.equal(applySubtitleTextEdits(vtt, 'clip.vtt', [{ offset: second.offset, text: 'a' + nl + nl + 'b' }]), null);

          const slash = String.fromCharCode(92);
          const ass = ['[Script Info]', 'Title: keep', '[Events]', 'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
            'Dialogue: 0,0:00:00.10,0:00:01.20,Default,,0,0,0,,{' + slash + 'b1}旧字,整句' + slash + 'N换行', ''].join(nl);
          const [cue] = extractEditableSubtitles(ass, 'clip.ass');
          assert.ok(cue.text.startsWith('{') && cue.text.includes('整句'));
          const assText = cue.text.replace('旧字', '新字');
          assert.equal(applySubtitleTextEdits(ass, 'clip.ass', [{ offset: cue.offset, text: assText }]), ass.replace('旧字', '新字'));

          const file = path.join(cwd, 'clip.vtt');
          await fsp.writeFile(file, vtt, 'utf8');
          const requested = [{ offset: first.offset, text }];
          assert.equal((await saveSubtitleEdits(cwd, file, vtt, requested)).ok, true);
          assert.deepEqual(await fsp.readFile(file), Buffer.from(vtt.replace(first.text, text), 'utf8'));
          assert.equal((await saveSubtitleEdits(cwd, file, vtt, requested)).ok, false);
          await fsp.writeFile(file, vtt);
          const competing = await Promise.all([
            saveSubtitleEdits(cwd, file, vtt, requested),
            savePreview(cwd, file, vtt.replace('保持不变。', '源码修改。'), vtt),
          ]);
          assert.equal(competing.filter((result) => result.ok).length, 1);
          await fsp.writeFile(file, Buffer.from([0x81, 0x82]));
          assert.equal((await saveSubtitleEdits(cwd, file, vtt, requested)).ok, false);
          assert.deepEqual(await fsp.readFile(file), Buffer.from([0x81, 0x82]));
        });

        test('rich Markdown export includes inline formatting and blocks active HTML and unsafe targets', () => {
          const style = { size: 19, leading: 2, gap: 20, spacing: 1, font: 'serif', accent: '#184d75' };
          const article = renderRichExport(['## Heading', '', '> Quote', '', 'Text'].join(String.fromCharCode(10)), { style });
          assert.ok(article.html.includes('font-size:19px') && article.html.includes('border-left:3px solid #184d75'));
          assert.ok(article.document.includes('letter-spacing:1px') && article.document.includes('margin:0 0 20px'));
          for (const bad of [{ size: 500 }, { leading: Infinity }, { font: 'bad' }, { accent: 'red;display:none' }]) {
            assert.equal(renderRichExport('Text', { style: { ...style, ...bad } }).html, renderRichExport('Text').html);
          }
          const text = ['# Heading', '', '> quoted', '', '- first', '', '~~~js', 'a < b', '~~~', '',
            '[website](https://example.com/)', '![Photo](https://example.com/spot.png)', '![Local](./assets/hidden.png)',
            '[blocked](javascript:alert%281%29)', '<script>alert(1)</script>', '<img src=x onerror=alert(1)>'].join(String.fromCharCode(10));
          const result = renderRichMarkdown(text);
          assert.match(result.html, /<h1 style=/);
          assert.match(result.html, /<blockquote style=/);
          assert.match(result.html, /<ul style=/);
          assert.ok(result.html.includes('a &lt; b'));
          assert.ok(result.html.includes('href="https://example.com/"'));
          assert.ok(result.html.includes('<img src="https://example.com/spot.png"'));
          assert.ok(result.html.includes('[Local]') && !result.html.includes('assets/hidden.png'));
          assert.ok(!/<script|href="javascript:|<img[^>]+onerror/.test(result.html));
          assert.match(result.document, /<!doctype html>/);
          assert.ok(result.document.includes('<meta charset="utf-8">'));

          // 排版主题、未核实 [source?] 统计（跳过代码块）与项目内本地安全图片内联
          const nl = String.fromCharCode(10);
          const bt = String.fromCharCode(96);
          const sampleWithSources = [
            '已核实事实，待查数据 [source?]，以及另一处 [SOURCE?]',
            '~~~',
            '[source?]',
            '~~~',
            bt + '[source?]' + bt + ' <!-- [source?] -->',
          ].join(nl);
          assert.equal(countUnverifiedSources(sampleWithSources), 2);
          const columnHtml = renderRichMarkdown(['## Section', '', 'Body'].join(nl), { theme: 'column' }).html;
          const serifHtml = renderRichMarkdown(['## Section', '', 'Body'].join(nl), { theme: 'serif' }).html;
          assert.match(columnHtml, /border-left:4px solid #2563eb/);
          assert.match(serifHtml, /Georgia/);
          assert.ok(
            renderRichMarkdown('![Bad](./a.png)', { resolveImage: () => 'javascript:alert(1)' }).html.includes('[Bad]'),
            'unsafe resolver output is rejected',
          );

          const exportRoot = fs.mkdtempSync(path.join(fixtureRoot, 'rich-export-'));
          const outsideRoot = fs.mkdtempSync(path.join(fixtureRoot, 'rich-outside-'));
          fs.mkdirSync(path.join(exportRoot, 'assets'), { recursive: true });
          fs.mkdirSync(path.join(exportRoot, 'drafts'), { recursive: true });
          const onePxPng = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
          fs.writeFileSync(path.join(exportRoot, 'assets', 'chart.png'), onePxPng);
          fs.writeFileSync(path.join(exportRoot, 'assets', 'evil.svg'), '<svg onload="alert(1)"/>');
          fs.writeFileSync(path.join(outsideRoot, 'secret.png'), onePxPng);
          const exportedRich = renderRichExport(
            ['![图一](../assets/chart.png)', '![矢量](../assets/evil.svg)', '![越界](../../' + path.basename(outsideRoot) + '/secret.png)'].join(nl),
            { theme: 'column', cwd: exportRoot, filePath: 'drafts/post.md' },
          );
          assert.equal(exportedRich.html.includes('<img src="data:image/png;base64,'), true);
          assert.ok(exportedRich.html.includes('[矢量]') && !exportedRich.html.includes('image/svg'), 'SVG is never inlined');
          assert.ok(exportedRich.html.includes('[越界]'), 'files outside project root are blocked');
        });

        test('artifact monitor preserves stable same-name versions and keeps source files unchanged', async () => {
          const cwd = await fsp.mkdtemp(path.join(fixtureRoot, 'artifact-watch-'));
          const external = await fsp.mkdtemp(path.join(fixtureRoot, 'artifact-external-'));
          const output = path.join(cwd, 'out');
          assert.equal((await scanProjectArtifacts(cwd, 'out')).state, 'missing');
          assert.equal((await scanProjectArtifacts(cwd, '../outside')).state, 'invalid');
          await fsp.symlink(external, path.join(cwd, 'escape'), process.platform === 'win32' ? 'junction' : 'dir');
          assert.equal((await scanProjectArtifacts(cwd, 'escape')).state, 'invalid');
          await fsp.mkdir(path.join(output, 'frames'), { recursive: true });
          await fsp.writeFile(path.join(output, 'clip.mp4'), 'original video');
          await fsp.writeFile(path.join(output, 'frames', 'intro.png'), 'original still');
          await fsp.writeFile(path.join(output, 'script.md'), 'ignore me');
          const now = Date.now() + 2500;
          assert.deepEqual((await scanProjectArtifacts(cwd, 'out', now)).items, []);
          const initial = await scanProjectArtifacts(cwd, 'out', now + 2000);
          assert.deepEqual(initial.items.map((item) => item.kind).sort(), ['image', 'video']);
          assert.ok(initial.items.every((item) => item.versions.length === 1));
          await fsp.writeFile(path.join(output, 'clip.mp4'), 'revised video, different size');
          await fsp.utimes(path.join(output, 'clip.mp4'), new Date(1000), new Date(1000));
          const unstable = await scanProjectArtifacts(cwd, 'out', now + 4000);
          const old = unstable.items.find((item) => item.path === 'out/clip.mp4')!;
          assert.match(old.versions[0].previewPath, /oneai-artifacts/);
          assert.equal(await fsp.readFile(path.join(cwd, old.versions[0].previewPath), 'utf8'), 'original video');
          const stable = await scanProjectArtifacts(cwd, 'out', now + 6000);
          const clip = stable.items.find((item) => item.path === 'out/clip.mp4')!;
          assert.equal(clip.versions.length, 2);
          assert.equal(clip.versions[0].previewPath, 'out/clip.mp4');
          assert.equal(clip.versions[1].id, old.versions[0].id);
          assert.ok(clip.versions[0].observedAt >= clip.versions[1].observedAt);
          assert.equal(await fsp.readFile(path.join(output, 'clip.mp4'), 'utf8'), 'revised video, different size');
          const alternate = await scanProjectArtifacts(cwd, 'out/frames', now + 8000);
          assert.deepEqual(alternate.items.map((item) => item.path), ['out/frames/intro.png']);
          if (process.platform === 'win32') {
            const uppercase = await scanProjectArtifacts(cwd, 'OUT', now + 10_000);
            assert.equal(uppercase.items.find((item) => item.path === 'out/clip.mp4')?.versions.length, 2);
          }
          assert.equal((await scanProjectArtifacts(cwd, 'out/clip.mp4')).state, 'invalid');
        });

        test('writing snapshot is scoped to UTF-8 Markdown and takes precedence over Git HEAD', async () => {
          const cwd = await fsp.mkdtemp(path.join(fixtureRoot, 'writing-compare-'));
          const paper = path.join(cwd, '中文稿件.md');
          const git = (...args: string[]) => execFileSync('git', args, { cwd, stdio: 'pipe', windowsHide: true });
          git('init', '-q');
          await fsp.writeFile(paper, 'Committed draft');
          git('add', '--', '中文稿件.md');
          git('-c', 'user.name=OneAI Test', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'fixture');
          assert.equal((await readWritingBaseline(cwd, paper))?.source, 'git');
          assert.equal(await saveWritingSnapshot(cwd, paper, 'Original 中国稿件'), true);
          await fsp.writeFile(paper, 'Updated 中国稿件');
          assert.equal((await readWritingBaseline(cwd, paper))?.text, 'Original 中国稿件');
          assert.equal((await readWritingBaseline(cwd, paper, true))?.text, 'Committed draft');
          assert.equal(await saveWritingSnapshot(cwd, paper, 'a'.repeat(256 * 1024 + 1)), false);
          assert.equal(await saveWritingSnapshot(cwd, 'missing.md', 'invalid'), false);
          assert.equal(await readWritingBaseline(cwd, '../other.md'), null);
          assert.equal(await fsp.readFile(paper, 'utf8'), 'Updated 中国稿件');
        });

        test('writing diff anchors unchanged sentences and compares Han characters and English words', () => {
          const before = '今天晴天。English blue sky! 保留原句。';
          const after = '今天雨天。English gray sky! 保留原句。';
          const changes = diffWriting(before, after);
          assert.deepEqual(changes.filter((item) => item.kind === 'removed').map((item) => item.text), ['晴', 'blue']);
          assert.deepEqual(changes.filter((item) => item.kind === 'added').map((item) => item.text), ['雨', 'gray']);
          assert.equal(changes.filter((item) => item.kind !== 'added').map((item) => item.text).join(''), before);
          assert.equal(changes.filter((item) => item.kind !== 'removed').map((item) => item.text).join(''), after);
          assert.deepEqual(diffWriting('same' + String.fromCharCode(13, 10), 'same' + String.fromCharCode(10)),
            [{ kind: 'equal', text: 'same' + String.fromCharCode(10) }]);
          assert.deepEqual(diffWriting('', 'ok'), [{ kind: 'added', text: 'ok' }]);
          const manyBefore = '甲'.repeat(350);
          const manyAfter = '乙'.repeat(350);
          assert.deepEqual(diffWriting(manyBefore, manyAfter), [{ kind: 'removed', text: manyBefore }, { kind: 'added', text: manyAfter }]);
        });

        test('project actions read safe npm names and manifest entries and validate Remotion arguments', async () => {
          const cwd = await fsp.mkdtemp(path.join(fixtureRoot, 'project-actions-'));
          await fsp.writeFile(path.join(cwd, 'package.json'), JSON.stringify({
            scripts: { qa: 'node qa.js', 'test:unit': 'node test.js', 'a;dir': 'bad', '--silent': 'bad' },
            dependencies: { remotion: '4' },
          }));
          await fsp.writeFile(path.join(cwd, 'oneai.json'), JSON.stringify({ actions: [
            { label: 'Audit', command: 'npm run qa' },
            { label: 'Invalid', command: 'line one' + String.fromCharCode(10) + 'line two' },
          ] }));
          assert.deepEqual(await listProjectActions(cwd), {
            actions: [{ label: 'qa', command: 'npm run qa' }, { label: 'test:unit', command: 'npm run test:unit' }, { label: 'Audit', command: 'npm run qa' }],
            remotion: true, invalidManifest: true,
          });
          assert.equal(await listProjectActions('relative'), null);
          assert.equal(remotionCommand('still', 'Intro', '12'), 'npx --no-install remotion still Intro --frame=12');
          assert.equal(remotionCommand('render', '--help', ''), null);
          assert.equal(remotionCommand('still', 'Intro', '-1'), null);
          assert.deepEqual(parseRemotionCompositions([
            'The following compositions are available:', '', 'Intro    29.97   1920x1080    300 (10.01 sec)', 'Cover         1920x1080    Still',
          ].join(String.fromCharCode(10))), [
            { id: 'Intro', fps: 29.97, frames: 300 }, { id: 'Cover', fps: undefined, frames: 1 },
          ]);
          assert.deepEqual(parseRemotionCompositions('Studio error'), []);
        });

        test('review annotations keep source anchors, time order and safe terminal text and reject conflicting saves', async () => {
          const cwd = await fsp.mkdtemp(path.join(fixtureRoot, 'annotations-'));
          await fsp.writeFile(path.join(cwd, 'story.md'), '# Story');
          const stamp = await readReviewSourceStamp(cwd, 'story.md');
          assert.ok(stamp);
          assert.equal(await readReviewSourceStamp(cwd, '../story.md'), null);
          await fsp.writeFile(path.join(cwd, 'story.md'), '# Revised story');
          assert.notEqual(await readReviewSourceStamp(cwd, 'story.md'), stamp);
          const id = '3d81b92c-c08e-4c97-8ceb-e41bcf123db1';
          const first = { id, note: 'Shorten this', anchor: { kind: 'text' as const, quote: 'Intro', startLine: 2, endLine: 3 } };
          const later = { id: '7d81b92c-c08e-4c97-8ceb-e41bcf123db1', note: 'Cut' + String.fromCharCode(27) + ' this', anchor: { kind: 'text' as const, quote: 'End', startLine: 9 } };
          const prompt = buildAnnotationPrompt([later, first], path.join(cwd, 'story.md'), cwd, 'Revise');
          assert.ok(prompt?.multiline.indexOf('story.md:2-3') < prompt?.multiline.indexOf('story.md:9'));
          assert.ok(!prompt?.singleLine.includes(String.fromCharCode(27)));
          assert.equal(buildAnnotationPrompt([{ ...first, note: '  ' }], 'story.md', cwd, 'Revise'), null);
          assert.equal(videoFrameAt(10.4, 30), 312);
          await fsp.writeFile(path.join(cwd, 'scene.mp4'), '');
          const range = { id, note: 'Trim', anchor: { kind: 'video' as const, seconds: 0.5, endSeconds: 1.5, frame: 15 } };
          for (const endSeconds of [0, 0.5, NaN, Infinity]) {
            assert.equal(await saveAnnotations(cwd, 'scene.mp4', [{ ...range, anchor: { ...range.anchor, endSeconds } }], []), false);
          }
          assert.equal(await saveAnnotations(cwd, 'scene.mp4', [range], []), true);
          assert.deepEqual(await loadAnnotations(cwd, 'scene.mp4'), [range]);
          assert.ok(buildAnnotationPrompt([range], 'scene.mp4', cwd, 'Revise')?.singleLine.includes('0.500 s -- 1.500 s'));
          assert.equal(videoFrameAt(2), undefined);
          assert.deepEqual(await loadAnnotations(cwd, 'story.md'), []);
          assert.equal(await saveAnnotations(cwd, 'story.md', [first], []), true);
          assert.equal(await saveAnnotations(cwd, 'story.md', [later], []), false);
          assert.equal(await saveAnnotations(cwd, 'story.md', [first, first], [first]), false);
          assert.equal(await saveAnnotations(cwd, '../story.md', [first], []), false);
          const raced = await Promise.all([
            saveAnnotations(cwd, 'story.md', [later], [first]),
            saveAnnotations(cwd, 'story.md', [], [first]),
          ]);
          assert.equal(raced.filter(Boolean).length, 1);
          assert.deepEqual(await loadAnnotations(cwd, 'story.md'), raced[0] ? [later] : []);
          assert.equal(await fsp.readFile(path.join(cwd, '.tmp/oneai-annotations/.gitignore'), 'utf8'), '*' + String.fromCharCode(10));
        });

        test('confirmed review requires a recognized empty composer and valid terminal text', () => {
          const ready = { cli: 'codex', status: 'idle' as const, screen: ['› '], cursorLine: '› ', bracketedPaste: true, hasDraft: false };
          assert.equal(reviewWaitReason(ready), null);
          assert.equal(reviewWaitReason({ ...ready, cli: 'claude', cursorLine: '❯ ' }), null);
          assert.equal(reviewWaitReason({ ...ready, cli: 'kimi' }), 'unknown');
          assert.equal(reviewWaitReason({ ...ready, cursorLine: '› unfinished' }), 'unknown');
          assert.equal(reviewWaitReason({ ...ready, bracketedPaste: false }), 'unknown');
          assert.equal(reviewWaitReason({ ...ready, hasDraft: true }), 'draft');
          assert.equal(reviewWaitReason({ ...ready, status: 'running' }), 'busy');
          assert.equal(canSubmitReviewPrompt('Revise the opening.'), true);
          assert.equal(canSubmitReviewPrompt('Revise' + String.fromCharCode(13)), false);
          assert.equal(canSubmitReviewPrompt('x'.repeat(60_001)), false);
          assert.equal(supportsReviewAutoSubmit('codex'), true);
          assert.equal(supportsReviewAutoSubmit('claude'), true);
          assert.equal(supportsReviewAutoSubmit('agy'), false);
          assert.equal(supportsReviewAutoSubmit('kimi'), false);
        });

        test('MP4 frame-rate lookup reads constant video timing and skips variable timing and invalid media', async () => {
          const cwd = await fsp.mkdtemp(path.join(fixtureRoot, 'annotation-fps-'));
          const box = (type: string, ...data: Buffer[]) => {
            const header = Buffer.alloc(8);
            header.writeUInt32BE(8 + data.reduce((sum, item) => sum + item.length, 0));
            header.write(type, 4, 'ascii');
            return Buffer.concat([header, ...data]);
          };
          const mdhd = Buffer.alloc(24);
          mdhd.writeUInt32BE(30000, 12);
          const hdlr = Buffer.alloc(16);
          hdlr.write('vide', 8, 'ascii');
          const stts = Buffer.alloc(16);
          stts.writeUInt32BE(1, 4);
          stts.writeUInt32BE(60, 8);
          stts.writeUInt32BE(1001, 12);
          const movie = () => box('moov', box('trak', box('mdia', box('mdhd', mdhd), box('hdlr', hdlr), box('minf', box('stbl', box('stts', stts))))));
          await fsp.writeFile(path.join(cwd, 'clip.mp4'), Buffer.concat([box('mdat', Buffer.alloc(128)), movie()]));
          assert.equal(await videoFileFrameRate(cwd, 'clip.mp4'), 30000 / 1001);
          stts.writeUInt32BE(2, 4);
          await fsp.writeFile(path.join(cwd, 'variable.mp4'), movie());
          assert.equal(await videoFileFrameRate(cwd, 'variable.mp4'), null);
          await fsp.writeFile(path.join(cwd, 'broken.mp4'), 'bad');
          assert.equal(await videoFileFrameRate(cwd, 'broken.mp4'), null);
          assert.equal(await videoFileFrameRate(cwd, '../clip.mp4'), null);
        });

        test('project workflows: type checks, video and writing templates, Remotion scaffold and detection', async () => {
          assert.equal(isProjectWorkflow('video'), true);
          assert.equal(isProjectWorkflow('Video'), false, 'types are case sensitive');
          assert.equal(isProjectWorkflow(undefined), false);
          assert.equal(effectiveWorkflow(undefined, null), 'code', 'no explicit type and nothing detected means a coding project');
          assert.equal(effectiveWorkflow(undefined, 'video'), 'video', 'detection fills in when nothing was set');
          assert.equal(effectiveWorkflow('code', 'video'), 'code', 'an explicit type wins over detection');
          assert.equal(workflowTemplate('code'), null);
          assert.equal(workflowTemplate(undefined), null);

          // Remotion 识别：dependencies 或 devDependencies 里有 remotion / @remotion/cli；坏 JSON 与其他字段不算
          assert.equal(hasRemotionDependency(JSON.stringify({ dependencies: { remotion: '^4.0.0', react: '18' } })), true);
          assert.equal(hasRemotionDependency(JSON.stringify({ devDependencies: { '@remotion/cli': '4' } })), true);
          assert.equal(hasRemotionDependency(JSON.stringify({ dependencies: { '@remotion/player': '4' } })), false, 'the player alone is not a Remotion video project');
          assert.equal(hasRemotionDependency(JSON.stringify({ peerDependencies: { remotion: '4' } })), false);
          assert.equal(hasRemotionDependency(JSON.stringify({ dependencies: ['remotion'] })), false);
          assert.equal(hasRemotionDependency('{ not json'), false);
          assert.equal(hasRemotionDependency('null'), false);
          // create-video 的项目名规则
          assert.equal(isRemotionProjectName('my-video_1.0'), true);
          assert.equal(isRemotionProjectName('My Video'), false, 'spaces are rejected');
          assert.equal(isRemotionProjectName('视频'), false, 'non-ASCII names are rejected');

          const parentRoot = path.join(fixtureRoot, 'project-workflow-parent');
          fs.mkdirSync(parentRoot, { recursive: true });
          assert.equal(workflowEntryFile('video', 'remotion'), 'script.md');
          assert.equal(workflowEntryFile('video', 'openchatcut'), 'edit-brief.md');
          assert.equal(workflowEntryFile('writing'), 'ideas.md');
          assert.equal(workflowEntryFile('code'), null);
          assert.equal(formatVideoSpec('9:16', 60), '9:16 (1080x1920) · 60 fps');
          assert.equal(hasOpenChatCutAction(JSON.stringify({ actions: [{ label: 'OpenChatCut', command: 'Start-Process app' }] })), true);
          assert.equal(hasOpenChatCutAction(JSON.stringify({ actions: [{ label: 'Test', command: 'npm test' }] })), false);

          // 英文界面：写入英文模板与规格预设
          setLanguage('en');
          const video = await createProjectDirectory({
            parentDir: parentRoot,
            name: 'clip-one',
            initGit: false,
            starterFiles: ['agents', 'readme'],
            workflow: 'video',
            aspectRatio: '16:9',
            fps: 30,
          });
          assert.equal(video.ok, true);
          assert.deepEqual(video.createdFiles, ['assets/', 'out/', 'AGENTS.md', 'script.md', 'README.md']);
          const videoAgents = fs.readFileSync(path.join(video.path!, 'AGENTS.md'), 'utf8');
          const videoScript = fs.readFileSync(path.join(video.path!, 'script.md'), 'utf8');
          assert.equal(videoAgents.includes('video project') && videoAgents.includes('16:9 (1920x1080) · 30 fps'), true, 'the video AGENTS.md replaces the generic one and embeds format preset');
          assert.equal(videoScript.startsWith('# clip-one: script') && videoScript.includes('16:9 (1920x1080) · 30 fps'), true);
          assert.equal(fs.statSync(path.join(video.path!, 'out')).isDirectory(), true);

          // 中文界面：写入中文起始模板（视频剪辑与写作）
          setLanguage('zh-CN');
          const editOptions = { parentDir: parentRoot, name: '素材剪辑', workflow: 'video', videoWorkflow: 'openchatcut', aspectRatio: '9:16', fps: 60, scaffold: true };
          const edit = await createProjectDirectory(editOptions);
          assert.equal(edit.ok, true);
          assert.equal(edit.scaffold, undefined, 'OpenChatCut does not run the Remotion scaffold even if requested');
          assert.deepEqual(edit.createdFiles, ['assets/', 'out/', 'AGENTS.md', 'edit-brief.md', 'oneai.json']);
          const editBrief = fs.readFileSync(path.join(edit.path!, 'edit-brief.md'), 'utf8');
          assert.equal(editBrief.startsWith('# 素材剪辑：剪辑简报') && editBrief.includes('9:16 (1080x1920) · 60 fps'), true);
          const editActions = await listProjectActions(edit.path!);
          assert.equal(editActions?.invalidManifest, false);
          assert.equal(editActions?.remotion, false);
          assert.equal(editActions?.actions[0]?.label, 'OpenChatCut');
          assert.equal((await createProjectDirectory(editOptions)).ok, false, 'an existing edit project is preserved');
          // 写作项目（中文模板）
          const writing = await createProjectDirectory({ parentDir: parentRoot, name: 'essay-one', initGit: false, workflow: 'writing' });
          assert.deepEqual(writing.createdFiles, ['drafts/', 'final/', 'assets/', 'AGENTS.md', 'ideas.md']);
          const writingAgents = fs.readFileSync(path.join(writing.path!, 'AGENTS.md'), 'utf8');
          assert.equal(writingAgents.includes('严禁编造事实') && writingAgents.includes('[source?]'), true);
          // 英文写作模板校验
          assert.match(workflowTemplate('writing', undefined, { language: 'en' })!.files[0].content('en-essay'), /Do not invent facts/);
          // 未知类型当作编程项目，不写专属文件
          const bogus = await createProjectDirectory({ parentDir: parentRoot, name: 'plain-one', initGit: false, workflow: 'podcast' });
          assert.equal(bogus.ok, true);
          assert.deepEqual(fs.readdirSync(bogus.path!), []);

          // 脚手架：只建空目录，不写起始文件、不 git init；只对视频项目生效
          let gitRuns = 0;
          const scaffold = await createProjectDirectory(
            { parentDir: parentRoot, name: 'remotion-one', initGit: true, starterFiles: ['readme'], workflow: 'video', scaffold: true },
            async () => { gitRuns += 1; },
          );
          assert.equal(scaffold.ok, true);
          assert.equal(scaffold.scaffold, true);
          assert.equal(gitRuns, 0, 'create-video handles Git itself');
          assert.deepEqual(fs.readdirSync(scaffold.path!), [], 'create-video needs an empty folder');
          const badName = await createProjectDirectory({ parentDir: parentRoot, name: 'My Clip', workflow: 'video', scaffold: true });
          assert.equal(badName.ok, false);
          assert.match(badName.error || '', /Remotion/);
          assert.equal(fs.existsSync(path.join(parentRoot, 'My Clip')), false, 'a rejected scaffold name creates nothing');
          const writingScaffold = await createProjectDirectory({ parentDir: parentRoot, name: 'essay two', workflow: 'writing', scaffold: true });
          assert.equal(writingScaffold.ok, true, 'scaffold is ignored outside video projects');
          assert.equal(writingScaffold.scaffold, undefined);
          assert.ok(fs.readdirSync(writingScaffold.path!).includes('ideas.md'));

          // 自动识别：Remotion 依赖、OpenChatCut / 分镜视频项目、写作项目；普通代码仓库（含 package.json）不误判为写作项目
          fs.writeFileSync(path.join(scaffold.path!, 'package.json'), JSON.stringify({ dependencies: { remotion: '4' } }));
          assert.equal(await detectProjectWorkflow(scaffold.path), 'video');
          assert.equal(await detectProjectWorkflow(video.path), 'video', 'script.md + out/ detected as video project');
          assert.equal(await detectProjectWorkflow(edit.path), 'video', 'OpenChatCut edit-brief.md detected as video project');
          assert.equal(await detectProjectWorkflow(writing.path), 'writing', 'drafts/ + final/ + ideas.md detected as writing project');
          const codeWithDrafts = path.join(parentRoot, 'node-app-with-drafts');
          fs.mkdirSync(path.join(codeWithDrafts, 'drafts'), { recursive: true });
          fs.mkdirSync(path.join(codeWithDrafts, 'final'), { recursive: true });
          fs.writeFileSync(path.join(codeWithDrafts, 'package.json'), JSON.stringify({ name: 'web-app', dependencies: { react: '18' } }));
          assert.equal(await detectProjectWorkflow(codeWithDrafts), null, 'a Node repository with package.json is not misdetected as writing');
          fs.writeFileSync(path.join(bogus.path!, 'package.json'), '{ broken');
          assert.equal(await detectProjectWorkflow(bogus.path), null);
          assert.equal(await detectProjectWorkflow(path.join(parentRoot, 'missing')), null);
          assert.equal(await detectProjectWorkflow(''), null);
          assert.equal(await detectProjectWorkflow(42), null);
          const huge = path.join(parentRoot, 'huge-one');
          fs.mkdirSync(huge);
          fs.writeFileSync(path.join(huge, 'package.json'), JSON.stringify({ dependencies: { remotion: '4' }, pad: 'x'.repeat(600 * 1024) }));
          assert.equal(await detectProjectWorkflow(huge), null, 'oversized package.json is not read');

          // 侧栏文件夹：设置类型、保存后只恢复合法值
          const folders = [{ path: 'D:/a', isExpanded: true }, { path: 'D:/b', isExpanded: false, pinned: true }];
          const typed = setFolderWorkflow(folders, 'd:/A', 'writing');
          assert.equal(typed[0].workflow, 'writing');
          assert.equal(typed[1], folders[1], 'other folders are untouched');
          assert.equal(setFolderWorkflow(folders, 'D:/missing', 'video'), folders);
          const restored = normalizeFolderState({ tasks: [], folders: [{ path: 'D:/a', isExpanded: true, workflow: 'video' }, { path: 'D:/b', isExpanded: true, workflow: 'podcast' }] }, 'D:/a');
          assert.equal(restored.folders.find((item) => item.path === 'D:/a').workflow, 'video');
          assert.ok(!('workflow' in restored.folders.find((item) => item.path === 'D:/b')), 'unknown saved types are dropped');
        });

        test('project-create validates names, creates directories, handles git init and existing folders', async () => {
          setLanguage('zh-CN');
          const parentRoot = path.join(fixtureRoot, 'project-create-parent');
          fs.mkdirSync(parentRoot, { recursive: true });
          const existingFile = path.join(parentRoot, 'plain-file.txt');
          fs.writeFileSync(existingFile, 'hello');

          // 名称校验
          assert.equal(validateProjectName('   ').ok, false);
          assert.equal(validateProjectName('a/b').ok, false);
          assert.equal(validateProjectName('..').ok, false);
          assert.equal(validateProjectName('bad:name').ok, false);
          assert.equal(validateProjectName('trailing.').ok, false);
          assert.equal(validateProjectName('CON').ok, false);
          assert.equal(validateProjectName('my-app').ok, true);

          // 已有目录校验（支持去掉首尾引号）
          const validDir = await validateWorkspaceDirectory('"' + parentRoot + '"');
          assert.equal(validDir.ok, true);
          assert.equal(validDir.path, path.resolve(parentRoot));
          assert.equal((await validateWorkspaceDirectory(existingFile)).ok, false);
          assert.equal((await validateWorkspaceDirectory(path.join(parentRoot, 'not-exists'))).ok, false);
          assert.equal((await validateWorkspaceDirectory('relative/dir')).ok, false);

          // 创建新项目（不初始化 Git）
          const created = await createProjectDirectory({ parentDir: parentRoot, name: 'alpha-app', initGit: false });
          assert.equal(created.ok, true);
          assert.equal(created.gitInitialized, false);
          assert.equal(created.path, path.join(path.resolve(parentRoot), 'alpha-app'));
          assert.equal(fs.statSync(created.path!).isDirectory(), true);

          // 重名目录拒绝覆盖
          const duplicate = await createProjectDirectory({ parentDir: parentRoot, name: 'alpha-app', initGit: false });
          assert.equal(duplicate.ok, false);
          assert.match(duplicate.error || '', /已存在/);

          // 重名文件同样拒绝
          const dupFile = await createProjectDirectory({ parentDir: parentRoot, name: 'plain-file.txt', initGit: false });
          assert.equal(dupFile.ok, false);

          // 创建新项目并初始化 Git（成功）
          const gitCalledDirs: string[] = [];
          const withGit = await createProjectDirectory(
            { parentDir: parentRoot, name: 'beta-git', initGit: true },
            async (dir) => { gitCalledDirs.push(dir); },
          );
          assert.equal(withGit.ok, true);
          assert.equal(withGit.gitInitialized, true);
          assert.equal(withGit.gitWarning, undefined);
          assert.deepEqual(gitCalledDirs, [path.join(path.resolve(parentRoot), 'beta-git')]);

          // Git 初始化失败时目录仍保留并给出提醒
          const gitFailed = await createProjectDirectory(
            { parentDir: parentRoot, name: 'gamma-nogit', initGit: true },
            async () => {
              const err = new Error('spawn git ENOENT') as NodeJS.ErrnoException;
              err.code = 'ENOENT';
              throw err;
            },
          );
          assert.equal(gitFailed.ok, true);
          assert.equal(gitFailed.gitInitialized, false);
          assert.match(gitFailed.gitWarning || '', /未检测到 Git/);
          assert.equal(fs.statSync(gitFailed.path!).isDirectory(), true);

          // 起始文件：按选择写入 README / .gitignore / AGENTS.md，未知项忽略
          const withFiles = await createProjectDirectory({ parentDir: parentRoot, name: 'delta-files', initGit: false, starterFiles: ['readme', 'gitignore', 'agents', 'bogus', 'readme'] });
          assert.equal(withFiles.ok, true);
          assert.deepEqual(withFiles.createdFiles, ['README.md', '.gitignore', 'AGENTS.md']);
          assert.equal(fs.readFileSync(path.join(withFiles.path!, 'README.md'), 'utf8'), '# delta-files\\n');
          assert.match(fs.readFileSync(path.join(withFiles.path!, '.gitignore'), 'utf8'), /node_modules\\//);
          assert.match(fs.readFileSync(path.join(withFiles.path!, 'AGENTS.md'), 'utf8'), /^# delta-files/);
          assert.equal(withFiles.gitWarning, undefined);
          const noFiles = await createProjectDirectory({ parentDir: parentRoot, name: 'epsilon-empty', initGit: false, starterFiles: 'readme' });
          assert.equal(noFiles.ok, true);
          assert.equal(noFiles.createdFiles, undefined);
          assert.deepEqual(fs.readdirSync(noFiles.path!), []);
          // 起始文件与 Git 一起：先写文件再 git init
          const order: string[] = [];
          const filesThenGit = await createProjectDirectory(
            { parentDir: parentRoot, name: 'zeta-both', initGit: true, starterFiles: ['readme'] },
            async (dir) => { order.push(fs.existsSync(path.join(dir, 'README.md')) ? 'readme-before-git' : 'git-first'); },
          );
          assert.equal(filesThenGit.gitInitialized, true);
          assert.deepEqual(order, ['readme-before-git']);

          // 新添加的项目放在侧栏最顶部；已有项目保持原位，只按需展开
          const existingFolders = [{ path: 'D:/a', isExpanded: true }, { path: 'D:/b', isExpanded: false }];
          assert.deepEqual(ensureFolder(existingFolders, 'D:/new').map((item) => item.path), ['D:/new', 'D:/a', 'D:/b'], 'a newly added project goes to the top');
          assert.equal(ensureFolder(existingFolders, 'd:/A'), existingFolders, 'an existing folder (any case) keeps its place');
          assert.deepEqual(ensureFolder(existingFolders, 'D:/b', true).map((item) => [item.path, item.isExpanded]), [['D:/a', true], ['D:/b', true]], 'expand opens an existing folder in place');
          // 置顶：置顶的项目始终在最前，可以取消；新项目排在置顶项目之后；拖动只在同组内生效
          const paths = (list) => list.map((item) => item.path + (item.pinned ? '*' : ''));
          const abc = [{ path: 'D:/a', isExpanded: true }, { path: 'D:/b', isExpanded: true }, { path: 'D:/c', isExpanded: true }];
          const pinnedC = togglePinFolder(abc, 'd:/C');
          assert.deepEqual(paths(pinnedC), ['D:/c*', 'D:/a', 'D:/b'], 'pinning moves the folder to the top and marks it');
          const pinnedCB = togglePinFolder(pinnedC, 'D:/b');
          assert.deepEqual(paths(pinnedCB), ['D:/b*', 'D:/c*', 'D:/a'], 'a newly pinned folder goes above earlier pinned ones');
          assert.deepEqual(paths(togglePinFolder(pinnedCB, 'D:/b')), ['D:/c*', 'D:/b', 'D:/a'], 'unpinning moves the folder to the top of the unpinned group');
          assert.ok(!('pinned' in togglePinFolder(pinnedC, 'D:/c')[0]), 'unpinning removes the flag instead of storing false');
          assert.equal(togglePinFolder(abc, 'D:/missing'), abc, 'unknown folder leaves the list unchanged');
          assert.deepEqual(paths(ensureFolder(pinnedC, 'D:/new')), ['D:/c*', 'D:/new', 'D:/a', 'D:/b'], 'a new project goes right after the pinned ones');
          assert.equal(reorderFolders(pinnedC, 'D:/a', 'D:/c'), pinnedC, 'an unpinned folder cannot be dragged above a pinned one');
          assert.equal(reorderFolders(pinnedC, 'D:/c', 'D:/b'), pinnedC, 'a pinned folder cannot be dragged into the unpinned group');
          assert.deepEqual(paths(reorderFolders(pinnedC, 'D:/b', 'D:/a')), ['D:/c*', 'D:/b', 'D:/a'], 'reordering inside a group still works');
          const restored = normalizeFolderState({ tasks: [], folders: [{ path: 'D:/a', isExpanded: true }, { path: 'D:/b', isExpanded: false, pinned: true }, { path: 'D:/c', isExpanded: true, pinned: 'yes' }] }, 'D:/a');
          assert.deepEqual(paths(restored.folders), ['D:/b*', 'D:/a', 'D:/c'], 'saved pins are restored on top and only a literal true counts');
          // 无人观看时暂停装饰动画：隐藏、失焦或超过空闲时长；边界正好等于空闲时长时算空闲
          const watching = { hidden: false, focused: true, lastInputAt: 1_000, now: 1_000 + MOTION_IDLE_MS - 1 };
          assert.equal(shouldPauseMotion(watching), false, 'a focused, recently used window keeps animating');
          assert.equal(shouldPauseMotion({ ...watching, now: 1_000 + MOTION_IDLE_MS }), true, 'reaching the idle threshold pauses');
          assert.equal(shouldPauseMotion({ ...watching, focused: false }), true, 'losing focus pauses');
          assert.equal(shouldPauseMotion({ ...watching, hidden: true }), true, 'a hidden window pauses');
          assert.equal(shouldPauseMotion({ ...watching, now: 1_500 }, 500), true, 'a custom idle threshold is honored');
          assert.equal(msUntilIdle(1_000, 1_000), MOTION_IDLE_MS, 'just after input the full idle time remains');
          assert.equal(msUntilIdle(1_000, 1_000 + MOTION_IDLE_MS + 5), 0, 'an already idle window never yields a negative delay');
          // 默认父目录推导：已有项目取父目录，非侧栏目录保留原样，已记忆目录优先
          assert.equal(
            suggestProjectParentDir('D:\\\\GitHub\\\\OneAI', [{ path: 'D:\\\\GitHub\\\\OneAI' }]),
            'D:\\\\GitHub',
          );
          assert.equal(
            suggestProjectParentDir('D:\\\\OneAI', [{ path: 'D:\\\\OneAI' }]),
            'D:\\\\',
          );
          assert.equal(
            suggestProjectParentDir('C:\\\\Users\\\\tester', []),
            'C:\\\\Users\\\\tester',
          );
          assert.equal(
            suggestProjectParentDir('D:\\\\GitHub\\\\OneAI', [{ path: 'D:\\\\GitHub\\\\OneAI' }], 'E:\\\\Projects'),
            'E:\\\\Projects',
          );
        });

        test('sqlite-reader parses DDL columns, WAL commits, overflow strings and fallback tables', async () => {
          const cols = parseCreateTableColumns('CREATE TABLE \`session_v2\` (\`id\` text PRIMARY KEY, \`title\` text, \`note\` text DEFAULT "a,b", CONSTRAINT \`fk\` FOREIGN KEY (\`id\`) REFERENCES \`x\`(\`id\`))');
          assert.deepEqual(cols.map((c) => c.name), ['id', 'title', 'note']);

          const sqliteMod = (() => {
            try { return require('node:sqlite'); } catch { return null; }
          })();
          if (!sqliteMod?.DatabaseSync) return;

          const dbFile = path.join(fixtureRoot, 'sqlite-reader-wal.db');
          const db = new sqliteMod.DatabaseSync(dbFile);
          db.exec('PRAGMA journal_mode = WAL;');
          db.exec('CREATE TABLE items (pk INTEGER PRIMARY KEY, name TEXT, payload TEXT, score REAL, flag INTEGER);');
          const longText = '中文长文本溢出测试-'.repeat(420);
          db.prepare('INSERT INTO items (name, payload, score, flag) VALUES (?, ?, ?, ?)').run('alpha', longText, 3.5, 1);
          db.prepare('INSERT INTO items (name, payload, score, flag) VALUES (?, ?, ?, ?)').run('beta', 'from-wal', -2.25, 0);
          // 保持连接打开（数据停留在 -wal 尚未 checkpoint）以验证 WAL 帧叠加读取
          try {
            const res = await readSqliteTable(dbFile, ['missing_table', 'items']);
            assert.equal(res?.table, 'items');
            assert.equal(res?.rows.length, 2);
            assert.equal(res?.rows[0].pk, 1);
            assert.equal(res?.rows[0].name, 'alpha');
            assert.equal(res?.rows[0].payload, longText);
            assert.equal(res?.rows[0].score, 3.5);
            assert.equal(res?.rows[0].flag, 1);
            assert.equal(res?.rows[1].pk, 2);
            assert.equal(res?.rows[1].name, 'beta');
            assert.equal(res?.rows[1].payload, 'from-wal');
            assert.equal(res?.rows[1].score, -2.25);
            assert.equal(res?.rows[1].flag, 0);
          } finally {
            db.close();
          }

          assert.equal(await readSqliteTable(path.join(fixtureRoot, 'missing.db'), ['items']), null);
        });

        test('session-history lists Antigravity CLI and OpenCode sessions with proper filtering and resume commands', async () => {
          const sqliteMod = (() => {
            try { return require('node:sqlite'); } catch { return null; }
          })();
          if (!sqliteMod?.DatabaseSync) return;

          // 1. Antigravity CLI conversation_summaries.db (only conversations/*.db count as live sessions; leftover brain/<id> dirs after clean are ignored)
          const agyRoot = path.join(fixtureRoot, 'agy-home');
          await fsp.mkdir(path.join(agyRoot, 'conversations'), { recursive: true });
          await fsp.mkdir(path.join(agyRoot, 'brain', 'agy-cli-1'), { recursive: true });
          await fsp.mkdir(path.join(agyRoot, 'brain', 'agy-cleaned-1'), { recursive: true });
          await fsp.writeFile(path.join(agyRoot, 'conversations', 'agy-cli-1.db'), '');
          await fsp.writeFile(path.join(agyRoot, 'conversations', 'agy-cli-2.db'), '');
          await fsp.writeFile(path.join(agyRoot, 'conversations', 'agy-ide-1.db'), '');
          await fsp.writeFile(path.join(agyRoot, 'conversations', 'agy-child-1.db'), '');
          await fsp.writeFile(
            path.join(agyRoot, 'history.jsonl'),
            JSON.stringify({ conversationId: 'agy-cli-2', workspace: 'E:/Fallback/Workspace', display: 'fallback' }) + '\\n',
          );
          const agyDb = new sqliteMod.DatabaseSync(path.join(agyRoot, 'conversation_summaries.db'));
          agyDb.exec(\`
            PRAGMA journal_mode = WAL;
            CREATE TABLE conversation_summaries (
              conversation_id TEXT PRIMARY KEY,
              title TEXT NOT NULL DEFAULT '',
              preview TEXT NOT NULL DEFAULT '',
              last_modified_time DATETIME NOT NULL,
              workspace_uris TEXT NOT NULL,
              parent_conversation_id TEXT NOT NULL DEFAULT '',
              nesting_depth INTEGER NOT NULL DEFAULT 0,
              app_data_dir TEXT NOT NULL DEFAULT ''
            );
          \`);
          const insertAgy = agyDb.prepare(
            'INSERT INTO conversation_summaries VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
          );
          insertAgy.run('agy-cli-1', '中文项目排查', 'preview-1', '2026-12-02 15:19:09.3100635+00:00', '["file:///E:/%E9%A1%B9%E7%9B%AE/OneAI"]', '', 0, 'antigravity-cli');
          insertAgy.run('agy-cli-2', '', '用预览当标题', '2026-12-02 14:00:00+00:00', '', '', 0, 'antigravity-cli');
          insertAgy.run('agy-cleaned-1', 'Cleaned But Brain Kept', 'cleaned', '2026-12-02 15:10:00+00:00', '["file:///D:/Cleaned"]', '', 0, 'antigravity-cli');
          insertAgy.run('agy-ide-1', 'IDE Session', 'ide', '2026-12-02 15:00:00+00:00', '["file:///D:/IDE"]', '', 0, 'antigravity');
          insertAgy.run('agy-child-1', 'Subagent', 'sub', '2026-12-02 15:00:00+00:00', '["file:///D:/Sub"]', 'agy-cli-1', 1, 'antigravity-cli');
          insertAgy.run('agy-orphan-1', 'Deleted', 'gone', '2026-12-02 15:00:00+00:00', '["file:///D:/Gone"]', '', 0, 'antigravity-cli');
          try {
            const agyList = await listAgySessions(agyRoot);
            assert.equal(agyList.length, 2);
            assert.equal(agyList[0].id, 'agy-cli-1');
            assert.equal(agyList[0].title, '中文项目排查');
            assert.equal(agyList[0].cwd.includes('项目'), true);
            assert.equal(agyList[0].command, 'agy --resume agy-cli-1');
            assert.equal(agyList[1].id, 'agy-cli-2');
            assert.equal(agyList[1].title, '用预览当标题');
            assert.equal(agyList[1].cwd.includes('Fallback'), true);

            // Batch deletion invokes agy once for existing .db files, verifies removal on disk (keeping brain/ intact),
            // and marks skipped active conversations as failed even when agy exits 0.
            const calls: string[][] = [];
            const batchRes = await deleteSessionHistory(
              [{ cliId: 'agy', id: 'agy-cli-1' }, { cliId: 'agy', id: 'agy-cli-2' }],
              {
                runAgyClean: async (ids) => {
                  calls.push(ids);
                  if (ids.includes('agy-cli-1')) {
                    await fsp.rm(path.join(agyRoot, 'conversations', 'agy-cli-1.db'), { force: true });
                  }
                  // Simulate agy-cli-2 being active/skipped while agy exits 0
                  return true;
                },
              },
            );
            assert.deepEqual(calls, [['agy-cli-1', 'agy-cli-2']]);
            assert.deepEqual(batchRes, { deleted: 1, failed: 1 });
            const afterDelete = await listAgySessions(agyRoot);
            assert.deepEqual(afterDelete.map((item) => item.id), ['agy-cli-2']);

            // Retrying agy-cli-2 once closed succeeds and removes it from the list
            const retryRes = await deleteSessionHistory(
              [{ cliId: 'agy', id: 'agy-cli-2' }],
              {
                runAgyClean: async (ids) => {
                  for (const id of ids) {
                    await fsp.rm(path.join(agyRoot, 'conversations', id + '.db'), { force: true });
                  }
                  return true;
                },
              },
            );
            assert.deepEqual(retryRes, { deleted: 1, failed: 0 });
            assert.deepEqual(await listAgySessions(agyRoot), []);
          } finally {
            agyDb.close();
          }

          // 2. OpenCode opencode.db (session_v2 + WAL, filtering child & archived sessions)
          const ocDbPath = path.join(fixtureRoot, 'opencode.db');
          const ocDb = new sqliteMod.DatabaseSync(ocDbPath);
          ocDb.exec(\`
            PRAGMA journal_mode = WAL;
            CREATE TABLE session_v2 (
              id TEXT PRIMARY KEY,
              parent_id TEXT,
              directory TEXT NOT NULL,
              title TEXT,
              time_created INTEGER NOT NULL,
              time_updated INTEGER NOT NULL,
              time_archived INTEGER
            );
          \`);
          const insertOc = ocDb.prepare('INSERT INTO session_v2 VALUES (?, ?, ?, ?, ?, ?, ?)');
          insertOc.run('ses_main_001', null, 'C:/Users/demo/project', 'OpenCode 主会话', 1795677615642, 1795678392818, null);
          insertOc.run('ses_child_002', 'ses_main_001', 'C:/Users/demo/project', 'Child', 1795677615642, 1795678392900, null);
          insertOc.run('ses_arch_003', null, 'C:/Users/demo/project', 'Archived', 1795677615642, 1795678392950, 1795678392999);
          try {
            const ocList = await listOpencodeSessions(ocDbPath);
            assert.equal(ocList.length, 1);
            assert.equal(ocList[0].id, 'ses_main_001');
            assert.equal(ocList[0].cliId, 'opencode');
            assert.equal(ocList[0].title, 'OpenCode 主会话');
            assert.equal(ocList[0].command, 'opencode --session ses_main_001');
          } finally {
            ocDb.close();
          }
        });

        test('restReminderVoice maps localized audio assets, ships all 39 MP3s, and replaces playback cleanly', async () => {
          assert.equal(resolveRestReminderAudioPath(1, 'zh-CN'), './audio/rest-reminder/zh-CN/1.mp3');
          assert.equal(resolveRestReminderAudioPath(12, 'zh-TW'), './audio/rest-reminder/zh-TW/12.mp3');
          assert.equal(resolveRestReminderAudioPath(3, 'en'), './audio/rest-reminder/en/3.mp3');
          assert.equal(resolveRestReminderAudioPath(13, 'zh-CN'), './audio/rest-reminder/zh-CN/long.mp3');
          assert.equal(resolveRestReminderAudioPath(0, 'en'), './audio/rest-reminder/en/long.mp3');
          assert.equal(resolveRestReminderAudioPath(Number.NaN, 'zh-TW'), './audio/rest-reminder/zh-TW/long.mp3');

          // Verify all 39 offline MP3 files exist and start with valid MP3/ID3 headers
          for (const lang of ['zh-CN', 'zh-TW', 'en'] as const) {
            for (const slot of ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12', 'long']) {
              const abs = path.join(process.cwd(), 'public', 'audio', 'rest-reminder', lang, slot + '.mp3');
              const buf = fs.readFileSync(abs);
              assert.ok(buf.length > 5_000, 'Expected non-empty MP3: ' + abs);
              const isId3 = buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33;
              const isMpegFrame = buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0;
              assert.ok(isId3 || isMpegFrame, 'Expected valid MP3 header: ' + abs);
            }
          }

          // Verify playback lifecycle with mock Audio: overlapping calls pause the previous one, and failures return false
          const originalAudio = (globalThis as { Audio?: unknown }).Audio;
          const created: Array<{ src: string; paused: boolean; volume: number }> = [];
          let shouldReject = false;
          class MockAudio {
            src: string;
            preload = '';
            volume = 1;
            currentTime = 0;
            paused = false;
            constructor(src: string) {
              this.src = src;
              created.push(this);
            }
            addEventListener() {}
            pause() {
              this.paused = true;
            }
            play() {
              return shouldReject ? Promise.reject(new Error('blocked')) : Promise.resolve();
            }
          }
          (globalThis as { Audio?: unknown }).Audio = MockAudio;
          try {
            assert.equal(await playRestReminderVoice(1, 'zh-CN'), true);
            assert.equal(created.length, 1);
            assert.equal(created[0].src, './audio/rest-reminder/zh-CN/1.mp3');
            assert.equal(created[0].paused, false);

            assert.equal(await playRestReminderVoice(2, 'en', 0.5), true);
            assert.equal(created[0].paused, true);
            assert.equal(created[1].src, './audio/rest-reminder/en/2.mp3');
            assert.equal(created[1].volume, 0.5);

            stopRestReminderVoice();
            assert.equal(created[1].paused, true);

            shouldReject = true;
            assert.equal(await playRestReminderVoice(1, 'zh-CN'), false);
          } finally {
            stopRestReminderVoice();
            (globalThis as { Audio?: unknown }).Audio = originalAudio;
          }
        });

        test('docx pagination parses page breaks, rendered breaks, style pageBreakBefore, sections and paginates by height', () => {
          const styleXml = [
            '<w:styles>',
            '<w:style w:type="paragraph" w:styleId="Chapter"><w:name w:val="Heading 1"/><w:pPr><w:pageBreakBefore/></w:pPr></w:style>',
            '<w:style w:type="paragraph" w:styleId="SubChapter"><w:basedOn w:val="Chapter"/></w:style>',
            '</w:styles>',
          ].join('');
          const breakStyles = parseStylePageBreaks(styleXml);
          assert.ok(breakStyles.has('Chapter') && breakStyles.has('SubChapter'));

          const xml = [
            '<w:document><w:body>',
            '<w:p><w:pPr><w:pStyle w:val="Chapter"/></w:pPr><w:r><w:t>第一章</w:t></w:r></w:p>',
            '<w:p><w:r><w:t>前半</w:t><w:br w:type="page"/><w:t>后半</w:t></w:r></w:p>',
            '<w:p><w:r><w:lastRenderedPageBreak/><w:t>紧跟手动分页不重复空页</w:t></w:r></w:p>',
            '<w:p><w:r><w:br w:type="page"/></w:r></w:p>',
            '<w:p><w:r><w:lastRenderedPageBreak/><w:t>被冗余软分页合并后的新页</w:t></w:r></w:p>',
            '<w:p><w:pPr><w:pStyle w:val="SubChapter"/><w:pageBreakBefore w:val="0"/></w:pPr><w:r><w:t>关闭继承分页</w:t></w:r></w:p>',
            '<w:p><w:pPr><w:pStyle w:val="SubChapter"/></w:pPr><w:r><w:t>第二章</w:t></w:r></w:p>',
            '<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr><w:r><w:t>列表前半</w:t><w:lastRenderedPageBreak/><w:t>列表续段</w:t></w:r></w:p>',
            '<w:tbl>',
            '<w:tr><w:tc><w:p><w:r><w:t>R1</w:t></w:r></w:p></w:tc></w:tr>',
            '<w:tr><w:tc><w:p><w:r><w:lastRenderedPageBreak/><w:t>R2</w:t></w:r></w:p></w:tc></w:tr>',
            '</w:tbl>',
            '<w:p><w:pPr><w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1800" w:bottom="1440" w:left="1800"/></w:sectPr></w:pPr><w:r><w:t>第一节末</w:t></w:r></w:p>',
            '<w:p><w:pPr><w:sectPr><w:type w:val="continuous"/><w:pgSz w:w="11906" w:h="16838" w:orient="landscape"/></w:sectPr></w:pPr><w:r><w:t>横向节内连续分节</w:t></w:r></w:p>',
            '<w:p><w:r><w:t>尾段</w:t></w:r></w:p>',
            '<w:p><w:r><w:br w:type="page"/></w:r></w:p>',
            '<w:sectPr><w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/><w:pgMar w:top="1000" w:right="1000" w:bottom="1000" w:left="1000"/></w:sectPr>',
            '</w:body></w:document>',
          ].join('');
          const parsed = parseDocumentXml(xml, {
            styles: parseStyles(styleXml),
            numbering: new Map([['1', [true]]]),
            images: new Map(),
            pageBreakStyles: breakStyles,
          });
          assert.deepEqual(parsed.page, { width: 11906, height: 16838, margins: [1440, 1800, 1440, 1800] }, 'first section page setup is extracted');
          assert.notEqual(parsed.blocks[0].type, 'page-break', 'leading pageBreakBefore does not create an empty first page');
          assert.notEqual(parsed.blocks[parsed.blocks.length - 1].type, 'page-break', 'trailing isolated page break is stripped');
          const hard = splitDocxHardPages(parsed.blocks, parsed.page);
          assert.equal(hard.hasRenderedBreaks, true);
          assert.equal(hard.pages.length, 8, 'manual, style, rendered (para & table) and non-continuous section breaks split pages without empty pages');
          assert.equal(hard.pages[5].items[0].block.type === 'paragraph' && hard.pages[5].items[0].block.list, undefined, 'continued paragraph after rendered break does not repeat list marker');
          assert.equal(hard.pages[6].items[0].block.type === 'table' && hard.pages[6].items[0].block.rows[0][0], 'R2', 'table splits onto next page on rendered break');
          assert.ok(hard.pages[7].page.width > hard.pages[7].page.height, 'landscape orientation swaps dimensions when needed');

          // 纯函数高度自动分页与孤标题保护
          const blocks = [
            { type: 'paragraph', runs: [{ text: 'P0' }] },
            { type: 'paragraph', style: 'h2', runs: [{ text: '孤标题' }] },
            { type: 'paragraph', runs: [{ text: '正文' }] },
            { type: 'table', rows: [['超大表格']] },
            { type: 'paragraph', runs: [{ text: '末段' }] },
          ];
          const items = blocks.map((block, blockIndex) => ({ block, blockIndex }));
          const heights = new Map([[0, 140], [1, 40], [2, 60], [3, 500], [4, 50]]);
          const autoPages = paginateItemsByHeights(items, heights, 200);
          assert.deepEqual(
            autoPages.map((pg) => pg.map((it) => it.blockIndex)),
            [[0], [1, 2], [3], [4]],
            'widow heading moves to the next page and oversized blocks get their own page without truncation',
          );
          const safe = normalizeDocxPageSetup({ width: 0, height: 999999, margins: [99999, -10, 99999, 99999] });
          assert.ok(safe.width >= 2880 && safe.height <= 40000);
          const metrics = docxSheetMetrics(safe, 600);
          assert.ok(metrics.contentHeightPx >= 160 && metrics.minHeightPx > 0 && metrics.pxPerTwip > 0);
        });

        test('docx image parsing reads DrawingML wp:extent / a:ext and VML style dimensions into twips and scales for rendering', () => {
          const images = new Map([
            ['rId1', 'word/media/img1.png'],
            ['rId2', 'word/media/img2.png'],
            ['rId3', 'word/media/img3.png'],
            ['rId4', 'word/media/img4.png'],
            ['rId5', 'word/media/img5.png'],
          ]);
          const xml = [
            '<w:document><w:body>',
            // DrawingML wp:extent（4in × 2in = 3657600 × 1828800 EMU = 5760 × 2880 twips），优先级高于后面的 a:ext
            '<w:p><w:r><w:drawing><wp:inline><wp:extent cx="3657600" cy="1828800"/>',
            '<a:graphic><a:graphicData><pic:pic><pic:blipFill><a:blip r:embed="rId1"/></pic:blipFill>',
            '<pic:spPr><a:xfrm><a:ext cx="914400" cy="914400"/></a:xfrm></pic:spPr></pic:pic></a:graphicData></a:graphic>',
            '</wp:inline></w:drawing></w:r></w:p>',
            // DrawingML 无 wp:extent 时回退到 a:xfrm > a:ext（1in × 0.5in = 1440 × 720 twips），并忽略 a:extLst 中的 a:ext
            '<w:p><w:r><w:drawing><wp:inline><a:graphic><a:graphicData><pic:pic>',
            '<pic:blipFill><a:blip r:embed="rId2"><a:extLst><a:ext uri="{000}"/></a:extLst></a:blip></pic:blipFill>',
            '<pic:spPr><a:xfrm><a:ext cx="914400" cy="457200"/></a:xfrm></pic:spPr>',
            '</pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>',
            // VML v:shape style（pt / cm 单位，并忽略 min-width / border-width）
            '<w:p><w:r><w:pict><v:shape style="position:absolute;min-width:999pt;border-width:2pt;width:205.5pt;height:102.75pt"><v:imagedata r:id="rId3"/></v:shape></w:pict></w:r></w:p>',
            '<w:p><w:r><w:pict><v:shape style="width:5.08cm;height:25.4mm"><v:imagedata r:id="rId4"/></v:shape></w:pict></w:r></w:p>',
            // 异常尺寸（0 或超上限）应被安全忽略，不写入 width / height
            '<w:p><w:r><w:drawing><wp:inline><wp:extent cx="0" cy="999999999"/><a:blip r:embed="rId5"/></wp:inline></w:drawing></w:r></w:p>',
            '</w:body></w:document>',
          ].join('');
          const parsed = parseDocumentXml(xml, { styles: new Map(), numbering: new Map(), images });
          assert.deepEqual(parsed.blocks, [
            { type: 'paragraph', runs: [{ image: 'word/media/img1.png', width: 5760, height: 2880 }] },
            { type: 'paragraph', runs: [{ image: 'word/media/img2.png', width: 1440, height: 720 }] },
            { type: 'paragraph', runs: [{ image: 'word/media/img3.png', width: 4110, height: 2055 }] },
            { type: 'paragraph', runs: [{ image: 'word/media/img4.png', width: 2880, height: 1440 }] },
            { type: 'paragraph', runs: [{ image: 'word/media/img5.png' }] },
          ]);
          const sheet = docxSheetMetrics({ width: 11906, height: 16838, margins: [1440, 1800, 1440, 1800] }, 600);
          const pagedSize = docxImageRenderSize({ width: 4110, height: 2055 }, sheet.pxPerTwip);
          assert.deepEqual(pagedSize, { widthPx: 207, heightPx: 104 }, 'paged view scales image twips by paper render scale');
          assert.deepEqual(
            docxImageRenderSize({ width: 4110, height: 2055 }, DOCX_CONTINUOUS_PX_PER_TWIP),
            { widthPx: 274, heightPx: 137 },
            'continuous view maps 15 twips per CSS pixel (96 DPI)',
          );
          assert.deepEqual(docxImageRenderSize({}, sheet.pxPerTwip), {});
          assert.deepEqual(docxImageRenderSize({ width: 0, height: -5 }, sheet.pxPerTwip), {});
          assert.deepEqual(docxImageRenderSize({ width: 1440 }, 0), {});
        });

        test('docx list labels number per list id, continue across paragraphs and reset deeper levels', () => {
          const p = (id, level, ordered) => ({ type: 'paragraph', list: { id, level, ordered }, runs: [{ text: 'x' }] });
          const plain = { type: 'paragraph', runs: [{ text: 'body' }] };
          const table = { type: 'table', rows: [['a']] };
          assert.deepEqual(docxListLabels([]), []);
          assert.deepEqual(
            docxListLabels([p('1', 0, true), p('1', 1, true), p('1', 1, true), p('1', 2, true), plain, p('1', 0, true), p('1', 1, true), table, p('2', 0, true), p('3', 0, false), p('3', 1, false), p('3', 4, false)]),
            ['1.', 'a.', 'b.', 'i.', null, '2.', 'a.', null, '1.', '•', '◦', '◦'],
            'ordered lists cycle 1./a./i., continue after plain paragraphs, restart deeper levels and keep bullets per level',
          );
          assert.deepEqual(docxListLabels([p('1', 1, true), p('1', 0, true)]), ['a.', '1.'], 'starting at a deeper level is allowed');
          assert.deepEqual(docxListLabels([p('1', -3, true), p('1', 99, true)]), ['1.', 'i.'], 'levels are clamped to 0..8');
          const many = Array.from({ length: 28 }, () => p('9', 1, true));
          assert.equal(docxListLabels(many)[27], 'ab.', 'alpha labels roll over past z');
        });

        test('pptx custom geometry converts to SVG paths and falls back to a rectangle when it cannot', () => {
          const geom = (body) => parseXml('<a:custGeom xmlns:a="a"><a:pathLst>' + body + '</a:pathLst></a:custGeom>');
          const stripe = parseCustomGeometry(geom('<a:path w="508" h="158"><a:moveTo><a:pt x="11" y="0"/></a:moveTo><a:cubicBezTo><a:pt x="7" y="0"/><a:pt x="4" y="4"/><a:pt x="4" y="8"/></a:cubicBezTo><a:lnTo><a:pt x="4" y="150"/></a:lnTo><a:close/></a:path>'), 100, 100);
          assert.deepEqual(stripe, [{ w: 508, h: 158, d: 'M11 0C7 0 4 4 4 8L4 150Z' }], 'moveTo, cubic, line and close keep the path coordinate system');
          const quarter = parseCustomGeometry(geom('<a:path w="10" h="10" fill="none" stroke="0"><a:moveTo><a:pt x="10" y="0"/></a:moveTo><a:arcTo wR="10" hR="10" stAng="0" swAng="5400000"/><a:quadBezTo><a:pt x="0" y="5"/><a:pt x="0" y="0"/></a:quadBezTo></a:path>'), 1, 1);
          assert.equal(quarter?.[0].d, 'M10 0A10 10 0 0 1 0 10Q0 5 0 0', 'arcTo derives the centre from the start angle and ends a quarter turn later');
          assert.equal(quarter?.[0].noFill, true);
          assert.equal(quarter?.[0].noStroke, true);
          assert.deepEqual(parseCustomGeometry(geom('<a:path><a:moveTo><a:pt x="0" y="0"/></a:moveTo><a:lnTo><a:pt x="5" y="5"/></a:lnTo></a:path>'), 640, 480)?.[0].w, 640, 'missing path size uses the shape extent');
          assert.equal(parseCustomGeometry(geom('<a:path w="10" h="10"><a:moveTo><a:pt x="l" y="t"/></a:moveTo></a:path>'), 1, 1), undefined, 'guide-based coordinates fall back to a rectangle');
          assert.equal(parseCustomGeometry(geom(''), 1, 1), undefined, 'an empty path list falls back to a rectangle');
          assert.equal(parseCustomGeometry(undefined, 1, 1), undefined);
          const huge = '<a:path w="10" h="10"><a:moveTo><a:pt x="0" y="0"/></a:moveTo>' + '<a:lnTo><a:pt x="1" y="1"/></a:lnTo>'.repeat(4100) + '</a:path>';
          assert.equal(parseCustomGeometry(geom(huge), 1, 1), undefined, 'overly complex paths fall back to a rectangle');
        });

        test('slide layout units and gradients convert to CSS and SVG', () => {
          assert.equal(slideUnit(0.5), '50cqw');
          assert.equal(slideUnit(0.123456789), '12.3457cqw');
          assert.equal(slideUnit(Number.NaN), '0');
          assert.equal(cssGradient({ angle: 135, stops: [{ pos: 1, color: '#000' }, { pos: 0, color: '#fff' }] }), 'linear-gradient(135deg, #fff 0%, #000 100%)', 'stops are sorted');
          assert.equal(cssGradient({ stops: [{ pos: 0.5, color: 'red' }] }), 'linear-gradient(90deg, red 50%, red 100%)', 'a single stop is duplicated and angle defaults to 90');
          assert.equal(cssGradient({ radial: true, stops: [{ pos: -1, color: 'red' }, { pos: 2, color: 'blue' }] }), 'radial-gradient(circle at center, red 0%, blue 100%)');
          assert.equal(cssGradient({ stops: [] }), 'none');
          assert.deepEqual(svgGradient({ angle: 450, stops: [{ pos: 1.5, color: 'b' }, { pos: 0, color: 'a' }] }), { stops: [{ offset: 0, color: 'a' }, { offset: 1, color: 'b' }], rotate: 0 }, 'angles wrap and SVG gradients start left-to-right');
        });

        test('exec worker runs execFile off the main thread with native-compatible results and errors', async () => {
          const run = promisify(execFileOffThread);
          const node = process.execPath;
          const cwd = fs.mkdtempSync(path.join(fixtureRoot, 'exec-worker-'));
          const ok = await run(node, ['-e', 'process.stdout.write(process.cwd() + "|" + process.env.ONEAI_EXEC_PROBE + "|" + String(process.env.ONEAI_EXEC_UNSET)); process.stderr.write("warn")'], {
            cwd, env: { ...process.env, ONEAI_EXEC_PROBE: 'yes', ONEAI_EXEC_UNSET: undefined }, windowsHide: true,
          });
          assert.equal(ok.stdout, fs.realpathSync(cwd) + '|yes|undefined');
          assert.equal(ok.stderr, 'warn');

          const failed = await run(node, ['-e', 'process.stderr.write("bad"); process.exit(3)']).then(() => null, (error) => error);
          assert.ok(failed instanceof Error);
          assert.equal(failed.code, 3);
          assert.equal(failed.stderr, 'bad');

          const missing = await run(path.join(cwd, 'no-such-binary.exe'), []).then(() => null, (error) => error);
          assert.equal(missing?.code, 'ENOENT');

          const slow = await run(node, ['-e', 'setTimeout(() => {}, 10000)'], { timeout: 200 }).then(() => null, (error) => error);
          assert.equal(slow?.killed, true);

          const viaCallback = await new Promise<string>((resolve, reject) => {
            execFileOffThread(node, ['-e', 'process.stdout.write("cb")'], (error, stdout) => (error ? reject(error) : resolve(stdout)));
          });
          assert.equal(viaCallback, 'cb');

          // worker 已创建后主进程才改的环境变量（如刷新 PATH）在不传 env 时也要生效
          process.env.ONEAI_EXEC_LATE = 'late';
          try {
            const late = await run(node, ['-e', 'process.stdout.write(String(process.env.ONEAI_EXEC_LATE))']);
            assert.equal(late.stdout, 'late');
          } finally {
            delete process.env.ONEAI_EXEC_LATE;
          }
        });

        test('screenshot send targets list other live tasks grouped by sidebar folder order', () => {
          const folders = [{ path: 'D:/b', isExpanded: true }, { path: 'D:/a', isExpanded: false }];
          const task = (id, cwd, status, groupId = 'claude') => ({ id, groupId, title: 'T ' + id, cwd, status, createdAt: 0 });
          const tasks = [
            task('a1', 'd:/A', 'running', 'codex'),
            task('b1', 'D:/b', 'waiting'),
            task('b2', 'D:/b', 'stopped'),
            task('a2', 'D:/a', 'error'),
            task('b3', 'D:/b', 'idle'),
            task('x1', 'D:/x', 'starting', 'terminal'),
          ];
          const groups = buildScreenshotTargets(folders, tasks, 'b3', (item) => item.groupId);
          assert.deepEqual(groups.map((group) => [group.name, group.tasks.map((item) => item.id)]), [['b', ['b1']], ['a', ['a1']], ['x', ['x1']]],
            'stopped / failed tasks and the current task are left out; folders follow the sidebar, unknown folders come last');
          assert.equal(groups[1].folder, 'D:/a', 'the group keeps the sidebar folder path even when the task cwd differs in case');
          assert.deepEqual(groups[1].tasks[0], { id: 'a1', title: 'T a1', icon: 'codex', status: 'running' });
          assert.deepEqual(buildScreenshotTargets(folders, [task('b1', 'D:/b', 'running')], 'b1', () => ''), [], 'only the current task: nothing to offer');
        });

        test('task rows show the model from the same source as the status bar', () => {
          const task = (id, groupId, status = 'running', accountId) => ({ id, groupId, title: id, cwd: 'D:/a', status, createdAt: 0, accountId });
          const quota = (model, effort) => ({ model, effort });
          const quotas = { claude: quota('Sonnet 5.5', 'medium'), codex: quota('gpt-6', 'high'), acc1: quota('Opus 5.5', 'max'), kimi: quota('  ', 'high') };
          const cli = (id, extra = {}) => ({ id, ...extra });
          assert.deepEqual(taskModelOf(task('c1', 'claude'), cli('claude'), quotas), quota('Sonnet 5.5', 'medium'));
          assert.deepEqual(taskModelOf(task('c2', 'claude', 'idle', 'acc1'), cli('claude'), quotas), quota('Opus 5.5', 'max'), 'accounts read their own quota');
          assert.deepEqual(taskModelOf(task('x1', 'codex'), cli('codex'), quotas, { usage: quota('gpt-6-mini', 'low') }), quota('gpt-6-mini', 'low'), 'codex prefers the task session model and effort');
          assert.deepEqual(taskModelOf(task('x1', 'codex'), cli('codex'), quotas, { usage: quota('gpt-6-mini') }), quota('gpt-6-mini'), 'a different session model does not borrow the configured effort');
          assert.deepEqual(taskModelOf(task('x2', 'codex'), cli('codex'), quotas, { usage: quota('gpt-6') }), quota('gpt-6', 'high'), 'the matching model can use the configured effort');
          assert.deepEqual(taskModelOf(task('x2', 'codex'), cli('codex'), quotas, { usage: {} }), quota('gpt-6', 'high'), 'falls back to the configured model and effort');
          assert.deepEqual(taskModelOf(task('w1', 'wrap'), cli('wrap', { custom: true, sessionFormat: 'claude' }), quotas), quota('Sonnet 5.5', 'medium'), 'custom CLI with a session format borrows that quota');
          assert.equal(taskModelOf(task('s1', 'claude', 'stopped'), cli('claude'), quotas), undefined, 'stopped tasks show no model');
          assert.equal(taskModelOf(task('k1', 'kimi'), cli('kimi'), quotas), undefined, 'blank model is hidden');
          assert.equal(taskModelOf(task('u1', 'claude'), undefined, quotas), undefined, 'unknown CLI');
          assert.equal(taskModelOf(task('d1', 'claude', 'running', 'gone'), cli('claude'), quotas), undefined, 'deleted account does not fall back to the default account');
          const tasks = [task('c1', 'claude'), task('s1', 'claude', 'error'), task('x1', 'codex')];
          assert.deepEqual(buildTaskModels(tasks, (item) => cli(item.groupId), quotas, { x1: { usage: quota('gpt-6-mini', 'low') } }), { c1: quota('Sonnet 5.5', 'medium'), x1: quota('gpt-6-mini', 'low') });
        });

        test('preview definition lookup finds declarations, parameters and imports within the file', () => {
          const NL = String.fromCharCode(10);
          const isIdChar = (ch) => Boolean(ch) && /[A-Za-z0-9_$]/.test(ch);
          // at(src, file, line, word, nth)：点击第 line 行（从 1 开始）第 nth 个完整的 word，返回 [定义行, 定义名]
          const at = (src, file, line, word, nth = 0) => {
            const lines = src.split(NL);
            const text = lines[line - 1];
            const hits = [];
            for (let i = text.indexOf(word); i >= 0; i = text.indexOf(word, i + 1)) {
              if (!isIdChar(text[i - 1]) && !isIdChar(text[i + word.length])) hits.push(i);
            }
            const d = findDefinition(lines, line - 1, hits[nth] + 1, file);
            return d && [d.line + 1, lines[d.line].slice(d.start, d.end)];
          };
          const BT = String.fromCharCode(96);
          const ts = [
            "import React, { useState, type FC } from 'react';",
            'import {',
            '  alpha,',
            '  beta as gamma,',
            "} from './x';",
            'export const Comp: FC = ({ title, onClose }) => {',
            '  const [open, setOpen] = useState(false);',
            '  const match = title.match(/a/);',
            '  const msg = ' + BT + 'line one',
            'continues at column zero' + BT + ';',
            '  useEffect(() => { setOpen(true); gamma(); alpha(); }, []);',
            '  return onClose(match);',
            '};',
            'function other(rootDir: string) { const match = 1; return match + rootDir; }',
            'class K {',
            '  async load(id: string): Promise<void> {',
            '    this.save(id);',
            '  }',
            '  save(id) {',
            '    return helper(id);',
            '  }',
            '}',
            'function helper(value) { return value; }',
          ].join(NL);
          assert.deepEqual(at(ts, 'a.tsx', 7, 'useState'), [1, 'useState'], 'named import');
          assert.deepEqual(at(ts, 'a.tsx', 6, 'FC'), [1, 'FC'], 'type-only import specifier');
          assert.deepEqual(at(ts, 'a.tsx', 11, 'gamma'), [4, 'gamma'], 'renamed binding in a multi-line import');
          assert.deepEqual(at(ts, 'a.tsx', 11, 'alpha'), [3, 'alpha']);
          assert.deepEqual(at(ts, 'a.tsx', 11, 'setOpen'), [7, 'setOpen'], 'array destructuring');
          assert.deepEqual(at(ts, 'a.tsx', 8, 'title'), [6, 'title'], 'destructured arrow parameter');
          assert.deepEqual(at(ts, 'a.tsx', 12, 'match'), [8, 'match'], 'a multi-line string at column zero does not end the scope');
          assert.deepEqual(at(ts, 'a.tsx', 14, 'match', 1), [14, 'match'], 'the same name in another function resolves locally');
          assert.deepEqual(at(ts, 'a.tsx', 14, 'rootDir', 1), [14, 'rootDir'], 'typed parameter');
          assert.deepEqual(at(ts, 'a.tsx', 17, 'save'), [19, 'save'], 'this.method jumps to the method below');
          assert.deepEqual(at(ts, 'a.tsx', 17, 'id'), [16, 'id'], 'parameter of the enclosing method, not the sibling');
          assert.deepEqual(at(ts, 'a.tsx', 20, 'id'), [19, 'id']);
          assert.deepEqual(at(ts, 'a.tsx', 20, 'helper'), [23, 'helper'], 'functions declared later are found');
          assert.equal(at(ts, 'a.tsx', 8, 'match', 1), null, 'member access (title.match) does not jump');
          assert.equal(at(ts, 'a.tsx', 23, 'helper'), null, 'clicking the definition itself does nothing');
          assert.equal(at(ts, 'a.tsx', 16, 'Promise'), null, 'names without a definition in the file');
          const py = ['import os', 'from typing import List as L', '', 'class Foo:', '    def bar(self, items, limit=3):', '        total = 0', '        for item in items:', '            total += item', '        return self.baz(total)', '', '    def baz(self, n):', '        return n', '', 'def run(path):', '    with open(path) as fh:', '        data = fh.read()', '    return Foo().bar(data), os.sep, L, n'].join(NL);
          assert.deepEqual(at(py, 'a.py', 7, 'items'), [5, 'items']);
          assert.deepEqual(at(py, 'a.py', 9, 'total'), [6, 'total']);
          assert.deepEqual(at(py, 'a.py', 9, 'baz'), [11, 'baz']);
          assert.deepEqual(at(py, 'a.py', 15, 'path'), [14, 'path'], 'with ... as is not mistaken for a function signature');
          assert.deepEqual(at(py, 'a.py', 16, 'fh'), [15, 'fh']);
          assert.deepEqual(at(py, 'a.py', 17, 'Foo'), [4, 'Foo']);
          assert.deepEqual(at(py, 'a.py', 17, 'os'), [1, 'os']);
          assert.deepEqual(at(py, 'a.py', 17, 'L'), [2, 'L']);
          assert.equal(at(py, 'a.py', 17, 'n'), null, 'a parameter of another function is out of scope after dedent');
          const java = ['public class App {', '    private int count;', '    public static void main(String[] args) {', '        int n = args.length;', '        helper(n + count);', '    }', '    private static int helper(int value) {', '        return value * 2;', '    }', '}'].join(NL);
          assert.deepEqual(at(java, 'A.java', 5, 'helper'), [7, 'helper']);
          assert.deepEqual(at(java, 'A.java', 4, 'args'), [3, 'args']);
          assert.deepEqual(at(java, 'A.java', 5, 'n'), [4, 'n'], 'typed local variable');
          assert.deepEqual(at(java, 'A.java', 5, 'count'), [2, 'count'], 'field');
          assert.deepEqual(at(java, 'A.java', 8, 'value'), [7, 'value']);
          const go = ['package main', 'func add(a int, b int) int {', '  sum := a + b', '  return sum', '}', 'func main() {', '  x := add(1, 2)', '  _ = x', '}'].join(NL);
          assert.deepEqual(at(go, 'm.go', 3, 'b'), [2, 'b']);
          assert.deepEqual(at(go, 'm.go', 4, 'sum'), [3, 'sum']);
          assert.deepEqual(at(go, 'm.go', 7, 'add'), [2, 'add']);
          assert.deepEqual(at(go, 'm.go', 8, 'x'), [7, 'x']);
          assert.deepEqual(identifierAt('foo.barBaz(1)', 10), { name: 'barBaz', start: 4, end: 10 }, 'the caret right after a name still picks it');
          assert.equal(identifierAt('return x', 2), null, 'keywords are not jump targets');
          assert.equal(identifierAt('a + b', 2), null);
          assert.equal(supportsDefinitionJump('D:/p/src/a.tsx'), true);
          assert.equal(supportsDefinitionJump('notes.md'), false);
          assert.equal(supportsDefinitionJump('data.json'), false);
        });

        test('cross-file definition requests follow imports in TS, Python, Go and Java', () => {
          const at = (src, needle, file, nth = 0) => {
            const lines = src.split(String.fromCharCode(10));
            let seen = 0;
            for (let i = 0; i < lines.length; i++) {
              let from = 0;
              while (true) {
                const col = lines[i].indexOf(needle, from);
                if (col < 0) break;
                if (seen++ === nth) return buildDefinitionRequest(lines, i, col + 1, file);
                from = col + 1;
              }
            }
            throw new Error('needle ' + needle);
          };
          const NL = String.fromCharCode(10);
          const ts = ["import Foo, { bar as baz, type Qux } from './lib';", "import * as ns from '@/util';", "const r = require('./req');", 'baz(); ns.helper(); Foo; r.fetch(); local();'].join(NL);
          assert.deepEqual(at(ts, 'baz', 'a.ts', 1), { language: 'ts', scope: 'module', specifier: './lib', name: 'bar' });
          assert.deepEqual(at(ts, 'helper', 'a.ts'), { language: 'ts', scope: 'module', specifier: '@/util', name: 'helper' });
          assert.deepEqual(at(ts, 'Foo', 'a.ts', 1), { language: 'ts', scope: 'module', specifier: './lib', name: 'default' });
          assert.deepEqual(at(ts, 'Qux', 'a.ts'), { language: 'ts', scope: 'module', specifier: './lib', name: 'Qux' });
          assert.deepEqual(at(ts, 'fetch(', 'a.ts'), { language: 'ts', scope: 'module', specifier: './req', name: 'fetch' });
          assert.equal(at(ts, 'local', 'a.ts'), null, 'names that are not imported stay local');
          const py = ['from .models import (', '    User,', '    Group as G,', ')', 'import pkg.sub as s', 'import os.path', 'User(); G(); s.run(); os.path.join(); self.x()'].join(NL);
          assert.deepEqual(at(py, 'User', 'a.py', 1), { language: 'py', scope: 'module', specifier: '.models', name: 'User' });
          assert.deepEqual(at(py, 'G()', 'a.py'), { language: 'py', scope: 'module', specifier: '.models', name: 'Group' });
          assert.deepEqual(at(py, 'run', 'a.py'), { language: 'py', scope: 'module', specifier: 'pkg.sub', name: 'run' });
          assert.deepEqual(at(py, 'join', 'a.py'), { language: 'py', scope: 'module', specifier: 'os.path', name: 'join' });
          assert.equal(at(py, 'x()', 'a.py'), null, 'self members are not looked up across files');
          const go = ['package main', 'import (', '  "fmt"', '  st "example.com/app/store"', '  "example.com/app/api/v2"', ')', 'func main() { fmt.Println(); st.Open(); api.Serve(); helper(); len(x) }'].join(NL);
          assert.equal(at(go, 'Println', 'main.go'), null, 'standard library is skipped');
          assert.deepEqual(at(go, 'Open', 'main.go'), { language: 'go', scope: 'module', specifier: 'example.com/app/store', name: 'Open' });
          assert.deepEqual(at(go, 'Serve', 'main.go'), { language: 'go', scope: 'module', specifier: 'example.com/app/api/v2', name: 'Serve' });
          assert.deepEqual(at(go, 'helper', 'main.go'), { language: 'go', scope: 'package', name: 'helper' });
          assert.equal(at(go, 'len', 'main.go'), null, 'builtins are skipped');
          const java = ['package com.acme.app;', 'import com.acme.util.Strings;', 'import static com.acme.util.Math2.clamp;', 'import java.util.List;', 'class A { void f() { Strings.trim(); clamp(1); List x; Helper.start(); String s; } }'].join(NL);
          assert.deepEqual(at(java, 'trim', 'A.java'), { language: 'java', scope: 'module', specifier: 'com.acme.util.Strings', name: 'Strings', member: 'trim' });
          assert.deepEqual(at(java, 'clamp(1', 'A.java'), { language: 'java', scope: 'module', specifier: 'com.acme.util.Math2', name: 'Math2', member: 'clamp' });
          assert.equal(at(java, 'List x', 'A.java'), null, 'platform classes are skipped');
          assert.deepEqual(at(java, 'start()', 'A.java'), { language: 'java', scope: 'package', name: 'Helper', member: 'start' });
          assert.equal(at(java, 'String s', 'A.java'), null, 'java.lang classes are skipped');
          assert.equal(buildDefinitionRequest(['x'], 0, 0, 'notes.md'), null);
        });

        test('cross-file definition locator resolves files inside the task folder only', async () => {
          const os = await import('node:os');
          const root = await fsp.mkdtemp(path.join(os.tmpdir(), 'oneai-def-'));
          const NL = String.fromCharCode(10);
          const write = async (rel, lines) => { const p = path.join(root, rel); await fsp.mkdir(path.dirname(p), { recursive: true }); await fsp.writeFile(p, lines.join(NL)); return p; };
          try {
            await write('tsconfig.json', ['{', '  // comment', '  "compilerOptions": { "baseUrl": ".", "paths": { "@/*": ["src/*"], }, },', '}']);
            const appTs = await write('src/app.ts', ["import { helper } from '@/util';", "import { deep } from './barrel';", "import Thing from './thing.js';"]);
            await write('src/util/index.ts', ['// util', 'export function helper() {}']);
            await write('src/barrel.ts', ["export * from './inner';"]);
            await write('src/inner.ts', ['', 'export const deep = 1;']);
            await write('src/thing.ts', ['export default class Thing {}']);
            const tsHit = await locateDefinition(root, appTs, { language: 'ts', scope: 'module', specifier: '@/util', name: 'helper' });
            assert.equal(path.basename(tsHit.path), 'index.ts');
            assert.deepEqual([tsHit.line, tsHit.start, tsHit.end, tsHit.sameFile], [1, 16, 22, false]);
            const reexport = await locateDefinition(root, appTs, { language: 'ts', scope: 'module', specifier: './barrel', name: 'deep' });
            assert.equal(path.basename(reexport.path), 'inner.ts', 'export * from is followed');
            assert.equal(reexport.line, 1);
            const def = await locateDefinition(root, appTs, { language: 'ts', scope: 'module', specifier: './thing.js', name: 'default' });
            assert.equal(path.basename(def.path), 'thing.ts', '.js specifiers map to .ts sources');
            assert.equal(def.line, 0);

            const mainPy = await write('pkg/main.py', ['from .models import User', 'from pkg import helpers']);
            await write('pkg/__init__.py', ['']);
            await write('pkg/models/__init__.py', ['from .user import User']);
            await write('pkg/models/user.py', ['import os', '', 'class User:', '    pass']);
            await write('pkg/helpers.py', ['def run():', '    pass']);
            const user = await locateDefinition(root, mainPy, { language: 'py', scope: 'module', specifier: '.models', name: 'User' });
            assert.equal(path.basename(user.path), 'user.py', 'names re-imported by __init__.py are followed');
            assert.equal(user.line, 2);
            const sub = await locateDefinition(root, mainPy, { language: 'py', scope: 'module', specifier: 'pkg', name: 'helpers' });
            assert.equal(path.basename(sub.path), 'helpers.py', 'a submodule name opens the module');
            const run = await locateDefinition(root, mainPy, { language: 'py', scope: 'module', specifier: 'pkg.helpers', name: 'run' });
            assert.deepEqual([path.basename(run.path), run.line], ['helpers.py', 0]);

            await write('go.mod', ['module example.com/app', '', 'go 1.22']);
            const mainGo = await write('cmd/main.go', ['package main', 'func main() { helper() }']);
            await write('cmd/util.go', ['package main', '', 'func helper() {}']);
            await write('store/store.go', ['package store', '', 'type DB struct{}', 'func Open() *DB { return nil }']);
            const open = await locateDefinition(root, mainGo, { language: 'go', scope: 'module', specifier: 'example.com/app/store', name: 'Open' });
            assert.deepEqual([path.basename(open.path), open.line], ['store.go', 3]);
            const same = await locateDefinition(root, mainGo, { language: 'go', scope: 'package', name: 'helper' });
            assert.deepEqual([path.basename(same.path), same.line], ['util.go', 2]);
            assert.equal(await locateDefinition(root, mainGo, { language: 'go', scope: 'module', specifier: 'github.com/other/lib', name: 'X' }), null, 'packages outside the module are skipped');

            const aJava = await write('src/main/java/com/acme/app/A.java', ['package com.acme.app;', 'import com.acme.util.Strings;', 'class A {}']);
            await write('src/main/java/com/acme/util/Strings.java', ['package com.acme.util;', 'public class Strings {', '  public static String trim(String s) { return s; }', '}']);
            await write('src/main/java/com/acme/app/Helper.java', ['package com.acme.app;', 'public class Helper {}']);
            const trim = await locateDefinition(root, aJava, { language: 'java', scope: 'module', specifier: 'com.acme.util.Strings', name: 'Strings', member: 'trim' });
            assert.deepEqual([path.basename(trim.path), trim.line], ['Strings.java', 2]);
            const helper = await locateDefinition(root, aJava, { language: 'java', scope: 'package', name: 'Helper' });
            assert.deepEqual([path.basename(helper.path), helper.line], ['Helper.java', 1]);

            const outside = await fsp.mkdtemp(path.join(os.tmpdir(), 'oneai-def-out-'));
            await fsp.writeFile(path.join(outside, 'secret.ts'), 'export const secret = 1;');
            const escape = path.relative(path.join(root, 'src'), path.join(outside, 'secret')).split(path.sep).join('/');
            assert.equal(await locateDefinition(root, appTs, { language: 'ts', scope: 'module', specifier: escape, name: 'secret' }), null, 'files outside the task folder are refused');
            await fsp.rm(outside, { recursive: true, force: true });
            assert.equal(await locateDefinition(root, appTs, { language: 'ts', scope: 'module', name: 'x' }), null, 'TS module requests need a specifier');
            assert.equal(await locateDefinition(root, appTs, { language: 'rust', scope: 'module', specifier: 'a', name: 'x' }), null, 'unknown languages are rejected');
            assert.equal(await locateDefinition(root, path.join(outside, 'secret.ts'), { language: 'ts', scope: 'module', specifier: './a', name: 'x' }), null, 'the source file must be inside the task folder');
          } finally {
            await fsp.rm(root, { recursive: true, force: true });
          }
        });

        test('home nebula model is deterministic and theme colors parse safely', () => {
          const a = buildNebula();
          const b = buildNebula();
          assert.deepEqual(a, b, 'the same seed draws the same galaxy');
          assert.equal(a.stars.length, 1800);
          assert.equal(a.clouds.length, 120);
          assert.equal(a.field.length, 110);
          assert.ok(a.stars.every((star) => star.alpha > 0 && star.alpha <= 1 && star.size > 0 && star.hue >= 0 && star.hue <= 1));
          assert.ok(a.field.every((star) => star.progress >= 0 && star.progress < 1));
          assert.notDeepEqual(buildNebula(10, 4, 4, 1).stars, buildNebula(10, 4, 4, 2).stars, 'different seeds differ');
          assert.deepEqual(parseRgbTriplet(' 64 156 255 ', [0, 0, 0]), [64, 156, 255]);
          assert.deepEqual(parseRgbTriplet('', [1, 2, 3]), [1, 2, 3]);
          assert.deepEqual(parseRgbTriplet('300 0 0', [1, 2, 3]), [1, 2, 3], 'out-of-range channels fall back');
          assert.deepEqual(mixColor([0, 0, 0], [200, 100, 50], 0.5), [100, 50, 25]);
          assert.deepEqual(mixColor([0, 0, 0], [0, 0, 0], 0, 1), [255, 255, 255], 'white 1 is pure white');
        });

        test('home hero backdrop model is deterministic, avoids title center and clamps tech color sampling', () => {
          const a = buildHeroBackdrop();
          const b = buildHeroBackdrop();
          assert.deepEqual(a, b, 'fixed seed builds identical neural backdrop');
          assert.equal(a.nodes.length, 60);
          assert.equal(a.pulses.length, 18);
          assert.equal(a.particles.length, 54);
          assert.ok(a.edges.length > 8);
          assert.notDeepEqual(buildHeroBackdrop(12, 4, 6, 1).nodes, buildHeroBackdrop(12, 4, 6, 2).nodes);
          const wingNodes = a.nodes.slice(8);
          assert.ok(wingNodes.every((n) => !(Math.abs(n.nx) < 0.26 && n.ny > 0.1 && n.ny < 0.72)), 'wing nodes stay clear of title area');
          assert.ok(a.nodes.every((n) => n.hue >= 0 && n.hue <= 1 && n.depth >= 0.35 && n.depth <= 1));
          const edgeKeys = new Set(a.edges.map((e) => (e.from < e.to ? e.from + ':' + e.to : e.to + ':' + e.from)));
          assert.equal(edgeKeys.size, a.edges.length, 'no duplicate edges');
          assert.ok(a.pulses.every((p) => p.edgeIndex >= 0 && p.edgeIndex < a.edges.length && (p.dir === 1 || p.dir === -1)));
          const minimal = buildHeroBackdrop(0, 5, 0, 42);
          assert.equal(minimal.nodes.length, 8);
          assert.equal(minimal.edges.length, 8);
          assert.equal(minimal.pulses.length, 5);
          assert.equal(minimal.particles.length, 0);
          assert.deepEqual(sampleTechColor([10, 20, 30], [40, 80, 120], [100, 60, 200], 0.5), [40, 80, 120]);
          assert.deepEqual(sampleTechColor([10, 20, 30], [40, 80, 120], [100, 60, 200], -3), [10, 20, 30]);
          assert.deepEqual(sampleTechColor([10, 20, 30], [40, 80, 120], [100, 60, 200], 5), [100, 60, 200]);
          assert.deepEqual(sampleTechColor([10, 20, 30], [40, 80, 120], [100, 60, 200], 0.5, 1), [255, 255, 255]);
        });

        test('text context menu offers copy for selections and edit actions in inputs', () => {
          const flags = (over = {}) => ({ canCut: true, canCopy: true, canPaste: true, canSelectAll: true, canUndo: false, canRedo: false, canDelete: true, canEditRichly: false, ...over });
          assert.deepEqual(buildEditMenuTemplate({ isEditable: false, selectionText: 'const x', editFlags: flags() }).map((item) => item.role), ['copy']);
          assert.deepEqual(buildEditMenuTemplate({ isEditable: false, selectionText: '  ', editFlags: flags() }), [], 'no menu without a selection');
          const input = buildEditMenuTemplate({ isEditable: true, selectionText: '', editFlags: flags({ canCut: false, canCopy: false }) });
          assert.deepEqual(input.map((item) => item.role ?? item.type), ['cut', 'copy', 'paste', 'separator', 'selectAll']);
          assert.deepEqual(input.map((item) => item.enabled), [false, false, true, undefined, true], 'cut / copy need a selection');
          assert.equal(input[0].label, '剪切');
        });

        test('stall profiler summarizes only the stalled window and captures a real blocking function', async () => {
          const frame = (functionName: string, lineNumber = 0, columnNumber = 0, url = 'file:///C:/Users/someone/app/index.js') => ({ functionName, url, lineNumber, columnNumber });
          const profile = {
            nodes: [
              { id: 1, callFrame: frame('(root)', 0, 0, ''), children: [2, 4, 5] },
              { id: 2, callFrame: frame('outer', 9), children: [3] },
              { id: 3, callFrame: frame('heavyWork', 19, 2) },
              { id: 4, callFrame: frame('(idle)', 0, 0, '') },
              { id: 5, callFrame: frame('(garbage collector)', 0, 0, '') },
            ],
            startTime: 0,
            endTime: 40000,
            samples: [4, 4, 3, 3, 3, 5, 2],
            timeDeltas: [5000, 5000, 5000, 5000, 5000, 5000, 5000],
          };
          const summary = summarizeStallProfile(profile, 22);
          assert.equal(summary.sampledMs, 20);
          assert.deepEqual(summary.self.map((item) => [item.name, item.ms]), [['heavyWork', 10], ['(garbage collector)', 5], ['outer', 5]]);
          assert.deepEqual(summary.total.map((item) => [item.name, item.ms]), [['outer', 15], ['heavyWork', 10]]);
          const line = formatStallSummary(summary);
          assert.ok(line.includes('heavyWork (index.js:20:3) 10ms'), line);
          assert.ok(!line.includes('Users') && !line.includes('(idle)'), 'log keeps file names only and skips idle time');
          assert.equal(formatStallSummary(summarizeStallProfile({ nodes: [], startTime: 0, endTime: 0 }, 1000)), 'sampled 0ms; self: -; total: -');

          const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'oneai-stall-'));
          try {
            for (let i = 1; i <= 6; i++) await fsp.writeFile(path.join(dir, 'stall-0000-' + i + '.cpuprofile'), '{}');
            const logs: string[] = [];
            const profiler = new StallProfiler(dir, (message) => logs.push(message));
            await profiler.start();
            function oneaiStallForTest() { const until = Date.now() + 900; let x = 0; while (Date.now() < until) x += Math.sqrt(x + 1); return x; }
            oneaiStallForTest();
            await profiler.tick(900);
            assert.equal(logs.length, 1, logs.join(' | '));
            assert.ok(logs[0].startsWith('[stall-profile] blocked ~900ms; sampled ') && logs[0].includes('self: oneaiStallForTest'), logs[0]);
            const saved = (await fsp.readdir(dir)).filter((name) => name.endsWith('.cpuprofile'));
            assert.equal(saved.length, 5, 'only the newest five profiles are kept');
            const savedName = saved.find((name) => logs[0].includes(name));
            assert.ok(savedName && !saved.includes('stall-0000-1.cpuprofile'));
            const kept = JSON.parse(await fsp.readFile(path.join(dir, savedName!), 'utf8'));
            assert.ok(Array.isArray(kept.nodes) && kept.samples.length > 0, 'saved file is a loadable cpuprofile');
            oneaiStallForTest();
            await profiler.tick(900);
            assert.equal(logs.length, 1, 'a second stall within a minute is not captured again');
            profiler.stop();
            await profiler.tick(5000);
            assert.equal(logs.length, 1, 'a stopped profiler does nothing');
          } finally {
            await fsp.rm(dir, { recursive: true, force: true });
          }
        });

        test('git worktree refuses unrelated histories, changed branches and changes during cleanup', async () => {
          const repo = path.join(fixtureRoot, 'wt-guard');
          await fsp.mkdir(repo);
          const git = (cwd, ...args) => execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8', windowsHide: true, stdio: 'pipe' });
          git(repo, 'init', '-q', '-b', 'main');
          git(repo, 'config', 'user.name', 'OneAI Check');
          git(repo, 'config', 'user.email', 'check@example.invalid');
          git(repo, 'config', 'commit.gpgSign', 'false');
          git(repo, 'commit', '--allow-empty', '-qm', 'base');
          const created = await createWorktree(repo, 'guard');
          assert.ok(created.ok);
          const wt = created.worktree;
          git(wt.path, 'commit', '--allow-empty', '-qm', 'work');
          git(repo, 'switch', '--orphan', 'unrelated');
          git(repo, 'commit', '--allow-empty', '-qm', 'other history');
          const unrelated = { ...wt, base: 'unrelated' };
          assert.equal((await mergeWorktree(unrelated)).ok, false, 'no common ancestor is not a successful merge');
          assert.equal(await readWorktreeStats(unrelated), null);
          assert.equal((await mergeWorktree({ ...wt, base: 'missing' })).ok, false);
          git(repo, 'switch', 'main');
          git(wt.path, 'switch', '-c', 'changed');
          assert.equal((await mergeWorktree(wt)).ok, false);
          git(wt.path, 'switch', wt.branch);
          assert.equal((await removeWorktree(wt)).ok, false, 'unmerged commits are retained');
          assert.equal((await mergeWorktree(wt)).ok, true);
          const late = path.join(wt.path, 'late.txt');
          await fsp.writeFile(late, 'arrived after merge');
          assert.equal((await removeWorktree(wt)).ok, false);
          assert.equal(await fsp.readFile(late, 'utf8'), 'arrived after merge');
          git(wt.path, 'add', 'late.txt');
          git(wt.path, 'commit', '-qm', 'late');
          assert.equal((await removeWorktree(wt)).ok, false);
          assert.equal((await mergeWorktree(wt)).ok, true);
          assert.equal((await removeWorktree(wt)).ok, true);
          assert.equal(await fsp.readFile(path.join(repo, 'late.txt'), 'utf8'), 'arrived after merge');
        });

        test('git worktree tasks are created beside the repo, report diff stats, merge back and are removed', async () => {
          const repo = path.join(fixtureRoot, 'wt-repo');
          const sub = path.join(repo, 'sub');
          await fsp.mkdir(sub, { recursive: true });
          const git = (cwd: string, ...args: string[]) => execFileSync('git', ['-C', cwd, ...args], { stdio: 'pipe', encoding: 'utf8', windowsHide: true });
          git(repo, 'init', '-q', '-b', 'main');
          git(repo, 'config', 'user.name', 'OneAI Check');
          git(repo, 'config', 'user.email', 'check@example.invalid');
          git(repo, 'config', 'commit.gpgSign', 'false');

          const empty = await createWorktree(repo, 'empty');
          assert.equal(empty.ok, false, 'a repo without commits cannot host a worktree');
          const outside = await fsp.mkdtemp(path.join(os.tmpdir(), 'oneai-nogit-'));
          try {
            assert.equal(await hasGitMarker(outside), false, 'worktree fixture must be outside any Git repository');
            assert.equal((await createWorktree(outside, 'x')).ok, false);
          } finally {
            await fsp.rm(outside, { recursive: true, force: true });
          }
          assert.equal((await createWorktree('relative/dir', 'x')).ok, false);

          await fsp.writeFile(path.join(sub, 'a.txt'), 'one\\n');
          git(repo, 'add', '.');
          git(repo, 'commit', '-qm', 'base');

          const created = await createWorktree(sub, 'Auth Refactor!');
          assert.ok(created.ok);
          if (!created.ok) return;
          const wt = created.worktree;
          assert.ok(wt.branch.startsWith('oneai/auth-refactor-') && /^[0-9a-f]{4}$/.test(wt.branch.slice(-4)));
          assert.equal(wt.base, 'main');
          assert.equal(wt.folder, sub);
          assert.equal(path.dirname(wt.path), worktreesDirOf(path.resolve(repo)));
          assert.equal(path.resolve(created.cwd), path.join(wt.path, 'sub'), 'cwd maps to the same subfolder inside the worktree');
          assert.equal(worktreeSlug('  !!  '), 'task');
          assert.equal(isManagedWorktree(wt), true);
          assert.equal(isManagedWorktree({ ...wt, branch: 'main' }), false, 'user branches are never touched');
          assert.equal(isManagedWorktree({ ...wt, base: '--evil' }), false, 'flag-like base names are rejected');
          assert.equal(isManagedWorktree({ ...wt, path: path.join(fixtureRoot, 'elsewhere') }), false);
          assert.equal(isManagedWorktree({ ...wt, root: '' }), false);

          // Creating a worktree from inside an existing worktree still anchors beside the main repo
          const siblingFromWt = await createWorktree(wt.path, 'sibling');
          assert.ok(siblingFromWt.ok);
          if (siblingFromWt.ok) {
            assert.equal(path.resolve(siblingFromWt.worktree.root), path.resolve(repo));
            assert.equal(path.dirname(siblingFromWt.worktree.path), worktreesDirOf(path.resolve(repo)));
            assert.deepEqual(await removeWorktree(siblingFromWt.worktree), { ok: true });
          }

          assert.deepEqual(await readWorktreeStats(wt), { added: 0, deleted: 0, files: 0, uncommitted: 0, commits: 0 });
          await fsp.writeFile(path.join(wt.path, 'sub', 'a.txt'), 'one\\ntwo\\nthree\\n');
          await fsp.writeFile(path.join(wt.path, 'new.txt'), 'fresh\\n');
          const dirty = await readWorktreeStats(wt);
          assert.deepEqual(dirty, { added: 2, deleted: 0, files: 2, uncommitted: 2, commits: 0 });
          const many = await readWorktreeStatsMany([wt, { ...wt, branch: 'main' }, 'junk']);
          assert.deepEqual(Object.keys(many), [wt.path]);

          const blocked = await mergeWorktree(wt);
          assert.equal(blocked.ok, false, 'uncommitted worktree changes block the merge');
          git(wt.path, 'add', '.');
          git(wt.path, 'commit', '-qm', 'work');
          assert.equal((await readWorktreeStats(wt))?.commits, 1);

          await fsp.writeFile(path.join(sub, 'a.txt'), 'local edit\\n');
          assert.equal((await mergeWorktree(wt)).ok, false, 'a dirty main working tree blocks the merge');
          git(repo, 'checkout', '--', 'sub/a.txt');

          assert.deepEqual(await mergeWorktree(wt), { ok: true });
          assert.equal((await fsp.readFile(path.join(repo, 'new.txt'), 'utf8')).trim(), 'fresh');
          assert.deepEqual(await removeWorktree(wt), { ok: true });
          assert.equal(fs.existsSync(wt.path), false);
          assert.equal(git(repo, 'branch', '--list', wt.branch).trim(), '');
          assert.equal(fs.existsSync(worktreesDirOf(path.resolve(repo))), false, 'the empty .worktrees folder is removed');

          // Conflicting change: the merge is aborted and the main tree stays clean
          const second = await createWorktree(repo, 'conflict');
          assert.ok(second.ok);
          if (!second.ok) return;
          await fsp.writeFile(path.join(second.worktree.path, 'sub', 'a.txt'), 'theirs\\n');
          git(second.worktree.path, 'commit', '-qam', 'theirs');
          await fsp.writeFile(path.join(sub, 'a.txt'), 'ours\\n');
          git(repo, 'commit', '-qam', 'ours');
          const conflict = await mergeWorktree(second.worktree);
          assert.equal(conflict.ok, false);
          assert.equal(git(repo, 'status', '--porcelain').trim(), '', 'aborted merge leaves no conflict markers behind');
          assert.equal(fs.existsSync(path.join(repo, '.git', 'MERGE_HEAD')), false);
          assert.equal((await removeWorktree(second.worktree)).ok, false, 'failed merge cannot trigger automatic removal');
          assert.deepEqual(await removeWorktree(second.worktree, 'discard'), { ok: true });
          assert.equal((await removeWorktree({ ...second.worktree, branch: 'main' })).ok, false);
        });

        test('listening ports are parsed locale-independently and attributed to the owning task tree', () => {
          const netstat = [
            'Active Connections',
            '  Proto  Local Address          Foreign Address        State           PID',
            '  TCP    0.0.0.0:5173           0.0.0.0:0              LISTENING       102',
            '  TCP    127.0.0.1:3000         0.0.0.0:0              侦听            100',
            '  TCP    [::]:8080              [::]:0                 LISTENING       300',
            '  TCP    [::1]:5173             [::]:0                 LISTENING       102',
            '  TCP    127.0.0.1:52000        0.0.0.0:0              LISTENING       102',
            '  TCP    127.0.0.1:5173         127.0.0.1:61000        ESTABLISHED     102',
            '  TCP    0.0.0.0:135            0.0.0.0:0              LISTENING       0',
            '  UDP    0.0.0.0:5353           *:*                                    102',
          ].join('\\r\\n');
          const listeners = parseListeningPorts(netstat);
          assert.deepEqual([...listeners.keys()].sort(), [100, 102, 300]);
          assert.deepEqual([...listeners.get(102)!], [5173], 'dynamic ports and established connections are ignored');
          const snapshot = [
            '100,1,10,shell', '101,100,11,cli', '102,101,12,other',
            '103,101,13,service', '104,103,14,other',
            '200,1,10,shell', '300,999,5,other', '400,200,3,other',
          ].join(';');
          listeners.set(103, new Set([6100]));
          listeners.set(104, new Set([6101]));
          listeners.set(400, new Set([4000]));
          const byRoot = portsByRoot(snapshot, [100, 200], listeners);
          assert.deepEqual(byRoot.get(100), [3000, 5173], 'MCP service branches are ignored');
          assert.equal(byRoot.has(200), false, 'a process older than its parent belongs to a recycled PID');
          const many = new Map([[101, new Set([9, 8, 7, 6, 5, 4, 3])]]);
          assert.deepEqual(portsByRoot(snapshot, [100], many).get(100), [3, 4, 5, 6, 7, 8]);
        });

        test('task cost sums priced entries per model, supports fallback models and bypasses throttle on final settlement', async () => {
          const entry = { model: 'gpt-5', input: 1000, output: 500, cacheRead: 200, cacheWrite: 0 };
          const single = estimateModelCostUsd('gpt-5', entry)!;
          assert.ok(single > 0);
          assert.equal(costOfEntries([entry]), single);
          assert.equal(costOfEntries([{ ...entry, model: '' }], 'gpt-5'), single, 'missing model uses fallbackModel');
          assert.equal(costOfEntries([entry, { ...entry, model: 'mystery-model' }]), single);
          assert.equal(costOfEntries([{ ...entry, model: 'mystery-model' }]), null);
          assert.equal(costOfEntries([]), null);

          const logFile = path.join(fixtureRoot, 'cost-final.jsonl');
          const line1 = JSON.stringify({ type: 'event_msg', timestamp: '2026-12-04T00:00:01.000Z', payload: { type: 'token_count', info: { total_token_usage: { total_tokens: 1500 }, last_token_usage: { input_tokens: 1000, cached_input_tokens: 0, output_tokens: 500 } } } });
          const line2 = JSON.stringify({ type: 'event_msg', timestamp: '2026-12-04T00:00:05.000Z', payload: { type: 'token_count', info: { total_token_usage: { total_tokens: 3000 }, last_token_usage: { input_tokens: 1000, cached_input_tokens: 0, output_tokens: 500 } } } });
          await fsp.writeFile(logFile, line1 + '\\n');
          const s1 = await fsp.stat(logFile);
          const c1 = await sessionCostUsd('codex', logFile, s1, { now: 10_000, fallbackModel: 'gpt-5' });
          await fsp.writeFile(logFile, line1 + '\\n' + line2 + '\\n');
          const s2 = await fsp.stat(logFile);
          const throttled = await sessionCostUsd('codex', logFile, s2, { now: 20_000, fallbackModel: 'gpt-5' });
          assert.equal(throttled, c1, 'live session reparsing is throttled within 60s');
          const forced = await sessionCostUsd('codex', logFile, s2, { now: 20_000, force: true, fallbackModel: 'gpt-5' });
          assert.ok(forced && c1 && forced > c1, 'final settlement bypasses 60s throttle when file grew');
        });

        test('attention list excludes running tasks, sorts by wait time and falls back to unread-first order', () => {
          const mk = (id: string, status: any) => ({ id, groupId: 'codex', title: id, status, cwd: 'D:/p', createdAt: 0 }) as any;
          const ordered = [mk('a', 'waiting'), mk('b', 'running'), mk('c', 'idle'), mk('d', 'waiting')];
          assert.deepEqual(attentionTasks(ordered, new Set(['c', 'b', 'gone']), 'd').map((task) => task.id), ['c', 'a'], 'running tasks are excluded even if previously unread');
          assert.deepEqual(attentionTasks(ordered, undefined, null).map((task) => task.id), ['a', 'd']);
          assert.deepEqual(attentionTasks(ordered, new Set(['a']), null).map((task) => task.id), ['a', 'd']);
          assert.deepEqual(
            attentionTasks(ordered, new Set(['c']), null, { d: 100, c: 200, a: 300 }).map((task) => task.id),
            ['d', 'c', 'a'],
            'tasks are ordered by longest wait time first when waitingSince is provided',
          );
        });

        test('task meta formats run time, wait time, cost and diff, clamps sleep jumps and persists folder override', () => {
          assert.equal(formatBusy(undefined), '');
          assert.equal(formatBusy(59_000), '');
          assert.equal(formatBusy(12 * 60_000 + 5_000), '12m');
          assert.equal(formatBusy(120 * 60_000), '2h');
          assert.equal(formatBusy(125 * 60_000), '2h 5m');
          assert.equal(formatBusy(Number.NaN), '');
          assert.equal(formatWaitDuration(10_000), '<1m');
          assert.equal(formatWaitDuration(5 * 60_000), '5m');
          assert.equal(formatWaitDuration(-1), '');
          assert.equal(clampBusyDelta(30_000), 30_000);
          assert.equal(clampBusyDelta(3 * 3600_000), MAX_BUSY_SLICE_MS, 'system sleep jumps are capped');
          assert.equal(clampBusyDelta(-500), 0);
          assert.equal(formatCost(undefined), '');
          assert.equal(formatCost(-1), '');
          assert.equal(formatCost(0), '$0');
          assert.equal(formatCost(0.004), '<$0.01');
          assert.equal(formatCost(0.426), '$0.43');
          assert.equal(formatCost(123.6), '$124');
          assert.equal(formatDiff(null), null);
          assert.equal(formatDiff({ added: 0, deleted: 0, files: 0, uncommitted: 0, commits: 0 }), null);
          assert.deepEqual(formatDiff({ added: 120, deleted: 34, files: 5, uncommitted: 1, commits: 2 }), { lines: '+120 −34', files: 5 });
          assert.equal(localUrl(5173), 'http://localhost:5173');

          const tasks = [{ id: 'a', busyMs: 1000 }, { id: 'b' }] as any[];
          assert.equal(addBusyTime(tasks, new Map([['a', 500]])), tasks, 'sub-second deltas do not rewrite state');
          const next = addBusyTime(tasks, new Map([['a', 60_000], ['b', 2_000], ['zz', 9_000]]));
          assert.deepEqual(next.map((task: any) => task.busyMs), [61_000, 2_000]);

          const raw = { folders: [{ path: 'D:/p', isExpanded: true }], tasks: [
            { id: 'ok', groupId: 'codex', title: 'ok', cwd: 'D:/p.worktrees/wt', folder: 'D:/p', createdAt: 1, busyMs: 5000 },
            { id: 'bad', groupId: 'codex', title: 'bad', cwd: 'D:/p', createdAt: 1, busyMs: 'lots' },
            { id: 'neg', groupId: 'codex', title: 'neg', cwd: 'D:/p', createdAt: 1, busyMs: -3 },
          ], activeTaskId: null };
          const state = normalizeState(raw, 'D:/p')!;
          assert.deepEqual(state.tasks.map((task) => task.busyMs), [5000, undefined, undefined]);
          assert.equal(taskFolder(state.tasks[0]), 'D:/p', 'folder override keeps review/handoff tasks under the original project');
        });

        test('long screenshot stitcher joins scrolled frames once and keeps fixed header and footer', () => {
          const width = 80;
          const header = 10;
          const footer = 8;
          const frameHeight = 120;
          const body = frameHeight - header - footer;
          const pixel = (seed: number, x: number) => ((Math.imul(seed + 1, 2654435761) ^ Math.imul(x + 7, 40503)) >>> 0) | 0xff000000;
          const pageRow = (y: number) => { const b = Buffer.alloc(width * 4); for (let x = 0; x < width; x++) b.writeUInt32LE(pixel(y, x) >>> 0, x * 4); return b; };
          const fixedRow = (y: number, tag: number) => { const b = Buffer.alloc(width * 4); for (let x = 0; x < width; x++) b.writeUInt32LE(pixel(100000 * tag + y, x) >>> 0, x * 4); return b; };
          const frameAt = (offset: number) => {
            const rows: Buffer[] = [];
            for (let y = 0; y < header; y++) rows.push(fixedRow(y, 1));
            for (let y = 0; y < body; y++) rows.push(pageRow(offset + y));
            for (let y = 0; y < footer; y++) rows.push(fixedRow(y, 2));
            return { data: Buffer.concat(rows), width, height: frameHeight };
          };

          const stitcher = new LongScreenshotStitcher(frameAt(0));
          assert.equal(stitcher.push(frameAt(0)).status, 'same');
          assert.deepEqual(stitcher.push(frameAt(37)), { status: 'appended', added: 37, height: frameHeight + 37 });
          assert.equal(stitcher.push(frameAt(90)).status, 'appended');
          // 滚动距离超过重叠范围：接不上，结果保持不变，往回滚到能重叠的位置后可以继续
          assert.deepEqual(stitcher.push(frameAt(90 + body - 4)), { status: 'lost', added: 0, height: frameHeight + 90 });
          assert.equal(stitcher.push(frameAt(140)).status, 'appended');

          const expectedRows: Buffer[] = [];
          for (let y = 0; y < header; y++) expectedRows.push(fixedRow(y, 1));
          for (let y = 0; y < 140 + body; y++) expectedRows.push(pageRow(y));
          for (let y = 0; y < footer; y++) expectedRows.push(fixedRow(y, 2));
          const result = stitcher.toBitmap();
          assert.equal(result.height, header + 140 + body + footer);
          assert.ok(result.data.equals(Buffer.concat(expectedRows)), 'stitched pixels match the scrolled page exactly once');

          // 尺寸不同的帧视为接不上；超过像素上限后停止增长
          assert.equal(stitcher.push({ data: Buffer.alloc(width * 4 * 10), width, height: 10 }).status, 'lost');
          const capped = new LongScreenshotStitcher(frameAt(0), width * (frameHeight + 20));
          const capResult = capped.push(frameAt(50));
          assert.equal(capResult.status, 'full');
          assert.equal(capped.height, frameHeight + 20);
          assert.equal(capped.push(frameAt(60)).status, 'full');
        });
        test('long screenshot wheel gate keeps consecutive frames overlapping', () => {
          assert.equal(wheelDeltaPx(3, 1, 800), 48, 'line mode is converted to pixels');
          assert.equal(wheelDeltaPx(1, 2, 800), 800, 'page mode uses the page height');
          assert.equal(wheelDeltaPx(-120, 0, 800), -120);
          const gate = new LongShotWheelGate(200);
          assert.equal(gate.pending, false);
          assert.equal(gate.allow(60), true);
          assert.equal(gate.allow(40), true, 'scrolling up to half the selection is let through');
          assert.equal(gate.allow(1), false, 'beyond half the selection is held back');
          assert.equal(gate.allow(-500), true, 'scrolling up is never held back');
          assert.equal(gate.pending, true);
          gate.reset();
          assert.equal(gate.allow(500), true, 'the first scroll after a frame always goes through even if larger than the budget');
          assert.equal(gate.allow(1), false);
          const tiny = new LongShotWheelGate(10);
          assert.equal(tiny.allow(24), true);
          tiny.reset();
          assert.equal(tiny.allow(20), true);
          assert.equal(tiny.allow(4), true, 'tiny selections still get a minimum budget');
          assert.equal(tiny.allow(1), false);
        });
        test('markdownStats computes Chinese/English word counts and reading time and listProjectDirectory attaches them', async () => {
          assert.equal(isMarkdownFile('draft.md'), true);
          assert.equal(isMarkdownFile('README.MARKDOWN'), true);
          assert.equal(isMarkdownFile('main.ts'), false);
          assert.deepEqual(computeMarkdownStats(''), { words: 0, minutes: 0 });
          const sample = [
            '---',
            'title: ignored frontmatter words',
            '---',
            '# 标题测试',
            '',
            '正文包含十个汉字字符，以及 English words 与 [链接文字](https://example.com/a/b/c) 和 ![图片](a.png)。',
          ].join('\\n');
          const stats = computeMarkdownStats(sample);
          // CJK: 标题测试(4) + 正文包含十个汉字字符(10) + 以及(2) + 与(1) + 链接文字(4) + 和(1) = 22; Latin: English, words = 2 -> 24
          assert.equal(stats.words, 24);
          assert.equal(stats.minutes, 1);

          const longText = '中'.repeat(850);
          assert.deepEqual(computeMarkdownStats(longText), { words: 850, minutes: 3 });

          const dir = fs.mkdtempSync(path.join(fixtureRoot, 'md-tree-'));
          await fsp.writeFile(path.join(dir, 'article.md'), '# 标题\\n' + '字'.repeat(420), 'utf-8');
          await fsp.writeFile(path.join(dir, '.hidden.md'), 'hidden', 'utf-8');
          await fsp.writeFile(path.join(dir, 'notes.txt'), 'plain text', 'utf-8');
          const listed = await listProjectDirectory(dir);
          assert.equal(listed.ok, true);
          const mdEntry = listed.entries.find((e) => e.name === 'article.md');
          const hiddenEntry = listed.entries.find((e) => e.name === '.hidden.md');
          const txtEntry = listed.entries.find((e) => e.name === 'notes.txt');
          assert.deepEqual(mdEntry?.markdownStats, { words: 422, minutes: 2 });
          assert.equal(hiddenEntry?.markdownStats, undefined);
          assert.equal(txtEntry?.markdownStats, undefined);
        });
        test('cjkTypography detects, fixes, skips regions, preserves CRLF, stays idempotent, honors limit, and meets 1MB perf budget', () => {
          assert.deepEqual(findTypographyIssues(''), []);
          assert.equal(fixTypography(''), '');

          // Rule 1: cjk-latin-space
          assert.deepEqual(findTypographyIssues('用Claude写作'), [
            { rule: 'cjk-latin-space', line: 1, column: 1, length: 0, original: '', replacement: ' ' },
            { rule: 'cjk-latin-space', line: 1, column: 7, length: 0, original: '', replacement: ' ' },
          ]);
          assert.equal(fixTypography('用Claude写作'), '用 Claude 写作');
          assert.equal(fixTypography('第3章'), '第 3 章');

          // Rule 2: fullwidth-punct
          assert.deepEqual(findTypographyIssues('你好, 世界;测试:看!吗?'), [
            { rule: 'fullwidth-punct', line: 1, column: 2, length: 2, original: ', ', replacement: '，' },
            { rule: 'fullwidth-punct', line: 1, column: 6, length: 1, original: ';', replacement: '；' },
            { rule: 'fullwidth-punct', line: 1, column: 9, length: 1, original: ':', replacement: '：' },
            { rule: 'fullwidth-punct', line: 1, column: 11, length: 1, original: '!', replacement: '！' },
            { rule: 'fullwidth-punct', line: 1, column: 13, length: 1, original: '?', replacement: '？' },
          ]);
          assert.equal(fixTypography('你好, 世界;测试:看!吗?'), '你好，世界；测试：看！吗？');
          assert.equal(fixTypography('你好.'), '你好。');
          assert.equal(fixTypography('你好. 世界'), '你好。世界');
          assert.equal(fixTypography('你好.世界'), '你好。世界');
          assert.equal(fixTypography('你好 (世界) 吗'), '你好（世界）吗');

          // Rule 3: dash
          assert.deepEqual(findTypographyIssues('甲——乙—丙––丁–戊'), [
            { rule: 'dash', line: 1, column: 1, length: 2, original: '——', replacement: '--' },
            { rule: 'dash', line: 1, column: 4, length: 1, original: '—', replacement: '--' },
            { rule: 'dash', line: 1, column: 6, length: 2, original: '––', replacement: '--' },
          ]);
          assert.equal(fixTypography('甲——乙—丙––丁–戊'), '甲--乙--丙--丁–戊');

          // Rule 4: space-around-fullwidth (keeps line-leading indent and line-trailing spaces)
          assert.deepEqual(findTypographyIssues('你好 ， 世界'), [
            { rule: 'space-around-fullwidth', line: 1, column: 2, length: 1, original: ' ', replacement: '' },
            { rule: 'space-around-fullwidth', line: 1, column: 4, length: 1, original: ' ', replacement: '' },
          ]);
          assert.equal(fixTypography('  （一） 标题  \\n  「引用」  '), '  （一）标题  \\n  「引用」  ');

          // Negative cases
          const englishSample = 'Hello, world! v1.0 foo(bar) a, b 中文... 中文.md 用(Claude)写作';
          assert.deepEqual(findTypographyIssues(englishSample), []);
          assert.equal(fixTypography(englishSample), englishSample);

          // Markdown syntax: image "![" keeps its "!", spaces after list / quote / heading / task markers are kept
          const mdSyntax = ['如下图![示意](a.png)', '- 「引用」', '> （注）说明', '1. 《书名》', '## 「标题」', '- [ ] 「待办」', '  * > 「嵌套」', '正文 「中间」'];
          assert.equal(fixTypography(mdSyntax.join('\\n')), [...mdSyntax.slice(0, -1), '正文「中间」'].join('\\n'));

          // Skipped regions
          const skippedDoc = [
            '---',
            'title: 中文English, test——dash',
            '---',
            '\`\`\`ts',
            'const x = "中文English, test——dash";',
            '\`\`\`',
            '~~~md',
            '中文English',
            '~~~',
            '行内 \`中文English\` 与 \`\`中文English \`inner\` \`\`, 网址 http://example.com/中文English 与 https://example.com/中文English(1)',
            '链接 [用Claude写作](https://example.com/中文English) 与图片 ![用Claude写作](img/中文English.png)',
            '标签 <span data-x="中文English">用Claude写作</span> <!-- 中文English -->',
          ].join('\\n');
          const expectedSkippedDoc = [
            '---',
            'title: 中文English, test——dash',
            '---',
            '\`\`\`ts',
            'const x = "中文English, test——dash";',
            '\`\`\`',
            '~~~md',
            '中文English',
            '~~~',
            '行内 \`中文English\` 与 \`\`中文English \`inner\` \`\`, 网址 http://example.com/中文English 与 https://example.com/中文English(1)',
            '链接 [用 Claude 写作](https://example.com/中文English) 与图片 ![用 Claude 写作](img/中文English.png)',
            '标签 <span data-x="中文English">用 Claude 写作</span> <!-- 中文English -->',
          ].join('\\n');
          assert.equal(fixTypography(skippedDoc), expectedSkippedDoc);

          // CRLF preservation & line/column tracking
          const crlfInput = '第一行用Claude\\r\\n第二行你好, 世界\\r\\n';
          const crlfIssues = findTypographyIssues(crlfInput);
          assert.deepEqual(crlfIssues, [
            { rule: 'cjk-latin-space', line: 1, column: 4, length: 0, original: '', replacement: ' ' },
            { rule: 'fullwidth-punct', line: 2, column: 5, length: 2, original: ', ', replacement: '，' },
          ]);
          assert.equal(fixTypography(crlfInput), '第一行用 Claude\\r\\n第二行你好，世界\\r\\n');

          // Idempotence on combined rules
          const mixed = '用Claude写作, 并测试 (第3章) ——「全部通过」!  \\r\\n  （保留缩进） 与空格  ';
          const fixedOnce = fixTypography(mixed);
          const fixedTwice = fixTypography(fixedOnce);
          assert.equal(fixedTwice, fixedOnce);
          assert.deepEqual(findTypographyIssues(fixedOnce), []);

          // Limit truncation vs full fix
          const many = '用A'.repeat(600);
          assert.equal(findTypographyIssues(many).length, 500);
          assert.equal(findTypographyIssues(many, 10).length, 10);
          assert.equal(findTypographyIssues(many, 0).length, 0);
          assert.deepEqual(findTypographyIssues(fixTypography(many)), []);

          // Performance: 1 MB mixed text within 200 ms
          const chunk = '第1章用Claude写作, 测试 (例子) ——「正常」. \`跳过English\` https://a.com/中文English\\n';
          const bigText = chunk.repeat(Math.ceil((1024 * 1024) / chunk.length));
          const t0 = performance.now();
          const bigFixed = fixTypography(bigText);
          const elapsedMs = performance.now() - t0;
          assert.ok(bigText.length >= 1024 * 1024);
          assert.ok(bigFixed.length > bigText.length);
          assert.ok(elapsedMs < 200, \`1 MB fixTypography took \${elapsedMs.toFixed(1)} ms (>= 200 ms)\`);
        });

        test('radial palette geometry, brand colors, laser coordinates, and shortest-angle tracking', () => {
          const g5 = computeRadialWheelGeometry(5);
          assert.ok(g5.rHub < g5.rIn, 'hub should sit inside rIn to leave a visible laser channel');
          assert.equal(g5.hubDiameter, g5.rHub * 2);
          assert.ok(g5.channelGap >= 10, 'channelGap should give enough clearance for the laser beam');
          const g14 = computeRadialWheelGeometry(14);
          assert.ok(g14.rMid > g5.rMid && g14.channelGap >= 10);

          const single = buildRoundedSectorPath(g5.cx, g5.cy, g5.rIn, g5.rOut, 0, 1, 0, 0);
          assert.ok(single.d.includes('Z'));
          const sector0 = buildRoundedSectorPath(g5.cx, g5.cy, g5.rIn, g5.rOut, 0, 5, 0, 0);
          assert.ok(Math.abs(sector0.midAngle - (-Math.PI / 2)) < 1e-6);
          assert.ok(buildArcPath(0, 0, g5.rHub, -0.5, 0.5).startsWith('M '));
          assert.ok(buildArcPath(0, 0, g5.rHub, 0, Math.PI * 2).includes('A '));

          assert.equal(resolveCliBrandRgb('claude'), '217 119 87');
          assert.equal(resolveCliBrandRgb('codex'), '16 163 127');
          assert.equal(resolveCliBrandRgb('custom-my-cli', 'terminal'), '52 211 153');
          assert.equal(resolveCliBrandRgb('custom-unknown', 'unknown'), null);

          const laser = computeLaserSegment(g5, -Math.PI / 2, 3.5);
          assert.equal(laser.rEnd, g5.rHub);
          assert.ok(laser.length >= 16, 'laser beam should be long enough to cross the channel clearly');
          assert.ok(Math.abs(laser.hitX - g5.cx) < 1e-6);
          assert.ok(Math.abs(laser.hitY - (g5.cy - g5.rHub)) < 1e-6);

          assert.equal(advanceShortestAngle(null, -90), -90);
          assert.equal(advanceShortestAngle(170, -170), 190);
          assert.equal(advanceShortestAngle(-170, 170), -190);
          assert.equal(advanceShortestAngle(0, 72), 72);
        });

        test('active file context MCP server, config registration, bare filename resolution, and auto-attach suffix', async () => {
          const workspaceDir = path.join(fixtureRoot, 'active-file-workspace');
          const subDir = path.join(workspaceDir, 'src', 'shared');
          const subDir2 = path.join(workspaceDir, 'src', 'other');
          fs.mkdirSync(subDir, { recursive: true });
          fs.mkdirSync(subDir2, { recursive: true });
          const targetFile = path.join(subDir, 'annotations.ts');
          fs.writeFileSync(targetFile, 'line1\\nline2\\nline3\\n', 'utf8');
          fs.writeFileSync(path.join(subDir, 'dup.ts'), 'a', 'utf8');
          fs.writeFileSync(path.join(subDir2, 'dup.ts'), 'b', 'utf8');

          // Bare filename resolution: unique succeeds, duplicate returns null
          const resolved = await resolvePreviewCandidates(workspaceDir, ['annotations.ts', 'dup.ts', 'missing.ts', 'src/shared/dup.ts']);
          assert.equal(path.resolve(resolved[0]), path.resolve(targetFile));
          assert.equal(resolved[1], null);
          assert.equal(resolved[2], null);
          assert.equal(path.resolve(resolved[3]), path.resolve(path.join(subDir, 'dup.ts')));

          // Active file state & MCP tool calls
          setActiveOpenFile(null);
          const emptyDetail = await readActiveOpenFileDetail();
          assert.equal(emptyDetail.open, false);

          setActiveOpenFile({ cwd: workspaceDir, path: targetFile, relativePath: 'src/shared/annotations.ts', line: 2 });
          const diskDetail = await readActiveOpenFileDetail({ startLine: 2, endLine: 3 });
          assert.equal(diskDetail.open, true);
          assert.equal(diskDetail.source, 'disk');
          assert.equal(diskDetail.relativePath, 'src/shared/annotations.ts');
          assert.equal(diskDetail.content, 'line2\\nline3');

          setActiveOpenFile({
            cwd: workspaceDir,
            path: targetFile,
            relativePath: 'src/shared/annotations.ts',
            dirty: true,
            unsavedContent: 'draft1\\ndraft2',
          });
          const draftDetail = await readActiveOpenFileDetail();
          assert.equal(draftDetail.open, true);
          assert.equal(draftDetail.source, 'unsaved-buffer');
          assert.equal(draftDetail.dirty, true);
          assert.equal(draftDetail.content, 'draft1\\ndraft2');

          const initResp = await handleMcpJsonRpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26' } });
          assert.equal(initResp.result.serverInfo.name, 'oneai-workspace');
          const listResp = await handleMcpJsonRpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
          assert.equal(listResp.result.tools[0].name, 'get_active_file');
          const callResp = await handleMcpJsonRpc({
            jsonrpc: '2.0',
            id: 3,
            method: 'tools/call',
            params: { name: 'get_active_file', arguments: {} },
          });
          assert.equal(callResp.result.isError, false);
          assert.ok(callResp.result.content[0].text.includes('draft1\\ndraft2'));
          setActiveOpenFile(null);

          // MCP config registration preserves existing entries & skips malformed JSON
          const mcpFile = path.join(fixtureRoot, 'agy', 'mcp_config.json');
          fs.mkdirSync(path.dirname(mcpFile), { recursive: true });
          fs.writeFileSync(mcpFile, JSON.stringify({ theme: 'dark', mcpServers: { existing: { command: 'echo' } } }), 'utf8');
          const mcpEntry = { command: 'node', args: ['bridge.cjs'], env: { ELECTRON_RUN_AS_NODE: '1' } };
          const reg1 = registerWorkspaceMcpFile(mcpFile, mcpEntry);
          assert.deepEqual(reg1, { ok: true, changed: true });
          const reg2 = registerWorkspaceMcpFile(mcpFile, mcpEntry);
          assert.deepEqual(reg2, { ok: true, changed: false });
          const savedDoc = JSON.parse(fs.readFileSync(mcpFile, 'utf8'));
          assert.equal(savedDoc.theme, 'dark');
          assert.deepEqual(savedDoc.mcpServers.existing, { command: 'echo' });
          assert.deepEqual(savedDoc.mcpServers['oneai-workspace'], mcpEntry);

          const brokenFile = path.join(fixtureRoot, 'agy', 'broken.json');
          fs.writeFileSync(brokenFile, '{not valid json', 'utf8');
          const regBroken = registerWorkspaceMcpFile(brokenFile, mcpEntry);
          assert.equal(regBroken.ok, false);
          assert.equal(fs.readFileSync(brokenFile, 'utf8'), '{not valid json');

          // CLI flags helpers
          assert.ok(withCodexMcpFlags('codex --no-alt-screen', 'http://127.0.0.1:9999/mcp').includes('mcp_servers.oneai_workspace.url='));
          assert.equal(withCodexMcpFlags('codex login', 'http://127.0.0.1:9999/mcp'), 'codex login');
          assert.ok(withClaudeMcpConfig('claude', 'C:/Users/Test/claude-mcp.json').includes('--mcp-config'));
          assert.equal(withClaudeMcpConfig('claude mcp list', 'C:/Users/Test/claude-mcp.json'), 'claude mcp list');

          // Auto-attach prompt suffix
          const activeFile = { cwd: 'D:\\\\Repo', relativePath: 'src/shared/annotations.ts', line: 12 };
          assert.equal(
            buildAutoAttachPromptSuffix({
              enabled: true,
              cliGroupId: 'agy',
              taskCwd: 'd:/repo/',
              activeFile,
              hasDraft: true,
              bracketedPaste: true,
              screenBlocked: false,
              cursorLine: '> 查看当前打开文件',
            }),
            ' (当前打开文件: src/shared/annotations.ts:12)',
          );
          assert.equal(
            buildAutoAttachPromptSuffix({
              enabled: true,
              cliGroupId: 'terminal',
              taskCwd: 'd:/repo',
              activeFile,
              hasDraft: true,
              bracketedPaste: true,
              screenBlocked: false,
              cursorLine: '> dir',
            }),
            null,
          );
          assert.equal(
            buildAutoAttachPromptSuffix({
              enabled: true,
              cliGroupId: 'claude',
              taskCwd: 'd:/repo',
              activeFile,
              hasDraft: true,
              bracketedPaste: true,
              screenBlocked: false,
              cursorLine: '❯ /model',
            }),
            null,
          );
          assert.equal(
            buildAutoAttachPromptSuffix({
              enabled: true,
              cliGroupId: 'codex',
              taskCwd: 'd:/repo',
              activeFile,
              hasDraft: true,
              bracketedPaste: true,
              screenBlocked: false,
              cursorLine: '› y',
            }),
            null,
          );
          assert.equal(
            buildAutoAttachPromptSuffix({
              enabled: true,
              cliGroupId: 'codex',
              taskCwd: 'd:/repo',
              activeFile,
              hasDraft: true,
              bracketedPaste: true,
              screenBlocked: true,
              cursorLine: '› 查看',
            }),
            null,
          );

          // Hidden-cursor Ink CLI draftText fallback & Git worktree matching
          let draft = '';
          draft = nextDraftText(draft, '查看当前打开文');
          draft = nextDraftText(draft, '件x');
          draft = nextDraftText(draft, '\\x7f');
          assert.equal(draft, '查看当前打开文件');
          assert.equal(
            buildAutoAttachPromptSuffix({
              enabled: true,
              cliGroupId: 'agy',
              taskCwd: 'D:/Repo.worktrees/wt1',
              taskRootCwd: 'D:/Repo',
              activeFile: { cwd: 'D:/Repo', path: 'D:/Repo/src/shared/annotations.ts', relativePath: 'src/shared/annotations.ts', line: 5 },
              hasDraft: true,
              bracketedPaste: true,
              screenBlocked: false,
              cursorLine: '',
              draftText: draft,
            }),
            ' (当前打开文件: D:/Repo/src/shared/annotations.ts:5)',
          );
          assert.equal(nextDraftText(draft, '\\x1b[A'), '查看当前打开文件');
          assert.equal(nextDraftText(draft, '\\r'), '');
          assert.equal(nextDraftText('', '/model'), '/model');
          assert.equal(
            buildAutoAttachPromptSuffix({
              enabled: true,
              cliGroupId: 'agy',
              taskCwd: 'D:/Repo',
              activeFile,
              hasDraft: true,
              bracketedPaste: true,
              screenBlocked: false,
              cursorLine: '',
              draftText: '/model',
            }),
            null,
          );

          // OSC 8 file:// URI parsing
          assert.deepEqual(parseTerminalFileUri('file:///D:/GitHub/OneAI/src/shared/annotations.ts#L18'), {
            file: 'D:/GitHub/OneAI/src/shared/annotations.ts',
            line: 18,
          });
          assert.deepEqual(parseTerminalFileUri('file:///D:/GitHub/OneAI/src/App.tsx:42:3'), {
            file: 'D:/GitHub/OneAI/src/App.tsx',
            line: 42,
          });
          assert.equal(parseTerminalFileUri('https://example.com/a.ts'), null);

          // Hard-wrapped filenames across narrow TUI lines
          const lineA = '  包含 FileWorkspace.tsx、WorkspaceCliPane.';
          const lineB = '  tsx 等），请指定需要查看的文件。';
          const fwd = extractWrappedPathMatches(null, lineA, lineB, 42);
          assert.equal(fwd.length, 1);
          assert.equal(fwd[0].file, 'WorkspaceCliPane.tsx');
          assert.equal(lineA.slice(fwd[0].start, fwd[0].start + fwd[0].length), 'WorkspaceCliPane.');

          const bwd = extractWrappedPathMatches(lineA, lineB, null, 42);
          assert.equal(bwd.length, 1);
          assert.equal(bwd[0].file, 'WorkspaceCliPane.tsx');
          assert.equal(lineB.slice(bwd[0].start, bwd[0].start + bwd[0].length), 'tsx');
        });

        test('terminal image preview helpers handle image detection, tray limits, popover clamping and zoom', () => {
          assert.equal(isImagePath('C:\\\\Users\\\\a\\\\AppData\\\\Local\\\\Temp\\\\OneAI_Images\\\\paste_1797230924886_3.png'), true);
          assert.equal(isImagePath('"/tmp/photo.WEBP"'), true);
          assert.equal(isImagePath('src/App.tsx'), false);
          assert.equal(isImagePath('.png'), false);

          assert.equal(imageFileName('C:\\\\Temp\\\\OneAI_Images\\\\paste_1_3.png'), 'paste_1_3.png');
          assert.equal(imageFileName('/var/tmp/pic.jpg'), 'pic.jpg');

          assert.equal(extractSingleInsertedImagePath('"C:\\\\Temp\\\\a b.png" '), 'C:\\\\Temp\\\\a b.png');
          assert.equal(extractSingleInsertedImagePath('C:\\\\Temp\\\\a.png '), 'C:\\\\Temp\\\\a.png');
          assert.equal(extractSingleInsertedImagePath('"a.png" "b.png"'), null);
          assert.equal(extractSingleInsertedImagePath('hello world'), null);

          let list = [];
          for (let i = 1; i <= 8; i++) {
            list = upsertPastedImage(list, { path: \`C:\\\\tmp\\\\p_\${i}.png\`, name: \`p_\${i}.png\`, url: \`oneai-media://file/\${i}\`, addedAt: i }, 6);
          }
          assert.equal(list.length, 6);
          assert.equal(list[0].name, 'p_3.png');
          assert.equal(list[5].name, 'p_8.png');
          // 重复路径应去重并移到末尾
          list = upsertPastedImage(list, { path: 'c:/tmp/P_4.png', name: 'P_4.png', url: 'oneai-media://file/4b', addedAt: 99 }, 6);
          assert.equal(list.length, 6);
          assert.equal(list[5].url, 'oneai-media://file/4b');
          list = removePastedImage(list, 'C:\\\\tmp\\\\p_4.png');
          assert.equal(list.length, 5);

          // 悬停卡片优先在上方，上方不足时自动翻到下方，左右不越界
          const above = computeHoverPopoverPos({ x: 300, y: 260 }, { width: 800, height: 500 }, { width: 248, height: 188 });
          assert.equal(above.placement, 'above');
          assert.ok(above.top >= 12 && above.top < 260);
          const below = computeHoverPopoverPos({ x: 20, y: 40 }, { width: 800, height: 500 }, { width: 248, height: 188 });
          assert.equal(below.placement, 'below');
          assert.equal(below.left, 12);
          assert.ok(below.top > 40);

          assert.equal(clampLightboxZoom(0.05), 0.25);
          assert.equal(clampLightboxZoom(9), 5);
          assert.equal(clampLightboxZoom(Number.NaN), 1);

          // 末尾图片路径删除：直接退格对应字符数（连带吸收前面一个分隔空格）
          const imgA = 'C:\\\\Temp\\\\OneAI_Images\\\\paste_1.png';
          const imgB = 'C:\\\\Temp\\\\OneAI_Images\\\\paste_2.png';
          const endPlan = planDraftImageRemoval(\`看看这张 \${imgA}\`, [imgA]);
          assert.ok(endPlan);
          assert.equal(endPlan.nextDraft, '看看这张');
          assert.equal(endPlan.sequence, '\x7f'.repeat(imgA.length + 1));

          // 中间图片路径删除（带引号路径 + 后方有中文）：左移 -> 退格 -> 右移
          const quotedImg = '"C:\\\\Temp\\\\a b.png"';
          const midPlan = planDraftImageRemoval(\`前 \${quotedImg} 后文\`, ['C:\\\\Temp\\\\a b.png']);
          assert.ok(midPlan);
          assert.equal(midPlan.nextDraft, '前 后文');
          assert.equal(midPlan.sequence, '\x1b[D'.repeat(2) + '\x7f'.repeat(quotedImg.length + 1) + '\x1b[C'.repeat(2));

          // 连续删两张图
          const twoDraft = \`\${imgA} \${imgB}\`;
          const step1 = planDraftImageRemoval(twoDraft, [imgA]);
          assert.ok(step1 && step1.nextDraft === imgB);
          const step2 = planDraftImageRemoval(step1.nextDraft, [imgB]);
          assert.ok(step2 && step2.nextDraft === '');

          // 多行草稿：仅允许删除最后一行中的路径，避免跨行方向键错位
          assert.equal(canRemoveImageFromDraft(\`\${imgA}\n第二行文字\`, [imgA]), false);
          assert.equal(canRemoveImageFromDraft(\`第一行\n\${imgB}\`, [imgB]), true);
          assert.equal(canRemoveImageFromDraft('普通文本', [imgA]), false);
        });

        test('grantImagePreview issues streaming media URLs for allowed images and rejects non-images or outside paths', async () => {
          const workDir = path.join(fixtureRoot, 'img-grant-work');
          const outsideDir = path.join(fixtureRoot, 'img-grant-outside');
          await fs.promises.mkdir(workDir, { recursive: true });
          await fs.promises.mkdir(outsideDir, { recursive: true });
          const pngPath = path.join(workDir, 'shot.png');
          const txtPath = path.join(workDir, 'note.txt');
          const outsidePng = path.join(outsideDir, 'secret.png');
          await fs.promises.writeFile(pngPath, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
          await fs.promises.writeFile(txtPath, 'hello');
          await fs.promises.writeFile(outsidePng, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));

          const granted = await grantImagePreview(workDir, pngPath);
          assert.ok(granted && granted.url.startsWith('oneai-media://file/'));
          const resolved = resolveMediaGrant(granted.url);
          assert.ok(resolved && resolved.mime === 'image/png');

          assert.equal(await grantImagePreview(workDir, txtPath), null);
          assert.equal(await grantImagePreview(workDir, outsidePng), null);
        });
      `,
    },
    bundle: true,
    platform: 'node',
    format: 'cjs',
    outfile: suiteFile,
    plugins: [stubPlugin],
  });

  const fixtureRoot = path.join(outDir, 'fixtures');
  await fs.mkdir(fixtureRoot, { recursive: true });
  const exitCode = await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [...(process.argv[2] ? ['--test-name-pattern', process.argv[2]] : []), suiteFile], {
      stdio: 'inherit',
      windowsHide: true,
      env: { ...process.env, ONEAI_CHECK_FIXTURE_ROOT: fixtureRoot },
    });
    child.on('error', reject);
    child.on('exit', (code) => resolve(code ?? 1));
  });
  process.exitCode = exitCode;
} finally {
  await fs.rm(outDir, { recursive: true, force: true }).catch(() => {});
}

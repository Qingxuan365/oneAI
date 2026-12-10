import { spawn, type ChildProcess } from 'node:child_process';
import { execFile } from './exec-worker';
import { BrowserWindow, ipcMain } from 'electron';
import type {
  CliEnvironmentInfo,
  CliInstallBatchResult,
  CliInstallEvent,
  CliInstallOutcome,
  CliInstallProbeReport,
  KnownCliInfo,
} from '../shared/types';
import { detectGitInstalled, detectInstalledClis, detectNodeInstalled, listKnownClis, refreshProcessPath } from './cli-detect';
import { CLI_PREREQUISITES, planCliPrerequisites, type CliPrerequisiteId, type CliPrerequisitePlan } from '../shared/cliPrerequisites';
import { chooseInstallSource } from '../shared/cliInstallSource';
import { probeCliInstallSources } from './cli-install-network';
import { t } from './i18n';

/** 单次安装的硬上限：Codex 安装包约 188 MB，慢速网络下必须留足时间，不能按十分钟一刀切 */
export const INSTALL_TIMEOUT_MS = 30 * 60 * 1000;
/** 子进程连续这么久没有任何输出才判定卡死，避免误杀正在静默下载的官方脚本 */
export const INSTALL_STALL_TIMEOUT_MS = 10 * 60 * 1000;
/** 长时间没有输出时，每隔这么久在日志里报一次已用时，让用户知道还在装 */
const INSTALL_HEARTBEAT_MS = 30 * 1000;

/** 从已知 CLI 清单里按请求顺序筛选可自动安装的项，并去重；拒绝任何未登记的 id */
export function selectInstallableClis(
  cliIds: unknown,
  knownClis: readonly KnownCliInfo[] = listKnownClis(),
): Array<KnownCliInfo & { installer: NonNullable<KnownCliInfo['installer']> }> {
  if (!Array.isArray(cliIds)) return [];
  const byId = new Map<string, KnownCliInfo & { installer: NonNullable<KnownCliInfo['installer']> }>();
  for (const cli of knownClis) {
    if (cli.installer?.powershellCommand) {
      byId.set(cli.id, cli as KnownCliInfo & { installer: NonNullable<KnownCliInfo['installer']> });
    }
  }
  const seen = new Set<string>();
  const selected: Array<KnownCliInfo & { installer: NonNullable<KnownCliInfo['installer']> }> = [];
  for (const rawId of cliIds) {
    if (typeof rawId !== 'string' || seen.has(rawId)) continue;
    const match = byId.get(rawId);
    if (!match) continue;
    seen.add(rawId);
    selected.push(match);
  }
  return selected;
}

/** 清理 PowerShell 进度/转义控制序列，保证前端纯文本安装日志可读 */
export function cleanInstallLogChunk(raw: string): string {
  return raw
    .replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '')
    .replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');
}

function killChildTree(child: ChildProcess | null): void {
  if (!child || child.killed) return;
  const pid = child.pid;
  try {
    child.kill();
  } catch {}
  if (process.platform === 'win32' && typeof pid === 'number' && pid > 0) {
    execFile('taskkill.exe', ['/T', '/F', '/PID', String(pid)], { windowsHide: true, timeout: 4000 }, () => {});
  }
}

/** 安装队列中的一项：CLI，或排在最前面的依赖（Git / Node.js，用自带的检测判断是否装好） */
export interface QueueItem {
  id: string;
  command: string;
  /** 依赖项：装完后据此确认是否真的可用（Node.js 还要版本满足） */
  detect?: () => Promise<boolean>;
  /** CLI 项：本批要先装好的依赖；其中任何一项失败或取消，这个 CLI 直接跳过 */
  needs?: CliPrerequisiteId[];
  /** CLI 项：实际执行的是官方脚本还是 npm 镜像，用于向前端说明 */
  source?: 'official' | 'mirror';
}

/** 依赖排在最前，CLI 按所选顺序在后，并记下每个 CLI 依赖本批里的哪些项 */
export function buildInstallQueue(
  clis: ReadonlyArray<{
    id: string;
    name: string;
    installer: { powershellCommand: string };
    source?: 'official' | 'mirror';
  }>,
  plans: readonly CliPrerequisitePlan[],
  detectFor: (plan: CliPrerequisitePlan) => () => Promise<boolean>,
): QueueItem[] {
  const prerequisites = plans.map((plan): QueueItem => ({ id: plan.id, command: CLI_PREREQUISITES[plan.id].command, detect: detectFor(plan) }));
  const items = clis.map((cli): QueueItem => {
    const needs = plans.filter((plan) => plan.neededBy.includes(cli.name)).map((plan) => plan.id);
    return {
      id: cli.id,
      command: cli.installer.powershellCommand,
      ...(needs.length > 0 ? { needs } : {}),
      ...(cli.source ? { source: cli.source } : {}),
    };
  });
  return [...prerequisites, ...items];
}

type RunResult = { ok: boolean; exitCode: number | null; error?: string };

/** 按预检结果准备每个 CLI 的安装方式：官方脚本，或官方源不可达时的 npm 镜像 */
export function prepareInstallClis(
  clis: ReadonlyArray<KnownCliInfo & { installer: NonNullable<KnownCliInfo['installer']> }>,
  report: CliInstallProbeReport | null,
): Array<{
  id: string;
  name: string;
  source: 'official' | 'mirror';
  installer: { powershellCommand: string; requiresGit?: boolean; requiresNode?: boolean; minNodeVersion?: string };
}> {
  const probes = new Map((report?.probes ?? []).map((probe) => [probe.cliId, probe]));
  return clis.map((cli) => {
    const choice = chooseInstallSource(cli.installer, probes.get(cli.id));
    return {
      id: cli.id,
      name: cli.name,
      source: choice.source,
      installer: {
        powershellCommand: choice.command,
        ...(cli.installer.requiresGit ? { requiresGit: true } : {}),
        ...(choice.requiresNode ? { requiresNode: true } : {}),
        ...(cli.installer.minNodeVersion ? { minNodeVersion: cli.installer.minNodeVersion } : {}),
      },
    };
  });
}

async function readEnvironmentInfo(): Promise<CliEnvironmentInfo> {
  const [hasGit, node] = await Promise.all([detectGitInstalled(), detectNodeInstalled()]);
  return {
    hasGit,
    hasNode: node.hasNode,
    ...(node.nodeVersion ? { nodeVersion: node.nodeVersion } : {}),
    platform: process.platform,
  };
}

/** 可替换的外部操作，便于测试安装队列而不真的执行命令 */
export interface CliInstallerDeps {
  runCommand?: (cliId: string, command: string) => Promise<RunResult>;
  detectInstalledIds: (refreshPath: boolean) => Promise<Set<string>>;
  refreshPath: () => Promise<void>;
  /** 安装前网络预检：官方源与 npm 镜像是否可达 */
  probe?: (clis: ReadonlyArray<Pick<KnownCliInfo, 'id' | 'installer'>>) => Promise<CliInstallProbeReport>;
  environment?: () => Promise<CliEnvironmentInfo>;
}

const defaultDeps: CliInstallerDeps = {
  detectInstalledIds: async (refreshPath) =>
    new Set((await detectInstalledClis([], refreshPath ? { refreshPath: true } : undefined)).map((item) => item.id)),
  refreshPath: async () => { await refreshProcessPath(); },
  probe: async (clis) => probeCliInstallSources(clis, { force: true }),
  environment: readEnvironmentInfo,
};

export class CliInstallerService {
  private running = false;
  private canceled = false;
  private activeChild: ChildProcess | null = null;
  private getWindow: () => BrowserWindow | null = () => null;

  constructor(private readonly deps: CliInstallerDeps = defaultDeps) {}

  public setWindowGetter(getWindow: () => BrowserWindow | null): void {
    this.getWindow = getWindow;
  }

  private emit(event: CliInstallEvent): void {
    const win = this.getWindow();
    if (!win || win.isDestroyed()) return;
    win.webContents.send('cli:install-event', event);
  }

  public cancel(): boolean {
    if (!this.running) return false;
    this.canceled = true;
    killChildTree(this.activeChild);
    return true;
  }

  public getEnvironmentInfo(): Promise<CliEnvironmentInfo> {
    return readEnvironmentInfo();
  }

  public async installBatch(cliIds: unknown): Promise<CliInstallBatchResult> {
    const busy = this.checkCanRun();
    if (busy) return busy;
    const queue = selectInstallableClis(cliIds);
    if (queue.length === 0) {
      return { ok: false, error: t('未选择可自动安装的 CLI。') };
    }
    // 所选 CLI 依赖的 Git / Node.js 缺少或版本过低时，先用 winget 装好再装 CLI；先刷新 PATH，避免把外部刚装好的依赖再装一遍
    // 检测环境需要几次 await，先占住队列，防止期间再次点击重复开始
    this.running = true;
    const environment = this.deps.environment ?? readEnvironmentInfo;
    // 先按官方源准备；若官方源不可达且 npm 镜像可达，再换成镜像命令（并要求 Node.js）
    let prepared = prepareInstallClis(queue, null);
    let plans: CliPrerequisitePlan[];
    try {
      await this.deps.refreshPath();
      // 真正开始前重新探测（忽略缓存），用户刚开好代理时仍然走官方脚本
      const report = (await this.deps.probe?.(queue).catch(() => null)) ?? null;
      prepared = prepareInstallClis(queue, report);
      plans = planCliPrerequisites(prepared, await environment());
    } catch {
      plans = [];
    }
    // 装完后按同样的规则重新判断：Node.js 不只要装上，版本也要满足所选 CLI
    const detectFor = (plan: CliPrerequisitePlan) => async () =>
      !planCliPrerequisites(prepared, await environment()).some((next) => next.id === plan.id);
    return this.runQueue(buildInstallQueue(prepared, plans, detectFor), { skipInstalled: true });
  }

  private checkCanRun(): CliInstallBatchResult | null {
    if (this.running) {
      return { ok: false, error: t('已有 CLI 安装任务正在进行，请等待完成或先停止当前安装。') };
    }
    if (process.platform !== 'win32') {
      return { ok: false, error: t('当前仅支持在 Windows 上自动安装 CLI。') };
    }
    return null;
  }

  /** 串行执行安装或更新命令，逐项推送状态与日志；安装时跳过外部已装好的 CLI */
  public async runQueue(queue: QueueItem[], options: { skipInstalled: boolean }): Promise<CliInstallBatchResult> {
    this.running = true;
    this.canceled = false;
    const results: Record<string, CliInstallOutcome> = {};
    // 没装好的依赖：需要它的 CLI 直接跳过，免得再跑一遍注定失败的安装命令
    const failedPrerequisites = new Set<string>();

    try {
      for (const cli of queue) {
        this.emit({ type: 'status', cliId: cli.id, status: 'queued' });
      }

      // 先刷新一次最新系统 PATH，避免误把用户刚在外部装好的 CLI 重装一遍
      let installedNow = await this.deps.detectInstalledIds(true);

      for (const cli of queue) {
        if (this.canceled) {
          results[cli.id] = { ok: false, canceled: true };
          this.emit({ type: 'status', cliId: cli.id, status: 'canceled' });
          continue;
        }
        if (options.skipInstalled && installedNow.has(cli.id)) {
          results[cli.id] = { ok: true, alreadyInstalled: true, detectedAfterInstall: true };
          this.emit({ type: 'status', cliId: cli.id, status: 'done', detectedAfterInstall: true });
          continue;
        }
        const blockedBy = cli.needs?.find((id) => failedPrerequisites.has(id));
        if (blockedBy) {
          const message = t('{name} 没有装好，已跳过这个 CLI。请手动安装 {name} 后重试。', { name: CLI_PREREQUISITES[blockedBy].name });
          results[cli.id] = { ok: false, detectedAfterInstall: false, error: message };
          this.emit({ type: 'status', cliId: cli.id, status: 'error', error: message, detectedAfterInstall: false });
          continue;
        }

        if (cli.source) this.emit({ type: 'source', cliId: cli.id, source: cli.source });
        this.emit({ type: 'status', cliId: cli.id, status: 'installing' });
        this.emit({ type: 'log', cliId: cli.id, chunk: `> ${cli.command}\n` });
        if (cli.source === 'mirror') {
          this.emit({ type: 'log', cliId: cli.id, chunk: `${t('官方安装源不可达，已改用 npm 镜像（npmmirror）。')}\n` });
        }

        const outcome = this.deps.runCommand
          ? await this.deps.runCommand(cli.id, cli.command)
          : await this.runWindowsInstaller(cli.id, cli.command);
        if (this.canceled) {
          results[cli.id] = { ok: false, canceled: true };
          this.emit({ type: 'status', cliId: cli.id, status: 'canceled' });
          continue;
        }

        await this.deps.refreshPath();
        installedNow = await this.deps.detectInstalledIds(false);
        const detectedAfterInstall = cli.detect ? await cli.detect().catch(() => false) : installedNow.has(cli.id);

        if (outcome.ok && !detectedAfterInstall) {
          // 安装命令成功但仍检测不到（或 Node.js 版本仍不够），按依赖没装好处理
          if (cli.detect) failedPrerequisites.add(cli.id);
          const message = t('{name} 安装命令已完成，但仍未检测到可用版本，可能需要重启 OneAI 或手动安装。', { name: CLI_PREREQUISITES[cli.id as CliPrerequisiteId]?.name ?? listKnownClis().find((item) => item.id === cli.id)?.name ?? cli.id });
          results[cli.id] = { ok: false, detectedAfterInstall, error: message };
          this.emit({ type: 'status', cliId: cli.id, status: 'error', error: message, detectedAfterInstall });
        } else if (outcome.ok) {
          results[cli.id] = { ok: true, detectedAfterInstall };
          this.emit({ type: 'status', cliId: cli.id, status: 'done', detectedAfterInstall });
        } else {
          if (cli.detect) failedPrerequisites.add(cli.id);
          const message = outcome.error || t('安装脚本执行失败（退出码 {code}）', { code: outcome.exitCode ?? -1 });
          results[cli.id] = { ok: false, detectedAfterInstall, error: message };
          this.emit({ type: 'status', cliId: cli.id, status: 'error', error: message, detectedAfterInstall });
        }
      }

      const installedIds = [...installedNow];
      this.emit({ type: 'complete', results, installedIds });
      return { ok: true, results, installedIds };
    } finally {
      this.activeChild = null;
      this.running = false;
      this.canceled = false;
    }
  }

  private runWindowsInstaller(cliId: string, powershellCommand: string): Promise<RunResult> {
    return new Promise((resolve) => {
      // 串行执行官方 PowerShell 脚本：启用 TLS 1.2、强制 UTF-8 输出、隐藏进度条杂讯，并把失败退出码原样传回
      const wrapped = [
        '$ProgressPreference = "SilentlyContinue"',
        '$ErrorActionPreference = "Stop"',
        '[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12',
        '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
        '$OutputEncoding = [System.Text.Encoding]::UTF8',
        '$global:LASTEXITCODE = $null',
        powershellCommand,
        'if ($null -ne $LASTEXITCODE -and $LASTEXITCODE -ne 0) { exit $LASTEXITCODE }',
      ].join('\n');

      let settled = false;
      let timedOut = false;
      let lastOutputAt = Date.now();
      const startedAt = Date.now();
      const finish = (value: RunResult) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        clearInterval(stallTimer);
        clearInterval(heartbeat);
        if (this.activeChild === child) this.activeChild = null;
        resolve(value);
      };

      const child = spawn(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', wrapped],
        {
          windowsHide: true,
          env: { ...process.env },
          stdio: ['ignore', 'pipe', 'pipe'],
        },
      );
      this.activeChild = child;

      const timer = setTimeout(() => {
        timedOut = true;
        killChildTree(child);
        finish({ ok: false, exitCode: null, error: t('安装超时，请检查网络连接或代理设置后重试。') });
      }, INSTALL_TIMEOUT_MS);

      // 官方脚本下载大包时本就不输出进度，所以只按「连续多久没有输出」判断卡死，不按总时长误杀
      const stallTimer = setInterval(() => {
        if (settled) return;
        const silentMs = Date.now() - lastOutputAt;
        if (silentMs < INSTALL_STALL_TIMEOUT_MS) return;
        timedOut = true;
        killChildTree(child);
        finish({
          ok: false,
          exitCode: null,
          error: t('安装已连续 {minutes} 分钟没有输出，已停止。请检查网络或代理设置后重试。', {
            minutes: Math.round(silentMs / 60000),
          }),
        });
      }, 15 * 1000);

      // 静默期间定时报一次已用时，让用户知道仍在安装而不是卡死
      const heartbeat = setInterval(() => {
        if (settled) return;
        if (Date.now() - lastOutputAt < 60 * 1000) return;
        const minutes = Math.max(1, Math.round((Date.now() - startedAt) / 60000));
        this.emit({ type: 'log', cliId, chunk: `\n${t('已用时 {minutes} 分钟，仍在安装…', { minutes })}\n` });
      }, INSTALL_HEARTBEAT_MS);

      const handleChunk = (buf: Buffer) => {
        const cleaned = cleanInstallLogChunk(buf.toString('utf8'));
        if (!cleaned) return;
        lastOutputAt = Date.now();
        this.emit({ type: 'log', cliId, chunk: cleaned });
      };

      child.stdout?.on('data', handleChunk);
      child.stderr?.on('data', handleChunk);
      child.on('error', (error) => {
        finish({ ok: false, exitCode: null, error: error.message });
      });
      child.on('close', (code) => {
        if (timedOut) return;
        if (this.canceled) {
          finish({ ok: false, exitCode: code, error: t('安装已取消') });
          return;
        }
        if (code === 0) {
          finish({ ok: true, exitCode: 0 });
        } else {
          finish({ ok: false, exitCode: code });
        }
      });
    });
  }
}

export const cliInstallerService = new CliInstallerService();

export function setupCliInstaller(getWindow: () => BrowserWindow | null): void {
  cliInstallerService.setWindowGetter(getWindow);
  ipcMain.handle('cli:env-info', () => cliInstallerService.getEnvironmentInfo());
  ipcMain.handle('cli:probe-install', async (_event, cliIds: unknown): Promise<CliInstallProbeReport> => {
    const clis = selectInstallableClis(cliIds);
    if (clis.length === 0) return { checkedAt: Date.now(), probes: [] };
    return probeCliInstallSources(clis);
  });
  ipcMain.handle('cli:install', (_event, cliIds: unknown) => cliInstallerService.installBatch(cliIds));
  ipcMain.handle('cli:install-cancel', () => cliInstallerService.cancel());
}

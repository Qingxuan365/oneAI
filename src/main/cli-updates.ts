import { execFile } from './exec-worker';
import fs from 'node:fs';
import path from 'node:path';
import { app, ipcMain, net } from 'electron';
import type { CliUpdateCheckResult, CliUpdateInfo, CliUpdateMeta, KnownCliInfo } from '../shared/types';
import { detectInstalledClis, listKnownClis } from './cli-detect';
import { t } from './i18n';

/** npm 最新版本缓存有效期：12 小时内重复启动不再联网 */
export const LATEST_CACHE_TTL_MS = 12 * 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 8000;
const VERSION_TIMEOUT_MS = 15000;

export type UpdatableCli = KnownCliInfo & { update: CliUpdateMeta };

export interface CheckDeps {
  /** 已安装的 CLI；command 是实际命中的命令（可能是别名） */
  detectInstalled: () => Promise<Array<{ id: string; command: string }>>;
  readVersion: (command: string) => Promise<string | undefined>;
  fetchLatest: (npmPackage: string) => Promise<string>;
  now: () => number;
  cacheFile: string;
  knownClis: readonly KnownCliInfo[];
}

interface LatestCache {
  packages: Record<string, { version: string; fetchedAt: number }>;
}

/** 从 `--version` 输出里取第一个 x.y.z，忽略 `v`、`codex-cli ` 这类前缀 */
export function parseCliVersion(raw: string): string | undefined {
  const match = /(\d+)\.(\d+)\.(\d+)/.exec(raw ?? '');
  return match ? `${Number(match[1])}.${Number(match[2])}.${Number(match[3])}` : undefined;
}

/** 按三段数字比较版本号，返回负数 / 0 / 正数 */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map((part) => Number.parseInt(part, 10) || 0);
  const pb = b.split('.').map((part) => Number.parseInt(part, 10) || 0);
  for (let i = 0; i < 3; i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

/** 按请求顺序筛出登记了更新方式的已知 CLI，并去重；拒绝未登记的 id */
export function selectUpdatableClis(cliIds: unknown, knownClis: readonly KnownCliInfo[] = listKnownClis()): UpdatableCli[] {
  if (!Array.isArray(cliIds)) return [];
  const byId = new Map(knownClis.filter((cli): cli is UpdatableCli => Boolean(cli.update?.command && cli.update.npmPackage)).map((cli) => [cli.id, cli]));
  const seen = new Set<string>();
  const selected: UpdatableCli[] = [];
  for (const rawId of cliIds) {
    if (typeof rawId !== 'string' || seen.has(rawId)) continue;
    const match = byId.get(rawId);
    if (!match) continue;
    seen.add(rawId);
    selected.push(match);
  }
  return selected;
}

/** 运行 `<命令> --version` 读取本机版本；命令只来自 known-clis.json，不接收渲染进程传来的命令 */
export function readInstalledVersion(command: string): Promise<string | undefined> {
  return new Promise((resolve) => {
    const [file, args] = process.platform === 'win32'
      ? ['cmd.exe', ['/d', '/s', '/c', `${command} --version`]]
      : [command, ['--version']];
    execFile(file, args, { windowsHide: true, timeout: VERSION_TIMEOUT_MS }, (_error, stdout, stderr) => {
      resolve(parseCliVersion(`${stdout ?? ''}\n${stderr ?? ''}`));
    });
  });
}

/** 查询 npm 官方源的最新版本；走 Electron 网络栈，沿用系统代理 */
export async function fetchLatestNpmVersion(npmPackage: string): Promise<string> {
  const url = `https://registry.npmjs.org/${npmPackage.replace('/', '%2F')}/latest`;
  const response = await net.fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS), headers: { accept: 'application/json' } });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const version = parseCliVersion(String(((await response.json()) as { version?: unknown })?.version ?? ''));
  if (!version) throw new Error('missing version');
  return version;
}

async function readCache(file: string): Promise<LatestCache> {
  try {
    const parsed = JSON.parse(await fs.promises.readFile(file, 'utf8')) as Partial<LatestCache>;
    return parsed && typeof parsed.packages === 'object' && parsed.packages ? { packages: parsed.packages } : { packages: {} };
  } catch {
    return { packages: {} };
  }
}

async function writeCache(file: string, cache: LatestCache): Promise<void> {
  try {
    await fs.promises.mkdir(path.dirname(file), { recursive: true });
    await fs.promises.writeFile(file, JSON.stringify(cache), 'utf8');
  } catch {
    // 缓存只是节省联网，写失败不影响结果
  }
}

function defaultDeps(): CheckDeps {
  return {
    detectInstalled: () => detectInstalledClis(),
    readVersion: readInstalledVersion,
    fetchLatest: fetchLatestNpmVersion,
    now: () => Date.now(),
    cacheFile: path.join(app.getPath('userData'), 'cli-update-cache.json'),
    knownClis: listKnownClis(),
  };
}

/** 检查本机已安装、且登记了更新方式的 CLI 是否有新版本；任何失败都折算进结果，不抛给调用方 */
export async function checkCliUpdates(options: { force?: boolean; deps?: Partial<CheckDeps> } = {}): Promise<CliUpdateCheckResult> {
  const deps: CheckDeps = { ...defaultDeps(), ...options.deps };
  const checkedAt = deps.now();
  try {
    const installed = new Map((await deps.detectInstalled()).map((item) => [item.id, item.command]));
    const targets = deps.knownClis.filter((cli): cli is UpdatableCli => Boolean(cli.update?.npmPackage && cli.update.command) && installed.has(cli.id));
    if (targets.length === 0) return { ok: true, updates: [], checkedAt };

    const cache = await readCache(deps.cacheFile);
    let cacheChanged = false;
    let fetchFailures = 0;
    const latestOf = async (npmPackage: string): Promise<string | undefined> => {
      const cached = cache.packages[npmPackage];
      if (!options.force && cached && typeof cached.version === 'string' && checkedAt - cached.fetchedAt < LATEST_CACHE_TTL_MS && checkedAt >= cached.fetchedAt) {
        return cached.version;
      }
      try {
        const version = await deps.fetchLatest(npmPackage);
        cache.packages[npmPackage] = { version, fetchedAt: checkedAt };
        cacheChanged = true;
        return version;
      } catch {
        fetchFailures++;
        return undefined;
      }
    };

    const results = await Promise.all(targets.map(async (cli): Promise<CliUpdateInfo | null> => {
      const [currentVersion, latestVersion] = await Promise.all([
        deps.readVersion(installed.get(cli.id) ?? cli.command).catch(() => undefined),
        latestOf(cli.update.npmPackage),
      ]);
      if (!currentVersion || !latestVersion || compareVersions(latestVersion, currentVersion) <= 0) return null;
      return { cliId: cli.id, name: cli.name, currentVersion, latestVersion };
    }));
    if (cacheChanged) await writeCache(deps.cacheFile, cache);

    const updates = results.filter((item): item is CliUpdateInfo => item !== null).sort((a, b) => a.name.localeCompare(b.name));
    if (fetchFailures === targets.length) {
      return { ok: false, updates, checkedAt, error: t('无法获取 CLI 最新版本，请检查网络连接') };
    }
    return { ok: true, updates, checkedAt };
  } catch (error) {
    return { ok: false, updates: [], checkedAt, error: error instanceof Error ? error.message : String(error) };
  }
}

export function setupCliUpdates(): void {
  ipcMain.handle('cli:check-updates', (_event, force: unknown) => checkCliUpdates({ force: force === true }));
}

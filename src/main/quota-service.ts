import { BrowserWindow } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import https from 'node:https';
import { execFile } from './exec-worker';
import { DEFAULT_CODEX_HOME, getDefaultAccountDirs, isAccountCli, resolveConfigDir, AccountCliId } from './account-env';
import { isSamePath, normalizePathKey, readLines, setBoundedMap } from './fs-utils';
import type { QuotaData, QuotaGroupSnapshot, TaskSessionUsage } from '../shared/types';
import { getLanguage, t } from './i18n';
import { formatClaudeModel } from './model-format';

export type { QuotaData };

async function exists(file: string): Promise<boolean> {
  try { await fs.promises.access(file); return true; } catch { return false; }
}

function stripTomlComment(line: string): string {
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '\\' && inDouble) { i++; continue; }
    if (ch === "'" && !inDouble) inSingle = !inSingle;
    else if (ch === '"' && !inSingle) inDouble = !inDouble;
    else if (ch === '#' && !inSingle && !inDouble) return line.slice(0, i);
  }
  return line;
}

/**
 * 轻量解析 TOML 字符串键值：剥离引号外的 # 注释，并按 [section] 分组（顶层键归入 ""）。
 * 节名去掉首尾空白与段引号（如 [models."k3"] 归一为 "models.k3"），避免注释行、同后缀键名或子表配置误匹配。
 */
export function parseTomlStrings(content: string): Map<string, Map<string, string>> {
  const sections = new Map<string, Map<string, string>>([['', new Map()]]);
  let current = '';
  for (const rawLine of content.split(/\r?\n/)) {
    const cleaned = stripTomlComment(rawLine).trim();
    if (!cleaned) continue;
    const secMatch = cleaned.match(/^\[(?:\[)?([^\[\]]+?)(?:\])?\]$/);
    if (secMatch) {
      current = secMatch[1]
        .split('.')
        .map((seg) => seg.trim().replace(/^(["'])(.*)\1$/, '$2'))
        .join('.');
      if (!sections.has(current)) sections.set(current, new Map());
      continue;
    }
    const kvMatch = cleaned.match(/^([A-Za-z0-9_-]+)\s*=\s*(?:"((?:[^"\\]|\\.)*)"|'([^']*)')\s*$/);
    if (!kvMatch) continue;
    const [, key, dq, sq] = kvMatch;
    let val = sq ?? '';
    if (dq !== undefined) {
      try { val = JSON.parse(`"${dq}"`); } catch { val = dq; }
    }
    sections.get(current)!.set(key, val);
  }
  return sections;
}

const CLAUDE_HOME_DEFAULT = path.join(os.homedir(), '.claude');
const DEFAULT_QUOTA_KEYS = ['kimi', 'codex', 'claude', 'opencode', 'agy', 'grok', 'terminal'];
const KIMI_HOME_DEFAULT = path.join(os.homedir(), '.kimi-code');
const CLAUDE_STATUS_FILE = path.join(os.homedir(), '.config', 'oneai', 'claude-status.json');
const AGY_SETTINGS_FILE = path.join(os.homedir(), '.gemini', 'antigravity-cli', 'settings.json');
const AGY_BRAIN_DIR = path.join(os.homedir(), '.gemini', 'antigravity-cli', 'brain');

export interface SessionTokenUsage {
  tokens?: number;
  tokenInput?: number;
  tokenOutput?: number;
  tokenCache?: number;
  cacheHitPercent?: number;
  ctxPercent?: number;
  ctxTokens?: number;
  ctxWindow?: number;
  costUsd?: number;
}

const cleanNonNeg = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0);

// 状态栏增量累计与 Dashboard 全量统计必须接受同一组记录。
export function claudeUsageEntry(event: any) {
  const usage = event.message?.usage;
  const model = event.message?.model;
  const ts = Date.parse(event.timestamp);
  if (event.type !== 'assistant' || !usage || typeof model !== 'string' || model.startsWith('<') || !Number.isFinite(ts)) return;
  return {
    key: `${event.message.id ?? event.uuid}:${event.requestId ?? ''}`,
    ts, model: formatClaudeModel(model),
    input: cleanNonNeg(usage.input_tokens), output: cleanNonNeg(usage.output_tokens),
    cacheRead: cleanNonNeg(usage.cache_read_input_tokens), cacheWrite: cleanNonNeg(usage.cache_creation_input_tokens),
  };
}

export function agyUsageEntry(event: any) {
  const ts = Date.parse(event.created_at);
  if (event.type !== 'PLANNER_RESPONSE' || !Number.isFinite(ts) || event.input_tokens === undefined) return;
  return {
    ts, input: cleanNonNeg(event.input_tokens), output: cleanNonNeg(event.output_tokens),
    cacheRead: cleanNonNeg(event.cache_read_tokens), cacheWrite: 0,
  };
}


/**
 * 根据 Antigravity 模型名推断公开上下文窗口上限（tokens），用于计算 Ctx 占用百分比与进度条。
 * 未知模型或 Auto 返回 undefined，前端降级为仅显示已用 token 数，不猜测窗口大小。
 */
export function inferAgyContextWindow(model?: string): number | undefined {
  const m = (model ?? '').trim().toLowerCase();
  if (!m || m === 'auto') return undefined;
  // Gemini 2.5 / 3 / 4 与 Orchestrator (Neon / Argon) 均为 1M（1,048,576）上下文窗口
  if (/\bgemini[\s._-]*(?:2\.5|[34](?:\.\d+)?)\b/.test(m) || /\borchestrator\s*\((?:neon|argon)\)/.test(m)) {
    return 1_048_576;
  }
  if (m.includes('claude')) {
    return /(?:^|[\s._\-[,(])1m(?:$|[\s._\-\]),])/.test(m) ? 1_000_000 : 200_000;
  }
  if (m.includes('gpt-4.1') || m.includes('gpt 4.1')) return 1_000_000;
  if (m.includes('gpt-5') || m.includes('gpt 5')) return 400_000;
  if (m.includes('gpt-oss') || m.includes('gpt oss')) return 131_072;
  return undefined;
}

/** 统一计算顶栏展示的会话累计 tokens（in / out / cache）、缓存命中率与上下文占用，各 CLI 共用 */
export function computeSessionUsage(params: {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite?: number;
  lastCtxTokens?: number;
  ctxWindow?: number;
  ctxPercent?: number;
  costUsd?: number;
}): SessionTokenUsage {
  const input = cleanNonNeg(params.input);
  const output = cleanNonNeg(params.output);
  const cacheRead = cleanNonNeg(params.cacheRead);
  const cacheWrite = cleanNonNeg(params.cacheWrite);
  const cache = cacheRead + cacheWrite;
  const tokens = input + output + cache;
  const totalInput = input + cache;
  const cacheHitPercent = totalInput > 0 ? Math.max(0, Math.min(100, Math.round((cacheRead / totalInput) * 100))) : undefined;
  const ctxTokens = typeof params.lastCtxTokens === 'number' && Number.isFinite(params.lastCtxTokens) && params.lastCtxTokens >= 0
    ? params.lastCtxTokens
    : undefined;
  const ctxWindow = typeof params.ctxWindow === 'number' && Number.isFinite(params.ctxWindow) && params.ctxWindow > 0
    ? params.ctxWindow
    : undefined;
  const ctxPercent = typeof params.ctxPercent === 'number' && Number.isFinite(params.ctxPercent)
    ? Math.max(0, Math.min(100, Math.round(params.ctxPercent)))
    : (ctxTokens !== undefined && ctxWindow !== undefined
      ? Math.max(0, Math.min(100, Math.round((ctxTokens / ctxWindow) * 100)))
      : undefined);
  const costUsd = typeof params.costUsd === 'number' && Number.isFinite(params.costUsd) && params.costUsd >= 0
    ? params.costUsd
    : undefined;

  const out: SessionTokenUsage = {};
  if (tokens > 0) {
    out.tokens = tokens;
    out.tokenInput = input;
    out.tokenOutput = output;
    out.tokenCache = cache;
  }
  if (cacheHitPercent !== undefined) out.cacheHitPercent = cacheHitPercent;
  if (ctxPercent !== undefined) out.ctxPercent = ctxPercent;
  if (ctxTokens !== undefined) out.ctxTokens = ctxTokens;
  if (ctxWindow !== undefined) out.ctxWindow = ctxWindow;
  if (costUsd !== undefined) out.costUsd = costUsd;
  return out;
}

interface AgyUsageRow {
  group: string;
  label: string;
  pct: number;
  resetMs: number;
}

function parseAgyRows(raw: string): AgyUsageRow[] {
  const rows: AgyUsageRow[] = [];
  for (const line of raw.split(/\r?\n/)) {
    const parts = line.split('\t');
    if (parts.length < 3) continue;
    const group = parts[0]?.trim();
    const label = parts[1]?.trim();
    if (!group || !label) continue;
    const n = parseInt(parts[2] ?? '', 10);
    const pct = Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : -1;
    const parsedReset = parts[3] ? Date.parse(parts[3].trim()) : NaN;
    const resetMs = Number.isFinite(parsedReset) ? parsedReset : 0;
    rows.push({ group, label, pct, resetMs });
  }
  return rows;
}

function pickAgyWindow(rows: AgyUsageRow[], targetGroup: string, re: RegExp, now: number): { pct: number; resetMs: number } {
  const targetLower = targetGroup.toLowerCase();
  const hit = rows.find((r) => r.group.toLowerCase() === targetLower && re.test(r.label));
  if (!hit) return { pct: -1, resetMs: 0 };
  const expired = hit.pct >= 0 && hit.resetMs > 0 && hit.resetMs <= now;
  return { pct: expired ? -1 : hit.pct, resetMs: hit.resetMs };
}

/**
 * 解析 `agy -p /usage` 的全部分组额度（按首次出现顺序去重），供 Dashboard 展示同账号下的全部配额窗口。
 */
export function parseAgyUsageGroups(raw: string, now = Date.now()): Array<{
  group: string;
  five: { pct: number; resetMs: number };
  seven: { pct: number; resetMs: number };
}> {
  const rows = parseAgyRows(raw);
  const groups: string[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    const lower = row.group.toLowerCase();
    if (seen.has(lower)) continue;
    seen.add(lower);
    groups.push(row.group);
  }
  return groups.map((group) => ({
    group,
    five: pickAgyWindow(rows, group, /five\s*hour|5h/i, now),
    seven: pickAgyWindow(rows, group, /weekly|7d/i, now),
  }));
}

/**
 * 解析 `agy -p /usage` 的制表符输出并匹配当前模型所在额度分组。
 * Claude / GPT 走 `Claude and GPT models`；独立模型分组（如 `Gemini 4 Argon`）优先匹配同名或 Argon 模型；其余 Gemini 与 `Orchestrator (Neon)` 归入 `Gemini Models`。
 */
export function parseAgyUsage(raw: string, modelName: string, now = Date.now()): {
  group: string;
  five: { pct: number; resetMs: number };
  seven: { pct: number; resetMs: number };
} {
  const rows = parseAgyRows(raw);

  let targetGroup = /gemini|orchestrator\s*\(neon\)/i.test(modelName) && !/argon/i.test(modelName) ? 'Gemini Models' : '';
  if (/claude|gpt/i.test(modelName)) {
    targetGroup = 'Claude and GPT models';
  } else {
    const lowerModel = modelName.toLowerCase();
    const dedicated = [...new Set(rows.map((r) => r.group))].find((g) => {
      const lg = g.toLowerCase();
      if (lg === 'gemini models' || lg === 'claude and gpt models') return false;
      return lowerModel.includes(lg) || (/argon/i.test(modelName) && /argon/i.test(g));
    });
    if (dedicated) targetGroup = dedicated;
  }

  return {
    group: targetGroup,
    five: pickAgyWindow(rows, targetGroup, /five\s*hour|5h/i, now),
    seven: pickAgyWindow(rows, targetGroup, /weekly|7d/i, now),
  };
}

function formatDuration(diffMs: number): string {
  if (diffMs <= 0) return '0m';
  const totalMinutes = Math.floor(diffMs / (1000 * 60));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours >= 24) {
    const days = Math.floor(hours / 24);
    const remHours = hours % 24;
    return `${days}d ${remHours}h`;
  }
  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }
  return `${minutes}m`;
}

function formatResetDay(targetMs: number): string {
  if (!targetMs || targetMs <= Date.now()) return t('已重置');
  // 与 5h 的「3h 55m」同一写法：「4d 2h 47m」，不足一天时省略天数
  const diffMs = targetMs - Date.now();
  const days = Math.floor(diffMs / 86_400_000);
  const rest = formatDuration(diffMs % 86_400_000);
  return days > 0 ? `${days}d ${rest}` : rest;
}

interface CodexRateWindow {
  window_minutes?: number | null;
  used_percent?: number;
  resets_at?: number;
}

export function readCodexRateWindows(limits: { primary?: CodexRateWindow; secondary?: CodexRateWindow }, now: number) {
  const windows = [limits.primary, limits.secondary];
  const read = (minutes: number): { percent: number; reset: string; resetMs?: number } => {
    const window = windows.find((item) => item?.window_minutes === minutes);
    if (!window || typeof window.used_percent !== 'number' || !Number.isFinite(window.used_percent)) {
      return { percent: -1, reset: '--' };
    }
    const resetMs = typeof window.resets_at === 'number' && Number.isFinite(window.resets_at) && window.resets_at > 0
      ? window.resets_at * 1000
      : undefined;
    if (resetMs !== undefined && resetMs <= now) return { percent: -1, reset: t('等待新额度记录') };
    return {
      percent: Math.max(0, Math.min(100, Math.round(100 - window.used_percent))),
      reset: resetMs === undefined ? '--' : formatDuration(resetMs - now),
      resetMs,
    };
  };
  const five = read(300);
  const seven = read(10_080);
  return {
    fiveHourPercent: five.percent, fiveHourResetsIn: five.reset, fiveHourResetAt: five.resetMs,
    sevenDayPercent: seven.percent, sevenDayResetsOn: seven.reset, sevenDayResetAt: seven.resetMs,
  };
}

export class QuotaService {
  private mainWindow: BrowserWindow | null = null;
  private intervalTimer: NodeJS.Timeout | null = null;
  private quotasCache: Record<string, QuotaData> = {};
  private readonly pendingQuota = new Map<string, symbol>();
  private cacheExpiry: Record<string, number> = {};
  private readonly CACHE_TTL_MS = 25000;
  private readonly AGY_USAGE_TTL_MS = 120000;
  private agyUsageRaw: string | null = null;
  private agyUsageAt = 0;
  private agyUsageError = '';
  private agyUsagePending: Promise<void> | null = null;
  private agyMissing = false;
  private activeCliId: string | null = null;
  private pollingActive = false;
  private baseWatchers = new Map<string, fs.FSWatcher>();
  private accountWatchers = new Map<string, { cliId: string; dir: string; watcher: fs.FSWatcher }>();
  private debounceMap = new Map<string, NodeJS.Timeout>();
  // 多账号：key 为渲染进程里的账号 id，与默认账号（key 为 cliId）并列缓存、轮询和广播
  private accounts = new Map<string, { cliId: AccountCliId; dir: string }>();

  constructor() {
    const codexInfo: { model: string; effort?: string } = { model: 'Auto' };
    const claudeInfo: { model: string; effort?: string } = { model: 'Claude' };
    const opencodeInfo: { model: string; effort?: string } = { model: 'Auto' };
    const agyInfo: { model: string; effort?: string } = { model: 'Auto' };

    this.quotasCache = {
      kimi: {
        cliId: 'kimi',
        cliName: 'Kimi Code',
        planType: 'Kimi Coding',
        fiveHourPercent: -1,
        fiveHourResetsIn: '--',
        sevenDayPercent: -1,
        sevenDayResetsOn: '--',
        lastUpdated: Date.now(),
        status: 'normal',
      },
      codex: {
        cliId: 'codex',
        cliName: 'Codex',
        model: codexInfo.model,
        effort: codexInfo.effort,
        planType: 'Plus',
        fiveHourPercent: -1,
        fiveHourResetsIn: '--',
        sevenDayPercent: -1,
        sevenDayResetsOn: '--',
        lastUpdated: Date.now(),
        status: 'normal',
      },
      claude: {
        cliId: 'claude',
        cliName: 'Claude Code',
        model: claudeInfo.model,
        effort: claudeInfo.effort,
        planType: 'Pro',
        fiveHourPercent: -1,
        fiveHourResetsIn: '--',
        sevenDayPercent: -1,
        sevenDayResetsOn: '--',
        lastUpdated: Date.now(),
        status: 'normal',
      },
      opencode: {
        cliId: 'opencode',
        cliName: 'OpenCode',
        model: opencodeInfo.model,
        effort: opencodeInfo.effort,
        fiveHourPercent: -1,
        fiveHourResetsIn: '--',
        sevenDayPercent: -1,
        sevenDayResetsOn: '--',
        lastUpdated: Date.now(),
        status: 'normal',
        message: t('无额度接口'),
      },
      agy: {
        cliId: 'agy',
        cliName: 'Antigravity',
        model: agyInfo.model,
        effort: agyInfo.effort,
        fiveHourPercent: -1,
        fiveHourResetsIn: '--',
        sevenDayPercent: -1,
        sevenDayResetsOn: '--',
        lastUpdated: Date.now(),
        status: 'normal',
        message: t('无额度接口'),
      },
      grok: {
        cliId: 'grok',
        cliName: 'Grok Build',
        fiveHourPercent: -1,
        fiveHourResetsIn: '--',
        sevenDayPercent: -1,
        sevenDayResetsOn: '--',
        lastUpdated: Date.now(),
        status: 'normal',
        message: t('无额度接口'),
      },
      terminal: {
        cliId: 'terminal',
        cliName: t('系统终端'),
        model: 'PowerShell / CMD',
        planType: 'Local Shell',
        fiveHourPercent: -1,
        fiveHourResetsIn: '--',
        sevenDayPercent: -1,
        sevenDayResetsOn: '--',
        lastUpdated: Date.now(),
        status: 'normal',
        message: 'PowerShell Ready',
      },
    };
  }

  private buildTerminalQuota(): QuotaData {
    return {
      cliId: 'terminal',
      cliName: t('系统终端'),
      model: 'PowerShell / CMD',
      planType: 'Local Shell',
      fiveHourPercent: -1,
      fiveHourResetsIn: '--',
      sevenDayPercent: -1,
      sevenDayResetsOn: '--',
      lastUpdated: Date.now(),
      status: 'normal',
      message: 'PowerShell Ready',
    };
  }

  private scheduleWatchedRefresh(key: string, delayMs = 300): void {
    const prev = this.debounceMap.get(key);
    if (prev) clearTimeout(prev);
    this.debounceMap.set(key, setTimeout(() => {
      this.debounceMap.delete(key);
      if (this.quotasCache[key] || this.accounts.has(key)) {
        this.cacheExpiry[key] = 0;
        void this.fetchQuotaForCli(key, false).then(() => this.broadcast());
      }
    }, delayMs));
  }

  /** 按需为已存在的配置目录挂载热监听；运行期新装 CLI 或首次生成目录后会在下次轮询时自动补挂 */
  private async ensureBaseWatchers(): Promise<void> {
    // 不在此处监听 ~/.claude.json：其父目录是整个用户主目录，任何主目录文件变动都会唤醒回调，且实时模型切换已由 CLAUDE_STATUS_FILE 与 settings.json 覆盖
    const watchList: Array<{ filePath: string; cliId: string }> = [
      { filePath: path.join(os.homedir(), '.kimi-code', 'config.toml'), cliId: 'kimi' },
      { filePath: path.join(os.homedir(), '.codex', 'config.toml'), cliId: 'codex' },
      { filePath: path.join(os.homedir(), '.claude', 'settings.json'), cliId: 'claude' },
      { filePath: CLAUDE_STATUS_FILE, cliId: 'claude' },
      { filePath: path.join(os.homedir(), '.grok', 'settings_cache.json'), cliId: 'grok' },
      { filePath: path.join(os.homedir(), '.grok', 'models_cache.json'), cliId: 'grok' },
      { filePath: path.join(os.homedir(), '.grok', 'config.toml'), cliId: 'grok' },
      { filePath: path.join(os.homedir(), '.opencode', 'config.json'), cliId: 'opencode' },
      { filePath: AGY_SETTINGS_FILE, cliId: 'agy' },
    ];

    const directories = new Map<string, typeof watchList>();
    for (const item of watchList) {
      const dir = path.dirname(item.filePath);
      const items = directories.get(dir) ?? [];
      items.push(item);
      directories.set(dir, items);
    }
    for (const [dir, items] of directories) {
      const dirKey = normalizePathKey(dir);
      if (this.baseWatchers.has(dirKey)) continue;
      try {
        const watcher = fs.watch(dir, (_event, filename) => {
          const name = filename?.toString().toLowerCase();
          for (const item of items) {
            if (name != null && name !== path.basename(item.filePath).toLowerCase()) continue;
            this.scheduleWatchedRefresh(item.cliId, 300);
          }
        });
        watcher.on('error', () => {
          try { watcher.close(); } catch {}
          if (this.baseWatchers.get(dirKey) === watcher) this.baseWatchers.delete(dirKey);
        });
        this.baseWatchers.set(dirKey, watcher);
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== 'ENOENT') console.warn('[QuotaService] Failed to watch directory:', dir, err);
      }
    }
  }

  private syncAccountWatchers(): void {
    const configNameOf: Record<AccountCliId, string> = {
      kimi: 'config.toml',
      codex: 'config.toml',
      claude: 'settings.json',
      grok: 'config.toml',
    };
    for (const [key, entry] of this.accountWatchers) {
      const current = this.accounts.get(key);
      if (!current || current.cliId !== entry.cliId || !isSamePath(current.dir, entry.dir)) {
        try { entry.watcher.close(); } catch {}
        this.accountWatchers.delete(key);
      }
    }
    for (const [key, { cliId, dir }] of this.accounts) {
      if (this.accountWatchers.has(key)) continue;
      const expected = configNameOf[cliId];
      try {
        const watcher = fs.watch(dir, (_event, filename) => {
          const name = filename?.toString().toLowerCase();
          if (name != null && name !== expected) return;
          this.scheduleWatchedRefresh(key, 300);
        });
        watcher.on('error', () => {
          try { watcher.close(); } catch {}
          if (this.accountWatchers.get(key)?.watcher === watcher) this.accountWatchers.delete(key);
        });
        this.accountWatchers.set(key, { cliId, dir, watcher });
      } catch {
        // 账号配置目录尚未生成时跳过监听，后续登录后在轮询周期自动补挂
      }
    }
  }

  public setActiveCli(cliId: string | null): void {
    const prev = this.activeCliId;
    this.activeCliId = cliId;
    if (cliId === 'agy' && prev !== 'agy') {
      this.cacheExpiry['agy'] = 0;
      void this.fetchQuotaForCli('agy', false).then(() => this.broadcast());
    }
  }

  public setWindow(win: BrowserWindow) {
    this.mainWindow = win;
    const refreshOnVisible = () => {
      if (this.pollingActive && !win.isDestroyed() && win.isVisible() && !win.isMinimized()) {
        void this.refreshAllQuotas();
      }
    };
    win.on('restore', refreshOnVisible);
    win.on('show', refreshOnVisible);
  }

  public startPolling(intervalMs: number = 30000) {
    if (this.intervalTimer) {
      clearInterval(this.intervalTimer);
    }
    this.pollingActive = true;
    void this.ensureBaseWatchers();
    this.syncAccountWatchers();
    void this.refreshAllQuotas();

    this.intervalTimer = setInterval(() => {
      if (this.mainWindow && !this.mainWindow.isDestroyed() && (!this.mainWindow.isVisible() || this.mainWindow.isMinimized())) {
        return;
      }
      void this.refreshAllQuotas();
    }, intervalMs);
  }

  public stopPolling() {
    this.pollingActive = false;
    if (this.intervalTimer) {
      clearInterval(this.intervalTimer);
      this.intervalTimer = null;
    }
    for (const timer of this.debounceMap.values()) clearTimeout(timer);
    this.debounceMap.clear();
    for (const { watcher } of this.accountWatchers.values()) {
      try { watcher.close(); } catch {}
    }
    this.accountWatchers.clear();
    for (const watcher of this.baseWatchers.values()) {
      try { watcher.close(); } catch {}
    }
    this.baseWatchers.clear();
  }

  public getQuota(cliId: string = 'kimi'): QuotaData | undefined {
    return Object.hasOwn(this.quotasCache, cliId) ? this.quotasCache[cliId] : undefined;
  }

  public getAllQuotas(): Record<string, QuotaData> {
    return this.quotasCache;
  }

  /** 同步账号列表：只保留有效账号，配置目录变化或已删除的账号丢弃旧缓存；轮询启动后按需同步监听并刷新 */
  public setAccounts(list: Array<{ key: string; cliId: string; configDir: string }>): void {
    const next = new Map<string, { cliId: AccountCliId; dir: string }>();
    for (const item of list) {
      const dir = resolveConfigDir(item?.configDir);
      if (typeof item?.key !== 'string' || !item.key || item.key in Object.prototype || DEFAULT_QUOTA_KEYS.includes(item.key)) continue;
      if (isAccountCli(item.cliId) && dir) next.set(item.key, { cliId: item.cliId, dir });
    }
    const unchanged = next.size === this.accounts.size
      && [...next.entries()].every(([key, val]) => {
        const cur = this.accounts.get(key);
        return cur?.cliId === val.cliId && cur?.dir === val.dir;
      });
    if (unchanged) return;
    for (const [key, old] of this.accounts) {
      if (next.get(key)?.dir !== old.dir || next.get(key)?.cliId !== old.cliId) {
        this.pendingQuota.delete(key);
        this.codexRateFile.delete(key);
        if (old.cliId === 'codex') this.codexActiveFile.delete(normalizePathKey(old.dir));
        delete this.quotasCache[key];
        delete this.cacheExpiry[key];
      }
    }
    this.accounts = next;
    this.broadcast();
    if (this.pollingActive) {
      this.syncAccountWatchers();
      void this.refreshAllQuotas();
    }
  }

  public async refreshQuota(cliId?: string): Promise<Record<string, QuotaData>> {
    const forceAgyUsage = cliId === 'agy';
    if (forceAgyUsage) {
      this.agyMissing = false;
      this.agyUsageAt = 0;
    }
    if (cliId && !this.getQuota(cliId) && !this.accounts.has(cliId)) return this.quotasCache;
    if (cliId) {
      this.cacheExpiry[cliId] = 0;
      await this.fetchQuotaForCli(cliId, forceAgyUsage);
      this.broadcast();
      return this.quotasCache;
    }
    return this.refreshAllQuotas(true);
  }

  public async refreshAllQuotas(ignoreCache = false): Promise<Record<string, QuotaData>> {
    if (ignoreCache) this.cacheExpiry = {};
    if (this.pollingActive) {
      void this.ensureBaseWatchers();
      this.syncAccountWatchers();
    }
    const cliIds = [...DEFAULT_QUOTA_KEYS, ...this.accounts.keys()];
    await Promise.allSettled(cliIds.map((id) => this.fetchQuotaForCli(id)));
    this.broadcast();
    return this.quotasCache;
  }

  private async fetchQuotaForCli(cliId: string, forceUsage = false): Promise<void> {
    const now = Date.now();
    if (cliId !== 'terminal' && !forceUsage && this.cacheExpiry[cliId] && now < this.cacheExpiry[cliId]) {
      return;
    }

    const request = Symbol();
    this.pendingQuota.set(cliId, request);
    const language = getLanguage();
    try {
      let data: QuotaData | null = null;
      const account = this.accounts.get(cliId);
      switch (account ? account.cliId : cliId) {
        case 'kimi':
          data = await this.fetchKimiQuota(account?.dir);
          break;
        case 'codex':
          data = await this.fetchCodexQuota(cliId, account?.dir);
          break;
        case 'claude':
          data = await this.fetchClaudeQuota(account?.dir);
          break;
        case 'opencode':
          data = await this.fetchOpenCodeQuota();
          break;
        case 'agy':
          data = await this.fetchAgyQuota(forceUsage);
          break;
        case 'grok':
          data = await this.fetchGrokQuota(account?.dir);
          break;
        case 'terminal':
          data = this.buildTerminalQuota();
          break;
      }

      if (data && language === getLanguage() && this.pendingQuota.get(cliId) === request) {
        this.quotasCache[cliId] = data;
        this.cacheExpiry[cliId] = now + this.CACHE_TTL_MS;
      }
    } catch (err) {
      console.error(`[QuotaService] Error fetching quota for ${cliId}:`, err);
    } finally {
      if (this.pendingQuota.get(cliId) === request) this.pendingQuota.delete(cliId);
    }
  }

  public async getKimiInfo(home: string = KIMI_HOME_DEFAULT): Promise<{ model: string; effort?: string }> {
    const configPath = path.join(home, 'config.toml');
    if (!await exists(configPath)) {
      return { model: '', effort: isSamePath(home, KIMI_HOME_DEFAULT) ? process.env.KIMI_EFFORT : undefined };
    }

    let model = '';
    let effort: string | undefined = undefined;

    try {
      const content = await fs.promises.readFile(configPath, 'utf8');
      const sections = parseTomlStrings(content);
      const top = sections.get('') ?? new Map<string, string>();
      const defaultModelKey = top.get('default_model') ?? '';

      if (defaultModelKey) {
        const modelSection = sections.get(`models.${defaultModelKey}`);
        if (modelSection) {
          const displayName = modelSection.get('display_name');
          if (displayName) model = displayName;
          const modelEffort = modelSection.get('default_effort');
          if (modelEffort) effort = modelEffort;
        }

        if (!model) model = defaultModelKey;
      }

      // 优先从 [thinking] 块中提取全局设置的 effort（如 effort = "high"）
      const thinkingEffort = sections.get('thinking')?.get('effort');
      if (thinkingEffort) effort = thinkingEffort;
    } catch (e) {
      console.warn('[QuotaService] Error parsing Kimi config:', e);
    }

    if (isSamePath(home, KIMI_HOME_DEFAULT) && process.env.KIMI_EFFORT) effort = process.env.KIMI_EFFORT;

    return { model, effort };
  }

  public async getCodexInfo(home: string = DEFAULT_CODEX_HOME): Promise<{ model: string; effort?: string }> {
    let model = 'Auto';
    let effort: string | undefined = undefined;
    const configPath = path.join(home, 'config.toml');
    if (await exists(configPath)) {
      try {
        const content = await fs.promises.readFile(configPath, 'utf8');
        const top = parseTomlStrings(content).get('') ?? new Map<string, string>();
        const parsedModel = top.get('model');
        if (parsedModel) model = parsedModel;
        const parsedEffort = top.get('model_reasoning_effort');
        if (parsedEffort) effort = parsedEffort;
      } catch (e) {
        console.warn('[QuotaService] Error reading Codex config:', e);
      }
    }
    if (isSamePath(home, DEFAULT_CODEX_HOME) && model === 'Auto' && process.env.CODEX_MODEL) {
      model = process.env.CODEX_MODEL;
    }
    if (isSamePath(home, DEFAULT_CODEX_HOME) && !effort && process.env.CODEX_REASONING_EFFORT) {
      effort = process.env.CODEX_REASONING_EFFORT;
    }
    return { model, effort };
  }

  private async getClaudeInfo(configDir?: string, snapshot?: { model?: { id?: string; display_name?: string }; effort?: { level?: string } }): Promise<{ model: string; effort?: string }> {
    let modelId = '';
    let settings: any = null;

    // 非默认账号只读它自己的 settings.json：statusLine 快照与 ~/.claude.json 都属于默认账号
    const settingsPath = path.join(configDir ?? CLAUDE_HOME_DEFAULT, 'settings.json');
    if (await exists(settingsPath)) {
      try { settings = JSON.parse(await fs.promises.readFile(settingsPath, 'utf8')); } catch {}
    }

    // 1. statusLine 落盘文件：会话内 /model、推理等级切换后立即更新，是唯一实时来源
    modelId = snapshot?.model?.id || snapshot?.model?.display_name || '';
    const statusEffort = typeof snapshot?.effort?.level === 'string' ? snapshot.effort.level : undefined;

    // 2. settings.json / 环境变量
    if (!modelId && settings) {
      const m = settings.model ? String(settings.model) : '';
      modelId = settings.env?.[`ANTHROPIC_DEFAULT_${m.toUpperCase()}_MODEL`] || settings.env?.ANTHROPIC_MODEL || m;
    }
    if (!modelId && !configDir) modelId = process.env.ANTHROPIC_MODEL || process.env.CLAUDE_MODEL || '';

    let effort: string | undefined = statusEffort || settings?.modelSettings?.[modelId]?.effortLevel;
    if (!effort) effort = settings?.effortLevel || settings?.effort;

    return { model: modelId ? formatClaudeModel(modelId) : '', effort };
  }

  /** home 为该账号的 GROK_HOME，缺省为默认账号目录 */
  public async getGrokInfo(home: string = getDefaultAccountDirs().grok): Promise<{ model: string; effort?: string }> {
    let effort: string | undefined = undefined;

    // 1. 优先读取 ~/.grok/config.toml 中用户的自定义配置与推理等级
    const grokConfig = path.join(home, 'config.toml');
    let configDefaultModel: string | undefined = undefined;
    if (await exists(grokConfig)) {
      try {
        const sections = parseTomlStrings(await fs.promises.readFile(grokConfig, 'utf8'));
        const top = sections.get('');
        const modelSec = sections.get('model') ?? sections.get('models');
        configDefaultModel = top?.get('default') ?? top?.get('default_model') ?? modelSec?.get('default') ?? modelSec?.get('default_model');
        const parsedEffort = top?.get('default_reasoning_effort')
          ?? top?.get('reasoning_effort')
          ?? modelSec?.get('default_reasoning_effort')
          ?? modelSec?.get('reasoning_effort')
          ?? sections.get('thinking')?.get('effort');
        if (parsedEffort) effort = parsedEffort;
      } catch {}
    }

    // 2. 读取 ~/.grok/settings_cache.json
    const grokSettings = path.join(home, 'settings_cache.json');
    let defaultModelId = configDefaultModel || '';
    if (await exists(grokSettings)) {
      try {
        const raw = JSON.parse(await fs.promises.readFile(grokSettings, 'utf8'));
        const payload = typeof raw.payload === 'string' ? JSON.parse(raw.payload) : raw.payload;
        if (!configDefaultModel && payload?.settings?.default_model) {
          defaultModelId = payload.settings.default_model;
        }
      } catch (e) {
        console.warn('[QuotaService] Error reading Grok settings_cache:', e);
      }
    }

    const isDefault = isSamePath(home, getDefaultAccountDirs().grok);
    if (isDefault) defaultModelId = process.env.XAI_MODEL || process.env.GROK_MODEL || defaultModelId;
    let model = defaultModelId;
    // 3. 查看 models_cache.json 获取友好名称与兜底 reasoning_effort
    const modelsCache = path.join(home, 'models_cache.json');
    if (defaultModelId && await exists(modelsCache)) {
      try {
        const mc = JSON.parse(await fs.promises.readFile(modelsCache, 'utf8'));
        const targetModel = mc.models?.[defaultModelId];
        if (targetModel?.info) {
          if (targetModel.info.name) model = targetModel.info.name;
          if (!effort && targetModel.info.reasoning_effort) effort = targetModel.info.reasoning_effort;
        }
      } catch {}
    }

    if (isDefault && process.env.GROK_REASONING_EFFORT) effort = process.env.GROK_REASONING_EFFORT;

    return { model, effort };
  }

  public async getOpenCodeInfo(): Promise<{ model: string; effort?: string }> {
    let model = 'Auto';
    let effort: string | undefined = undefined;
    if (process.env.OPENCODE_MODEL) model = process.env.OPENCODE_MODEL;
    if (process.env.OPENCODE_EFFORT) effort = process.env.OPENCODE_EFFORT;
    const opencodeConfig = path.join(os.homedir(), '.opencode', 'config.json');
    if (await exists(opencodeConfig)) {
      try {
        const c = JSON.parse(await fs.promises.readFile(opencodeConfig, 'utf8'));
        if (c.model) model = c.model;
        if (c.effort || c.reasoning_effort) effort = c.effort || c.reasoning_effort;
      } catch {}
    }
    return { model, effort };
  }

  /** 读取 agy 当前模型，settings.json 中形如 "Gemini 4 Hydrogen (Medium)"，括号内为推理等级。 */
  public async getAgyInfo(): Promise<{ model: string; effort?: string; rawModel: string }> {
    let model = 'Auto';
    let effort: string | undefined = undefined;
    let rawModel = 'Auto';
    try {
      const raw = JSON.parse(await fs.promises.readFile(AGY_SETTINGS_FILE, 'utf8')).model;
      if (typeof raw === 'string' && raw.trim()) {
        rawModel = raw.trim();
        const m = rawModel.match(/^(.*?)\s*\(([^)]+)\)$/);
        if (m) {
          model = m[1];
          effort = m[2].toLowerCase();
        } else {
          model = rawModel;
        }
      }
    } catch {}
    return { model, effort, rawModel };
  }

  /** home 为该账号的 KIMI_CODE_HOME；读取失败时额度记为未知 */
  private async fetchKimiQuota(home: string = KIMI_HOME_DEFAULT): Promise<QuotaData> {
    const credPath = path.join(home, 'credentials', 'kimi-code.json');
    const kimiInfo = await this.getKimiInfo(home);
    const currentModel = kimiInfo.model;
    const currentEffort = kimiInfo.effort;

    if (!await exists(credPath)) {
      return {
        cliId: 'kimi',
        cliName: 'Kimi Code',
        model: currentModel,
        effort: currentEffort,
        fiveHourPercent: -1,
        fiveHourResetsIn: '--',
        sevenDayPercent: -1,
        sevenDayResetsOn: '--',
        lastUpdated: Date.now(),
        status: 'offline',
        message: t('未找到 Kimi 凭证文件'),
      };
    }

    try {
      const cred = JSON.parse(await fs.promises.readFile(credPath, 'utf8'));
      const token = cred.access_token;
      if (!token) {
        throw new Error(t('access_token 不存在'));
      }

      const resData = await new Promise<any>((resolve, reject) => {
        const req = https.request('https://api.kimi.com/coding/v1/usages', {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'application/json',
          },
          timeout: 8000,
        }, (res) => {
          let chunks = '';
          res.on('data', (chunk) => (chunks += chunk));
          res.on('end', () => {
            if (res.statusCode === 200) {
              try {
                resolve(JSON.parse(chunks));
              } catch (e) {
                reject(e);
              }
            } else {
              reject(new Error(`Kimi API status ${res.statusCode}`));
            }
          });
        });
        req.on('error', reject);
        req.on('timeout', () => {
          req.destroy();
          reject(new Error('Kimi API timeout'));
        });
        req.end();
      });

      const usages = resData.usages || {};
      const limit5h = usages.limit_5h || {};
      const limit7d = usages.limit_7d || {};

      // 接口未返回对应窗口时记为 -1，界面显示 "--"，避免把缺失数据误显示为 100%
      const now = Date.now();
      const resetAt = (w: any) => new Date(w.reset_time ?? '').getTime();
      const toRemaining = (w: any): number =>
        typeof w.used_ratio === 'number' && Number.isFinite(w.used_ratio) && !(resetAt(w) <= now)
          ? Math.max(0, Math.min(100, Math.round((1 - w.used_ratio) * 100))) : -1;
      const fiveHourPercent = toRemaining(limit5h);
      const sevenDayPercent = toRemaining(limit7d);

      const fiveResetMs = resetAt(limit5h);
      const sevenResetMs = resetAt(limit7d);
      const fiveHourResetAt = fiveHourPercent >= 0 && fiveResetMs > now ? fiveResetMs : undefined;
      const sevenDayResetAt = sevenDayPercent >= 0 && sevenResetMs > now ? sevenResetMs : undefined;

      const known = [fiveHourPercent, sevenDayPercent].filter((p) => p >= 0);
      const minPct = known.length ? Math.min(...known) : 100;
      const status = minPct < 15 ? 'critical' : minPct < 40 ? 'warning' : 'normal';

      return {
        cliId: 'kimi',
        cliName: 'Kimi Code',
        model: currentModel,
        effort: currentEffort,
        planType: 'Kimi Coding',
        fiveHourPercent,
        fiveHourResetsIn: fiveHourResetAt === undefined ? '--' : formatDuration(fiveHourResetAt - now),
        fiveHourResetAt,
        sevenDayPercent,
        sevenDayResetsOn: sevenDayResetAt === undefined ? '--' : formatResetDay(sevenDayResetAt),
        sevenDayResetAt,
        lastUpdated: Date.now(),
        status,
      };
    } catch (err: any) {
      console.warn('[QuotaService] Kimi fetch fallback:', err.message);
      return {
        cliId: 'kimi',
        cliName: 'Kimi Code',
        model: currentModel,
        effort: currentEffort,
        planType: 'Kimi Coding',
        fiveHourPercent: -1,
        fiveHourResetsIn: '--',
        sevenDayPercent: -1,
        sevenDayResetsOn: '--',
        lastUpdated: Date.now(),
        status: 'normal',
        message: t('额度读取失败：{reason}', { reason: err.message }),
      };
    }
  }

  /** key 为缓存键（默认账号是 'codex'），home 为该账号的 CODEX_HOME；账号没有会话记录时额度记为未知而不是 100% */
  private async fetchCodexQuota(key: string = 'codex', home: string = DEFAULT_CODEX_HOME): Promise<QuotaData> {
    const request = this.pendingQuota.get(key);
    const isAccount = !isSamePath(home, DEFAULT_CODEX_HOME);
    const unknownPct = -1;
    const codexInfo = await this.getCodexInfo(home);
    const currentModel = codexInfo.model;
    const currentEffort = codexInfo.effort;
    const codexSessionsDir = path.join(home, 'sessions');
    if (!await exists(codexSessionsDir)) {
      return {
        cliId: 'codex',
        cliName: 'Codex',
        model: currentModel,
        effort: currentEffort,
        planType: 'Plus',
        fiveHourPercent: unknownPct,
        fiveHourResetsIn: '--',
        sevenDayPercent: unknownPct,
        sevenDayResetsOn: '--',
        lastUpdated: Date.now(),
        status: 'normal',
        message: isAccount ? t('该账号暂无会话记录') : undefined,
      };
    }

    try {
      // 按天向前查找，保留最后一整天。文件修改时间只作遍历提示，不能替代额度事件时间。
      const MIN_RECENT_FILES = 10;
      const findRecentJsonl = async (dir: string, depth = 0): Promise<string[]> => {
        if (depth > 4) return [];
        let entries: fs.Dirent[];
        try {
          entries = await fs.promises.readdir(dir, { withFileTypes: true });
        } catch {
          return [];
        }
        const res: string[] = [];
        for (const e of entries) {
          if (e.isFile() && e.name.endsWith('.jsonl')) res.push(path.join(dir, e.name));
        }
        const subDirs = entries.filter((e) => e.isDirectory()).map((e) => e.name).sort().reverse();
        for (const name of subDirs) {
          if (res.length >= MIN_RECENT_FILES) break;
          res.push(...await findRecentJsonl(path.join(dir, name), depth + 1));
        }
        return res;
      };

      const candidates = new Set(await findRecentJsonl(codexSessionsDir));
      for (const file of [this.codexActiveFile.get(normalizePathKey(home)), this.codexRateFile.get(key)]) {
        if (file) candidates.add(file);
      }
      const files = [...candidates];
      const filesWithStats = (await Promise.all(files.map(async (file) => {
        try { const stat = await fs.promises.stat(file); return { path: file, mtime: stat.mtimeMs, stat }; }
        catch { return { path: file, mtime: 0, stat: null }; }
      }))).sort((a, b) => b.mtime - a.mtime);

      let foundRateLimits: any = null;
      let latestRateAt = -Infinity;
      let latestFile: string | undefined;
      let planType = 'Plus';

      for (const item of filesWithStats) {
        try {
          if (!item.stat) continue;
          const tail = await this.readCodexTail(item.path, item.stat);
          if (tail.rateLimits && (tail.rateAt ?? 0) > latestRateAt) {
            latestRateAt = tail.rateAt ?? 0;
            latestFile = item.path;
            foundRateLimits = tail.rateLimits;
            planType = foundRateLimits.plan_type?.toUpperCase() || 'Plus';
          }
        } catch {}
      }

      if (request && this.pendingQuota.get(key) === request) {
        if (latestFile) this.codexRateFile.set(key, latestFile);
        else this.codexRateFile.delete(key);
      }
      if (foundRateLimits) {
        const windows = readCodexRateWindows(foundRateLimits, Date.now());
        const known = [windows.fiveHourPercent, windows.sevenDayPercent].filter((p) => p >= 0);
        const minPct = known.length ? Math.min(...known) : 100;
        const status = minPct < 15 ? 'critical' : minPct < 40 ? 'warning' : 'normal';

        return {
          cliId: 'codex',
          cliName: 'Codex',
          model: currentModel,
          effort: currentEffort,
          planType,
          ...windows,
          lastUpdated: Date.now(),
          status,
        };
      }

      return {
        cliId: 'codex',
        cliName: 'Codex',
        model: currentModel,
        effort: currentEffort,
        planType,
        fiveHourPercent: unknownPct,
        fiveHourResetsIn: '--',
        sevenDayPercent: unknownPct,
        sevenDayResetsOn: '--',
        lastUpdated: Date.now(),
        status: 'normal',
        message: isAccount ? t('该账号暂无额度记录') : undefined,
      };
    } catch (err: any) {
      console.warn('[QuotaService] Error parsing Codex sessions:', err.message);
      return { cliId: 'codex', cliName: 'Codex', model: currentModel, effort: currentEffort,
        fiveHourPercent: -1, fiveHourResetsIn: '--', sevenDayPercent: -1, sevenDayResetsOn: '--',
        status: 'normal', lastUpdated: Date.now(), message: t('额度读取失败：{reason}', { reason: err.message }) };
    }
  }

  // 只记文件路径，刷新时重新核对文件和事件，避免沿用已失效的额度值。
  private codexRateFile = new Map<string, string>();
  private codexActiveFile = new Map<string, string>();
  private codexTailCache = new Map<string, {
    mtimeMs: number; size: number; ino: number; birthtimeMs: number; complete: boolean;
    usage?: SessionTokenUsage; rateLimits: any; rateAt?: number;
    usageAt?: number;
    context: { model?: string; effort?: string; at: number } | null;
    isSubagent: boolean;
  }>();

  async readCodexTaskUsage(file: string, stat: fs.Stats, activeHome?: string): Promise<TaskSessionUsage | undefined> {
    try {
      const tail = await this.readCodexTail(file, stat);
      if (tail.isSubagent) return undefined;
      if (activeHome) setBoundedMap(this.codexActiveFile, normalizePathKey(activeHome), file, 50);
      return { ...tail.usage, model: tail.context?.model, effort: tail.context?.effort };
    } catch {
      return undefined;
    }
  }

  async readLatestCodexUsage(files: readonly { file: string; stat: fs.Stats }[], home: string): Promise<SessionTokenUsage | undefined> {
    let latest: { file: string; at: number; usage: SessionTokenUsage } | undefined;
    for (const { file, stat } of files) {
      try {
        const tail = await this.readCodexTail(file, stat);
        if (tail.isSubagent || tail.usageAt === undefined || tail.usage?.tokens === undefined) continue;
        if (!latest || tail.usageAt > latest.at) latest = { file, at: tail.usageAt, usage: tail.usage };
      } catch { /* 跳过失效的会话文件 */ }
    }
    if (latest) setBoundedMap(this.codexActiveFile, normalizePathKey(home), latest.file, 50);
    return latest?.usage;
  }

  private async readCodexTail(file: string, { mtimeMs, size, ino, birthtimeMs }: fs.Stats) {
    const prev = this.codexTailCache.get(file);
    const cached = prev?.ino === ino && prev.birthtimeMs === birthtimeMs ? prev : undefined;
    if (cached && cached.mtimeMs === mtimeMs && cached.size === size) {
      this.codexTailCache.delete(file);
      this.codexTailCache.set(file, cached);
      return cached;
    }
    const result: NonNullable<typeof cached> = { mtimeMs, size, ino, birthtimeMs, complete: false, rateLimits: null, context: null, isSubagent: false };
    const compressed = file.endsWith('.zst');
    const parse = (line: string) => {
      if (!line.includes('"turn_context"') && !line.includes('"rate_limits"') && !line.includes('"total_token_usage"')) return;
      try {
        const parsed = JSON.parse(line);
        if (parsed.type === 'turn_context' && parsed.payload?.model && (compressed || !result.context)) {
          result.isSubagent = parsed.payload.model === 'codex-auto-review';
          result.context = { model: parsed.payload.model, effort: typeof parsed.payload.effort === 'string' ? parsed.payload.effort : undefined, at: Date.parse(parsed.timestamp) || mtimeMs };
        }
        if (parsed.type !== 'event_msg' || parsed.payload?.type !== 'token_count') return;
        const limits = parsed.payload.rate_limits;
        if ((compressed || !result.rateLimits) && limits && (!limits.limit_id || limits.limit_id === 'codex') && (limits.primary || limits.secondary)) {
          result.rateLimits = limits;
          result.rateAt = Date.parse(parsed.timestamp) || 0;
        }
        const info = parsed?.payload?.info;
        const total = info?.total_token_usage;
        if ((compressed || !result.usage) && total && typeof total.total_tokens === 'number') {
          const rawIn = cleanNonNeg(total.input_tokens);
          const cachedIn = cleanNonNeg(total.cached_input_tokens);
          const cacheWrite = cleanNonNeg(total.cache_write_input_tokens);
          const out = cleanNonNeg(total.output_tokens);
          const uncachedIn = Math.max(0, rawIn - cachedIn);
          const lastIn = typeof info?.last_token_usage?.input_tokens === 'number' ? info.last_token_usage.input_tokens : undefined;
          const ctxWindow = typeof info?.model_context_window === 'number' && info.model_context_window > 0 ? info.model_context_window : undefined;
          const usage = computeSessionUsage({
            input: uncachedIn,
            output: out,
            cacheRead: cachedIn,
            cacheWrite,
            lastCtxTokens: lastIn,
            ctxWindow,
          });
          if (total.total_tokens > 0) usage.tokens = total.total_tokens;
          result.usage = usage;
          const at = Date.parse(parsed.timestamp);
          result.usageAt = Number.isFinite(at) ? at : undefined;
        }
      } catch {}
    };
    if (compressed) {
      await readLines(file, parse);
    } else if (size) {
      // 从尾部按完整行倒读，跨过长工具输出。仅当上次以换行结束时复用追加前的快照。
      const base = cached?.complete && size > cached.size && mtimeMs >= cached.mtimeMs ? cached : undefined;
      const floor = base?.size ?? 0;
      const fd = await fs.promises.open(file, 'r');
      try {
        let carry = Buffer.alloc(0);
        for (let end = size; end > floor;) {
          const start = Math.max(floor, end - 256 * 1024);
          const block = Buffer.alloc(end - start);
          const { bytesRead } = await fd.read(block, 0, block.length, start);
          if (bytesRead !== block.length) throw new Error('Codex session changed during read');
          if (end === size) result.complete = block.at(-1) === 10;
          const cut = start === floor ? 0 : block.indexOf(10) + 1;
          if (cut || start === floor) {
            const rows = Buffer.concat([block.subarray(cut), carry]).toString('utf8').split('\n');
            for (let i = rows.length - 1; i >= 0; i--) {
              parse(rows[i]);
              if (result.context && result.usage && result.rateLimits) break;
            }
            if (result.context && result.usage && result.rateLimits) break;
            carry = block.subarray(0, cut);
          } else if (carry.length < 1024 * 1024) {
            carry = Buffer.concat([block, carry]);
          }
          end = start;
        }
      } finally { await fd.close(); }
      if (base) {
        if (!result.context) { result.context = base.context; result.isSubagent = base.isSubagent; }
        if (!result.usage) { result.usage = base.usage; result.usageAt = base.usageAt; }
        if (!result.rateLimits) { result.rateLimits = base.rateLimits; result.rateAt = base.rateAt; }
      }
    }
    if (this.codexTailCache.get(file) === prev) setBoundedMap(this.codexTailCache, file, result, 256);
    return result;
  }

  private claudeTokenCache: {
    file: string;
    offset: number;
    pending: Buffer;
    perMessage: Map<string, { input: number; output: number; cacheRead: number; cacheWrite: number }>;
    input: number;
    output: number;
    cacheRead: number;
    cacheWrite: number;
    lastCtxTokens?: number;
  } | null = null;

  /**
   * 累计 Claude Code 会话 token：快照里的 context_window 只是当前上下文大小，累计值要从会话记录算。
   * 同一条 assistant 消息会按内容块写成多行（usage 相同或递增），按 message.id + requestId 去重并以最后一行为准。
   * 只统计主会话记录，不含子代理的独立记录；会话文件只追加，按偏移增量读取并分片，避免大文件一次读入。
   */
  private claudeTokenPending: Promise<SessionTokenUsage | undefined> | null = null;

  private toClaudeSessionUsage(cache: NonNullable<QuotaService['claudeTokenCache']>): SessionTokenUsage | undefined {
    if (cache.perMessage.size === 0) return undefined;
    return computeSessionUsage({
      input: cache.input,
      output: cache.output,
      cacheRead: cache.cacheRead,
      cacheWrite: cache.cacheWrite,
      lastCtxTokens: cache.lastCtxTokens,
    });
  }

  private readClaudeSessionTokens(file: string): Promise<SessionTokenUsage | undefined> {
    if (this.claudeTokenPending) {
      return this.claudeTokenPending.then(() => (this.claudeTokenCache?.file === file
        ? this.toClaudeSessionUsage(this.claudeTokenCache)
        : this.readClaudeSessionTokens(file)));
    }
    this.claudeTokenPending = this.loadClaudeSessionTokens(file).finally(() => { this.claudeTokenPending = null; });
    return this.claudeTokenPending;
  }

  private async loadClaudeSessionTokens(file: string): Promise<SessionTokenUsage | undefined> {
    try {
      const size = (await fs.promises.stat(file)).size;
      let cache = this.claudeTokenCache;
      if (!cache || cache.file !== file || size < cache.offset) {
        cache = {
          file,
          offset: 0,
          pending: Buffer.alloc(0),
          perMessage: new Map(),
          input: 0,
          output: 0,
          cacheRead: 0,
          cacheWrite: 0,
        };
        this.claudeTokenCache = cache;
      }
      const SLICE = 1024 * 1024;
      const fd = await fs.promises.open(file, 'r');
      try {
        while (cache.offset < size) {
          const chunk = Buffer.alloc(Math.min(SLICE, size - cache.offset));
          const { bytesRead: read } = await fd.read(chunk, 0, chunk.length, cache.offset);
          if (read <= 0) break;
          cache.offset += read;
          const data = Buffer.concat([cache.pending, chunk.subarray(0, read)]);
          const lastNewline = data.lastIndexOf(0x0a);
          cache.pending = lastNewline < 0 ? data : data.subarray(lastNewline + 1);
          if (lastNewline < 0) continue;
          for (const line of data.subarray(0, lastNewline).toString('utf8').split('\n')) {
            if (!line.includes('"type":"assistant"') || !line.includes('"usage"')) continue;
            try {
              const usage = claudeUsageEntry(JSON.parse(line));
              if (!usage) continue;
              const { key, input: inp, output: out, cacheRead: cr, cacheWrite: cw } = usage;
              const prevMsg = cache.perMessage.get(key);
              if (prevMsg) {
                cache.input -= prevMsg.input;
                cache.output -= prevMsg.output;
                cache.cacheRead -= prevMsg.cacheRead;
                cache.cacheWrite -= prevMsg.cacheWrite;
              }
              cache.input += inp;
              cache.output += out;
              cache.cacheRead += cr;
              cache.cacheWrite += cw;
              cache.perMessage.set(key, { input: inp, output: out, cacheRead: cr, cacheWrite: cw });
              const ctx = inp + cr + cw;
              if (ctx > 0) cache.lastCtxTokens = ctx;
            } catch {}
          }
        }
      } finally {
        await fd.close();
      }
      return this.toClaudeSessionUsage(cache);
    } catch {
      return undefined;
    }
  }

  /** configDir 缺省为默认账号；非默认账号只显示模型与推理等级，额度来自共用的 statusLine 快照，无法区分账号，故显示「--」 */
  private async fetchClaudeQuota(configDir?: string): Promise<QuotaData> {
    // 额度与会话字段使用同一次 statusLine 快照，避免同时运行的任务写入不同值。
    let data: any;
    if (!configDir) {
      try { data = JSON.parse(await fs.promises.readFile(CLAUDE_STATUS_FILE, 'utf8')); } catch {}
    }
    const { model, effort } = await this.getClaudeInfo(configDir, data);
    const base: QuotaData = {
      cliId: 'claude',
      cliName: 'Claude Code',
      model,
      effort,
      fiveHourPercent: -1,
      fiveHourResetsIn: '--',
      sevenDayPercent: -1,
      sevenDayResetsOn: '--',
      lastUpdated: Date.now(),
      status: 'normal',
    };

    if (configDir) return { ...base, message: t('非默认账号暂无额度数据') };

    if (!data) return { ...base, message: t('等待 Claude Code 会话数据') };

    const rl = data.rate_limits ?? {};
    const now = Date.now();
    const calc = (w: any): { pct: number; resetMs?: number } => {
      if (!w || typeof w.used_percentage !== 'number' || !Number.isFinite(w.used_percentage)) return { pct: -1 };
      const resetMs = typeof w.resets_at === 'number' && Number.isFinite(w.resets_at) && w.resets_at > 0 ? w.resets_at * 1000 : undefined;
      if (resetMs !== undefined && resetMs <= now) return { pct: -1 };
      return { pct: Math.max(0, Math.min(100, Math.round(100 - w.used_percentage))), resetMs };
    };
    const five = calc(rl.five_hour);
    const seven = calc(rl.seven_day);
    const sessionUsage = typeof data.transcript_path === 'string' ? await this.readClaudeSessionTokens(data.transcript_path) : undefined;

    const cw = data.context_window;
    const ctxWindow = typeof cw?.context_window_size === 'number' && cw.context_window_size > 0 ? cw.context_window_size : undefined;
    const curUsage = cw?.current_usage;
    const statusCtxTokens = curUsage && ['input_tokens', 'cache_read_input_tokens', 'cache_creation_input_tokens']
      .some((key) => typeof curUsage[key] === 'number' && Number.isFinite(curUsage[key]))
      ? cleanNonNeg(curUsage.input_tokens) + cleanNonNeg(curUsage.cache_read_input_tokens) + cleanNonNeg(curUsage.cache_creation_input_tokens)
      : undefined;
    const ctxTokens = statusCtxTokens ?? sessionUsage?.ctxTokens;
    const explicitCtxPct = typeof cw?.used_percentage === 'number' && Number.isFinite(cw.used_percentage) ? cw.used_percentage : undefined;
    const ctxPctFromCalc = explicitCtxPct !== undefined
      ? explicitCtxPct
      : (ctxTokens !== undefined && ctxWindow !== undefined
        ? (ctxTokens / ctxWindow) * 100
        : undefined);
    const ctxPercent = ctxPctFromCalc !== undefined ? Math.max(0, Math.min(100, Math.round(ctxPctFromCalc))) : undefined;
    const known = [five.pct, seven.pct].filter((p) => p >= 0);
    const minPct = known.length ? Math.min(...known) : 100;
    const status = minPct < 15 ? 'critical' : minPct < 40 ? 'warning' : 'normal';

    return {
      ...base,
      ...sessionUsage,
      sessionScope: 'latest',
      sessionId: typeof data.session_id === 'string' && data.session_id
        ? data.session_id
        : (typeof data.transcript_path === 'string' ? path.basename(data.transcript_path, '.jsonl') : undefined),
      ctxEstimated: explicitCtxPct === undefined && ctxTokens !== undefined,
      ...(ctxPercent !== undefined ? { ctxPercent } : {}),
      ...(ctxTokens !== undefined ? { ctxTokens } : {}),
      ...(ctxWindow !== undefined ? { ctxWindow } : {}),
      costUsd: typeof data.cost?.total_cost_usd === 'number' && Number.isFinite(data.cost.total_cost_usd) && data.cost.total_cost_usd >= 0 ? data.cost.total_cost_usd : undefined,
      fiveHourPercent: five.pct,
      fiveHourResetsIn: five.resetMs ? formatDuration(five.resetMs - now) : '--',
      fiveHourResetAt: five.resetMs,
      sevenDayPercent: seven.pct,
      sevenDayResetsOn: seven.resetMs ? formatResetDay(seven.resetMs) : '--',
      sevenDayResetAt: seven.resetMs,
      status,
    };
  }

  private async fetchOpenCodeQuota(): Promise<QuotaData> {
    const opencodeInfo = await this.getOpenCodeInfo();
    return {
      cliId: 'opencode',
      cliName: 'OpenCode',
      model: opencodeInfo.model,
      effort: opencodeInfo.effort,
      fiveHourPercent: -1,
      fiveHourResetsIn: '--',
      sevenDayPercent: -1,
      sevenDayResetsOn: '--',
      lastUpdated: Date.now(),
      status: 'normal',
      message: t('无额度接口'),
    };
  }

  private agySessionCache: {
    file: string;
    offset: number;
    pending: Buffer;
    input: number;
    output: number;
    cacheRead: number;
    lastCtxTokens?: number;
    lastModel?: string;
    hasData: boolean;
  } | null = null;
  private agySessionPending: Promise<SessionTokenUsage | undefined> | null = null;

  private toAgySessionUsage(cache: NonNullable<QuotaService['agySessionCache']>, fallbackModel?: string): SessionTokenUsage | undefined {
    if (!cache.hasData) return undefined;
    return computeSessionUsage({
      input: cache.input,
      output: cache.output,
      cacheRead: cache.cacheRead,
      lastCtxTokens: cache.lastCtxTokens,
      ctxWindow: inferAgyContextWindow(cache.lastModel || fallbackModel),
    });
  }

  private readAgySessionUsage(fallbackModel?: string): Promise<SessionTokenUsage | undefined> {
    if (!this.agySessionPending) {
      this.agySessionPending = this.loadAgySessionUsage(fallbackModel).finally(() => { this.agySessionPending = null; });
    }
    return this.agySessionPending;
  }

  private async loadAgySessionUsage(fallbackModel?: string): Promise<SessionTokenUsage | undefined> {
    try {
      const dirs = await fs.promises.readdir(AGY_BRAIN_DIR, { withFileTypes: true });
      const candidates = await Promise.all(dirs.filter((d) => d.isDirectory()).map(async (d) => {
        const logsDir = path.join(AGY_BRAIN_DIR, d.name, '.system_generated', 'logs');
        for (const name of ['transcript.jsonl', 'transcript_full.jsonl']) {
          const file = path.join(logsDir, name);
          try {
            const stat = await fs.promises.stat(file);
            return { file, mtime: stat.mtimeMs, size: stat.size };
          } catch {}
        }
        return null;
      }));
      let latest: { file: string; mtime: number; size: number } | null = null;
      for (const item of candidates) {
        if (item && (!latest || item.mtime > latest.mtime)) latest = item;
      }
      if (!latest) return undefined;

      let cache = this.agySessionCache;
      if (!cache || cache.file !== latest.file || latest.size < cache.offset) {
        cache = {
          file: latest.file,
          offset: 0,
          pending: Buffer.alloc(0),
          input: 0,
          output: 0,
          cacheRead: 0,
          hasData: false,
        };
        this.agySessionCache = cache;
      }
      if (latest.size > cache.offset) {
        const SLICE = 512 * 1024;
        const fd = await fs.promises.open(latest.file, 'r');
        try {
          while (cache.offset < latest.size) {
            const chunk = Buffer.alloc(Math.min(SLICE, latest.size - cache.offset));
            const { bytesRead: read } = await fd.read(chunk, 0, chunk.length, cache.offset);
            if (read <= 0) break;
            cache.offset += read;
            const data = Buffer.concat([cache.pending, chunk.subarray(0, read)]);
            const lastNewline = data.lastIndexOf(0x0a);
            cache.pending = lastNewline < 0 ? data : data.subarray(lastNewline + 1);
            if (lastNewline < 0) continue;
            for (const line of data.subarray(0, lastNewline).toString('utf8').split('\n')) {
              if (!line.includes('"PLANNER_RESPONSE"')) continue;
              try {
                const e = JSON.parse(line);
                const usage = agyUsageEntry(e);
                if (!usage) continue;
                const { input: inp, output: out, cacheRead: cr } = usage;
                if (inp + out + cr > 0) {
                  cache.hasData = true;
                  cache.input += inp;
                  cache.output += out;
                  cache.cacheRead += cr;
                  cache.lastCtxTokens = inp + cr;
                  if (typeof e.model === 'string' && e.model.trim()) {
                    cache.lastModel = e.model.trim();
                  }
                }
              } catch {}
            }
          }
        } finally {
          await fd.close();
        }
      }
      return this.toAgySessionUsage(cache, fallbackModel);
    } catch {
      return undefined;
    }
  }

  /**
   * 通过 `agy -p /usage` 读取额度：输出为制表符分隔的「分组 / 窗口 / 剩余百分比 / 重置时间(UTC)」，
   * 不读取 agy 的凭据。单次约 5 秒，仅在当前活动任务为 agy 或手动刷新时按 TTL 调用，避免后台空闲时无谓拉起子进程。
   */
  private async fetchAgyQuota(forceUsage = false): Promise<QuotaData> {
    const prev = this.quotasCache['agy'];
    const now = Date.now();
    const shouldRunUsage = forceUsage || this.activeCliId === 'agy';
    const agyInfo = await this.getAgyInfo();
    const freshUsage = shouldRunUsage ? await this.readAgySessionUsage(agyInfo.rawModel) : undefined;
    const pickPrevUsage = (q?: QuotaData): SessionTokenUsage | undefined => {
      if (!q) return undefined;
      const u: SessionTokenUsage = {};
      if (q.tokens !== undefined) u.tokens = q.tokens;
      if (q.tokenInput !== undefined) u.tokenInput = q.tokenInput;
      if (q.tokenOutput !== undefined) u.tokenOutput = q.tokenOutput;
      if (q.tokenCache !== undefined) u.tokenCache = q.tokenCache;
      if (q.cacheHitPercent !== undefined) u.cacheHitPercent = q.cacheHitPercent;
      if (q.ctxPercent !== undefined) u.ctxPercent = q.ctxPercent;
      if (q.ctxTokens !== undefined) u.ctxTokens = q.ctxTokens;
      if (q.ctxWindow !== undefined) u.ctxWindow = q.ctxWindow;
      if (q.costUsd !== undefined) u.costUsd = q.costUsd;
      return u;
    };
    const sessionUsage = shouldRunUsage ? freshUsage : pickPrevUsage(prev);
    const base = {
      cliId: 'agy',
      cliName: 'Antigravity',
      model: agyInfo.model,
      effort: agyInfo.effort,
      ...sessionUsage,
      sessionScope: sessionUsage?.tokens !== undefined ? 'latest' as const : undefined,
      ctxEstimated: sessionUsage?.ctxTokens !== undefined,
    };
    if (shouldRunUsage && !this.agyMissing && (this.agyUsageRaw === null || now - this.agyUsageAt >= this.AGY_USAGE_TTL_MS)) {
      if (!this.agyUsagePending) {
        this.agyUsagePending = this.runAgyUsage()
          .then((raw) => {
            this.agyUsageRaw = raw;
            this.agyUsageError = '';
          })
          .catch((err: Error & { code?: string }) => {
            if (err.code === 'ENOENT' || /ENOENT/i.test(err.message)) this.agyMissing = true;
            this.agyUsageRaw = null;
            this.agyUsageError = err.message;
          })
          .finally(() => {
            this.agyUsageAt = Date.now();
            this.agyUsagePending = null;
          });
      }
      await this.agyUsagePending;
    }

    if (this.agyUsageRaw === null) {
      return {
        ...base,
        fiveHourPercent: -1,
        fiveHourResetsIn: '--',
        sevenDayPercent: -1,
        sevenDayResetsOn: '--',
        lastUpdated: Date.now(),
        status: 'normal',
        message: this.agyUsageError
          ? t('额度读取失败：{reason}', { reason: this.agyUsageError })
          : (shouldRunUsage ? t('额度读取中') : t('无额度接口')),
      };
    }

    const currentNow = Date.now();
    const { five, seven } = parseAgyUsage(this.agyUsageRaw, agyInfo.rawModel, currentNow);
    const quotaGroups: QuotaGroupSnapshot[] = parseAgyUsageGroups(this.agyUsageRaw, currentNow).map((g) => {
      const fiveDiff = g.five.resetMs - currentNow;
      return {
        group: g.group,
        fiveHourPercent: g.five.pct,
        fiveHourResetsIn: g.five.pct < 0 ? '--' : fiveDiff > 0 ? formatDuration(fiveDiff) : t('已就绪'),
        sevenDayPercent: g.seven.pct,
        sevenDayResetsOn: g.seven.pct < 0 ? '--' : g.seven.resetMs ? formatResetDay(g.seven.resetMs) : t('近期重置'),
      };
    });
    const known = [five.pct, seven.pct].filter((x) => x >= 0);
    const minPct = known.length ? Math.min(...known) : 100;
    const fiveReset = five.resetMs - currentNow;

    return {
      ...base,
      planType: prev?.planType,
      fiveHourPercent: five.pct,
      fiveHourResetsIn: five.pct < 0 ? '--' : fiveReset > 0 ? formatDuration(fiveReset) : t('已就绪'),
      fiveHourResetAt: five.pct >= 0 && fiveReset > 0 ? five.resetMs : undefined,
      sevenDayPercent: seven.pct,
      sevenDayResetsOn: seven.pct < 0 ? '--' : seven.resetMs ? formatResetDay(seven.resetMs) : t('近期重置'),
      sevenDayResetAt: seven.pct >= 0 && seven.resetMs > currentNow ? seven.resetMs : undefined,
      quotaGroups: quotaGroups.length > 0 ? quotaGroups : undefined,
      lastUpdated: this.agyUsageAt,
      status: minPct < 15 ? 'critical' : minPct < 40 ? 'warning' : 'normal',
      message: this.agyUsageError ? t('额度刷新失败：{reason}', { reason: this.agyUsageError }) : undefined,
    };
  }

  private async runAgyUsage(): Promise<string> {
    const local = path.join(os.homedir(), '.local', 'bin', 'agy.exe');
    const bin = await exists(local) ? local : 'agy';
    return new Promise((resolve, reject) => {
      execFile(bin, ['-p', '/usage'], { cwd: os.homedir(), windowsHide: true, timeout: 30000 }, (err, stdout) => {
        if (err) {
          const wrapped = new Error(err.message.split('\n')[0]) as Error & { code?: string };
          wrapped.code = (err as NodeJS.ErrnoException).code;
          return reject(wrapped);
        }
        if (!stdout.includes('\t')) return reject(new Error(t('输出中没有额度数据')));
        resolve(stdout);
      });
    });
  }

  private async fetchGrokQuota(home?: string): Promise<QuotaData> {
    try {
      const grokInfo = await this.getGrokInfo(home);
      return {
        cliId: 'grok',
        cliName: 'Grok Build',
        model: grokInfo.model,
        effort: grokInfo.effort,
        fiveHourPercent: -1,
        fiveHourResetsIn: '--',
        sevenDayPercent: -1,
        sevenDayResetsOn: '--',
        lastUpdated: Date.now(),
        status: 'normal',
        message: t('无额度接口'),
      };
    } catch {
      return { cliId: 'grok', cliName: 'Grok Build', fiveHourPercent: -1, fiveHourResetsIn: '--',
        sevenDayPercent: -1, sevenDayResetsOn: '--', status: 'offline', lastUpdated: Date.now() };
    }
  }

  private broadcast() {
    if (this.mainWindow && !this.mainWindow.isDestroyed()) {
      this.mainWindow.webContents.send('quota:update', this.quotasCache);
    }
  }
}

export const quotaService = new QuotaService();

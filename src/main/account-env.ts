import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { t } from './i18n';
import { applyCredentialIsolation } from './account-credentials';
import type { AccountCliId, SessionAccount } from '../shared/types';

export type { AccountCliId, SessionAccount };

/** 各 CLI 用来指定「配置目录」（登录凭据、会话记录都在其中）的环境变量；换一个目录就是换一个账号 */
export const ACCOUNT_ENV_VARS: Record<AccountCliId, string> = {
  codex: 'CODEX_HOME',
  claude: 'CLAUDE_CONFIG_DIR',
  kimi: 'KIMI_CODE_HOME',
  grok: 'GROK_HOME',
};

/**
 * 各 CLI 会优先于登录态使用的全局凭据变量。非默认账号启动时从继承的环境里去掉，
 * 否则系统里的一个 API Key 会让所有账号都走同一个 Key；账号自己的附加环境变量显式设置时保留。
 */
export const ACCOUNT_CREDENTIAL_ENV_VARS: Record<AccountCliId, readonly string[]> = {
  codex: ['OPENAI_API_KEY', 'CODEX_API_KEY'],
  // ANTHROPIC_PROFILE 会在账号自己的 Anthropic 配置目录里找同名 profile，找不到就报错，所以也不继承
  claude: ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN', 'ANTHROPIC_PROFILE'],
  kimi: ['KIMI_API_KEY', 'MOONSHOT_API_KEY'],
  grok: ['XAI_API_KEY'],
};

export function isAccountCli(id: unknown): id is AccountCliId {
  return id === 'codex' || id === 'claude' || id === 'kimi' || id === 'grok';
}

/** 展开开头的 `~`，结果必须是绝对路径，否则返回 null */
export function resolveConfigDir(dir: unknown): string | null {
  if (typeof dir !== 'string') return null;
  let value = dir.trim();
  if (!value) return null;
  if (value === '~' || /^~[\\/]/.test(value)) value = path.join(os.homedir(), value.slice(1));
  return path.isAbsolute(value) ? path.resolve(value) : null;
}

export const DEFAULT_CODEX_HOME = resolveConfigDir(process.env.CODEX_HOME) ?? path.join(os.homedir(), '.codex');

/** 返回各支持多账号 CLI 当前生效的默认配置目录 */
export function getDefaultAccountDirs(): Record<AccountCliId, string> {
  const home = os.homedir();
  return {
    codex: DEFAULT_CODEX_HOME,
    claude: path.join(home, '.claude'),
    kimi: path.join(home, '.kimi-code'),
    grok: resolveConfigDir(process.env.GROK_HOME) ?? path.join(home, '.grok'),
  };
}

const DEFAULT_ACCOUNT_DIR_NAMES: Record<AccountCliId, string> = {
  codex: '.codex',
  claude: '.claude',
  kimi: '.kimi-code',
  grok: '.grok',
};

function normalizedPathKey(target: string): string {
  return path.resolve(target).replace(/[\\/]+$/, '').toLowerCase();
}

export interface AccountDirInspection {
  resolved: string | null;
  exists: boolean;
  isDirectory: boolean;
  isFile: boolean;
  hasEntries: boolean;
}

/** 只读探测账号配置目录状态（是否已存在、是目录还是文件、目录是否已有内容），不读取任何凭据内容 */
export function inspectAccountDir(dir: unknown): AccountDirInspection {
  const resolved = resolveConfigDir(dir);
  if (!resolved) {
    return { resolved: null, exists: false, isDirectory: false, isFile: false, hasEntries: false };
  }
  try {
    const stat = fs.statSync(resolved);
    if (stat.isDirectory()) {
      let hasEntries = false;
      try {
        hasEntries = fs.readdirSync(resolved).length > 0;
      } catch {
        hasEntries = false;
      }
      return { resolved, exists: true, isDirectory: true, isFile: false, hasEntries };
    }
    return { resolved, exists: true, isDirectory: false, isFile: true, hasEntries: false };
  } catch {
    return { resolved, exists: false, isDirectory: false, isFile: false, hasEntries: false };
  }
}

/** 为新增账号建议一个既未被已配置账号占用、在磁盘上也不存在的配置目录，避免静默复用删号后残留的旧凭据 */
export function suggestUnusedAccountDir(cliId: unknown, usedDirs: unknown): string | null {
  if (!isAccountCli(cliId)) return null;
  const used = new Set<string>();
  const defaultDir = getDefaultAccountDirs()[cliId];
  used.add(normalizedPathKey(defaultDir));
  if (Array.isArray(usedDirs)) {
    for (const item of usedDirs) {
      const resolved = resolveConfigDir(item);
      if (resolved) used.add(normalizedPathKey(resolved));
    }
  }
  const home = os.homedir();
  const base = DEFAULT_ACCOUNT_DIR_NAMES[cliId];
  for (let index = 1; index <= 200; index++) {
    const suffix = index === 1 ? 'alt' : `alt-${index}`;
    const candidate = path.join(home, `${base}-${suffix}`);
    if (used.has(normalizedPathKey(candidate))) continue;
    if (fs.existsSync(candidate)) continue;
    return candidate;
  }
  return path.join(home, `${base}-alt-${Date.now().toString(36)}`);
}

/**
 * 合并基础环境变量与账号覆盖项：在 Windows 上按变量名大小写不敏感去重，
 * 避免产生如 codex_home 与 CODEX_HOME 同时进入子进程环境块的冲突。
 */
export function mergeProcessEnv(
  baseEnv: NodeJS.ProcessEnv | Record<string, string | undefined>,
  overrides: Record<string, string>,
  caseInsensitive: boolean = process.platform === 'win32',
  /** 从基础环境中去掉的变量（如账号隔离要求不继承的全局凭据） */
  remove: readonly string[] = [],
): Record<string, string> {
  const result: Record<string, string> = {};
  const overrideKeys = caseInsensitive
    ? new Set(Object.keys(overrides).map((k) => k.toUpperCase()))
    : null;
  const removeKeys = new Set(remove.map((k) => (caseInsensitive ? k.toUpperCase() : k)));
  for (const [key, val] of Object.entries(baseEnv)) {
    if (val === undefined) continue;
    if (overrideKeys && overrideKeys.has(key.toUpperCase())) continue;
    if (removeKeys.has(caseInsensitive ? key.toUpperCase() : key)) continue;
    result[key] = val;
  }
  for (const [key, val] of Object.entries(overrides)) {
    result[key] = val;
  }
  return result;
}

/**
 * 生成账号对应的终端环境变量，并确保配置目录存在（Codex 在目录不存在时直接报错退出）。
 * 配置目录变量最后写入，附加环境变量无法以任何大小写形式覆盖它。
 * 同时按 CLI 做凭据隔离（account-credentials.ts）：让登录凭据存成账号目录里的文件。只写配置与环境变量，不读取、不复制任何凭据。
 */
export function buildAccountEnv(account: unknown): { env: Record<string, string>; unset: string[] } | { error: string } {
  const value = account as Partial<SessionAccount> | null;
  if (!value || !isAccountCli(value.cliId)) return { error: t('账号配置无效：不支持的 CLI。') };
  const dir = resolveConfigDir(value.configDir);
  if (!dir) return { error: t('账号的配置目录为空或不是绝对路径，或该账号配置已被删除。请在「设置 → 账号」中检查。') };
  const before = inspectAccountDir(dir);
  const freshDir = !before.exists || (before.isDirectory && !before.hasEntries);
  try {
    fs.mkdirSync(dir, { recursive: true });
    if (!fs.statSync(dir).isDirectory()) return { error: t('账号配置目录不是文件夹：{dir}', { dir }) };
  } catch (error) {
    return { error: t('无法创建账号配置目录 {dir}：{reason}', { dir, reason: error instanceof Error ? error.message : String(error) }) };
  }

  const targetVar = ACCOUNT_ENV_VARS[value.cliId];
  const targetVarUpper = targetVar.toUpperCase();
  const env: Record<string, string> = {};
  const seenKeys = new Map<string, string>();
  if (value.env && typeof value.env === 'object') {
    for (const [key, val] of Object.entries(value.env)) {
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key) || typeof val !== 'string' || val.includes('\0')) {
        return { error: t('账号的附加环境变量无效：{key}', { key }) };
      }
      const upper = key.toUpperCase();
      if (upper === targetVarUpper) continue;
      if (process.platform === 'win32') {
        const prev = seenKeys.get(upper);
        if (prev && prev !== key) delete env[prev];
        seenKeys.set(upper, key);
      }
      env[key] = val;
    }
  }
  const providedUpper = new Set(Object.keys(env).map((key) => key.toUpperCase()));
  const isDefaultDir = normalizedPathKey(dir) === normalizedPathKey(getDefaultAccountDirs()[value.cliId]);
  Object.assign(env, applyCredentialIsolation(value.cliId, dir, { freshDir, isDefaultDir, provided: providedUpper }));
  env[targetVar] = dir;
  // 账号没有显式设置的全局凭据变量，交给调用方从继承环境中去掉
  const providedKeys = new Set(Object.keys(env).map((key) => key.toUpperCase()));
  const unset = ACCOUNT_CREDENTIAL_ENV_VARS[value.cliId].filter((key) => !providedKeys.has(key.toUpperCase()));
  return { env, unset };
}

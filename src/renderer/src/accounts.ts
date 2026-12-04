import { Account, SessionAccount } from './types';
import { t } from './i18n';
import { folderKey } from '../../shared/paths';

/** 支持多账号的 CLI：id 即 CliDef.id。登录命令在该账号的环境下于终端任务中运行。 */
export const ACCOUNT_CLIS: Array<{
  id: Account['cliId'];
  name: string;
  envVar: string;
  loginCommand: string;
}> = [
  { id: 'codex', name: 'Codex', envVar: 'CODEX_HOME', loginCommand: 'codex login' },
  { id: 'claude', name: 'Claude Code', envVar: 'CLAUDE_CONFIG_DIR', loginCommand: 'claude auth login' },
  { id: 'kimi', name: 'Kimi Code', envVar: 'KIMI_CODE_HOME', loginCommand: 'kimi login' },
  { id: 'grok', name: 'Grok Build', envVar: 'GROK_HOME', loginCommand: 'grok login' },
];

/** 账号页说明：该 CLI 的登录凭据存在账号目录的哪里，以及 OneAI 为隔离做了什么（与主进程 account-credentials.ts 的策略对应） */
export function credentialStorageNote(cliId: Account['cliId']): string {
  switch (cliId) {
    case 'codex': return t('登录凭据保存在该目录的 auth.json 中：新账号会自动写入 cli_auth_credentials_store = "file"，不进系统凭据库；已在使用且凭据可能在系统凭据库里的账号不会被改动。');
    case 'claude': return t('登录凭据保存在该目录的 .credentials.json 中；Console 免 API Key 登录也放在该目录的 anthropic 子文件夹里，不与其他账号共用。');
    case 'kimi': return t('登录凭据保存在该目录的 credentials 文件夹中。');
    case 'grok': return t('登录凭据保存在该目录的 auth.json 中。');
  }
}

/** 本机用户主目录（由主进程提供），读取失败时退回 ~ */
export function homeDir(): string {
  try { return window.electronAPI?.getHomeDir?.() || '~'; } catch { return '~'; }
}

const DEFAULT_DIR_NAMES: Record<Account['cliId'], string> = { codex: '.codex', claude: '.claude', kimi: '.kimi-code', grok: '.grok' };

/** 各 CLI 默认账号的配置目录：优先取主进程当前生效的默认目录（如 Codex 尊重 CODEX_HOME），缺省回退到主目录下约定位置 */
export function defaultConfigDir(cliId: Account['cliId']): string {
  try {
    const fromMain = window.electronAPI?.getDefaultAccountDirs?.()?.[cliId];
    if (typeof fromMain === 'string' && fromMain.trim()) return fromMain.trim();
  } catch {}
  return `${homeDir()}\\${DEFAULT_DIR_NAMES[cliId]}`;
}

/** 新账号配置目录的示例路径：主目录下与默认目录并列 */
export function exampleConfigDir(cliId: Account['cliId'], suffix = 'alt'): string {
  return `${homeDir()}\\${DEFAULT_DIR_NAMES[cliId]}-${suffix}`;
}

interface NormalizedAccountPath {
  valid: boolean;
  key: string;
  isDriveRoot: boolean;
  invalidUnc?: boolean;
}

function collapsePathSegments(rawSegments: string[]): string[] {
  const stack: string[] = [];
  for (const seg of rawSegments) {
    if (!seg || seg === '.') continue;
    if (seg === '..') {
      if (stack.length > 0) stack.pop();
      continue;
    }
    stack.push(seg);
  }
  return stack;
}

/** 展开 `~` 并规范化 `.`、`..` 与连续分隔符，返回与主进程 path.resolve 对齐的小写比较键 */
export function normalizeAccountDirPath(dir: string, home: string = homeDir()): NormalizedAccountPath {
  const trimmed = dir.trim();
  if (!trimmed) return { valid: false, key: '', isDriveRoot: false };

  let expanded = trimmed;
  if (trimmed === '~' || /^~[\\/]/.test(trimmed)) {
    const baseHome = home.replace(/[\\/]+$/, '');
    expanded = `${baseHome}${trimmed.slice(1)}`;
  }

  const win = expanded.replace(/\//g, '\\');

  // UNC 路径：至少需要 \\server\share 两段有效名称
  if (win.startsWith('\\\\')) {
    const parts = win.slice(2).split('\\').filter(Boolean);
    if (parts.length < 2 || parts[0] === '.' || parts[0] === '..' || parts[1] === '.' || parts[1] === '..') {
      return { valid: false, key: '', isDriveRoot: false, invalidUnc: true };
    }
    const server = parts[0].toLowerCase();
    const share = parts[1].toLowerCase();
    const rest = collapsePathSegments(parts.slice(2)).map((s) => s.toLowerCase());
    const key = rest.length > 0 ? `\\\\${server}\\${share}\\${rest.join('\\')}` : `\\\\${server}\\${share}`;
    return { valid: true, key, isDriveRoot: false };
  }

  // Windows 盘符绝对路径：X:\...
  const driveMatch = /^([A-Za-z]):\\(.*)$/.exec(win);
  if (driveMatch) {
    const drive = driveMatch[1].toLowerCase();
    const rest = collapsePathSegments(driveMatch[2].split('\\')).map((s) => s.toLowerCase());
    if (rest.length === 0) {
      return { valid: true, key: `${drive}:\\`, isDriveRoot: true };
    }
    return { valid: true, key: `${drive}:\\${rest.join('\\')}`, isDriveRoot: false };
  }

  // 兜底：当主目录本身退回 `~` 或 POSIX 绝对路径时保持段规范化
  if (expanded === '~' || expanded.startsWith('~\\') || expanded.startsWith('~/')) {
    const rest = collapsePathSegments(win.slice(1).split('\\')).map((s) => s.toLowerCase());
    return { valid: true, key: rest.length > 0 ? `~\\${rest.join('\\')}` : '~', isDriveRoot: false };
  }
  if (expanded.startsWith('/')) {
    const rest = collapsePathSegments(expanded.slice(1).split('/')).map((s) => s.toLowerCase());
    return { valid: true, key: rest.length > 0 ? `/${rest.join('/')}` : '/', isDriveRoot: rest.length === 0 };
  }

  return { valid: false, key: folderKey(expanded), isDriveRoot: false };
}

function configDirKey(dir: string): string {
  const parsed = normalizeAccountDirPath(dir);
  return parsed.valid ? parsed.key : folderKey(dir.trim().replace(/^~(?=[\\/]|$)/, homeDir()));
}

/** 建议一个尚未被同一 CLI 的已配置账号使用的目录。 */
export function suggestConfigDir(cliId: Account['cliId'], accounts: Account[]): string {
  const used = new Set(accounts.filter((account) => account.cliId === cliId).map((account) => configDirKey(account.configDir)));
  used.add(configDirKey(defaultConfigDir(cliId)));
  let dir = exampleConfigDir(cliId);
  for (let index = 2; used.has(configDirKey(dir)); index++) {
    dir = exampleConfigDir(cliId, `alt-${index}`);
  }
  return dir;
}

/** 自动添加账号时的默认名称：账号 2、账号 3……（默认账号算第 1 个），跳过同一 CLI 下已用的名称 */
export function nextAccountName(cliId: Account['cliId'], accounts: Account[]): string {
  const used = new Set(accounts.filter((account) => account.cliId === cliId).map((account) => account.name.trim().toLowerCase()));
  for (let n = 2; ; n++) {
    const name = t('账号 {n}', { n });
    if (!used.has(name.toLowerCase())) return name;
  }
}

export function accountCli(id: string) {
  return ACCOUNT_CLIS.find((cli) => cli.id === id);
}

/** 额度、状态等按「键」缓存：账号用账号 id，默认账号用分组 id */
export function quotaKey(groupId: string, accountId?: string): string {
  return accountId || groupId;
}

/** 解析附加环境变量文本：每行 KEY=VALUE，空行与 # 开头的行忽略 */
export function parseEnvLines(text: string | undefined): { env: Record<string, string>; error?: string } {
  const env: Record<string, string> = {};
  for (const [index, raw] of (text || '').split(/\r?\n/).entries()) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    const key = eq > 0 ? line.slice(0, eq).trim() : '';
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) return { env, error: t('第 {n} 行不是 KEY=VALUE 格式', { n: index + 1 }) };
    env[key] = line.slice(eq + 1).trim();
  }
  return { env };
}

/** 统计附加环境变量文本中非空、非注释的配置行数 */
export function countEnvLines(text: string | undefined): number {
  let count = 0;
  for (const raw of (text || '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    count++;
  }
  return count;
}

export function toSessionAccount(account: Account): SessionAccount {
  return { cliId: account.cliId, configDir: account.configDir.trim(), env: parseEnvLines(account.env).env };
}

/** 读取已保存的账号列表时过滤掉结构不完整的条目 */
export function sanitizeAccounts(value: unknown): Account[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is Account => Boolean(item)
    && typeof item.id === 'string' && item.id.length > 0
    && ACCOUNT_CLIS.some((cli) => cli.id === item.cliId)
    && typeof item.name === 'string' && typeof item.configDir === 'string');
}

/** 设置页保存账号前的校验，返回错误文字；通过时返回空字符串 */
export function validateAccount(draft: Pick<Account, 'cliId' | 'name' | 'configDir' | 'env'>, others: Account[]): string {
  const name = draft.name.trim();
  const dir = draft.configDir.trim();
  if (!name) return t('请填写账号名称。');
  if (others.some((a) => a.cliId === draft.cliId && a.name.trim().toLowerCase() === name.toLowerCase())) return t('同一 CLI 下已有同名账号。');
  if (!dir) return t('请填写配置目录。');
  if (!/^(~([\\/]|$)|[A-Za-z]:[\\/]|\\\\)/.test(dir)) return t('配置目录必须是绝对路径（如 {example}），或以 ~ 开头。', { example: exampleConfigDir(draft.cliId) });
  const parsedDir = normalizeAccountDirPath(dir);
  if (!parsedDir.valid) {
    if (parsedDir.invalidUnc) return t('网络路径不完整，请填写包含服务器和共享名的完整路径。');
    return t('配置目录必须是绝对路径（如 {example}），或以 ~ 开头。', { example: exampleConfigDir(draft.cliId) });
  }
  if (parsedDir.isDriveRoot) return t('不能使用盘符根目录作为配置目录，请指定单独的子目录。');
  const homeParsed = normalizeAccountDirPath(homeDir());
  if (homeParsed.valid && parsedDir.key === homeParsed.key) return t('不能直接使用用户主目录作为配置目录，请指定单独的子目录。');
  if (parsedDir.key === configDirKey(defaultConfigDir(draft.cliId))) return t('该目录是默认账号的配置目录，请换一个新目录。');
  if (others.some((a) => a.cliId === draft.cliId && configDirKey(a.configDir) === parsedDir.key)) return t('该目录已被同一 CLI 的另一个账号使用。');
  const parsed = parseEnvLines(draft.env);
  if (parsed.error) return t('附加环境变量：{reason}', { reason: parsed.error });
  return '';
}

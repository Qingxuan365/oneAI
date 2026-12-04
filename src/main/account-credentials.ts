import fs from 'node:fs';
import path from 'node:path';
import type { AccountCliId } from '../shared/types';

/**
 * 多账号的凭据隔离：让每个账号的登录凭据都落在自己的配置目录里，
 * 不进系统凭据库、不和其他账号共用某个全局位置。各 CLI 的做法登记在 CREDENTIAL_ISOLATION，新增 CLI 只加一项。
 * 只写配置项与环境变量，不读取、不复制任何凭据内容。
 */

interface ConfigSetting {
  /** 账号目录里的配置文件（相对路径） */
  file: string;
  /** 顶层配置项名；文件里已有这一项（无论取值）时不改，尊重用户设置 */
  key: string;
  /** 要写入的整行 */
  line: string;
  /**
   * 凭据文件（相对路径）：目录里已有内容但没有它时，登录可能存在系统凭据库里，
   * 这时改成文件存储会让账号被登出，所以不写。新目录或空目录总会写入。
   */
  credentialFile: string;
}

interface CredentialIsolation {
  /** 首次使用前写入的配置，让 CLI 把凭据存成账号目录里的文件 */
  config?: ConfigSetting;
  /** 指向账号目录内子目录的环境变量：CLI 把某类登录存在配置目录之外时，用它改到账号目录里 */
  envDirs?: Record<string, string>;
}

/**
 * - Codex：凭据可能存进系统凭据库（cli_auth_credentials_store 为 auto / keyring），强制改为 auth.json 文件
 * - Claude Code：claude.ai 登录在 CLAUDE_CONFIG_DIR/.credentials.json；Console 免 API Key 登录存为 Anthropic profile，
 *   默认在 %APPDATA%\Anthropic（所有账号共用），用 ANTHROPIC_CONFIG_DIR 改到账号目录
 * - Kimi Code、Grok：凭据本来就是配置目录里的文件，无需处理
 */
export const CREDENTIAL_ISOLATION: Record<AccountCliId, CredentialIsolation> = {
  codex: {
    config: { file: 'config.toml', key: 'cli_auth_credentials_store', line: 'cli_auth_credentials_store = "file"', credentialFile: 'auth.json' },
  },
  claude: {
    envDirs: { ANTHROPIC_CONFIG_DIR: 'anthropic' },
  },
  kimi: {},
  grok: {},
};

export type ConfigSettingResult = 'added' | 'present' | 'skipped-existing-login' | 'failed';

/** TOML 顶层（第一个表头之前）是否已有该配置项 */
export function hasTopLevelTomlKey(content: string, key: string): boolean {
  const pattern = new RegExp(`^\\s*["']?${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["']?\\s*=`);
  for (const line of content.split(/\r?\n/)) {
    if (/^\s*\[/.test(line)) return false;
    if (pattern.test(line)) return true;
  }
  return false;
}

/** 在文件开头写入一行顶层配置，保留原有内容、BOM 与换行风格 */
export function prependTomlLine(content: string, line: string): string {
  const bom = content.charCodeAt(0) === 0xfeff ? content[0] : '';
  const body = bom ? content.slice(1) : content;
  const eol = body.includes('\r\n') ? '\r\n' : '\n';
  return `${bom}${line}${eol}${body}`;
}

/**
 * 确保账号目录的配置文件里有指定的顶层配置。freshDir 表示本次使用前目录不存在或为空。
 * 失败不影响启动（返回 failed），CLI 会按自己的默认方式存凭据。
 */
export function ensureConfigSetting(dir: string, setting: ConfigSetting, freshDir: boolean): ConfigSettingResult {
  const file = path.join(dir, setting.file);
  try {
    let content = '';
    try {
      content = fs.readFileSync(file, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
    if (hasTopLevelTomlKey(content, setting.key)) return 'present';
    if (!freshDir && !fs.existsSync(path.join(dir, setting.credentialFile))) return 'skipped-existing-login';
    const temp = `${file}.oneai-${process.pid}.tmp`;
    fs.writeFileSync(temp, prependTomlLine(content, setting.line), 'utf8');
    fs.renameSync(temp, file);
    return 'added';
  } catch {
    return 'failed';
  }
}

/**
 * 按 CLI 应用凭据隔离，返回要额外注入的环境变量。
 * isDefaultDir：账号目录就是该 CLI 的默认目录时不做任何改动（等同默认账号）；
 * provided：账号附加环境变量里已有的变量名（大写），这些不覆盖。
 */
export function applyCredentialIsolation(
  cliId: AccountCliId,
  dir: string,
  options: { freshDir: boolean; isDefaultDir: boolean; provided: ReadonlySet<string> },
): Record<string, string> {
  const policy = CREDENTIAL_ISOLATION[cliId];
  if (options.isDefaultDir) return {};
  if (policy.config) ensureConfigSetting(dir, policy.config, options.freshDir);
  const env: Record<string, string> = {};
  for (const [name, sub] of Object.entries(policy.envDirs ?? {})) {
    if (!options.provided.has(name.toUpperCase())) env[name] = path.join(dir, sub);
  }
  return env;
}

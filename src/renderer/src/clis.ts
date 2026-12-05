import { CliDef, CustomCli } from './types';
import { t } from './i18n';

/** 没有活动任务、也没有保存过文件夹时，新任务默认使用的文件夹：本机用户主目录（由主进程提供） */
export function defaultWorkspacePath(): string {
  try { return window.electronAPI?.getHomeDir?.() || ''; } catch { return ''; }
}

/** OneAI 支持的 CLI（与 known-clis.json 一致）：首页、欢迎页与「设置 → CLI」只展示它们，不含系统终端与自定义 CLI */
export const FEATURED_CLI_IDS: readonly string[] = ['claude', 'codex', 'agy', 'grok', 'kimi', 'opencode'];

export function isFeaturedCli(id: string): boolean {
  return FEATURED_CLI_IDS.includes(id);
}

/** 统一按 CLI 显示名称首字母顺序排序；系统终端（id === 'terminal'）固定排在最后 */
export function sortClisAlphabetically<T extends { id: string; name: string }>(list: readonly T[]): T[] {
  return [...list].sort((a, b) => {
    if (a.id === 'terminal' && b.id !== 'terminal') return 1;
    if (b.id === 'terminal' && a.id !== 'terminal') return -1;
    const byName = a.name.localeCompare(b.name, 'en', { sensitivity: 'base', numeric: true });
    return byName !== 0 ? byName : a.id.localeCompare(b.id, 'en', { sensitivity: 'base' });
  });
}

/** 内置 CLI 定义（绑定各 AI CLI 的真实执行命令），按首字母顺序排列，系统终端固定在末尾 */
export const BUILTIN_CLIS: CliDef[] = [
  { id: 'claude', name: 'Claude Code', icon: 'claude', defaultCommand: 'claude' },
  { id: 'codex', name: 'Codex', icon: 'codex', defaultCommand: 'codex' },
  { id: 'grok', name: 'Grok Build', icon: 'grok', defaultCommand: 'grok' },
  { id: 'kimi', name: 'Kimi Code', icon: 'kimi', defaultCommand: 'kimi' },
  { id: 'opencode', name: 'OpenCode', icon: 'opencode', defaultCommand: 'opencode' },
  { id: 'terminal', get name() { return t('系统终端'); }, icon: 'terminal', defaultCommand: 'powershell.exe' },
];

export const MODEL_PICKER_COMMANDS: ReadonlyMap<string, string> = new Map([
  ['codex', '/model'],
  ['claude', '/model'],
  ['kimi', '/model'],
  ['opencode', '/models'],
  ['agy', '/model'],
]);

export type DetectedCli = { id: string; name: string; command: string };

// 已检测到、但不在内置列表里的 CLI（如 Antigravity、Pi），自动补成可新建任务的 CLI；已有条目的命令或名称随检测结果更新（如别名切换）
// 用户自定义的 CLI 也会出现在检测结果里，但它们来自设置，不能当作自动检测到的 CLI 保存进状态
export function mergeDetectedExtras(current: CliDef[], detected: DetectedCli[], custom: CustomCli[]): CliDef[] {
  const customIds = new Set(custom.map((item) => item.id));
  const detectedById = new Map(
    detected
      .filter((cli) => !BUILTIN_CLIS.some((builtin) => builtin.id === cli.id) && !customIds.has(cli.id))
      .map((cli) => [cli.id, cli] as const),
  );
  let changed = false;
  const updated = current.map((item) => {
    const hit = detectedById.get(item.id);
    if (!hit) return item;
    if (item.defaultCommand === hit.command && item.name === hit.name) return item;
    changed = true;
    return { ...item, name: hit.name, defaultCommand: hit.command };
  });
  const currentIds = new Set(current.map((item) => item.id));
  const extras: CliDef[] = [];
  for (const cli of detectedById.values()) {
    if (!currentIds.has(cli.id)) {
      extras.push({ id: cli.id, name: cli.name, icon: cli.id, defaultCommand: cli.command });
    }
  }
  if (!changed && extras.length === 0) return current;
  return extras.length ? [...updated, ...extras] : updated;
}

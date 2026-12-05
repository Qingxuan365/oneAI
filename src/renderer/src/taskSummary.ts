import { t } from './i18n';

/** 任务行第二行（会话里最近一条用户消息）目前只支持有可读会话文件的 CLI；其他 CLI 保持单行，不显示编造的信息 */
export const SUMMARY_CLIS: ReadonlySet<string> = new Set(['claude', 'codex', 'kimi']);

/** 任务读取会话时使用的会话格式：内置 CLI 就是自身 id，自定义 CLI 取其「会话格式」，不支持则返回 undefined */
export function summaryFormatOf(groupId: string, cli?: { sessionFormat?: string }): string | undefined {
  if (SUMMARY_CLIS.has(groupId)) return groupId;
  return cli?.sessionFormat && SUMMARY_CLIS.has(cli.sessionFormat) ? cli.sessionFormat : undefined;
}

interface PromptRequestTask {
  id: string;
  groupId: string;
  cwd: string;
  createdAt: number;
  historyId?: string;
  accountId?: string;
}

/**
 * 提示词历史的读取请求：目标任务加上同 CLI 的其他任务（主进程按与侧栏摘要相同的规则区分会话归属）。
 * 目标任务的 CLI 没有可读会话、或其账号已被删除时返回 null。
 */
export function buildPromptHistoryRequest(
  taskId: string,
  tasks: readonly PromptRequestTask[],
  accounts: ReadonlyArray<{ id: string; configDir: string }>,
  clis: ReadonlyArray<{ id: string; sessionFormat?: string }>,
): { taskId: string; tasks: Array<{ id: string; cliId: string; cwd: string; createdAt: number; historyId?: string; configDir?: string }> } | null {
  const cliById = new Map(clis.map((cli) => [cli.id, cli]));
  const toItem = (task: PromptRequestTask) => {
    const cliId = summaryFormatOf(task.groupId, cliById.get(task.groupId));
    if (!cliId) return null;
    const account = task.accountId ? accounts.find((item) => item.id === task.accountId) : undefined;
    if (task.accountId && !account) return null;
    return {
      id: task.id, cliId, cwd: task.cwd, createdAt: task.createdAt,
      ...(task.historyId ? { historyId: task.historyId } : {}),
      ...(account ? { configDir: account.configDir } : {}),
    };
  };
  const target = tasks.find((task) => task.id === taskId);
  const targetItem = target ? toItem(target) : null;
  if (!targetItem) return null;
  const peers = tasks.flatMap((task) => {
    if (task.id === taskId) return [];
    const item = toItem(task);
    return item && item.cliId === targetItem.cliId ? [item] : [];
  });
  return { taskId, tasks: [targetItem, ...peers] };
}

/** offsetHours 与顶栏时钟共用「设置 → 时间」里的增加小时数，保证「新会话 · 时间」与顶栏时钟对得上 */
export function formatClock(timestamp: number, offsetHours = 0): string {
  const date = new Date(timestamp + (Number.isFinite(offsetHours) ? offsetHours : 0) * 3_600_000);
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

/** 相对时间：刚刚 / N 分钟前 / N 小时前 / N 天前 / 月-日 */
export function formatAgo(timestamp: number): string {
  const minutes = Math.max(0, Math.floor((Date.now() - timestamp) / 60_000));
  if (minutes < 1) return t('刚刚');
  if (minutes < 60) return t('{n} 分钟前', { n: minutes });
  if (minutes < 24 * 60) return t('{n} 小时前', { n: Math.floor(minutes / 60) });
  if (minutes < 30 * 24 * 60) return t('{n} 天前', { n: Math.floor(minutes / (24 * 60)) });
  const date = new Date(timestamp);
  return `${date.getMonth() + 1}-${String(date.getDate()).padStart(2, '0')}`;
}

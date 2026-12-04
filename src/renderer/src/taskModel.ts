import type { CliDef, QuotaData, TaskSession, TaskSummary } from './types';
import { quotaKey } from './accounts';
import { quotaCliOf } from './customClis';
import { isTaskAlive } from './taskStatus';

/**
 * 侧栏任务行显示的当前模型名，与底部状态栏同一数据来源：
 * Codex 优先取该任务会话记录里的模型，其余取对应 CLI（按账号）的额度数据；已结束的任务不显示。
 */
export function taskModelOf(
  task: TaskSession,
  cli: Pick<CliDef, 'id' | 'custom' | 'sessionFormat'> | undefined,
  quotas: Record<string, QuotaData>,
  summary?: Pick<TaskSummary, 'usage'>,
): string | undefined {
  if (!cli || !isTaskAlive(task.status)) return undefined;
  const quotaCliId = quotaCliOf(cli);
  const sessionModel = quotaCliId === 'codex' ? summary?.usage?.model : undefined;
  const model = (sessionModel || quotas[quotaKey(quotaCliId, task.accountId)]?.model || '').trim();
  return model || undefined;
}

/** 所有任务的模型名，按任务 id 索引；没有模型的任务不出现 */
export function buildTaskModels(
  tasks: TaskSession[],
  cliOf: (task: TaskSession) => Pick<CliDef, 'id' | 'custom' | 'sessionFormat'> | undefined,
  quotas: Record<string, QuotaData>,
  summaries: Record<string, Pick<TaskSummary, 'usage'>>,
): Record<string, string> {
  const result: Record<string, string> = {};
  for (const task of tasks) {
    const model = taskModelOf(task, cliOf(task), quotas, summaries[task.id]);
    if (model) result[task.id] = model;
  }
  return result;
}

import type { CliDef, QuotaData, TaskSession, TaskSummary } from './types';
import { quotaKey } from './accounts';
import { quotaCliOf } from './customClis';
import { isTaskAlive } from './taskStatus';

export interface TaskModel {
  model: string;
  effort?: string;
}

type ModelInfo = Partial<TaskModel>;

export function resolveModelInfo(quota?: ModelInfo, session?: ModelInfo): ModelInfo {
  const sessionModel = session?.model;
  return {
    model: sessionModel || quota?.model,
    effort: session?.effort ?? (!sessionModel || sessionModel === quota?.model ? quota?.effort : undefined),
  };
}

/** 侧栏和状态栏共用账号与会话选择，避免切换任务时借用另一账号或 CLI 的快照。 */
export function taskQuotaOf(
  task: TaskSession,
  cli: Pick<CliDef, 'id' | 'custom' | 'sessionFormat'>,
  quotas: Record<string, QuotaData>,
  summary?: Pick<TaskSummary, 'usage' | 'usageScope' | 'sessionId'>,
): QuotaData | undefined {
  const id = quotaCliOf(cli);
  const quota = quotas[quotaKey(id, task.accountId)];
  if (!quota || (quota.cliId && quota.cliId !== id)) return undefined;
  if (id === 'codex' && summary?.usage) {
    return { ...quota, ...summary.usage, ...resolveModelInfo(quota, summary.usage),
      sessionScope: summary.usageScope, ctxEstimated: true };
  }
  if (id === 'claude' && !task.accountId && quota.sessionScope === 'latest'
    && quota.sessionId && quota.sessionId === summary?.sessionId) return { ...quota, sessionScope: 'task' };
  return quota;
}

/**
 * 任务模型和推理等级与状态栏同源。Codex 优先读取任务会话，其余 CLI 使用对应账号的额度数据。
 */
export function taskModelOf(
  task: TaskSession,
  cli: Pick<CliDef, 'id' | 'custom' | 'sessionFormat'> | undefined,
  quotas: Record<string, QuotaData>,
  summary?: Pick<TaskSummary, 'usage'>,
): TaskModel | undefined {
  if (!cli || !isTaskAlive(task.status)) return undefined;
  const info = taskQuotaOf(task, cli, quotas, summary);
  const model = info?.model?.trim();
  return model ? { model, effort: info?.effort?.trim() || undefined } : undefined;
}

/** 按任务 id 索引模型信息；没有模型的任务不出现 */
export function buildTaskModels(
  tasks: TaskSession[],
  cliOf: (task: TaskSession) => Pick<CliDef, 'id' | 'custom' | 'sessionFormat'> | undefined,
  quotas: Record<string, QuotaData>,
  summaries: Record<string, Pick<TaskSummary, 'usage'>>,
): Record<string, TaskModel> {
  const result: Record<string, TaskModel> = {};
  for (const task of tasks) {
    const model = taskModelOf(task, cliOf(task), quotas, summaries[task.id]);
    if (model) result[task.id] = model;
  }
  return result;
}

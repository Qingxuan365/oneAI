import type { GitWorktreeStats, TaskSession } from './types';

/**
 * 任务行第三行的纯逻辑：工作树改动量、运行耗时与估算花费的格式化，以及运行耗时的累加。
 * 运行耗时只算 Agent 处于「运行中」（正在输出）的时间，空闲等待输入的时间不计。
 */

/** 单次计时切片上限：防止系统休眠或时钟跳变把数小时空闲误算成 Agent 运行耗时 */
export const MAX_BUSY_SLICE_MS = 90_000;

/** 裁剪单次运行耗时增量：负数或非有限值归零，超过单次切片上限时按上限封顶 */
export function clampBusyDelta(delta: number, maxMs = MAX_BUSY_SLICE_MS): number {
  if (!Number.isFinite(delta) || delta <= 0) return 0;
  return Math.min(delta, maxMs);
}

/** 不足 1 分钟不显示；1 小时内显示分钟，之后显示「小时 + 分钟」 */
export function formatBusy(ms: number | undefined): string {
  if (!ms || !Number.isFinite(ms) || ms < 60_000) return '';
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours}h ${rest}m` : `${hours}h`;
}

/** 「待我处理」等待时长：不足 1 分钟显示 <1m，1 小时内显示分钟，之后显示「小时 + 分钟」 */
export function formatWaitDuration(ms: number | undefined): string {
  if (ms === undefined || !Number.isFinite(ms) || ms < 0) return '';
  if (ms < 60_000) return '<1m';
  return formatBusy(ms);
}

/** 美元花费：不足 1 美分显示 <$0.01，100 美元以上取整 */
export function formatCost(usd: number | undefined): string {
  if (usd === undefined || !Number.isFinite(usd) || usd < 0) return '';
  if (usd === 0) return '$0';
  if (usd < 0.01) return '<$0.01';
  if (usd >= 100) return `$${Math.round(usd)}`;
  return `$${usd.toFixed(2)}`;
}

/** 工作树相对创建时分支的改动；没有任何改动时返回 null */
export function formatDiff(stats: GitWorktreeStats | null | undefined): { lines: string; files: number } | null {
  if (!stats || (stats.files === 0 && stats.added === 0 && stats.deleted === 0)) return null;
  return { lines: `+${stats.added} −${stats.deleted}`, files: stats.files };
}

/** 本机开发服务的访问地址 */
export const localUrl = (port: number) => `http://localhost:${port}`;

/** 把各任务新增的运行毫秒数累加到 busyMs；没有变化时返回原数组，避免无谓的重新渲染与落盘 */
export function addBusyTime(tasks: TaskSession[], deltas: ReadonlyMap<string, number>): TaskSession[] {
  let changed = false;
  const next = tasks.map((task) => {
    const delta = deltas.get(task.id);
    if (!delta || delta < 1000) return task;
    changed = true;
    return { ...task, busyMs: Math.round((task.busyMs ?? 0) + delta) };
  });
  return changed ? next : tasks;
}

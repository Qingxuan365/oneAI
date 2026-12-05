import type { FolderEntry, TaskSession } from './types';
import { isTaskAlive } from './taskStatus';
import { orderedTasks } from './workspaceState';

/** 「运行中」总览的纯逻辑：列出哪些任务、终端快照的裁剪与比较（不依赖 React，可单独测试） */

/** 卡片里预览的终端行数：够看清 CLI 正在做什么，又不至于每秒读太多 */
export const SNAPSHOT_LINES = 14;
/** 总览打开时读取终端快照的间隔 */
export const SNAPSHOT_INTERVAL_MS = 1000;

/** 存活（启动中 / 运行中 / 空闲 / 等待输入）的任务，按侧栏顺序排列 */
export function runningOverviewTasks(folders: FolderEntry[], tasks: TaskSession[]): TaskSession[] {
  return orderedTasks(folders, tasks).filter((task) => isTaskAlive(task.status));
}

/**
 * 整理终端屏幕上的行：去掉行尾空白、首尾空行，连续空行合并成一行，只保留末尾 maxLines 行。
 * CLI 的界面常用整行空白撑开，不合并的话小卡片里会看到大片空白。
 */
export function trimSnapshotLines(lines: string[], maxLines: number = SNAPSHOT_LINES): string[] {
  const out: string[] = [];
  for (const raw of lines) {
    const line = raw.replace(/\s+$/, '');
    if (!line && (out.length === 0 || out[out.length - 1] === '')) continue;
    out.push(line);
  }
  while (out.length > 0 && out[out.length - 1] === '') out.pop();
  return maxLines > 0 ? out.slice(-maxLines) : [];
}

/** 两份快照是否相同；相同则不更新状态，卡片不重新渲染 */
export function sameSnapshot(a: readonly string[] | null | undefined, b: readonly string[] | null | undefined): boolean {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

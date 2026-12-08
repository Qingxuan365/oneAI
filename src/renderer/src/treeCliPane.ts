import type { TaskSession } from './types';
import { folderKey } from '../../shared/paths';
import { isTaskAlive } from './taskStatus';

/**
 * 目录树三栏视图与右侧 CLI 面板的纯逻辑（不依赖 React）：
 * 目录树项目与 CLI 任务的归属判断、进入三栏时选用哪个任务、插入路径用相对还是绝对路径、进入时折叠状态取值。
 */

type TaskLike = Pick<TaskSession, 'id' | 'cwd' | 'worktree' | 'folder' | 'status'>;

/** 进入三栏视图时折叠状态的来源：default 按设置默认值；expanded 强制展开；keep 保持进入前的状态 */
export type TreeEntryIntent = 'default' | 'expanded' | 'keep';

/** 目录树根目录所属的项目：根目录是某个工作树任务（含审核 / 交接任务）的实际 cwd 时归到其原项目，否则就是根目录本身 */
export function treeProjectRoot(root: string, tasks: readonly TaskLike[]): string {
  const key = folderKey(root);
  const owner = tasks.find((task) => folderKey(task.cwd) === key && Boolean(task.worktree?.folder || task.folder));
  return owner?.worktree?.folder || owner?.folder || root;
}

/** 任务所属项目与目录树项目一致（与侧栏分组同一口径：工作树任务归到原仓库） */
export function taskBelongsToTree(task: TaskLike, root: string, tasks: readonly TaskLike[]): boolean {
  if (!root) return false;
  const projectKey = folderKey(treeProjectRoot(root, tasks));
  const taskProject = task.worktree?.folder || task.folder || task.cwd;
  return folderKey(taskProject) === projectKey;
}

/**
 * 进入三栏视图（或目录树换了根目录）时右侧 CLI 面板应切到的任务：
 * 当前任务已属于该项目时不切换（返回 null）；否则取该项目第一个存活任务；项目里没有存活任务时也返回 null（保留当前任务并提示不一致）。
 */
export function pickTreeTask(
  current: TaskLike | null,
  root: string,
  candidates: readonly TaskLike[],
  lookup: readonly TaskLike[] = candidates,
): string | null {
  if (!root) return null;
  if (current && taskBelongsToTree(current, root, lookup)) return null;
  const next = candidates.find((task) => isTaskAlive(task.status) && taskBelongsToTree(task, root, lookup));
  return next && next.id !== current?.id ? next.id : null;
}

export function isAbsolutePath(path: string): boolean {
  return /^([a-z]:[\\/]|[\\/])/i.test(path);
}

export function joinPath(base: string, relPath: string): string {
  const sep = base.includes('\\') ? '\\' : '/';
  const head = base.replace(/[\\/]+$/, '');
  const tail = relPath.replace(/^\.[\\/]/, '').replace(/^[\\/]+/, '').replace(/[\\/]/g, sep);
  return tail ? `${head}${sep}${tail}` : head;
}

/**
 * 把「相对 baseCwd 的路径」换成目标任务终端里能直接用的路径：
 * 任务 cwd 与 baseCwd 相同时保留相对路径；否则（跨项目、工作树与原仓库互相引用）用绝对路径，避免指到别的目录里的同名文件。
 * 未给 baseCwd 或本身已是绝对路径时原样返回。
 */
export function resolveInsertPath(taskCwd: string, baseCwd: string | undefined, relPath: string): string {
  if (!baseCwd || !relPath || isAbsolutePath(relPath)) return relPath;
  if (folderKey(taskCwd) === folderKey(baseCwd)) return relPath;
  return joinPath(baseCwd, relPath);
}

/** 进入三栏视图时右侧 CLI 面板是否收起 */
export function resolveTreeEntryCollapse(intent: TreeEntryIntent, defaultCollapsed: boolean, current: boolean): boolean {
  if (intent === 'keep') return current;
  if (intent === 'expanded') return false;
  return defaultCollapsed;
}

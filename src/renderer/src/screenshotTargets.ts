import type { FolderEntry, TaskSession, TaskStatus } from './types';
import { isTaskAlive } from './taskStatus';
import { folderKey, folderName, orderedTasks, taskFolder } from './workspaceState';

/** 截图「发送到其他任务」菜单里的一项 */
export interface ScreenshotSendTarget {
  id: string;
  title: string;
  icon: string;
  status: TaskStatus;
}

export interface ScreenshotSendGroup {
  folder: string;
  name: string;
  tasks: ScreenshotSendTarget[];
}

/**
 * 截图可以发送到的其他任务：只列出终端仍在运行的任务（启动中 / 运行中 / 空闲 / 等待输入），
 * 排除当前任务，按侧栏顺序并按文件夹分组。
 */
export function buildScreenshotTargets(
  folders: FolderEntry[],
  tasks: TaskSession[],
  activeTaskId: string | null,
  iconOf: (task: TaskSession) => string,
): ScreenshotSendGroup[] {
  const groups: ScreenshotSendGroup[] = [];
  const byKey = new Map<string, ScreenshotSendGroup>();
  for (const task of orderedTasks(folders, tasks)) {
    if (task.id === activeTaskId || !isTaskAlive(task.status)) continue;
    const key = folderKey(taskFolder(task));
    let group = byKey.get(key);
    if (!group) {
      const folder = folders.find((item) => folderKey(item.path) === key)?.path ?? taskFolder(task);
      group = { folder, name: folderName(folder), tasks: [] };
      byKey.set(key, group);
      groups.push(group);
    }
    group.tasks.push({ id: task.id, title: task.title, icon: iconOf(task), status: task.status });
  }
  return groups;
}

import { useCallback, useEffect, useRef, useState } from 'react';
import type { CliDef, FolderEntry, TaskSession } from '../types';
import { folderKey, loadAppState, moveBefore, scheduleSaveAppState } from '../workspaceState';

// 启动时读取已保存的状态（旧的各工作区数据在首次启动时迁移）
const INITIAL_STATE = loadAppState();

/**
 * 工作区状态：任务（全局有序数组）、文件夹、当前任务、上次文件夹与自动检测到的额外 CLI。
 * 变化后异步写盘；任务与文件夹的拖动排序只在同一文件夹内生效。
 */
export function useWorkspace() {
  const [tasks, setTasks] = useState<TaskSession[]>(INITIAL_STATE.tasks);
  const [folders, setFolders] = useState<FolderEntry[]>(INITIAL_STATE.folders);
  const [lastFolder, setLastFolder] = useState(INITIAL_STATE.lastFolder);
  const [extraClis, setExtraClis] = useState<CliDef[]>(INITIAL_STATE.extraClis);
  const [activeTaskId, setActiveTaskId] = useState<string | null>(INITIAL_STATE.activeTaskId);

  const tasksRef = useRef(tasks);
  tasksRef.current = tasks;
  const activeTaskIdRef = useRef(activeTaskId);
  activeTaskIdRef.current = activeTaskId;
  const extraClisRef = useRef(extraClis);
  extraClisRef.current = extraClis;

  const reorderFolder = useCallback((sourcePath: string, targetPath: string) => {
    setFolders((current) => moveBefore(current, (folder) => folderKey(folder.path), folderKey(sourcePath), folderKey(targetPath)));
  }, []);
  // 任务只能在所属文件夹内调整顺序
  const reorderTask = useCallback((sourceId: string, targetId: string) => {
    setTasks((current) => {
      const source = current.find((task) => task.id === sourceId);
      const target = current.find((task) => task.id === targetId);
      if (!source || !target || folderKey(source.cwd) !== folderKey(target.cwd)) return current;
      return moveBefore(current, (task) => task.id, sourceId, targetId);
    });
  }, []);

  useEffect(() => {
    scheduleSaveAppState({ tasks, folders, activeTaskId, lastFolder, extraClis });
  }, [tasks, folders, activeTaskId, lastFolder, extraClis]);

  // 当前任务所在文件夹即「上次文件夹」，没有活动任务时新建任务默认用它
  const activeCwd = tasks.find((task) => task.id === activeTaskId)?.cwd;
  useEffect(() => {
    if (activeCwd) setLastFolder(activeCwd);
  }, [activeCwd]);

  return {
    tasks, setTasks, tasksRef,
    folders, setFolders,
    lastFolder, setLastFolder,
    extraClis, setExtraClis, extraClisRef,
    activeTaskId, setActiveTaskId, activeTaskIdRef,
    reorderFolder, reorderTask,
  };
}

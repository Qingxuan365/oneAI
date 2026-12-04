import { useEffect, useRef } from 'react';
import type React from 'react';
import type { TaskSession } from '../types';
import { addBusyTime, clampBusyDelta } from '../taskMeta';

const FLUSH_MS = 60_000;

/** 累计每个任务处于「运行中」的时长：离开运行状态时、以及运行期间每分钟写回 task.busyMs（随工作区状态持久化），并裁剪休眠引起的长跳变 */
export function useTaskBusyTime(tasks: TaskSession[], setTasks: React.Dispatch<React.SetStateAction<TaskSession[]>>) {
  const runningSince = useRef(new Map<string, number>());

  useEffect(() => {
    const since = runningSince.current;
    const now = Date.now();
    const deltas = new Map<string, number>();
    const present = new Set<string>();
    for (const task of tasks) {
      present.add(task.id);
      const start = since.get(task.id);
      if (task.status === 'running') {
        if (start === undefined) since.set(task.id, now);
      } else if (start !== undefined) {
        since.delete(task.id);
        const delta = clampBusyDelta(now - start);
        if (delta > 0) deltas.set(task.id, delta);
      }
    }
    for (const id of [...since.keys()]) if (!present.has(id)) since.delete(id);
    if (deltas.size) setTasks((prev) => addBusyTime(prev, deltas));
  }, [tasks, setTasks]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const since = runningSince.current;
      if (since.size === 0) return;
      const now = Date.now();
      const deltas = new Map<string, number>();
      for (const [id, start] of since) {
        const delta = clampBusyDelta(now - start);
        if (delta > 0) deltas.set(id, delta);
        since.set(id, now);
      }
      if (deltas.size) setTasks((prev) => addBusyTime(prev, deltas));
    }, FLUSH_MS);
    return () => window.clearInterval(timer);
  }, [setTasks]);
}

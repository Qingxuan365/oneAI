import { useCallback, useEffect, useRef, useState } from 'react';
import { sameSnapshot, SNAPSHOT_INTERVAL_MS, trimSnapshotLines } from '../runningOverview';

export type RunningSnapshots = Record<string, string[] | null>;

/**
 * 「运行中」总览的开关与终端快照。
 * 只在总览打开且窗口可见时按固定间隔读取各终端屏幕，内容没变的任务沿用旧数组（卡片不重绘）；
 * 关闭后停止读取并释放快照。
 */
export function useRunningOverview(taskIds: readonly string[], readSnapshot: (taskId: string) => string[] | null) {
  const [isOpen, setIsOpen] = useState(false);
  const [snapshots, setSnapshots] = useState<RunningSnapshots>({});
  const readRef = useRef(readSnapshot);
  readRef.current = readSnapshot;
  const idsKey = taskIds.join('\n');

  const open = useCallback(() => setIsOpen(true), []);
  const close = useCallback(() => setIsOpen(false), []);

  useEffect(() => {
    if (!isOpen) {
      setSnapshots((prev) => (Object.keys(prev).length === 0 ? prev : {}));
      return;
    }
    const ids = idsKey ? idsKey.split('\n') : [];
    const refresh = () => {
      if (document.visibilityState === 'hidden') return;
      setSnapshots((prev) => {
        let changed = Object.keys(prev).length !== ids.length;
        const next: RunningSnapshots = {};
        for (const id of ids) {
          const raw = readRef.current(id);
          const lines = raw ? trimSnapshotLines(raw) : null;
          if (sameSnapshot(prev[id], lines)) next[id] = prev[id] ?? null;
          else { next[id] = lines; changed = true; }
        }
        return changed ? next : prev;
      });
    };
    refresh();
    const timer = window.setInterval(refresh, SNAPSHOT_INTERVAL_MS);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [isOpen, idsKey]);

  return { isOpen, open, close, snapshots };
}

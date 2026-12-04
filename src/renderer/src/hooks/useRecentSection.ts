import { useState } from 'react';

/** 「最近任务」区：整体收起状态（记在本机）与各文件夹的展开状态 */
export function useRecentSection() {
  const [openRecent, setOpenRecent] = useState<ReadonlySet<string>>(() => new Set());
  const [recentCollapsed, setRecentCollapsed] = useState(() => {
    try { return localStorage.getItem('oneai_recent_collapsed') === 'true'; } catch { return false; }
  });
  const toggleRecentSection = () => {
    setRecentCollapsed((prev) => {
      const next = !prev;
      try { localStorage.setItem('oneai_recent_collapsed', String(next)); } catch {}
      return next;
    });
  };
  return { openRecent, setOpenRecent, recentCollapsed, toggleRecentSection };
}

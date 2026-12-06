import React from 'react';
import { ChevronRight, Folder } from 'lucide-react';
import { HistoryEntry } from '../../types';
import { folderName, historySessionKey, RecentFolder } from '../../workspaceState';
import { formatAgo } from '../../taskSummary';
import { BrandIcon } from '../BrandIcon';
import { t } from '../../i18n';
import type { MenuState } from '../../sidebarModel';
import type { useRecentSection } from '../../hooks/useRecentSection';
import { BranchBadge } from './BranchBadge';

interface RecentTasksProps {
  recentFolders: RecentFolder[];
  gitBranches: Record<string, string | null>;
  recent: ReturnType<typeof useRecentSection>;
  menuTriggerRef: React.MutableRefObject<HTMLElement | null>;
  setMenu: (menu: MenuState | null) => void;
  onOpenHistory?: () => void;
  onResumeHistory?: (entry: HistoryEntry) => void;
}

/** 最近任务：由历史会话按文件夹归类，已在上面显示的文件夹不重复；点击会话即恢复为当前任务 */
export function RecentTasks({ recentFolders, gitBranches, recent, menuTriggerRef, setMenu, onOpenHistory, onResumeHistory }: RecentTasksProps) {
  const { openRecent, setOpenRecent, recentCollapsed, toggleRecentSection } = recent;
  if (recentFolders.length === 0) return null;
  return (
    <div data-recent-section>
      <div className="sidebar-section-head pt-4">
        <button
          type="button"
          onClick={toggleRecentSection}
          title={recentCollapsed ? t('展开最近任务') : t('收起最近任务')}
          aria-label={recentCollapsed ? t('展开最近任务') : t('收起最近任务')}
          className="flex shrink-0 items-center gap-1 rounded-md px-0.5 hover:text-fg"
        >
          <ChevronRight size={13} className={`shrink-0 transition-transform ${recentCollapsed ? '' : 'rotate-90'}`} aria-hidden="true" />
          <span>{t('最近任务')}<span className="ml-1.5 font-normal tabular-nums">{recentFolders.length}</span></span>
        </button>
        <span className="sidebar-section-rule" aria-hidden="true" />
      </div>
      {!recentCollapsed && (
        <div className="space-y-0.5">
          {recentFolders.map((recent) => {
            const isOpen = openRecent.has(recent.key);
            return (
              <div key={recent.key} data-recent-key={recent.key}>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  title={recent.path}
                  onClick={() => setOpenRecent((prev) => {
                    const next = new Set(prev);
                    if (next.has(recent.key)) next.delete(recent.key); else next.add(recent.key);
                    return next;
                  })}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    menuTriggerRef.current = e.currentTarget;
                    setMenu({ x: e.clientX, y: e.clientY, kind: 'recent-folder', folderPath: recent.path });
                  }}
                  className="flex h-8 w-full items-center gap-2 rounded-lg pl-4 pr-2 text-left text-ui text-fg-muted transition-colors hover:bg-hover/80 hover:text-fg"
                >
                  <ChevronRight size={13} className={`shrink-0 text-fg-faint transition-transform ${isOpen ? 'rotate-90' : ''}`} aria-hidden="true" />
                  <Folder size={15} className="shrink-0 text-fg-subtle" aria-hidden="true" />
                  <span className="min-w-[3.5rem] truncate font-medium">{folderName(recent.path)}</span>
                  <BranchBadge branch={gitBranches[recent.key]} />
                  <span className="ml-auto shrink-0 px-1.5 text-2xs tabular-nums text-fg-faint" title={t('{n} 个历史会话', { n: recent.total })}>{recent.total}</span>
                </button>
                {isOpen && (
                  <div className="ml-[1.4rem] mt-0.5 space-y-0.5 pl-1.5">
                    {recent.entries.map((entry) => (
                      <button
                        key={historySessionKey(entry.cliId, entry.accountId, entry.id)}
                        type="button"
                        data-history-id={entry.id}
                        onClick={() => onResumeHistory?.(entry)}
                        title={`${entry.title}\n${t('恢复此会话')}`}
                        className="flex h-8 w-full items-center gap-2 rounded-lg pl-2.5 pr-2 text-left text-ui text-fg-subtle transition-colors hover:bg-hover/80 hover:text-fg"
                      >
                        <BrandIcon icon={entry.cliId} size={14} />
                        <span className="truncate">{entry.title}</span>
                        {entry.accountName && <span className="shrink-0 rounded-md bg-muted px-1 text-2xs text-fg-subtle">{entry.accountName}</span>}
                        <span className="ml-auto shrink-0 text-2xs text-fg-faint">{formatAgo(entry.updatedAt)}</span>
                      </button>
                    ))}
                    {recent.total > recent.entries.length && onOpenHistory && (
                      <button type="button" onClick={onOpenHistory} className="flex h-7 w-full items-center rounded-lg px-2.5 text-xs text-fg-faint hover:bg-hover/80 hover:text-fg-muted">
                        {t('还有 {n} 个，查看全部…', { n: recent.total - recent.entries.length })}
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

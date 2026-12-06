import React from 'react';
import { Folder } from 'lucide-react';
import { TaskSession } from '../../types';
import { TASK_STATUS_META } from '../../taskStatus';
import { folderKey, folderName } from '../../workspaceState';
import { BrandIcon } from '../BrandIcon';
import { t } from '../../i18n';
import type { SidebarTreeContext } from './treeContext';

/** 折叠后的窄条：每个文件夹一个按钮（点击展开侧栏并定位到该文件夹，右键新建任务）及其下的任务序号按钮（带品牌标与状态点，支持切换、右键菜单与中键关闭） */
export function CollapsedTaskStrip({ ctx, tasksOf }: { ctx: SidebarTreeContext; tasksOf: (folderPath: string) => TaskSession[] }) {
  const { folders, isDashboardActive, activeTaskId, unreadTaskIds, taskOrder, gitBranches, cliOf, accountOf, menu, setMenu, menuTriggerRef, openNewMenu, onSelectTask, onCloseTask, onRevealFolder } = ctx;
  return (
    <div data-sidebar-rail className="flex w-full flex-1 flex-col items-center gap-1 overflow-y-auto py-2">
      {folders.map((folder) => {
        const key = folderKey(folder.path);
        const name = folderName(folder.path);
        const branch = gitBranches[key];
        return (
          <React.Fragment key={key}>
            <button
              type="button"
              data-folder-strip
              onClick={(e) => (onRevealFolder ? onRevealFolder(folder.path) : openNewMenu(e, folder.path))}
              onContextMenu={(e) => { e.preventDefault(); openNewMenu(e, folder.path); }}
              title={onRevealFolder
                ? t('{name}{branch} -- 点击展开侧栏定位到此文件夹，右键新建任务', { name, branch: branch ? t('（{text}）', { text: branch }) : '' })
                : t('{name}{branch} -- 点击在此文件夹新建任务', { name, branch: branch ? t('（{text}）', { text: branch }) : '' })}
              aria-label={onRevealFolder ? t('展开侧栏并定位到 {name}', { name }) : t('在 {name} 中新建任务', { name })}
              aria-haspopup={onRevealFolder ? undefined : 'menu'}
              aria-expanded={menu?.kind === 'new' && menu.folderPath === folder.path}
              className="group relative flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors hover:bg-hover/80"
            >
              <Folder size={17} className="text-accent" />
            </button>
            {tasksOf(folder.path).map((task) => {
              const order = taskOrder.get(task.id) ?? 0;
              const isActive = !isDashboardActive && task.id === activeTaskId;
              const isRunning = task.status === 'running';
              const statusMeta = TASK_STATUS_META[task.status];
              const isUnread = !isActive && Boolean(unreadTaskIds?.has(task.id));
              const account = accountOf(task);
              const cli = cliOf(task);
              const label = t('{cli}{account}：{title}', { cli: cli?.name ?? task.groupId, account: task.accountId ? t('（{text}）', { text: account?.name ?? t('账号已删除') }) : '', title: task.title });
              return (
                <button
                  key={task.id}
                  type="button"
                  data-task-id={task.id}
                  onClick={() => onSelectTask(task.id)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    menuTriggerRef.current = e.currentTarget;
                    setMenu({ x: e.clientX, y: e.clientY, kind: 'task', taskId: task.id });
                  }}
                  onMouseDown={(e) => { if (e.button === 1) e.preventDefault(); }}
                  onAuxClick={(e) => { if (e.button === 1) onCloseTask(task.id, e); }}
                  aria-current={isActive ? 'true' : undefined}
                  title={`${t('{label}（{status}）', { label, status: `${statusMeta.label}${isUnread ? t('，待查看') : ''}` })}${order <= 9 ? ` Ctrl+${order}` : ''}`}
                  aria-label={t('{label}，{status}', { label, status: `${statusMeta.label}${isUnread ? t('，待查看') : ''}` })}
                  data-hud-active={isActive ? 'true' : undefined}
                  className={`hud-item relative flex h-9 w-9 shrink-0 items-center justify-center ${order >= 10 ? 'gap-0.5' : 'gap-1'} rounded-lg font-mono text-xs tabular-nums transition-all duration-150 ${isActive ? 'bg-selected/90 font-medium text-fg shadow-sm' : isUnread ? 'bg-accent font-semibold text-canvas hover:bg-accent/85' : 'text-fg-subtle hover:bg-hover/80 hover:text-fg'} ${isRunning ? 'task-neon-running' : ''}`}
                >
                  {isRunning && <span className="task-neon-ring" aria-hidden="true" data-task-neon="running" />}
                  {order < 100 && <BrandIcon icon={cli?.icon ?? task.groupId} size={11} />}
                  <span>{order}</span>
                  <span className={`absolute right-0.5 top-0.5 z-[2] h-1.5 w-1.5 rounded-full ${statusMeta.dot} ${isUnread ? 'ring-1 ring-canvas' : ''}`} aria-hidden="true" />
                </button>
              );
            })}
          </React.Fragment>
        );
      })}
    </div>
  );
}

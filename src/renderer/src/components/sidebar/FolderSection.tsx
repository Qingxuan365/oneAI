import { ChevronRight, FileDiff, Folder, FolderOpen, FolderTree, GripVertical, Plus } from 'lucide-react';
import { FolderEntry, TaskSession } from '../../types';
import { folderKey, folderName } from '../../workspaceState';
import { t } from '../../i18n';
import { TaskRow } from './TaskRow';
import { FolderTaskPulses } from './FolderTaskPulses';
import { BranchBadge } from './BranchBadge';
import type { SidebarTreeContext } from './treeContext';

interface FolderSectionProps {
  folder: FolderEntry;
  folderTasks: TaskSession[];
  ctx: SidebarTreeContext;
}

/** 侧栏一级文件夹：排序手柄、展开与新建按钮，展开后是 Git 修改统计、任务行与运行中任务的进线 */
export function FolderSection({ folder, folderTasks, ctx }: FolderSectionProps) {
  const { folders, isDashboardActive, activeTaskId, unreadTaskIds, gitBranches, gitChanges, menu, setMenu, menuTriggerRef, openNewMenu, onReorderFolder, onToggleFolder, onOpenFolderTree, compactBranches } = ctx;
  const { editing } = ctx.rename;
  const { draggedFolder, setDraggedFolder, folderDropTarget, setFolderDropTarget, folderDropPosition, setFolderDropPosition, draggedTask } = ctx.drag;
  const key = folderKey(folder.path);
  const name = folderName(folder.path);
  const hasActiveChild = !isDashboardActive && folderTasks.some((task) => task.id === activeTaskId);
  const unreadCount = folderTasks.filter((task) => task.id !== activeTaskId && unreadTaskIds?.has(task.id)).length;
  const hasError = folderTasks.some((task) => task.status === 'error');
  const hasRunning = folderTasks.some((task) => task.status === 'running' || task.status === 'starting');
  const runningIds = folder.isExpanded ? folderTasks.filter((task) => task.status === 'running').map((task) => task.id).join('\0') : '';
  const dropEdge = folderDropTarget === key ? folderDropPosition : null;

  return (
    <div key={key} data-folder-row data-folder-key={key}
      className={`relative rounded-lg transition-opacity ${draggedFolder === key ? 'opacity-50' : ''} ${draggedTask && draggedTask.folder !== key ? 'opacity-55' : ''}`}
      onDragOver={(e) => {
        if (draggedTask && draggedTask.folder !== key) {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'none';
          return;
        }
        if (!draggedFolder || draggedFolder === key) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        setFolderDropTarget(key);
        setFolderDropPosition(folders.findIndex((f) => folderKey(f.path) === draggedFolder) < folders.findIndex((f) => folderKey(f.path) === key) ? 'after' : 'before');
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setFolderDropTarget((current) => (current === key ? null : current));
      }}
      onDrop={(e) => {
        e.preventDefault();
        const source = folders.find((f) => folderKey(f.path) === draggedFolder);
        if (source && draggedFolder !== key) onReorderFolder(source.path, folder.path);
        setDraggedFolder(null);
        setFolderDropTarget(null);
      }}>
      {dropEdge && <div aria-hidden="true" className={`pointer-events-none absolute inset-x-1 z-10 h-0.5 rounded-full bg-accent ${dropEdge === 'before' ? 'top-0' : 'bottom-0'}`} />}
      {/* 一级文件夹行：排序手柄、展开按钮与新建按钮为同级按钮，均可键盘操作 */}
      <div
        onContextMenu={(e) => {
          e.preventDefault();
          menuTriggerRef.current = e.target instanceof Element
            ? e.target.closest('button') ?? e.currentTarget.querySelector('button[aria-expanded]')
            : null;
          setMenu({ x: e.clientX, y: e.clientY, kind: 'folder', folderPath: folder.path });
        }}
        className={`hud-item group flex items-center rounded-lg pl-1 pr-1.5 text-ui transition-colors ${
          hasActiveChild && !folder.isExpanded
            ? 'bg-selected/70 text-fg'
            : `hover:bg-hover/80 hover:text-fg ${hasActiveChild ? 'text-fg' : 'text-fg-muted'}`
        }`}
      >
        <button type="button" draggable data-keep-focus
          onDragStart={(e) => {
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData('text/plain', key);
            const row = e.currentTarget.closest('[data-folder-row]');
            if (row) e.dataTransfer.setDragImage(row, 16, 16);
            setDraggedFolder(key);
          }}
          onDragEnd={() => { setDraggedFolder(null); setFolderDropTarget(null); }}
          onKeyDown={(e) => {
            if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
            e.preventDefault();
            const index = folders.findIndex((item) => folderKey(item.path) === key);
            const neighbor = folders[index + (e.key === 'ArrowUp' ? -1 : 1)];
            if (neighbor) onReorderFolder(folder.path, neighbor.path);
          }}
          className="flex h-9 w-5 shrink-0 cursor-grab items-center justify-center rounded-sm text-fg-faint opacity-50 transition-opacity hover:text-accent focus-visible:opacity-100 group-hover:opacity-100 active:cursor-grabbing"
          title={t('拖动排序 {name}；或按 Alt + 上下方向键', { name })}
          aria-label={t('排序 {name}，按 Alt 加上下方向键移动', { name })}
        ><GripVertical size={14} /></button>

        <button
          type="button"
          data-folder-toggle
          onClick={() => onToggleFolder(folder.path)}
          aria-expanded={folder.isExpanded}
          title={folder.isExpanded ? t('折叠 {name}', { name }) : t('展开 {name}', { name })}
          aria-label={folder.isExpanded ? t('折叠 {name}', { name }) : t('展开 {name}', { name })}
          // 箭头与文件夹图标合成一个约 40px 宽的展开按钮，悬停整块高亮；点名称同样展开 / 折叠
          className="mr-1 flex h-7 w-10 shrink-0 items-center justify-center gap-1 rounded-md text-fg-faint transition-colors hover:bg-hover hover:text-fg"
        >
          <ChevronRight size={13} className={`shrink-0 transition-transform ${folder.isExpanded ? 'rotate-90' : ''}`} aria-hidden="true" />
          {folder.isExpanded ? <FolderOpen size={15} className="shrink-0 text-accent" aria-hidden="true" /> : <Folder size={15} className="shrink-0 text-accent" aria-hidden="true" />}
        </button>
        <button
          type="button"
          data-folder-name
          onClick={() => onToggleFolder(folder.path)}
          title={`${folder.path}
${folder.isExpanded ? t('折叠 {name}', { name }) : t('展开 {name}', { name })}`}
          className="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-sm text-left"
        >
          <span className="min-w-[3.5rem] truncate font-medium">{name}</span>
          <BranchBadge branch={gitBranches[key]} compact={compactBranches} />
          {folderTasks.length > 0 && (
            <span className="ml-auto flex shrink-0 items-center gap-1.5">
              {!folder.isExpanded && (hasError || hasRunning) && (
                <span
                  className={`h-1.5 w-1.5 shrink-0 rounded-full ${hasError ? 'bg-danger' : 'bg-success'}`}
                  title={hasError ? t('含启动失败任务') : t('含运行中任务')}
                  aria-hidden="true"
                />
              )}
              <span
                className={`rounded-full px-1.5 text-2xs tabular-nums ${unreadCount > 0 && !folder.isExpanded ? 'bg-accent/15 font-medium text-accent' : 'text-fg-faint'}`}
                title={unreadCount > 0 ? t('{n} 个任务，{u} 个待查看', { n: folderTasks.length, u: unreadCount }) : t('{n} 个任务', { n: folderTasks.length })}
              >{folderTasks.length}</span>
            </span>
          )}
        </button>

        {/* 目录树：悬停或键盘聚焦时显示，点击在主区域打开该文件夹的目录树 */}
        {onOpenFolderTree && (
          <button
            type="button"
            data-folder-open-tree
            onClick={() => onOpenFolderTree(folder.path)}
            className="icon-btn h-6 w-6 text-fg-faint opacity-0 transition-opacity focus-visible:opacity-100 group-hover:opacity-100 enabled:hover:text-accent"
            title={t('查看 {name} 的目录树', { name })}
            aria-label={t('查看 {name} 的目录树', { name })}
          >
            <FolderTree size={14} />
          </button>
        )}

        {/* 在该文件夹新建任务：弹出 CLI 菜单 */}
        <button
          type="button"
          onClick={(e) => openNewMenu(e, folder.path)}
          className="icon-btn ml-0.5 h-6 w-6 text-fg-faint enabled:hover:text-accent"
          title={t('在 {name} 中新建任务', { name })}
          aria-label={t('在 {name} 中新建任务', { name })}
          aria-haspopup="menu"
          aria-expanded={menu?.kind === 'new' && menu.folderPath === folder.path}
        >
          <Plus size={14} />
        </button>
      </div>

      {/* 二级：该文件夹里的任务 */}
      {folder.isExpanded && (
        <div className="relative ml-[1.65rem] mt-0.5 space-y-1.5 border-l border-line pl-1.5">
          {gitBranches[key] != null && gitChanges[key] !== undefined && (() => {
            const change = gitChanges[key];
            const showLineStats = change.insertions !== undefined && change.deletions !== undefined
              && (change.count > 0 || change.insertions > 0 || change.deletions > 0);
            const statsTitle = showLineStats
              ? t('{count} 个修改文件，新增 {added} 行，删除 {deleted} 行', { count: change.count, added: change.insertions!, deleted: change.deletions! })
              : t('{count} 个修改文件', { count: change.count });
            return (
              <div data-folder-git-changes title={statsTitle} className="flex h-7 min-w-0 items-center gap-2 rounded-lg px-2 text-xs text-fg-subtle">
                <FileDiff size={13} className="shrink-0" aria-hidden="true" />
                <span className="truncate">{t('修改文件')}</span>
                <span className="ml-auto flex shrink-0 items-center gap-1.5 text-2xs tabular-nums">
                  {showLineStats && (
                    <>
                      <span data-folder-git-insertions className="text-success">+{change.insertions}</span>
                      <span data-folder-git-deletions className="text-danger">-{change.deletions}</span>
                    </>
                  )}
                  <span className="px-1.5 text-fg-faint">{change.count}</span>
                </span>
              </div>
            );
          })()}
          {folderTasks.length === 0 && (
            <button
              type="button"
              onClick={(e) => openNewMenu(e, folder.path)}
              className="flex h-7 w-full items-center gap-1.5 rounded-lg px-2 text-xs text-fg-faint transition-colors hover:bg-hover hover:text-fg-muted"
            >
              <Plus size={12} />
              <span>{t('新建任务')}</span>
            </button>
          )}

          {folderTasks.map((task) => (
            <TaskRow key={task.id} task={task} folderId={key} folderTasks={folderTasks} ctx={ctx} />
          ))}
          {runningIds && (
            <FolderTaskPulses
              runningIds={runningIds}
              layoutKey={`${gitBranches[key] != null && gitChanges[key] !== undefined ? 'g1' : 'g0'}\0${editing?.id ?? ''}\0${folderTasks.map((task) => task.id).join('\0')}`}
            />
          )}
        </div>
      )}
    </div>
  );
}

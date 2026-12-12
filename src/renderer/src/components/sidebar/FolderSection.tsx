import { ChevronRight, FileDiff, Folder, FolderOpen, FolderTree, Globe, GripVertical, Pin, Plus, SquareTerminal } from 'lucide-react';
import { FolderEntry, TaskSession } from '../../types';
import { folderKey, folderName } from '../../workspaceState';
import { localUrl } from '../../taskMeta';
import { t } from '../../i18n';
import { useProjectActionManifest } from '../../hooks/useProjectActions';
import { TaskRow } from './TaskRow';
import { FolderTaskPulses } from './FolderTaskPulses';
import { BranchBadge } from './BranchBadge';
import { WorkflowBadge } from '../WorkflowBadge';
import type { SidebarTreeContext } from './treeContext';

interface FolderSectionProps {
  folder: FolderEntry;
  folderTasks: TaskSession[];
  ctx: SidebarTreeContext;
}

/** 侧栏一级文件夹：排序手柄、展开与新建按钮，展开后是 Git 修改统计、任务行与运行中任务的进线 */
export function FolderSection({ folder, folderTasks, ctx }: FolderSectionProps) {
  const { folders, isDashboardActive, activeTaskId, unreadTaskIds, gitBranches, gitChanges, ports, onOpenUrl, menu, setMenu, menuTriggerRef, openNewMenu, onReorderFolder, onToggleFolderPin, onToggleFolder, onOpenFolderTree, compactBranches, workflowOf } = ctx;
  const { editing } = ctx.rename;
  const { draggedFolder, setDraggedFolder, folderDropTarget, setFolderDropTarget, folderDropPosition, setFolderDropPosition, draggedTask } = ctx.drag;
  const key = folderKey(folder.path);
  const name = folderName(folder.path);
  const projectActions = useProjectActionManifest(ctx.onOpenProjectScripts ? folder.path : undefined);
  const hasProjectScripts = Boolean(projectActions && (projectActions.actions.length > 0 || projectActions.remotion));
  const compactActions = compactBranches && hasProjectScripts;
  const hasActiveChild = !isDashboardActive && folderTasks.some((task) => task.id === activeTaskId);
  const unreadCount = folderTasks.filter((task) => task.id !== activeTaskId && unreadTaskIds?.has(task.id)).length;
  const errorCount = folderTasks.filter((task) => task.status === 'error').length;
  const runningCount = folderTasks.filter((task) => task.status === 'running' || task.status === 'starting').length;
  const runningIds = folder.isExpanded ? folderTasks.filter((task) => task.status === 'running').map((task) => task.id).join('\0') : '';
  const dropEdge = folderDropTarget === key ? folderDropPosition : null;
  // 聚合该项目下所有任务正在监听的本机端口（折叠文件夹时也可直接点击打开）
  const folderPorts = (() => {
    const map = new Map<number, string[]>();
    for (const task of folderTasks) {
      for (const port of ports[task.id] ?? []) {
        const owners = map.get(port) ?? [];
        owners.push(task.title);
        map.set(port, owners);
      }
    }
    return [...map.entries()].sort((a, b) => a[0] - b[0]);
  })();

  const hasTasks = folderTasks.length > 0;
  return (
    <div key={key} data-folder-row data-folder-key={key} data-current={hasActiveChild ? 'true' : undefined} data-running={runningCount > 0 ? 'true' : undefined} data-empty={hasTasks ? undefined : 'true'}
      className={`folder-card relative rounded-popover px-1 transition-opacity ${folder.isExpanded ? 'py-3' : 'py-2'} ${draggedFolder === key ? 'opacity-50' : ''} ${draggedTask && draggedTask.folder !== key ? 'opacity-55' : ''}`}
      onDragOver={(e) => {
        if (draggedTask && draggedTask.folder !== key) {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'none';
          return;
        }
        if (!draggedFolder || draggedFolder === key) return;
        // 置顶与未置顶的文件夹各自排序，不能互相拖过去
        if (Boolean(folders.find((f) => folderKey(f.path) === draggedFolder)?.pinned) !== Boolean(folder.pinned)) {
          e.dataTransfer.dropEffect = 'none';
          return;
        }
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
        data-folder-head className={`hud-item group flex items-center gap-0.5 rounded-lg pl-0.5 pr-1 text-ui transition-colors hover:bg-hover/50 ${hasActiveChild ? 'text-fg' : 'text-fg-muted'} ${compactActions ? '[&>.icon-btn]:w-5' : ''}`}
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
          className={`flex shrink-0 cursor-grab items-center justify-center rounded-sm text-fg-faint transition-colors hover:text-accent focus-visible:text-accent active:cursor-grabbing ${hasTasks ? 'h-12' : 'h-9'} ${compactBranches ? 'w-3.5' : 'w-5'}`}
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
          // 箭头与文件夹图标块合成一个展开按钮；点名称同样展开 / 折叠
          className={`mr-1 flex shrink-0 items-center gap-1 rounded-lg pr-0.5 text-fg-faint transition-colors hover:text-fg ${hasTasks ? 'h-10' : 'h-8'}`}
        >
          <ChevronRight size={12} className={`shrink-0 transition-transform duration-200 ${folder.isExpanded ? 'rotate-90' : ''}`} aria-hidden="true" />
          <span className="folder-card-icon" aria-hidden="true">
            {folder.isExpanded ? <FolderOpen size={hasTasks ? 15 : 14} /> : <Folder size={hasTasks ? 15 : 14} />}
          </span>
        </button>
        <button
          type="button"
          data-folder-name
          onClick={() => onToggleFolder(folder.path)}
          title={`${folder.path}
${folder.isExpanded ? t('折叠 {name}', { name }) : t('展开 {name}', { name })}`}
          className={`flex min-w-0 flex-1 rounded-sm text-left ${hasTasks ? 'h-12 flex-col justify-center gap-0.5' : 'h-9 items-center'}`}
        >
          <span className="flex w-full min-w-0 items-center gap-2 overflow-hidden">
            <span data-folder-title className="min-w-[min(3.5rem,100%)] truncate font-semibold text-fg">{name}</span>
            {workflowOf && <WorkflowBadge workflow={workflowOf(folder.path)} />}
            <BranchBadge branch={gitBranches[key]} compact={compactBranches} />
          </span>
          {/* 第二行：有任务时展示任务数与运行中 / 启动失败 / 待查看（折叠时）计数；无任务时收为单行 */}
          {hasTasks && (
            <span data-folder-meta className="flex min-w-0 items-center gap-1.5 overflow-hidden whitespace-nowrap text-subhead font-normal text-fg-faint"
              title={unreadCount > 0 ? t('{n} 个任务，{u} 个待查看', { n: folderTasks.length, u: unreadCount }) : t('{n} 个任务', { n: folderTasks.length })}>
              <span className="tabular-nums">{t('{n} 个任务', { n: folderTasks.length })}</span>
              {runningCount > 0 && (
                <span className="flex items-center gap-1 tabular-nums" title={t('含运行中任务')}>
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-success" aria-hidden="true" />{t('{n} 个运行中', { n: runningCount })}
                </span>
              )}
              {errorCount > 0 && (
                <span className="flex items-center gap-1 tabular-nums text-danger" title={t('含启动失败任务')}>
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-danger" aria-hidden="true" />{t('{n} 个启动失败', { n: errorCount })}
                </span>
              )}
              {unreadCount > 0 && !folder.isExpanded && (
                <span className="font-medium tabular-nums text-accent">{t('{n} 个待查看', { n: unreadCount })}</span>
              )}
            </span>
          )}
        </button>

        {/* 置顶：未置顶时悬停或键盘聚焦才显示；已置顶时常显实心图钉，再点取消置顶 */}
        <button
          type="button"
          data-folder-pin-top
          data-pinned={folder.pinned ? 'true' : undefined}
          aria-pressed={Boolean(folder.pinned)}
          onClick={() => onToggleFolderPin(folder.path)}
          className={`icon-btn h-7 w-6 rounded-lg transition-opacity enabled:hover:text-accent ${folder.pinned ? 'text-accent' : 'text-fg-faint opacity-0 focus-visible:opacity-100 group-hover:opacity-100'}`}
          title={folder.pinned ? t('取消置顶 {name}', { name }) : t('置顶 {name}', { name })}
          aria-label={folder.pinned ? t('取消置顶 {name}', { name }) : t('置顶 {name}', { name })}
        >
          <Pin size={14} className={folder.pinned ? 'fill-current' : undefined} />
        </button>

        {ctx.onOpenProjectScripts && hasProjectScripts && (
          <button
            type="button"
            onClick={() => ctx.onOpenProjectScripts?.(folder.path)}
            className="icon-btn h-7 w-6 rounded-lg opacity-0 transition-opacity focus-visible:opacity-100 group-hover:opacity-100 enabled:hover:text-accent"
            title={t('项目脚本')}
            aria-label={t('项目脚本')}
          >
            <SquareTerminal size={14} aria-hidden="true" />
          </button>
        )}

        {/* 目录树：悬停或键盘聚焦时显示，点击在主区域打开该文件夹的目录树 */}
        {onOpenFolderTree && (
          <button
            type="button"
            data-folder-open-tree
            onClick={() => onOpenFolderTree(folder.path)}
            className="icon-btn h-7 w-6 rounded-lg text-fg-faint opacity-0 transition-opacity focus-visible:opacity-100 group-hover:opacity-100 enabled:hover:text-accent"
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
          className="icon-btn h-7 w-6 rounded-lg text-fg-faint enabled:hover:text-accent"
          title={t('在 {name} 中新建任务', { name })}
          aria-label={t('在 {name} 中新建任务', { name })}
          aria-haspopup="menu"
          aria-expanded={menu?.kind === 'new' && menu.folderPath === folder.path}
        >
          <Plus size={14} />
        </button>
      </div>

      {/* 项目正在监听的 localhost 端口：紧贴文件夹行下方展示，折叠文件夹时也能直接点开 */}
      {folderPorts.length > 0 && (
        <div data-folder-ports className="flex flex-wrap items-center gap-1 px-2.5 pb-1 pt-0.5 text-2xs text-fg-faint">
          <Globe size={11} className="shrink-0 text-accent/80" aria-hidden="true" />
          <span className="shrink-0">{t('本地服务')}</span>
          {folderPorts.map(([port, owners]) => (
            <button
              key={port}
              type="button"
              data-folder-port={port}
              disabled={!onOpenUrl}
              onClick={() => onOpenUrl?.(localUrl(port))}
              title={t('在浏览器中打开 {url}（{tasks}）', { url: localUrl(port), tasks: owners.join('、') })}
              className="shrink-0 rounded bg-muted px-1.5 py-px font-mono tabular-nums text-fg-subtle transition-colors enabled:cursor-pointer enabled:hover:bg-accent/15 enabled:hover:text-accent"
            >:{port}</button>
          ))}
        </div>
      )}

      {/* 二级：该文件夹里的任务 */}
      {folder.isExpanded && (
        <div className="folder-card-tasks relative mt-2.5 space-y-2 pl-1.5">
          {gitBranches[key] != null && gitChanges[key] !== undefined && (() => {
            const change = gitChanges[key];
            const showLineStats = change.insertions !== undefined && change.deletions !== undefined
              && (change.count > 0 || change.insertions > 0 || change.deletions > 0);
            const statsTitle = showLineStats
              ? t('{count} 个修改文件，新增 {added} 行，删除 {deleted} 行', { count: change.count, added: change.insertions!, deleted: change.deletions! })
              : t('{count} 个修改文件', { count: change.count });
            return (
              <div data-folder-git-changes title={statsTitle} className="folder-git-row flex h-7 min-w-0 items-center gap-2 rounded-lg px-2 text-xs text-fg-subtle">
                <FileDiff size={13} className="shrink-0 text-accent/80" aria-hidden="true" />
                <span className="truncate">{t('修改文件')}</span>
                <span className="ml-auto flex shrink-0 items-center gap-1.5 font-mono text-2xs tabular-nums">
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

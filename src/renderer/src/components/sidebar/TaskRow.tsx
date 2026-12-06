import { GitBranch, X } from 'lucide-react';
import { TaskSession } from '../../types';
import { TASK_STATUS_META, isTaskAlive } from '../../taskStatus';
import { summaryFormatOf, formatClock } from '../../taskSummary';
import { BrandIcon } from '../BrandIcon';
import { t } from '../../i18n';
import { LARGE_FOLDER_TASKS } from '../../sidebarModel';
import { formatBusy, formatCost, formatDiff, localUrl } from '../../taskMeta';
import type { SidebarTreeContext } from './treeContext';

interface TaskRowProps {
  task: TaskSession;
  /** 所属文件夹的 folderKey */
  folderId: string;
  folderTasks: TaskSession[];
  ctx: SidebarTreeContext;
}

/** 文件夹里的一个任务行：标题、状态、账号与序号，第二行是最近一条用户消息；支持重命名、拖拽排序、右键菜单与中键关闭 */
export function TaskRow({ task, folderId, folderTasks, ctx }: TaskRowProps) {
  const key = folderId;
  const { isDashboardActive, activeTaskId, unreadTaskIds, summaries, worktreeStats, ports, onOpenUrl, taskModels, taskOrder, cliOf, accountOf, setMenu, menuTriggerRef, onSelectTask, onCloseTask, onRenameTask, onReorderTask } = ctx;
  const { editing, setEditing, finishRename, taskButtons } = ctx.rename;
  const { draggedTask, setDraggedTask, taskDropTargetId, setTaskDropTargetId } = ctx.drag;
  const isActive = !isDashboardActive && task.id === activeTaskId;
  const isRunning = task.status === 'running';
  const statusMeta = TASK_STATUS_META[task.status];
  const isUnread = !isActive && Boolean(unreadTaskIds?.has(task.id));
  const cli = cliOf(task);
  const account = accountOf(task);
  // 第二行：最近一条用户消息；还没有消息时显示「新会话 · 时间」；尚未读到时占位，避免读到后行高跳动
  const hasSummaryFormat = Boolean(summaryFormatOf(task.groupId, cli));
  const { model, effort } = taskModels[task.id] ?? {};
  // 有摘要或有模型名时显示第二行，模型名在第二行右侧
  const hasSummary = hasSummaryFormat || Boolean(model);
  const summary = summaries[task.id];
  const summaryLine = !hasSummaryFormat ? '' : summary ? (summary.text ?? t('新会话 · {time}', { time: formatClock(task.createdAt) })) : '\u00a0';
  // 第三行：工作树分支与改动量、监听端口、运行耗时与估算花费，任何一项都没有时不显示
  const diff = task.worktree ? formatDiff(worktreeStats[task.id]) : null;
  const branchShort = task.worktree ? task.worktree.branch.replace(/^oneai\//, '') : '';
  const taskPorts = ports[task.id] ?? [];
  const visiblePorts = taskPorts.slice(0, 2);
  const hiddenPorts = taskPorts.slice(2);
  const busy = formatBusy(task.busyMs);
  const cost = formatCost(summary?.costUsd);
  const usage = [busy, cost].filter(Boolean).join(' · ');
  const hasMeta = Boolean(task.worktree || taskPorts.length || usage);
  const dropEdge = taskDropTargetId === task.id && draggedTask
    ? (folderTasks.findIndex((t) => t.id === draggedTask.id) < folderTasks.findIndex((t) => t.id === task.id) ? 'after' : 'before')
    : null;

  if (editing?.id === task.id) {
    return (
      <div
        key={task.id}
        data-task-id={task.id}
        className={`relative flex items-center rounded-md bg-selected/60 text-ui ${isRunning ? 'task-neon-running' : ''}`}
      >
        {isRunning && <span className="task-neon-ring task-neon-ring-connected" aria-hidden="true" data-task-neon="running" />}
        {isActive && !isRunning && <span className="absolute inset-y-1.5 left-0 w-0.5 rounded-full bg-accent" aria-hidden="true" />}
        {/* 与普通行同样是「图标块 + 两行文字」，重命名时行高不变 */}
        <div className={`flex min-w-0 flex-1 items-center gap-2.5 pl-1.5 pr-2 ${hasSummary || hasMeta ? 'min-h-[3rem] py-1.5' : 'h-10'}`}>
          <span className="task-icon-tile" aria-hidden="true"><BrandIcon icon={cli?.icon ?? task.groupId} size={16} /></span>
          <div className={`flex min-w-0 flex-1 flex-col justify-center ${hasSummary ? 'gap-0.5' : ''}`}>
          <div className="flex w-full min-w-0 items-center">
            <input
              autoFocus
              value={editing.draft}
              aria-label={t('重命名 {title}', { title: task.title })}
              onFocus={(e) => e.currentTarget.select()}
              onChange={(e) => setEditing({ id: task.id, draft: e.target.value })}
              onBlur={() => finishRename(true, false)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') finishRename(true, true);
                else if (e.key === 'Escape') { e.stopPropagation(); finishRename(false, true); }
              }}
              className="h-5 min-w-0 flex-1 rounded border border-accent bg-canvas px-1.5 py-0 text-ui font-normal leading-none text-fg outline-none select-text"
            />
          </div>
          {hasSummary && (
            <span className="flex w-full min-w-0 items-center gap-2 text-xs font-normal text-fg-faint opacity-50">
              <span data-task-summary className="min-w-0 flex-1 truncate">{summaryLine}</span>
              {model && <span data-task-model className="max-w-[45%] min-w-0 shrink truncate font-mono text-2xs">{model}</span>}
            </span>
          )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      key={task.id}
      data-task-id={task.id}
      // 一个文件夹里任务很多时，屏幕外的行跳过布局与绘制（行高由浏览器记住）；任务少时保持原样，行高始终精确
      style={folderTasks.length > LARGE_FOLDER_TASKS ? { contentVisibility: 'auto', containIntrinsicSize: 'auto 40px' } : undefined}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        menuTriggerRef.current = taskButtons.current.get(task.id) ?? null;
        setMenu({ x: e.clientX, y: e.clientY, kind: 'task', taskId: task.id });
      }}
      // 鼠标中键关闭任务；按下时阻止默认行为，避免出现自动滚动光标
      onMouseDown={(e) => { if (e.button === 1) e.preventDefault(); }}
      onAuxClick={(e) => { if (e.button === 1) onCloseTask(task.id, e); }}
      draggable={Boolean(onReorderTask)}
      onDragStart={(e) => {
        e.stopPropagation();
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', task.id);
        setDraggedTask({ id: task.id, folder: key });
      }}
      onDragEnd={() => { setDraggedTask(null); setTaskDropTargetId(null); }}
      onDragOver={(e) => {
        if (!draggedTask || draggedTask.id === task.id) return;
        e.preventDefault();
        e.stopPropagation();
        if (draggedTask.folder !== key) {
          e.dataTransfer.dropEffect = 'none';
          return;
        }
        e.dataTransfer.dropEffect = 'move';
        setTaskDropTargetId(task.id);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setTaskDropTargetId((current) => (current === task.id ? null : current));
      }}
      onDrop={(e) => {
        if (!draggedTask || draggedTask.folder !== key) return;
        e.preventDefault();
        e.stopPropagation();
        onReorderTask?.(draggedTask.id, task.id);
        setDraggedTask(null);
        setTaskDropTargetId(null);
      }}
      data-hud-active={isActive ? 'true' : undefined}
      data-task-status={task.status}
      className={`sidebar-task-row hud-item group/task relative flex items-center rounded-lg text-ui transition-all duration-150 ${
        isActive
          ? 'bg-selected font-medium text-fg'
          : isUnread
            ? 'font-medium text-fg hover:bg-hover/80'
            : 'text-fg-subtle hover:bg-hover/80 hover:text-fg'
      } ${isRunning ? 'task-neon-running' : ''} ${draggedTask?.id === task.id ? 'opacity-50' : draggedTask && draggedTask.folder !== key ? 'opacity-45' : ''} ${
        dropEdge === 'before' ? 'shadow-[inset_0_2px_0_rgb(var(--color-accent))]' : dropEdge === 'after' ? 'shadow-[inset_0_-2px_0_rgb(var(--color-accent))]' : ''
      }`}
    >
      {isRunning && <span className="task-neon-ring task-neon-ring-connected" aria-hidden="true" data-task-neon="running" />}
      {/* 选中态参照 macOS 侧栏：整行圆角填色，不加竖条、描边或角标；第三行与主按钮平级，避免按钮内嵌套可点击端口 */}
      <div className={`flex min-w-0 flex-1 flex-col justify-center rounded-lg pl-1.5 pr-1 ${hasSummary || hasMeta ? 'min-h-[3rem] gap-0.5 py-1.5' : 'h-10'}`}>
      <button
        type="button"
        data-keep-focus
        ref={(node) => { if (node) taskButtons.current.set(task.id, node); else taskButtons.current.delete(task.id); }}
        onClick={() => onSelectTask(task.id)}
        onBlur={(e) => { delete e.currentTarget.dataset.renameFocused; }}
        onDoubleClick={() => onRenameTask && setEditing({ id: task.id, draft: task.title })}
        onKeyDown={(e) => {
          delete e.currentTarget.dataset.renameFocused;
          if (e.key === 'F2' && onRenameTask) setEditing({ id: task.id, draft: task.title });
          if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown') && onReorderTask) {
            e.preventDefault();
            const index = folderTasks.findIndex((item) => item.id === task.id);
            const neighbor = folderTasks[index + (e.key === 'ArrowUp' ? -1 : 1)];
            if (neighbor) onReorderTask(task.id, neighbor.id);
          }
        }}
        aria-current={isActive ? 'true' : undefined}
        title={`${task.title}${task.errorMessage ? ` -- ${t('启动失败：{reason}', { reason: task.errorMessage })}` : ''}${onRenameTask ? t('（双击或按 F2 重命名）') : ''}`}
        className="flex w-full min-w-0 items-center gap-2.5 text-left"
      >
        <span className="task-icon-tile" aria-hidden="true"><BrandIcon icon={cli?.icon ?? task.groupId} size={16} /></span>
        <span className={`flex min-w-0 flex-1 flex-col justify-center ${hasSummary ? 'gap-0.5' : ''}`}>
        <div className="flex w-full min-w-0 items-center gap-2">
        <span className="truncate">{task.title}</span>
        <span className="sr-only">{t('，')}{cli?.name ?? task.groupId}</span>
        {/* 任务状态：圆点 + 文字，紧跟在标题后 */}
        <span className={`flex shrink-0 items-center gap-1 text-2xs font-normal ${task.status === 'error' ? 'text-danger' : 'text-fg-faint'}`} title={statusMeta.hint}>
          <span className={`sidebar-status-dot h-1.5 w-1.5 shrink-0 rounded-full ${statusMeta.dot}`} aria-hidden="true" />
          {statusMeta.label}
        </span>
        <span className="ml-auto flex shrink-0 items-center gap-1.5 pl-1">
          {task.accountId && (
            <span
              className={`${isUnread || task.status === 'error' ? 'max-w-[4.5rem]' : 'max-w-[5.5rem]'} truncate rounded-md px-1 text-2xs font-normal ${account ? 'bg-muted text-fg-subtle' : 'bg-danger/10 text-danger'}`}
              title={account ? t('账号：{name}', { name: account.name }) : t('该任务使用的账号配置已被删除')}
            >{account?.name ?? t('账号已删除')}</span>
          )}
          {isUnread && (
            <span className="rounded-full bg-accent/15 px-1.5 text-2xs font-medium text-accent" title={t('后台有新结果，点击查看')}>
              {t('待查看')}
            </span>
          )}
          {(taskOrder.get(task.id) ?? 99) <= 9 && (
            <span className="sidebar-order-key font-mono text-2xs font-normal text-fg-faint" title={t('Ctrl+{n} 切换到此任务', { n: taskOrder.get(task.id) ?? '' })} aria-hidden="true">{taskOrder.get(task.id)}</span>
          )}
        </span>
        </div>
        {hasSummary && (
          <span className="flex w-full min-w-0 items-center gap-2 text-xs font-normal text-fg-faint">
            <span data-task-summary className="min-w-0 flex-1 truncate" title={summaryLine.trim() ? summaryLine : undefined}>{summaryLine}</span>
            {model && (
              <span data-task-model className={`sidebar-model-tag flex min-w-0 shrink items-center gap-0.5 font-mono text-2xs text-fg-subtle ${effort ? 'max-w-[clamp(55%,4.75rem,80%)]' : 'max-w-[45%]'}`}
                title={effort ? t('{model} · 推理思考等级: {effort}', { model, effort }) : t('当前模型：{model}', { model })}>
                <span className="min-w-0 truncate">{model}</span>
                {effort && <span className="max-w-[65%] shrink-0 truncate text-fg-faint">· {effort}</span>}
              </span>
            )}
          </span>
        )}
        </span>
      </button>
      {hasMeta && (
        <div
          data-task-meta
          onClick={() => onSelectTask(task.id)}
          className="flex w-full min-w-0 cursor-pointer items-center gap-1.5 overflow-hidden pl-[2.375rem] text-2xs font-normal text-fg-faint"
        >
          {task.worktree && (
            <span
              data-task-diff
              className="flex min-w-0 flex-1 items-center gap-1 overflow-hidden tabular-nums"
              title={t('独立工作树：分支 {branch}，基于 {base}', { branch: task.worktree.branch, base: task.worktree.base })}
            >
              <GitBranch size={11} className="shrink-0 text-violet" aria-hidden="true" />
              <span data-task-branch className="min-w-0 truncate font-mono text-violet">{branchShort}</span>
              {diff && (
                <span className="shrink-0">
                  <span className="text-success">{diff.lines.split(' ')[0]}</span>{' '}
                  <span className="text-danger">{diff.lines.split(' ')[1]}</span>
                  {' · '}{t('{n} 文件', { n: diff.files })}
                </span>
              )}
            </span>
          )}
          {visiblePorts.map((port) => (
            <button
              key={port}
              type="button"
              data-task-port={port}
              disabled={!onOpenUrl}
              onClick={(e) => { e.stopPropagation(); onOpenUrl?.(localUrl(port)); }}
              className="shrink-0 rounded bg-muted px-1 font-mono tabular-nums text-fg-subtle transition-colors enabled:cursor-pointer enabled:hover:bg-accent/15 enabled:hover:text-accent"
              title={t('在浏览器中打开 {url}', { url: localUrl(port) })}
            >:{port}</button>
          ))}
          {hiddenPorts.length > 0 && (
            <span
              data-task-port-more
              className="shrink-0 rounded bg-muted px-1 font-mono tabular-nums text-fg-faint"
              title={hiddenPorts.map((port) => localUrl(port)).join(', ')}
            >+{hiddenPorts.length}</span>
          )}
          {usage && (
            <span
              data-task-usage
              className="ml-auto shrink-0 tabular-nums"
              title={cost ? t('运行 {time}，按公开 API 价格估算花费 {cost}', { time: busy || t('不足 1 分钟'), cost }) : t('Agent 累计运行 {time}', { time: busy })}
            >{usage}</span>
          )}
        </div>
      )}
      </div>

      {/* 关闭任务按钮：当前任务常显，其余在悬停或聚焦时出现，平常不占用标题与摘要宽度 */}
      <button
        type="button"
        onClick={(e) => onCloseTask(task.id, e)}
        className={`icon-btn h-6 text-fg-faint transition-opacity enabled:hover:text-danger ${hasSummary || hasMeta ? 'self-start mt-1.5' : ''} ${
          isActive
            ? 'mr-1 w-6 opacity-100'
            : 'mr-0 w-0 overflow-hidden opacity-0 pointer-events-none group-hover/task:mr-1 group-hover/task:w-6 group-hover/task:opacity-100 group-hover/task:pointer-events-auto group-focus-within/task:mr-1 group-focus-within/task:w-6 group-focus-within/task:opacity-100 group-focus-within/task:pointer-events-auto'
        }`}
        title={isTaskAlive(task.status) ? t('关闭并终止此终端') : t('移除此终端任务')}
        aria-label={t('关闭 {title}', { title: task.title })}
      >
        <X size={13} />
      </button>
    </div>
  );
}

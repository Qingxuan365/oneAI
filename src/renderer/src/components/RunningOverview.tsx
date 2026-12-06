import React, { memo, useEffect, useRef } from 'react';
import { ArrowLeft, Folder, MonitorPlay } from 'lucide-react';
import type { CliDef, TaskSession } from '../types';
import { BrandIcon } from './BrandIcon';
import { BranchBadge } from './sidebar/BranchBadge';
import { TASK_STATUS_META } from '../taskStatus';
import { folderKey, folderName, taskFolder } from '../workspaceState';
import type { RunningSnapshots } from '../hooks/useRunningOverview';
import { t } from '../i18n';
import type { TaskModel } from '../taskModel';

interface RunningOverviewProps {
  tasks: TaskSession[];
  cliOf: (task: TaskSession) => CliDef | undefined;
  snapshots: RunningSnapshots;
  activeTaskId: string | null;
  unreadTaskIds?: ReadonlySet<string>;
  gitBranches?: Readonly<Record<string, string | null | undefined>>;
  taskModels?: Record<string, TaskModel>;
  summaries?: Record<string, { text: string | null } | undefined>;
  onSelectTask: (taskId: string) => void;
  onClose: () => void;
}

interface CardProps {
  task: TaskSession;
  cli?: CliDef;
  lines: string[] | null | undefined;
  isActive: boolean;
  isUnread: boolean;
  branch?: string | null;
  model?: string;
  effort?: string;
  summary?: string | null;
  onSelectTask: (taskId: string) => void;
}

/** 单个运行中任务：标题与状态、项目与分支、终端屏幕快照、最近消息与模型；点击进入该任务的终端 */
const RunningCard = memo(function RunningCard({ task, cli, lines, isActive, isUnread, branch, model, effort, summary, onSelectTask }: CardProps) {
  const meta = TASK_STATUS_META[task.status];
  const folder = taskFolder(task);
  return (
    <button
      type="button"
      data-running-card={task.id}
      data-current={isActive ? 'true' : undefined}
      onClick={() => onSelectTask(task.id)}
      title={t('进入「{name}」的终端', { name: task.title })}
      className="running-card group flex min-w-0 flex-col text-left"
    >
      <span className="flex w-full min-w-0 items-center gap-2.5 px-3.5 pb-2.5 pt-3">
        <span className="task-icon-tile" aria-hidden="true"><BrandIcon icon={cli?.icon ?? task.groupId} size={16} /></span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex min-w-0 items-center gap-2">
            <span className="min-w-0 truncate text-ui font-semibold text-fg">{task.title}</span>
            {isUnread && <span className="shrink-0 rounded-full bg-accent/15 px-1.5 text-footnote font-medium text-accent">{t('待查看')}</span>}
          </span>
          <span className="flex min-w-0 items-center gap-1.5 text-2xs text-fg-faint">
            <Folder size={11} className="shrink-0" aria-hidden="true" />
            <span className="min-w-0 truncate" title={folder}>{folderName(folder)}</span>
            <BranchBadge branch={branch} />
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-1.5 self-start pt-0.5 text-2xs text-fg-subtle" title={meta.hint}>
          <span className={`h-2 w-2 shrink-0 rounded-full ${meta.dot}`} aria-hidden="true" />
          {meta.label}
        </span>
      </span>

      {/* 终端屏幕快照：等宽小字、保留空白，顶部渐隐；从未打开过的终端还没有画面 */}
      <span data-running-snapshot className="running-card-screen mx-2.5 min-h-0 flex-1 self-stretch overflow-hidden rounded-lg px-3 py-2.5">
        {lines && lines.length > 0
          ? <span className="block whitespace-pre font-mono text-footnote leading-[1.5] text-fg-muted">{lines.join('\n')}</span>
          : <span className="flex flex-1 items-center justify-center text-2xs text-fg-faint">{lines ? t('终端暂无输出') : t('该终端还没打开过，进入后显示画面')}</span>}
      </span>

      <span className="flex w-full min-w-0 items-center gap-3 px-3.5 pb-2.5 pt-2 text-2xs text-fg-faint">
        <span className="min-w-0 flex-1 truncate">{summary || t('暂无消息')}</span>
        {model && (
          <span
            data-running-model
            className={`flex min-w-0 shrink items-center gap-1 font-mono text-fg-subtle ${effort ? 'max-w-[55%]' : 'max-w-[40%]'}`}
            title={effort ? t('{model} · 推理思考等级: {effort}', { model, effort }) : t('当前模型：{model}', { model })}
          >
            <span className="min-w-0 truncate">{model}</span>
            {effort && <span data-running-effort className="max-w-[45%] shrink-0 truncate text-fg-faint">· {effort}</span>}
          </span>
        )}
        <span className="running-card-enter shrink-0 text-accent" aria-hidden="true">{t('进入')} ↵</span>
      </span>
    </button>
  );
});

/** 「运行中」总览：一行两张卡片列出所有存活的任务终端，点击卡片进入对应终端，Esc 返回 */
export const RunningOverview: React.FC<RunningOverviewProps> = ({
  tasks, cliOf, snapshots, activeTaskId, unreadTaskIds, gitBranches, taskModels, summaries, onSelectTask, onClose,
}) => {
  const rootRef = useRef<HTMLDivElement>(null);

  // 打开时把焦点移到总览，避免键盘输入落进下层被盖住的终端
  useEffect(() => {
    rootRef.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault();
      onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      ref={rootRef}
      tabIndex={-1}
      data-running-overview
      role="region"
      aria-label={t('运行中')}
      className="running-overview absolute inset-0 z-30 flex min-h-0 flex-col outline-none"
    >
      <div className="flex shrink-0 items-center gap-3 px-6 pb-2 pt-5">
        <MonitorPlay size={18} className="shrink-0 text-accent" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h2 className="text-[15px] font-semibold text-fg">{t('运行中')}</h2>
            <span className="rounded-full bg-muted px-2 text-2xs tabular-nums text-fg-subtle">{t('{n} 个终端', { n: tasks.length })}</span>
          </div>
          <p className="mt-0.5 truncate text-2xs text-fg-faint">{t('点击卡片进入对应终端；所有终端在后台保持运行')}</p>
        </div>
        <button type="button" data-running-close onClick={onClose} className="btn-secondary flex shrink-0 items-center gap-1.5 text-2xs">
          <ArrowLeft size={13} aria-hidden="true" />
          {t('返回终端')}
          <kbd className="rounded bg-muted px-1 font-mono text-footnote text-fg-faint">Esc</kbd>
        </button>
      </div>

      {tasks.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 text-fg-faint">
          <MonitorPlay size={28} aria-hidden="true" />
          <p className="text-ui">{t('当前没有运行中的终端')}</p>
        </div>
      ) : (
        <div data-running-grid className="grid min-h-0 flex-1 auto-rows-[17.5rem] grid-cols-2 content-start gap-4 overflow-y-auto px-6 pb-6 pt-1">
          {tasks.map((task) => (
            <RunningCard
              key={task.id}
              task={task}
              cli={cliOf(task)}
              lines={snapshots[task.id]}
              isActive={task.id === activeTaskId}
              isUnread={unreadTaskIds?.has(task.id) ?? false}
              branch={gitBranches?.[folderKey(taskFolder(task))]}
              model={taskModels?.[task.id]?.model}
              effort={taskModels?.[task.id]?.effort}
              summary={summaries?.[task.id]?.text}
              onSelectTask={onSelectTask}
            />
          ))}
        </div>
      )}
    </div>
  );
};

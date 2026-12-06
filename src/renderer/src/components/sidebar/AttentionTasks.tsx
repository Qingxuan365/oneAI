import { useEffect, useState } from 'react';
import { BellDot } from 'lucide-react';
import type { CliDef, TaskSession } from '../../types';
import { TASK_STATUS_META } from '../../taskStatus';
import { folderName, taskFolder } from '../../workspaceState';
import { formatWaitDuration } from '../../taskMeta';
import { BrandIcon } from '../BrandIcon';
import { t } from '../../i18n';

const MAX_ROWS = 6;
const WAIT_TICK_MS = 30_000;

interface AttentionTasksProps {
  tasks: TaskSession[];
  unreadTaskIds?: ReadonlySet<string>;
  waitingSince?: Readonly<Record<string, number>>;
  cliOf: (task: TaskSession) => CliDef | undefined;
  onSelectTask: (taskId: string) => void;
}

/** 侧栏顶部「待我处理」：跨文件夹汇总需要你回应的任务，按等待时长排序，点击切过去；没有时不显示 */
export function AttentionTasks({ tasks, unreadTaskIds, waitingSince, cliOf, onSelectTask }: AttentionTasksProps) {
  const [expanded, setExpanded] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const hasTimestamps = Boolean(waitingSince && tasks.some((task) => waitingSince[task.id] !== undefined));

  useEffect(() => {
    if (tasks.length <= MAX_ROWS && expanded) setExpanded(false);
  }, [tasks.length, expanded]);

  useEffect(() => {
    if (!hasTimestamps) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), WAIT_TICK_MS);
    return () => window.clearInterval(timer);
  }, [hasTimestamps]);

  if (tasks.length === 0) return null;
  const shown = expanded ? tasks : tasks.slice(0, MAX_ROWS);
  const hiddenCount = tasks.length - shown.length;
  return (
    <div data-attention-section className="pb-2">
      <div className="sidebar-section-head">
        <BellDot size={13} className="shrink-0 text-warning" aria-hidden="true" />
        <span className="min-w-0 truncate">{t('待我处理')}<span className="ml-1.5 font-normal tabular-nums">{tasks.length}</span></span>
        <span className="sidebar-section-rule" aria-hidden="true" />
      </div>
      <div className="sidebar-attention-box space-y-0.5">
        {shown.map((task) => {
          const cli = cliOf(task);
          const unread = unreadTaskIds?.has(task.id) ?? false;
          const meta = TASK_STATUS_META[task.status];
          const reason = unread ? t('待查看') : meta.label;
          const since = waitingSince?.[task.id];
          const waitText = since !== undefined ? formatWaitDuration(Math.max(0, now - since)) : '';
          return (
            <button
              key={task.id}
              type="button"
              data-attention-task={task.id}
              onClick={() => onSelectTask(task.id)}
              title={t('{title} · {folder} · {reason}', { title: task.title, folder: folderName(taskFolder(task)), reason })}
              className="flex h-7 w-full items-center gap-2 rounded-lg pl-2.5 pr-2 text-left text-ui text-fg-muted transition-colors hover:bg-hover/80 hover:text-fg"
            >
              <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${unread ? 'bg-accent' : meta.dot}`} aria-hidden="true" />
              {cli && <BrandIcon icon={cli.icon} size={13} />}
              <span className="min-w-0 flex-1 truncate text-fg">{task.title}</span>
              <span className="max-w-[36%] shrink-0 truncate text-2xs text-fg-subtle">{folderName(taskFolder(task))}</span>
              {waitText && <span data-attention-wait className="shrink-0 font-mono text-2xs tabular-nums text-fg-faint">{waitText}</span>}
            </button>
          );
        })}
        {tasks.length > MAX_ROWS && (
          <button
            type="button"
            data-attention-toggle
            onClick={() => setExpanded((prev) => !prev)}
            className="w-full rounded-md px-2.5 py-0.5 text-left text-2xs text-fg-faint transition-colors hover:bg-hover/70 hover:text-fg-muted"
          >
            {hiddenCount > 0 ? t('展开其余 {n} 个任务', { n: hiddenCount }) : t('收起')}
          </button>
        )}
      </div>
    </div>
  );
}

import { Cpu, Terminal } from 'lucide-react';
import { BrandIcon } from '../BrandIcon';
import type { TaskSession } from '../../types';
import { TASK_STATUS_META } from '../../taskStatus';
import { folderName } from '../../workspaceState';
import { cardClass } from './shared';
import { t } from '../../i18n';

interface DashboardTasksProps {
  tasks: TaskSession[];
  onSelectTask: (taskId: string) => void;
}

export function DashboardTasks({ tasks, onSelectTask }: DashboardTasksProps) {
  if (tasks.length === 0) return null;
  return (
    <section aria-label={t('当前工作区任务')} data-dashboard-tasks className={cardClass}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Cpu size={14} className="text-accent" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-fg">{t('当前工作区任务')}</h2>
          <span className="rounded-full bg-muted px-1.5 text-2xs tabular-nums text-fg-subtle">{tasks.length}</span>
        </div>
        <span className="text-2xs text-fg-faint">{t('后台保持运行，点击任务立即切回终端')}</span>
      </div>
      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {tasks.map((task) => {
          const meta = TASK_STATUS_META[task.status];
          return (
            <button
              key={task.id}
              type="button"
              data-dashboard-task={task.id}
              onClick={() => onSelectTask(task.id)}
              className="flex items-center gap-2.5 rounded-lg border border-line bg-canvas/45 px-3 py-2 text-left transition-colors hover:border-accent/60 hover:bg-hover/60"
            >
              <BrandIcon icon={task.groupId} size={15} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-medium text-fg">{task.title}</span>
                <span className="block truncate text-2xs text-fg-faint">{folderName(task.cwd)}</span>
              </span>
              <span className="flex shrink-0 items-center gap-1 text-2xs text-fg-subtle">
                <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} aria-hidden="true" />
                <span>{meta.label}</span>
              </span>
              <Terminal size={12} className="shrink-0 text-fg-faint" aria-hidden="true" />
            </button>
          );
        })}
      </div>
    </section>
  );
}

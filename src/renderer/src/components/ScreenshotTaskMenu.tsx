import { useEffect, useRef } from 'react';
import { BrandIcon } from './BrandIcon';
import { TASK_STATUS_META } from '../taskStatus';
import type { ScreenshotSendGroup } from '../screenshotTargets';
import { t } from '../i18n';

interface Props {
  groups: ScreenshotSendGroup[];
  /** 键盘高亮的项在全部任务里的序号 */
  activeIndex: number;
  placement: 'below' | 'above';
  onHover: (index: number) => void;
  onPick: (taskId: string) => void;
}

/** 截图工具条「发送到其他任务」的下拉菜单：按文件夹分组列出仍在运行的任务 */
export function ScreenshotTaskMenu({ groups, activeIndex, placement, onHover, onPick }: Props) {
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${activeIndex}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex]);

  let index = 0;
  return (
    <div
      ref={listRef}
      role="menu"
      aria-label={t('发送到其他任务')}
      data-screenshot-task-menu
      className={`glass-popover absolute right-0 z-10 max-h-72 w-64 overflow-y-auto rounded-popover border border-line-strong/80 p-1 ${placement === 'below' ? 'top-full mt-1' : 'bottom-full mb-1'}`}
    >
      {groups.map((group) => (
        <div key={group.folder} role="group" aria-label={group.name}>
          <div className="sidebar-section-head truncate px-2 pb-0.5 pt-1.5" title={group.folder}>{group.name}</div>
          {group.tasks.map((task) => {
            const current = index++;
            const meta = TASK_STATUS_META[task.status];
            return (
              <button
                key={task.id}
                type="button"
                role="menuitem"
                data-index={current}
                data-screenshot-task-target={task.id}
                onMouseEnter={() => onHover(current)}
                onClick={() => onPick(task.id)}
                className={`flex h-8 w-full items-center gap-2 rounded-lg px-2 text-left text-2xs transition-colors ${current === activeIndex ? 'bg-selected text-fg' : 'text-fg-muted'}`}
              >
                <BrandIcon icon={task.icon} size={14} />
                <span className="min-w-0 flex-1 truncate">{task.title}</span>
                <span className="flex shrink-0 items-center gap-1 text-footnote text-fg-subtle">
                  <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} aria-hidden="true" />
                  {meta.label}
                </span>
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}

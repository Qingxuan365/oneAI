import React from 'react';
import { BedDouble, Moon, Sun } from 'lucide-react';
import type { WorkScheduleGreetings } from '../types';
import { useGreetingSlot } from '../hooks/useGreetingSlot';
import { defaultGreetingText } from '../workGreeting';

interface HomeGreetingProps {
  clockOffsetHours?: number;
  workStartTime?: string;
  workEndTime?: string;
  /** 各时段自定义提示语，空串使用默认提示语 */
  greetingMessages?: Partial<WorkScheduleGreetings>;
}

/** 侧栏品牌区里按工作时段切换的提示语；每分钟检查一次，只在跨时段时重绘 */
export const HomeGreeting: React.FC<HomeGreetingProps> = ({ clockOffsetHours = 0, workStartTime, workEndTime, greetingMessages }) => {
  const slot = useGreetingSlot(clockOffsetHours, workStartTime, workEndTime);
  const text = greetingMessages?.[slot.slot]?.trim() || defaultGreetingText(slot.slot);
  const Icon = slot.icon === 'day' ? Sun : slot.icon === 'evening' ? Moon : BedDouble;
  const iconTone = slot.icon === 'day' ? 'text-warning' : slot.icon === 'evening' ? 'text-fg-muted' : 'text-accent';
  return (
    <p className="flex min-w-0 items-center justify-center gap-1.5 text-xs text-fg-subtle" aria-live="polite">
      <Icon size={13} className={`shrink-0 ${iconTone}`} aria-hidden="true" />
      <span data-home-greeting className="min-w-0 truncate">{text}</span>
    </p>
  );
};

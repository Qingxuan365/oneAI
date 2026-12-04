import { useEffect, useState } from 'react';
import { resolveGreetingSlot } from '../workGreeting';

/** 左上角问候语所处的时段：每分钟检查一次，只在跨时段时更新，避免整个侧栏无谓重渲染 */
export function useGreetingSlot(clockOffsetHours: number, workStartTime?: string, workEndTime?: string) {
  const [greetingSlot, setGreetingSlot] = useState(() => resolveGreetingSlot(clockOffsetHours, workStartTime, workEndTime));

  useEffect(() => {
    const sync = () => {
      const next = resolveGreetingSlot(clockOffsetHours, workStartTime, workEndTime);
      setGreetingSlot((prev) => (prev.slot === next.slot && prev.icon === next.icon ? prev : next));
    };
    sync();
    const timer = window.setInterval(sync, 60_000);
    return () => window.clearInterval(timer);
  }, [clockOffsetHours, workStartTime, workEndTime]);
  return greetingSlot;
}

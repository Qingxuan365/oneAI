import { useEffect, useState } from 'react';
import { resolveGreetingSlot } from '../workGreeting';

/** 左上角问候语所处的时段：每分钟检查一次，只在跨时段时更新，避免整个侧栏无谓重渲染 */
export function useGreetingSlot(workStartTime?: string, workEndTime?: string) {
  const [greetingSlot, setGreetingSlot] = useState(() => resolveGreetingSlot(workStartTime, workEndTime));

  useEffect(() => {
    const sync = () => {
      const next = resolveGreetingSlot(workStartTime, workEndTime);
      setGreetingSlot((prev) => (prev.slot === next.slot && prev.icon === next.icon ? prev : next));
    };
    sync();
    const timer = window.setInterval(sync, 60_000);
    return () => window.clearInterval(timer);
  }, [workStartTime, workEndTime]);
  return greetingSlot;
}

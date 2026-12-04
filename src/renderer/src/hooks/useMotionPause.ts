import { useEffect } from 'react';
import { msUntilIdle, shouldPauseMotion } from '../motionPause';

const INPUT_EVENTS = ['pointerdown', 'pointermove', 'keydown', 'wheel'] as const;

/**
 * 无人观看时暂停装饰性循环动画：在 <html> 上维护 data-motion-paused，CSS 与星云画布据此切到静态画面。
 * 键鼠事件只记录时间；进入空闲用一个按需重设的定时器判断，不轮询。
 */
export function useMotionPause() {
  useEffect(() => {
    const root = document.documentElement;
    let lastInputAt = Date.now();
    let timer = 0;

    const sync = () => {
      window.clearTimeout(timer);
      const now = Date.now();
      // 焦点进入页面内的 iframe（如 Markdown 预览）时 window 会 blur，但 document.hasFocus() 仍为 true
      const paused = shouldPauseMotion({ hidden: document.hidden, focused: document.hasFocus(), lastInputAt, now });
      const value = paused ? 'true' : 'false';
      if (root.dataset.motionPaused !== value) root.dataset.motionPaused = value;
      if (!paused) timer = window.setTimeout(sync, msUntilIdle(lastInputAt, now) + 50);
    };
    const onInput = () => {
      lastInputAt = Date.now();
      if (root.dataset.motionPaused === 'true') sync();
    };
    // blur 时焦点可能正移向页面内的 iframe，等焦点落定再判断
    const onBlur = () => { window.setTimeout(sync, 0); };

    sync();
    for (const type of INPUT_EVENTS) window.addEventListener(type, onInput, { capture: true, passive: true });
    window.addEventListener('focus', sync);
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', sync);
    return () => {
      window.clearTimeout(timer);
      for (const type of INPUT_EVENTS) window.removeEventListener(type, onInput, { capture: true });
      window.removeEventListener('focus', sync);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', sync);
      delete root.dataset.motionPaused;
    };
  }, []);
}

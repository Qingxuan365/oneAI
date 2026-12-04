import { useEffect, useRef } from 'react';
import { isShortcutCandidate, resolveShortcut, type ShortcutAction, type ShortcutState } from '../shortcuts';

/**
 * 全局快捷键：在捕获阶段处理并阻止继续传播，避免同一按键再被 xterm 发往 CLI。
 * getState 与 run 每次渲染更新，监听器只注册一次。
 */
export function useShortcuts(getState: () => ShortcutState, run: (action: ShortcutAction) => void) {
  const latest = useRef({ getState, run });
  latest.current = { getState, run };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!isShortcutCandidate(e)) return;
      const action = resolveShortcut(e, latest.current.getState());
      if (!action) return;
      e.preventDefault();
      e.stopPropagation();
      latest.current.run(action);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, []);
}

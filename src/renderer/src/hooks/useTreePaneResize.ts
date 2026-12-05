import { useCallback, useEffect, useRef } from 'react';
import { usePersistentState } from './usePersistentState';
import { clampTreePaneWidth, TREE_PANE_DEFAULT_WIDTH, TREE_PANE_MAX_WIDTH, TREE_PANE_MIN_WIDTH } from '../projectTreeModel';

const STORAGE_KEY = 'oneai_tree_pane_width';

/** 目录树最大化时左侧文件栏的拖动调宽：宽度记在 localStorage，双击或 Enter 恢复默认，左右方向键微调 */
export function useTreePaneResize() {
  const [width, setWidth] = usePersistentState<number>(STORAGE_KEY, (raw) => {
    const value = Number(raw);
    return raw !== null && Number.isFinite(value) ? Math.max(TREE_PANE_MIN_WIDTH, Math.min(TREE_PANE_MAX_WIDTH, value)) : TREE_PANE_DEFAULT_WIDTH;
  });
  const paneRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ handle: HTMLDivElement; pointerId: number; x: number; width: number; container: number } | null>(null);
  const containerWidth = () => paneRef.current?.parentElement?.getBoundingClientRect().width ?? window.innerWidth;

  const stopResize = useCallback(() => {
    const drag = dragRef.current;
    if (!drag) return;
    dragRef.current = null;
    delete drag.handle.dataset.resizing;
    if (drag.handle.hasPointerCapture(drag.pointerId)) drag.handle.releasePointerCapture(drag.pointerId);
  }, []);

  useEffect(() => {
    window.addEventListener('blur', stopResize);
    return () => {
      window.removeEventListener('blur', stopResize);
      stopResize();
    };
  }, [stopResize]);

  const startResize = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    if (!event.isPrimary || event.button !== 0) return;
    event.preventDefault();
    stopResize();
    // 跨入 iframe 时 Chromium 可能先把输入交给子页面。拖动层让命中始终留在当前页面。
    event.currentTarget.dataset.resizing = '';
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      handle: event.currentTarget,
      pointerId: event.pointerId,
      x: event.clientX,
      width: paneRef.current?.getBoundingClientRect().width ?? width,
      container: containerWidth(),
    };
  }, [stopResize, width]);

  const moveResize = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || event.pointerId !== drag.pointerId) return;
    if (!(event.buttons & 1)) {
      stopResize();
      return;
    }
    setWidth(clampTreePaneWidth(drag.width + event.clientX - drag.x, drag.container));
  }, [setWidth, stopResize]);

  const endResize = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId === event.pointerId) stopResize();
  }, [stopResize]);

  const resetWidth = useCallback(() => setWidth(TREE_PANE_DEFAULT_WIDTH), [setWidth]);

  const onResizeKeyDown = useCallback((event: React.KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      resetWidth();
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      const current = paneRef.current?.getBoundingClientRect().width ?? width;
      setWidth(clampTreePaneWidth(current + (event.key === 'ArrowLeft' ? -16 : 16), containerWidth()));
    }
  }, [resetWidth, setWidth, width]);

  return { width, paneRef, startResize, moveResize, endResize, resetWidth, onResizeKeyDown };
}

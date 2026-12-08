import { useCallback, useEffect, useRef } from 'react';
import { usePersistentState } from './usePersistentState';
import { clampCliPaneWidth, CLI_PANE_DEFAULT_WIDTH, CLI_PANE_MAX_WIDTH, CLI_PANE_MIN_WIDTH } from '../projectTreeModel';

const STORAGE_KEY = 'oneai_tree_cli_pane_width';

/** 目录树三栏视图中右侧 CLI 面板的拖动调宽：宽度记在 localStorage，双击或 Enter 恢复默认，左右方向键微调 */
export function useCliPaneResize() {
  const [width, setWidth] = usePersistentState<number>(STORAGE_KEY, (raw) => {
    const value = Number(raw);
    return raw !== null && Number.isFinite(value)
      ? Math.max(CLI_PANE_MIN_WIDTH, Math.min(CLI_PANE_MAX_WIDTH, Math.round(value)))
      : CLI_PANE_DEFAULT_WIDTH;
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
    // 跨入中间预览 iframe 时保持指针捕获与全屏遮罩，防止拖丢事件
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
    setWidth(clampCliPaneWidth(drag.width - (event.clientX - drag.x), drag.container));
  }, [setWidth, stopResize]);

  const endResize = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId === event.pointerId) stopResize();
  }, [stopResize]);

  const resetWidth = useCallback(() => setWidth(CLI_PANE_DEFAULT_WIDTH), [setWidth]);

  const onResizeKeyDown = useCallback((event: React.KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      resetWidth();
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      const current = paneRef.current?.getBoundingClientRect().width ?? width;
      setWidth(clampCliPaneWidth(current + (event.key === 'ArrowLeft' ? 16 : -16), containerWidth()));
    }
  }, [resetWidth, setWidth, width]);

  return { width, paneRef, startResize, moveResize, endResize, resetWidth, onResizeKeyDown };
}

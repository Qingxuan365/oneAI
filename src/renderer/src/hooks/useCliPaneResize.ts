import { useCallback, useEffect, useRef, useState } from 'react';
import { usePersistentState } from './usePersistentState';
import { clampCliPaneWidth, CLI_PANE_DEFAULT_WIDTH, CLI_PANE_MAX_WIDTH, CLI_PANE_MIN_WIDTH, PREVIEW_PANE_MIN_WIDTH } from '../projectTreeModel';

const STORAGE_KEY = 'oneai_tree_cli_pane_width';

/**
 * 目录树三栏视图中右侧 CLI 面板的拖动调宽：宽度记在 localStorage，双击或 Enter 恢复默认，左右方向键微调。
 * 拖动过程中只更新内存里的实时宽度，松开时才写入 localStorage，避免每个指针事件同步写盘。
 */
export function useCliPaneResize() {
  const [storedWidth, setStoredWidth] = usePersistentState<number>(STORAGE_KEY, (raw) => {
    const value = Number(raw);
    return raw !== null && Number.isFinite(value)
      ? Math.max(CLI_PANE_MIN_WIDTH, Math.min(CLI_PANE_MAX_WIDTH, Math.round(value)))
      : CLI_PANE_DEFAULT_WIDTH;
  });
  const [liveWidth, setLiveWidth] = useState<number | null>(null);
  const liveWidthRef = useRef<number | null>(null);
  const width = liveWidth ?? storedWidth;
  const paneRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ handle: HTMLDivElement; pointerId: number; x: number; width: number; container: number; reserved: number } | null>(null);
  const containerWidth = () => paneRef.current?.parentElement?.getBoundingClientRect().width ?? window.innerWidth;
  // 左栏目录树宽度 + 中栏最小宽度：CLI 面板调宽时给中间预览区留出的空间
  const reservedWidth = () => {
    const treePane = paneRef.current?.parentElement?.querySelector<HTMLElement>('[data-tree-pane]');
    return treePane ? treePane.getBoundingClientRect().width + PREVIEW_PANE_MIN_WIDTH : 0;
  };

  const setLive = useCallback((value: number | null) => {
    liveWidthRef.current = value;
    setLiveWidth(value);
  }, []);

  const stopResize = useCallback(() => {
    const drag = dragRef.current;
    if (!drag) return;
    dragRef.current = null;
    delete drag.handle.dataset.resizing;
    if (drag.handle.hasPointerCapture(drag.pointerId)) drag.handle.releasePointerCapture(drag.pointerId);
    const finalWidth = liveWidthRef.current;
    if (finalWidth !== null) setStoredWidth(finalWidth);
    setLive(null);
  }, [setLive, setStoredWidth]);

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
      reserved: reservedWidth(),
    };
  }, [stopResize, width]);

  const moveResize = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || event.pointerId !== drag.pointerId) return;
    if (!(event.buttons & 1)) {
      stopResize();
      return;
    }
    setLive(clampCliPaneWidth(drag.width - (event.clientX - drag.x), drag.container, drag.reserved));
  }, [setLive, stopResize]);

  const endResize = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId === event.pointerId) stopResize();
  }, [stopResize]);

  const resetWidth = useCallback(() => {
    setLive(null);
    setStoredWidth(CLI_PANE_DEFAULT_WIDTH);
  }, [setLive, setStoredWidth]);

  const onResizeKeyDown = useCallback((event: React.KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      resetWidth();
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      const current = paneRef.current?.getBoundingClientRect().width ?? width;
      setStoredWidth(clampCliPaneWidth(current + (event.key === 'ArrowLeft' ? 16 : -16), containerWidth(), reservedWidth()));
    }
  }, [resetWidth, setStoredWidth, width]);

  return { width, paneRef, startResize, moveResize, endResize, resetWidth, onResizeKeyDown };
}

import { useCallback, useRef } from 'react';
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
  const containerWidth = () => paneRef.current?.parentElement?.getBoundingClientRect().width ?? window.innerWidth;

  const startResize = useCallback((event: React.MouseEvent) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = paneRef.current?.getBoundingClientRect().width ?? width;
    const container = containerWidth();
    const onMove = (e: MouseEvent) => setWidth(clampTreePaneWidth(startWidth + e.clientX - startX, container));
    const stop = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', stop);
      window.removeEventListener('blur', stop);
      document.body.style.cursor = '';
    };
    document.body.style.cursor = 'col-resize';
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', stop);
    window.addEventListener('blur', stop);
  }, [setWidth, width]);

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

  return { width, paneRef, startResize, resetWidth, onResizeKeyDown };
}

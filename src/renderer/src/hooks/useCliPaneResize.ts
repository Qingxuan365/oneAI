import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { usePersistentState } from './usePersistentState';
import { clampCliPaneWidth, CLI_PANE_DEFAULT_WIDTH, CLI_PANE_FLOOR_WIDTH, CLI_PANE_MAX_WIDTH, PREVIEW_PANE_MIN_WIDTH, TREE_PANE_MIN_WIDTH } from '../projectTreeModel';

const STORAGE_KEY = 'oneai_tree_cli_pane_width';

function paneSpace(parent: HTMLElement | null | undefined) {
  const container = parent?.getBoundingClientRect().width ?? window.innerWidth;
  const tree = parent?.querySelector<HTMLElement>('[data-tree-pane]');
  // Use the tree's preferred width, bounded by both the preview minimum and the CLI floor.
  // Reading its flex-constrained width here would create a cycle between the two dividers.
  const preferredTree = tree ? Number.parseFloat(tree.style.width) : NaN;
  const reserved = Number.isFinite(preferredTree)
    ? Math.max(TREE_PANE_MIN_WIDTH, Math.min(preferredTree, container - CLI_PANE_FLOOR_WIDTH - PREVIEW_PANE_MIN_WIDTH)) + PREVIEW_PANE_MIN_WIDTH
    : 0;
  return { container, reserved, tree };
}

/**
 * 目录树三栏视图中右侧 CLI 面板的拖动调宽：宽度记在 localStorage，双击或 Enter 恢复默认，左右方向键微调。
 * 拖动过程中只更新内存里的实时宽度，松开时才写入 localStorage，避免每个指针事件同步写盘。
 */
export function useCliPaneResize(expanded: boolean) {
  const [storedWidth, setStoredWidth] = usePersistentState<number>(STORAGE_KEY, (raw) => {
    const value = Number(raw);
    return raw !== null && Number.isFinite(value)
      ? Math.max(CLI_PANE_FLOOR_WIDTH, Math.min(CLI_PANE_MAX_WIDTH, Math.round(value)))
      : CLI_PANE_DEFAULT_WIDTH;
  });
  const [liveWidth, setLiveWidth] = useState<number | null>(null);
  const liveWidthRef = useRef<number | null>(null);
  const paneRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ handle: HTMLDivElement; pointerId: number; x: number; width: number } | null>(null);
  const [space, setSpace] = useState(() => paneSpace(null));
  const width = clampCliPaneWidth(liveWidth ?? storedWidth, space.container, space.reserved);
  const minWidth = clampCliPaneWidth(0, space.container, space.reserved);
  const maxWidth = clampCliPaneWidth(CLI_PANE_MAX_WIDTH, space.container, space.reserved);

  useLayoutEffect(() => {
    const parent = paneRef.current?.parentElement;
    if (!expanded || !parent) return;
    const observer = new ResizeObserver(update);
    let tree: HTMLElement | null | undefined;
    function update() {
      const next = paneSpace(parent);
      setSpace((previous) => previous.container === next.container && previous.reserved === next.reserved ? previous : next);
      if (tree === next.tree) return;
      if (tree) observer.unobserve(tree);
      tree = next.tree;
      if (tree) observer.observe(tree);
    }
    observer.observe(parent);
    const slot = parent.querySelector('#workspace-file-slot');
    const mounted = new MutationObserver(update);
    if (slot) mounted.observe(slot, { childList: true });
    update();
    return () => { observer.disconnect(); mounted.disconnect(); };
  }, [expanded]);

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
    };
  }, [stopResize, width]);

  const moveResize = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || event.pointerId !== drag.pointerId) return;
    if (!(event.buttons & 1)) {
      stopResize();
      return;
    }
    const { container, reserved } = paneSpace(paneRef.current?.parentElement);
    setLive(clampCliPaneWidth(drag.width - (event.clientX - drag.x), container, reserved));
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
      const { container, reserved } = paneSpace(paneRef.current?.parentElement);
      const current = clampCliPaneWidth(width, container, reserved);
      const next = clampCliPaneWidth(current + (event.key === 'ArrowLeft' ? 16 : -16), container, reserved);
      if (current !== next) setStoredWidth(next);
    }
  }, [resetWidth, setStoredWidth, width]);

  return { width, minWidth, maxWidth, paneRef, startResize, moveResize, endResize, resetWidth, onResizeKeyDown };
}

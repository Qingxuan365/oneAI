import React, { useLayoutEffect, useRef } from 'react';
import { clampSidebarWidth } from '../sidebarModel';

/** 侧栏宽度：拖动右缘调整（Esc 或失焦取消），并同步 aria-valuenow；折叠时不生效 */
export function useSidebarResize(isCollapsed: boolean, width: number | null | undefined, onResizeWidth?: (width: number) => void) {
  const asideRef = useRef<HTMLElement | null>(null);
  const resizeHandleRef = useRef<HTMLDivElement>(null);
  const cancelResizeRef = useRef<(() => void) | null>(null);

  useLayoutEffect(() => {
    if (asideRef.current) asideRef.current.style.width = !isCollapsed && width ? `${width}px` : '';
  }, [isCollapsed, width]);
  useLayoutEffect(() => {
    if (isCollapsed || !asideRef.current || !resizeHandleRef.current) return;
    const aside = asideRef.current;
    const handle = resizeHandleRef.current;
    const updateWidth = () => handle.setAttribute('aria-valuenow', String(Math.round(aside.getBoundingClientRect().width)));
    updateWidth();
    const observer = new ResizeObserver(updateWidth);
    observer.observe(aside);
    return () => {
      observer.disconnect();
      cancelResizeRef.current?.();
    };
  }, [isCollapsed, onResizeWidth]);

  const startSidebarResize = (e: React.MouseEvent) => {
    if (!onResizeWidth || e.button !== 0) return;
    e.preventDefault();
    cancelResizeRef.current?.();
    const prevCursor = document.body.style.cursor;
    document.body.style.cursor = 'col-resize';
    const aside = asideRef.current;
    const previousWidth = aside?.style.width ?? '';
    let latestWidth: number | null = null;
    const onMove = (ev: MouseEvent) => {
      latestWidth = clampSidebarWidth(ev.clientX);
      if (aside) aside.style.width = `${latestWidth}px`;
    };
    const cancel = () => {
      document.body.style.cursor = prevCursor;
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('blur', cancel);
      window.removeEventListener('keydown', onKey);
      cancelResizeRef.current = null;
      if (aside?.isConnected) aside.style.width = previousWidth;
    };
    const onUp = (ev: MouseEvent) => {
      if (ev.button !== 0) return;
      cancel();
      if (latestWidth !== null) onResizeWidth(latestWidth);
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') cancel();
    };
    cancelResizeRef.current = cancel;
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    window.addEventListener('blur', cancel);
    window.addEventListener('keydown', onKey);
  };
  return { asideRef, resizeHandleRef, startSidebarResize };
}

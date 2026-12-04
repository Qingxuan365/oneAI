import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createExitGhostRef } from '../exitGhost';
import type { MenuState } from '../sidebarModel';

/** 侧栏右键菜单与审核 / 交接子菜单的状态：Esc 逐级关闭并归还焦点、点击别处或失焦关闭、按窗口边界定位 */
export function useSidebarMenu() {
  const [menu, setMenu] = useState<MenuState | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  // 右键菜单与子菜单卸载时留下残影播放收起动画（不影响各处关闭逻辑）
  const menuGhostRef = useMemo(() => createExitGhostRef<HTMLDivElement>('popover-exit', ['menu-unfold'], (node) => { menuRef.current = node; }), []);
  const menuTriggerRef = useRef<HTMLElement | null>(null);
  const [menuPos, setMenuPos] = useState<{ left: number; top: number } | null>(null);
  const [taskSubmenu, setTaskSubmenu] = useState<'review' | 'handoff' | null>(null);
  const taskSubmenuRef = useRef<'review' | 'handoff' | null>(null);
  taskSubmenuRef.current = taskSubmenu;
  const reviewTriggerRef = useRef<HTMLButtonElement>(null);
  const handoffTriggerRef = useRef<HTMLButtonElement>(null);
  const taskSubmenuPanelRef = useRef<HTMLDivElement | null>(null);
  const taskSubmenuGhostRef = useMemo(() => createExitGhostRef<HTMLDivElement>('popover-exit', ['menu-unfold'], (node) => { taskSubmenuPanelRef.current = node; }), []);
  const [taskSubmenuPos, setTaskSubmenuPos] = useState<{ left: number; top: number } | null>(null);
  useEffect(() => {
    setTaskSubmenu(null);
    setTaskSubmenuPos(null);
  }, [menu]);
  useEffect(() => {
    if (!menu) return;
    const close = () => { setTaskSubmenu(null); setMenu(null); };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (taskSubmenuRef.current) {
          const activeTrigger = taskSubmenuRef.current === 'handoff'
            ? handoffTriggerRef.current
            : reviewTriggerRef.current;
          setTaskSubmenu(null);
          requestAnimationFrame(() => {
            if (activeTrigger?.isConnected) activeTrigger.focus();
          });
          return;
        }
        const trigger = menuTriggerRef.current;
        close();
        requestAnimationFrame(() => {
          if (trigger?.isConnected) trigger.focus();
        });
      }
    };
    window.addEventListener('click', close);
    window.addEventListener('blur', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('blur', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [menu]);
  useLayoutEffect(() => {
    if (!menu || !menuRef.current) { setMenuPos(null); return; }
    const width = menuRef.current.offsetWidth;
    const height = menuRef.current.offsetHeight;
    setMenuPos({
      left: Math.max(8, Math.min(menu.x, window.innerWidth - width - 8)),
      top: Math.max(8, Math.min(menu.y, window.innerHeight - height - 8)),
    });
  }, [menu]);
  useLayoutEffect(() => {
    if (!taskSubmenu || !menuRef.current || !taskSubmenuPanelRef.current) {
      setTaskSubmenuPos(null);
      return;
    }
    const parentRect = menuRef.current.getBoundingClientRect();
    const triggerEl = taskSubmenu === 'handoff'
      ? handoffTriggerRef.current
      : reviewTriggerRef.current;
    const triggerRect = triggerEl?.getBoundingClientRect() ?? parentRect;
    const subRect = taskSubmenuPanelRef.current.getBoundingClientRect();
    const fitsRight = parentRect.right + 4 + subRect.width <= window.innerWidth - 8;
    const left = fitsRight
      ? parentRect.right + 4
      : Math.max(8, parentRect.left - subRect.width - 4);
    const top = Math.max(8, Math.min(triggerRect.top - 4, window.innerHeight - subRect.height - 8));
    setTaskSubmenuPos({ left, top });
  }, [taskSubmenu, menuPos]);
  useEffect(() => {
    if (!menu || !menuRef.current) return;
    const target = menu.focusFirst
      ? menuRef.current.querySelector<HTMLElement>('[role="menuitem"]:not(:disabled)') ?? menuRef.current
      : menuRef.current;
    requestAnimationFrame(() => target.focus());
  }, [menu]);

  const openNewMenu = (e: React.MouseEvent, folderPath: string) => {
    e.stopPropagation();
    if (menu?.kind === 'new' && menu.folderPath === folderPath) {
      setMenu(null);
      return;
    }
    menuTriggerRef.current = e.currentTarget as HTMLElement;
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    setMenu({
      x: rect.left,
      y: rect.bottom + 4,
      kind: 'new',
      folderPath,
      focusFirst: e.detail === 0,
      anchorRect: { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, width: rect.width, height: rect.height },
    });
  };
  return { menu, setMenu, menuRef, menuGhostRef, menuTriggerRef, menuPos, taskSubmenu, setTaskSubmenu, reviewTriggerRef, handoffTriggerRef, taskSubmenuPanelRef, taskSubmenuGhostRef, taskSubmenuPos, openNewMenu };
}
export type SidebarMenuController = ReturnType<typeof useSidebarMenu>;

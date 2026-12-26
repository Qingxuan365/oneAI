import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { t } from '../i18n';
import { useTitleBarMask } from '../hooks/useTitleBarOverlay';

/** 右侧抽屉（历史会话、目录树）共用宽度，保持两者打开时尺寸一致 */
export const DRAWER_WIDTH_CLASS = 'max-w-lg';

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: React.ReactNode;
  titleId: string;
  icon?: React.ReactNode;
  /** 面板宽度类名，如 max-w-md */
  widthClass?: string;
  /** 为 true 时禁止通过 Esc、遮罩和关闭按钮退出（提交进行中） */
  closeDisabled?: boolean;
  initialFocusRef?: React.RefObject<HTMLElement>;
  footer?: React.ReactNode;
  /** 传入后内容区不加默认内边距与滚动，由调用方自行布局 */
  bare?: boolean;
  /** drawer：靠右的侧边抽屉，从顶栏下沿（44px）开始，避开右上角的窗口控件；默认居中弹窗 */
  variant?: 'center' | 'drawer';
  headerActions?: React.ReactNode;
  /** 附加到面板容器上的类名（如 hud-surface） */
  panelClassName?: string;
  children: React.ReactNode;
}

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not(:disabled)',
  'input:not(:disabled):not([type="hidden"])',
  'select:not(:disabled)',
  'textarea:not(:disabled)',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

/** 所有弹窗共用的外壳：统一遮罩、标题栏、Esc 关闭、焦点陷阱（Tab 循环），并在关闭后把焦点还给触发元素。 */
export const Modal: React.FC<ModalProps> = ({
  isOpen, onClose, title, titleId, icon, widthClass = 'max-w-md', closeDisabled = false, initialFocusRef, footer, bare = false, variant = 'center', headerActions, panelClassName = '', children,
}) => {
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef({ onClose, closeDisabled });
  closeRef.current = { onClose, closeDisabled };
  useTitleBarMask(isOpen && variant === 'center');

  useEffect(() => {
    if (!isOpen) return;
    const previous = document.activeElement as HTMLElement | null;
    if (initialFocusRef?.current) initialFocusRef.current.focus();
    else if (!panelRef.current?.contains(document.activeElement)) panelRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      const panel = panelRef.current;
      if (!panel) return;
      const modalDialogs = document.querySelectorAll('[role="dialog"][aria-modal="true"]');
      const dialogs = modalDialogs.length ? modalDialogs : document.querySelectorAll('[role="dialog"]');
      if (dialogs.length > 0 && dialogs[dialogs.length - 1] !== panel) return;
      if (e.key === 'Tab') {
        const nodes = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR))
          .filter((el) => el.tabIndex >= 0 && !el.hasAttribute('disabled') && el.getAttribute('aria-hidden') !== 'true' && el.getClientRects().length > 0);
        if (nodes.length === 0) {
          e.preventDefault();
          panel.focus();
          return;
        }
        const first = nodes[0];
        const last = nodes[nodes.length - 1];
        const active = document.activeElement as HTMLElement | null;
        if (e.shiftKey) {
          if (!active || !panel.contains(active) || active === first || active === panel) {
            e.preventDefault();
            last.focus();
          }
        } else if (!active || !panel.contains(active) || active === last) {
          e.preventDefault();
          first.focus();
        }
        return;
      }
      if (e.key !== 'Escape' || closeRef.current.closeDisabled) return;
      e.stopPropagation();
      closeRef.current.onClose();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      if (previous?.isConnected) previous.focus();
    };
  }, [isOpen, initialFocusRef]);

  if (!isOpen) return null;
  const drawer = variant === 'drawer';

  return (
    <div
      data-title-bar-mask={drawer ? undefined : ''}
      className={`modal-overlay fixed z-50 flex bg-black/40 backdrop-blur-[6px] ${drawer ? 'inset-x-0 bottom-0 top-11 justify-end' : 'inset-0 items-center justify-center p-4'}`}
      onMouseDown={(e) => { if (e.target === e.currentTarget && !closeDisabled) onClose(); }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`${drawer ? 'hud-surface drawer-panel h-full rounded-none border-y-0 border-r-0' : 'modal-panel max-h-[86vh] rounded-sheet border'} glass-popover border-line-strong/80 flex w-full ${widthClass} flex-col overflow-hidden text-fg outline-none ${panelClassName}`}
      >
        <div className="modal-header flex h-12 shrink-0 items-center justify-between border-b border-line/70 pl-5 pr-3">
          <h2 id={titleId} className="flex min-w-0 items-center gap-2.5 text-sm font-semibold tracking-tight text-fg">
            {icon && <span className="modal-title-icon shrink-0" aria-hidden="true">{icon}</span>}
            <span className="truncate">{title}</span>
          </h2>
          <div className="flex shrink-0 items-center gap-1">
            {headerActions}
            <button type="button" onClick={onClose} disabled={closeDisabled} className="icon-btn rounded-full" title={t('关闭 (Esc)')} aria-label={t('关闭')}>
              <X size={15} />
            </button>
          </div>
        </div>
        {bare ? children : <div className="min-h-0 flex-1 overflow-y-auto p-5">{children}</div>}
        {footer && (
          <div className="modal-footer flex shrink-0 items-center justify-end gap-2 border-t border-line/70 px-5 py-3">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};

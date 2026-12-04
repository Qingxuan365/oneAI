import React, { useEffect, useRef } from 'react';

interface FileWorkspaceProps {
  label: string;
  /** Esc（未被内部控件处理时）触发，由调用方决定是否允许关闭 */
  onEscape: () => void;
  children: React.ReactNode;
}

/** 目录树最大化后的嵌入视图：铺满终端区域（终端在下层保活），不带遮罩与弹框标题栏；卸载时把焦点还给打开前的元素。 */
export const FileWorkspace: React.FC<FileWorkspaceProps> = ({ label, onEscape, children }) => {
  const rootRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    if (!rootRef.current?.contains(document.activeElement)) rootRef.current?.focus();
    return () => { if (previous?.isConnected && previous !== document.body) previous.focus(); };
  }, []);
  return (
    <section
      ref={rootRef}
      role="region"
      aria-label={label}
      tabIndex={-1}
      data-file-workspace
      className="absolute inset-0 z-20 flex flex-col overflow-hidden bg-canvas text-fg outline-none"
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || event.defaultPrevented) return;
        event.stopPropagation();
        onEscape();
      }}
    >
      {children}
    </section>
  );
};

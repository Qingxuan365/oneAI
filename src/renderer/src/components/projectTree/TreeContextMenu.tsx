import type { RefObject } from 'react';
import { ChevronRight, Copy, CornerDownLeft, FilePlus2, FileText, FolderOpen, FolderPlus, Images, PencilLine, Trash2 } from 'lucide-react';
import type { DirectoryTreeEntry } from '../../types';
import type { ContextMenuState } from '../../projectTreeModel';
import { t } from '../../i18n';

interface TreeContextMenuProps {
  contextMenu: ContextMenuState;
  menuRef: RefObject<HTMLDivElement>;
  rootPath: string;
  hasActiveTerminal: boolean;
  onInsertPath?: (relPath: string) => void;
  onRevealInExplorer?: (targetPath: string) => void;
  setContextMenu: (menu: ContextMenuState | null) => void;
  toggleFolder: (relPath: string) => void;
  previewFile: (cwd: string, target: string) => void;
  handleInsert: (entry: DirectoryTreeEntry) => void;
  copyText: (text: string, key: string, kind: 'copied-rel' | 'copied-full') => Promise<void>;
  /** 在目录里新建（relDir 为 '' 时是项目根目录） */
  onNewEntry?: (relDir: string, kind: 'file' | 'dir') => void;
  onRename?: (entry: DirectoryTreeEntry) => void;
  onDelete?: (entry: DirectoryTreeEntry) => void;
  onOpenImageGrid?: (relative: string) => void;
}

/** 目录树条目的右键菜单（位置限制在窗口内） */
export function TreeContextMenu({ contextMenu, menuRef, rootPath, hasActiveTerminal, onInsertPath, onRevealInExplorer, setContextMenu, toggleFolder, previewFile, handleInsert, copyText, onNewEntry, onRename, onDelete, onOpenImageGrid }: TreeContextMenuProps) {
  const menuItemClass = 'flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-fg-muted transition-colors hover:bg-hover hover:text-fg';
  const { entry, isRoot } = contextMenu;
  const newEntryItems = onNewEntry && entry.isDir && (
    <>
      <button type="button" role="menuitem" data-tree-menu="new-file" onClick={() => { setContextMenu(null); onNewEntry(isRoot ? '' : entry.relPath, 'file'); }} className={menuItemClass}>
        <FilePlus2 size={13} className="text-fg-subtle" />
        <span>{t('新建文件')}</span>
      </button>
      <button type="button" role="menuitem" data-tree-menu="new-folder" onClick={() => { setContextMenu(null); onNewEntry(isRoot ? '' : entry.relPath, 'dir'); }} className={menuItemClass}>
        <FolderPlus size={13} className="text-fg-subtle" />
        <span>{t('新建文件夹')}</span>
      </button>
    </>
  );
  const imageGridItem = entry.isDir && onOpenImageGrid && <button type="button" role="menuitem" data-tree-menu="image-grid" className={menuItemClass}
    onClick={() => { setContextMenu(null); onOpenImageGrid(entry.relPath); }}><Images size={13} className="text-fg-subtle" />{t('素材网格')}</button>;
  const itemCount = (isRoot ? 2 : 10) + (imageGridItem ? 1 : 0);
  const menuLeft = Math.max(8, Math.min(contextMenu.x, window.innerWidth - 208));
  const menuTop = Math.max(48, Math.min(contextMenu.y, window.innerHeight - (itemCount * 30 + 16)));
  // 空白处右键：只在项目根目录新建
  if (isRoot) {
    return (
      <div ref={menuRef} role="menu" data-tree-root-menu style={{ left: menuLeft, top: menuTop }} className="glass-popover fixed z-50 w-48 overflow-hidden rounded-popover border border-line-strong/80 py-1">
        {newEntryItems}
        {imageGridItem}
      </div>
    );
  }
  return (
    <div
      ref={menuRef}
      role="menu"
      style={{ left: menuLeft, top: menuTop }}
      className="glass-popover fixed z-50 w-48 overflow-hidden rounded-popover border border-line-strong/80 py-1"
    >
      {newEntryItems}
      {imageGridItem}
      {newEntryItems && <div className="my-1 border-t border-line/70" role="separator" />}
      {contextMenu.entry.isDir ? (
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            toggleFolder(contextMenu.entry.relPath);
            setContextMenu(null);
          }}
          className={menuItemClass}
        >
          <ChevronRight size={13} className={`text-fg-subtle ${contextMenu.isExpanded ? 'rotate-90' : ''}`} />
          <span>{contextMenu.isExpanded ? t('折叠') : t('展开')}</span>
        </button>
      ) : (
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            const target = contextMenu.entry;
            setContextMenu(null);
            previewFile(rootPath, target.fullPath);
          }}
          className={menuItemClass}
        >
          <FileText size={13} className="text-fg-subtle" />
          <span>{t('预览文件')}</span>
        </button>
      )}
      {hasActiveTerminal && onInsertPath && (
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            const target = contextMenu.entry;
            setContextMenu(null);
            handleInsert(target);
          }}
          className={menuItemClass}
        >
          <CornerDownLeft size={13} className="text-fg-subtle" />
          <span>{t('插入路径到终端')}</span>
        </button>
      )}
      <button
        type="button"
        role="menuitem"
        onClick={() => {
          const target = contextMenu.entry;
          setContextMenu(null);
          void copyText(target.relPath, target.relPath, 'copied-rel');
        }}
        className={menuItemClass}
      >
        <Copy size={13} className="text-fg-subtle" />
        <span>{t('复制相对路径')}</span>
      </button>
      <button
        type="button"
        role="menuitem"
        onClick={() => {
          const target = contextMenu.entry;
          setContextMenu(null);
          void copyText(target.fullPath, target.relPath, 'copied-full');
        }}
        className={menuItemClass}
      >
        <Copy size={13} className="text-fg-subtle" />
        <span>{t('复制完整路径')}</span>
      </button>
      {onRevealInExplorer && (
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            const target = contextMenu.entry;
            setContextMenu(null);
            onRevealInExplorer(target.fullPath);
          }}
          className={menuItemClass}
        >
          <FolderOpen size={13} className="text-fg-subtle" />
          <span>{t('在资源管理器中显示')}</span>
        </button>
      )}
      {(onRename || onDelete) && <div className="my-1 border-t border-line/70" role="separator" />}
      {onRename && (
        <button type="button" role="menuitem" data-tree-menu="rename" onClick={() => { setContextMenu(null); onRename(entry); }} className={menuItemClass}>
          <PencilLine size={13} className="text-fg-subtle" />
          <span>{t('重命名')}</span>
        </button>
      )}
      {onDelete && (
        <button type="button" role="menuitem" data-tree-menu="delete" onClick={() => { setContextMenu(null); onDelete(entry); }} className={menuItemClass.replace('text-fg-muted', 'text-danger').replace('hover:text-fg', 'hover:text-danger')}>
          <Trash2 size={13} />
          <span>{t('删除')}</span>
        </button>
      )}
    </div>
  );
}

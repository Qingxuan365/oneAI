import React, { useEffect, useState, useRef } from 'react';
import { X, ZoomIn, ZoomOut, RotateCcw, PanelRight, ChevronLeft, ChevronRight, Maximize2, Trash2 } from 'lucide-react';
import { t } from '../i18n';
import {
  clampLightboxZoom,
  computeHoverPopoverPos,
  imageFileName,
  type PastedImageItem,
} from '../terminalImagePreview';

export interface HoverImageState {
  taskId: string;
  cwd: string;
  path: string;
  rawText?: string;
  url: string | null;
  canDelete?: boolean;
  anchor: { x: number; y: number };
  container: { width: number; height: number };
}

interface TerminalImageHoverCardProps {
  hover: HoverImageState;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
  onOpenLightbox: () => void;
  onDelete?: () => void;
}

const HOVER_CARD_WIDTH = 248;
const HOVER_CARD_HEIGHT = 188;

export const TerminalImageHoverCard: React.FC<TerminalImageHoverCardProps> = ({
  hover,
  onMouseEnter,
  onMouseLeave,
  onOpenLightbox,
  onDelete,
}) => {
  const pos = computeHoverPopoverPos(
    hover.anchor,
    hover.container,
    { width: HOVER_CARD_WIDTH, height: HOVER_CARD_HEIGHT },
  );
  const name = imageFileName(hover.path);

  return (
    <div
      data-terminal-image-hover
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onOpenLightbox}
      style={{ left: pos.left, top: pos.top, width: HOVER_CARD_WIDTH }}
      className="absolute z-30 cursor-pointer select-none overflow-hidden rounded-xl border border-line-strong bg-elevated/95 shadow-2xl backdrop-blur-md transition-opacity"
      title={t('点击放大查看')}
    >
      <div className="relative flex h-[148px] w-full items-center justify-center bg-canvas/70 p-2">
        {hover.url ? (
          <img
            src={hover.url}
            alt={name}
            draggable={false}
            className="max-h-full max-w-full rounded-md object-contain"
          />
        ) : (
          <div className="h-16 w-24 animate-pulse rounded-md bg-surface" />
        )}
        <span className="pointer-events-none absolute right-2 top-2 inline-flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 text-[10px] text-white/90">
          <Maximize2 size={10} />
          {t('点击放大')}
        </span>
      </div>
      <div className="flex items-center justify-between gap-2 border-t border-line px-2.5 py-1.5">
        <span className="min-w-0 truncate text-[11px] font-medium text-fg" title={hover.path}>
          {name}
        </span>
        {hover.canDelete && onDelete && (
          <button
            type="button"
            data-terminal-image-hover-delete
            onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); }}
            onClick={(e) => {
              e.stopPropagation();
              onDelete();
            }}
            aria-label={t('从输入框删除')}
            title={t('从输入框删除')}
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-fg-muted transition-colors hover:bg-red-500/15 hover:text-red-500"
          >
            <Trash2 size={13} />
          </button>
        )}
      </div>
    </div>
  );
};

interface TerminalPastedImageTrayProps {
  items: readonly PastedImageItem[];
  onPreview: (index: number) => void;
  onRemove: (path: string) => void;
  onDismiss: () => void;
}

export const TerminalPastedImageTray: React.FC<TerminalPastedImageTrayProps> = ({
  items,
  onPreview,
  onRemove,
  onDismiss,
}) => {
  if (items.length === 0) return null;

  return (
    <div
      data-terminal-pasted-images
      onMouseDown={(e) => e.preventDefault()}
      className="absolute bottom-3 left-1/2 z-20 flex max-w-[calc(100%-6rem)] -translate-x-1/2 items-center gap-2 rounded-xl border border-line-strong bg-elevated/95 px-2.5 py-1.5 shadow-lg backdrop-blur-md"
    >
      <div className="flex items-center gap-2 overflow-x-auto py-0.5">
        {items.map((item, index) => (
          <div
            key={item.path}
            className="group relative flex shrink-0 items-center gap-1.5 rounded-lg border border-line bg-canvas/60 pr-2 transition-colors hover:border-accent/60"
          >
            <button
              type="button"
              onClick={() => onPreview(index)}
              className="flex items-center gap-1.5 p-1 text-left"
              title={`${item.name} — ${t('点击放大查看')}`}
            >
              <img
                src={item.url}
                alt={item.name}
                draggable={false}
                className="h-9 w-9 shrink-0 rounded object-cover bg-surface"
              />
              <span className="max-w-[120px] truncate text-[11px] text-fg-muted group-hover:text-fg">
                {item.name}
              </span>
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onRemove(item.path);
              }}
              aria-label={t('移除预览')}
              title={t('移除预览')}
              className="absolute -right-1.5 -top-1.5 flex h-4 w-4 items-center justify-center rounded-full border border-line-strong bg-elevated text-fg-muted opacity-0 shadow-sm transition-opacity hover:text-fg group-hover:opacity-100"
            >
              <X size={10} />
            </button>
          </div>
        ))}
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label={t('收起图片预览条')}
        title={t('收起图片预览条')}
        className="icon-btn h-6 w-6 shrink-0"
      >
        <X size={13} />
      </button>
    </div>
  );
};

export interface LightboxImageItem {
  cwd: string;
  path: string;
  url: string;
}

interface TerminalImageLightboxProps {
  items: readonly LightboxImageItem[];
  index: number;
  onIndexChange: (nextIndex: number) => void;
  onClose: () => void;
  onOpenInSidePanel?: (cwd: string, filePath: string) => void;
}

export const TerminalImageLightbox: React.FC<TerminalImageLightboxProps> = ({
  items,
  index,
  onIndexChange,
  onClose,
  onOpenInSidePanel,
}) => {
  const safeIndex = Math.min(Math.max(0, index), Math.max(0, items.length - 1));
  const current = items[safeIndex];
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);

  useEffect(() => {
    setZoom(1);
    setOffset({ x: 0, y: 0 });
  }, [current?.path]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      } else if (e.key === 'ArrowLeft' && items.length > 1) {
        e.preventDefault();
        onIndexChange((safeIndex - 1 + items.length) % items.length);
      } else if (e.key === 'ArrowRight' && items.length > 1) {
        e.preventDefault();
        onIndexChange((safeIndex + 1) % items.length);
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        setZoom((z) => clampLightboxZoom(z * 1.2));
      } else if (e.key === '-') {
        e.preventDefault();
        setZoom((z) => {
          const next = clampLightboxZoom(z / 1.2);
          if (next <= 1) setOffset({ x: 0, y: 0 });
          return next;
        });
      } else if (e.key === '0') {
        e.preventDefault();
        setZoom(1);
        setOffset({ x: 0, y: 0 });
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [items.length, onClose, onIndexChange, safeIndex]);

  if (!current) return null;

  const name = imageFileName(current.path);
  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
    setZoom((z) => {
      const next = clampLightboxZoom(z * factor);
      if (next <= 1) setOffset({ x: 0, y: 0 });
      return next;
    });
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0 || zoom <= 1) return;
    e.preventDefault();
    dragRef.current = { startX: e.clientX, startY: e.clientY, origX: offset.x, origY: offset.y };
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!dragRef.current) return;
    setOffset({
      x: dragRef.current.origX + (e.clientX - dragRef.current.startX),
      y: dragRef.current.origY + (e.clientY - dragRef.current.startY),
    });
  };

  const stopDrag = () => {
    dragRef.current = null;
  };

  const handleDoubleClick = () => {
    if (zoom === 1) {
      setZoom(2);
    } else {
      setZoom(1);
      setOffset({ x: 0, y: 0 });
    }
  };

  return (
    <div
      data-terminal-image-lightbox
      role="dialog"
      aria-modal="true"
      aria-label={name}
      onClick={onClose}
      onMouseMove={handleMouseMove}
      onMouseUp={stopDrag}
      onMouseLeave={stopDrag}
      className="fixed inset-0 z-50 flex flex-col bg-black/80 backdrop-blur-sm select-none"
    >
      {/* 顶栏 */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex shrink-0 items-center justify-between gap-3 border-b border-white/10 bg-black/40 px-4 py-2.5 text-white"
      >
        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate text-sm font-medium" title={current.path}>
            {name}
          </span>
          {items.length > 1 && (
            <span className="shrink-0 rounded bg-white/10 px-1.5 py-0.5 text-[11px] text-white/75">
              {safeIndex + 1} / {items.length}
            </span>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => setZoom((z) => {
              const next = clampLightboxZoom(z / 1.25);
              if (next <= 1) setOffset({ x: 0, y: 0 });
              return next;
            })}
            title={t('缩小')}
            aria-label={t('缩小')}
            className="flex h-7 w-7 items-center justify-center rounded-md text-white/80 hover:bg-white/15 hover:text-white"
          >
            <ZoomOut size={15} />
          </button>
          <button
            type="button"
            onClick={() => { setZoom(1); setOffset({ x: 0, y: 0 }); }}
            title={t('重置缩放')}
            className="rounded-md px-2 py-1 text-xs font-mono text-white/85 hover:bg-white/15 hover:text-white"
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => clampLightboxZoom(z * 1.25))}
            title={t('放大')}
            aria-label={t('放大')}
            className="flex h-7 w-7 items-center justify-center rounded-md text-white/80 hover:bg-white/15 hover:text-white"
          >
            <ZoomIn size={15} />
          </button>
          <button
            type="button"
            onClick={() => { setZoom(1); setOffset({ x: 0, y: 0 }); }}
            title={t('适应窗口')}
            aria-label={t('适应窗口')}
            className="flex h-7 w-7 items-center justify-center rounded-md text-white/80 hover:bg-white/15 hover:text-white"
          >
            <RotateCcw size={14} />
          </button>
          {onOpenInSidePanel && (
            <button
              type="button"
              onClick={() => {
                onOpenInSidePanel(current.cwd, current.path);
                onClose();
              }}
              title={t('在侧栏预览打开')}
              className="ml-1 inline-flex items-center gap-1 rounded-md border border-white/15 bg-white/10 px-2.5 py-1 text-xs text-white/90 hover:bg-white/20"
            >
              <PanelRight size={13} />
              <span>{t('在侧栏打开')}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            title={t('关闭')}
            aria-label={t('关闭')}
            className="ml-1 flex h-7 w-7 items-center justify-center rounded-md text-white/80 hover:bg-white/15 hover:text-white"
          >
            <X size={16} />
          </button>
        </div>
      </div>

      {/* 主图区 */}
      <div
        onWheel={handleWheel}
        className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden p-6"
      >
        {items.length > 1 && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onIndexChange((safeIndex - 1 + items.length) % items.length);
            }}
            aria-label={t('上一张')}
            title={t('上一张')}
            className="absolute left-4 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-black/50 text-white/85 hover:bg-black/75 hover:text-white"
          >
            <ChevronLeft size={20} />
          </button>
        )}

        <img
          src={current.url}
          alt={name}
          draggable={false}
          onClick={(e) => e.stopPropagation()}
          onDoubleClick={(e) => { e.stopPropagation(); handleDoubleClick(); }}
          onMouseDown={handleMouseDown}
          style={{
            transform: `translate(${offset.x}px, ${offset.y}px) scale(${zoom})`,
            cursor: zoom > 1 ? 'grab' : 'zoom-in',
          }}
          className="max-h-full max-w-full rounded-lg object-contain shadow-2xl transition-transform duration-75"
        />

        {items.length > 1 && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onIndexChange((safeIndex + 1) % items.length);
            }}
            aria-label={t('下一张')}
            title={t('下一张')}
            className="absolute right-4 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-black/50 text-white/85 hover:bg-black/75 hover:text-white"
          >
            <ChevronRight size={20} />
          </button>
        )}
      </div>
    </div>
  );
};

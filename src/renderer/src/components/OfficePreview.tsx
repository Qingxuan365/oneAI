import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, ImageOff, X } from 'lucide-react';
import type { SheetImage, SlideDeckPreview, SlidePreview, WorkbookPreview } from '../../../shared/types';
import { DataTable } from './DataTable';
import { ExternalOpenNotice } from './ExternalOpenNotice';
import { columnName } from '../delimitedText';
import { t } from '../i18n';
import { readPackageImage, usePackageImage } from '../hooks/usePackageImage';
import { SlideCanvas } from './SlideCanvas';

interface SheetPreviewProps {
  cwd: string;
  filePath: string;
  workbook: WorkbookPreview;
}

function sheetImageLabel(image: SheetImage): string {
  const location = image.row !== undefined && image.col !== undefined
    ? `${columnName(image.col)}${image.row + 1}`
    : t('浮动图片');
  return image.name ? `${location} · ${image.name}` : location;
}

const FloatingThumb: React.FC<{
  cwd: string;
  filePath: string;
  image: SheetImage;
  onClick: () => void;
}> = ({ cwd, filePath, image, onClick }) => {
  const ref = useRef<HTMLButtonElement>(null);
  const src = usePackageImage(ref, cwd, filePath, image.entry);
  const title = src === null
    ? t('图片无法加载或超过 5 MB 上限')
    : image.name
      ? t('点击查看大图：{name}', { name: image.name })
      : t('点击查看大图');
  return (
    <button
      ref={ref}
      type="button"
      className="sheet-thumb-btn"
      data-sheet-thumb={src ? 'loaded' : src === null ? 'failed' : 'pending'}
      title={title}
      aria-label={title}
      onClick={onClick}
    >
      {src ? (
        <img src={src} alt={image.name || ''} decoding="async" draggable={false} className="sheet-thumb-img" />
      ) : src === null ? (
        <ImageOff size={14} className="text-fg-faint" aria-hidden="true" />
      ) : null}
    </button>
  );
};

const SheetImageLightbox: React.FC<{
  cwd: string;
  filePath: string;
  images: SheetImage[];
  index: number;
  onSelect: (nextIndex: number) => void;
  onClose: () => void;
}> = ({ cwd, filePath, images, index, onSelect, onClose }) => {
  const active = images[index];
  const [state, setState] = useState<{ entry: string; src: string | null } | null>(null);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    setState(null);
    void readPackageImage(cwd, filePath, active.entry)
      .then((src) => { if (!cancelled) setState({ entry: active.entry, src }); })
      .catch(() => { if (!cancelled) setState({ entry: active.entry, src: null }); });
    return () => { cancelled = true; };
  }, [cwd, filePath, active]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      } else if (event.key === 'ArrowLeft' && images.length > 1) {
        event.preventDefault();
        event.stopPropagation();
        onSelect((index - 1 + images.length) % images.length);
      } else if (event.key === 'ArrowRight' && images.length > 1) {
        event.preventDefault();
        event.stopPropagation();
        onSelect((index + 1) % images.length);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [images.length, index, onClose, onSelect]);

  if (!active || typeof document === 'undefined') return null;
  const loaded = state?.entry === active.entry;
  const src = loaded ? state.src : undefined;
  const label = sheetImageLabel(active);

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={label}
      className="sheet-lightbox"
      data-sheet-lightbox
      onClick={onClose}
    >
      <div className="sheet-lightbox-shell" onClick={(event) => event.stopPropagation()}>
        <header className="sheet-lightbox-bar">
          <span className="sheet-lightbox-title" title={label}>{label}</span>
          {images.length > 1 && (
            <span className="sheet-lightbox-counter" data-sheet-lightbox-counter>
              {index + 1} / {images.length}
            </span>
          )}
          <button
            type="button"
            className="icon-btn h-7 w-7"
            onClick={onClose}
            aria-label={t('关闭')}
            title={t('关闭 (Esc)')}
            data-sheet-lightbox-close
          >
            <X size={15} />
          </button>
        </header>
        <div className="sheet-lightbox-stage">
          {images.length > 1 && (
            <button
              type="button"
              className="sheet-lightbox-nav sheet-lightbox-prev"
              onClick={() => onSelect((index - 1 + images.length) % images.length)}
              aria-label={t('上一张')}
              title={t('上一张')}
              data-sheet-lightbox-prev
            >
              <ChevronLeft size={18} />
            </button>
          )}
          {src ? (
            <img src={src} alt={label} className="sheet-lightbox-img" data-sheet-lightbox-img />
          ) : loaded ? (
            <div className="sheet-lightbox-empty">
              <ImageOff size={24} className="text-fg-faint" aria-hidden="true" />
              <span>{t('图片无法加载或超过 5 MB 上限')}</span>
            </div>
          ) : (
            <span className="text-ui text-fg-subtle">{t('读取中…')}</span>
          )}
          {images.length > 1 && (
            <button
              type="button"
              className="sheet-lightbox-nav sheet-lightbox-next"
              onClick={() => onSelect((index + 1) % images.length)}
              aria-label={t('下一张')}
              title={t('下一张')}
              data-sheet-lightbox-next
            >
              <ChevronRight size={18} />
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
};

/** Excel 预览：工作表标签切换（按需读取），表格只显示前 1000 行、100 列；支持嵌入与浮动图片缩略图及点击放大 */
export const SheetPreview: React.FC<SheetPreviewProps> = ({ cwd, filePath, workbook: initial }) => {
  const [workbook, setWorkbook] = useState(initial);
  const [loading, setLoading] = useState<number | null>(null);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const requestRef = useRef(0);
  useEffect(() => { setWorkbook(initial); setLoading(null); setLightboxIndex(null); }, [initial]);

  const select = (index: number) => {
    if (index === workbook.active || loading !== null) return;
    const request = ++requestRef.current;
    setLoading(index);
    setLightboxIndex(null);
    void window.electronAPI?.readPreviewSheet?.(cwd, filePath, index)
      .then((next) => { if (request === requestRef.current && next) setWorkbook(next); })
      .catch(() => {})
      .finally(() => { if (request === requestRef.current) setLoading(null); });
  };

  const { data } = workbook;
  const images = data.images ?? [];
  const unanchoredImages = useMemo(
    () => images.map((image, index) => ({ image, index })).filter(({ image }) => image.row === undefined || image.col === undefined),
    [images],
  );
  const imageSource = useMemo(() => ({ cwd, filePath }), [cwd, filePath]);

  if (workbook.error) return <ExternalOpenNotice cwd={cwd} filePath={filePath} message={workbook.error} />;
  const shownRows = data.rows.length;
  const notes: string[] = [];
  if (data.truncatedRows) {
    notes.push(data.totalRows && data.totalRows > shownRows
      ? t('只显示前 {shown} 行（共约 {total} 行）。', { shown: shownRows, total: data.totalRows })
      : t('只显示前 {shown} 行。', { shown: shownRows }));
  }
  if (data.truncatedCols) notes.push(t('只显示前 100 列。'));
  if (data.truncatedImages) notes.push(t('只显示前 {shown} 张图片。', { shown: images.length }));
  return (
    <div className="flex h-full min-h-0 flex-col" data-sheet-preview>
      {notes.length > 0 && <ExternalOpenNotice inline cwd={cwd} filePath={filePath} message={notes.join(' ')} />}
      {unanchoredImages.length > 0 && (
        <div className="sheet-floating-strip" data-sheet-floating-strip>
          <span className="sheet-floating-label">{t('浮动图片')}</span>
          <div className="sheet-floating-list">
            {unanchoredImages.map(({ image, index }) => (
              <FloatingThumb
                key={`${index}-${image.entry}`}
                cwd={cwd}
                filePath={filePath}
                image={image}
                onClick={() => setLightboxIndex(index)}
              />
            ))}
          </div>
        </div>
      )}
      <div className="min-h-0 flex-1">
        {data.error
          ? <p role="alert" className="p-4 text-ui text-fg-subtle">{data.error}</p>
          : shownRows === 0 && images.length === 0
            ? <p className="p-4 text-ui text-fg-subtle">{t('这个工作表是空的。')}</p>
            : shownRows > 0
              ? <DataTable key={workbook.active} rows={data.rows} images={images} imageSource={imageSource} onImageClick={setLightboxIndex} />
              : null}
      </div>
      {workbook.sheets.length > 0 && (
        <div role="tablist" aria-label={t('工作表')} className="sheet-tabs" data-sheet-tabs>
          {workbook.sheets.map((sheet, index) => (
            <button key={`${index}-${sheet}`} type="button" role="tab" aria-selected={index === workbook.active}
              className="sheet-tab" data-sheet-tab={index} onClick={() => select(index)} disabled={loading !== null && loading !== index}>
              {sheet}{loading === index ? ' …' : ''}
            </button>
          ))}
        </div>
      )}
      {lightboxIndex !== null && images[lightboxIndex] && (
        <SheetImageLightbox
          cwd={cwd}
          filePath={filePath}
          images={images}
          index={lightboxIndex}
          onSelect={setLightboxIndex}
          onClose={() => setLightboxIndex(null)}
        />
      )}
    </div>
  );
};

/** Office 包内图片（PPT 幻灯片与 Word 文档共用）：滚动到附近时才读取 */
export const SlideImage: React.FC<{
  cwd: string;
  filePath: string;
  entry: string;
  className?: string;
  displayWidth?: number;
  displayHeight?: number;
  onLoad?: () => void;
}> = ({ cwd, filePath, entry, className = 'slide-image', displayWidth, displayHeight, onLoad }) => {
  const ref = useRef<HTMLDivElement>(null);
  const src = usePackageImage(ref, cwd, filePath, entry);
  const hasWidth = displayWidth !== undefined && displayWidth > 0;
  const hasHeight = displayHeight !== undefined && displayHeight > 0;
  const boxStyle: React.CSSProperties | undefined = hasWidth
    ? (!src && hasHeight
      ? { width: `${displayWidth}px`, aspectRatio: `${displayWidth} / ${displayHeight}` }
      : { width: `${displayWidth}px` })
    : hasHeight
      ? (!src ? { height: `${displayHeight}px`, minHeight: 0, minWidth: `${Math.min(displayHeight, 120)}px` } : { minHeight: 0, minWidth: 0 })
      : undefined;
  const imgStyle: React.CSSProperties | undefined = !hasWidth && hasHeight
    ? { maxHeight: `${displayHeight}px`, width: 'auto' }
    : undefined;
  return (
    <div
      ref={ref}
      className={className}
      style={boxStyle}
      data-slide-image={src ? 'loaded' : src === null ? 'failed' : 'pending'}
      data-docx-sized={hasWidth ? 'true' : undefined}
    >
      {src && <img src={src} alt="" decoding="async" style={imgStyle} onLoad={onLoad} />}
    </div>
  );
};

const SlideCard: React.FC<{ cwd: string; filePath: string; slide: SlidePreview; aspect: number }> = ({ cwd, filePath, slide, aspect }) => (
  slide.elements ? (
    <article className="slide-card slide-card-canvas" data-slide={slide.index}>
      <SlideCanvas cwd={cwd} filePath={filePath} slide={slide} aspect={aspect} />
      <span className="slide-index slide-index-canvas">{slide.index}</span>
    </article>
  ) : <TextSlideCard cwd={cwd} filePath={filePath} slide={slide} aspect={aspect} />
);

/** 没有排版数据（解析失败或旧数据）时的退回显示：标题、文字行与图片缩略 */
const TextSlideCard: React.FC<{ cwd: string; filePath: string; slide: SlidePreview; aspect: number }> = ({ cwd, filePath, slide, aspect }) => (
  <article className="slide-card" style={{ aspectRatio: String(aspect) }} data-slide={slide.index}>
    <span className="slide-index">{slide.index}</span>
    <div className="slide-body">
      {slide.title && <h3 className="slide-title">{slide.title}</h3>}
      <div className="slide-content">
        {slide.lines.length > 0 && (
          <ul className="slide-lines">{slide.lines.map((line, index) => <li key={index}>{line}</li>)}</ul>
        )}
        {slide.images.length > 0 && (
          <div className="slide-images">{slide.images.map((entry) => <SlideImage key={entry} cwd={cwd} filePath={filePath} entry={entry} />)}</div>
        )}
        {!slide.title && slide.lines.length === 0 && slide.images.length === 0 && <p className="text-fg-faint">{t('这一页没有文字')}</p>}
      </div>
    </div>
  </article>
);

interface DeckPreviewProps {
  cwd: string;
  filePath: string;
  deck: SlideDeckPreview;
}

/** PPT 预览：逐页显示标题、文字与图片缩略，版式与动画需要用 PowerPoint / WPS 查看 */
export const DeckPreview: React.FC<DeckPreviewProps> = ({ cwd, filePath, deck }) => {
  if (deck.error) return <ExternalOpenNotice cwd={cwd} filePath={filePath} message={deck.error} />;
  const laidOut = deck.slides.some((slide) => slide.elements);
  const message = laidOut
    ? deck.truncated
      ? t('共 {total} 页，按页面排版显示前 {shown} 页，不含动画、图表数据与特殊效果。', { total: deck.total, shown: deck.slides.length })
      : t('共 {total} 页，按页面排版显示，不含动画、图表数据与特殊效果。', { total: deck.total })
    : deck.truncated
      ? t('共 {total} 页，只显示前 {shown} 页的文字和图片，不含版式与动画。', { total: deck.total, shown: deck.slides.length })
      : t('共 {total} 页，只显示文字和图片，不含版式与动画。', { total: deck.total });
  return (
    <div className="flex min-h-full flex-col" data-deck-preview>
      <ExternalOpenNotice inline cwd={cwd} filePath={filePath} message={message} />
      {deck.slides.length === 0
        ? <p className="p-4 text-ui text-fg-subtle">{t('这个演示文稿没有幻灯片。')}</p>
        : <div className="slide-list">{deck.slides.map((slide) => <SlideCard key={slide.index} cwd={cwd} filePath={filePath} slide={slide} aspect={deck.aspect} />)}</div>}
    </div>
  );
};

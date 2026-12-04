import React, { useEffect, useRef, useState } from 'react';
import type { SlideDeckPreview, SlidePreview, WorkbookPreview } from '../../../shared/types';
import { DataTable } from './DataTable';
import { ExternalOpenNotice } from './ExternalOpenNotice';
import { t } from '../i18n';
import { usePackageImage } from '../hooks/usePackageImage';
import { SlideCanvas } from './SlideCanvas';

interface SheetPreviewProps {
  cwd: string;
  filePath: string;
  workbook: WorkbookPreview;
}

/** Excel 预览：工作表标签切换（按需读取），表格只显示前 1000 行、100 列 */
export const SheetPreview: React.FC<SheetPreviewProps> = ({ cwd, filePath, workbook: initial }) => {
  const [workbook, setWorkbook] = useState(initial);
  const [loading, setLoading] = useState<number | null>(null);
  const requestRef = useRef(0);
  useEffect(() => { setWorkbook(initial); setLoading(null); }, [initial]);

  const select = (index: number) => {
    if (index === workbook.active || loading !== null) return;
    const request = ++requestRef.current;
    setLoading(index);
    void window.electronAPI?.readPreviewSheet?.(cwd, filePath, index)
      .then((next) => { if (request === requestRef.current && next) setWorkbook(next); })
      .catch(() => {})
      .finally(() => { if (request === requestRef.current) setLoading(null); });
  };

  if (workbook.error) return <ExternalOpenNotice cwd={cwd} filePath={filePath} message={workbook.error} />;
  const { data } = workbook;
  const shownRows = data.rows.length;
  const notes: string[] = [];
  if (data.truncatedRows) {
    notes.push(data.totalRows && data.totalRows > shownRows
      ? t('只显示前 {shown} 行（共约 {total} 行）。', { shown: shownRows, total: data.totalRows })
      : t('只显示前 {shown} 行。', { shown: shownRows }));
  }
  if (data.truncatedCols) notes.push(t('只显示前 100 列。'));
  return (
    <div className="flex h-full min-h-0 flex-col" data-sheet-preview>
      {notes.length > 0 && <ExternalOpenNotice inline cwd={cwd} filePath={filePath} message={notes.join(' ')} />}
      <div className="min-h-0 flex-1">
        {data.error
          ? <p role="alert" className="p-4 text-ui text-fg-subtle">{data.error}</p>
          : shownRows === 0
            ? <p className="p-4 text-ui text-fg-subtle">{t('这个工作表是空的。')}</p>
            : <DataTable key={workbook.active} rows={data.rows} />}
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
    </div>
  );
};

/** Office 包内图片（PPT 幻灯片与 Word 文档共用）：滚动到附近时才读取 */
export const SlideImage: React.FC<{ cwd: string; filePath: string; entry: string; className?: string }> = ({ cwd, filePath, entry, className = 'slide-image' }) => {
  const ref = useRef<HTMLDivElement>(null);
  const src = usePackageImage(ref, cwd, filePath, entry);
  return (
    <div ref={ref} className={className} data-slide-image={src ? 'loaded' : src === null ? 'failed' : 'pending'}>
      {src && <img src={src} alt="" decoding="async" />}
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

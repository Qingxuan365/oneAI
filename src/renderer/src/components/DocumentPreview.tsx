import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import type { DocumentPreview as DocumentPreviewData, DocxParagraph, DocxRun, DocxTable } from '../../../shared/types';
import {
  DOCX_CONTINUOUS_PX_PER_TWIP,
  docxImageRenderSize,
  docxListLabels,
  docxPagesSignature,
  docxSheetMetrics,
  paginateItemsByHeights,
  splitDocxHardPages,
  type DocxPageSlice,
} from '../docxModel';
import { ExternalOpenNotice } from './ExternalOpenNotice';
import { SlideImage } from './OfficePreview';
import { t } from '../i18n';

interface Props {
  cwd: string;
  filePath: string;
  document: DocumentPreviewData;
}

type DocxViewMode = 'paged' | 'continuous';

const HEADING_TAG = { title: 'h1', subtitle: 'h2', h1: 'h1', h2: 'h2', h3: 'h3', h4: 'h4', h5: 'h5', h6: 'h6' } as const;
const MAX_PORTRAIT_SHEET_PX = 760;
const MAX_LANDSCAPE_SHEET_PX = 920;
const STAGE_HORIZONTAL_PADDING_PX = 32;

const Run: React.FC<{ run: DocxRun; cwd: string; filePath: string; pxPerTwip: number; onImageLoad?: () => void }> = ({ run, cwd, filePath, pxPerTwip, onImageLoad }) => {
  if ('image' in run) {
    const { widthPx, heightPx } = docxImageRenderSize(run, pxPerTwip);
    return (
      <SlideImage
        cwd={cwd}
        filePath={filePath}
        entry={run.image}
        className="docx-image"
        displayWidth={widthPx}
        displayHeight={heightPx}
        onLoad={onImageLoad}
      />
    );
  }
  const classes = [run.bold && 'font-semibold', run.italic && 'italic', (run.underline || run.link) && 'underline', run.strike && 'line-through', run.link && 'docx-link']
    .filter(Boolean).join(' ');
  return classes ? <span className={classes}>{run.text}</span> : <>{run.text}</>;
};

const Paragraph: React.FC<{
  block: DocxParagraph;
  blockIndex: number;
  label: string | null;
  cwd: string;
  filePath: string;
  pxPerTwip: number;
  onImageLoad?: () => void;
}> = ({ block, blockIndex, label, cwd, filePath, pxPerTwip, onImageLoad }) => {
  const runs = block.runs.map((run, index) => <Run key={index} run={run} cwd={cwd} filePath={filePath} pxPerTwip={pxPerTwip} onImageLoad={onImageLoad} />);
  const style: React.CSSProperties = block.align ? { textAlign: block.align } : {};
  if (block.list) {
    return (
      <p
        className="docx-block docx-list-item"
        style={{ ...style, '--docx-indent': `${1.6 + block.list.level * 1.4}em` } as React.CSSProperties}
        data-docx-block-index={blockIndex}
        data-docx-list={block.list.ordered ? 'ordered' : 'bullet'}
      >
        <span className="docx-marker" aria-hidden="true">{label}</span>{runs}
      </p>
    );
  }
  if (block.style === 'quote') {
    return <blockquote className="docx-block docx-quote" style={style} data-docx-block-index={blockIndex}>{runs}</blockquote>;
  }
  if (block.style) {
    const Tag = HEADING_TAG[block.style];
    return <Tag className={`docx-block docx-${block.style}`} style={style} data-docx-block-index={blockIndex}>{runs}</Tag>;
  }
  return <p className="docx-block" style={style} data-docx-block-index={blockIndex}>{runs}</p>;
};

const Table: React.FC<{ block: DocxTable; blockIndex: number }> = ({ block, blockIndex }) => (
  <div className="docx-block docx-table-wrap" data-docx-block-index={blockIndex}>
    <table className="docx-table">
      <tbody>
        {block.rows.map((row, r) => (
          <tr key={r}>{row.map((cell, c) => <td key={c}>{cell}</td>)}</tr>
        ))}
      </tbody>
    </table>
    {block.truncated && <p className="docx-table-note">{t('表格较大，只显示前 300 行、50 列。')}</p>}
  </div>
);

function sheetRenderWidth(stageWidth: number, landscape: boolean): number {
  const available = Math.max(260, stageWidth - STAGE_HORIZONTAL_PADDING_PX);
  return Math.min(available, landscape ? MAX_LANDSCAPE_SHEET_PX : MAX_PORTRAIT_SHEET_PX);
}

/** Word 预览：默认按纸张卡片分页展示（优先遵循文档分页符与 Word 软分页点，无软分页时按纸张高度自动分页），可切回连续阅读 */
export const DocumentPreview: React.FC<Props> = ({ cwd, filePath, document }) => {
  const labels = useMemo(() => docxListLabels(document.blocks), [document.blocks]);
  const hard = useMemo(() => splitDocxHardPages(document.blocks, document.page), [document.blocks, document.page]);
  const [viewMode, setViewMode] = useState<DocxViewMode>('paged');
  const [autoResult, setAutoResult] = useState<{ hard: typeof hard; pages: DocxPageSlice[] } | null>(null);
  const [stageWidth, setStageWidth] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [measureTick, setMeasureTick] = useState(0);

  const pages = !hard.hasRenderedBreaks && autoResult?.hard === hard ? autoResult.pages : hard.pages;

  const rootRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const pagesRef = useRef<DocxPageSlice[]>(pages);
  const imageTimerRef = useRef<number | null>(null);
  pagesRef.current = pages;

  // 文档变化时重置当前页码
  useEffect(() => {
    setCurrentPage(1);
  }, [hard]);

  const scheduleImageRemeasure = useCallback(() => {
    if (hard.hasRenderedBreaks) return;
    if (imageTimerRef.current !== null) window.cancelAnimationFrame(imageTimerRef.current);
    imageTimerRef.current = window.requestAnimationFrame(() => {
      imageTimerRef.current = null;
      setMeasureTick((v) => v + 1);
    });
  }, [hard.hasRenderedBreaks]);

  useEffect(() => () => {
    if (imageTimerRef.current !== null) window.cancelAnimationFrame(imageTimerRef.current);
  }, []);

  // 监听舞台宽度变化，驱动纸张比例与无软分页文档的自动重分页
  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage || viewMode !== 'paged') return;
    const updateWidth = () => {
      const next = Math.round(stage.clientWidth);
      if (next > 0) setStageWidth((prev) => (Math.abs(prev - next) >= 4 ? next : prev));
    };
    updateWidth();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(updateWidth);
    observer.observe(stage);
    return () => observer.disconnect();
  }, [viewMode, hard.pages.length]);

  // 无 Word 软分页点时，按实测块高和当前纸张内容区高度自动切页
  useLayoutEffect(() => {
    if (viewMode !== 'paged' || hard.hasRenderedBreaks || hard.pages.length === 0) return;
    const stage = stageRef.current;
    if (!stage) return;
    const measuredStageWidth = stageWidth || Math.round(stage.clientWidth);
    if (measuredStageWidth <= 0) return;

    const heights = new Map<number, number>();
    const nodes = stage.querySelectorAll<HTMLElement>('[data-docx-block-index]');
    nodes.forEach((node) => {
      const idx = Number(node.dataset.docxBlockIndex);
      if (!Number.isInteger(idx)) return;
      const rect = node.getBoundingClientRect();
      const style = window.getComputedStyle(node);
      const marginBottom = parseFloat(style.marginBottom) || 0;
      heights.set(idx, rect.height + marginBottom);
    });
    if (heights.size === 0) return;

    const nextPages: DocxPageSlice[] = [];
    for (const slice of hard.pages) {
      const widthPx = sheetRenderWidth(measuredStageWidth, slice.page.width > slice.page.height);
      const metrics = docxSheetMetrics(slice.page, widthPx);
      const chunks = paginateItemsByHeights(slice.items, heights, metrics.contentHeightPx);
      for (const items of chunks) {
        nextPages.push({ page: slice.page, items });
      }
    }
    if (docxPagesSignature(nextPages) !== docxPagesSignature(pagesRef.current)) {
      setAutoResult({ hard, pages: nextPages });
    }
  }, [viewMode, hard, stageWidth, measureTick]);

  // 随外层预览容器滚动同步当前页码
  useEffect(() => {
    if (viewMode !== 'paged' || pages.length <= 1) {
      setCurrentPage(1);
      return;
    }
    const root = rootRef.current;
    const stage = stageRef.current;
    if (!root || !stage) return;
    const scroller = root.closest('.overflow-auto') as HTMLElement | null;
    if (!scroller) return;

    let rafId: number | null = null;
    const syncPage = () => {
      rafId = null;
      const sheets = stage.querySelectorAll<HTMLElement>('[data-docx-page]');
      if (sheets.length === 0) return;
      const scrollerRect = scroller.getBoundingClientRect();
      const anchorY = scrollerRect.top + Math.min(120, scrollerRect.height * 0.25);
      let active = 1;
      for (let i = 0; i < sheets.length; i++) {
        const rect = sheets[i].getBoundingClientRect();
        if (rect.top <= anchorY) active = i + 1;
        else break;
      }
      setCurrentPage((prev) => (prev === active ? prev : active));
    };
    const onScroll = () => {
      if (rafId === null) rafId = window.requestAnimationFrame(syncPage);
    };
    syncPage();
    scroller.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      scroller.removeEventListener('scroll', onScroll);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [viewMode, pages.length]);

  const jumpToPage = useCallback((target: number) => {
    const stage = stageRef.current;
    if (!stage) return;
    const clamped = Math.max(1, Math.min(pagesRef.current.length, target));
    const el = stage.querySelector<HTMLElement>(`[data-docx-page="${clamped}"]`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setCurrentPage(clamped);
    }
  }, []);

  const contentBlockCount = useMemo(
    () => document.blocks.reduce((sum, b) => sum + (b.type === 'page-break' ? 0 : 1), 0),
    [document.blocks],
  );

  if (document.error) return <ExternalOpenNotice cwd={cwd} filePath={filePath} message={document.error} />;

  const totalPages = Math.max(1, pages.length);
  const clampedCurrent = Math.max(1, Math.min(totalPages, currentPage));
  const message = document.truncated
    ? t('文档较长，共 {pages} 页，只显示前 {shown} 段的文字、表格和图片，不含页眉页脚与精确版式。', { pages: totalPages, shown: contentBlockCount })
    : t('共 {pages} 页，按近似分页显示，不含页眉页脚与精确版式。', { pages: totalPages });

  const renderBlock = (block: DocxParagraph | DocxTable, blockIndex: number, pxPerTwip: number) => (
    block.type === 'table'
      ? <Table key={blockIndex} block={block} blockIndex={blockIndex} />
      : <Paragraph key={blockIndex} block={block} blockIndex={blockIndex} label={labels[blockIndex]} cwd={cwd} filePath={filePath} pxPerTwip={pxPerTwip} onImageLoad={scheduleImageRemeasure} />
  );

  return (
    <div ref={rootRef} className="flex min-h-full flex-col" data-document-preview data-docx-view={viewMode}>
      <ExternalOpenNotice inline cwd={cwd} filePath={filePath} message={message} />
      {contentBlockCount === 0
        ? <p className="p-4 text-ui text-fg-subtle">{t('这个文档没有正文内容。')}</p>
        : (
          <>
            <div className="docx-toolbar" data-docx-toolbar>
              <div className="docx-toolbar-nav">
                {viewMode === 'paged' && (
                  <>
                    <button
                      type="button"
                      className="icon-btn h-6 w-6"
                      disabled={clampedCurrent <= 1}
                      onClick={() => jumpToPage(clampedCurrent - 1)}
                      title={t('上一页')}
                      aria-label={t('上一页')}
                      data-docx-prev-page
                    >
                      <ChevronUp size={14} />
                    </button>
                    <span className="docx-page-counter" data-docx-page-counter>
                      {t('第 {current} / {total} 页', { current: clampedCurrent, total: totalPages })}
                    </span>
                    <button
                      type="button"
                      className="icon-btn h-6 w-6"
                      disabled={clampedCurrent >= totalPages}
                      onClick={() => jumpToPage(clampedCurrent + 1)}
                      title={t('下一页')}
                      aria-label={t('下一页')}
                      data-docx-next-page
                    >
                      <ChevronDown size={14} />
                    </button>
                  </>
                )}
              </div>
              <div className="docx-mode-switch" role="group" aria-label={t('阅读视图')}>
                <button
                  type="button"
                  className={`docx-mode-btn ${viewMode === 'paged' ? 'is-active' : ''}`}
                  aria-pressed={viewMode === 'paged'}
                  onClick={() => setViewMode('paged')}
                  data-docx-mode="paged"
                >
                  {t('分页')}
                </button>
                <button
                  type="button"
                  className={`docx-mode-btn ${viewMode === 'continuous' ? 'is-active' : ''}`}
                  aria-pressed={viewMode === 'continuous'}
                  onClick={() => setViewMode('continuous')}
                  data-docx-mode="continuous"
                >
                  {t('连续')}
                </button>
              </div>
            </div>

            {viewMode === 'paged' ? (
              <div ref={stageRef} className="docx-stage" data-docx-stage>
                {pages.map((slice, pageIdx) => {
                  const landscape = slice.page.width > slice.page.height;
                  const widthPx = sheetRenderWidth(stageWidth || 640, landscape);
                  const metrics = docxSheetMetrics(slice.page, widthPx);
                  const sheetStyle: React.CSSProperties = {
                    maxWidth: `${landscape ? MAX_LANDSCAPE_SHEET_PX : MAX_PORTRAIT_SHEET_PX}px`,
                    minHeight: `${metrics.minHeightPx}px`,
                    paddingTop: `${metrics.paddingTopPx}px`,
                    paddingRight: `${metrics.paddingRightPx}px`,
                    paddingBottom: `${metrics.paddingBottomPx}px`,
                    paddingLeft: `${metrics.paddingLeftPx}px`,
                  };
                  return (
                    <article
                      key={pageIdx}
                      className="docx-sheet select-text"
                      style={sheetStyle}
                      data-docx-page={pageIdx + 1}
                      data-docx-orientation={landscape ? 'landscape' : 'portrait'}
                    >
                      <div className="docx-sheet-body">
                        {slice.items.map(({ block, blockIndex }) => renderBlock(block, blockIndex, metrics.pxPerTwip))}
                      </div>
                      <footer className="docx-sheet-footer" aria-hidden="true">
                        {pageIdx + 1} / {totalPages}
                      </footer>
                    </article>
                  );
                })}
              </div>
            ) : (
              <article className="docx-page select-text" data-docx-continuous>
                {document.blocks.map((block, index) => (
                  block.type === 'page-break'
                    ? <hr key={index} className="docx-break-rule" aria-hidden="true" />
                    : renderBlock(block, index, DOCX_CONTINUOUS_PX_PER_TWIP)
                ))}
              </article>
            )}
          </>
        )}
    </div>
  );
};

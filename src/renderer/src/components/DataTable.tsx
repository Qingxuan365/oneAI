import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ImageOff } from 'lucide-react';
import type { SheetImage } from '../../../shared/types';
import { columnName } from '../delimitedText';
import { usePackageImage } from '../hooks/usePackageImage';
import { t } from '../i18n';

const ROW_HEIGHT = 26;
const IMAGE_ROW_HEIGHT = 56;
const OVERSCAN = 12;
const ROWNUM_WIDTH = 52;
const MIN_COL_WIDTH = 56;
const MAX_COL_WIDTH = 320;
const WIDTH_SAMPLE_ROWS = 300;
const MAX_CELL_VISIBLE_THUMBS = 2;

interface IndexedSheetImage {
  image: SheetImage;
  index: number;
}

interface DataTableProps {
  rows: string[][];
  /** 第一行当作表头固定在顶部（CSV 与工作表的常见写法） */
  headerRow?: boolean;
  /** 工作表中的图片（有 row/col 时按单元格展示缩略图） */
  images?: SheetImage[];
  /** 读取包内图片所需的任务目录与文件路径 */
  imageSource?: { cwd: string; filePath: string };
  /** 点击缩略图打开放大预览，传入 images 数组中的下标 */
  onImageClick?: (imageIndex: number) => void;
}

/** 估算文字显示宽度：中日韩等全角字符按两个半角计 */
function textUnits(text: string): number {
  let units = 0;
  for (let i = 0; i < text.length && units < 80; i++) units += text.charCodeAt(i) > 0x2e80 ? 2 : 1;
  return units;
}

/** 在严格递增前缀和数组里二分找到第一个满足 tops[i + 1] > offset 的行下标 */
function findRowAtOffset(tops: number[], offset: number): number {
  let lo = 0;
  let hi = Math.max(0, tops.length - 2);
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (tops[mid + 1] <= offset) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

const SheetCellThumb: React.FC<{
  cwd: string;
  filePath: string;
  image: SheetImage;
  cellRef: string;
  onClick?: () => void;
}> = ({ cwd, filePath, image, cellRef, onClick }) => {
  const ref = useRef<HTMLButtonElement>(null);
  const src = usePackageImage(ref, cwd, filePath, image.entry);
  const title = src === null
    ? t('图片无法加载或超过 5 MB 上限')
    : image.name
      ? t('点击查看大图：{name}', { name: image.name })
      : t('点击查看大图（{cell}）', { cell: cellRef });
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
        <img src={src} alt={image.name || cellRef} decoding="async" draggable={false} className="sheet-thumb-img" />
      ) : src === null ? (
        <ImageOff size={14} className="text-fg-faint" aria-hidden="true" />
      ) : null}
    </button>
  );
};

/**
 * 只渲染可见行的只读表格：十万行也只挂载几十个行节点。
 * 左侧行号、顶部列名与表头行都固定，单元格超长省略，悬停显示全文；
 * 当工作表含图片时，带图行自动撑高并展示按需加载的缩略图，点击可放大看原图。
 */
export const DataTable: React.FC<DataTableProps> = ({ rows, headerRow = true, images, imageSource, onImageClick }) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ top: 0, height: 600 });
  const header = headerRow ? rows[0] : undefined;
  const body = headerRow ? rows.slice(1) : rows;
  const bodyOffset = headerRow ? 1 : 0;

  const { cellImageMap, imageRows, colMaxImages, maxImageCol } = useMemo(() => {
    const map = new Map<string, IndexedSheetImage[]>();
    const rowSet = new Set<number>();
    const colCounts = new Map<number, number>();
    let maxCol = -1;
    if (images && imageSource) {
      images.forEach((image, index) => {
        if (image.row === undefined || image.col === undefined) return;
        const key = `${image.row}:${image.col}`;
        const list = map.get(key);
        if (list) list.push({ image, index });
        else map.set(key, [{ image, index }]);
        rowSet.add(image.row);
        if (image.col > maxCol) maxCol = image.col;
      });
      for (const [key, list] of map) {
        const col = Number(key.slice(key.indexOf(':') + 1));
        const prev = colCounts.get(col) ?? 0;
        if (list.length > prev) colCounts.set(col, list.length);
      }
    }
    return { cellImageMap: map, imageRows: rowSet, colMaxImages: colCounts, maxImageCol: maxCol };
  }, [images, imageSource]);

  const colCount = useMemo(() => {
    let max = maxImageCol + 1;
    for (const row of rows) if (row.length > max) max = row.length;
    return Math.max(1, max);
  }, [rows, maxImageCol]);

  const widths = useMemo(() => {
    const px = new Array<number>(colCount).fill(MIN_COL_WIDTH);
    for (let r = 0; r < Math.min(rows.length, WIDTH_SAMPLE_ROWS); r++) {
      const row = rows[r];
      row.forEach((cell, col) => {
        const textWidth = cell ? textUnits(cell) * 7 + 18 : 0;
        const cellImgs = cellImageMap.get(`${r}:${col}`);
        if (cellImgs && cellImgs.length > 0) {
          const shown = Math.min(cellImgs.length, MAX_CELL_VISIBLE_THUMBS);
          const groupWidth = shown * 50 + (cellImgs.length > MAX_CELL_VISIBLE_THUMBS ? 30 : 0) + 16;
          px[col] = Math.max(px[col], groupWidth + (cell ? textWidth : 0));
        } else if (textWidth > 0) {
          px[col] = Math.max(px[col], textWidth);
        }
      });
    }
    for (const [col, imgCount] of colMaxImages) {
      if (col >= colCount) continue;
      const shown = Math.min(imgCount, MAX_CELL_VISIBLE_THUMBS);
      const imageMinWidth = shown * 50 + (imgCount > MAX_CELL_VISIBLE_THUMBS ? 30 : 0) + 20;
      px[col] = Math.max(px[col], imageMinWidth);
    }
    return px.map((width) => Math.min(MAX_COL_WIDTH, Math.max(MIN_COL_WIDTH, width)));
  }, [rows, colCount, cellImageMap, colMaxImages]);
  const totalWidth = ROWNUM_WIDTH + widths.reduce((sum, width) => sum + width, 0);

  const measure = useCallback(() => {
    const node = scrollRef.current;
    if (node) setView({ top: node.scrollTop, height: node.clientHeight || 600 });
  }, []);
  useLayoutEffect(measure, [measure]);
  useEffect(() => {
    const node = scrollRef.current;
    if (!node) return;
    // 浏览器本身每帧最多派发一次 scroll，这里直接测量即可（窗口在后台时 requestAnimationFrame 会暂停）
    const observer = new ResizeObserver(measure);
    node.addEventListener('scroll', measure, { passive: true });
    observer.observe(node);
    return () => { node.removeEventListener('scroll', measure); observer.disconnect(); };
  }, [measure]);

  const hasVariableHeights = imageRows.size > 0;
  const headerRowHeight = header ? (imageRows.has(0) ? IMAGE_ROW_HEIGHT : ROW_HEIGHT) : 0;
  const headHeight = ROW_HEIGHT + headerRowHeight;

  const bodyRowTops = useMemo(() => {
    if (!hasVariableHeights) return null;
    const tops = new Array<number>(body.length + 1);
    let acc = 0;
    for (let i = 0; i < body.length; i++) {
      tops[i] = acc;
      acc += imageRows.has(i + bodyOffset) ? IMAGE_ROW_HEIGHT : ROW_HEIGHT;
    }
    tops[body.length] = acc;
    return tops;
  }, [hasVariableHeights, body.length, bodyOffset, imageRows]);

  const bodyTotalHeight = bodyRowTops ? bodyRowTops[body.length] : body.length * ROW_HEIGHT;
  let start = 0;
  let end = body.length;
  if (body.length > 0) {
    if (bodyRowTops) {
      const visibleTop = Math.max(0, view.top - headHeight);
      const visibleBottom = Math.max(visibleTop, view.top + view.height - headHeight);
      start = Math.max(0, findRowAtOffset(bodyRowTops, visibleTop) - OVERSCAN);
      end = Math.min(body.length, findRowAtOffset(bodyRowTops, visibleBottom) + 1 + OVERSCAN);
    } else {
      start = Math.max(0, Math.floor((view.top - headHeight) / ROW_HEIGHT) - OVERSCAN);
      end = Math.min(body.length, Math.ceil((view.top + view.height) / ROW_HEIGHT) + OVERSCAN);
    }
  }
  const sliceTop = bodyRowTops ? bodyRowTops[start] : start * ROW_HEIGHT;

  const renderCells = (row: string[] | undefined, rowIndex: number, rowHeight: number) => widths.map((width, colIndex) => {
    const text = row?.[colIndex] ?? '';
    const cellImages = cellImageMap.get(`${rowIndex}:${colIndex}`);
    if (cellImages && cellImages.length > 0 && imageSource) {
      const cellRef = `${columnName(colIndex)}${rowIndex + 1}`;
      const visible = cellImages.slice(0, MAX_CELL_VISIBLE_THUMBS);
      const extraCount = cellImages.length - visible.length;
      return (
        <div key={colIndex} className="data-table-cell data-table-cell-media" style={{ width }} title={text.length > 12 ? text : undefined}>
          <div className="sheet-thumb-group">
            {visible.map(({ image, index }) => (
              <SheetCellThumb
                key={`${index}-${image.entry}`}
                cwd={imageSource.cwd}
                filePath={imageSource.filePath}
                image={image}
                cellRef={cellRef}
                onClick={onImageClick ? () => onImageClick(index) : undefined}
              />
            ))}
            {extraCount > 0 && (
              <button
                type="button"
                className="sheet-thumb-more"
                title={t('查看其余 {count} 张图片', { count: extraCount })}
                onClick={onImageClick ? () => onImageClick(cellImages[MAX_CELL_VISIBLE_THUMBS].index) : undefined}
              >
                +{extraCount}
              </button>
            )}
          </div>
          {text && <span className="sheet-cell-caption">{text}</span>}
        </div>
      );
    }
    const cellStyle: React.CSSProperties = rowHeight !== ROW_HEIGHT ? { width, lineHeight: `${rowHeight}px` } : { width };
    return <div key={colIndex} className="data-table-cell" style={cellStyle} title={text.length > 12 ? text : undefined}>{text}</div>;
  });

  return (
    <div ref={scrollRef} className="data-table" data-table-rows={body.length}>
      <div style={{ width: totalWidth, height: headHeight + bodyTotalHeight, position: 'relative' }}>
        <div className="data-table-head">
          <div className="data-table-row" style={{ height: ROW_HEIGHT }}>
            <div className="data-table-rownum" style={{ width: ROWNUM_WIDTH }} />
            {widths.map((width, index) => <div key={index} className="data-table-cell data-table-colname" style={{ width }}>{columnName(index)}</div>)}
          </div>
          {header && (
            <div className="data-table-row data-table-header" style={{ height: headerRowHeight }} data-table-header>
              <div className="data-table-rownum" style={{ width: ROWNUM_WIDTH, lineHeight: `${headerRowHeight}px` }}>1</div>
              {renderCells(header, 0, headerRowHeight)}
            </div>
          )}
        </div>
        <div style={{ position: 'absolute', top: headHeight + sliceTop, left: 0, width: totalWidth }}>
          {body.slice(start, end).map((row, offset) => {
            const index = start + offset;
            const actualRowIndex = index + bodyOffset;
            const rowHeight = imageRows.has(actualRowIndex) ? IMAGE_ROW_HEIGHT : ROW_HEIGHT;
            return (
              <div key={index} className="data-table-row" style={{ height: rowHeight }} data-table-row={actualRowIndex + 1}>
                <div className="data-table-rownum" style={{ width: ROWNUM_WIDTH, lineHeight: `${rowHeight}px` }}>{actualRowIndex + 1}</div>
                {renderCells(row, actualRowIndex, rowHeight)}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

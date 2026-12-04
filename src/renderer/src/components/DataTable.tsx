import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { columnName } from '../delimitedText';

const ROW_HEIGHT = 26;
const OVERSCAN = 12;
const ROWNUM_WIDTH = 52;
const MIN_COL_WIDTH = 56;
const MAX_COL_WIDTH = 320;
const WIDTH_SAMPLE_ROWS = 300;

interface DataTableProps {
  rows: string[][];
  /** 第一行当作表头固定在顶部（CSV 与工作表的常见写法） */
  headerRow?: boolean;
}

/** 估算文字显示宽度：中日韩等全角字符按两个半角计 */
function textUnits(text: string): number {
  let units = 0;
  for (let i = 0; i < text.length && units < 80; i++) units += text.charCodeAt(i) > 0x2e80 ? 2 : 1;
  return units;
}

/**
 * 只渲染可见行的只读表格：十万行也只挂载几十个行节点。
 * 左侧行号、顶部列名与表头行都固定，单元格超长省略，悬停显示全文。
 */
export const DataTable: React.FC<DataTableProps> = ({ rows, headerRow = true }) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ top: 0, height: 600 });
  const header = headerRow ? rows[0] : undefined;
  const body = headerRow ? rows.slice(1) : rows;
  const bodyOffset = headerRow ? 1 : 0;

  const colCount = useMemo(() => {
    let max = 0;
    for (const row of rows) if (row.length > max) max = row.length;
    return Math.max(1, max);
  }, [rows]);
  const widths = useMemo(() => {
    const units = new Array<number>(colCount).fill(4);
    for (const row of rows.slice(0, WIDTH_SAMPLE_ROWS)) {
      row.forEach((cell, index) => { units[index] = Math.max(units[index], textUnits(cell)); });
    }
    return units.map((unit) => Math.min(MAX_COL_WIDTH, Math.max(MIN_COL_WIDTH, unit * 7 + 18)));
  }, [rows, colCount]);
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

  const headHeight = ROW_HEIGHT * (header ? 2 : 1);
  const start = Math.max(0, Math.floor((view.top - headHeight) / ROW_HEIGHT) - OVERSCAN);
  const end = Math.min(body.length, Math.ceil((view.top + view.height) / ROW_HEIGHT) + OVERSCAN);

  const renderCells = (row: string[] | undefined) => widths.map((width, index) => {
    const text = row?.[index] ?? '';
    return <div key={index} className="data-table-cell" style={{ width }} title={text.length > 12 ? text : undefined}>{text}</div>;
  });

  return (
    <div ref={scrollRef} className="data-table" data-table-rows={body.length}>
      <div style={{ width: totalWidth, height: headHeight + body.length * ROW_HEIGHT, position: 'relative' }}>
        <div className="data-table-head">
          <div className="data-table-row" style={{ height: ROW_HEIGHT }}>
            <div className="data-table-rownum" style={{ width: ROWNUM_WIDTH }} />
            {widths.map((width, index) => <div key={index} className="data-table-cell data-table-colname" style={{ width }}>{columnName(index)}</div>)}
          </div>
          {header && (
            <div className="data-table-row data-table-header" style={{ height: ROW_HEIGHT }} data-table-header>
              <div className="data-table-rownum" style={{ width: ROWNUM_WIDTH }}>1</div>
              {renderCells(header)}
            </div>
          )}
        </div>
        <div style={{ position: 'absolute', top: headHeight + start * ROW_HEIGHT, left: 0, width: totalWidth }}>
          {body.slice(start, end).map((row, offset) => {
            const index = start + offset;
            return (
              <div key={index} className="data-table-row" style={{ height: ROW_HEIGHT }} data-table-row={index + 1 + bodyOffset}>
                <div className="data-table-rownum" style={{ width: ROWNUM_WIDTH }}>{index + 1 + bodyOffset}</div>
                {renderCells(row)}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

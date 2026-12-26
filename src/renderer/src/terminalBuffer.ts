import type { Terminal } from '@xterm/xterm';

/** 读取 xterm 缓冲区文字、把匹配换算为链接范围、净化 ConPTY 数据流与安全销毁实例（不依赖 React） */

/** PTY 序号按原始 UTF-16 长度递增。合批可能跨过快照边界，只追加尚未消费的后缀。 */
export function appendTerminalChunk(
  target: { lastSeq: number; pendingData: string }, data: string, seq?: number,
): string {
  if (seq !== undefined) {
    if (!Number.isSafeInteger(seq) || seq <= target.lastSeq) return '';
    const unseen = seq - target.lastSeq;
    if (unseen < data.length) data = data.slice(-unseen);
    target.lastSeq = seq;
  }
  target.pendingData += data;
  return data;
}

/** 把终端里实际渲染出来的文字（含回滚区）导出为纯文本，折行的物理行合并为一行。 */
export function readTerminalText(term: Terminal): string {
  const buf = term.buffer.active;
  const lines: string[] = [];
  for (let y = 0; y < buf.length; y++) {
    const line = buf.getLine(y);
    if (!line) continue;
    const text = line.translateToString(true);
    if (line.isWrapped && lines.length > 0) lines[lines.length - 1] += text;
    else lines.push(text);
  }
  while (lines.length > 0 && !lines[lines.length - 1].trim()) lines.pop();
  return lines.join('\n');
}

/** 读取终端当前屏幕（不含回滚区）的每一行文字。只读 rows 行，开销与回滚区长度无关，供「运行中」总览预览。 */
export function readScreenLines(term: Terminal): string[] {
  const buf = term.buffer.active;
  const lines: string[] = [];
  const end = Math.min(buf.length, buf.baseY + term.rows);
  for (let y = buf.baseY; y < end; y++) lines.push(buf.getLine(y)?.translateToString(true) ?? '');
  return lines;
}

export interface LogicalLine {
  text: string;
  /** text 中每个 UTF-16 单元对应的终端单元格：1 起始的列、行号和占用列数（中文为 2） */
  cells: Array<{ x: number; y: number; w: number }>;
  /** 1 起始的起止物理行号 */
  startLine: number;
  endLine: number;
}

/** 合并因终端宽度折行的物理行，并记录字符与单元格的对应关系，供链接识别按真实列号定位。 */
export function getLogicalLine(term: Terminal, bufferLineNumber: number): LogicalLine | null {
  const buf = term.buffer.active;
  const reusableCell = buf.getNullCell();
  let start = bufferLineNumber - 1;
  while (start > 0 && buf.getLine(start)?.isWrapped) start--;
  let text = '';
  const cells: LogicalLine['cells'] = [];
  let end = start;
  for (let y = start; ; y++) {
    const line = buf.getLine(y);
    if (!line || (y > start && !line.isWrapped)) break;
    end = y;
    for (let x = 0; x < line.length; x++) {
      const cell = line.getCell(x, reusableCell);
      if (!cell || cell.getWidth() === 0) continue;
      const chars = cell.getChars() || ' ';
      const width = cell.getWidth();
      for (let i = 0; i < chars.length; i++) {
        text += chars[i];
        cells.push({ x: x + 1, y: y + 1, w: width });
      }
    }
  }
  return text ? { text, cells, startLine: start + 1, endLine: end + 1 } : null;
}

/** 把 text 中 [start, start+length) 的匹配换算为 xterm 链接范围（end 为闭区间）；匹配不在 bufferLineNumber 行上时返回 null。 */
export function matchToLinkRange(logical: LogicalLine, start: number, length: number, bufferLineNumber: number) {
  const first = logical.cells[start];
  const last = logical.cells[start + length - 1];
  if (!first || !last || bufferLineNumber < first.y || bufferLineNumber > last.y) return null;
  return {
    start: { x: first.x, y: first.y },
    end: { x: last.x + last.w - 1, y: last.y },
  };
}

/**
 * 净化终端数据流中的伪光标泄露：
 * Windows ConPTY 在将后台渲染缓冲区切片推送到客户端时，常因 60Hz 定时器边界，
 * 在局部擦除或星空粒子重绘后（如 \x1b[9;1H）、输出目标输入行光标（\x1b[11;3H）之前，
 * 误插 \x1b[?25h（即刻显示光标）。这会导致光标在输入框各处高频横移乱跳。
 * 此处移除无字符紧随定位的光标开启指令，保持隐藏状态直至真正定位到用户输入行。
 */
export function sanitizeTerminalData(data: string): string {
  let res = data.replace(/\x1b\[\?25l(\x1b\[\d+;\d+H)\x1b\[\?25h/g, '\x1b[?25l$1');
  res = res.replace(/(\x1b\[\d+;\d+H)\x1b\[\?25h(?=\s*\x1b\[0\s*q|\s*\x1b\[\?2026l)/g, '$1');
  return res;
}

/**
 * xterm 5 的 Viewport 在构造器（setTimeout）与 reset()（requestAnimationFrame）中排入了
 * 不可取消的 syncScrollArea / _innerRefresh 回调；term.dispose() 清空渲染器后若回调再触发，
 * 读取 _renderService.dimensions 会抛出 TypeError。销毁前先短路回调并取消挂起刷新帧。
 */
export function disposeTerminalSafely(term: Terminal): void {
  try {
    const viewport = (term as unknown as {
      _core?: {
        viewport?: {
          syncScrollArea?: () => void;
          _innerRefresh?: () => void;
          _refreshAnimationFrame?: number | null;
        };
      };
    })._core?.viewport;
    if (viewport) {
      if (typeof viewport._refreshAnimationFrame === 'number') {
        cancelAnimationFrame(viewport._refreshAnimationFrame);
        viewport._refreshAnimationFrame = null;
      }
      viewport.syncScrollArea = () => {};
      viewport._innerRefresh = () => {};
    }
  } catch {
    // ignore
  }
  try {
    term.dispose();
  } catch {
    // ignore
  }
}

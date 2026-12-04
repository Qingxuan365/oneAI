import type { Terminal } from '@xterm/xterm';

/**
 * Kimi Code 隐藏真实光标，并把它停在输入行最右端或底部状态栏，输入法组合文字和候选框会跟到那里。
 * 仅对 Kimi 任务生效：按输入框底边框找到其上一行的文字末尾，作为输入法的定位点。
 * 找不到输入框时不干预，保持 xterm 默认行为。
 */
export function findKimiInputAnchor(term: Terminal): { row: number; col: number } | null {
  const buf = term.buffer.active;
  const reusableCell = buf.getNullCell();
  for (let y = term.rows - 1; y >= 1; y--) {
    const border = buf.getLine(buf.viewportY + y);
    const text = border?.translateToString(true).trim() ?? '';
    if (text.length < 8 || !/^[╰└╚]?[─━═╌┄-]{6,}[╯┘╝]?$/.test(text)) continue;
    const line = buf.getLine(buf.viewportY + y - 1);
    if (!line) return null;
    let col = 0;
    for (let x = 0; x < line.length; x++) {
      const cell = line.getCell(x, reusableCell);
      const ch = cell?.getChars() ?? '';
      if (cell && ch && ch !== ' ' && ch !== '│' && ch !== '┃') col = x + Math.max(cell.getWidth(), 1);
    }
    return { row: y - 1, col };
  }
  return null;
}

/**
 * Pi 隐藏真实光标，在输入框里画一个反色空格作为光标，真实光标则停在行尾之外。
 * 输入框夹在两条整行横线之间：自下而上找到相邻两条横线，取其间的反色单元格作为定位点。
 */
export function findPiInputAnchor(term: Terminal): { row: number; col: number } | null {
  const buf = term.buffer.active;
  const reusableCell = buf.getNullCell();
  const isBorder = (y: number) => /^[─━═]{20,}$/.test(buf.getLine(buf.viewportY + y)?.translateToString(true).trim() ?? '');
  let lower = -1;
  for (let y = term.rows - 1; y >= 0; y--) {
    if (!isBorder(y)) continue;
    if (lower >= 0) {
      for (let r = y + 1; r < lower; r++) {
        const line = buf.getLine(buf.viewportY + r);
        for (let x = 0; line && x < line.length; x++) {
          if (line.getCell(x, reusableCell)?.isInverse()) return { row: r, col: x };
        }
      }
    }
    lower = y;
  }
  return null;
}

export type InputAnchorFinder = (term: Terminal) => { row: number; col: number } | null;

/**
 * 通用规则：多数 TUI（Claude Code、Qwen Code 等基于 Ink 的 CLI）会隐藏真实光标，在输入框里画一个反色单元格当光标，
 * 真实光标停在屏幕末尾，输入法组合文字因此跑到输入框后面。真实光标隐藏时，自下而上取第一个孤立的反色单元格；
 * 光标可见（如 Codex）或找不到时返回 null，保持 xterm 默认行为。
 */
export function findDrawnCursorAnchor(term: Terminal): { row: number; col: number } | null {
  const core = (term as unknown as { _core?: { coreService?: { isCursorHidden?: boolean } } })._core;
  if (!core?.coreService?.isCursorHidden) return null;
  const buf = term.buffer.active;
  const reusableCell = buf.getNullCell();
  for (let y = term.rows - 1; y >= 0; y--) {
    const line = buf.getLine(buf.viewportY + y);
    if (!line) continue;
    for (let x = 0; x < line.length; x++) {
      if (!line.getCell(x, reusableCell)?.isInverse()) continue;
      if (x > 0 && line.getCell(x - 1, reusableCell)?.isInverse()) continue;
      if (line.getCell(x + 1, reusableCell)?.isInverse()) continue;
      return { row: y, col: x };
    }
  }
  return null;
}

/** 各 CLI 专用的输入法定位点查找方式，未列出的 CLI 使用 findDrawnCursorAnchor 通用规则。 */
export const IME_ANCHOR_FINDERS: Record<string, InputAnchorFinder> = {
  kimi: findKimiInputAnchor,
  pi: findPiInputAnchor,
};

export function attachImeAnchor(term: Terminal, host: HTMLElement, find: InputAnchorFinder): () => void {
  const textarea = term.textarea;
  const root = term.element;
  if (!textarea || !root) return () => {};
  // xterm 在重绘、光标移动和组合输入的延时回调里都会把 textarea 的内联 left/top 写回真实光标，
  // 输入法恰好在这些回写之后读取位置。这里不再和它抢写内联样式，
  // 改由 index.css 的 .ime-anchored 规则用 !important 读取下面两个变量，xterm 的回写因此不生效。
  let screen: HTMLElement | null = null;
  let screenWidth = 0;
  let screenHeight = 0;
  let resizeObserver: ResizeObserver | null = null;
  let rafId = 0;
  let lastLeft = '';
  let lastTop = '';
  let wasAnchored = false;

  const ensureScreen = () => {
    if (screen) return screen;
    screen = host.querySelector<HTMLElement>('.xterm-screen');
    if (screen && typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        if (!screen) return;
        screenWidth = screen.clientWidth;
        screenHeight = screen.clientHeight;
      });
      resizeObserver.observe(screen);
    }
    return screen;
  };

  const placeNow = () => {
    rafId = 0;
    if (host.style.display === 'none') return;
    const targetScreen = ensureScreen();
    const width = screenWidth || targetScreen?.clientWidth || 0;
    const height = screenHeight || targetScreen?.clientHeight || 0;
    const anchor = width > 0 ? find(term) : null;
    if (!targetScreen || !anchor || !width) {
      if (wasAnchored) {
        root.classList.remove('ime-anchored');
        wasAnchored = false;
        lastLeft = '';
        lastTop = '';
      }
      return;
    }
    const left = `${(anchor.col * width) / term.cols}px`;
    const top = `${(anchor.row * height) / term.rows}px`;
    if (left !== lastLeft) {
      root.style.setProperty('--ime-left', left);
      lastLeft = left;
    }
    if (top !== lastTop) {
      root.style.setProperty('--ime-top', top);
      lastTop = top;
    }
    if (!wasAnchored) {
      root.classList.add('ime-anchored');
      wasAnchored = true;
    }
  };

  const schedulePlace = () => {
    if (host.style.display === 'none' || document.activeElement !== textarea) return;
    if (!rafId) rafId = requestAnimationFrame(placeNow);
  };

  const renderDisposable = term.onRender(schedulePlace);
  const cursorDisposable = term.onCursorMove(schedulePlace);
  textarea.addEventListener('focus', placeNow);
  textarea.addEventListener('compositionstart', placeNow);
  textarea.addEventListener('compositionupdate', placeNow);
  return () => {
    if (rafId) cancelAnimationFrame(rafId);
    resizeObserver?.disconnect();
    renderDisposable.dispose();
    cursorDisposable.dispose();
    textarea.removeEventListener('focus', placeNow);
    textarea.removeEventListener('compositionstart', placeNow);
    textarea.removeEventListener('compositionupdate', placeNow);
  };
}

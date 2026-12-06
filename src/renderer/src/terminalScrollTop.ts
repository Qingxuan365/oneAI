import type { IBuffer, Terminal } from '@xterm/xterm';

/**
 * 全屏备用屏（alternate screen）CLI 的跳顶 / 跳底按键映射：
 * - claude: Claude Code 全屏模式支持 Ctrl+Home / Ctrl+End
 * - opencode: OpenCode TUI 官方默认 keybinds 为 messages_first = "ctrl+g,home"、messages_last = "ctrl+alt+g,end"
 * 其余未确认提供独立全局跳顶键的备用屏 CLI（如 codex 备用屏、kimi）不盲发按键，避免与输入框光标或状态冲突。
 */
export interface AltScrollKeys {
  top: string;
  bottom: string;
}

export const ALT_SCROLL_KEYS: Readonly<Record<string, AltScrollKeys>> = {
  claude: { top: '\x1b[1;5H', bottom: '\x1b[1;5F' },
  opencode: { top: '\x07', bottom: '\x1b\x07' },
};

export function altScrollKeysFor(cliId?: string): AltScrollKeys | null {
  return cliId ? ALT_SCROLL_KEYS[cliId] ?? null : null;
}

/**
 * 「回到顶部 / 回到底部」的动画：先用缓出曲线把视口逐帧滚到目标位置，再让终端内容向反方向弹一下回位（回弹效果）。
 * 系统开启「减少动态效果」时直接跳转、不回弹。
 */

const SCROLL_MS = 360;
const TOP_BOUNCE_CLASS = 'terminal-top-bounce';
const BOTTOM_BOUNCE_CLASS = 'terminal-bottom-bounce';
const BOTTOM_GLIDE_CLASS = 'terminal-bottom-glide';
const MOTION_CLASSES = [TOP_BOUNCE_CLASS, BOTTOM_BOUNCE_CLASS, BOTTOM_GLIDE_CLASS] as const;
const BOUNCE_MS = 420; // 与 index.css 里 .terminal-top-bounce / .terminal-bottom-bounce 的动画时长一致
const GLIDE_MS = 520; // 与 index.css 里 .terminal-bottom-glide 的动画时长一致
const running = new WeakMap<Terminal, number>();
const bounceTimers = new WeakMap<HTMLElement, number>();

/**
 * 视口上方（第 0 行到 viewportY - 1 行）是否有非空白内容。
 * ConPTY 清屏会把整屏空行推进回滚区，只看有没有回滚区会在内容不足一屏时误显示「回到顶部」。
 * 最多检查 maxLines 行，超过时视为有内容。
 */
export function hasContentAbove(buf: Pick<IBuffer, 'getLine'>, viewportY: number, maxLines = 5000): boolean {
  const end = Math.min(viewportY, maxLines);
  for (let y = 0; y < end; y++) {
    if (buf.getLine(y)?.translateToString(true).trim()) return true;
  }
  return viewportY > maxLines;
}

export function easeOutCubic(progress: number): number {
  const p = Math.min(1, Math.max(0, progress));
  return 1 - (1 - p) ** 3;
}

function prefersReducedMotion(): boolean {
  return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
}

function playMotion(element: HTMLElement, className: string, durationMs: number): void {
  if (prefersReducedMotion()) return;
  element.classList.remove(...MOTION_CLASSES);
  // 强制回流，让连续点击时动画能重新开始
  void element.offsetWidth;
  element.classList.add(className);
  // 后台窗口可能不触发 animationend，用略长于动画时长的定时器兜底移除
  const timer = bounceTimers.get(element);
  if (timer !== undefined) window.clearTimeout(timer);
  bounceTimers.set(element, window.setTimeout(() => {
    bounceTimers.delete(element);
    element.classList.remove(...MOTION_CLASSES);
  }, durationMs + 80));
}

/** 让元素播放一次顶部回弹动画（动画关键帧在 index.css 的 .terminal-top-bounce） */
export function playTopBounce(element: HTMLElement): void {
  playMotion(element, TOP_BOUNCE_CLASS, BOUNCE_MS);
}

/** 让元素播放一次底部回弹动画（动画关键帧在 index.css 的 .terminal-bottom-bounce） */
export function playBottomBounce(element: HTMLElement): void {
  playMotion(element, BOTTOM_BOUNCE_CLASS, BOUNCE_MS);
}

/** 备用屏一步跳到底部时，播放一次缓动滑入 + 触底回弹动画（动画关键帧在 index.css 的 .terminal-bottom-glide） */
export function playBottomGlide(element: HTMLElement): void {
  playMotion(element, BOTTOM_GLIDE_CLASS, GLIDE_MS);
}

export function animateScrollToTop(term: Terminal, container: HTMLElement): void {
  const previous = running.get(term);
  if (previous !== undefined) cancelAnimationFrame(previous);
  const start = term.buffer.active.viewportY;
  if (start <= 0 || prefersReducedMotion()) {
    running.delete(term);
    term.scrollToTop();
    playTopBounce(container);
    return;
  }
  const startedAt = performance.now();
  const step = (now: number) => {
    if (term.buffer.active.type !== 'normal') {
      running.delete(term);
      return;
    }
    const progress = (now - startedAt) / SCROLL_MS;
    if (progress >= 1) {
      running.delete(term);
      term.scrollToTop();
      playTopBounce(container);
      return;
    }
    term.scrollToLine(Math.round(start * (1 - easeOutCubic(progress))));
    running.set(term, requestAnimationFrame(step));
  };
  running.set(term, requestAnimationFrame(step));
}

export function animateScrollToBottom(term: Terminal, container: HTMLElement): void {
  const previous = running.get(term);
  if (previous !== undefined) cancelAnimationFrame(previous);
  const start = term.buffer.active.viewportY;
  const initialTarget = term.buffer.active.baseY;
  if (start >= initialTarget || prefersReducedMotion()) {
    running.delete(term);
    term.scrollToBottom();
    playBottomBounce(container);
    return;
  }
  const startedAt = performance.now();
  const step = (now: number) => {
    const buf = term.buffer.active;
    if (buf.type !== 'normal') {
      running.delete(term);
      return;
    }
    const progress = (now - startedAt) / SCROLL_MS;
    if (progress >= 1) {
      running.delete(term);
      term.scrollToBottom();
      playBottomBounce(container);
      return;
    }
    // 动画期间终端可能仍在输出，每帧以最新 baseY 为终点
    const target = buf.baseY;
    term.scrollToLine(Math.round(start + (target - start) * easeOutCubic(progress)));
    running.set(term, requestAnimationFrame(step));
  };
  running.set(term, requestAnimationFrame(step));
}

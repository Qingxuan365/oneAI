import { useCallback, useEffect, useRef, useState } from 'react';
import type React from 'react';
import { findDefinition, identifierAt, type DefinitionLocation } from '../../../shared/definition';
import { buildDefinitionRequest, type DefinitionRequest } from '../../../shared/definitionRequest';
import { t } from '../i18n';

const LINK_HIGHLIGHT = 'preview-definition-link';
const FLASH_CLASS = 'preview-definition-flash';
const FLASH_MS = 1200;
const MAX_HISTORY = 50;
const NOTICE_MS = 2200;

interface PointHit {
  line: number;
  col: number;
  lineEl: HTMLElement;
}

/** 行元素里第 [start, end) 个字符对应的 Range（行内可能被高亮拆成多个文本节点） */
function rangeInLine(lineEl: HTMLElement, start: number, end: number): Range | null {
  const walker = document.createTreeWalker(lineEl, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  let offset = 0;
  let started = false;
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    const len = node.data.length;
    if (!started && start <= offset + len) { range.setStart(node, start - offset); started = true; }
    if (started && end <= offset + len) { range.setEnd(node, end - offset); return range; }
    offset += len;
  }
  return null;
}

/** 屏幕坐标落在哪一行的第几个字符；不在源码行上（如删除行、空白处）时返回 null */
function hitAt(container: HTMLElement, x: number, y: number): PointHit | null {
  const caret = document.caretRangeFromPoint?.(x, y);
  if (!caret || !container.contains(caret.startContainer)) return null;
  const lineEl = (caret.startContainer.nodeType === Node.TEXT_NODE ? caret.startContainer.parentElement : caret.startContainer as Element)
    ?.closest<HTMLElement>('[data-preview-line]');
  if (!lineEl || !container.contains(lineEl)) return null;
  const walker = document.createTreeWalker(lineEl, NodeFilter.SHOW_TEXT);
  let col = 0;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node === caret.startContainer) return { line: Number(lineEl.dataset.previewLine) - 1, col: col + caret.startOffset, lineEl };
    col += (node as Text).data.length;
  }
  return null;
}

const pointInRange = (range: Range, x: number, y: number) =>
  [...range.getClientRects()].some((r) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom);

const samePath = (a: string, b: string) => a.replace(/\\/g, '/').toLowerCase() === b.replace(/\\/g, '/').toLowerCase();

/** 返回记录：所在文件与滚动位置 */
interface HistoryEntry {
  path: string;
  scrollTop: number;
}

/** 换文件后要做的事：选中定义处的名字，或恢复返回前的滚动位置 */
type Pending = { path: string; select: DefinitionLocation } | { path: string; scrollTop: number };

interface Found {
  range: Range;
  /** 当前文件里的定义 */
  local: DefinitionLocation | null;
  /** 需要到别的文件里找时的请求 */
  request: DefinitionRequest | null;
}

export interface DefinitionJumpOptions {
  /** 任务目录：跨文件查找只在这里面进行 */
  cwd?: string;
  /** 打开另一个文件并定位到某行（从 1 开始）；不提供时只在当前文件内跳转 */
  onNavigate?: (path: string, line?: number) => void;
}

/**
 * 文件预览里的「跳转到定义」：按住 Ctrl（macOS 为 Cmd）悬停时给能跳转的名字加下划线，
 * 单击跳到定义并选中它——当前文件里的直接跳，从别的模块导入的（TS / JS、Python、Go、Java）打开对应文件；
 * Alt+← 回到跳转前的位置，跨文件时回到原来的文件。
 */
export function usePreviewDefinitionJump(
  scrollRef: React.RefObject<HTMLElement>,
  lines: string[],
  filePath: string,
  enabled: boolean,
  { cwd, onNavigate }: DefinitionJumpOptions = {},
) {
  const history = useRef<HistoryEntry[]>([]);
  const pending = useRef<Pending | null>(null);
  const hoverFrame = useRef(0);
  const flashTimer = useRef(0);
  const noticeTimer = useRef(0);
  const clickSeq = useRef(0);
  const [notice, setNotice] = useState<string | null>(null);
  const crossFile = Boolean(cwd && onNavigate && window.electronAPI?.locateDefinition);

  const clearHover = useCallback(() => {
    cancelAnimationFrame(hoverFrame.current);
    CSS.highlights?.delete(LINK_HIGHLIGHT);
    if (scrollRef.current) delete scrollRef.current.dataset.definitionHover;
  }, [scrollRef]);

  const showNotice = useCallback((text: string) => {
    setNotice(text);
    window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setNotice(null), NOTICE_MS);
  }, []);

  /** 坐标处可跳转的名字：返回名字的 Range、当前文件里的定义与跨文件请求 */
  const resolve = useCallback((x: number, y: number): Found | null => {
    const container = scrollRef.current;
    if (!enabled || !container) return null;
    const hit = hitAt(container, x, y);
    if (!hit) return null;
    const word = identifierAt(lines[hit.line] ?? '', hit.col);
    const range = word && rangeInLine(hit.lineEl, word.start, word.end);
    if (!range || !pointInRange(range, x, y)) return null;
    const local = findDefinition(lines, hit.line, hit.col, filePath);
    const request = crossFile ? buildDefinitionRequest(lines, hit.line, hit.col, filePath) : null;
    return local || request ? { range, local, request } : null;
  }, [scrollRef, enabled, lines, filePath, crossFile]);

  /** 选中当前文件某处的名字并闪一下所在行 */
  const reveal = useCallback((target: DefinitionLocation) => {
    const container = scrollRef.current;
    const lineEl = container?.querySelector<HTMLElement>(`[data-preview-line="${target.line + 1}"]`);
    if (!container || !lineEl) return false;
    lineEl.scrollIntoView({ block: 'center' });
    const range = target.end > target.start ? rangeInLine(lineEl, target.start, target.end) : null;
    if (range) {
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
    }
    container.querySelectorAll(`.${FLASH_CLASS}`).forEach((el) => el.classList.remove(FLASH_CLASS));
    lineEl.classList.add(FLASH_CLASS);
    window.clearTimeout(flashTimer.current);
    flashTimer.current = window.setTimeout(() => lineEl.classList.remove(FLASH_CLASS), FLASH_MS);
    return true;
  }, [scrollRef]);

  const remember = useCallback(() => {
    const scrollTop = scrollRef.current?.scrollTop ?? 0;
    history.current = [...history.current.slice(-(MAX_HISTORY - 1)), { path: filePath, scrollTop }];
  }, [scrollRef, filePath]);

  const jumpLocal = useCallback((target: DefinitionLocation) => {
    if (!scrollRef.current?.querySelector(`[data-preview-line="${target.line + 1}"]`)) return;
    remember();
    reveal(target);
  }, [scrollRef, remember, reveal]);

  const jumpCrossFile = useCallback(async (found: Found) => {
    const seq = ++clickSeq.current;
    const fromFile = filePath;
    const locate = (request: DefinitionRequest) => window.electronAPI.locateDefinition!(cwd as string, fromFile, request).catch(() => null);
    const request = found.request;
    // 导入的名字优先去被导入的文件找；同包查找只在当前文件里没有定义时进行
    let target = request?.scope === 'module' ? await locate(request) : null;
    if (seq !== clickSeq.current) return;
    if (!target && found.local) { jumpLocal(found.local); return; }
    if (!target && request?.scope === 'package') target = await locate(request);
    if (seq !== clickSeq.current) return;
    if (!target) { showNotice(t('当前项目里没有找到这个定义')); return; }
    const location = { line: target.line, start: target.start, end: target.end };
    if (target.sameFile) { jumpLocal(location); return; }
    remember();
    pending.current = { path: target.path, select: location };
    onNavigate?.(target.path, target.line + 1);
  }, [filePath, cwd, jumpLocal, showNotice, remember, onNavigate]);

  const onMouseMove = useCallback((event: React.MouseEvent) => {
    if (!enabled) return;
    if (!(event.ctrlKey || event.metaKey)) { clearHover(); return; }
    const { clientX, clientY } = event;
    cancelAnimationFrame(hoverFrame.current);
    hoverFrame.current = requestAnimationFrame(() => {
      const found = resolve(clientX, clientY);
      const container = scrollRef.current;
      if (!found || !container) { clearHover(); return; }
      CSS.highlights?.set(LINK_HIGHLIGHT, new Highlight(found.range));
      container.dataset.definitionHover = 'true';
    });
  }, [enabled, resolve, clearHover, scrollRef]);

  const onMouseDown = useCallback((event: React.MouseEvent) => {
    if (!enabled || event.button !== 0 || !(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey) return;
    const found = resolve(event.clientX, event.clientY);
    if (!found) return;
    // 不让这次按下改动选区，跳转后选中定义处的名字
    event.preventDefault();
    clearHover();
    if (found.request) void jumpCrossFile(found);
    else if (found.local) jumpLocal(found.local);
  }, [enabled, resolve, clearHover, jumpCrossFile, jumpLocal]);

  /** Alt+← 回到跳转前的位置；处理了返回 true */
  const goBack = useCallback((event: React.KeyboardEvent): boolean => {
    if (!enabled || !event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.key !== 'ArrowLeft') return false;
    const previous = history.current.pop();
    if (!previous || !scrollRef.current) return false;
    event.preventDefault();
    if (samePath(previous.path, filePath)) {
      scrollRef.current.scrollTop = previous.scrollTop;
    } else if (onNavigate) {
      pending.current = { path: previous.path, scrollTop: previous.scrollTop };
      onNavigate(previous.path);
    }
    return true;
  }, [enabled, scrollRef, filePath, onNavigate]);

  // 跨文件跳转后，新文件内容渲染出来再选中定义或恢复滚动位置（排在预览面板自己的定位之后）
  useEffect(() => {
    const next = pending.current;
    if (!next || !enabled || !samePath(next.path, filePath) || lines.length === 0) return;
    pending.current = null;
    const frame = requestAnimationFrame(() => {
      if ('select' in next) reveal(next.select);
      else if (scrollRef.current) scrollRef.current.scrollTop = next.scrollTop;
    });
    return () => cancelAnimationFrame(frame);
  }, [enabled, filePath, lines, reveal, scrollRef]);

  // 松开 Ctrl、窗口失焦或换文件时去掉下划线
  useEffect(() => {
    const onKeyUp = (event: KeyboardEvent) => { if (event.key === 'Control' || event.key === 'Meta') clearHover(); };
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearHover);
    return () => {
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearHover);
      clearHover();
    };
  }, [clearHover]);
  useEffect(() => { clearHover(); }, [filePath, clearHover]);
  // 没有跨文件跳转能力时（如没有任务目录），返回记录只在当前文件内有意义
  useEffect(() => { if (!onNavigate) history.current = []; }, [filePath, onNavigate]);
  useEffect(() => () => {
    window.clearTimeout(flashTimer.current);
    window.clearTimeout(noticeTimer.current);
  }, []);

  return { onMouseMove, onMouseDown, onMouseLeave: clearHover, goBack, notice };
}

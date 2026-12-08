import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import {
  buildSelectionPrompt, lineRangeOfOffsets, locateLinesInSource,
  type PreviewSelection, type TerminalPrompt,
} from '../previewSelection';

export type SelectionSendFeedback = 'sent' | 'empty' | 'no-task';

interface Options {
  scrollRef: RefObject<HTMLElement>;
  textareaRef: RefObject<HTMLTextAreaElement>;
  /** 正在编辑时 textarea 的内容（换行已统一为 \n） */
  editingContent?: string;
  /** 渲染视图里把选中文字定位回源码行用的原文 */
  source?: string;
  cwd: string;
  filePath: string;
  onSendPrompt?: (prompt: TerminalPrompt) => boolean | Promise<boolean>;
}

/** 源码视图里一个位置所在的行号：逐行渲染的行带 data-preview-line，大文件的块带 data-preview-chunk（块首行号） */
function lineAt(node: Node, offset: number): number | undefined {
  const el = (node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement)
    ?.closest('[data-preview-line],[data-preview-chunk]');
  if (!el) return undefined;
  const line = el.getAttribute('data-preview-line');
  if (line) return Number(line);
  const range = document.createRange();
  range.setStart(el, 0);
  range.setEnd(node, offset);
  return Number(el.getAttribute('data-preview-chunk')) + (range.toString().match(/\n/g)?.length ?? 0);
}

function readDomSelection(container: HTMLElement): PreviewSelection | null {
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0);
  if (!container.contains(range.commonAncestorContainer)) return null;
  const text = selection.toString();
  const startLine = lineAt(range.startContainer, range.startOffset);
  let endLine = lineAt(range.endContainer, range.endOffset);
  // 选到下一行行首（三击选整行时常见）不算进下一行
  if (startLine && endLine && endLine > startLine && text.endsWith('\n')) endLine--;
  return { text, startLine, endLine };
}

function readFrameSelection(container: HTMLElement, source?: string): PreviewSelection | null {
  const frame = container.querySelector<HTMLIFrameElement>('iframe[data-markdown-preview]');
  const text = frame?.contentWindow?.getSelection()?.toString() ?? '';
  if (!text.trim()) return null;
  return { text, ...(source ? locateLinesInSource(source, text) : undefined) };
}

/**
 * 文件预览「发送选中内容到任务」：按当前视图读取选区（编辑框、源码行、Markdown 渲染页），
 * 生成带 `路径:行号` 的提示词交给任务终端，并返回一个短暂显示的结果提示。
 */
export function usePreviewSelectionSend({ scrollRef, textareaRef, editingContent, source, cwd, filePath, onSendPrompt }: Options) {
  const [feedback, setFeedback] = useState<SelectionSendFeedback | null>(null);
  const timerRef = useRef<number>();
  useEffect(() => () => window.clearTimeout(timerRef.current), []);

  const show = useCallback((value: SelectionSendFeedback) => {
    setFeedback(value);
    window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setFeedback(null), 1800);
  }, []);

  const readSelection = useCallback(() => {
    let selection: PreviewSelection | null = null;
    const textarea = textareaRef.current;
    if (editingContent !== undefined && textarea) {
      const { selectionStart: start, selectionEnd: end } = textarea;
      if (end > start) selection = { text: editingContent.slice(start, end), ...lineRangeOfOffsets(editingContent, start, end) };
    } else if (scrollRef.current) {
      selection = readFrameSelection(scrollRef.current, source) ?? readDomSelection(scrollRef.current);
    }
    return selection;
  }, [textareaRef, editingContent, scrollRef, source]);

  const send = useCallback(async () => {
    if (!onSendPrompt) return;
    const selection = readSelection();
    const prompt = selection && buildSelectionPrompt(selection, filePath, cwd);
    if (!prompt) { show('empty'); return; }
    const ok = await Promise.resolve().then(() => onSendPrompt(prompt)).catch(() => false);
    show(ok ? 'sent' : 'no-task');
  }, [onSendPrompt, readSelection, filePath, cwd, show]);

  return { send, feedback, readSelection };
}

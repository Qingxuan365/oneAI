import { useDeferredValue, useMemo, useRef, useState, type KeyboardEvent, type RefObject, type UIEvent } from 'react';
import { highlightPreview } from '../previewHighlight';
import { t } from '../i18n';

interface Props {
  content: string;
  file: string;
  textareaRef: RefObject<HTMLTextAreaElement>;
  disabled: boolean;
  onChange: (content: string) => void;
  onScroll?: (event: UIEvent<HTMLTextAreaElement>) => void;
  split?: boolean;
}

export function PreviewSourceEditor({ content, file, textareaRef, disabled, onChange, onScroll, split }: Props) {
  const gutter = useRef<HTMLDivElement>(null);
  const backdrop = useRef<HTMLPreElement>(null);
  const deferred = useDeferredValue(content);
  const tokens = useMemo(() => highlightPreview(deferred, file), [deferred, file]);
  const numbers = useMemo(() => Array.from({ length: content.split('\n').length }, (_, index) => index + 1).join('\n'), [content]);
  const [completion, setCompletion] = useState<{ start: number; end: number; items: string[]; selected: number } | null>(null);
  const hasHighlight = Boolean(tokens && deferred === content && tokens.length <= 5000);

  const insert = (start: number, end: number, text: string) => {
    const input = textareaRef.current;
    if (!input) return;
    input.focus();
    input.setSelectionRange(start, end);
    // Chromium's native insertion keeps indentation and completions in the undo history.
    if (!input.ownerDocument.execCommand('insertText', false, text)) {
      input.setRangeText(text, start, end, 'end');
      onChange(input.value);
    }
  };
  const choose = (index: number) => {
    if (!completion) return;
    const { start, end, items } = completion;
    setCompletion(null);
    insert(start, end, items[index]);
  };
  const handleKey = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing) return;
    const input = event.currentTarget;
    const { selectionStart: start, selectionEnd: end } = input;
    if ((event.ctrlKey || event.metaKey) && event.code === 'Space') {
      event.preventDefault();
      const prefix = content.slice(0, start).match(/[\p{L}\p{N}_$]+$/u)?.[0] ?? '';
      const suffix = content.slice(end).match(/^[\p{L}\p{N}_$]+/u)?.[0] ?? '';
      const items = new Set<string>();
      if (prefix && start === end) {
        for (const [word] of content.matchAll(/[\p{L}_$][\p{L}\p{N}_$]*/gu)) {
          if (word.startsWith(prefix) && word !== prefix && word !== prefix + suffix) items.add(word);
          if (items.size === 8) break;
        }
      }
      setCompletion({ start: start - prefix.length, end: end + suffix.length, items: [...items], selected: 0 });
      return;
    }
    if (completion) {
      if (event.key === 'Escape') {
        event.preventDefault(); event.stopPropagation(); setCompletion(null); return;
      }
      const count = completion.items.length;
      if (count && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
        event.preventDefault();
        const delta = event.key === 'ArrowDown' ? 1 : -1;
        setCompletion({ ...completion, selected: (completion.selected + count + delta) % count });
        return;
      }
      if (count && (event.key === 'Enter' || (event.key === 'Tab' && !event.shiftKey))) {
        event.preventDefault(); choose(completion.selected); return;
      }
      setCompletion(null);
    }
    if (event.key === 'Enter' && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey) {
      const lineStart = start === 0 ? 0 : content.lastIndexOf('\n', start - 1) + 1;
      const line = content.slice(lineStart, start);
      const leading = line.match(/^[\t ]*/)?.[0] ?? '';
      const opensBlock = /[{[(]\s*$/.test(line) || (/\.pyw?$/i.test(file) && /:\s*$/.test(line));
      const indent = opensBlock ? (leading.includes('\t') || /\.go$/i.test(file) ? '\t' : /\.[cm]?[jt]sx?$/i.test(file) ? '  ' : '    ') : '';
      if (leading || indent) { event.preventDefault(); insert(start, end, '\n' + leading + indent); }
    }
  };

  const metrics = 'preview-code-size m-0 whitespace-pre py-3 font-mono leading-relaxed [tab-size:4]';
  return <div className="relative flex h-full min-h-0 min-w-0" data-preview-source-editor>
    <div className="shrink-0 overflow-hidden border-r border-line/70 bg-panel/60 text-right text-fg-faint" aria-hidden="true" ref={gutter}>
      <div className={`${metrics} px-2 tabular-nums`}>{numbers}</div>
    </div>
    <div className="relative min-w-0 flex-1">
      <pre aria-hidden="true" ref={backdrop} className={`preview-code pointer-events-none absolute inset-0 overflow-hidden px-3 ${metrics} ${hasHighlight ? '' : 'invisible'}`}>
        {hasHighlight && tokens?.map((line, index) => <div key={index}>
          {line.length === 0 ? ' ' : line.map((token, part) => <span className={token.className} key={part}>{token.text}</span>)}
        </div>)}
      </pre>
      <textarea ref={textareaRef} data-markdown-split-source={split || undefined} aria-label={t('编辑文件内容')} value={content}
        disabled={disabled} spellCheck={false} wrap="off" autoFocus={!split}
        onChange={(event) => { setCompletion(null); onChange(event.target.value); }}
        onClick={() => setCompletion(null)} onBlur={() => setCompletion(null)} onKeyDown={handleKey}
        onScroll={(event) => {
          if (gutter.current) gutter.current.scrollTop = event.currentTarget.scrollTop;
          if (backdrop.current) {
            backdrop.current.scrollTop = event.currentTarget.scrollTop;
            backdrop.current.scrollLeft = event.currentTarget.scrollLeft;
          }
          onScroll?.(event);
        }}
        className={`absolute inset-0 h-full w-full resize-none select-text bg-transparent px-3 outline-none ${metrics} ${hasHighlight ? 'text-transparent caret-fg selection:bg-accent/40 selection:text-fg' : 'text-fg'}`} />
      {completion && <div className="absolute bottom-4 left-3 z-10 max-w-[90%] rounded border border-line bg-panel p-1 text-xs shadow-lg" aria-label={t('补全建议')}>
        {completion.items.length === 0 && <span className="px-2 text-fg-muted">{t('当前文件没有匹配的标识符')}</span>}
        {completion.items.map((item, index) => <button key={item} type="button" tabIndex={-1}
          className={`block w-full truncate px-2 py-1 text-left font-mono ${index === completion.selected ? 'bg-selected text-fg' : 'text-fg-muted'}`}
          onMouseDown={(event) => event.preventDefault()} onClick={() => choose(index)}>{item}</button>)}
      </div>}
    </div>
  </div>;
}

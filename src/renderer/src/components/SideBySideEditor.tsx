import { useEffect, useRef, useState, type RefObject } from 'react';
import { MarkdownPreview } from './MarkdownPreview';
import type { getPreviewColors } from '../previewColors';
import { t } from '../i18n';

interface Props {
  content: string;
  onChange: (value: string) => void;
  textareaRef: RefObject<HTMLTextAreaElement>;
  disabled: boolean;
  name: string;
  baseUrl?: string;
  previewColors?: ReturnType<typeof getPreviewColors>;
}

function synchronize(source: Element, target: Element) {
  const sourceRange = source.scrollHeight - source.clientHeight;
  const targetRange = target.scrollHeight - target.clientHeight;
  if (sourceRange <= 0 || targetRange <= 0) return;
  target.scrollTop = source.scrollTop / sourceRange * targetRange;
}

export function SideBySideEditor({ content, onChange, textareaRef, disabled, name, baseUrl, previewColors }: Props) {
  const [preview, setPreview] = useState(content);
  const previewRef = useRef<Element | null>(null);
  const unsubscribe = useRef<(() => void) | null>(null);
  const programmed = useRef<{ node: Element; top: number } | null>(null);
  useEffect(() => {
    const timer = window.setTimeout(() => setPreview(content), 120);
    return () => window.clearTimeout(timer);
  }, [content]);
  useEffect(() => () => unsubscribe.current?.(), []);

  const updateScroll = (source: Element, target: Element) => {
    if (programmed.current?.node === source && Math.abs(programmed.current.top - source.scrollTop) < 1) return;
    const top = target.scrollTop;
    synchronize(source, target);
    if (top !== target.scrollTop) programmed.current = { node: target, top: target.scrollTop };
  };
  const connect = (frame: HTMLIFrameElement) => {
    unsubscribe.current?.();
    const scroll = frame.contentDocument?.scrollingElement;
    const target = frame.contentWindow;
    previewRef.current = scroll ?? null;
    if (!scroll || !target) return;
    const syncEditor = () => { if (textareaRef.current) updateScroll(scroll, textareaRef.current); };
    target.addEventListener('scroll', syncEditor, { passive: true });
    unsubscribe.current = () => target.removeEventListener('scroll', syncEditor);
    if (textareaRef.current) updateScroll(textareaRef.current, scroll);
  };

  return <div data-markdown-split className="grid h-full min-h-0 grid-cols-2 divide-x divide-line/70">
    <textarea ref={textareaRef} data-markdown-split-source aria-label={t('编辑文件内容')} value={content} disabled={disabled}
      onChange={(event) => onChange(event.target.value)} spellCheck={false}
      onScroll={(event) => { if (previewRef.current) updateScroll(event.currentTarget, previewRef.current); }}
      className="preview-code-size h-full min-w-0 resize-none bg-transparent p-3 font-mono leading-relaxed text-fg outline-none" />
    <div className="min-h-0 min-w-0">
      <MarkdownPreview source={preview} name={name} baseUrl={baseUrl} previewColors={previewColors} onFrameLoad={connect} />
    </div>
  </div>;
}

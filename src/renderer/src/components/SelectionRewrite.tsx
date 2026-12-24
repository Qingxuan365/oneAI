import React, { useState } from 'react';
import { t } from '../i18n';
import { InsertCreativePrompt } from './CreativeTools';
import type { TerminalPrompt } from '../previewSelection';

interface Props {
  editor: React.RefObject<HTMLTextAreaElement>;
  content: string;
  disabled: boolean;
  change: (text: string) => void;
  send?: (prompt: TerminalPrompt) => boolean | Promise<boolean>;
}

export function SelectionRewrite({ editor, content, disabled, change, send }: Props) {
  const modes = [t('润色'), t('精简'), t('扩写'), t('纠错'), t('自定义改写')];
  const [mode, setMode] = useState(0);
  const [custom, setCustom] = useState('');
  const [range, setRange] = useState<{ start: number; end: number; source: string }>();
  const [warning, setWarning] = useState(false);
  const [reply, setReply] = useState('');
  const [done, setDone] = useState<number[]>([]);
  const instruction = mode === modes.length - 1 ? custom.trim() : modes[mode];
  const quote = range?.source.slice(range.start, range.end) ?? '';
  const parts = quote.split(/(\n[ \t]*\n+)/);
  const edits = reply.trim().split(/\n[ \t]*\n+/);
  const stale = range && range.source !== content;
  const prompt = instruction + '\n' + t('只返回改写正文，保持空行分段和 Markdown 格式，不修改文件。') + '\n\n' + quote;
  const accept = (index: number) => {
    if (!range || stale || disabled) return;
    const before = parts[index * 2];
    const start = range.start + parts.slice(0, index * 2).join('').length;
    const source = content.slice(0, start) + edits[index] + content.slice(start + before.length);
    change(source);
    if (done.length + 1 === edits.length) setRange(undefined);
    else {
      setRange({ ...range, source, end: range.end + edits[index].length - before.length });
      setDone([...done, index]);
    }
  };
  return <section data-rewrite className="max-h-[42%] shrink-0 space-y-2 overflow-auto border-b border-line px-3 py-2 text-xs">
    <div className="flex flex-wrap items-center gap-2">
      <button data-rewrite-start className="btn-secondary" disabled={disabled} onClick={() => {
        const el = editor.current;
        if (!el) return;
        const text = content.slice(el.selectionStart, el.selectionEnd);
        if (!text.trim()) { setWarning(true); return; }
        setRange({ start: el.selectionStart + text.length - text.trimStart().length, end: el.selectionEnd - text.length + text.trimEnd().length, source: content });
        setWarning(false); setReply(''); setDone([]);
      }}>{t('选区 AI 改写')}</button>
      {warning && <span role="alert">{t('请先在编辑器选中文字')}</span>}
      {range && <>
        <select aria-label={t('改写方式')} className="input w-auto" value={mode} onChange={e => setMode(Number(e.target.value))}>
          {modes.map((label, i) => <option key={label} value={i}>{label}</option>)}
        </select>
        {mode === modes.length - 1 && <input className="input" placeholder={t('创作要求')} value={custom} onChange={e => setCustom(e.target.value)} />}
        {instruction && !stale && !done.length && <InsertCreativePrompt key={prompt} text={prompt} send={send} />}
        <button className="btn-secondary" onClick={() => { setRange(undefined); setWarning(false); }}>{t('关闭')}</button>
      </>}
    </div>
    {range && (stale ? <p role="alert">{t('原稿已变化，请重新选择')}</p> : <>
      <textarea data-rewrite-reply className="input w-full" readOnly={!!done.length} placeholder={t('粘贴 AI 改稿，按空行逐段核对')} value={reply} onChange={e => setReply(e.target.value)} />
      {reply.trim() && edits.length !== (parts.length + 1) / 2 && <p role="alert">{t('段落数不一致，请调整空行')}</p>}
      {parts.map((part, i) => i % 2 === 0 && <div key={i} className="flex flex-wrap items-start gap-2 border-t border-line py-2">
        <p className="min-w-0 flex-1 whitespace-pre-wrap break-words">{part}</p>
        {edits.length === (parts.length + 1) / 2 && edits[i / 2]?.trim() && !done.includes(i / 2) && <>
          <p className="min-w-0 flex-1 whitespace-pre-wrap break-words text-accent">{edits[i / 2]}</p>
          <button data-accept-rewrite disabled={disabled} className="btn-primary" onClick={() => accept(i / 2)}>{t('接受此段')}</button>
        </>}
      </div>)}
    </>)}
  </section>;
}

import { useMemo, useState } from 'react';
import { Captions } from 'lucide-react';
import { applySubtitleTextEdits, extractEditableSubtitles, mapSubtitleText, type EditableSubtitleCue } from '../../../shared/subtitleEdits';
import { findTypographyIssues, fixTypography } from '../../../shared/cjkTypography';
import { formatMediaTime } from '../previewSelection';
import { t } from '../i18n';
import { Modal } from './Modal';

interface Props {
  cwd: string;
  file: string;
  original: string;
  startAt?: number;
  onClose: () => void;
  onSaved: () => void;
}

const PAGE_SIZE = 70;

export function SubtitleEditor({ cwd, file, original, startAt = -1, onClose, onSaved }: Props) {
  const cues = useMemo(() => extractEditableSubtitles(original, file), [original, file]);
  const initial = Math.max(0, cues.findIndex((cue) => Math.abs(cue.start - startAt) < 0.001));
  const [selected, setSelected] = useState(initial);
  const [page, setPage] = useState(Math.floor(initial / PAGE_SIZE));
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const [saving, setSaving] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const [error, setError] = useState('');
  const cue = cues[selected];
  const textOf = (item: EditableSubtitleCue) => drafts[item.offset] ?? item.text;
  const edits = Object.entries(drafts).map(([offset, text]) => ({ offset: Number(offset), text }));
  const issues = useMemo(() => cues.reduce((count, item) => {
    mapSubtitleText(file, drafts[item.offset] ?? item.text, (part) => { count += findTypographyIssues(part).length; return part; });
    return count;
  }, 0), [cues, drafts, file]);
  const pages = Math.max(1, Math.ceil(cues.length / PAGE_SIZE));
  const name = file.split(/[\\/]/).at(-1) ?? file;

  const change = (item: EditableSubtitleCue, text: string) => {
    setError('');
    setDrafts((old) => {
      if (text !== item.text) return { ...old, [item.offset]: text };
      const next = { ...old };
      delete next[item.offset];
      return next;
    });
  };
  const fixAll = () => setDrafts(Object.fromEntries(cues.flatMap((item) => {
    const fixed = mapSubtitleText(file, textOf(item), (part) => fixTypography(part));
    return fixed === item.text ? [] : [[item.offset, fixed]];
  })));
  const save = async () => {
    if (saving || !edits.length) return;
    if (applySubtitleTextEdits(original, file, edits) === null) { setError(t('请检查字幕正文，保留原有标签且避免空白行。')); return; }
    setSaving(true); setError('');
    try {
      const result = await window.electronAPI?.saveSubtitleEdits?.(cwd, file, original, edits);
      if (result?.ok) { onSaved(); onClose(); }
      else setError(result?.message || t('保存失败'));
    } catch { setError(t('保存失败')); }
    finally { setSaving(false); }
  };

  return <Modal isOpen title={t('编辑字幕')} titleId="subtitle-editor-title" icon={<Captions size={16} />}
    widthClass="max-w-3xl" closeDisabled={saving} onClose={() => { if (edits.length) setConfirmClose(true); else onClose(); }}
    footer={<button type="button" className="btn-primary" data-subtitle-save disabled={!edits.length || saving} onClick={() => void save()}>{t('保存文件')}</button>}>
    <div data-subtitle-editor className="space-y-3 text-ui">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span title={file} className="min-w-0 truncate text-fg-muted">{name}</span>
        <button type="button" className="btn-secondary" data-subtitle-fix disabled={!issues || saving} onClick={fixAll}>
          {t('修复字幕排版（{n} 处）', { n: issues })}
        </button>
      </div>
      {cue ? <div className="grid gap-3 sm:grid-cols-[minmax(140px,1fr)_minmax(0,2fr)]">
        <div className="space-y-2">
          <div className="max-h-52 overflow-auto rounded-lg border border-line/70">
            {cues.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).map((item, index) => {
              const position = page * PAGE_SIZE + index;
              return <button type="button" key={item.offset} aria-pressed={position === selected}
                onClick={() => setSelected(position)}
                className={`block w-full truncate px-2 py-1 text-left text-2xs ${position === selected ? 'bg-selected text-fg' : 'text-fg-muted hover:bg-hover'}`}>
                <span className="mr-2 tabular-nums text-accent">{formatMediaTime(item.start)}</span>{textOf(item)}
              </button>;
            })}
          </div>
          {pages > 1 && <div className="flex items-center justify-between gap-1 text-2xs">
            <button type="button" className="btn-ghost px-1.5 py-1" disabled={page === 0} onClick={() => setPage(page - 1)}>{t('上一页')}</button>
            <span>{page + 1} / {pages}</span>
            <button type="button" className="btn-ghost px-1.5 py-1" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>{t('下一页')}</button>
          </div>}
        </div>
        <label className="flex min-w-0 flex-col gap-1">
          {t('字幕正文')}
          <textarea data-subtitle-text className="input min-h-40 resize-y font-mono" disabled={saving} maxLength={16384}
            value={textOf(cue).replace(/\r\n?/g, '\n')} onChange={(event) => {
              const newline = cue.text.includes('\r\n') ? '\r\n' : cue.text.includes('\r') ? '\r' : '\n';
              change(cue, event.target.value.replace(/\n/g, newline));
            }} />
        </label>
      </div> : <p role="status" className="text-fg-muted">{t('未找到可编辑的字幕正文。')}</p>}
      {confirmClose && <div className="flex flex-wrap items-center gap-2 text-fg-muted">
        <span>{t('放弃未保存的修改并继续？')}</span>
        <button type="button" className="btn-danger" onClick={onClose}>{t('放弃修改')}</button>
        <button type="button" className="btn-secondary" onClick={() => setConfirmClose(false)}>{t('取消')}</button>
      </div>}
      {error && <p role="alert" className="text-danger">{error}</p>}
    </div>
  </Modal>;
}

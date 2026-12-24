import { useEffect, useState, type ReactNode, type RefObject } from 'react';
import { ChevronDown, MessageSquarePlus, SendHorizontal, Trash2 } from 'lucide-react';
import { MAX_ANNOTATIONS, MAX_ANNOTATION_NOTE, type AnnotationAnchor, type ReviewAnnotation } from '../../../shared/annotations';
import { annotationTime, buildReviewPrompt, sortAnnotations } from '../annotations';
import { useAnnotations } from '../hooks/useAnnotations';
import { t } from '../i18n';
import type { TerminalPrompt } from '../previewSelection';
import type { ReviewRequest } from '../hooks/useReviewDelivery';
import { ReviewApprovalDialog } from './ReviewApprovalDialog';

export interface ReviewTargets {
  tasks: { id: string; title: string; generation?: string | null; autoSubmit?: boolean }[];
  activeId: string | null;
  defaultId?: string;
  insert: (id: string, prompt: TerminalPrompt) => boolean | Promise<boolean>;
  enqueue?: (request: ReviewRequest) => boolean;
}

interface Props {
  cwd: string;
  filePath: string;
  kind: AnnotationAnchor['kind'];
  targets?: ReviewTargets;
  createAnchor: () => AnnotationAnchor | null;
  onJump: (anchor: AnnotationAnchor) => void;
  controls?: ReactNode;
  timeline?: (items: ReviewAnnotation[]) => ReactNode;
  capture?: () => Promise<string | null>;
  shortcutTarget?: RefObject<HTMLElement>;
  saveBaseline?: () => Promise<boolean>;
}

export function AnnotationPanel({ cwd, filePath, kind, targets, createAnchor, onJump, controls, capture, shortcutTarget, saveBaseline, timeline }: Props) {
  const store = useAnnotations(cwd, filePath);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<ReviewAnnotation | null>(null);
  const [captureImage, setCaptureImage] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [savingBaseline, setSavingBaseline] = useState(false);
  const [targetId, setTargetId] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState(false);
  const [confirmation, setConfirmation] = useState<ReviewRequest | null>(null);
  const tasks = targets?.tasks ?? [];
  const selectedTask = tasks.find((task) => task.id === targetId) ?? tasks.find((task) => task.id === targets?.defaultId)
    ?? tasks.find((task) => task.id === targets?.activeId) ?? tasks[0];
  const items = sortAnnotations(store.items ?? []);
  const busy = store.loading || store.saving || capturing || savingBaseline;
  const sendPrompt = buildReviewPrompt(items, filePath, cwd, kind === 'video' ? t('请按以下审片批注修改视频。') : t('请按以下批注修改稿件。'));
  const confirmationValid = Boolean(confirmation && confirmation.targetId === selectedTask?.id
    && confirmation.generation === selectedTask?.generation && confirmation.prompt === sendPrompt?.singleLine
    && confirmation.cwd === cwd && confirmation.file === filePath);

  const report = (message: string, failed = false) => { setNotice(message); setError(failed); };
  const send = async () => {
    if (!selectedTask || !sendPrompt || busy) return;
    if (targets?.enqueue && selectedTask.autoSubmit !== false) {
      setSavingBaseline(true);
      try {
        const sourceStamp = await window.electronAPI?.readReviewSourceStamp?.(cwd, filePath);
        if (!sourceStamp || !selectedTask.generation) { report(t('无法核对文件或目标任务，请重新打开后再试。'), true); return; }
        setConfirmation({
          targetId: selectedTask.id, targetName: selectedTask.title, generation: selectedTask.generation,
          cwd, file: filePath, kind, sourceStamp, prompt: sendPrompt.singleLine, prepare: saveBaseline,
        });
      } catch { report(t('无法核对文件或目标任务，请重新打开后再试。'), true); }
      finally { setSavingBaseline(false); }
      return;
    }
    setSavingBaseline(true);
    try {
      if (!await targets?.insert(selectedTask.id, sendPrompt)) { report(t('终端未接收内容，请检查任务是否正在运行。'), true); return; }
      if (!saveBaseline) { report(t('批注已插入任务输入框')); return; }
      const saved = await saveBaseline().catch(() => false);
      report(saved ? t('批注已插入任务输入框，改前快照已保存。') : t('批注已插入任务输入框，改前快照保存失败。'), !saved);
    } catch {
      report(t('终端未接收内容，请检查任务是否正在运行。'), true);
    } finally { setSavingBaseline(false); }
  };
  const add = async () => {
    if (busy || !store.items || draft) return;
    setOpen(true);
    if (items.length >= MAX_ANNOTATIONS) { report(t('当前文件已达到批注上限。'), true); return; }
    let anchor = createAnchor();
    if (!anchor) {
      report(kind === 'text' ? t('请在稿件中选中要批注的文字。') : t('请等待视频加载后再打点。'), true);
      return;
    }
    report('');
    if (anchor.kind === 'video' && capture && captureImage) {
      setCapturing(true);
      const image = await capture().catch(() => null);
      setCapturing(false);
      if (image) anchor = { ...anchor, image };
      else report(t('当前画面截图失败，已保留时间点。'), true);
    }
    setDraft({ id: crypto.randomUUID(), note: '', anchor });
  };
  const save = async () => {
    if (!draft?.note.trim() || busy || !store.items) return;
    const next = store.items.some((item) => item.id === draft.id)
      ? store.items.map((item) => item.id === draft.id ? { ...draft, note: draft.note.trim() } : item)
      : [...store.items, { ...draft, note: draft.note.trim() }];
    if (await store.save(next)) { setDraft(null); report(''); }
    else report(t('批注保存失败，请重新读取后重试。'), true);
  };
  const remove = async (id: string) => {
    if (busy || !store.items) return;
    if (!await store.save(store.items.filter((item) => item.id !== id))) report(t('批注保存失败，请重新读取后重试。'), true);
    else report('');
  };
  const onKeyDown = (event: Pick<KeyboardEvent, 'repeat' | 'ctrlKey' | 'shiftKey' | 'altKey' | 'metaKey' | 'code' | 'preventDefault'>) => {
    if (kind !== 'video' || event.repeat || !event.ctrlKey || !event.shiftKey || event.altKey || event.metaKey || event.code !== 'KeyM') return;
    event.preventDefault();
    void add();
  };
  useEffect(() => {
    const target = shortcutTarget?.current;
    if (!target) return;
    target.addEventListener('keydown', onKeyDown);
    return () => target.removeEventListener('keydown', onKeyDown);
  });

  return <section data-annotation-panel={kind} className="shrink-0 border-b border-line/70 bg-panel text-2xs text-fg" onKeyDown={onKeyDown}>
    <div className="flex flex-wrap items-center gap-1.5 px-2.5 py-1.5">
      <button type="button" className="btn-ghost inline-flex items-center gap-1 px-2 py-1" onClick={() => setOpen(!open)} aria-expanded={open}>
        <ChevronDown size={13} className={open ? '' : '-rotate-90'} aria-hidden="true" />{t('批注')} ({items.length})
      </button>
      <button type="button" data-annotation-add className="btn-ghost inline-flex items-center gap-1 px-2 py-1" disabled={busy || !store.items || Boolean(draft)}
        title={kind === 'video' ? t('添加审片批注 (Ctrl+Shift+M)') : t('添加批注')}
        onMouseDown={(event) => { if (kind === 'text') event.preventDefault(); }} onClick={() => void add()}>
        <MessageSquarePlus size={13} aria-hidden="true" />{t('添加批注')}
      </button>
      {controls}
    </div>
    {timeline?.(items)}
    {open && <div className="max-h-64 space-y-2 overflow-auto px-3 pb-3">
      {capture && <label className="flex items-center gap-1.5 text-fg-muted">
        <input type="checkbox" checked={captureImage} onChange={(event) => setCaptureImage(event.target.checked)} />{t('打点时附上当前画面')}
      </label>}
      {items.map((item) => {
        const anchor = item.anchor;
        const position = anchor.kind === 'video'
          ? [annotationTime(anchor), anchor.frame === undefined ? '' : t('第 {n} 帧', { n: anchor.frame })].filter(Boolean).join(' · ')
          : anchor.startLine === undefined ? '' : t('第 {n} 行', { n: anchor.startLine });
        const quote = anchor.kind === 'text' ? anchor.quote : anchor.cue;
        return <article key={item.id} className="rounded-lg border border-line/70 px-2 py-1.5">
          <div className="flex items-center gap-1">
            {position && <button type="button" data-annotation-jump className="btn-ghost px-1 py-0.5 text-accent" onClick={() => onJump(anchor)}>{position}</button>}
            {anchor.kind === 'video' && anchor.image && <span className="text-fg-muted">{t('已附截图')}</span>}
            <button type="button" className="btn-ghost ml-auto px-1 py-0.5" disabled={busy || Boolean(draft)} onClick={() => { setDraft(item); report(''); }}>{t('编辑')}</button>
            <button type="button" className="icon-btn" disabled={busy || Boolean(draft)} aria-label={t('删除批注')} title={t('删除批注')} onClick={() => void remove(item.id)}><Trash2 size={13} /></button>
          </div>
          {quote && <blockquote className="line-clamp-2 break-words text-fg-muted" title={quote}>{quote}</blockquote>}
          <p className="whitespace-pre-wrap break-words">{item.note}</p>
        </article>;
      })}
      {draft && <form className="space-y-1.5" onSubmit={(event) => { event.preventDefault(); void save(); }}>
        <textarea autoFocus data-annotation-note aria-label={t('批注意见')} placeholder={t('批注意见')} className="input min-h-16 w-full resize-y px-2 py-1.5"
          maxLength={MAX_ANNOTATION_NOTE} value={draft.note} disabled={busy} onChange={(event) => setDraft({ ...draft, note: event.target.value })} />
        <div className="flex gap-2">
          <button type="submit" className="btn-primary px-2 py-1" disabled={busy || !draft.note.trim()}>{t('保存批注')}</button>
          <button type="button" className="btn-ghost px-2 py-1" disabled={busy} onClick={() => setDraft(null)}>{t('取消')}</button>
        </div>
      </form>}
      {store.items && !items.length && !draft && <p className="text-fg-muted">{t('当前文件还没有批注。')}</p>}
      {!busy && !store.items && <p role="alert" className="text-danger">{t('无法读取批注。')}</p>}
      {error && notice && <p role="alert" className="text-danger">{notice}</p>}
      {!error && notice && <p role="status" className="text-fg-muted">{notice}</p>}
      {(!store.items || error) && !busy && <button type="button" className="btn-ghost px-2 py-1" onClick={() => { store.reload(); report(''); }}>{t('重新读取批注')}</button>}
      {items.length > 0 && <div className="flex flex-wrap items-center gap-2">
        {tasks.length > 0 && <select aria-label={t('批注目标任务')} className="input max-w-full px-2 py-1"
          value={selectedTask?.id ?? ''} disabled={busy} onChange={(event) => setTargetId(event.target.value)}>
          {tasks.map((task) => <option key={task.id} value={task.id}>{task.title}</option>)}
        </select>}
        <button type="button" data-annotation-send className="btn-primary inline-flex items-center gap-1 px-2 py-1" disabled={busy || Boolean(draft) || !selectedTask || !sendPrompt}
          onClick={() => void send()}><SendHorizontal size={13} aria-hidden="true" />{t('交给 AI 修改')}</button>
        {tasks.length === 0 && <span className="text-fg-muted">{t('没有可发送的任务')}</span>}
      </div>}
    </div>}
    {confirmation && <ReviewApprovalDialog request={confirmation} valid={confirmationValid} onCancel={() => setConfirmation(null)}
      onConfirm={() => {
        if (!confirmationValid) return;
        const queued = targets?.enqueue?.(confirmation);
        setConfirmation(null);
        report(queued ? t('已确认，可在「批注投递」查看进度。') : t('无法加入队列，请检查目标任务和已有投递。'), !queued);
      }} />}
  </section>;
}

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pencil, Save, RefreshCw, X } from 'lucide-react';
import { FilePreviewResult } from '../types';
import { ConfirmDialog } from './ConfirmDialog';
import { PreviewMinimap } from './PreviewMinimap';
import { t } from '../i18n';
import { highlightPreview } from '../previewHighlight';

interface FilePreviewPanelProps {
  embedded?: boolean;
  onDirtyChange?: (dirty: boolean) => void;
  cwd: string;
  filePath: string;
  /** 从终端点击 `文件:行号` 时定位并高亮的行（从 1 开始） */
  line?: number;
  /** 每次从终端点击都会变化，用来重新读取同一个文件 */
  openedAt?: number;
  /** 是否在右侧显示代码缩略图，由「设置 → 终端 → 文件预览」控制，默认显示 */
  minimap?: boolean;
  width: number;
  onResize: (width: number) => void;
  onResetWidth?: () => void;
  onClose: () => void;
  /** 传入当前语言，使 React.memo 在切换语言时同步重绘 */
  language?: string;
}

const MIN_WIDTH = 280;
const MIN_TERMINAL_WIDTH = 320;
const LARGE_PREVIEW_LINES = 400;
const LARGE_LINE_STYLE: React.CSSProperties = { contentVisibility: 'auto', containIntrinsicSize: 'auto 20px' };

function formatSize(size?: number): string {
  if (size === undefined) return '';
  return size < 1024 ? `${size} B` : size < 1024 * 1024 ? `${(size / 1024).toFixed(1)} KB` : `${(size / 1024 / 1024).toFixed(1)} MB`;
}

/** 文件预览与 Markdown / TXT 源码编辑；保存校验由主进程执行。 */
export const FilePreviewPanel: React.FC<FilePreviewPanelProps> = React.memo(({ cwd, filePath, line, openedAt, minimap = true, width, onResize, onResetWidth, onClose, embedded = false, onDirtyChange }) => {
  const [editing, setEditing] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, { content: string; original: string }>>({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [pending, setPending] = useState<(() => void) | null>(null);
  const draftKey = JSON.stringify([cwd, filePath]);
  const draft = drafts[draftKey];
  const dirty = Object.values(drafts).some((item) => item.content !== item.original);
  useEffect(() => { onDirtyChange?.(dirty || saving); }, [dirty, saving, onDirtyChange]);
  const guarded = (action: () => void) => { if (saving) return; if (dirty) setPending(() => action); else action(); };
  const discard = () => { setDrafts({}); setEditing(false); setSaveError(''); };
  const save = async () => {
    if (!draft || saving) return;
    setSaving(true); setSaveError('');
    try {
      const value = await window.electronAPI?.savePreviewFile?.(cwd, filePath, draft.content, draft.original);
      if (!value?.ok) { setSaveError(value?.message || t('保存失败')); return; }
      setDrafts((old) => ({ ...old, [draftKey]: { content: draft.content, original: draft.content } }));
      setResult({ kind: 'text', path: filePath, size: new TextEncoder().encode(draft.content).length, content: draft.content });
    } catch (error) { setSaveError(String(error)); } finally { setSaving(false); }
  };
  const asideRef = useRef<HTMLElement | null>(null);
  const [result, setResult] = useState<FilePreviewResult | null>(null);
  const [reloadCount, setReloadCount] = useState(0);
  const targetLineRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const textContent = useMemo(() => (result?.kind === 'text' ? result.content.replace(/\r\n?/g, '\n') : ''), [result]);
  const lines = useMemo(() => (result?.kind === 'text' ? textContent.split('\n') : []), [result, textContent]);
  const highlightedLines = useMemo(() => (result?.kind === 'text' ? highlightPreview(textContent, result.path || filePath) : null), [result, textContent, filePath]);

  // 内容加载完成或目标行变化后，把目标行滚动到视野中央
  useEffect(() => {
    if (result?.kind === 'text') targetLineRef.current?.scrollIntoView({ block: 'center' });
  }, [result, line]);

  // 换文件时先清空；同一文件再次点击或手动刷新时保留旧内容直到新内容到达，避免闪烁
  useEffect(() => {
    setResult(null); setEditing(false); setSaveError('');
    setDrafts((old) => Object.fromEntries(Object.entries(old).filter(([, item]) => item.content !== item.original)));
  }, [cwd, filePath]);
  useEffect(() => {
    let cancelled = false;
    window.electronAPI?.readPreviewFile?.(cwd, filePath).then((value) => {
      if (!cancelled) setResult(value);
    });
    return () => { cancelled = true; };
  }, [cwd, filePath, openedAt, reloadCount]);

  const startDrag = (event: React.MouseEvent) => {
    event.preventDefault();
    const prevCursor = document.body.style.cursor;
    document.body.style.cursor = 'col-resize';
    let latestWidth: number | null = null;
    const onMove = (e: MouseEvent) => {
      const parentRect = asideRef.current?.parentElement?.getBoundingClientRect();
      const rightEdge = parentRect ? parentRect.right : window.innerWidth;
      const maxAllowed = parentRect
        ? Math.max(MIN_WIDTH, Math.min(parentRect.width - MIN_TERMINAL_WIDTH, window.innerWidth * 0.6))
        : window.innerWidth * 0.6;
      const next = Math.round(Math.max(MIN_WIDTH, Math.min(maxAllowed, rightEdge - e.clientX)));
      latestWidth = next;
      if (asideRef.current) asideRef.current.style.width = `${next}px`;
    };
    const onUp = () => {
      document.body.style.cursor = prevCursor;
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      if (asideRef.current) asideRef.current.style.width = `${width}px`;
      if (latestWidth !== null) onResize(latestWidth);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const name = filePath.split(/[\\/]/).pop() || filePath;
  const notice = (text: string) => <p className="p-4 text-ui text-fg-subtle">{text}</p>;
  const isLargeFile = lines.length > LARGE_PREVIEW_LINES;

  let body: React.ReactNode = notice(t('读取中…'));
  const editable = result?.kind === 'text' && /\.(md|markdown|txt)$/i.test(filePath) && !result.content.includes('\ufffd');
  if (editable && editing && draft) {
    body = <textarea aria-label={t('编辑文件内容')} value={draft.content.replace(/\r\n/g, '\n')} disabled={saving}
      onChange={(event) => {
        const newline = draft.original.includes('\r\n') ? '\r\n' : '\n';
        const content = event.target.value.replace(/\r?\n/g, newline);
        setDrafts((old) => ({ ...old, [draftKey]: { ...draft, content } }));
      }} spellCheck={false} className="h-full w-full resize-none bg-transparent p-3 font-mono text-xs leading-relaxed text-fg outline-none" />;
  } else if (result?.kind === 'text') {
    body = (
      <pre className="preview-code m-0 min-h-full select-text whitespace-pre-wrap break-all p-3 font-mono text-xs leading-relaxed text-fg">
        {lines.map((text, index) => {
          const isTarget = index + 1 === line;
          return (
            <div
              key={index}
              ref={isTarget ? targetLineRef : undefined}
              style={isLargeFile && !isTarget ? LARGE_LINE_STYLE : undefined}
              className={isTarget ? 'bg-accent/20' : undefined}
            >
              {highlightedLines?.[index]?.length ? highlightedLines[index].map((token, i) => (token.className ? <span key={i} className={token.className}>{token.text}</span> : token.text)) : text || ' '}
            </div>
          );
        })}
      </pre>
    );
  } else if (result?.kind === 'image') {
    body = <div className="flex justify-center p-3"><img src={result.dataUrl} alt={name} className="max-w-full" /></div>;
  } else if (result?.kind === 'binary') {
    body = notice(t('二进制文件，不支持预览。'));
  } else if (result?.kind === 'too-large') {
    body = notice(t('文件过大（{size}），不支持预览。', { size: formatSize(result.size) }));
  } else if (result?.kind === 'error') {
    body = notice(result.message || t('读取失败'));
  }

  return (
    <aside
      ref={asideRef}
      className={`${embedded ? 'bg-transparent' : 'glass-surface border-l border-line/70'} relative flex h-full shrink-0 flex-col`}
      style={embedded ? { width: '100%', minWidth: 0, flex: 1 } : { width, maxWidth: `calc(100% - ${MIN_TERMINAL_WIDTH}px)` }}
      aria-label={t('文件预览')}
    >
      {!embedded && <div
        role="separator"
        aria-orientation="vertical"
        aria-label={t('调整预览面板宽度')}
        title={t('拖动调整预览宽度，双击恢复默认')}
        onMouseDown={startDrag}
        onDoubleClick={() => onResetWidth?.()}
        className="absolute -left-1 top-0 z-10 h-full w-2 cursor-col-resize hover:bg-accent/30"
      />}
      <header className={`${embedded ? 'bg-transparent' : 'glass-panel'} flex h-10 shrink-0 items-center gap-2 border-b border-line/70 px-3`}>
        <span className="min-w-0 flex-1 truncate text-ui font-medium text-fg" title={filePath}>{name}</span>
        {result && 'size' in result && <span className="shrink-0 text-xs text-fg-faint">{formatSize(result.size)}</span>}
        {editable && <button type="button" className="icon-btn" aria-label={t('编辑文件')} title={t('编辑文件')} onClick={() => {
          if ((!draft || draft.content === draft.original) && result?.kind === 'text') setDrafts((old) => ({ ...old, [draftKey]: { content: result.content, original: result.content } }));
          setEditing((value) => !value);
        }}><Pencil size={13} /></button>}
        {draft && <button type="button" className="icon-btn" disabled={saving || draft.content === draft.original} aria-label={t('保存文件')} title={t('保存文件')} onClick={() => void save()}><Save size={13} /></button>}
        <button type="button" disabled={saving} onClick={() => guarded(() => { discard(); setReloadCount((count) => count + 1); })} className="icon-btn" aria-label={t('重新读取文件')} title={t('重新读取文件')}>
          <RefreshCw size={13} />
        </button>
        <button type="button" onClick={() => guarded(onClose)} disabled={saving} className="icon-btn" aria-label={t('关闭预览')} title={t('关闭预览')}>
          <X size={14} />
        </button>
      </header>
      {dirty && <div className="px-3 py-1 text-xs text-warning">{t('有未保存的修改')} <button type="button" disabled={saving} className="underline" onClick={() => guarded(discard)}>{t('放弃修改')}</button></div>}
      {saveError && <p role="alert" className="px-3 py-1 text-xs text-danger">{saveError}</p>}
      <ConfirmDialog options={pending ? { title: t('有未保存的修改'), message: t('放弃未保存的修改并继续？'), confirmLabel: t('放弃修改'), danger: true } : null} onResolve={(confirmed) => { const action = pending; setPending(null); if (confirmed) { discard(); action?.(); } }} />
      <div className="flex min-h-0 flex-1">
        <div ref={scrollRef} className="min-h-0 min-w-0 flex-1 overflow-auto">{body}</div>
        {minimap && !editing && result?.kind === 'text' && <PreviewMinimap lines={lines} scrollRef={scrollRef} targetLine={line} />}
      </div>
    </aside>
  );
});

FilePreviewPanel.displayName = 'FilePreviewPanel';

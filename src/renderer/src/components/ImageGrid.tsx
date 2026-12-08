import { useEffect, useState } from 'react';
import { Image, SendHorizontal } from 'lucide-react';
import { quoteTerminalPath } from '../../../shared/paths';
import type { DirectoryListResult, DirectoryTreeEntry } from '../types';
import { IMAGE_EXTS } from '../projectTreeModel';
import { t } from '../i18n';
import type { TerminalPrompt } from '../previewSelection';
import type { ReviewTargets } from './AnnotationPanel';
import { Modal } from './Modal';

const PAGE_SIZE = 18;
const MAX_SELECTED = 50;

interface Props {
  cwd: string;
  directory: string;
  onClose: () => void;
  onOpen: (entry: DirectoryTreeEntry) => void;
  onInsert?: (prompt: TerminalPrompt) => boolean | Promise<boolean>;
  targets?: ReviewTargets;
}

function Thumbnail({ cwd, path }: { cwd: string; path: string }) {
  const [url, setUrl] = useState<string | null>();
  useEffect(() => {
    let active = true;
    void window.electronAPI?.readProjectThumbnail?.(cwd, path)
      .then((value) => { if (active) setUrl(value); })
      .catch(() => { if (active) setUrl(null); });
    return () => { active = false; };
  }, [cwd, path]);
  return url ? <img src={url} className="h-full w-full object-contain" alt="" />
    : <Image size={24} className="text-fg-faint" aria-hidden="true" />;
}

export function ImageGrid({ cwd, directory, onClose, onOpen, onInsert, targets }: Props) {
  const [listing, setListing] = useState<DirectoryListResult | null>();
  const [selection, setSelection] = useState<ReadonlySet<string>>(() => new Set());
  const [page, setPage] = useState(0);
  const [target, setTarget] = useState('');
  const [notice, setNotice] = useState('');
  useEffect(() => {
    let active = true;
    void Promise.resolve(window.electronAPI?.listDirectory?.(cwd, directory))
      .then((result) => { if (active) setListing(result ?? null); }, () => { if (active) setListing(null); });
    return () => { active = false; };
  }, [cwd, directory]);
  const images = listing?.ok ? listing.entries.filter((entry) => !entry.isDir && IMAGE_EXTS.has(entry.name.split('.').at(-1)?.toLowerCase() ?? '')) : [];
  const pages = Math.max(1, Math.ceil(images.length / PAGE_SIZE));
  const toggle = (file: string) => setSelection((previous) => {
    const next = new Set(previous);
    if (next.has(file)) next.delete(file);
    else if (next.size < MAX_SELECTED) next.add(file);
    return next;
  });
  const send = async () => {
    const paths = [...selection].map((file) => quoteTerminalPath(file));
    if (!paths.length) return;
    const prompt = { multiline: paths.join('\n'), singleLine: paths.join(' ') + ' ' };
    const success = await Promise.resolve().then(() => target ? targets?.insert(target, prompt) : onInsert?.(prompt)).catch(() => false);
    setNotice(success ? t('已发送到任务终端') : t('终端未接收内容，请检查任务是否正在运行。'));
  };

  return <Modal isOpen title={t('素材网格')} titleId="image-grid-title" icon={<Image size={16} />} widthClass="max-w-4xl" onClose={onClose}
    footer={<>
      <span role="status" className="mr-auto text-xs text-fg-muted">{notice || t('已选 {n} 项', { n: selection.size })}</span>
      {!!targets?.tasks.length && <select className="input w-auto max-w-[45%] px-2 py-1" aria-label={t('目标任务')} value={target} onChange={(event) => setTarget(event.target.value)}>
        <option value="">{t('当前任务')}</option>
        {targets.tasks.map((task) => <option key={task.id} value={task.id}>{task.title}</option>)}
      </select>}
      <button type="button" className="btn-primary" data-image-grid-insert disabled={!selection.size || (!target && !onInsert)} onClick={send}>
        <SendHorizontal size={13} aria-hidden="true" />{t('插入所选路径')}
      </button>
    </>}>
    <section data-image-grid className="space-y-3 text-ui">
      <p className="truncate font-mono text-2xs text-fg-muted" title={directory || cwd}>{directory || cwd}</p>
      {listing === undefined ? <p role="status">{t('读取中…')}</p>
        : !listing?.ok ? <p role="alert" className="text-danger">{listing?.error || t('读取失败')}</p>
          : !images.length ? <p role="status" className="text-fg-muted">{t('此目录没有可预览的图片。')}</p>
            : <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
              {images.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).map((entry) => <li key={entry.relPath}
                className={`min-w-0 overflow-hidden rounded-lg border ${selection.has(entry.fullPath) ? 'border-accent bg-selected' : 'border-line/70 bg-panel'}`}>
                <button type="button" className="flex h-24 w-full items-center justify-center bg-canvas/70" title={entry.name}
                  aria-label={t('预览 {name}', { name: entry.name })} onClick={() => onOpen(entry)}>
                  <Thumbnail cwd={cwd} path={entry.fullPath} />
                </button>
                <label className="flex min-w-0 items-center gap-1.5 px-2 py-1.5 text-xs" title={entry.name}>
                  <input type="checkbox" checked={selection.has(entry.fullPath)} data-image-grid-select
                    disabled={!selection.has(entry.fullPath) && selection.size >= MAX_SELECTED} onChange={() => { setNotice(''); toggle(entry.fullPath); }} />
                  <span className="min-w-0 truncate">{entry.name}</span>
                </label>
              </li>)}
            </ul>}
      {listing?.ok && listing.truncated && <p role="status" className="text-fg-muted">{t('仅显示当前目录的部分图片。')}</p>}
      {pages > 1 && <div className="flex justify-end gap-2 text-xs">
        <button type="button" className="btn-ghost px-2 py-1" disabled={page === 0} onClick={() => setPage(page - 1)}>{t('上一页')}</button>
        <span className="px-1 py-1 text-fg-muted">{page + 1} / {pages}</span>
        <button type="button" className="btn-ghost px-2 py-1" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>{t('下一页')}</button>
      </div>}
    </section>
  </Modal>;
}

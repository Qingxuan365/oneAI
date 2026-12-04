import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FilePlus2, FolderPlus, PencilLine } from 'lucide-react';
import { Modal } from '../Modal';
import type { EntryNameRequest } from '../../hooks/useTreeEntryOps';
import { t } from '../../i18n';

interface EntryNameDialogProps {
  request: EntryNameRequest;
  onSubmit: (name: string) => Promise<string | null>;
  onClose: () => void;
}

/** 目录树新建文件 / 文件夹与重命名的名称输入框；错误留在框内显示，成功后由调用方关闭 */
export function EntryNameDialog({ request, onSubmit, onClose }: EntryNameDialogProps) {
  const initialName = request.mode === 'rename' ? request.entry.name : '';
  const [name, setName] = useState(initialName);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.focus();
    // 重命名文件时默认只选中扩展名前的部分
    const dot = request.mode === 'rename' && !request.entry.isDir ? initialName.lastIndexOf('.') : -1;
    input.setSelectionRange(0, dot > 0 ? dot : initialName.length);
  }, [request, initialName]);

  const title = request.mode === 'rename'
    ? t('重命名')
    : request.kind === 'dir' ? t('新建文件夹') : t('新建文件');
  const icon = request.mode === 'rename'
    ? <PencilLine size={15} className="text-accent" />
    : request.kind === 'dir' ? <FolderPlus size={15} className="text-accent" /> : <FilePlus2 size={15} className="text-accent" />;
  const location = request.mode === 'create'
    ? t('位置：{path}', { path: request.relDir ? `${request.relDir}/` : t('项目根目录') })
    : t('原名称：{name}', { name: request.entry.relPath });

  const submit = async () => {
    const trimmed = name.trim();
    if (!trimmed) { setError(t('名称不能为空')); return; }
    if (busy) return;
    setBusy(true);
    const message = await onSubmit(trimmed);
    setBusy(false);
    if (message) setError(message);
  };

  return createPortal(
    <div className="workbench-ui">
      <Modal
        isOpen
        onClose={onClose}
        title={title}
        titleId="tree-entry-name-title"
        icon={icon}
        widthClass="max-w-sm"
        initialFocusRef={inputRef}
        footer={(
          <>
            <button type="button" className="btn-secondary" onClick={onClose}>{t('取消')}</button>
            <button type="button" className="btn-primary" disabled={busy} onClick={() => void submit()}>{t('确定')}</button>
          </>
        )}
      >
        <form data-tree-entry-dialog onSubmit={(e) => { e.preventDefault(); void submit(); }} className="space-y-2">
          <p className="truncate text-xs text-fg-subtle" title={location}>{location}</p>
          <input
            ref={inputRef}
            value={name}
            onChange={(e) => { setName(e.target.value); setError(null); }}
            aria-label={title}
            aria-invalid={error ? true : undefined}
            spellCheck={false}
            className="input w-full"
            placeholder={request.mode === 'create' && request.kind === 'dir' ? t('文件夹名称') : t('文件名，例如 notes.md')}
          />
          {error && <p role="alert" className="text-xs text-danger">{error}</p>}
        </form>
      </Modal>
    </div>,
    document.body,
  );
}

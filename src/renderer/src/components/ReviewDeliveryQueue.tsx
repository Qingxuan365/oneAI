import { useState } from 'react';
import { createPortal } from 'react-dom';
import { ListChecks } from 'lucide-react';
import type { ReviewBatch } from '../hooks/useReviewDelivery';
import { t } from '../i18n';
import { Modal } from './Modal';

interface Props {
  storageError?: boolean;
  batches: ReviewBatch[];
  onRemove: (id: string) => void;
  onApprove: (id: string) => void;
  onTakeManual: (id: string) => boolean;
  onOpenTask: (id: string) => void;
  onOpenFile: (cwd: string, file: string) => void;
}

function stateLabel(batch: ReviewBatch): string {
  switch (batch.state) {
    case 'queued':
      if (batch.reason === 'draft') return t('已排队，等待清空终端草稿');
      if (batch.reason === 'approval') return t('已排队，等待你处理终端提示');
      if (batch.reason === 'busy') return t('已排队，等待任务空闲');
      return t('已排队，等待确认终端就绪');
    case 'sending': return t('正在核对并提交');
    case 'verify': return t('已提交，待复核');
    case 'approved': return t('复核通过');
    case 'changed': return t('文件或任务已变化，请重新确认');
    case 'expired': return t('确认已超时，请重新确认');
    case 'snapshot': return t('改前快照保存失败，未提交');
    case 'interrupted': return t('提交状态不明确，请查看任务终端');
    case 'manual': return t('已转为手动发送');
  }
}

export function ReviewDeliveryQueue({ batches, storageError, onRemove, onApprove, onTakeManual, onOpenTask, onOpenFile }: Props) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState('');
  const count = batches.filter((batch) => batch.state !== 'approved').length;
  return <>
    <button type="button" className="icon-btn relative" data-review-queue aria-label={t('批注投递')} title={t('批注投递')} onClick={() => setOpen(true)}>
      <ListChecks size={15} aria-hidden="true" />
      {count > 0 && <span className="pointer-events-none absolute -right-0.5 -top-0.5 rounded-full bg-primary px-1 text-[9px] leading-3 text-white">{count}</span>}
    </button>
    {open && createPortal(<div className="workbench-ui">
      <Modal isOpen title={t('批注投递')} titleId="review-delivery-queue-title" onClose={() => setOpen(false)} widthClass="max-w-xl">
        <div className="space-y-2 text-ui" data-review-queue-panel>
          {storageError && <p role="alert" className="text-warning">{t('无法持久保存投递记录，请在退出前检查。')}</p>}
          {batches.map((batch) => {
            const name = batch.file.split(/[\\/]/).at(-1) || batch.file;
            return <article data-review-batch-state={batch.state} key={batch.id} className="space-y-2 rounded-lg border border-line/70 p-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="min-w-0 truncate font-medium" title={batch.file}>{name}</span>
                <span role="status" className="text-2xs text-fg-muted">{stateLabel(batch)}</span>
              </div>
              <p className="truncate text-2xs text-fg-muted">{batch.targetName}</p>
              <div className="flex flex-wrap gap-1.5 text-2xs">
                <button type="button" className="btn-ghost px-2 py-1" onClick={() => { setOpen(false); onOpenTask(batch.targetId); }}>{t('打开任务终端')}</button>
                {batch.state !== 'sending' &&
                  <button type="button" className="btn-ghost px-2 py-1" onClick={() => { setOpen(false); onOpenFile(batch.cwd, batch.file); }}>{t('打开文件预览')}</button>
                }
                {batch.state === 'verify' && <>
                  <button type="button" className="btn-secondary px-2 py-0.5" onClick={() => onApprove(batch.id)}>{t('复核通过')}</button>
                </>}
                {['queued', 'interrupted', 'expired', 'manual'].includes(batch.state) && <button type="button" className="btn-ghost px-2 py-1"
                  onClick={async () => {
                    if (batch.state === 'queued' && !onTakeManual(batch.id)) return;
                    if (await window.electronAPI?.writeClipboardText?.(batch.prompt).catch(() => false)) setCopied(batch.id);
                  }}>
                  {batch.state === 'queued' ? t('转为手动发送并复制') : copied === batch.id ? t('已复制') : t('复制已确认的提示词')}
                </button>}
                {batch.state !== 'sending' && <button type="button" className="btn-ghost ml-auto px-2 py-1" onClick={() => onRemove(batch.id)}>
                  {batch.state === 'queued' ? t('取消投递') : t('移除')}
                </button>}
              </div>
            </article>;
          })}
        </div>
      </Modal>
    </div>, document.body)}
  </>;
}

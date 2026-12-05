import { createPortal } from 'react-dom';
import { SendHorizontal } from 'lucide-react';
import type { ReviewRequest } from '../hooks/useReviewDelivery';
import { t } from '../i18n';
import { Modal } from './Modal';

export function ReviewApprovalDialog({ request, valid, onCancel, onConfirm }: {
  request: ReviewRequest;
  valid: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return createPortal(<div className="workbench-ui">
    <Modal isOpen title={t('确认批注投递')} titleId="review-approval-title" icon={<SendHorizontal size={15} />}
      widthClass="max-w-2xl" onClose={onCancel}
      footer={<>
        <button type="button" className="btn-secondary" onClick={onCancel}>{t('取消')}</button>
        <button type="button" className="btn-primary" data-review-approval-submit disabled={!valid} onClick={onConfirm}>{t('确认执行')}</button>
      </>}>
      <div data-review-approval className="space-y-3 text-ui">
        <div className="space-y-1">
          <p><span className="text-fg-muted">{t('批注目标任务')}</span> · {request.targetName}</p>
          <p className="break-all text-fg-muted">{request.file}</p>
        </div>
        <p className="text-fg-muted">{request.kind === 'text'
          ? t('准备好后会先保存改前快照，再把以下内容提交给 AI 修改稿件。')
          : t('准备好后会把以下内容提交给 AI 处理审片意见。')}</p>
        <pre className="max-h-60 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-line/70 bg-canvas px-3 py-2 font-mono text-xs" data-review-confirmed-prompt>{request.prompt}</pre>
        {!valid && <p role="alert" className="text-danger">{t('批注内容或目标任务已变化，请重新确认。')}</p>}
      </div>
    </Modal>
  </div>, document.body);
}

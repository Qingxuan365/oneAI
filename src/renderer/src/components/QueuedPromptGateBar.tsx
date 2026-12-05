import { Hourglass } from 'lucide-react';
import { t } from '../i18n';

interface QueuedPromptGateBarProps {
  /** 立即放行：不再等交接文件，终端就绪后马上发送交接提示词 */
  onSendNow: () => void;
}

/** 一键交接：新任务在等原会话写好交接文件时，终端左上角的等待提示，可提前放行 */
export function QueuedPromptGateBar({ onSendNow }: QueuedPromptGateBarProps) {
  return (
    <div
      role="status"
      data-queued-prompt-gate
      className="glass-popover absolute left-6 top-3 z-20 flex max-w-[calc(100%-3rem)] items-center gap-2 rounded-popover border border-line-strong/80 py-1.5 pl-3 pr-1.5 text-2xs text-fg-subtle"
    >
      <Hourglass size={13} className="shrink-0 text-accent" aria-hidden="true" />
      <span className="min-w-0 truncate" title={t('正在等原会话写好交接文件，写好后自动发送交接提示词（最多等 5 分钟）')}>
        {t('正在等原会话写好交接文件，写好后自动发送交接提示词（最多等 5 分钟）')}
      </span>
      <button type="button" className="btn-secondary shrink-0 px-2 py-0.5 text-2xs" data-queued-prompt-send-now onClick={onSendNow}>
        {t('立即发送')}
      </button>
    </div>
  );
}

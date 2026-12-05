import { RefreshCw } from 'lucide-react';
import type { CliUpdateCheckStatus } from '../../hooks/useCliUpdateCheck';
import { t } from '../../i18n';

interface Props {
  status: CliUpdateCheckStatus;
  error: string;
  updateCount: number;
  checking: boolean;
  disabled: boolean;
  onCheck: () => void;
}

export function CliUpdatesSection({ status, error, updateCount, checking, disabled, onCheck }: Props) {
  return (
    <div data-settings-cli-updates className="flex flex-wrap items-center justify-between gap-2">
      <span role="status" className="min-w-0 break-words text-xs text-fg-muted">
        {checking ? t('检查中…')
          : status === 'failed' ? (error || t('检查更新失败，请稍后重试'))
            : updateCount ? t('{n} 个可更新', { n: updateCount })
              : status === 'latest' ? t('未发现可用的 CLI 更新')
                : t('检查已安装 CLI 是否有新版本')}
      </span>
      <button type="button" data-settings-check-cli-updates onClick={onCheck} disabled={disabled}
        className="btn-secondary shrink-0 px-2.5 py-1 text-xs">
        <RefreshCw size={12} className={checking ? 'animate-spin' : undefined} aria-hidden="true" />
        {t('检查 CLI 更新')}
      </button>
    </div>
  );
}

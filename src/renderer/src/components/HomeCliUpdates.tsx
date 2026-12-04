import React from 'react';
import { Check, LoaderCircle, RotateCw } from 'lucide-react';
import type { CliUpdateInfo } from '../types';
import type { CliUpdateStatus } from '../hooks/useCliUpdates';
import { BrandIcon } from './BrandIcon';
import { t } from '../i18n';

interface HomeCliUpdatesProps {
  updates: CliUpdateInfo[];
  statuses: Record<string, CliUpdateStatus>;
  busy: boolean;
  onUpdate: (cliIds: string[]) => void;
}

/** 欢迎页「CLI 更新」列表：每行 CLI、当前版本 → 最新版本与更新按钮，更新中显示排队 / 进度 / 失败重试 */
export const HomeCliUpdates: React.FC<HomeCliUpdatesProps> = ({ updates, statuses, busy, onUpdate }) => (
  <div className="mt-2 space-y-1.5">
    {updates.map((item) => {
      const status = statuses[item.cliId];
      return (
        <div key={item.cliId} data-cli-update={item.cliId} data-phase={status?.phase} className="home-row">
          <span className="home-icon-tile"><BrandIcon icon={item.cliId} size={15} /></span>
          <span className="min-w-0 flex-1 truncate text-fg">{item.name}</span>
          <span className="shrink-0 font-mono text-2xs text-fg-faint tabular-nums">
            {item.currentVersion} → <span className="text-success">{item.latestVersion}</span>
          </span>
          <CliUpdateAction status={status} disabled={busy} onClick={() => onUpdate([item.cliId])} />
        </div>
      );
    })}
  </div>
);

const ACTION_CLASS = 'inline-flex h-6 shrink-0 items-center gap-1 rounded-md px-2 text-2xs';

function CliUpdateAction({ status, disabled, onClick }: { status?: CliUpdateStatus; disabled: boolean; onClick: () => void }) {
  if (status?.phase === 'queued') return <span className={`${ACTION_CLASS} text-fg-faint`}>{t('排队中')}</span>;
  if (status?.phase === 'installing') {
    return <span className={`${ACTION_CLASS} text-accent`}><LoaderCircle size={12} className="animate-spin" aria-hidden="true" />{t('更新中…')}</span>;
  }
  if (status?.phase === 'done') return <span className={`${ACTION_CLASS} text-success`}><Check size={12} aria-hidden="true" />{t('已更新')}</span>;
  const failed = status?.phase === 'error' || status?.phase === 'canceled';
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={failed ? status?.error || t('更新失败') : undefined}
      className={`${ACTION_CLASS} btn-secondary ${failed ? 'text-danger' : ''}`}
    >
      {failed && <RotateCw size={11} aria-hidden="true" />}
      {failed ? t('重试') : t('更新')}
    </button>
  );
}

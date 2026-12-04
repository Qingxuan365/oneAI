import { RotateCw } from 'lucide-react';
import { BrandIcon } from '../BrandIcon';
import { cardClass, quotaBarColor, resetDisplay, type QuotaRowItem } from './shared';
import { t } from '../../i18n';

interface DashboardQuotasProps {
  quotaCards: QuotaRowItem[];
  quotaRefreshing: boolean;
  onRefresh: () => void;
}

export function DashboardQuotas({ quotaCards, quotaRefreshing, onRefresh }: DashboardQuotasProps) {
  const handleRefreshQuotaOnly = onRefresh;
  return (
    <section aria-label={t('账号配额')} data-dashboard-quotas className={cardClass}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-fg">{t('账号配额')}</h2>
          <p className="mt-0.5 text-2xs text-fg-faint">{t('当前快照，与上方历史日期独立')}</p>
        </div>
        <button
          type="button"
          onClick={handleRefreshQuotaOnly}
          disabled={quotaRefreshing}
          aria-label={t('刷新配额')}
          title={t('刷新配额')}
          className="icon-btn h-7 w-7 border border-line bg-canvas/50"
        >
          <RotateCw size={13} className={quotaRefreshing ? 'animate-spin text-accent' : ''} aria-hidden="true" />
        </button>
      </div>

      <div className="mt-4 space-y-3.5">
        {quotaCards.length === 0 ? (
          <p className="py-8 text-center text-xs text-fg-faint">{t('暂未检测到支持实时额度的 CLI')}</p>
        ) : quotaCards.map((item) => (
          <div key={item.id} data-dashboard-quota-item={item.id} className="rounded-lg border border-line/70 bg-canvas/40 px-3 py-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="flex min-w-0 items-center gap-2 text-xs">
                <BrandIcon icon={item.cliId} size={14} />
                <span className="font-semibold text-fg">{item.title}</span>
                {item.subtitle && <span className="truncate text-fg-faint">{item.subtitle}</span>}
              </span>
              {item.message && <span className="truncate text-2xs text-fg-faint">{item.message}</span>}
            </div>

            {item.windows.length > 0 && (
              <div className="mt-2 space-y-2">
                {item.windows.map((w) => {
                  const usedPct = Math.max(0, Math.min(100, 100 - w.remainingPct));
                  return (
                    <div key={w.label}>
                      <div className="flex items-center justify-between gap-2 text-2xs">
                        <span className="text-fg-subtle">{w.label}</span>
                        <span className="flex items-center gap-2 font-mono tabular-nums">
                          <span className="font-semibold text-fg">{t('{pct}% 已用', { pct: usedPct })}</span>
                          <span className="text-fg-faint">{resetDisplay(w.reset)}</span>
                        </span>
                      </div>
                      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-control">
                        <div
                          className={`h-full rounded-full transition-all ${quotaBarColor(usedPct)}`}
                          style={{ width: `${usedPct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

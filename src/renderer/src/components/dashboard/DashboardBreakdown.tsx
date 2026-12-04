import { useState } from 'react';
import { BrandIcon } from '../BrandIcon';
import { formatCompactTokens, type BreakdownDimension, type DashboardFilter, type DashboardViewModel } from '../../dashboardMetrics';
import { cardClass, CLI_BAR_CLASSES, CLI_LABELS } from './shared';
import { t } from '../../i18n';

interface DashboardBreakdownProps {
  view: DashboardViewModel;
  filter: DashboardFilter;
  toggleFilter: (patch?: Partial<Pick<DashboardFilter, 'cliId' | 'projectKey' | 'accountKey' | 'modelKey'>>) => void;
  scrollToModels: () => void;
}

export function DashboardBreakdown({ view, filter, toggleFilter, scrollToModels }: DashboardBreakdownProps) {
  const [breakdownDim, setBreakdownDim] = useState<BreakdownDimension>('agent');
  return (
    <section aria-label={t('用量分布')} data-dashboard-breakdown className={`${cardClass} flex flex-col justify-between xl:col-span-5`}>
      <div>
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-fg">{t('用量分布')}</h2>
            <p className="mt-0.5 text-2xs text-fg-faint">{t('区间用量 Top 5 · 点击筛选')}</p>
          </div>
          <select
            aria-label={t('选择分布维度')}
            value={breakdownDim}
            onChange={(e) => setBreakdownDim(e.target.value as BreakdownDimension)}
            className="h-7 rounded-md border border-line bg-canvas/60 px-2 text-2xs text-fg outline-none focus:border-accent"
          >
            <option value="agent">{t('按 Agent')}</option>
            <option value="model">{t('按模型')}</option>
            <option value="project">{t('按项目')}</option>
            <option value="account">{t('按账号')}</option>
          </select>
        </div>

        <div className="mt-4 space-y-3">
          {view.breakdowns[breakdownDim].length === 0 ? (
            <p className="py-10 text-center text-xs text-fg-faint">{t('暂无分布数据')}</p>
          ) : view.breakdowns[breakdownDim].map((item) => {
            const titleText = breakdownDim === 'agent' && item.cliId ? CLI_LABELS[item.cliId] : item.label;
            const isFiltered = Boolean(
              (item.filterPatch?.cliId && filter.cliId === item.filterPatch.cliId)
              || (item.filterPatch?.projectKey && filter.projectKey === item.filterPatch.projectKey)
              || (item.filterPatch?.accountKey && filter.accountKey === item.filterPatch.accountKey)
              || (item.filterPatch?.modelKey && filter.modelKey === item.filterPatch.modelKey),
            );
            const barCls = item.cliId ? CLI_BAR_CLASSES[item.cliId] : 'bg-accent';
            return (
              <button
                key={item.key}
                type="button"
                data-breakdown-item={item.key}
                disabled={!item.filterPatch}
                onClick={() => toggleFilter(item.filterPatch)}
                title={item.sublabel || titleText}
                className={`block w-full rounded-lg p-1.5 text-left transition-colors ${
                  isFiltered ? 'bg-selected/70 ring-1 ring-accent/50' : item.filterPatch ? 'hover:bg-hover/50' : 'cursor-default'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="flex min-w-0 items-center gap-2 font-medium text-fg">
                    {item.cliId ? (
                      <BrandIcon icon={item.cliId} size={14} />
                    ) : (
                      <span className="h-2 w-2 shrink-0 rounded-full bg-accent" aria-hidden="true" />
                    )}
                    <span className="truncate">{titleText}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2 font-mono text-2xs tabular-nums">
                    <span className="font-semibold text-fg">{formatCompactTokens(item.tokens)}</span>
                    <span className="w-11 text-right text-fg-faint">{item.sharePct.toFixed(1)}%</span>
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-control/80">
                  <div
                    className={`h-full rounded-full ${barCls}`}
                    style={{ width: `${item.tokens > 0 ? Math.max(2, item.sharePct) : 0}%` }}
                  />
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-4 flex items-center justify-between border-t border-line pt-3 text-2xs text-fg-faint">
        <span>{t('占区间 Token 总量的比例')}</span>
        <button
          type="button"
          onClick={scrollToModels}
          className="font-medium text-accent hover:underline"
        >
          {t('查看模型明细')} →
        </button>
      </div>
    </section>
  );
}

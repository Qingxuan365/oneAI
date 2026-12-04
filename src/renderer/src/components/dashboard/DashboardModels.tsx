import { useMemo, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import { BrandIcon } from '../BrandIcon';
import { formatCompactTokens, formatPercent, formatUsd, type DashboardViewModel, type ModelSortKey } from '../../dashboardMetrics';
import { cardClass, CLI_BAR_CLASSES } from './shared';
import { T, t } from '../../i18n';

interface DashboardModelsProps {
  view: DashboardViewModel;
}

export function DashboardModels({ view }: DashboardModelsProps) {
  const [modelSort, setModelSort] = useState<ModelSortKey>('tokens');
  const [showAllModels, setShowAllModels] = useState(false);
  const sortedModels = useMemo(() => {
    const list = [...view.modelRows];
    if (modelSort === 'cost') list.sort((a, b) => (Number(b.costPriced) - Number(a.costPriced)) || (b.costUsd - a.costUsd) || (b.tokens - a.tokens));
    else if (modelSort === 'requests') list.sort((a, b) => (b.requests - a.requests) || (b.tokens - a.tokens));
    else list.sort((a, b) => (b.tokens - a.tokens) || (b.requests - a.requests));
    return list;
  }, [view, modelSort]);

  const visibleModelRows = showAllModels ? sortedModels : sortedModels.slice(0, 10);
  return (
    <section id="dashboard-model-details" aria-label={t('模型明细')} className={cardClass}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <BarChart3 size={15} className="text-accent" aria-hidden="true" />
          <h2 className="text-base font-semibold text-fg">{t('模型明细')}</h2>
          <span className="rounded-full border border-line bg-canvas/60 px-2 py-px text-2xs tabular-nums text-fg-subtle">
            {t('{n} 项', { n: sortedModels.length })}
          </span>
        </div>
        <div className="inline-flex rounded-lg border border-line bg-canvas/50 p-0.5 text-2xs">
          {([
            ['tokens', 'Token'],
            ['cost', T('成本')],
            ['requests', T('请求')],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              data-model-sort={id}
              aria-pressed={modelSort === id}
              onClick={() => setModelSort(id)}
              className={`rounded-md px-2.5 py-1 transition-colors ${
                modelSort === id ? 'bg-selected font-medium text-fg' : 'text-fg-subtle hover:text-fg'
              }`}
            >
              {t(label)}
            </button>
          ))}
        </div>
      </div>

      {sortedModels.length === 0 ? (
        <p className="py-8 text-center text-xs text-fg-faint">{t('当前区间暂无模型用量记录')}</p>
      ) : (
        <>
          <div className="mt-3 overflow-x-auto rounded-lg border border-line bg-canvas/35">
            <table className="w-full min-w-[44rem] border-collapse text-xs">
              <thead className="bg-panel/80 text-fg-faint">
                <tr>
                  <th className="px-3 py-2 text-left font-medium">{t('CLI / 模型')}</th>
                  <th className="px-2.5 py-2 text-right font-medium">{t('请求')}</th>
                  <th className="px-2.5 py-2 text-right font-medium">{t('会话')}</th>
                  <th className="px-2.5 py-2 text-right font-medium">{t('输入')}</th>
                  <th className="px-2.5 py-2 text-right font-medium">{t('输出')}</th>
                  <th className="px-2.5 py-2 text-right font-medium">{t('缓存')}</th>
                  <th className="px-2.5 py-2 text-right font-medium">{t('命中率')}</th>
                  <th className="px-2.5 py-2 text-right font-medium">{t('合计 Token')}</th>
                  <th className="px-3 py-2 text-right font-medium">{t('估算成本')}</th>
                </tr>
              </thead>
              <tbody>
                {visibleModelRows.map((row) => {
                  const cacheTotal = row.cacheRead + row.cacheWrite;
                  const pct = view.maxModelTokens > 0 ? Math.max(2, (row.tokens / view.maxModelTokens) * 100) : 0;
                  return (
                    <tr key={`${row.cliId}:${row.accountId}:${row.model}`} data-dashboard-model-row className="border-t border-line/70 hover:bg-hover/40">
                      <td className="px-3 py-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <BrandIcon icon={row.cliId} size={14} />
                          <span className="truncate font-medium text-fg">{row.model}</span>
                          {row.accountId !== 'default' && (
                            <span className="shrink-0 rounded border border-line px-1 text-2xs text-fg-subtle">{row.accountName}</span>
                          )}
                          {row.subagent && (
                            <span className="shrink-0 rounded-full border border-line-strong bg-surface px-1.5 text-2xs text-fg-subtle">{t('子会话')}</span>
                          )}
                        </div>
                      </td>
                      <td className="px-2.5 py-2 text-right font-mono tabular-nums text-fg">{row.requests.toLocaleString()}</td>
                      <td className="px-2.5 py-2 text-right font-mono tabular-nums text-fg-muted">{row.sessions}</td>
                      <td className="px-2.5 py-2 text-right font-mono tabular-nums text-fg-subtle">{formatCompactTokens(row.input)}</td>
                      <td className="px-2.5 py-2 text-right font-mono tabular-nums text-fg-subtle">{formatCompactTokens(row.output)}</td>
                      <td className="px-2.5 py-2 text-right font-mono tabular-nums text-fg-subtle">{formatCompactTokens(cacheTotal)}</td>
                      <td className="px-2.5 py-2 text-right font-mono tabular-nums text-fg-subtle">
                        {row.cacheHitPct !== null ? formatPercent(row.cacheHitPct) : '--'}
                      </td>
                      <td className="px-2.5 py-2 text-right font-mono tabular-nums">
                        <span className="font-semibold text-fg">{formatCompactTokens(row.tokens)}</span>
                        <span className="mt-1 block h-1 w-full overflow-hidden rounded-full bg-control">
                          <span className={`block h-full rounded-full ${CLI_BAR_CLASSES[row.cliId]}`} style={{ width: `${pct}%` }} />
                        </span>
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-fg-muted">
                        {row.costPriced ? formatUsd(row.costUsd) : t('未定价')}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {sortedModels.length > 10 && (
            <div className="mt-2.5 flex justify-center">
              <button
                type="button"
                onClick={() => setShowAllModels((v) => !v)}
                className="btn-secondary h-7 px-3 text-2xs"
              >
                {showAllModels ? t('收起') : t('展开全部 ({n})', { n: sortedModels.length })}
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

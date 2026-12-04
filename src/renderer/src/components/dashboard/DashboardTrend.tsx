import { useMemo, useState } from 'react';
import { CLI_ORDER, formatCompactTokens, formatUsd, type DashboardRange, type DashboardViewModel, type TrendGrouping, type TrendMetric } from '../../dashboardMetrics';
import { cardClass, CLI_BAR_CLASSES, CLI_DOT_CLASSES, CLI_LABELS } from './shared';
import { T, t } from '../../i18n';

interface DashboardTrendProps {
  view: DashboardViewModel;
  range: DashboardRange;
}

export function DashboardTrend({ view, range }: DashboardTrendProps) {
  const [trendMetric, setTrendMetric] = useState<TrendMetric>('tokens');
  const [trendGrouping, setTrendGrouping] = useState<TrendGrouping>('stacked');
  const [hoveredBucketKey, setHoveredBucketKey] = useState<string | null>(null);
  const trendTitle = view.trend.monthly ? t('月度趋势') : t('每日趋势');
  const trendSubtitle = trendMetric === 'cost'
    ? (view.trend.monthly ? t('按自然月查看估算成本，首尾月份按所选范围统计') : t('按日查看估算成本趋势'))
    : trendMetric === 'sessions'
      ? (view.trend.monthly ? t('按自然月查看活跃 Session，首尾月份按所选范围统计') : t('按日查看活跃 Session 趋势'))
      : (view.trend.monthly ? t('按自然月查看 Token 消耗，首尾月份按所选范围统计') : t('按日查看 Token 消耗趋势'));

  const trendMetricValue = (bucket: { tokens: number; cost: number; sessions: number }) =>
    trendMetric === 'cost' ? bucket.cost : trendMetric === 'sessions' ? bucket.sessions : bucket.tokens;

  const formatTrendValue = (val: number) =>
    trendMetric === 'cost' ? formatUsd(val) : trendMetric === 'sessions' ? String(Math.round(val)) : formatCompactTokens(val);

  const maxTrendVal = useMemo(() => {
    return Math.max(0, ...view.trend.buckets.map((b) => {
      if (trendGrouping === 'total') return trendMetricValue(b);
      return CLI_ORDER.reduce((sum, cliId) => sum + trendMetricValue(b.byCli[cliId] ?? { tokens: 0, cost: 0, sessions: 0 }), 0);
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, trendMetric, trendGrouping]);

  const hoveredBucket = view.trend.buckets.find((b) => b.key === hoveredBucketKey) ?? null;
  return (
    <section aria-label={trendTitle} data-dashboard-trend className={`${cardClass} min-w-0 xl:col-span-7`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-fg">{trendTitle}</h2>
          <p className="mt-0.5 text-2xs text-fg-faint">{trendSubtitle}</p>
        </div>
        <div className="glass-segmented inline-flex rounded-xl p-0.5 text-2xs">
          {([
            ['tokens', 'Token'],
            ['cost', T('成本')],
            ['sessions', 'Session'],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              data-trend-metric={id}
              aria-pressed={trendMetric === id}
              onClick={() => setTrendMetric(id)}
              className={`rounded-lg px-2.5 py-1 transition-all duration-150 ${
                trendMetric === id ? 'bg-elevated font-medium text-fg shadow-sm' : 'text-fg-subtle hover:text-fg'
              }`}
            >
              {t(label)}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <select
            aria-label={t('趋势展示方式')}
            value={trendGrouping}
            onChange={(e) => setTrendGrouping(e.target.value as TrendGrouping)}
            className="h-7 rounded-md border border-line bg-canvas/60 px-2 text-2xs text-fg outline-none focus:border-accent"
          >
            <option value="stacked">{t('按分类')}</option>
            <option value="total">{t('汇总')}</option>
          </select>
          {trendGrouping === 'stacked' && (
            <div className="flex flex-wrap items-center gap-2.5 text-2xs text-fg-subtle">
              {CLI_ORDER.map((cliId) => (
                <span key={cliId} className="inline-flex items-center gap-1">
                  <span className={`h-2 w-2 rounded-full ${CLI_DOT_CLASSES[cliId]}`} aria-hidden="true" />
                  <span>{CLI_LABELS[cliId]}</span>
                </span>
              ))}
            </div>
          )}
        </div>
        <span className="font-mono text-2xs tabular-nums text-fg-subtle">
          {hoveredBucket
            ? `${hoveredBucket.label}: ${formatTrendValue(trendMetricValue(hoveredBucket))}`
            : (view.trend.monthly ? t('月度汇总') : t('每日汇总'))}
        </span>
      </div>

      <div className="mt-4 flex gap-2">
        {/* Y 轴刻度 */}
        <div className="flex h-44 w-12 shrink-0 flex-col justify-between pb-5 text-right font-mono text-2xs tabular-nums text-fg-faint" aria-hidden="true">
          <span>{formatTrendValue(maxTrendVal)}</span>
          <span>{formatTrendValue(maxTrendVal * (2 / 3))}</span>
          <span>{formatTrendValue(maxTrendVal * (1 / 3))}</span>
          <span>0</span>
        </div>

        {/* 柱状图区 */}
        <div className="flex min-w-0 flex-1 items-end gap-1 overflow-x-auto" onMouseLeave={() => setHoveredBucketKey(null)}>
          {view.trend.buckets.map((bucket, idx) => {
            const val = trendMetricValue(bucket);
            const stackSum = CLI_ORDER.reduce((sum, cliId) => sum + trendMetricValue(bucket.byCli[cliId] ?? { tokens: 0, cost: 0, sessions: 0 }), 0);
            const displayVal = trendGrouping === 'total' ? val : stackSum;
            const heightPct = maxTrendVal > 0 && displayVal > 0 ? Math.max(3, (displayVal / maxTrendVal) * 100) : 0;
            const labelStep = Math.max(1, Math.ceil(view.trend.buckets.length / 7));
            const showLabel = idx === view.trend.buckets.length - 1 || idx % labelStep === 0;
            const tipParts = CLI_ORDER
              .map((id) => {
                const v = trendMetricValue(bucket.byCli[id] ?? { tokens: 0, cost: 0, sessions: 0 });
                return v > 0 ? `${CLI_LABELS[id]} ${formatTrendValue(v)}` : '';
              })
              .filter(Boolean);

            return (
              <div
                key={bucket.key}
                onMouseEnter={() => setHoveredBucketKey(bucket.key)}
                title={`${bucket.key}${bucket.partial ? ` ${t('（区间只含本月一部分）')}` : ''}: ${formatTrendValue(displayVal)}${tipParts.length ? ` (${tipParts.join(' · ')})` : ''}`}
                data-trend-partial={bucket.partial ? '' : undefined}
                className={`group flex flex-1 flex-col items-center ${range === 'all' ? 'min-w-2' : 'min-w-0'} ${bucket.partial ? 'opacity-50' : ''}`}
              >
                <div className="flex h-[9.75rem] w-full items-end justify-center rounded-sm px-px transition-colors group-hover:bg-hover/40">
                  {trendGrouping === 'total' ? (
                    <div
                      className="w-full max-w-[1.5rem] rounded-t-sm bg-accent transition-all"
                      style={{ height: `${heightPct}%` }}
                    />
                  ) : (
                    <div
                      className="flex w-full max-w-[1.5rem] flex-col-reverse overflow-hidden rounded-t-sm"
                      style={{ height: `${heightPct}%` }}
                    >
                      {CLI_ORDER.map((cliId) => {
                        const segVal = trendMetricValue(bucket.byCli[cliId] ?? { tokens: 0, cost: 0, sessions: 0 });
                        if (segVal <= 0 || displayVal <= 0) return null;
                        return (
                          <div
                            key={cliId}
                            className={`w-full ${CLI_BAR_CLASSES[cliId]}`}
                            style={{ height: `${(segVal / displayVal) * 100}%` }}
                          />
                        );
                      })}
                    </div>
                  )}
                </div>
                <span className="mt-1 h-4 truncate font-mono text-2xs text-fg-faint">
                  {showLabel ? `${bucket.label}${bucket.partial ? '*' : ''}` : ''}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      <p className="mt-2 text-center text-2xs text-fg-faint">
        {trendMetric === 'sessions'
          ? t('同一会话可在多天活跃，不能直接按日相加')
          : t('按本地日期统计区间内已记录用量')}
      </p>
    </section>
  );
}

import { Activity, Check, Coins, Layers } from 'lucide-react';
import { formatCompactTokens, formatPercent, formatUsd, type DashboardRange, type DashboardViewModel } from '../../dashboardMetrics';
import { cardClass } from './shared';
import { t } from '../../i18n';

interface DashboardKpisProps {
  view: DashboardViewModel;
  range: DashboardRange;
}

export function DashboardKpis({ view, range }: DashboardKpisProps) {
  const tokenKpiLabel = range === 'today'
    ? t('今日 Token')
    : range === '7d'
      ? t('近 7 天 Token')
      : range === '30d'
        ? t('近 30 天 Token')
        : range === 'all'
          ? t('全部 Token')
          : t('年度 Token');
  return (
    <section aria-label={t('核心指标')} data-dashboard-kpis className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <div className={cardClass} data-kpi="tokens">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-fg-subtle">{tokenKpiLabel}</span>
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-accent/15 text-accent">
            <Layers size={14} aria-hidden="true" />
          </span>
        </div>
        <p className="mt-2 font-mono text-2xl font-bold tracking-tight tabular-nums text-fg">
          {formatCompactTokens(view.totalTokens)}
        </p>
        <p className={`mt-1.5 text-2xs ${
          view.comparison.comparable && view.comparison.deltaPct !== null
            ? (view.comparison.deltaPct >= 0 ? 'text-success' : 'text-danger')
            : 'text-fg-faint'
        }`}>
          {view.comparison.comparable && view.comparison.deltaPct !== null
            ? `${view.comparison.deltaPct >= 0 ? '+' : ''}${view.comparison.deltaPct.toFixed(1)}% ${t('较上一周期同期')}`
            : view.comparison.reason === 'partial-day'
              ? t('今天尚未结束 · 暂不比较')
              : t('暂不比较 · 两期覆盖尚不可比')}
        </p>
        <div className="mt-2 flex items-end justify-between gap-2">
          <span className="truncate text-2xs tabular-nums text-fg-faint">
            {t('{n} 条用量记录 · 仅计已知总量', { n: view.recordCount.toLocaleString() })}
          </span>
          <span className="flex h-4 shrink-0 items-end gap-0.5" aria-hidden="true">
            {view.sparkline.map((ratio, idx) => (
              <span
                key={idx}
                className="w-1 rounded-t-sm bg-accent/75"
                style={{ height: `${Math.max(12, Math.round(ratio * 100))}%` }}
              />
            ))}
          </span>
        </div>
      </div>

      <div className={cardClass} data-kpi="sessions">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-fg-subtle">{t('活跃 Session')}</span>
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-violet/15 text-violet">
            <Activity size={14} aria-hidden="true" />
          </span>
        </div>
        <p className="mt-2 font-mono text-2xl font-bold tracking-tight tabular-nums text-violet">
          {view.activeSessions.toLocaleString()}
        </p>
        <p className="mt-1.5 text-2xs text-fg-faint">{t('区间内有用量的原生会话')}</p>
        <p className="mt-2 truncate text-2xs tabular-nums text-fg-faint">
          {t('来自 {agents} 个 Agent、{projects} 个项目', { agents: view.activeAgents, projects: view.activeProjects })}
        </p>
      </div>

      <div className={cardClass} data-kpi="cost">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-fg-subtle">{t('API 等值估算')}</span>
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-warning/15 text-warning">
            <Coins size={14} aria-hidden="true" />
          </span>
        </div>
        <p className="mt-2 font-mono text-2xl font-bold tracking-tight tabular-nums text-warning">
          {view.pricedTokens > 0 ? `≈ ${formatUsd(view.estimatedCostUsd)}` : '--'}
        </p>
        <p className="mt-1.5 text-2xs text-fg-faint">{t('已知金额小计 · 非订阅账单')}</p>
        <p className="mt-2 truncate text-2xs tabular-nums text-fg-faint">
          {t('价格覆盖 {pct}% Token', { pct: view.priceCoveragePct.toFixed(1) })}
        </p>
      </div>

      <div className={cardClass} data-kpi="cache">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-fg-subtle">{t('输入缓存命中率')}</span>
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-success/15 text-success">
            <Check size={14} aria-hidden="true" />
          </span>
        </div>
        <p className="mt-2 font-mono text-2xl font-bold tracking-tight tabular-nums text-success">
          {view.cacheHitPct !== null ? formatPercent(view.cacheHitPct) : '--'}
        </p>
        <p className="mt-1.5 text-2xs text-fg-faint">{t('缓存读取 / 可核对的输入总量')}</p>
        <div className="mt-2 space-y-1">
          <p className="truncate text-2xs tabular-nums text-fg-faint">
            {t('有效样本覆盖 {pct}% Token', { pct: view.cacheSampleCoveragePct.toFixed(1) })}
          </p>
          <div className="h-1 w-full overflow-hidden rounded-full bg-control">
            <div
              className="h-full rounded-full bg-success transition-all"
              style={{ width: `${Math.min(100, Math.round(view.cacheSampleCoveragePct))}%` }}
            />
          </div>
        </div>
      </div>
    </section>
  );
}

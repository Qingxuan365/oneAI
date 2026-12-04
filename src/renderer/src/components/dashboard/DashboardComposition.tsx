import { useMemo } from 'react';
import { formatCompactTokens, formatPercent, type DashboardViewModel } from '../../dashboardMetrics';
import { cardClass, COMP_COLORS } from './shared';
import { t } from '../../i18n';

interface DashboardCompositionProps {
  view: DashboardViewModel;
}

export function DashboardComposition({ view }: DashboardCompositionProps) {
  const donutSegments = useMemo(() => {
    if (view.totalTokens <= 0) return [];
    const r = 42;
    const c = 2 * Math.PI * r;
    let offset = 0;
    return view.composition.map((item) => {
      const len = (item.pct / 100) * c;
      const seg = { ...item, dasharray: `${len} ${c}`, dashoffset: -offset };
      offset += len;
      return seg;
    });
  }, [view]);

  const cacheReadShare = view.totalTokens > 0 ? (view.cacheReadTokens / view.totalTokens) * 100 : 0;
  return (
    <section aria-label={t('Token 构成')} data-dashboard-composition className={cardClass}>
      <h2 className="text-base font-semibold text-fg">{t('Token 构成')}</h2>
      <p className="mt-0.5 text-2xs text-fg-faint">{t('输入、缓存与输出的消耗分布')}</p>

      <div className="mt-5 flex flex-col items-center gap-6 sm:flex-row">
        <div className="relative h-36 w-36 shrink-0">
          <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90" aria-hidden="true">
            <circle cx="60" cy="60" r="42" fill="none" stroke="rgb(var(--color-control))" strokeWidth="13" />
            {donutSegments.map((seg) => (
              <circle
                key={seg.id}
                cx="60"
                cy="60"
                r="42"
                fill="none"
                stroke={COMP_COLORS[seg.id].stroke}
                strokeWidth="13"
                strokeDasharray={seg.dasharray}
                strokeDashoffset={seg.dashoffset}
              />
            ))}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="font-mono text-lg font-bold tabular-nums text-fg">
              {formatPercent(cacheReadShare)}
            </span>
            <span className="text-2xs text-fg-faint">{t('缓存读取占总量')}</span>
          </div>
        </div>

        <div className="w-full min-w-0 flex-1 space-y-2.5">
          {view.composition.map((item) => {
            const meta = COMP_COLORS[item.id];
            return (
              <div key={item.id} className="flex items-center justify-between gap-2 text-xs">
                <span className="flex items-center gap-2 text-fg-muted">
                  <span className={`h-2 w-2 shrink-0 rounded-full ${meta.dot}`} aria-hidden="true" />
                  <span>{t(meta.label)}</span>
                </span>
                <span className="flex items-center gap-3 font-mono tabular-nums">
                  <span className="font-semibold text-fg">{formatCompactTokens(item.tokens)}</span>
                  <span className="w-12 text-right text-2xs text-fg-faint">{item.pct.toFixed(1)}%</span>
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

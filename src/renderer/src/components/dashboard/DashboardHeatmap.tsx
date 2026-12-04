import { useMemo, useState } from 'react';
import { formatCompactTokens, type DashboardRange, type DashboardViewModel, type HeatmapCell } from '../../dashboardMetrics';
import { cardClass, HEATMAP_LEVEL_CLASSES, weekdays } from './shared';
import { t } from '../../i18n';

interface DashboardHeatmapProps {
  view: DashboardViewModel;
  range: DashboardRange;
}

export function DashboardHeatmap({ view, range }: DashboardHeatmapProps) {
  const [hoveredCell, setHoveredCell] = useState<HeatmapCell | null>(null);
  const todayStr = useMemo(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }, []);
  return (
    <section aria-label={t('每日记录')} data-dashboard-heatmap-card className={cardClass}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-2xs font-medium text-fg-faint">{t('每日记录')}</p>
          <h2 className="mt-0.5 text-base font-semibold text-fg">{t('每一天，都有记录。')}</h2>
          <p className="mt-0.5 font-mono text-2xs text-fg-faint">
            {view.heatmap.startDate.replace(/-/g, '/')} -- {view.heatmap.endDate.replace(/-/g, '/')} · {t('每个方格代表一天')}
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <span className="font-mono text-xl font-semibold tabular-nums text-fg">{view.heatmap.activeDays}</span>
          <span className="text-xs text-fg-subtle">{t('个活跃日')}</span>
          <span className="rounded-md border border-line bg-canvas/50 px-2 py-1 text-2xs text-fg-subtle">
            {t('最近 12 个月')}
          </span>
        </div>
      </div>

      <div className="mt-4 overflow-x-auto pb-1" onMouseLeave={() => setHoveredCell(null)}>
        <div
          className="grid w-full min-w-[42rem] gap-1"
          style={{
            gridTemplateColumns: `auto repeat(${Math.max(1, view.heatmap.weeks.length)}, minmax(0, 1fr))`,
            gridTemplateRows: '1rem repeat(7, auto)',
          }}
          role="group"
          aria-label={t('每日 Token 活跃度方块图')}
          data-dashboard-heatmap
        >
          <div className="row-span-full grid grid-rows-subgrid items-center pr-1.5 text-2xs leading-none text-fg-faint" aria-hidden="true">
            <span />
            {weekdays().map((name, idx) => <span key={name}>{idx % 2 === 0 ? name : ''}</span>)}
          </div>
          {view.heatmap.weeks.map((week, column) => {
            const month = Number(week[0].date.slice(5, 7));
            const nextMonth = column + 1 < view.heatmap.weeks.length ? Number(view.heatmap.weeks[column + 1][0].date.slice(5, 7)) : month;
            const showMonth = column === 0 ? nextMonth === month : month !== Number(view.heatmap.weeks[column - 1][0].date.slice(5, 7));
            const isLast = column === view.heatmap.weeks.length - 1;
            return (
              <div key={week[0].date} className="row-span-full grid grid-rows-subgrid">
                <span className="relative text-2xs leading-4 text-fg-faint" aria-hidden="true">
                  {showMonth && (
                    <span className={`absolute top-0 whitespace-nowrap ${isLast ? 'right-0' : 'left-0'}`}>
                      {t(`${month}月`)}
                    </span>
                  )}
                </span>
                {week.map((cell) => {
                  const visual = cell.status === 'future'
                    ? 'bg-control/25 opacity-35'
                    : cell.status === 'missing'
                      ? 'heatmap-cell-missing'
                      : HEATMAP_LEVEL_CLASSES[cell.level];
                  const dimOut = range !== 'overview' && range !== 'all' && !cell.inActiveRange && cell.status !== 'future'
                    ? 'opacity-45'
                    : '';
                  const title = cell.status === 'future'
                    ? undefined
                    : cell.status === 'missing'
                      ? t('{date}：无日志覆盖', { date: cell.date })
                      : cell.tokens > 0
                        ? t('{date}：{tokens} Token · {requests} 次请求 · {sessions} 个会话', {
                          date: cell.date,
                          tokens: formatCompactTokens(cell.tokens),
                          requests: cell.requests,
                          sessions: cell.sessions,
                        })
                        : t('{date}：无请求', { date: cell.date });
                  return (
                    <span
                      key={cell.date}
                      title={title}
                      onMouseEnter={cell.status === 'future' ? undefined : () => setHoveredCell(cell)}
                      data-dashboard-cell
                      data-date={cell.date}
                      data-status={cell.status}
                      data-level={cell.level}
                      className={`aspect-square w-full rounded-[3px] transition-opacity ${visual} ${dimOut} ${cell.date === todayStr ? 'ring-1 ring-accent' : ''}`}
                    />
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-2xs text-fg-faint">
        <span className="truncate tabular-nums">
          {hoveredCell
            ? (hoveredCell.status === 'missing'
              ? t('{date}：无日志覆盖', { date: hoveredCell.date })
              : t('{date}：{tokens} Token · {requests} 次请求 · {sessions} 个会话', {
                date: hoveredCell.date,
                tokens: formatCompactTokens(hoveredCell.tokens),
                requests: hoveredCell.requests,
                sessions: hoveredCell.sessions,
              }))
            : view.heatmap.peakDay
              ? `${t('峰值日 {date} · {tokens} Token', {
                date: view.heatmap.peakDay.date.slice(5).replace('-', '/'),
                tokens: formatCompactTokens(view.heatmap.peakDay.tokens),
              })} · ${t('{n} 天无日志', { n: view.heatmap.missingDays })}`
              : t('当前筛选条件下暂无活跃记录')}
        </span>
        <div className="flex items-center gap-1.5" aria-hidden="true">
          <span>{t('少')}</span>
          {HEATMAP_LEVEL_CLASSES.map((cls) => <span key={cls} className={`h-3 w-3 rounded-[3px] ${cls}`} />)}
          <span>{t('多')}</span>
          <span className="mx-1">·</span>
          <span className="heatmap-cell-missing inline-block h-3 w-3 rounded-[3px]" />
          <span>{t('斜线缺失')}</span>
        </div>
      </div>
    </section>
  );
}

import type { Dispatch, SetStateAction } from 'react';
import { FilterX } from 'lucide-react';
import type { DashboardStats } from '../../types';
import { CLI_ORDER, type DashboardFilter, type DashboardViewModel } from '../../dashboardMetrics';
import { CLI_LABELS, RANGE_OPTIONS, selectClass } from './shared';
import { t } from '../../i18n';

interface DashboardFilterBarProps {
  stats: DashboardStats | null;
  view: DashboardViewModel | null;
  filter: DashboardFilter;
  setFilter: Dispatch<SetStateAction<DashboardFilter>>;
  accountOptions: Array<{ value: string; label: string }>;
  /** 与当前 Agent / 账号同时存在的项目（联动筛选） */
  projectOptions: DashboardStats['projects'];
}

export function DashboardFilterBar({ stats, view, filter, setFilter, accountOptions, projectOptions }: DashboardFilterBarProps) {
  const hasActiveFilters = filter.cliId !== 'all' || filter.projectKey !== 'all' || filter.accountKey !== 'all' || Boolean(filter.modelKey);
  const clearFilters = () => setFilter((prev) => ({ ...prev, cliId: 'all', projectKey: 'all', accountKey: 'all', modelKey: undefined }));
  return (
    <>
      {/* 数据覆盖状态条 */}
      {view && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface/55 px-3.5 py-2 text-xs text-fg-subtle">
          <div className="flex items-center gap-2">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent" aria-hidden="true" />
            <span>
              {t('区间记录已整理 · {active} 天有记录 · {missing} 天无日志 · 价格覆盖 {pct}%', {
                active: view.rangeActiveDays,
                missing: view.rangeMissingDays,
                pct: view.priceCoveragePct.toFixed(1),
              })}
            </span>
          </div>
          {hasActiveFilters && (
            <div className="flex flex-wrap items-center gap-1.5">
              {filter.cliId !== 'all' && (
                <button
                  type="button"
                  onClick={() => setFilter((p) => ({ ...p, cliId: 'all' }))}
                  className="rounded-full border border-accent/40 bg-accent/10 px-2 py-0.5 text-2xs text-accent hover:bg-accent/20"
                >
                  {CLI_LABELS[filter.cliId]} ×
                </button>
              )}
              {filter.projectKey !== 'all' && (
                <button
                  type="button"
                  onClick={() => setFilter((p) => ({ ...p, projectKey: 'all' }))}
                  className="rounded-full border border-accent/40 bg-accent/10 px-2 py-0.5 text-2xs text-accent hover:bg-accent/20"
                >
                  {stats?.projects.find((p) => p.key === filter.projectKey)?.name ?? filter.projectKey} ×
                </button>
              )}
              {filter.accountKey !== 'all' && (
                <button
                  type="button"
                  onClick={() => setFilter((p) => ({ ...p, accountKey: 'all' }))}
                  className="rounded-full border border-accent/40 bg-accent/10 px-2 py-0.5 text-2xs text-accent hover:bg-accent/20"
                >
                  {accountOptions.find((a) => a.value === filter.accountKey)?.label ?? filter.accountKey} ×
                </button>
              )}
              {filter.modelKey && (
                <button
                  type="button"
                  onClick={() => setFilter((p) => ({ ...p, modelKey: undefined }))}
                  className="rounded-full border border-accent/40 bg-accent/10 px-2 py-0.5 text-2xs text-accent hover:bg-accent/20"
                >
                  {view.breakdowns.model[0]?.label ?? filter.modelKey.slice(filter.modelKey.indexOf(':') + 1)} ×
                </button>
              )}
              <button
                type="button"
                onClick={clearFilters}
                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-2xs text-fg-muted hover:bg-hover hover:text-fg"
              >
                <FilterX size={12} aria-hidden="true" />
                <span>{t('清除筛选')}</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* 时间选项卡（macOS 分段胶囊） + 三维过滤下拉 */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line/70 pb-3">
        <div className="space-y-1.5">
          <div className="glass-segmented inline-flex flex-wrap items-center gap-0.5 rounded-xl p-1" role="tablist" aria-label={t('时间范围')}>
            {RANGE_OPTIONS.map((opt) => {
              const active = filter.range === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-dashboard-range={opt.id}
                  onClick={() => setFilter((prev) => ({ ...prev, range: opt.id }))}
                  className={`rounded-lg px-3 py-1 text-ui transition-all duration-150 ${
                    active ? 'bg-elevated font-semibold text-fg shadow-sm' : 'text-fg-subtle hover:text-fg'
                  }`}
                >
                  {t(opt.label)}
                </button>
              );
            })}
          </div>
          {stats && view && (
            <p className="px-1 font-mono text-2xs text-fg-faint" data-dashboard-range-dates>
              {view.startDate} -- {view.endDate} · {stats.timezone}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label={t('按 Agent 筛选')}
            data-dashboard-filter="agent"
            value={filter.cliId}
            onChange={(e) => setFilter((prev) => ({ ...prev, cliId: e.target.value as DashboardFilter['cliId'] }))}
            className={selectClass}
          >
            <option value="all">{t('全部 Agent')}</option>
            {CLI_ORDER.map((id) => (
              <option key={id} value={id}>{CLI_LABELS[id]}</option>
            ))}
          </select>

          <select
            aria-label={t('按项目筛选')}
            data-dashboard-filter="project"
            value={filter.projectKey}
            onChange={(e) => setFilter((prev) => ({ ...prev, projectKey: e.target.value }))}
            className={`${selectClass} max-w-[13rem]`}
          >
            <option value="all">{t('全部项目')}</option>
            {projectOptions.map((p) => (
              <option key={p.key} value={p.key} title={p.path}>{p.name}</option>
            ))}
          </select>

          <select
            aria-label={t('按账号筛选')}
            data-dashboard-filter="account"
            value={filter.accountKey}
            onChange={(e) => setFilter((prev) => ({ ...prev, accountKey: e.target.value }))}
            className={`${selectClass} max-w-[13rem]`}
          >
            <option value="all">{t('全部账号')}</option>
            {accountOptions.map((a) => (
              <option key={a.value} value={a.value}>{a.label}</option>
            ))}
          </select>
        </div>
      </div>
    </>
  );
}

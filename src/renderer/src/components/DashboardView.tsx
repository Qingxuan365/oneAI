import React, { useCallback, useMemo, useState, type SetStateAction } from 'react';
import { ArrowLeft, Info, RotateCw } from 'lucide-react';
import type { Account, CliDef, QuotaData, TaskSession } from '../types';
import { computeDashboardView, dashboardFilterOptions, reconcileDashboardFilter, type DashboardFilter } from '../dashboardMetrics';
import { useDashboardStats } from '../hooks/useDashboardStats';
import { buildQuotaRows, CLI_LABELS } from './dashboard/shared';
import { DashboardFilterBar } from './dashboard/DashboardFilterBar';
import { DashboardKpis } from './dashboard/DashboardKpis';
import { DashboardHeatmap } from './dashboard/DashboardHeatmap';
import { DashboardTrend } from './dashboard/DashboardTrend';
import { DashboardBreakdown } from './dashboard/DashboardBreakdown';
import { DashboardComposition } from './dashboard/DashboardComposition';
import { DashboardQuotas } from './dashboard/DashboardQuotas';
import { DashboardModels } from './dashboard/DashboardModels';
import { DashboardTasks } from './dashboard/DashboardTasks';
import { t } from '../i18n';
import { LearningStats } from './LearningStats';

interface DashboardViewProps {
  isActive: boolean;
  accounts: Account[];
  quotas: Record<string, QuotaData>;
  visibleClis: CliDef[];
  tasks: TaskSession[];
  onRefreshQuotas: () => Promise<void>;
  onSelectTask: (taskId: string) => void;
  onBackToTerminal?: () => void;
  /** 传入当前语言，使 React.memo 在切换语言时同步重绘 */
  language?: string;
}

/** 数据面板：组合各区块；统计数据由 useDashboardStats 读取，计算在 dashboardMetrics，区块组件在 ./dashboard/ */
export const DashboardView: React.FC<DashboardViewProps> = React.memo(({
  isActive,
  accounts,
  quotas,
  visibleClis,
  tasks,
  onRefreshQuotas,
  onSelectTask,
  onBackToTerminal,
  language,
}) => {
  const { stats, loading, error, reload } = useDashboardStats(isActive, accounts, language);
  const [quotaRefreshing, setQuotaRefreshing] = useState(false);
  const [tab, setTab] = useState<'usage' | 'learning'>('usage');

  const [filter, setRawFilter] = useState<DashboardFilter>({
    range: 'overview',
    cliId: 'all',
    projectKey: 'all',
    accountKey: 'all',
  });
  // 每次筛选变更都清掉与新条件矛盾的旧条件，避免组合出必然为空的页面
  const setFilter = useCallback((update: SetStateAction<DashboardFilter>) => {
    setRawFilter((prev) => reconcileDashboardFilter(stats, prev, typeof update === 'function' ? update(prev) : update));
  }, [stats]);

  const handleRefreshAll = useCallback(() => {
    reload();
    setQuotaRefreshing(true);
    void onRefreshQuotas().finally(() => {
      setTimeout(() => setQuotaRefreshing(false), 400);
    });
  }, [onRefreshQuotas, reload]);

  const handleRefreshQuotaOnly = useCallback(() => {
    if (quotaRefreshing) return;
    setQuotaRefreshing(true);
    void onRefreshQuotas().finally(() => {
      setTimeout(() => setQuotaRefreshing(false), 400);
    });
  }, [onRefreshQuotas, quotaRefreshing]);

  const unknownProjectLabel = t('未记录项目');
  const view = useMemo(
    // 以数据读取时刻为「现在」：与快照内容一致；跨过午夜时 useDashboardStats 会自动重读
    () => (stats ? computeDashboardView(stats, filter, stats.generatedAt || Date.now(), unknownProjectLabel) : null),
    [stats, filter, unknownProjectLabel],
  );

  const toggleFilter = (patch?: Partial<Pick<DashboardFilter, 'cliId' | 'projectKey' | 'accountKey' | 'modelKey'>>) => {
    if (!patch) return;
    setFilter((prev) => ({
      ...prev,
      ...(patch.cliId !== undefined ? { cliId: prev.cliId === patch.cliId ? 'all' : patch.cliId } : {}),
      ...(patch.projectKey !== undefined ? { projectKey: prev.projectKey === patch.projectKey ? 'all' : patch.projectKey } : {}),
      ...(patch.accountKey !== undefined ? { accountKey: prev.accountKey === patch.accountKey ? 'all' : patch.accountKey } : {}),
      ...(patch.modelKey !== undefined ? { modelKey: prev.modelKey === patch.modelKey ? undefined : patch.modelKey } : {}),
    }));
  };

  const quotaCards = useMemo(
    () => buildQuotaRows(quotas, visibleClis, accounts),
    // language 变化时按新语言重新生成文案
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [quotas, visibleClis, accounts, language],
  );

  const facets = useMemo(() => (stats ? dashboardFilterOptions(stats, filter) : null), [stats, filter]);
  const accountOptions = useMemo(() => {
    if (!stats) return [];
    return stats.accounts
      .map((a) => ({ value: `${a.cliId}:${a.accountId}`, label: `${CLI_LABELS[a.cliId]} · ${a.name}` }))
      .filter((a) => a.value === filter.accountKey || !facets || facets.accountKeys.has(a.value));
  }, [stats, facets, filter.accountKey]);
  const projectOptions = useMemo(
    () => (stats?.projects ?? []).filter((p) => p.key === filter.projectKey || !facets || facets.projectKeys.has(p.key)),
    [stats, facets, filter.projectKey],
  );

  const scrollToModels = () => {
    document.getElementById('dashboard-model-details')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div id="oneai-dashboard-view" className="flex h-full w-full flex-col overflow-clip bg-canvas text-fg">
      <div className="dashboard-section shrink-0 space-y-5 overflow-hidden pt-6" data-dashboard-header>
        {/* 顶部标题与操作栏 */}
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-2xs font-semibold uppercase tracking-wider text-fg-faint">{t('使用足迹')}</p>
            <h1 className="mt-1 text-3xl font-bold tracking-tight text-fg">{t('数据面板')}</h1>
            <p className="mt-1 text-ui text-fg-subtle">{t('从每日使用，到每一次投入。')}</p>
          </div>
          <div className="flex items-center gap-2">
            {onBackToTerminal && (
              <button type="button" onClick={onBackToTerminal} className="btn-secondary h-8 px-3 text-xs">
                <ArrowLeft size={14} aria-hidden="true" />
                <span>{t('返回终端')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleRefreshAll}
              disabled={loading}
              aria-label={t('刷新数据面板数据')}
              className="btn-secondary h-8 px-3 text-xs"
            >
              <RotateCw size={13} className={loading ? 'animate-spin text-accent' : ''} aria-hidden="true" />
              <span>{t('刷新')}</span>
            </button>
          </div>
        </header>

        <div className="flex gap-2" role="group" aria-label={t('数据面板')}>
          <button type="button" className={tab === 'usage' ? 'btn-primary' : 'btn-secondary'} aria-pressed={tab === 'usage'} onClick={() => setTab('usage')}>{t('使用足迹')}</button>
          <button type="button" className={tab === 'learning' ? 'btn-primary' : 'btn-secondary'} aria-pressed={tab === 'learning'} onClick={() => setTab('learning')}>{t('学习统计')}</button>
        </div>
        {tab === 'usage' && <DashboardFilterBar stats={stats} view={view} filter={filter} setFilter={setFilter} accountOptions={accountOptions} projectOptions={projectOptions} />}
      </div>

      <div className="dashboard-section min-h-0 flex-1 space-y-5 overflow-x-hidden overflow-y-auto pb-6 pt-5" data-dashboard-scroll>
        <div hidden={tab !== 'learning'}><LearningStats /></div>
        <div hidden={tab !== 'usage'} className="space-y-5">
        {loading && !stats && (
          <div className="rounded-xl border border-line bg-surface/60 p-12 text-center text-sm text-fg-subtle">
            {t('正在整理本机各 CLI 会话与用量记录…')}
          </div>
        )}
        {error && (
          <div role="alert" className="rounded-xl border border-danger/40 bg-danger/10 p-4 text-sm text-danger">
            {error}
          </div>
        )}

        {stats && view && (
          <>
            <DashboardKpis view={view} range={filter.range} />
            <DashboardHeatmap view={view} range={filter.range} />

            {/* 第 3 行：趋势柱状图 + Top 5 用量分布 */}
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
              <DashboardTrend view={view} range={filter.range} />
              <DashboardBreakdown view={view} filter={filter} toggleFilter={toggleFilter} scrollToModels={scrollToModels} />
            </div>

            {/* 第 4 行：Token 构成环形图 + 账号配额实时快照 */}
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              <DashboardComposition view={view} />
              <DashboardQuotas quotaCards={quotaCards} quotaRefreshing={quotaRefreshing} onRefresh={handleRefreshQuotaOnly} />
            </div>

            <DashboardModels view={view} />
            <DashboardTasks tasks={tasks} onSelectTask={onSelectTask} />

            {/* 底部说明 */}
            <div className="flex items-start gap-2 rounded-xl border border-line/70 bg-surface/40 px-3.5 py-2.5 text-2xs leading-relaxed text-fg-faint">
              <Info size={13} className="mt-0.5 shrink-0 text-fg-subtle" aria-hidden="true" />
              <p>
                {t('汇总本机 Claude Code、Codex 与 Antigravity 的历史会话记录；API 等值成本按公开费率对已收录模型估算，内部模型与未定价模型记为「未定价」并计入价格覆盖率，仅供参考而非实际账单。')}
              </p>
            </div>
          </>
        )}
        </div>
      </div>
    </div>
  );
});

DashboardView.displayName = 'DashboardView';

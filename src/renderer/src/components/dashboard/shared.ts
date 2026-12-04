import type { Account, CliDef, QuotaData, UsageCli } from '../../types';
import type { DashboardRange } from '../../dashboardMetrics';
import { T, t } from '../../i18n';

/** 数据面板各区块共用的标签、配色、样式类与纯计算 */

export const CLI_LABELS: Record<UsageCli, string> = {
  codex: 'Codex',
  agy: 'Antigravity',
  claude: 'Claude Code',
  pi: 'Pi',
};

export const CLI_BAR_CLASSES: Record<UsageCli, string> = {
  codex: 'bg-accent',
  agy: 'bg-warning',
  claude: 'bg-violet',
  pi: 'bg-success',
};

export const CLI_DOT_CLASSES: Record<UsageCli, string> = {
  codex: 'bg-accent',
  agy: 'bg-warning',
  claude: 'bg-violet',
  pi: 'bg-success',
};

export const RANGE_OPTIONS: Array<{ id: DashboardRange; label: string }> = [
  { id: 'overview', label: T('概览') },
  { id: 'today', label: T('今天') },
  { id: '7d', label: T('7 天') },
  { id: '30d', label: T('近 30 天') },
  { id: 'all', label: T('全部') },
];

export const HEATMAP_LEVEL_CLASSES = [
  'bg-control/75',
  'bg-success/25',
  'bg-success/50',
  'bg-success/75',
  'bg-success',
] as const;

export const COMP_COLORS: Record<'input' | 'cacheRead' | 'cacheWrite' | 'output', { label: string; dot: string; stroke: string }> = {
  input: { label: T('输入'), dot: 'bg-accent', stroke: 'rgb(var(--color-accent))' },
  cacheRead: { label: T('缓存读取'), dot: 'bg-violet', stroke: 'rgb(var(--color-violet))' },
  cacheWrite: { label: T('缓存写入'), dot: 'bg-warning', stroke: 'rgb(var(--color-warning))' },
  output: { label: T('输出'), dot: 'bg-success', stroke: 'rgb(var(--color-success))' },
};

export const weekdays = () => [t('一'), t('二'), t('三'), t('四'), t('五'), t('六'), t('日')];

export function quotaBarColor(usedPct: number): string {
  if (usedPct >= 85) return 'bg-danger';
  if (usedPct >= 60) return 'bg-warning';
  return 'bg-success';
}

export function resetDisplay(reset: string): string {
  if (!reset || reset === '--') return '--';
  if (reset === t('已就绪') || reset === t('已重置') || reset === t('近期重置')) return reset;
  return t('{reset} 后重置', { reset });
}

export interface QuotaRowItem {
  id: string;
  cliId: string;
  title: string;
  subtitle?: string;
  windows: Array<{ label: string; remainingPct: number; reset: string }>;
  message?: string;
}

export const cardClass = 'glass-card rounded-2xl border border-line/80 p-4 transition-all duration-150 hover:border-line-strong/90';
export const selectClass = 'h-8 rounded-xl border border-line/80 bg-surface/80 px-2.5 text-xs text-fg outline-none transition-all duration-150 hover:border-line-strong focus:border-accent focus:ring-2 focus:ring-accent/20';

/** 账号配额卡片：已安装或有额度数据的 CLI，先默认账号再各附加账号；Antigravity 按模型分组展开 */
export function buildQuotaRows(quotas: Record<string, QuotaData>, visibleClis: CliDef[], accounts: Account[]): QuotaRowItem[] {
  const items: QuotaRowItem[] = [];
  const installedIds = new Set(visibleClis.map((c) => c.id));
  const pushQuota = (id: string, cliId: string, title: string, subtitle: string | undefined, q?: QuotaData) => {
    if (!q) return;
    if (cliId === 'agy' && q.quotaGroups && q.quotaGroups.length > 0) {
      for (const g of q.quotaGroups) {
        const windows: QuotaRowItem['windows'] = [];
        if (g.fiveHourPercent >= 0) windows.push({ label: t('5 小时窗口'), remainingPct: g.fiveHourPercent, reset: g.fiveHourResetsIn });
        if (g.sevenDayPercent >= 0) windows.push({ label: t('7 天窗口'), remainingPct: g.sevenDayPercent, reset: g.sevenDayResetsOn });
        items.push({ id: `${id}:${g.group}`, cliId, title, subtitle: g.group, windows });
      }
      return;
    }
    const windows: QuotaRowItem['windows'] = [];
    if (q.fiveHourPercent >= 0) windows.push({ label: t('5 小时窗口'), remainingPct: q.fiveHourPercent, reset: q.fiveHourResetsIn });
    if (q.sevenDayPercent >= 0) windows.push({ label: t('7 天窗口'), remainingPct: q.sevenDayPercent, reset: q.sevenDayResetsOn });
    items.push({ id, cliId, title, subtitle, windows, message: windows.length === 0 ? q.message : undefined });
  };

  for (const cliId of ['agy', 'codex', 'claude', 'kimi'] as const) {
    if (!installedIds.has(cliId) && !quotas[cliId]) continue;
    const q = quotas[cliId];
    const title = q?.cliName ?? (cliId === 'kimi' ? 'Kimi Code' : CLI_LABELS[cliId]);
    const cliAccounts = accounts.filter((a) => a.cliId === cliId);
    pushQuota(cliId, cliId, title, cliAccounts.length > 0 ? t('默认账号') : (q?.model || undefined), q);
    for (const acc of cliAccounts) {
      pushQuota(acc.id, cliId, title, acc.name, quotas[acc.id]);
    }
  }
  return items;
}

import type { Account, QuotaData } from './types';
import { ACCOUNT_CLIS, quotaKey } from './accounts';
import { t } from './i18n';

/** 支持额度用尽一键接力的 CLI：即支持多账号的 CLI */
export function isRelayCli(cliId: string): boolean {
  return ACCOUNT_CLIS.some((cli) => cli.id === cliId);
}

/** 额度数据显示 5h 或 7d 剩余不到 1%（-1 表示未知，不计入） */
export function isQuotaExhausted(quota?: Pick<QuotaData, 'fiveHourPercent' | 'sevenDayPercent'> | null): boolean {
  if (!quota) return false;
  return [quota.fiveHourPercent, quota.sevenDayPercent].some((value) => typeof value === 'number' && value >= 0 && value < 1);
}

/** 已知的剩余额度（5h 与 7d 中较小者），全部未知时为 undefined */
function knownRemaining(quota?: QuotaData): number | undefined {
  if (!quota) return undefined;
  const known = [quota.fiveHourPercent, quota.sevenDayPercent].filter((value) => typeof value === 'number' && value >= 0);
  return known.length > 0 ? Math.min(...known) : undefined;
}

export interface RelayTarget {
  /** 缺省为该 CLI 的默认账号 */
  accountId?: string;
  name: string;
}

/**
 * 选接力账号：同一 CLI 下除当前账号外的其他账号（含默认账号），跳过额度已知用尽的；
 * 已知剩余额度的按剩余从多到少排在前面，额度未知的（如 Claude Code 附加账号）按原顺序排在后面。
 */
export function pickRelayAccount(
  cliId: string,
  currentAccountId: string | undefined,
  accounts: Account[],
  quotas: Record<string, QuotaData>,
): RelayTarget | null {
  const candidates: Array<RelayTarget & { remaining?: number; order: number }> = [];
  const all: Array<{ accountId?: string; name: string }> = [
    { accountId: undefined, name: t('默认账号') },
    ...accounts.filter((account) => account.cliId === cliId).map((account) => ({ accountId: account.id, name: account.name })),
  ];
  all.forEach((item, order) => {
    if ((item.accountId ?? '') === (currentAccountId ?? '')) return;
    const quota = quotas[quotaKey(cliId, item.accountId)];
    if (isQuotaExhausted(quota)) return;
    candidates.push({ ...item, remaining: knownRemaining(quota), order });
  });
  candidates.sort((a, b) => {
    const aKnown = a.remaining !== undefined;
    const bKnown = b.remaining !== undefined;
    if (aKnown !== bKnown) return aKnown ? -1 : 1;
    if (aKnown && bKnown && a.remaining !== b.remaining) return b.remaining! - a.remaining!;
    return a.order - b.order;
  });
  const best = candidates[0];
  return best ? { accountId: best.accountId, name: best.name } : null;
}

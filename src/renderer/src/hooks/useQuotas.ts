import { useEffect, useRef, useState } from 'react';
import type { Account, QuotaData } from '../types';
import { t } from '../i18n';

/** 浏览器独立预览（没有 Electron 主进程）时的调试降级数据 */
function previewQuotas(): Record<string, QuotaData> {
  const now = Date.now();
  return {
    kimi: { cliId: 'kimi', cliName: 'Kimi Code', model: 'Kimi Coding', planType: 'Kimi Coding', fiveHourPercent: 100, fiveHourResetsIn: '4h 12m', sevenDayPercent: 12, sevenDayResetsOn: 'Resets Wed', lastUpdated: now, status: 'normal' },
    codex: { cliId: 'codex', cliName: 'Codex', model: 'Codex', planType: 'Plus', fiveHourPercent: 100, fiveHourResetsIn: '--', sevenDayPercent: 100, sevenDayResetsOn: '--', lastUpdated: now, status: 'normal' },
    claude: { cliId: 'claude', cliName: 'Claude Code', model: 'Claude Code', planType: 'Pro', fiveHourPercent: 100, fiveHourResetsIn: '--', sevenDayPercent: 100, sevenDayResetsOn: '--', lastUpdated: now, status: 'normal' },
    opencode: { cliId: 'opencode', cliName: 'OpenCode', model: 'Auto', fiveHourPercent: 0, fiveHourResetsIn: '--', sevenDayPercent: 0, sevenDayResetsOn: '--', lastUpdated: now, status: 'offline', message: t('未检测到本地配置') },
    grok: { cliId: 'grok', cliName: 'Grok Build', model: 'Grok', planType: 'xAI Premium', fiveHourPercent: 100, fiveHourResetsIn: '--', sevenDayPercent: 100, sevenDayResetsOn: '--', lastUpdated: now, status: 'normal' },
  };
}

/** 各 CLI（按账号区分）的额度：启动时拉取一次，之后订阅主进程推送 */
export function useQuotas(accounts: Account[]) {
  const scope = JSON.stringify(accounts.map(a => [a.id, a.cliId, a.configDir]));
  const [snapshot, setSnapshot] = useState<{ scope: string; data: Record<string, QuotaData> }>();
  const quotas = snapshot?.scope === scope ? snapshot.data : {};
  const quotasRef = useRef(quotas);
  quotasRef.current = quotas;

  useEffect(() => {
    const api = window.electronAPI;
    if (!api) {
      setSnapshot({ scope, data: previewQuotas() });
      return;
    }
    let disposed = false;
    let received = false;
    const contentKey = (all: Record<string, QuotaData>) => JSON.stringify(all, (key, value) => key === 'lastUpdated' ? undefined : value);
    const apply = (data: Record<string, QuotaData>) => {
      if (disposed || !data) return;
      received = true;
      setSnapshot(prev => prev?.scope === scope && contentKey(prev.data) === contentKey(data) ? prev : { scope, data });
    };
    // 手动刷新也通过主进程广播应用，避免旧 invoke 的返回值覆盖后到的推送。
    const unsubscribe = api.onQuotaUpdate(apply);
    void api.getAllQuotas().then(all => { if (!received) apply(all); }).catch(() => {});
    return () => { disposed = true; unsubscribe(); };
  }, [scope]);

  return { quotas, quotasRef };
}

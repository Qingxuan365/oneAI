import { useEffect, useRef, useState } from 'react';
import type { QuotaData } from '../types';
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
export function useQuotas() {
  const [quotas, setQuotas] = useState<Record<string, QuotaData>>({});
  const quotasRef = useRef(quotas);
  quotasRef.current = quotas;

  useEffect(() => {
    if (!window.electronAPI) {
      setQuotas(previewQuotas());
      return;
    }
    window.electronAPI.getAllQuotas().then((all) => {
      if (all) setQuotas(all);
    });
    // 主进程每次刷新都会推送（Claude statusLine 快照一更新就推），多数时候只有 lastUpdated 变化；
    // 内容未变时保留原对象，避免整个界面重渲染
    const contentKey = (all: Record<string, QuotaData>) => JSON.stringify(all, (key, value) => (key === 'lastUpdated' ? undefined : value));
    const unsub = window.electronAPI.onQuotaUpdate((updatedQuotas) => {
      if (!updatedQuotas) return;
      setQuotas((prev) => (contentKey(prev) === contentKey(updatedQuotas) ? prev : updatedQuotas));
    });
    return () => unsub();
  }, []);

  return { quotas, setQuotas, quotasRef };
}

import { useEffect, useRef, useState } from 'react';
import { ArrowUpCircle, RefreshCw } from 'lucide-react';
import { sortClisAlphabetically } from '../../clis';
import { useCliUpdateCheck } from '../../hooks/useCliUpdateCheck';
import { t } from '../../i18n';
import type { CliUpdateInfo } from '../../types';
import { BrandIcon } from '../BrandIcon';
import { Section, SETTINGS_ROW_CLASS } from './controls';

interface Props {
  clis: { id: string; name: string }[];
  installed: Record<string, boolean> | null;
  onRedetect: () => void | Promise<void>;
  onRunUpdate: (update: CliUpdateInfo) => void;
}

export function CliUpdatesSection({ clis, installed, onRedetect, onRunUpdate }: Props) {
  const { updates, versions, status, error, available, check } = useCliUpdateCheck(false);
  const [detecting, setDetecting] = useState(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const checking = detecting || status === 'checking';
  const list = sortClisAlphabetically(clis.filter((cli) => installed?.[cli.id]));
  const updateCount = list.filter((cli) => updates[cli.id]).length;

  const refresh = async () => {
    if (checking) return;
    setDetecting(true);
    await Promise.resolve().then(onRedetect).catch(() => {});
    if (!mounted.current) return;
    setDetecting(false);
    check();
  };

  return <Section title={t('CLI 更新')}>
    <div data-settings-cli-updates className="space-y-2.5">
      <div className={SETTINGS_ROW_CLASS}>
        <span role="status" className="min-w-0 break-words text-xs text-fg-muted">
          {checking ? t('检查中…')
            : status === 'failed' ? (error || t('检查更新失败，请稍后重试'))
              : updateCount ? t('{n} 个可更新', { n: updateCount })
                : status === 'latest' ? t('未发现可用的 CLI 更新')
                  : t('检查已安装 CLI 是否有新版本')}
        </span>
        <button type="button" data-settings-check-cli-updates onClick={() => void refresh()} disabled={!available || checking}
          className="btn-secondary flex items-center gap-1.5 px-3 py-1.5 text-xs">
          <RefreshCw size={12} className={checking ? 'animate-spin' : undefined} aria-hidden="true" />
          {t('检查 CLI 更新')}
        </button>
      </div>
      {installed === null && <p className="text-xs text-fg-faint">{t('检测中…')}</p>}
      {installed && list.length === 0 && <p className="text-xs text-fg-faint">{t('未检测到已安装的 CLI。')}</p>}
      {list.length > 0 && <ul aria-label={t('已安装的 CLI')} className="divide-y divide-line overflow-hidden rounded-xl border border-line">
        {list.map((cli) => {
          const update = updates[cli.id];
          return <li key={cli.id} data-settings-installed-cli={cli.id} className="flex items-center gap-2.5 bg-muted px-3 py-2">
            <BrandIcon icon={cli.id} size={16} />
            <div className="min-w-0 flex-1">
              <span className="block truncate text-ui text-fg">{cli.name}</span>
              {(update || versions[cli.id]) && <span className="block truncate font-mono text-xs text-fg-muted">
                {update ? `${update.currentVersion} → ${update.latestVersion}` : versions[cli.id]}
              </span>}
            </div>
            {update ? <button type="button" disabled={checking} className="btn-secondary px-2.5 py-1 text-xs" onClick={() => onRunUpdate(update)}
              aria-label={t('更新 {name}', { name: cli.name })}
              title={t('{current} → {latest}，点击在新终端运行 {command}', { current: update.currentVersion, latest: update.latestVersion, command: update.command })}>
              <ArrowUpCircle size={12} aria-hidden="true" />{t('可更新')}
            </button> : <span className="shrink-0 text-xs text-fg-muted">{t('已安装')}</span>}
          </li>;
        })}
      </ul>}
    </div>
  </Section>;
}

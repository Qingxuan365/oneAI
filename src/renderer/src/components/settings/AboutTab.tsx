import type { UpdateState } from '../../types';
import { ArrowUpCircle, ExternalLink, RefreshCw } from 'lucide-react';
import { version as appVersion } from '../../../../../package.json';
import { t } from '../../i18n';
import { Section, Switch, SETTINGS_ROW_CLASS } from './controls';
import type { SettingsTabProps } from './types';

const row = SETTINGS_ROW_CLASS;

export interface AboutTabProps {
  updateState: UpdateState | null;
  onCheckForUpdates?: () => void;
  onOpenUpdate?: () => void;
  onOpenUpdateRelease?: () => void;
}

/** 是否有可安装或正在下载的新版本（导航上的提示圆点与关于页共用） */
export const hasPendingUpdate = (updateState: UpdateState | null) =>
  Boolean(updateState && (updateState.phase === 'available' || updateState.phase === 'downloading' || updateState.phase === 'downloaded'));

/** 设置 → 关于：版本、软件更新与发布页 */
export function AboutTab({ settings, update, updateState, onCheckForUpdates, onOpenUpdate, onOpenUpdateRelease }: SettingsTabProps & AboutTabProps) {
  const hasUpdateDot = hasPendingUpdate(updateState);
  return (
    <>
      <Section title={t('软件更新')}>
        <div className={row}>
          <span className="min-w-0 flex-1">
            <span className="block font-medium text-fg">OneAI <span className="font-mono text-fg-subtle">v{updateState?.currentVersion ?? appVersion}</span></span>
            <span className="block break-words text-xs text-fg-faint">
              {updateState?.phase === 'checking'
                ? t('正在检查更新…')
                : updateState?.phase === 'available' && updateState.latestVersion
                  ? t('发现新版本 v{version}', { version: updateState.latestVersion })
                  : updateState?.phase === 'downloading'
                    ? t('正在下载新版本（{percent}%）', { percent: updateState.progress?.percent ?? 0 })
                    : updateState?.phase === 'downloaded' && updateState.latestVersion
                      ? t('新版本 v{version} 已下载完成，等待重启安装', { version: updateState.latestVersion })
                      : updateState?.phase === 'not-available'
                        ? t('当前已是最新版本')
                        : updateState?.phase === 'error'
                          ? (updateState.error || t('检查更新失败，请稍后重试'))
                          : t('从 GitHub Releases 检查并获取新版本')}
            </span>
          </span>
          <span className="flex shrink-0 items-center gap-2">
            {hasUpdateDot && onOpenUpdate ? (
              <button type="button" onClick={onOpenUpdate} className="btn-primary flex items-center gap-1.5 px-3 py-1.5 text-xs">
                <ArrowUpCircle size={13} aria-hidden="true" />
                <span>{updateState?.phase === 'downloaded' ? t('立即安装') : t('查看更新')}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onCheckForUpdates}
                disabled={updateState?.phase === 'checking' || !onCheckForUpdates}
                className="btn-secondary flex items-center gap-1.5 px-3 py-1.5 text-xs disabled:opacity-50"
              >
                <RefreshCw size={12} className={updateState?.phase === 'checking' ? 'animate-spin' : ''} aria-hidden="true" />
                <span>{t('检查更新')}</span>
              </button>
            )}
          </span>
        </div>
        <div className={row}>
          <span>
            <span className="block">{t('启动时自动检查更新')}</span>
            <span className="block text-xs text-fg-faint">{t('启动应用后在后台静默检查 GitHub 新版本；不会自动下载，断网时静默跳过')}</span>
          </span>
          <Switch label={t('启动时自动检查更新')} checked={settings.autoCheckUpdates !== false} onChange={(checked) => update({ autoCheckUpdates: checked })} />
        </div>
        <div className={row}>
          <span>
            <span className="block">{t('启动时检查 CLI 新版本')}</span>
            <span className="block text-xs text-fg-faint">{t('只检查本机已安装的 CLI，向 npm 官方源查询最新版本（12 小时内不重复查询）；有更新时在主页列出，可一键更新')}</span>
          </span>
          <Switch label={t('启动时检查 CLI 新版本')} checked={settings.checkCliUpdates !== false} onChange={(checked) => update({ checkCliUpdates: checked })} />
        </div>
        {onOpenUpdateRelease && (
          <div className={row}>
            <span>
              <span className="block">GitHub Releases</span>
              <span className="block text-xs text-fg-faint">{t('查看历史版本、更新日志与手动下载安装包')}</span>
            </span>
            <button type="button" onClick={onOpenUpdateRelease} className="btn-secondary flex items-center gap-1.5 px-3 py-1.5 text-xs">
              <ExternalLink size={12} aria-hidden="true" />
              <span>{t('打开发布页')}</span>
            </button>
          </div>
        )}
      </Section>
    </>
  );
}

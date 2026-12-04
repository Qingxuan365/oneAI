import React from 'react';
import { ArrowRight, FolderOpen, GitBranch, Plus } from 'lucide-react';
import { AppLogo } from './AppLogo';
import { BrandIcon } from './BrandIcon';
import { HomeCliUpdates } from './HomeCliUpdates';
import { HomeNebula } from './HomeNebula';
import type { CliUpdateInfo } from '../types';
import type { CliUpdateStatus } from '../hooks/useCliUpdates';
import { t, T } from '../i18n';

export interface HomeRecentItem {
  key: string;
  cliId: string;
  title: string;
  /** 悬停提示：标题与完整目录 */
  tooltip: string;
  accountName?: string;
  meta: string;
  onOpen: () => void;
}

export interface HomeCliItem {
  id: string;
  name: string;
  icon: string;
  command: string;
  onStart: () => void;
  onCustomize: () => void;
}

interface HomeStartProps {
  folderName: string;
  branch?: string | null;
  recent: HomeRecentItem[];
  clis: HomeCliItem[];
  onNewProject: () => void;
  onInstallCli?: () => void;
  /** 本机已安装且有新版本的 CLI；为空时不显示「CLI 更新」分区 */
  cliUpdates?: { updates: CliUpdateInfo[]; statuses: Record<string, CliUpdateStatus>; busy: boolean; onUpdate: (cliIds: string[]) => void };
}

/** 启动命令只取第一个片段展示，自定义 CLI 的完整参数留在悬停提示里 */
const commandHead = (command: string) => command.trim().split(/\s+/)[0] ?? '';

const SHORTCUTS: Array<{ keys: string; label: string }> = [
  { keys: 'Ctrl + Shift + T', label: T('新建任务') },
  { keys: 'Ctrl + Shift + N', label: T('自定义新建') },
  { keys: 'Ctrl + Shift + H', label: T('全部历史会话') },
];

const SectionHead: React.FC<{ label: string; children?: React.ReactNode }> = ({ label, children }) => (
  <div className="home-section-head">
    <span className="home-section-label">{label}</span>
    <span className="home-rule" aria-hidden="true" />
    {children}
  </div>
);

/**
 * 没有活动任务时的启动页：漩涡星云背景与徽标轨道环，卡片只用浅底色悬停，
 * 只用语义色变量，随 25 套主题自动适配；动效只改 opacity / transform，并尊重「减少动态效果」。
 */
export const HomeStart: React.FC<HomeStartProps> = ({ folderName, branch, recent, clis, onNewProject, onInstallCli, cliUpdates }) => {
  const wide = clis.length > 4;
  return (
    <div className={`home-start w-full text-center ${wide ? 'max-w-[36rem]' : 'max-w-[30rem]'}`}>
      <HomeNebula />

      <header className="home-reveal" style={{ '--home-delay': 0 } as React.CSSProperties}>
        <div className="home-emblem mx-auto">
          <span className="home-emblem-glow" aria-hidden="true" />
          <span className="home-emblem-orbit" aria-hidden="true" />
          <span className="home-emblem-orbit home-emblem-orbit-inner" aria-hidden="true" />
          <AppLogo size={46} className="relative" />
        </div>
        <h2 className="home-title mt-5">{t('开始一个任务')}</h2>
        <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5" data-empty-folder-line>
          <span className="home-chip" title={folderName}>
            <FolderOpen size={12} aria-hidden="true" />
            <span className="max-w-[14rem] truncate">{folderName}</span>
          </span>
          {branch && (
            <span className="home-chip home-chip-branch" title={branch}>
              <GitBranch size={12} aria-hidden="true" />
              <span className="max-w-[10rem] truncate">{branch}</span>
            </span>
          )}
          <button type="button" onClick={onNewProject} className="home-chip home-chip-action" data-empty-new-project>
            <Plus size={12} aria-hidden="true" />
            <span>{t('新建项目')}</span>
          </button>
        </div>
      </header>

      {cliUpdates && cliUpdates.updates.length > 0 && (
        <section className="home-reveal mt-7 text-left" style={{ '--home-delay': 1 } as React.CSSProperties} data-home-cli-updates>
          <SectionHead label={t('CLI 有新版本（{n}）', { n: cliUpdates.updates.length })}>
            {cliUpdates.updates.length > 1 && !cliUpdates.busy && (
              <button type="button" onClick={() => cliUpdates.onUpdate(cliUpdates.updates.map((item) => item.cliId))} className="home-link" data-home-cli-update-all>
                {t('全部更新')}
              </button>
            )}
          </SectionHead>
          <HomeCliUpdates updates={cliUpdates.updates} statuses={cliUpdates.statuses} busy={cliUpdates.busy} onUpdate={cliUpdates.onUpdate} />
        </section>
      )}

      {recent.length > 0 && (
        <section className={`home-reveal ${cliUpdates?.updates.length ? 'mt-6' : 'mt-7'} text-left`} style={{ '--home-delay': 1 } as React.CSSProperties} data-empty-recent>
          <SectionHead label={t('继续上次')} />
          <div className="mt-2 space-y-1.5">
            {recent.map((entry) => (
              <button key={entry.key} type="button" onClick={entry.onOpen} title={entry.tooltip} className="hud-item home-row group">
                <span className="home-icon-tile"><BrandIcon icon={entry.cliId} size={15} /></span>
                <span className="min-w-0 flex-1 truncate">{entry.title}</span>
                {entry.accountName && <span className="home-tag">{entry.accountName}</span>}
                <span className="shrink-0 font-mono text-2xs text-fg-faint">{entry.meta}</span>
                <ArrowRight size={13} className="home-row-arrow" aria-hidden="true" />
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="home-reveal mt-6 text-left" style={{ '--home-delay': 2 } as React.CSSProperties}>
        <SectionHead label={t('新建任务')}>
          {onInstallCli && (
            <button type="button" onClick={onInstallCli} className="home-link" data-empty-install-cli>
              {t('安装更多 CLI')}
            </button>
          )}
        </SectionHead>
        <div className={`mt-2 grid grid-cols-2 gap-2 ${wide ? 'sm:grid-cols-3' : ''}`}>
          {clis.map((cli) => (
            <button
              key={cli.id}
              type="button"
              onClick={cli.onStart}
              onContextMenu={(e) => { e.preventDefault(); cli.onCustomize(); }}
              title={t('启动 {name}（右键可自定义命令与目录）', { name: cli.name })}
              className="hud-item home-tile group"
              data-home-cli={cli.id}
            >
              <span className="home-icon-tile home-icon-tile-lg"><BrandIcon icon={cli.icon} size={18} /></span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-ui font-medium text-fg">{cli.name}</span>
                <span className="home-command block truncate">
                  <span className="home-prompt" aria-hidden="true">$</span> {commandHead(cli.command)}
                </span>
              </span>
            </button>
          ))}
        </div>
      </section>

      <p className="home-reveal home-shortcuts" style={{ '--home-delay': 3 } as React.CSSProperties}>
        {SHORTCUTS.map(({ keys, label }, index) => (
          <React.Fragment key={keys}>
            {index > 0 && <span className="home-shortcut-dot" aria-hidden="true" />}
            <span className="inline-flex items-center gap-1.5">
              <kbd className="home-kbd">{keys}</kbd>
              <span>{t(label)}</span>
            </span>
          </React.Fragment>
        ))}
      </p>
    </div>
  );
};

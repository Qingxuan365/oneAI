import React, { useRef } from 'react';
import { ArrowRight, Film, FolderOpen, FolderTree, GitBranch } from 'lucide-react';
import { AppLogo } from './AppLogo';
import { BrandIcon } from './BrandIcon';
import { HomeHeroBackdrop } from './HomeHeroBackdrop';
import { HomeLandscape } from './HomeLandscape';
import { t, T } from '../i18n';
import type { ProjectWorkflow } from '../../../shared/workflows';
import { HomeWorkflowCards } from './HomeWorkflowCards';
import { WorkflowBadge } from './WorkflowBadge';

export interface HomeRecentItem {
  key: string;
  cliId: string;
  title: string;
  /** 悬停提示：标题与完整目录 */
  tooltip: string;
  accountName?: string;
  meta: string;
  /** 会话所在项目的类型，视频与写作项目显示标记 */
  workflow?: ProjectWorkflow;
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
  workflow?: ProjectWorkflow;
  onOpenWorkspace?: () => void;
  onOpenArtifacts?: () => void;
  newArtifactCount?: number;
  recent: HomeRecentItem[];
  onClearRecent?: () => void;
  clis: HomeCliItem[];
  /** 主页被数据面板、运行中总览或全屏弹窗遮挡时暂停头部动画 */
  paused?: boolean;
  /** 新建项目：打开预选好类型的新建项目弹窗 */
  onNewProject: (workflow: ProjectWorkflow) => void;
  onInstallCli?: () => void;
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
 * 没有活动任务时的启动页：头部全宽 AI 神经空间光场与徽标轨道环，卡片只用浅底色悬停，
 * 只用语义色变量，随 25 套主题自动适配；动效只改 opacity / transform，并尊重「减少动态效果」。
 */
export const HomeStart: React.FC<HomeStartProps> = ({
  folderName,
  branch,
  workflow,
  onOpenWorkspace,
  onOpenArtifacts,
  newArtifactCount = 0,
  recent,
  onClearRecent,
  clis,
  paused = false,
  onNewProject,
  onInstallCli,
}) => {
  const emblemRef = useRef<HTMLDivElement>(null);
  return (
    <div className="home-start text-center">
      <header className="home-header home-reveal home-fill" data-home-paused={paused ? 'true' : undefined} style={{ '--home-delay': 0 } as React.CSSProperties}>
        <HomeHeroBackdrop anchorRef={emblemRef} paused={paused} />
        <HomeLandscape />
        <div ref={emblemRef} className="home-emblem mx-auto">
          <span className="home-emblem-glow" aria-hidden="true" />
          <span className="home-emblem-orbit" aria-hidden="true" />
          <span className="home-emblem-orbit home-emblem-orbit-inner" aria-hidden="true" />
          <AppLogo size={46} className="relative" />
        </div>
        <h2 className="home-title mt-5">{t('OneAI 工作台')}</h2>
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
          {workflow && workflow !== 'code' && (
            <span className="home-chip" data-home-current-workflow={workflow}>
              <WorkflowBadge workflow={workflow} withLabel />
            </span>
          )}
          {workflow && workflow !== 'code' && onOpenWorkspace && (
            <button
              type="button"
              onClick={onOpenWorkspace}
              className="home-chip home-chip-action"
              data-home-open-workspace={workflow}
            >
              <FolderTree size={12} aria-hidden="true" />
              <span>{workflow === 'video' ? t('打开创作台') : t('打开写作台')}</span>
            </button>
          )}
          {workflow === 'video' && onOpenArtifacts && (
            <button
              type="button"
              onClick={onOpenArtifacts}
              className="home-chip home-chip-action"
              data-home-open-artifacts
            >
              <Film size={12} aria-hidden="true" />
              <span>{newArtifactCount > 0 ? t('成片库 ({n})', { n: newArtifactCount }) : t('成片库')}</span>
            </button>
          )}
        </div>
      </header>

      <section className="home-reveal home-fill mt-7 text-left" style={{ '--home-delay': 1 } as React.CSSProperties} data-empty-new-project>
        <SectionHead label={t('新建项目')} />
        <HomeWorkflowCards onCreate={onNewProject} />
      </section>

      {recent.length > 0 && (
        <section className="home-reveal home-fill mt-6 text-left" style={{ '--home-delay': 2 } as React.CSSProperties} data-empty-recent>
          <SectionHead label={t('继续上次')}>
            {onClearRecent && (
              <button type="button" onClick={onClearRecent} className="home-link" title={t('清除首页最近会话')} data-home-clear-recent>
                {t('清除')}
              </button>
            )}
          </SectionHead>
          <div className="mt-2 space-y-1.5">
            {recent.map((entry) => (
              <button key={entry.key} type="button" onClick={entry.onOpen} title={entry.tooltip} className="hud-item home-row group">
                <span className="home-icon-tile"><BrandIcon icon={entry.cliId} size={15} /></span>
                <span className="min-w-0 flex-1 truncate">{entry.title}</span>
                {entry.workflow && <WorkflowBadge workflow={entry.workflow} />}
                {entry.accountName && <span className="home-tag">{entry.accountName}</span>}
                <span className="shrink-0 font-mono text-2xs text-fg-faint">{entry.meta}</span>
                <ArrowRight size={13} className="home-row-arrow" aria-hidden="true" />
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="home-reveal home-fill mt-6 text-left" style={{ '--home-delay': 3 } as React.CSSProperties}>
        <SectionHead label={t('新建任务')}>
          {onInstallCli && (
            <button type="button" onClick={onInstallCli} className="home-link" data-empty-install-cli>
              {t('安装更多 CLI')}
            </button>
          )}
        </SectionHead>
        <div className="home-clis mt-2 grid gap-2">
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

      <p className="home-reveal home-shortcuts" style={{ '--home-delay': 4 } as React.CSSProperties}>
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

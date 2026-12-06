import React from 'react';
import { UpdateState } from '../../types';
import { AppLogo } from '../AppLogo';
import { version } from '../../../../../package.json';

interface SidebarHeaderProps {
  updateState: UpdateState | null;
  updateBadge: { show: boolean; text: string; title: string };
  onOpenUpdate?: () => void;
  /** 版本号下方按工作时段切换的提示语 */
  greeting?: React.ReactNode;
}

const NO_DRAG = { WebkitAppRegion: 'no-drag' } as React.CSSProperties;


/**
 * 侧栏顶部品牌区：居中的应用图标与名称、等宽版本号、按时段切换的提示语；
 * 有更新时版本号旁显示更新徽标。整块是窗口拖动区，按钮除外。
 */
export function SidebarHeader({ updateState, updateBadge, onOpenUpdate, greeting }: SidebarHeaderProps) {
  const { show: showUpdateBadge, text: updateBadgeText, title: updateBadgeTitle } = updateBadge;
  const downloaded = updateState?.phase === 'downloaded';
  return (
    <div data-sidebar-header className="window-drag shrink-0 px-3 pb-3 pt-5 text-center">

      <div data-sidebar-brand-title className="flex items-center justify-center gap-2.5">
        <div className="sidebar-brand-emblem" aria-hidden="true">
          <AppLogo size={28} />
        </div>
        <span className="sidebar-brand-name text-[24px] font-semibold leading-none tracking-tight text-fg">OneAI</span>
      </div>
      <div className="mt-2 flex items-center justify-center gap-1.5">
        <span className="sidebar-version-pill">
          <span className="sidebar-version-dot" aria-hidden="true" />
          <span data-sidebar-version className="font-mono text-subhead tabular-nums text-fg-faint">v{version}</span>
        </span>
        {showUpdateBadge && onOpenUpdate && (
          <button
            type="button"
            data-update-badge
            onClick={onOpenUpdate}
            title={updateBadgeTitle}
            aria-label={updateBadgeTitle}
            style={NO_DRAG}
            className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 text-2xs leading-5 transition-colors ${
              downloaded ? 'bg-success/15 text-success hover:bg-success/25' : 'bg-accent/15 text-accent hover:bg-accent/25'
            }`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${downloaded ? 'bg-success' : 'bg-accent'}`} aria-hidden="true" />
            <span>{updateBadgeText}</span>
          </button>
        )}
      </div>

      {greeting && <div data-sidebar-greeting-line className="mt-2">{greeting}</div>}

    </div>
  );
}

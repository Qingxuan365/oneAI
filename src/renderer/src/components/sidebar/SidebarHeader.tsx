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
 * 侧栏顶部品牌区：左对齐的应用图标、名称、等宽版本号（及可选更新徽标），
 * 第二行显示按时段切换的提示语。整块是窗口拖动区，按钮除外。
 */
export function SidebarHeader({ updateState, updateBadge, onOpenUpdate, greeting }: SidebarHeaderProps) {
  const { show: showUpdateBadge, text: updateBadgeText, title: updateBadgeTitle } = updateBadge;
  const downloaded = updateState?.phase === 'downloaded';
  return (
    <div data-sidebar-header className="window-drag shrink-0 px-3 pb-2 pt-3 text-left">
      <div data-sidebar-brand-title className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <div className="sidebar-brand-emblem shrink-0" aria-hidden="true">
          <AppLogo size={22} />
        </div>
        <span className="sidebar-brand-name shrink-0 text-[19px] font-semibold leading-none tracking-tight text-fg">OneAI</span>
        <span className="sidebar-version-pill shrink-0">
          <span className="sidebar-version-dot" aria-hidden="true" />
          <span data-sidebar-version className="font-mono text-2xs tabular-nums text-fg-faint">v{version}</span>
        </span>
        {showUpdateBadge && onOpenUpdate && (
          <button
            type="button"
            data-update-badge
            onClick={onOpenUpdate}
            title={updateBadgeTitle}
            aria-label={updateBadgeTitle}
            style={NO_DRAG}
            className={`ml-auto inline-flex shrink-0 items-center gap-1 rounded-full px-2 text-2xs leading-5 transition-colors ${
              downloaded ? 'bg-success/15 text-success hover:bg-success/25' : 'bg-accent/15 text-accent hover:bg-accent/25'
            }`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${downloaded ? 'bg-success' : 'bg-accent'}`} aria-hidden="true" />
            <span>{updateBadgeText}</span>
          </button>
        )}
      </div>

      {greeting && <div data-sidebar-greeting-line className="mt-1.5 pl-0.5">{greeting}</div>}
    </div>
  );
}

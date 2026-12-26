import React, { useState, useEffect, useRef } from 'react';
import { FolderOpen, ChevronRight, GitBranch, LayoutDashboard, Search, Eraser, RotateCcw, Download, Copy, FileText, Check, PanelLeftClose, PanelLeftOpen, PanelsTopLeft, Film } from 'lucide-react';
import { TaskSession, CliDef } from '../types';
import { BrandIcon } from './BrandIcon';
import { t } from '../i18n';

interface TopbarProps {
  isSidebarCollapsed: boolean;
  onToggleSidebar: () => void;
  currentGroup: CliDef | null;
  activeTask: TaskSession | null;
  /** 当前任务使用的账号名；默认账号时缺省 */
  accountName?: string;
  /** 没有活动任务时显示的当前文件夹（新任务将在此启动）与 Git 分支 */
  emptyFolder?: { name: string; branch?: string | null };
  reviewQueue?: React.ReactNode;
  onOpenArtifacts?: () => void;
  newArtifactCount?: number;
  onOpenSearch?: () => void;
  onWorkspaceTools?: () => void;
  onClearScreen?: () => void;
  onRestartSession?: () => Promise<void>;
  onExportLogs?: (mode: 'copy' | 'save') => Promise<{ success: boolean; error?: string; canceled?: boolean }>;
  isDashboardOpen?: boolean;
  /** 传入当前语言，使 React.memo 在切换语言时同步重绘 */
  language?: string;
}

export const Topbar: React.FC<TopbarProps> = React.memo(({
  isSidebarCollapsed,
  onToggleSidebar,
  currentGroup,
  activeTask,
  accountName,
  emptyFolder,
  onOpenSearch,
  reviewQueue,
  onOpenArtifacts,
  newArtifactCount = 0,
  onWorkspaceTools, onClearScreen,
  onRestartSession,
  onExportLogs,
  isDashboardOpen = false,
}) => {
  const [isExportMenuOpen, setIsExportMenuOpen] = useState(false);
  const [action, setAction] = useState<{ text: string; ok: boolean } | null>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);
  const actionTimerRef = useRef(0);

  // 点击外部或按 Esc 关闭导出下拉菜单
  useEffect(() => {
    if (!isExportMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setIsExportMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsExportMenuOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isExportMenuOpen]);

  useEffect(() => () => window.clearTimeout(actionTimerRef.current), []);

  const showAction = (text: string, ok: boolean) => {
    setAction({ text, ok });
    window.clearTimeout(actionTimerRef.current);
    actionTimerRef.current = window.setTimeout(() => setAction(null), 2500);
  };

  const handleCopyLogs = async () => {
    setIsExportMenuOpen(false);
    const result = await onExportLogs?.('copy');
    if (result?.success) showAction(t('会话文本已复制'), true);
    else showAction(t('复制失败：{reason}', { reason: result?.error || t('操作未完成') }), false);
  };

  const handleSaveLogs = async () => {
    setIsExportMenuOpen(false);
    const result = await onExportLogs?.('save');
    if (result?.success) showAction(t('日志已保存'), true);
    else if (!result?.canceled) showAction(t('保存失败：{reason}', { reason: result?.error || t('操作未完成') }), false);
  };

  const isRunning = !isDashboardOpen && activeTask?.status === 'running';
  const menuItem = 'mx-1 flex w-[calc(100%-0.5rem)] items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-fg-muted transition-colors hover:bg-accent/15 hover:text-fg';

  return (
    <header className="topbar glass-panel relative z-10 flex h-11 shrink-0 select-none items-center gap-1.5 border-b border-line/70 px-2.5">
      {/* 左侧：侧栏开关、会话面包屑与终端工具；面包屑在空间不足时自动截断 */}
      <div className="flex min-w-0 flex-1 items-center gap-1.5 text-ui text-fg-muted">
        <button
          type="button"
          onClick={onToggleSidebar}
          aria-label={isSidebarCollapsed ? t('展开左侧导航栏') : t('折叠左侧导航栏')}
          aria-expanded={!isSidebarCollapsed}
          aria-controls="oneai-sidebar"
          title={`${isSidebarCollapsed ? t('展开左侧导航栏') : t('折叠左侧导航栏')} (Ctrl+Shift+B)`}
          className="icon-btn"
        >
          {isSidebarCollapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
        </button>
        <div className="h-4 w-px shrink-0 bg-line-strong/65" />
        {isDashboardOpen ? (
          <div data-topbar-breadcrumb className="flex min-w-0 items-center gap-1.5">
            <span className="topbar-brand-tile text-accent" aria-hidden="true">
              <LayoutDashboard size={13} />
            </span>
            <span data-topbar-truncatable className="truncate font-medium text-fg">{t('数据面板')}</span>
          </div>
        ) : currentGroup ? (
          <div data-topbar-breadcrumb className="flex min-w-0 items-center gap-1.5">
            <span className="topbar-brand-tile" aria-hidden="true">
              <BrandIcon icon={currentGroup.icon} size={14} />
            </span>
            <span className="topbar-group-name shrink-0 font-medium text-fg">{currentGroup.name}</span>
            {activeTask && (
              <>
                <ChevronRight size={13} className="topbar-group-name shrink-0 text-fg-faint" />
                <span data-topbar-truncatable className="min-w-0 max-w-[18rem] truncate text-fg-muted" title={activeTask.title}>
                  {activeTask.title}
                </span>
                {activeTask.worktree && (
                  <span
                    data-topbar-worktree-branch
                    className="flex max-w-[11rem] shrink-0 items-center gap-1 truncate rounded-full border border-violet/30 bg-violet/10 px-2 py-px font-mono text-2xs text-violet"
                    title={t('独立工作树：分支 {branch}，基于 {base}', { branch: activeTask.worktree.branch, base: activeTask.worktree.base })}
                  >
                    <GitBranch size={11} className="shrink-0" aria-hidden="true" />
                    <span className="truncate">{activeTask.worktree.branch}</span>
                  </span>
                )}
                {accountName && (
                  <span className="topbar-account max-w-[7rem] shrink-0 truncate rounded-full border border-line-strong/80 bg-muted/70 px-2 py-px text-2xs text-fg-subtle" title={t('账号：{name}', { name: accountName })}>
                    {accountName}
                  </span>
                )}
              </>
            )}
          </div>
        ) : (
          <div data-topbar-breadcrumb className="flex min-w-0 items-center gap-1.5 text-fg-faint">
            <span className="topbar-brand-tile text-accent" aria-hidden="true">
              <FolderOpen size={13} />
            </span>
            <span data-topbar-truncatable className="truncate font-medium text-fg-muted" data-empty-folder>{emptyFolder?.name ?? t('无活动终端会话')}</span>
            {emptyFolder?.branch && <span className="shrink-0 rounded-full border border-violet/30 bg-violet/10 px-1.5 text-2xs text-violet">{emptyFolder.branch}</span>}
            {emptyFolder && <span data-topbar-truncatable className="truncate">{t('· 选择 CLI 开始任务')}</span>}
          </div>
        )}

        {/* 终端工具：精密玻璃工具坞，窄窗自动褪去外框避免溢出 */}
        {!isDashboardOpen && activeTask && (
          <div id="oneai-terminal-tools" role="group" aria-label={t('终端工具')} className="topbar-tool-dock ml-1 flex shrink-0 items-center gap-0.5">
            {onWorkspaceTools && <button type="button" onClick={onWorkspaceTools} title={t('分屏与协作')} aria-label={t('分屏与协作')} className="icon-btn">
              <PanelsTopLeft size={15} />
            </button>}
            <button type="button" onClick={onOpenSearch} title={t('在终端中搜索关键词 (Ctrl+Shift+F)')} aria-label={t('在终端中搜索')} className="icon-btn">
              <Search size={14} />
            </button>
            <button type="button" onClick={onClearScreen} title={t('清空当前屏幕与历史缓存 (Ctrl+Shift+K)')} aria-label={t('清空屏幕')} className="icon-btn">
              <Eraser size={14} />
            </button>
            <button
              type="button"
              onClick={onRestartSession}
              title={activeTask.status === 'stopped' || activeTask.status === 'error' ? t('启动当前终端') : activeTask.status === 'starting' ? t('终端正在启动') : t('重启当前终端（保持当前目录与配置）')}
              aria-label={t('重启终端')}
              disabled={activeTask.status === 'starting'}
              className="icon-btn enabled:hover:text-warning"
            >
              <RotateCcw size={14} />
            </button>

            <div className="relative" ref={exportMenuRef}>
              <button
                type="button"
                onClick={() => setIsExportMenuOpen((v) => !v)}
                title={t('导出或复制会话日志')}
                aria-label={t('导出或复制会话日志')}
                aria-haspopup="menu"
                aria-expanded={isExportMenuOpen}
                className={`icon-btn h-6 w-6 ${isExportMenuOpen ? 'bg-hover text-fg' : ''}`}
              >
                {action?.ok ? <Check size={14} className="text-success" /> : <Download size={14} />}
              </button>

              {isExportMenuOpen && (
                <div role="menu" className="glass-popover absolute left-0 z-50 mt-2 w-48 overflow-hidden rounded-popover border border-line-strong/80 py-1 text-xs">
                  <button type="button" role="menuitem" autoFocus onClick={handleCopyLogs} className={menuItem}>
                    <Copy size={13} className="text-fg-subtle" />
                    <span>{t('复制最近会话文本')}</span>
                  </button>
                  <button type="button" role="menuitem" onClick={handleSaveLogs} className={menuItem}>
                    <FileText size={13} className="text-fg-subtle" />
                    <span>{t('另存为日志文件…')}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
        {action && (
          <span data-topbar-truncatable role="status" className={`min-w-0 truncate text-2xs ${action.ok ? 'text-success' : 'text-danger'}`} title={action.text}>
            {action.text}
          </span>
        )}
      </div>

      <div
        aria-hidden="true"
        data-topbar-neon={isRunning ? 'running' : 'idle'}
        className={`topbar-neon-track${isRunning ? ' is-running' : ''}`}
      >
        {/* 分段数据总线 + 中心发射节点：节点闪光时向两侧各弹出一主一副两枚数据包 */}
        <span className="topbar-bus" />
        <span className="topbar-pulse-wing topbar-pulse-wing-left">
          <span className="topbar-neon-beam topbar-neon-beam-left" />
          <span className="topbar-neon-beam topbar-neon-beam-left topbar-neon-beam-echo" />
        </span>
        <span className="topbar-pulse-wing topbar-pulse-wing-right">
          <span className="topbar-neon-beam topbar-neon-beam-right" />
          <span className="topbar-neon-beam topbar-neon-beam-right topbar-neon-beam-echo" />
        </span>
        <span className="topbar-bus-node" />
      </div>
      {reviewQueue}
      {onOpenArtifacts && <button type="button" className="icon-btn relative" onClick={onOpenArtifacts}
        aria-label={newArtifactCount ? t('成片库，{n} 个新版本', { n: newArtifactCount }) : t('成片库')} title={t('成片库')}>
        <Film size={15} aria-hidden="true" />
        {newArtifactCount > 0 && <span className="pointer-events-none absolute -right-0.5 -top-0.5 rounded-full bg-primary px-1 text-[9px] leading-3 text-white" aria-hidden="true">
          {newArtifactCount >= 100 ? '99+' : newArtifactCount}
        </span>}
      </button>}
    </header>
  );
});

Topbar.displayName = 'Topbar';

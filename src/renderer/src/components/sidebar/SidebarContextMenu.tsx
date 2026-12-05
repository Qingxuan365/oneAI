import React, { useMemo, useState } from 'react';
import { ArrowRightLeft, ChevronRight, Copy, FolderOpen, History, FolderPlus, GitMerge, Pencil, Pin, PinOff, RotateCcw, ShieldCheck, SlidersHorizontal, SquarePen, Trash2, User, X } from 'lucide-react';
import { Account, CliDef, FolderEntry, TaskSession } from '../../types';
import { isTaskAlive } from '../../taskStatus';
import { folderKey } from '../../workspaceState';
import { BrandIcon } from '../BrandIcon';
import { CliRadialPalette } from '../CliRadialPalette';
import { t } from '../../i18n';
import type { SidebarProps } from '../Sidebar';
import type { SidebarMenuController } from '../../hooks/useSidebarMenu';
import { useReviewGitHint } from '../../hooks/useReviewGitHint';
import { orderHandoffClis, orderReviewClis, prefetchedReviewStatus } from '../../sidebarModel';
import { CustomReviewModal } from './CustomReviewModal';
import { FolderWorkflowItems } from './FolderWorkflowItems';

type MenuCallbacks = Pick<SidebarProps, 'onNewTask' | 'onCustomNewTask' | 'onToggleCliPin' | 'onOpenFolder' | 'onClearStoppedTasks' | 'onRemoveFolder' | 'onPinRecentFolder' | 'onRemoveRecentFolder' | 'onReviewTask' | 'onHandoffTask' | 'onOpenPromptHistory' | 'canOpenPromptHistory' | 'onRestartTask' | 'onCloseTask' | 'onWorktreeAction' | 'onRenameTask' | 'onToggleFolderPin' | 'workflowOf' | 'onSetFolderWorkflow'>;

interface SidebarContextMenuProps extends MenuCallbacks {
  menuCtl: SidebarMenuController;
  folders: FolderEntry[];
  tasks: TaskSession[];
  isCollapsed: boolean;
  accounts: Account[];
  newTaskClis: CliDef[];
  folderPlusClis: CliDef[];
  pinnedCliSet: ReadonlySet<string>;
  gitBranches: Record<string, string | null>;
  tasksOf: (folderPath: string) => TaskSession[];
  setEditing: (editing: { id: string; draft: string } | null) => void;
  /** 任务摘要：取已归属到任务的会话 ID，供「复制会话 ID」 */
  summaries: Record<string, { sessionId?: string }>;
}

/** 侧栏右键菜单：新建任务（CLI 轮盘）、文件夹、最近任务文件夹与任务行四种，任务菜单带一键审核 / 交接子菜单 */
export function SidebarContextMenu(props: SidebarContextMenuProps) {
  const { folders, tasks, isCollapsed, accounts, newTaskClis, folderPlusClis, pinnedCliSet, gitBranches, tasksOf, setEditing, onNewTask, onCustomNewTask, onToggleCliPin, onOpenFolder, onClearStoppedTasks, onRemoveFolder, onPinRecentFolder, onReviewTask, onHandoffTask, onOpenPromptHistory, canOpenPromptHistory, onRestartTask, onCloseTask, onWorktreeAction, onRenameTask, onToggleFolderPin, workflowOf, onSetFolderWorkflow } = props;
  const { onRemoveRecentFolder } = props;
  const { menu, setMenu, menuRef, menuGhostRef, menuPos, taskSubmenu, setTaskSubmenu, reviewTriggerRef, handoffTriggerRef, taskSubmenuPanelRef, taskSubmenuGhostRef, taskSubmenuPos } = props.menuCtl;
  const menuTask = menu?.taskId ? tasks.find((task) => task.id === menu.taskId) : undefined;
  const menuSessionId = menuTask ? (props.summaries[menuTask.id]?.sessionId ?? menuTask.historyId) : undefined;
  const aiClis = useMemo(() => newTaskClis.filter((cli) => cli.id !== 'terminal'), [newTaskClis]);
  const reviewClis = useMemo(() => orderReviewClis(aiClis, menuTask?.groupId), [aiClis, menuTask]);
  const handoffClis = useMemo(() => orderHandoffClis(aiClis, menuTask?.groupId), [aiClis, menuTask]);
  const canShowReview = Boolean(onReviewTask && aiClis.length > 0 && menuTask && menuTask.groupId !== 'terminal');
  const canShowHandoff = Boolean(onHandoffTask && aiClis.length > 0 && menuTask && menuTask.groupId !== 'terminal');
  const reviewTargetCwd = menu?.kind === 'task' && (canShowReview || canShowHandoff) && menuTask ? menuTask.cwd : null;
  const reviewTargetKnownNonGit = reviewTargetCwd
    ? Object.prototype.hasOwnProperty.call(gitBranches, folderKey(reviewTargetCwd)) && gitBranches[folderKey(reviewTargetCwd)] === null
    : false;
  const reviewGitHint = useReviewGitHint(reviewTargetCwd, reviewTargetKnownNonGit);
  const reviewPrefetchedStatus = prefetchedReviewStatus(reviewGitHint);
  const reviewStatusBadge = reviewGitHint?.kind === 'changes'
    ? t('{n} 个改动', { n: reviewGitHint.count })
    : reviewGitHint?.kind === 'clean'
      ? t('审最近提交')
      : null;
  const reviewButtonTitle = reviewGitHint?.kind === 'changes'
    ? t('当前工作区有 {n} 个未提交改动', { n: reviewGitHint.count })
    : reviewGitHint?.kind === 'clean'
      ? t('当前工作区无未提交改动，将审核最近一次提交（HEAD）')
      : undefined;
  // 自定义审核弹窗：菜单关闭后仍需保留目标任务
  const [customReviewTaskId, setCustomReviewTaskId] = useState<string | null>(null);
  const customReviewTask = customReviewTaskId ? tasks.find((task) => task.id === customReviewTaskId) : undefined;
  const customReviewClis = useMemo(() => (customReviewTask ? orderReviewClis(aiClis, customReviewTask.groupId) : []), [aiClis, customReviewTask]);
  const menuItemClass = 'ctx-menu-item flex items-center gap-2 px-2.5 py-1.5 text-left focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40';
  const accountedClis = (cliId: string) => accounts.filter((account) => account.cliId === cliId);

  const handleTaskSubmenuKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const items = taskSubmenuPanelRef.current
      ? [...taskSubmenuPanelRef.current.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')]
      : [];
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      e.stopPropagation();
      const trigger = taskSubmenu === 'handoff'
        ? handoffTriggerRef.current
        : reviewTriggerRef.current;
      setTaskSubmenu(null);
      trigger?.focus();
      return;
    }
    if (items.length === 0) return;
    const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      e.stopPropagation();
      items[(currentIndex + 1) % items.length]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      e.stopPropagation();
      items[(currentIndex <= 0 ? items.length : currentIndex) - 1]?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      e.stopPropagation();
      items[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      e.stopPropagation();
      items[items.length - 1]?.focus();
    }
  };

  const handleMenuKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const items = menuRef.current
      ? [...menuRef.current.querySelectorAll<HTMLButtonElement>(':is([role="menuitem"], [role="menuitemcheckbox"], [role="menuitemradio"]):not(:disabled)')]
      : [];
    if (items.length === 0) return;
    const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      e.stopPropagation();
      items[(currentIndex + 1) % items.length]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      e.stopPropagation();
      items[(currentIndex <= 0 ? items.length : currentIndex) - 1]?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      e.stopPropagation();
      items[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      e.stopPropagation();
      items[items.length - 1]?.focus();
    }
  };

  const cliMenuItemClass = 'cli-menu-neon-item flex items-center gap-2 px-2.5 py-1.5 text-left disabled:cursor-not-allowed disabled:opacity-40';
  const newTaskItems = (folderPath: string, canPin: boolean) => {
    const menuClis = canPin ? folderPlusClis : newTaskClis;
    return (
      <>
        {menuClis.map((cli, idx) => (
          <React.Fragment key={cli.id}>
            {idx > 0 && accountedClis(menuClis[idx - 1].id).length > 0 && <div className="my-1 border-t border-line/60" role="separator" />}
            <div role="none" className="flex items-center">
              <button type="button" role="menuitem" data-cli-menu-item={cli.id} className={`${cliMenuItemClass} min-w-0 flex-1`}
                onClick={() => { setMenu(null); onNewTask(folderPath, cli.id); }}>
                <span className="cli-menu-neon-ring" aria-hidden="true" data-cli-menu-neon />
                <BrandIcon icon={cli.icon} size={14} /><span className="truncate">{cli.name}</span>
              </button>
              {canPin && onToggleCliPin && (
                <button type="button" role="menuitemcheckbox" aria-checked={pinnedCliSet.has(cli.id)}
                  aria-label={t('置顶 {name}', { name: cli.name })}
                  title={pinnedCliSet.has(cli.id) ? t('取消置顶 {name}', { name: cli.name }) : t('置顶 {name}', { name: cli.name })}
                  className={`icon-btn mr-1 h-7 w-7 shrink-0 ${pinnedCliSet.has(cli.id) ? 'text-accent' : 'text-fg-faint'} enabled:hover:text-accent`}
                  onClick={(e) => {
                    const button = e.currentTarget;
                    onToggleCliPin(cli.id);
                    requestAnimationFrame(() => {
                      if (button.isConnected && document.activeElement === document.body) button.focus();
                    });
                  }}>
                  <Pin size={13} className={pinnedCliSet.has(cli.id) ? 'fill-current' : undefined} />
                </button>
              )}
            </div>
            {accountedClis(cli.id).map((account) => (
              <button key={account.id} type="button" role="menuitem" data-cli-menu-item={`${cli.id}:${account.id}`} className={`${cliMenuItemClass} pl-7 text-fg-subtle`}
                onClick={() => { setMenu(null); onNewTask(folderPath, cli.id, account.id); }}>
                <span className="cli-menu-neon-ring" aria-hidden="true" data-cli-menu-neon />
                <User size={12} /><span className="truncate">{t('用 {name} 新建', { name: account.name })}</span>
              </button>
            ))}
          </React.Fragment>
        ))}
        {onCustomNewTask && (
          <button type="button" role="menuitem" className={`${menuItemClass} mt-0.5 border-t border-line`}
            onClick={() => { setMenu(null); onCustomNewTask(folderPath); }}>
            <SlidersHorizontal size={13} />{t('自定义命令与目录…')}
          </button>
        )}
      </>
    );
  };

  const menuVisible = Boolean(
    menu && (
      menu.kind === 'task'
        ? menuTask
        : (menu.kind === 'new' || menu.kind === 'folder' || menu.kind === 'recent-folder') && menu.folderPath
    ),
  );
  const fallbackPos = menu
    ? { left: Math.max(8, Math.min(menu.x, window.innerWidth - 232)), top: Math.max(8, Math.min(menu.y, window.innerHeight - 200)) }
    : { left: 8, top: 8 };
  const menuFolderPinned = menu?.kind === 'folder' && menu.folderPath
    ? Boolean(folders.find((folder) => folderKey(folder.path) === folderKey(menu.folderPath!))?.pinned)
    : false;
  const folderHasStopped = menu?.kind === 'folder' && menu.folderPath
    ? tasksOf(menu.folderPath).some((task) => !isTaskAlive(task.status))
    : false;
  const menuNode = menuVisible && menu && (
    menu.kind === 'new' && menu.folderPath ? (
      <CliRadialPalette
        anchorRect={menu.anchorRect ?? { left: menu.x, right: menu.x, top: menu.y, bottom: menu.y, width: 0, height: 0 }}
        folderPath={menu.folderPath}
        clis={folderPlusClis}
        pinnedCliSet={pinnedCliSet}
        accountsForCli={accountedClis}
        focusFirst={menu.focusFirst}
        onSelectCli={(cliId, accountId) => onNewTask(menu.folderPath!, cliId, accountId)}
        onTogglePin={onToggleCliPin}
        onCustomNewTask={onCustomNewTask ? () => onCustomNewTask(menu.folderPath!) : undefined}
        onClose={() => setMenu(null)}
      />
    ) : (
    <div
      ref={menuGhostRef}
      role="menu"
      tabIndex={-1}
      style={{
        ...(menuPos ?? fallbackPos),
        // 从右键点击处展开
        transformOrigin: `${Math.round(menu.x - (menuPos ?? fallbackPos).left)}px ${Math.round(menu.y - (menuPos ?? fallbackPos).top)}px`,
      }}
      className={`menu-unfold glass-popover fixed z-50 max-h-[calc(100vh-16px)] ${menu.kind === 'task' ? 'w-60' : 'w-56'} overflow-y-auto overflow-x-hidden rounded-popover border border-line-strong/80 py-1 text-ui text-fg outline-none`}
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={handleMenuKeyDown}
    >
      {menu.kind === 'folder' && menu.folderPath && newTaskItems(menu.folderPath, false)}
      {menu.kind === 'folder' && menu.folderPath && (
        <>
          <div className="my-1 border-t border-line" role="separator" />
          <button type="button" role="menuitem" className={menuItemClass}
            onClick={() => { setMenu(null); onToggleFolderPin(menu.folderPath!); }}>
            {menuFolderPinned ? <><PinOff size={13} />{t('取消置顶项目')}</> : <><Pin size={13} />{t('置顶项目')}</>}
          </button>
          {workflowOf && onSetFolderWorkflow && (
            <FolderWorkflowItems current={workflowOf(menu.folderPath)} itemClass={menuItemClass}
              onSelect={(workflow) => { setMenu(null); onSetFolderWorkflow(menu.folderPath!, workflow); }} />
          )}
          {onOpenFolder && (
            <button type="button" role="menuitem" className={menuItemClass}
              onClick={() => { setMenu(null); onOpenFolder(menu.folderPath!); }}>
              <FolderOpen size={13} />{t('在资源管理器中打开')}
            </button>
          )}
          <button type="button" role="menuitem" className={menuItemClass}
            onClick={() => { void window.electronAPI?.writeClipboardText?.(menu.folderPath!); setMenu(null); }}>
            <Copy size={13} />{t('复制路径')}
          </button>
          {onClearStoppedTasks && folderHasStopped && (
            <button type="button" role="menuitem" className={menuItemClass}
              onClick={() => { setMenu(null); onClearStoppedTasks(menu.folderPath!); }}>
              <Trash2 size={13} />{t('清理已停止任务')}
            </button>
          )}
          {onRemoveFolder && (
            <button type="button" role="menuitem" className={menuItemClass}
              onClick={() => { setMenu(null); onRemoveFolder(menu.folderPath!); }}>
              <X size={13} />{t('移除项目')}
            </button>
          )}
        </>
      )}
      {menu.kind === 'recent-folder' && menu.folderPath && (
        <>
          {onPinRecentFolder && (
            <button type="button" role="menuitem" className={menuItemClass}
              onClick={() => { setMenu(null); onPinRecentFolder(menu.folderPath!); }}>
              <FolderPlus size={13} />{t('加入工作区')}
            </button>
          )}
          {onOpenFolder && (
            <button type="button" role="menuitem" className={menuItemClass}
              onClick={() => { setMenu(null); onOpenFolder(menu.folderPath!); }}>
              <FolderOpen size={13} />{t('在资源管理器中打开')}
            </button>
          )}
          <button type="button" role="menuitem" className={menuItemClass}
            onClick={() => { void window.electronAPI?.writeClipboardText?.(menu.folderPath!); setMenu(null); }}>
            <Copy size={13} />{t('复制路径')}
          </button>
          {onRemoveRecentFolder && (
            <button type="button" role="menuitem" className={menuItemClass}
              onClick={() => { setMenu(null); onRemoveRecentFolder(menu.folderPath!); }}>
              <X size={13} />{t('移除项目')}
            </button>
          )}
        </>
      )}
      {menu.kind === 'task' && menuTask && (
        <>
          {(canShowReview || canShowHandoff) && (
            <>
              {canShowReview && (
                <button
                  ref={reviewTriggerRef}
                  type="button"
                  role="menuitem"
                  aria-haspopup="menu"
                  aria-expanded={taskSubmenu === 'review'}
                  data-task-review-trigger
                  data-review-git-state={reviewGitHint?.kind ?? 'idle'}
                  title={reviewButtonTitle}
                  className={`${menuItemClass} justify-between ${taskSubmenu === 'review' ? 'ctx-menu-item-open' : ''}`}
                  onMouseEnter={() => setTaskSubmenu('review')}
                  onClick={() => setTaskSubmenu((current) => (current === 'review' ? null : 'review'))}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowRight') {
                      e.preventDefault();
                      e.stopPropagation();
                      setTaskSubmenu('review');
                      requestAnimationFrame(() => {
                        taskSubmenuPanelRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')?.focus();
                      });
                    }
                  }}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <ShieldCheck size={13} className="shrink-0 text-accent" />
                    <span className="truncate">{t('一键审核')}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1">
                    {reviewStatusBadge && (
                      <span
                        data-task-review-badge
                        className={`rounded px-1.5 py-0.5 text-2xs leading-none ${
                          reviewGitHint?.kind === 'changes'
                            ? 'bg-accent/15 text-accent'
                            : 'bg-hover text-fg-faint'
                        }`}
                      >
                        {reviewStatusBadge}
                      </span>
                    )}
                    <ChevronRight size={13} className="shrink-0 text-fg-faint" aria-hidden="true" />
                  </span>
                </button>
              )}
              {canShowHandoff && (
                <button
                  ref={handoffTriggerRef}
                  type="button"
                  role="menuitem"
                  aria-haspopup="menu"
                  aria-expanded={taskSubmenu === 'handoff'}
                  data-task-handoff-trigger
                  title={t('新建干净上下文的任务窗口，继续推进当前未完成的功能')}
                  className={`${menuItemClass} justify-between ${taskSubmenu === 'handoff' ? 'ctx-menu-item-open' : ''}`}
                  onMouseEnter={() => setTaskSubmenu('handoff')}
                  onClick={() => setTaskSubmenu((current) => (current === 'handoff' ? null : 'handoff'))}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowRight') {
                      e.preventDefault();
                      e.stopPropagation();
                      setTaskSubmenu('handoff');
                      requestAnimationFrame(() => {
                        taskSubmenuPanelRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')?.focus();
                      });
                    }
                  }}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <ArrowRightLeft size={13} className="shrink-0 text-accent" />
                    <span className="truncate">{t('一键交接')}</span>
                  </span>
                  <ChevronRight size={13} className="shrink-0 text-fg-faint" aria-hidden="true" />
                </button>
              )}
              <div className="my-1 border-t border-line" role="separator" />
            </>
          )}
          {!isCollapsed && onRenameTask && (
            <button type="button" role="menuitem" className={menuItemClass}
              onMouseEnter={() => setTaskSubmenu(null)}
              onClick={() => { setEditing({ id: menuTask.id, draft: menuTask.title }); setMenu(null); }}>
              <Pencil size={13} />{t('重命名')}
            </button>
          )}
          {onOpenPromptHistory && canOpenPromptHistory?.(menuTask) && (
            <button type="button" role="menuitem" className={menuItemClass} data-task-prompt-history
              onMouseEnter={() => setTaskSubmenu(null)}
              onClick={() => { setMenu(null); onOpenPromptHistory(menuTask.id); }}>
              <History size={13} />{t('历史会话')}
            </button>
          )}
          {onRestartTask && (
            <button type="button" role="menuitem" className={menuItemClass} disabled={menuTask.status === 'starting'}
              onMouseEnter={() => setTaskSubmenu(null)}
              onClick={() => { setMenu(null); onRestartTask(menuTask.id); }}>
              <RotateCcw size={13} />{isTaskAlive(menuTask.status) ? t('重启终端') : t('启动终端')}
            </button>
          )}
          <button type="button" role="menuitem" className={menuItemClass}
            onMouseEnter={() => setTaskSubmenu(null)}
            onClick={() => { void window.electronAPI?.writeClipboardText?.(menuTask.cwd); setMenu(null); }}>
            <Copy size={13} />{t('复制工作目录')}
          </button>
          {menuSessionId && (
            <button type="button" role="menuitem" className={menuItemClass} data-task-copy-session
              onMouseEnter={() => setTaskSubmenu(null)}
              onClick={() => { void window.electronAPI?.writeClipboardText?.(menuSessionId); setMenu(null); }}>
              <Copy size={13} />{t('复制会话 ID')}
            </button>
          )}
          {onOpenFolder && (
            <button type="button" role="menuitem" className={menuItemClass}
              onMouseEnter={() => setTaskSubmenu(null)}
              onClick={() => { setMenu(null); onOpenFolder(menuTask.cwd); }}>
              <FolderOpen size={13} />{t('在资源管理器中打开')}
            </button>
          )}
          {menuTask.worktree && onWorktreeAction && (
            <>
              <div className="my-1 border-t border-line" role="separator" />
              <button type="button" role="menuitem" className={menuItemClass} data-worktree-merge
                title={t('把分支 {branch} 合并到 {base}', { branch: menuTask.worktree.branch, base: menuTask.worktree.base })}
                onMouseEnter={() => setTaskSubmenu(null)}
                onClick={() => { setMenu(null); onWorktreeAction(menuTask.id, 'merge'); }}>
                <GitMerge size={13} className="text-violet" /><span className="truncate">{t('合并到 {base}', { base: menuTask.worktree.base })}</span>
              </button>
              <button type="button" role="menuitem" className={`${menuItemClass} ctx-menu-item-danger text-danger`} data-worktree-discard
                onMouseEnter={() => setTaskSubmenu(null)}
                onClick={() => { setMenu(null); onWorktreeAction(menuTask.id, 'discard'); }}>
                <Trash2 size={13} />{t('丢弃工作树')}
              </button>
            </>
          )}
          <div className="my-1 border-t border-line" role="separator" />
          <button type="button" role="menuitem" className={`${menuItemClass} ctx-menu-item-danger text-danger`}
            onMouseEnter={() => setTaskSubmenu(null)}
            onClick={(e) => { setMenu(null); onCloseTask(menuTask.id, e); }}>
            <X size={13} />{t('关闭任务')}
          </button>
        </>
      )}
    </div>
    )
  );
  const activeSubmenuClis = taskSubmenu === 'handoff' ? handoffClis : reviewClis;
  const activeSubmenuHandler = taskSubmenu === 'handoff' ? onHandoffTask : onReviewTask;
  const activeSubmenuCanShow = taskSubmenu === 'handoff' ? canShowHandoff : canShowReview;
  const taskSubmenuNode = menuVisible && menu?.kind === 'task' && menuTask && taskSubmenu && activeSubmenuCanShow && activeSubmenuHandler && (
    <div
      ref={taskSubmenuGhostRef}
      role="menu"
      aria-label={taskSubmenu === 'handoff' ? t('选择交接 Agent') : t('选择审核 Agent')}
      data-task-review-submenu={taskSubmenu === 'review' ? '' : undefined}
      data-task-handoff-submenu={taskSubmenu === 'handoff' ? '' : undefined}
      tabIndex={-1}
      style={taskSubmenuPos ?? {
        left: Math.min((menuPos ?? fallbackPos).left + 244, window.innerWidth - 232),
        top: (menuPos ?? fallbackPos).top,
      }}
      className="menu-unfold menu-unfold-side glass-popover fixed z-50 max-h-[calc(100vh-16px)] w-56 overflow-y-auto overflow-x-hidden rounded-popover border border-line-strong/80 py-1 text-ui text-fg outline-none"
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={handleTaskSubmenuKeyDown}
    >
      <div className="px-3 py-1 text-2xs font-medium text-fg-faint">
        {taskSubmenu === 'handoff' ? t('选择交接 Agent') : t('选择审核 Agent')}
      </div>
      {activeSubmenuClis.map((cli, idx) => {
        const isCurrentCli = cli.id === menuTask.groupId;
        // 交接给当前 CLI：主项沿用原任务的账号（与状态栏的交接入口一致）；原任务用的不是默认账号时另列「默认账号」
        const keepsSourceAccount = taskSubmenu === 'handoff' && isCurrentCli;
        const mainAccountId = keepsSourceAccount ? menuTask.accountId : undefined;
        const subAccounts = keepsSourceAccount
          ? accountedClis(cli.id).filter((account) => account.id !== menuTask.accountId)
          : accountedClis(cli.id);
        const prevCli = idx > 0 ? activeSubmenuClis[idx - 1] : null;
        const showDivider = idx > 0 && (
          accountedClis(prevCli!.id).length > 0
          || (taskSubmenu === 'review' && isCurrentCli)
          || (taskSubmenu === 'handoff' && prevCli!.id === menuTask.groupId)
        );
        return (
          <React.Fragment key={cli.id}>
            {showDivider && <div className="my-1 border-t border-line/60" role="separator" />}
            <button
              type="button"
              role="menuitem"
              data-review-cli={taskSubmenu === 'review' ? cli.id : undefined}
              data-handoff-cli={taskSubmenu === 'handoff' ? cli.id : undefined}
              className={cliMenuItemClass}
              title={keepsSourceAccount && mainAccountId ? t('沿用原任务的账号「{name}」', { name: accounts.find((account) => account.id === mainAccountId)?.name ?? '' }) : undefined}
              onClick={() => { setTaskSubmenu(null); setMenu(null); activeSubmenuHandler(menuTask.id, cli.id, mainAccountId, reviewPrefetchedStatus); }}
            >
              <span className="cli-menu-neon-ring" aria-hidden="true" data-cli-menu-neon />
              <BrandIcon icon={cli.icon} size={14} />
              <span className="min-w-0 flex-1 truncate">{cli.name}</span>
              {isCurrentCli && (
                <span className="shrink-0 rounded bg-hover px-1.5 py-0.5 text-2xs leading-none text-fg-faint">
                  {t('当前')}
                </span>
              )}
            </button>
            {keepsSourceAccount && mainAccountId && (
              <button
                type="button"
                role="menuitem"
                data-handoff-cli={`${cli.id}:default`}
                className={`${cliMenuItemClass} pl-7 text-fg-subtle`}
                onClick={() => { setTaskSubmenu(null); setMenu(null); activeSubmenuHandler(menuTask.id, cli.id, undefined, reviewPrefetchedStatus); }}
              >
                <span className="cli-menu-neon-ring" aria-hidden="true" data-cli-menu-neon />
                <User size={12} />
                <span className="truncate">{t('用默认账号交接')}</span>
              </button>
            )}
            {subAccounts.map((account) => (
              <button
                key={account.id}
                type="button"
                role="menuitem"
                data-review-cli={taskSubmenu === 'review' ? `${cli.id}:${account.id}` : undefined}
                data-handoff-cli={taskSubmenu === 'handoff' ? `${cli.id}:${account.id}` : undefined}
                className={`${cliMenuItemClass} pl-7 text-fg-subtle`}
                onClick={() => { setTaskSubmenu(null); setMenu(null); activeSubmenuHandler(menuTask.id, cli.id, account.id, reviewPrefetchedStatus); }}
              >
                <span className="cli-menu-neon-ring" aria-hidden="true" data-cli-menu-neon />
                <User size={12} />
                <span className="truncate">
                  {taskSubmenu === 'handoff' ? t('用 {name} 交接', { name: account.name }) : t('用 {name} 审核', { name: account.name })}
                </span>
              </button>
            ))}
          </React.Fragment>
        );
      })}
      {taskSubmenu === 'review' && (
        <>
          <div className="my-1 border-t border-line/60" role="separator" />
          <button
            type="button"
            role="menuitem"
            data-custom-review-trigger
            className={cliMenuItemClass}
            onClick={() => { setTaskSubmenu(null); setMenu(null); setCustomReviewTaskId(menuTask.id); }}
          >
            <span className="cli-menu-neon-ring" aria-hidden="true" data-cli-menu-neon />
            <SquarePen size={14} className="text-fg-subtle" />
            <span className="min-w-0 flex-1 truncate">{t('自定义审核…')}</span>
          </button>
        </>
      )}
    </div>
  );

  return (
    <>
      {menuNode}
      {taskSubmenuNode}
      {customReviewTask && onReviewTask && (
        <CustomReviewModal
          task={customReviewTask}
          clis={customReviewClis}
          accounts={accounts}
          onClose={() => setCustomReviewTaskId(null)}
          onSubmit={(cliId, accountId, options) => {
            setCustomReviewTaskId(null);
            onReviewTask(customReviewTask.id, cliId, accountId, undefined, options);
          }}
        />
      )}
    </>
  );
}

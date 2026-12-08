import React, { useEffect, useRef } from 'react';
import { AlertTriangle, ChevronDown, FileCode2, History, PanelRightClose, PanelRightOpen, Paperclip, SendHorizontal, TerminalSquare } from 'lucide-react';
import type { ActiveOpenFilePayload, CliDef, TaskSession } from '../types';
import { BrandIcon } from './BrandIcon';
import { TASK_STATUS_META } from '../taskStatus';
import { useCliPaneResize } from '../hooks/useCliPaneResize';
import { t } from '../i18n';

interface WorkspaceCliPaneProps {
  /** 是否处于目录树最大化三栏视图 */
  embedded: boolean;
  /** 三栏视图下右侧 CLI 面板是否收缩为侧边窄条 */
  collapsed: boolean;
  onToggleCollapse: () => void;
  onOpenProjectHistory?: () => void;
  activeTask: TaskSession | null;
  activeCli: CliDef | null;
  /** 当前目录树所在项目内可快速切换的存活任务 */
  switchableTasks: TaskSession[];
  /** 当前任务不属于目录树所在项目（该项目没有存活任务）：顶部提示，插入路径会使用绝对路径 */
  taskMismatch?: boolean;
  onSelectTask: (taskId: string) => void;
  activeOpenFile?: ActiveOpenFilePayload | null;
  canRevealActiveFile?: boolean;
  autoAttachActiveFile?: boolean;
  onToggleAutoAttach?: () => void;
  onRevealActiveFile?: () => void;
  onInsertActiveFile?: () => void;
  children: React.ReactNode;
}

/**
 * 主工作区右侧 CLI 面板外壳：
 * 普通模式下透明包裹 TerminalViewport 占满剩余宽度；
 * 目录树三栏模式下切换为「可调宽右侧面板」或「32px 折叠窄条」，并始终保持同一 DOM 层级包裹 children，
 * 确保切换模式或折叠/展开时绝不卸载重建 TerminalViewport。
 */
export const WorkspaceCliPane: React.FC<WorkspaceCliPaneProps> = ({
  embedded,
  collapsed,
  onToggleCollapse,
  onOpenProjectHistory,
  activeTask,
  activeCli,
  switchableTasks,
  taskMismatch = false,
  onSelectTask,
  activeOpenFile,
  canRevealActiveFile = false,
  autoAttachActiveFile = true,
  onToggleAutoAttach,
  onRevealActiveFile,
  onInsertActiveFile,
  children,
}) => {
  const expanded = embedded && !collapsed;
  const cliPane = useCliPaneResize(expanded);
  const expandBtnRef = useRef<HTMLButtonElement>(null);
  const restoreToggleFocusRef = useRef(false);

  useEffect(() => {
    if (embedded && collapsed && restoreToggleFocusRef.current) {
      restoreToggleFocusRef.current = false;
      expandBtnRef.current?.focus();
    }
  }, [embedded, collapsed]);

  const statusMeta = activeTask ? TASK_STATUS_META[activeTask.status] : null;
  const activeCliIcon = activeCli?.icon ?? activeTask?.groupId ?? 'terminal';
  const showTaskSelect = switchableTasks.length > 1
    || (switchableTasks.length === 1 && (!activeTask || switchableTasks[0].id !== activeTask.id));

  const activeFileName = activeOpenFile ? (activeOpenFile.relativePath.split(/[\\/]/).pop() || activeOpenFile.relativePath) : '';
  const activeFileDir = activeOpenFile && activeOpenFile.relativePath.includes('/')
    ? activeOpenFile.relativePath.slice(0, activeOpenFile.relativePath.lastIndexOf('/'))
    : '';
  const showActiveFileBar = Boolean(activeOpenFile && activeTask && !(embedded && collapsed));

  return (
    <div
      ref={expanded ? cliPane.paneRef : undefined}
      data-workspace-cli-pane
      data-cli-expanded={expanded || undefined}
      data-collapsed={embedded && collapsed ? 'true' : undefined}
      style={expanded ? { width: cliPane.width } : undefined}
      className={
        !embedded
          ? 'relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden'
          : collapsed
            ? 'relative flex min-h-0 shrink-0 flex-col'
            : 'relative flex min-h-0 shrink-0 flex-col border-l border-line/70 bg-canvas'
      }
    >
      {/* 展开态：左边缘可拖动调宽（320–720 px，上限不超过主区 45%），双击或 Enter 恢复默认 */}
      {embedded && !collapsed && (
        <div
          role="separator"
          tabIndex={0}
          aria-orientation="vertical"
          aria-label={t('调整 CLI 面板宽度')}
          aria-valuemin={cliPane.minWidth}
          aria-valuemax={cliPane.maxWidth}
          aria-valuenow={cliPane.width}
          data-cli-pane-resizer
          title={t('拖动或按左右方向键调整 CLI 面板宽度，双击或按 Enter 恢复默认')}
          onPointerDown={cliPane.startResize}
          onPointerMove={cliPane.moveResize}
          onPointerUp={cliPane.endResize}
          onPointerCancel={cliPane.endResize}
          onLostPointerCapture={cliPane.endResize}
          onDoubleClick={cliPane.resetWidth}
          onKeyDown={cliPane.onResizeKeyDown}
          className="absolute -left-1 top-0 z-20 h-full w-2 touch-none cursor-col-resize transition-colors hover:bg-accent/35 focus-visible:bg-accent/50 active:bg-accent/50 data-[resizing]:after:fixed data-[resizing]:after:inset-0"
        />
      )}

      {/* 展开态：面板顶栏 */}
      {embedded && !collapsed && (
        <div className="flex h-10 shrink-0 items-center gap-2 border-b border-line/70 bg-surface/55 px-2.5 select-none">
          {activeTask ? (
            <>
              <BrandIcon icon={activeCliIcon} size={14} />
              {statusMeta && (
                <span
                  className={`h-2 w-2 shrink-0 rounded-full ${statusMeta.dot}`}
                  title={statusMeta.hint}
                  aria-hidden="true"
                />
              )}
            </>
          ) : (
            <TerminalSquare size={14} className="shrink-0 text-accent" aria-hidden="true" />
          )}

          {showTaskSelect ? (
            <div className="relative flex min-w-0 flex-1 items-center">
              <select
                data-cli-pane-task-select
                value={activeTask?.id ?? ''}
                onChange={(e) => { if (e.target.value) onSelectTask(e.target.value); }}
                aria-label={t('切换 CLI 任务')}
                title={activeTask?.title ?? t('切换 CLI 任务')}
                className="w-full min-w-0 cursor-pointer appearance-none truncate rounded-md bg-transparent py-0.5 pl-1 pr-5 text-xs font-medium text-fg transition-colors hover:bg-hover focus-visible:outline focus-visible:outline-1 focus-visible:outline-accent"
              >
                {!activeTask && <option className="bg-elevated text-fg" value="" disabled>{t('CLI 终端')}</option>}
                {activeTask && !switchableTasks.some((item) => item.id === activeTask.id) && (
                  <option className="bg-elevated text-fg" value={activeTask.id}>{activeTask.title}</option>
                )}
                {switchableTasks.map((task) => (
                  <option key={task.id} className="bg-elevated text-fg" value={task.id}>{task.title}</option>
                ))}
              </select>
              <ChevronDown size={12} className="pointer-events-none absolute right-1 text-fg-faint" aria-hidden="true" />
            </div>
          ) : (
            <span className="min-w-0 flex-1 truncate text-xs font-medium text-fg" title={activeTask?.title ?? t('CLI 终端')}>
              {activeTask ? activeTask.title : t('CLI 终端')}
            </span>
          )}

          {onOpenProjectHistory && (
            <button
              type="button"
              data-cli-pane-history
              aria-haspopup="dialog"
              aria-label={t('项目历史会话')}
              title={t('项目历史会话')}
              onClick={onOpenProjectHistory}
              className="icon-btn h-6 w-auto gap-1 px-1.5 text-xs"
            >
              <History size={14} aria-hidden="true" />
              {t('历史')}
            </button>
          )}
          <button
            type="button"
            data-cli-pane-toggle
            aria-expanded="true"
            aria-label={t('收起 CLI 面板')}
            title={t('收起 CLI 面板')}
            onClick={() => {
              restoreToggleFocusRef.current = true;
              onToggleCollapse();
            }}
            className="icon-btn ml-auto h-6 w-6 shrink-0"
          >
            <PanelRightClose size={14} />
          </button>
        </div>
      )}

      {/* 展开态：当前任务不属于目录树所在项目时提示，避免把相对路径插到别的项目的终端里 */}
      {embedded && !collapsed && taskMismatch && activeTask && (
        <div
          data-cli-pane-mismatch
          role="status"
          className="flex shrink-0 items-start gap-1.5 border-b border-line/60 bg-warning/10 px-2.5 py-1.5 text-2xs text-warning"
        >
          <AlertTriangle size={12} className="mt-px shrink-0" aria-hidden="true" />
          <span className="min-w-0">{t('当前任务不属于此项目，插入的路径会使用绝对路径')}</span>
        </div>
      )}

      {/* 收缩态：32px 侧边停靠窄条 */}
      {embedded && collapsed && (
        <button
          ref={expandBtnRef}
          type="button"
          data-cli-pane-toggle
          aria-expanded="false"
          aria-label={t('展开 CLI 面板')}
          title={t('展开 CLI 面板')}
          onClick={onToggleCollapse}
          className="flex h-full w-8 cursor-pointer flex-col items-center gap-2.5 border-l border-line/70 bg-surface/55 py-2.5 text-fg-muted transition-colors hover:bg-hover hover:text-fg focus-visible:outline focus-visible:outline-1 focus-visible:outline-accent"
        >
          <PanelRightOpen size={15} className="shrink-0" aria-hidden="true" />
          {activeTask && (
            <>
              {statusMeta && (
                <span
                  className={`h-2 w-2 shrink-0 rounded-full ${statusMeta.dot}`}
                  title={statusMeta.hint}
                  aria-hidden="true"
                />
              )}
              <span className="opacity-85" aria-hidden="true">
                <BrandIcon icon={activeCliIcon} size={13} />
              </span>
            </>
          )}
          <span
            className="mt-0.5 select-none text-[11px] font-medium tracking-wider text-fg-faint"
            style={{ writingMode: 'vertical-rl' }}
            aria-hidden="true"
          >
            CLI
          </span>
        </button>
      )}

      {/* 当前打开文件上下文条：展示当前预览文件、一键跳转文件树、自动附带开关与一键引用 */}
      {showActiveFileBar && activeOpenFile && (
        <div
          data-cli-active-file-bar
          className="flex h-8 shrink-0 items-center gap-1.5 border-b border-line/60 bg-surface/35 px-2.5 text-xs select-none"
        >
          <FileCode2 size={12} className="shrink-0 text-accent" aria-hidden="true" />
          {canRevealActiveFile && onRevealActiveFile ? (
            <button
              type="button"
              data-cli-active-file-jump
              onClick={onRevealActiveFile}
              title={t('在项目文件树中定位：{path}', { path: activeOpenFile.relativePath })}
              className="flex min-w-0 flex-1 items-center gap-1.5 truncate rounded px-1 py-0.5 text-left transition-colors hover:bg-hover hover:text-accent focus-visible:outline focus-visible:outline-1 focus-visible:outline-accent"
            >
              <span className="truncate font-medium text-fg">{activeFileName}</span>
              {activeOpenFile.line && <span className="shrink-0 font-mono text-2xs text-accent">:{activeOpenFile.line}</span>}
              {activeOpenFile.dirty && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-warning" title={t('有未保存的修改')} />}
              {activeFileDir && <span className="min-w-0 truncate text-2xs text-fg-faint">{activeFileDir}</span>}
            </button>
          ) : (
            <span className="flex min-w-0 flex-1 items-center gap-1.5 truncate px-1" title={activeOpenFile.relativePath}>
              <span className="truncate font-medium text-fg">{activeFileName}</span>
              {activeOpenFile.line && <span className="shrink-0 font-mono text-2xs text-accent">:{activeOpenFile.line}</span>}
              {activeOpenFile.dirty && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-warning" title={t('有未保存的修改')} />}
            </span>
          )}
          {activeTask?.groupId !== 'terminal' && onToggleAutoAttach && (
            <button
              type="button"
              data-cli-auto-attach
              aria-pressed={autoAttachActiveFile}
              onClick={onToggleAutoAttach}
              title={t('开启后在 AI CLI 提交提示词时自动附带当前打开文件路径')}
              className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-1.5 py-0.5 text-2xs transition-colors ${
                autoAttachActiveFile
                  ? 'border-accent/40 bg-accent/15 text-accent'
                  : 'border-line/70 bg-transparent text-fg-faint hover:bg-hover hover:text-fg-muted'
              }`}
            >
              <Paperclip size={10} aria-hidden="true" />
              <span>{t('自动附带')}</span>
            </button>
          )}
          {onInsertActiveFile && (
            <button
              type="button"
              data-cli-insert-active-file
              onMouseDown={(event) => event.preventDefault()}
              onClick={onInsertActiveFile}
              aria-label={t('插入当前文件路径到终端')}
              title={t('插入当前文件路径到终端')}
              className="icon-btn h-6 w-6 shrink-0"
            >
              <SendHorizontal size={12} aria-hidden="true" />
            </button>
          )}
        </div>
      )}

      {/* 始终保留同一层级的 div 包裹 TerminalViewport，防止切换视图或折叠时销毁 xterm 实例 */}
      <div
        className="relative flex min-h-0 flex-1 overflow-hidden"
        style={embedded && collapsed ? { display: 'none' } : undefined}
      >
        {children}
      </div>
    </div>
  );
};

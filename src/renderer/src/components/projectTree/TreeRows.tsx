import type React from 'react';
import { Check, ChevronRight, Copy, CornerDownLeft, FileStack, Loader2 } from 'lucide-react';
import type { DirectoryTreeEntry } from '../../types';
import { folderKey } from '../../workspaceState';
import { GIT_MARK_LABEL, GIT_MARK_LETTER, type ContextMenuState, type FeedbackState, type FlatRow, type GitMarks } from '../../projectTreeModel';
import { renderEntryIcon } from './treeIcons';
import { t } from '../../i18n';

type EntryRow = Extract<FlatRow, { kind: 'entry' }>;

interface TreeRowsProps {
  rows: FlatRow[];
  rootPath: string;
  activeKey: string;
  gitMarks: GitMarks | null;
  feedback: FeedbackState | null;
  hasActiveTerminal: boolean;
  onInsertPath?: (relPath: string) => void;
  toggleFolder: (relPath: string) => void;
  previewFile: (cwd: string, target: string) => void;
  onTreeItemKeyDown: (e: React.KeyboardEvent<HTMLButtonElement>, row: EntryRow) => void;
  setContextMenu: (menu: ContextMenuState) => void;
  handleInsert: (entry: DirectoryTreeEntry) => void;
  copyText: (text: string, key: string, kind: 'copied-rel' | 'copied-full') => Promise<void>;
  copyFile: (entry: DirectoryTreeEntry) => Promise<void>;
}

/** 目录树正文的各行：文件夹 / 文件、空目录、读取失败与截断提示 */
export function TreeRows({ rows, rootPath, activeKey, gitMarks, feedback, hasActiveTerminal, onInsertPath, toggleFolder, previewFile, onTreeItemKeyDown, setContextMenu, handleInsert, copyText, copyFile }: TreeRowsProps) {
  const handleTreeItemKeyDown = onTreeItemKeyDown;
  return (
    <>
      {rows.map((row) => {
        if (row.kind === 'empty') {
          return (
            <div
              key={row.key}
              className="relative py-1 pr-3 text-2xs italic text-fg-faint"
              style={{ paddingLeft: `${26 + row.depth * 14}px` }}
            >
              {Array.from({ length: row.depth }, (_, i) => (
                <span
                  key={i}
                  aria-hidden="true"
                  className="pointer-events-none absolute bottom-0 top-0 w-px bg-line/70"
                  style={{ left: `${15 + i * 14}px` }}
                />
              ))}
              {t('此文件夹为空')}
            </div>
          );
        }

        if (row.kind === 'error') {
          return (
            <div
              key={row.key}
              className="relative truncate py-1 pr-3 text-2xs text-danger"
              style={{ paddingLeft: `${26 + row.depth * 14}px` }}
              title={row.message}
            >
              {row.message}
            </div>
          );
        }

        if (row.kind === 'truncated') {
          return (
            <div
              key={row.key}
              className="relative py-1 pr-3 text-2xs text-fg-faint"
              style={{ paddingLeft: `${26 + row.depth * 14}px` }}
            >
              {t('仅显示前 {shown} / {total} 项', { shown: row.shown, total: row.total })}
            </div>
          );
        }

        const { entry, depth, isExpanded, isLoading, dimmed } = row;
        const isActive = !entry.isDir && Boolean(activeKey) && folderKey(entry.fullPath) === activeKey;
        const insertedNow = feedback?.key === entry.relPath && feedback.kind === 'inserted';
        const copiedNow = feedback?.key === entry.relPath && feedback.kind === 'copied-rel';
        const fileCopiedNow = feedback?.key === entry.relPath && feedback.kind === 'copied-file';

        return (
          <div
            key={row.key}
            data-tree-path={entry.relPath}
            data-tree-dir={entry.isDir ? 'true' : undefined}
            data-tree-dimmed={dimmed ? 'true' : undefined}
            data-hud-active={isActive ? 'true' : undefined}
            className={`hud-item group/row relative flex items-center pr-1.5 transition-colors data-[tree-revealed=true]:bg-accent/15 data-[tree-revealed=true]:ring-1 data-[tree-revealed=true]:ring-inset data-[tree-revealed=true]:ring-accent/70 ${isActive ? 'bg-selected text-fg font-medium' : 'text-fg-muted hover:bg-hover hover:text-fg'}`}
            onContextMenu={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setContextMenu({ x: e.clientX, y: e.clientY, entry, isExpanded });
            }}
          >
            {Array.from({ length: depth }, (_, i) => (
              <span
                key={i}
                aria-hidden="true"
                className="pointer-events-none absolute bottom-0 top-0 w-px bg-line/70"
                style={{ left: `${15 + i * 14}px` }}
              />
            ))}

            <button
              type="button"
              role="treeitem"
              aria-level={depth + 1}
              aria-expanded={entry.isDir ? isExpanded : undefined}
              aria-selected={isActive}
              onClick={() => {
                if (entry.isDir) {
                  toggleFolder(entry.relPath);
                } else {
                  previewFile(rootPath, entry.fullPath);
                }
              }}
              onKeyDown={(e) => handleTreeItemKeyDown(e, row)}
              style={{ paddingLeft: `${8 + depth * 14}px` }}
              title={entry.relPath}
              className={`flex min-w-0 flex-1 items-center gap-1.5 py-1 text-left text-xs outline-none focus-visible:bg-hover focus-visible:text-fg ${dimmed && !isActive ? 'opacity-55 group-hover/row:opacity-95' : ''}`}
            >
              <span className="flex h-4 w-4 shrink-0 items-center justify-center text-fg-faint">
                {entry.isDir ? (
                  isLoading ? (
                    <Loader2 size={12} className="animate-spin text-accent" />
                  ) : (
                    <ChevronRight
                      size={13}
                      className={`transition-transform duration-150 ${isExpanded ? 'rotate-90 text-fg-subtle' : ''}`}
                    />
                  )
                ) : null}
              </span>
              {renderEntryIcon(entry, isExpanded)}
              <span className={`min-w-0 flex-1 truncate ${gitMarks?.root === rootPath && !entry.isDir && gitMarks.files.get(entry.relPath) ? `tree-name-${gitMarks.files.get(entry.relPath)}` : ''}`}>{entry.name}</span>
              {!entry.isDir && entry.markdownStats && (
                <span
                  data-tree-md-stats
                  className="shrink-0 text-2xs tabular-nums text-fg-faint"
                  title={t('{words} 字 · 预计阅读 {minutes} 分钟', { words: entry.markdownStats.words.toLocaleString(), minutes: entry.markdownStats.minutes })}
                >
                  {t('{words} 字 · {minutes} 分', { words: entry.markdownStats.words.toLocaleString(), minutes: entry.markdownStats.minutes })}
                </span>
              )}
              {(() => {
                if (gitMarks?.root !== rootPath) return null;
                if (entry.isDir) {
                  return gitMarks.dirs.has(entry.relPath)
                    ? <span className="tree-git-dot" title={t('包含未提交的变更')} data-tree-git-dir aria-hidden="true" />
                    : null;
                }
                const status = gitMarks.files.get(entry.relPath);
                return status ? <span className={`tree-git tree-git-${status}`} title={t(GIT_MARK_LABEL[status])} data-tree-git={status}>{GIT_MARK_LETTER[status]}</span> : null;
              })()}
            </button>

            {/* 固定宽度：文件夹与文件的按钮数不同，Git 标记仍对齐在同一列 */}
            <div className="flex w-[76px] shrink-0 items-center justify-end gap-0.5 opacity-0 transition-opacity group-focus-within/row:opacity-100 group-hover/row:opacity-100">
              {hasActiveTerminal && onInsertPath && (
                <button
                  type="button"
                  onClick={() => handleInsert(entry)}
                  aria-label={t('插入路径到当前终端')}
                  title={t('插入路径到当前终端')}
                  className="icon-btn h-6 w-6"
                >
                  {insertedNow ? <Check size={12} className="text-success" /> : <CornerDownLeft size={12} />}
                </button>
              )}
              <button
                type="button"
                onClick={() => void copyText(entry.relPath, entry.relPath, 'copied-rel')}
                aria-label={t('复制相对路径')}
                title={t('复制相对路径')}
                className="icon-btn h-6 w-6"
              >
                {copiedNow ? <Check size={12} className="text-success" /> : <Copy size={12} />}
              </button>
              {!entry.isDir && window.electronAPI?.copyProjectFile && (
                <button
                  type="button"
                  onClick={() => void copyFile(entry)}
                  aria-label={t('复制文件')}
                  title={t('复制文件')}
                  className="icon-btn h-6 w-6"
                >
                  {fileCopiedNow ? <Check size={12} className="text-success" /> : <FileStack size={12} />}
                </button>
              )}
            </div>
          </div>
        );
      })}
    </>
  );
}

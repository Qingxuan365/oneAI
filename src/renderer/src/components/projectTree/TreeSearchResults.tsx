import type { RefObject } from 'react';
import { Check, Copy, CornerDownLeft, Loader2 } from 'lucide-react';
import type { ProjectFileMatch, ProjectFileSearchResult } from '../../../../shared/types';
import type { DirectoryTreeEntry } from '../../types';
import { GIT_MARK_LABEL, GIT_MARK_LETTER, type FeedbackState, type GitMarks } from '../../projectTreeModel';
import { highlightKeywords, renderEntryIcon } from './treeIcons';
import { t } from '../../i18n';

interface TreeSearchResultsProps {
  rootPath: string;
  searchQuery: string;
  projectSearch: { result: ProjectFileSearchResult | null; loading: boolean } | null;
  gitMarks: GitMarks | null;
  feedback: FeedbackState | null;
  treeRef: RefObject<HTMLDivElement>;
  filterInputRef: RefObject<HTMLInputElement>;
  hasActiveTerminal: boolean;
  onInsertPath?: (relPath: string) => void;
  revealMatch: (match: ProjectFileMatch) => Promise<void>;
  handleInsert: (entry: DirectoryTreeEntry) => void;
  copyText: (text: string, key: string, kind: 'copied-rel' | 'copied-full') => Promise<void>;
}

/** 全项目搜索的结果列表：点击定位到目录树并预览，上下键在结果间移动 */
export function TreeSearchResults({ rootPath, searchQuery, projectSearch, gitMarks, feedback, treeRef, filterInputRef, hasActiveTerminal, onInsertPath, revealMatch, handleInsert, copyText }: TreeSearchResultsProps) {
  return (
      <div data-tree-search-results>
        <div className="home-section-head px-4 pb-1 pt-2">
          <span className="home-section-label">
            {projectSearch?.loading && !projectSearch.result ? t('正在搜索…') : t('{n} 个结果', { n: projectSearch?.result?.matches.length ?? 0 })}
          </span>
          <span className="home-rule" aria-hidden="true" />
          {projectSearch?.loading && <Loader2 size={11} className="animate-spin text-accent" aria-hidden="true" />}
          {projectSearch?.result?.truncated && <span className="text-2xs text-warning">{t('结果较多，仅显示最相关的部分')}</span>}
        </div>
        {projectSearch?.result?.error && <p role="alert" className="px-4 py-2 text-xs text-danger">{projectSearch.result.error}</p>}
        {projectSearch?.result && !projectSearch.result.error && projectSearch.result.matches.length === 0 && !projectSearch.loading && (
          <p className="p-6 text-center text-xs text-fg-faint">{t('没有匹配的文件或文件夹')}</p>
        )}
        {projectSearch?.result?.matches.map((match) => {
          const words = searchQuery.toLowerCase().split(/\s+/).filter(Boolean);
          const parent = match.relPath.includes('/') ? match.relPath.slice(0, match.relPath.lastIndexOf('/')) : '';
          const status = gitMarks?.root === rootPath ? gitMarks.files.get(match.relPath) : undefined;
          const insertedNow = feedback?.key === match.relPath && feedback.kind === 'inserted';
          const copiedNow = feedback?.key === match.relPath && feedback.kind === 'copied-rel';
          return (
            <div key={match.relPath} className="hud-item group/row relative flex items-center pr-1.5 text-fg-muted transition-colors hover:bg-hover hover:text-fg">
              <button
                type="button"
                data-tree-search-result={match.relPath}
                onClick={() => void revealMatch(match)}
                onKeyDown={(e) => {
                  const items = Array.from(treeRef.current?.querySelectorAll<HTMLButtonElement>('button[data-tree-search-result]') ?? []);
                  const index = items.indexOf(e.currentTarget);
                  if (e.key === 'ArrowDown' && index + 1 < items.length) { e.preventDefault(); items[index + 1].focus(); }
                  else if (e.key === 'ArrowUp') { e.preventDefault(); (index > 0 ? items[index - 1] : filterInputRef.current)?.focus(); }
                }}
                title={match.relPath}
                className="flex min-w-0 flex-1 items-center gap-2 py-1.5 pl-4 text-left text-xs outline-none focus-visible:bg-hover focus-visible:text-fg"
              >
                {renderEntryIcon(match, false)}
                <span className="min-w-0 flex-1 truncate">
                  <span className="text-fg">{highlightKeywords(match.name, words)}</span>
                  {parent && <span className="ml-2 font-mono text-2xs text-fg-faint">{highlightKeywords(parent, words)}</span>}
                </span>
                {status && <span className={`tree-git tree-git-${status}`} title={t(GIT_MARK_LABEL[status])} data-tree-git={status}>{GIT_MARK_LETTER[status]}</span>}
              </button>
              <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-focus-within/row:opacity-100 group-hover/row:opacity-100">
                {hasActiveTerminal && onInsertPath && (
                  <button type="button" onClick={() => handleInsert(match)} aria-label={t('插入路径到当前终端')} title={t('插入路径到当前终端')} className="icon-btn h-6 w-6">
                    {insertedNow ? <Check size={12} className="text-success" /> : <CornerDownLeft size={12} />}
                  </button>
                )}
                <button type="button" onClick={() => void copyText(match.relPath, match.relPath, 'copied-rel')} aria-label={t('复制相对路径')} title={t('复制相对路径')} className="icon-btn h-6 w-6">
                  {copiedNow ? <Check size={12} className="text-success" /> : <Copy size={12} />}
                </button>
              </div>
            </div>
          );
        })}
      </div>
  );
}

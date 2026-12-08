import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, CornerDownLeft, FolderOpen, GitBranch, Hash, History, Search, Trash2 } from 'lucide-react';
import { BrandIcon } from './BrandIcon';
import { Modal } from './Modal';
import { HistoryEntry } from '../types';
import { folderKey, folderName, historySessionKey } from '../workspaceState';
import { isProjectHistoryCwd } from '../../../shared/paths';
import { formatAgo } from '../taskSummary';
import { dayGroup, formatTime, highlight } from './historyText';
import { t } from '../i18n';

const CLI_LABELS: Record<string, string> = {
  claude: 'Claude Code',
  codex: 'Codex',
  kimi: 'Kimi Code',
  agy: 'Antigravity',
  opencode: 'OpenCode',
};

const cliLabel = (cliId: string) => CLI_LABELS[cliId] ?? cliId;

const entryKey = (entry: HistoryEntry) => historySessionKey(entry.cliId, entry.accountId, entry.id);

interface HistoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  onResume: (entry: HistoryEntry) => void;
  /** 已在侧栏里有对应任务的会话 id（点击会切换过去，而不是再开一个） */
  openHistoryIds?: ReadonlySet<string>;
  /** 主界面已持有的历史会话快照：打开抽屉时先立即呈现，再静默刷新最新列表 */
  initialEntries?: HistoryEntry[];
  /** 历史列表刷新或删除后同步回主界面，避免侧栏「最近任务」与下次打开抽屉显示旧缓存 */
  onEntriesChange?: (entries: HistoryEntry[]) => void;
  /** 已配置的多账号目录（一并纳入历史会话扫描与恢复） */
  accounts?: Array<{ id: string; name: string; cliId: string; configDir: string }>;
  /** 当前项目文件夹：提供「仅当前项目」筛选 */
  currentFolder?: string;
  projectFolder?: string;
}

export const HistoryModal: React.FC<HistoryModalProps> = ({ isOpen, onClose, onResume, openHistoryIds, initialEntries, onEntriesChange, accounts, currentFolder, projectFolder }) => {
  const seedEntries = useMemo(() => projectFolder
    ? (initialEntries ?? []).filter((entry) => isProjectHistoryCwd(entry.cwd, projectFolder))
    : initialEntries ?? [], [initialEntries, projectFolder]);
  const [entries, setEntries] = useState<HistoryEntry[]>(seedEntries);
  const [loading, setLoading] = useState(Boolean(projectFolder && seedEntries.length === 0));
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('all'); // 'all' 或历史记录里出现过的 cliId
  const [projectOnly, setProjectOnly] = useState(false);
  const [query, setQuery] = useState('');
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const [confirmAll, setConfirmAll] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [branches, setBranches] = useState<Record<string, string | null>>({});
  const [activeIndex, setActiveIndex] = useState(-1);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    const hasSeed = seedEntries.length > 0;
    if (hasSeed && (!projectFolder || entries.length === 0)) setEntries(seedEntries);
    setLoading(!hasSeed && entries.length === 0);
    setError('');
    window.electronAPI.listSessionHistory(accounts, projectFolder)
      .then((list) => {
        if (!active) return;
        const nextEntries = projectFolder ? list.filter((entry) => isProjectHistoryCwd(entry.cwd, projectFolder)) : list;
        setEntries(nextEntries);
        onEntriesChange?.(nextEntries);
        // 目录上的 Git 分支（只读 .git/HEAD），最多读 64 个不同目录
        const dirs = [...new Set(nextEntries.map((entry) => entry.cwd))].slice(0, 64);
        void window.electronAPI.getGitBranches?.(dirs).then((result) => {
          if (!active) return;
          const byKey: Record<string, string | null> = {};
          for (const [dir, branch] of Object.entries(result)) byKey[folderKey(dir)] = branch;
          setBranches(byKey);
        }).catch(() => {});
      })
      .catch((err) => { if (active) setError(err instanceof Error ? err.message : t('读取历史会话失败')); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [isOpen, accounts, projectFolder]);

  const currentKey = currentFolder && !projectFolder ? folderKey(currentFolder) : '';
  const projectCount = useMemo(() => (currentKey ? entries.filter((entry) => folderKey(entry.cwd) === currentKey).length : 0), [entries, currentKey]);
  const scoped = useMemo(
    () => (projectOnly && currentKey ? entries.filter((entry) => folderKey(entry.cwd) === currentKey) : entries),
    [entries, projectOnly, currentKey],
  );

  // CLI 筛选胶囊来自实际读到的历史记录（含条数），新增 CLI 的历史出现后自动可选
  const filterOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const entry of scoped) counts.set(entry.cliId, (counts.get(entry.cliId) ?? 0) + 1);
    const ids = [...counts.keys()].sort((a, b) => cliLabel(a).localeCompare(cliLabel(b)));
    return [{ id: 'all', label: t('全部'), count: scoped.length }, ...ids.map((id) => ({ id, label: cliLabel(id), count: counts.get(id) ?? 0 }))];
  }, [scoped]);

  // 选中的 CLI 已没有历史（如刚删完、切到当前项目）时回到「全部」；当前项目没有会话时取消项目筛选
  useEffect(() => {
    if (filter !== 'all' && !scoped.some((entry) => entry.cliId === filter)) setFilter('all');
  }, [scoped, filter]);
  useEffect(() => {
    if (projectOnly && projectCount === 0) setProjectOnly(false);
  }, [projectOnly, projectCount]);

  const keywords = useMemo(() => query.trim().toLowerCase().split(/\s+/).filter(Boolean), [query]);
  const visible = useMemo(() => scoped.filter((entry) => {
    if (filter !== 'all' && entry.cliId !== filter) return false;
    if (keywords.length === 0) return true;
    const haystack = `${entry.title} ${entry.cwd} ${entry.accountName ?? ''} ${cliLabel(entry.cliId)}`.toLowerCase();
    return keywords.every((word) => haystack.includes(word));
  }), [scoped, filter, keywords]);

  useEffect(() => { setPendingKey(null); setConfirmAll(false); setActiveIndex(-1); }, [filter, query, projectOnly, isOpen]);
  useEffect(() => {
    if (projectFolder && !isOpen) {
      setFilter('all');
      setQuery('');
    }
  }, [projectFolder, isOpen]);

  // 键盘选中行滚动到可见区域
  useEffect(() => {
    if (activeIndex < 0) return;
    listRef.current?.querySelector(`[data-history-index="${activeIndex}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex]);

  const removeEntries = async (targets: HistoryEntry[]) => {
    setDeleting(true);
    setError('');
    try {
      await window.electronAPI.deleteSessionHistory(targets.map(({ cliId, id, accountId }) => ({ cliId, id, ...(accountId ? { accountId } : {}) })));
      const fresh = await window.electronAPI.listSessionHistory(accounts);
      setEntries(fresh);
      onEntriesChange?.(fresh);
      const stillThere = new Set(fresh.map(entryKey));
      const failedTargets = targets.filter((entry) => stillThere.has(entryKey(entry)));
      if (failedTargets.length > 0) {
        const hasActiveHint = failedTargets.some((entry) => entry.cliId === 'agy' || openHistoryIds?.has(entryKey(entry)));
        setError(hasActiveHint
          ? t('{n} 条会话删除失败（正在运行中的会话需先关闭后再删除）', { n: failedTargets.length })
          : t('{n} 条会话删除失败', { n: failedTargets.length }));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('删除历史会话失败'));
    } finally {
      setDeleting(false);
      setPendingKey(null);
      setConfirmAll(false);
    }
  };

  // 复制恢复命令或会话 ID：copiedKey 带上类型前缀，两个按钮各自显示「已复制」
  const copyText = async (entry: HistoryEntry, kind: 'command' | 'session') => {
    try {
      await navigator.clipboard.writeText(kind === 'command' ? entry.command : entry.id);
      const key = `${kind}:${entryKey(entry)}`;
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((current) => (current === key ? null : current)), 1500);
    } catch {
      setError(t('复制失败'));
    }
  };

  // 搜索框里 ↑ / ↓ 选择会话，Enter 恢复
  const onSearchKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (visible.length === 0) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActiveIndex((index) => (index < 0 ? (step > 0 ? 0 : visible.length - 1) : (index + step + visible.length) % visible.length));
    } else if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
      event.preventDefault();
      onResume(visible[activeIndex >= 0 ? activeIndex : 0]);
    }
  };

  const small = 'rounded-md border px-2 py-1 text-xs transition-colors disabled:opacity-50';
  const groupCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const entry of visible) counts.set(dayGroup(entry.updatedAt), (counts.get(dayGroup(entry.updatedAt)) ?? 0) + 1);
    return counts;
  }, [visible]);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      initialFocusRef={searchRef}
      titleId="history-title"
      title={projectFolder ? t('项目历史会话 · {project}', { project: folderName(projectFolder) }) : t('历史会话')}
      icon={<History size={16} className="text-accent" />}
      widthClass="max-w-3xl"
      // 与新建项目弹框同一风格：居中、HUD 顶边聚光；固定高度（矮窗口不超过视口 85%），列表超出时在框内滚动
      panelClassName="hud-surface h-[min(800px,85vh)]"
      bare
    >
      <div className="history-head space-y-2.5 border-b border-line/70 px-4 py-3">
        <label className="history-search flex min-w-0 items-center gap-2 rounded-lg border border-line-strong bg-canvas/80 py-1.5 pl-3 pr-1.5 text-fg-subtle">
          <Search size={14} className="shrink-0" />
          <input
            ref={searchRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onSearchKeyDown}
            placeholder={t('搜索标题或目录')}
            aria-controls="history-list"
            className="min-w-0 flex-1 bg-transparent text-ui text-fg !outline-none placeholder:text-fg-faint select-text"
          />
          {!loading && <span className="shrink-0 font-mono text-2xs tabular-nums text-fg-faint">{t('{n} 条', { n: visible.length })}</span>}
        </label>

        {entries.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {currentKey && projectCount > 0 && (
              <>
                <button
                  type="button"
                  aria-pressed={projectOnly}
                  onClick={() => setProjectOnly((value) => !value)}
                  className={`history-pill ${projectOnly ? 'history-pill-on' : ''}`}
                  title={currentFolder}
                  data-history-scope
                >
                  <FolderOpen size={12} aria-hidden="true" />
                  <span className="max-w-[8rem] truncate">{t('仅当前项目')}</span>
                  <span className="history-pill-count">{projectCount}</span>
                </button>
                <span className="mx-0.5 h-4 w-px bg-line" aria-hidden="true" />
              </>
            )}
            <div role="radiogroup" aria-label={t('按 CLI 筛选')} className="contents">
              {filterOptions.map(({ id, label, count }) => (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={filter === id}
                  onClick={() => setFilter(id)}
                  className={`history-pill ${filter === id ? 'history-pill-on' : ''}`}
                  data-history-cli={id}
                >
                  {id !== 'all' && <BrandIcon icon={id} size={12} />}
                  <span>{label}</span>
                  <span className="history-pill-count">{count}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {visible.length > 0 && (
          <div className="flex items-center justify-between gap-2">
            <span className="hidden items-center gap-1 text-2xs text-fg-faint sm:inline-flex">
              <kbd className="home-kbd">↑</kbd><kbd className="home-kbd">↓</kbd>{t('选择')}
              <kbd className="home-kbd ml-1.5"><CornerDownLeft size={10} /></kbd>{t('恢复')}
            </span>
            {!projectFolder && (confirmAll ? (
              <span className="ml-auto flex items-center gap-1.5">
                <button type="button" disabled={deleting} onClick={() => removeEntries(visible)} className={`${small} border-danger/60 bg-danger/10 text-danger hover:bg-danger/20`}>{deleting ? t('正在删除…') : t('确认删除 {n} 条（同时删除本机会话文件）', { n: visible.length })}</button>
                <button type="button" disabled={deleting} onClick={() => setConfirmAll(false)} className={`${small} border-line text-fg-muted hover:bg-hover`}>{t('取消')}</button>
              </span>
            ) : (
              <button type="button" disabled={deleting} onClick={() => { setPendingKey(null); setConfirmAll(true); }} className={`${small} ml-auto flex items-center gap-1 border-transparent text-fg-faint hover:border-line hover:text-danger`}>
                <Trash2 size={12} />{t('删除列表中全部')}
              </button>
            ))}
          </div>
        )}
        {error && <p role="alert" className="rounded-md border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger">{error}</p>}
      </div>

      <div ref={listRef} id="history-list" className="min-h-[12rem] flex-1 overflow-y-auto px-2 pb-3">
        {loading && <p className="p-8 text-center text-sm text-fg-subtle">{t('正在读取…')}</p>}
        {!loading && !error && visible.length === 0 && (
          <div className="p-8 text-center text-sm text-fg-subtle">
            <p>{entries.length === 0 ? t('还没有历史会话') : t('没有符合条件的会话')}</p>
            {!projectFolder && entries.length === 0 && <p className="mt-1.5 text-xs text-fg-faint">{t('只读取 Claude Code、Codex、Kimi Code、Antigravity、Pi、OpenCode 的本机会话，其他 CLI 暂无可读的历史。')}</p>}
          </div>
        )}
        {visible.map((entry, index) => {
          const key = entryKey(entry);
          const confirming = pendingKey === key;
          const group = dayGroup(entry.updatedAt);
          const showGroup = index === 0 || dayGroup(visible[index - 1].updatedAt) !== group;
          const isOpenTask = openHistoryIds?.has(key);
          const branch = branches[folderKey(entry.cwd)];
          const isActive = index === activeIndex;
          return (
            <React.Fragment key={key}>
            {showGroup && (
              <div className="home-section-head px-2 pb-1.5 pt-3.5">
                <span className="home-section-label" data-history-group>{t(group)}</span>
                <span className="home-rule" aria-hidden="true" />
                <span className="font-mono text-2xs tabular-nums text-fg-faint">{groupCounts.get(group)}</span>
              </div>
            )}
            <div
              className={`hud-item history-row group/row flex items-center gap-1 rounded-lg ${isActive ? 'history-row-active' : ''}`}
              data-history-index={index}
              data-hud-active={isActive ? 'true' : undefined}
              onMouseEnter={() => setActiveIndex(-1)}
            >
              <button
                type="button"
                onClick={() => onResume(entry)}
                title={isOpenTask ? t('已在侧栏打开，点击切换过去') : t('恢复此会话')}
                className="flex min-w-0 flex-1 items-center gap-3 rounded-lg px-2.5 py-2 text-left"
              >
                <span className="home-icon-tile"><BrandIcon icon={entry.cliId} size={16} /></span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <span className="min-w-0 truncate text-ui font-medium text-fg">{highlight(entry.title, keywords)}</span>
                    {isOpenTask && <span className="history-open-badge shrink-0" data-history-open>{t('已打开')}</span>}
                  </span>
                  <span className="mt-0.5 flex items-center gap-1.5 text-xs text-fg-subtle" title={entry.cwd}>
                    <span className="truncate">{folderName(entry.cwd)}</span>
                    {branch && (
                      <span className="flex shrink-0 items-center gap-1 rounded-full bg-violet/10 px-1.5 text-2xs text-violet" data-git-branch>
                        <GitBranch size={10} aria-hidden="true" /><span className="max-w-[6rem] truncate font-mono">{branch}</span>
                      </span>
                    )}
                  </span>
                </span>
                <span className="shrink-0 text-right text-xs">
                  <span className="block text-fg-muted">{entry.accountName ? t('{cli}（{account}）', { cli: cliLabel(entry.cliId), account: entry.accountName }) : cliLabel(entry.cliId)}</span>
                  <span className="block font-mono text-2xs tabular-nums text-fg-faint" title={formatTime(entry.updatedAt)}>{formatAgo(entry.updatedAt)}</span>
                </span>
              </button>
              {confirming ? (
                <span className="flex shrink-0 items-center gap-1.5 pr-2">
                  <button type="button" disabled={deleting} onClick={() => removeEntries([entry])} className={`${small} border-danger/60 bg-danger/10 text-danger hover:bg-danger/20`}>{deleting ? t('正在删除…') : t('确认删除')}</button>
                  <button type="button" disabled={deleting} onClick={() => setPendingKey(null)} className={`${small} border-line text-fg-muted hover:bg-elevated`}>{t('取消')}</button>
                </span>
              ) : (
                <span className="mr-1.5 flex shrink-0 items-center opacity-0 transition-opacity focus-within:opacity-100 group-hover/row:opacity-100">
                  <button
                    type="button"
                    onClick={() => void copyText(entry, 'command')}
                    aria-label={t('复制恢复命令')}
                    title={copiedKey === `command:${key}` ? t('已复制') : t('复制恢复命令')}
                    className="icon-btn"
                  >
                    {copiedKey === `command:${key}` ? <Check size={14} className="text-success" /> : <Copy size={14} />}
                  </button>
                  {!projectFolder && <button
                    type="button"
                    disabled={deleting}
                    onClick={() => { setConfirmAll(false); setPendingKey(key); }}
                    aria-label={t('删除该会话')}
                    title={t('删除该会话')}
                    className="icon-btn enabled:hover:text-danger"
                  >
                    <Trash2 size={14} />
                  </button>}
                  <button
                    type="button"
                    onClick={() => void copyText(entry, 'session')}
                    aria-label={t('复制会话 ID')}
                    title={copiedKey === `session:${key}` ? t('已复制') : t('复制会话 ID')}
                    className="icon-btn"
                    data-history-copy-session
                  >
                    {copiedKey === `session:${key}` ? <Check size={14} className="text-success" /> : <Hash size={14} />}
                  </button>
                </span>
              )}
            </div>
            </React.Fragment>
          );
        })}
      </div>
    </Modal>
  );
};

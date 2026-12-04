import React, { useDeferredValue, useMemo, useState } from 'react';
import { ChevronRight, File, Folder, FolderOpen, Lock, Search } from 'lucide-react';
import type { ArchivePreview as ArchiveData } from '../../../shared/types';
import { t } from '../i18n';

interface ArchivePreviewProps {
  archive: ArchiveData;
  formatSize: (size?: number) => string;
}

interface TreeNode {
  name: string;
  path: string;
  isDir: boolean;
  size: number;
  children: TreeNode[];
}

// 筛选结果最多渲染的行数：几万个条目的压缩包也只生成有限 DOM
const MAX_FILTER_ROWS = 300;
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

/** 由扁平条目建立目录树：补齐压缩包里没有单独记录的上级目录，并汇总每个文件夹的大小 */
function buildTree(archive: ArchiveData): { root: TreeNode; files: number; dirs: number; size: number; compressed: number } {
  const root: TreeNode = { name: '', path: '', isDir: true, size: 0, children: [] };
  const dirs = new Map<string, TreeNode>([['', root]]);
  let files = 0;
  let size = 0;
  let compressed = 0;
  const ensureDir = (dirPath: string): TreeNode => {
    const existing = dirs.get(dirPath);
    if (existing) return existing;
    const slash = dirPath.lastIndexOf('/');
    const parent = ensureDir(slash >= 0 ? dirPath.slice(0, slash) : '');
    const node: TreeNode = { name: dirPath.slice(slash + 1), path: dirPath, isDir: true, size: 0, children: [] };
    parent.children.push(node);
    dirs.set(dirPath, node);
    return node;
  };
  for (const entry of archive.entries) {
    const clean = entry.path.replace(/^\/+/, '');
    if (!clean) continue;
    if (entry.isDir) { ensureDir(clean); continue; }
    const slash = clean.lastIndexOf('/');
    const parent = ensureDir(slash >= 0 ? clean.slice(0, slash) : '');
    parent.children.push({ name: clean.slice(slash + 1), path: clean, isDir: false, size: entry.size, children: [] });
    files++;
    size += entry.size;
    compressed += entry.compressedSize ?? 0;
  }
  const finish = (node: TreeNode): number => {
    node.children.sort((a, b) => (a.isDir === b.isDir ? collator.compare(a.name, b.name) : a.isDir ? -1 : 1));
    if (node.isDir) node.size = node.children.reduce((sum, child) => sum + (child.isDir ? finish(child) : child.size), 0);
    return node.size;
  };
  finish(root);
  return { root, files, dirs: dirs.size - 1, size, compressed };
}

function highlight(text: string, keyword: string): React.ReactNode {
  if (!keyword) return text;
  const index = text.toLowerCase().indexOf(keyword);
  if (index < 0) return text;
  return <>{text.slice(0, index)}<mark className="history-mark">{text.slice(index, index + keyword.length)}</mark>{text.slice(index + keyword.length)}</>;
}

/** 压缩包内容预览：只读目录，不解压；默认展开第一层（只有一个顶层文件夹时再展开一层） */
export const ArchivePreview: React.FC<ArchivePreviewProps> = ({ archive, formatSize }) => {
  const tree = useMemo(() => buildTree(archive), [archive]);
  const [expanded, setExpanded] = useState<Set<string>>(() => {
    const only = tree.root.children.length === 1 && tree.root.children[0].isDir ? tree.root.children[0].path : null;
    return new Set(only ? [only] : []);
  });
  const [filter, setFilter] = useState('');
  const keyword = useDeferredValue(filter.trim().toLowerCase());

  const matches = useMemo(() => {
    if (!keyword) return null;
    const found: { path: string; isDir: boolean; size: number }[] = [];
    let total = 0;
    for (const entry of archive.entries) {
      if (!entry.path.toLowerCase().includes(keyword)) continue;
      total++;
      if (found.length < MAX_FILTER_ROWS) found.push(entry);
    }
    return { found, total };
  }, [archive.entries, keyword]);

  const rows = useMemo(() => {
    const out: { node: TreeNode; depth: number }[] = [];
    const walk = (node: TreeNode, depth: number) => {
      for (const child of node.children) {
        out.push({ node: child, depth });
        if (child.isDir && expanded.has(child.path)) walk(child, depth + 1);
      }
    };
    walk(tree.root, 0);
    return out;
  }, [tree, expanded]);

  const toggle = (dirPath: string) => setExpanded((prev) => {
    const next = new Set(prev);
    if (next.has(dirPath)) next.delete(dirPath); else next.add(dirPath);
    return next;
  });

  if (archive.error) {
    return (
      <div className="archive-preview" data-archive-preview data-archive-error>
        <p role="alert" className="archive-preview-error">{t('无法读取压缩包目录：{reason}', { reason: archive.error })}</p>
      </div>
    );
  }

  const ratio = tree.compressed > 0 && tree.size > 0 ? Math.round((1 - tree.compressed / tree.size) * 100) : null;

  return (
    <div className="archive-preview" data-archive-preview>
      <div className="archive-preview-facts" data-archive-facts>
        <span className="archive-preview-format">{archive.format.toUpperCase()}</span>
        <span>{t('{n} 个文件', { n: tree.files })}</span>
        <span>{t('{n} 个文件夹', { n: tree.dirs })}</span>
        <span>{t('解压后 {size}', { size: formatSize(tree.size) })}</span>
        {ratio !== null && ratio > 0 && <span>{t('压缩率 {n}%', { n: ratio })}</span>}
        {archive.encrypted && <span className="archive-preview-locked"><Lock size={10} aria-hidden="true" />{t('已加密')}</span>}
      </div>
      {archive.truncated && (
        <p className="px-1 text-2xs text-warning" data-archive-truncated>
          {archive.total > archive.entries.length
            ? t('条目较多，仅显示前 {shown} 项（共 {total} 项）', { shown: archive.entries.length, total: archive.total })
            : t('条目较多，仅显示前 {shown} 项', { shown: archive.entries.length })}
        </p>
      )}
      <label className="archive-preview-search">
        <Search size={13} className="shrink-0 text-fg-faint" aria-hidden="true" />
        <input
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
          placeholder={t('筛选压缩包内的文件')}
          aria-label={t('筛选压缩包内的文件')}
          className="min-w-0 flex-1 bg-transparent text-ui text-fg !outline-none placeholder:text-fg-faint select-text"
        />
      </label>
      <div className="archive-preview-list" role="tree" aria-label={t('压缩包内容')}>
        {matches ? (
          <>
            {matches.found.map((entry) => (
              <div key={entry.path} className="archive-preview-row" data-archive-entry={entry.path}>
                {entry.isDir ? <Folder size={14} className="shrink-0 text-accent" aria-hidden="true" /> : <File size={14} className="shrink-0 text-fg-subtle" aria-hidden="true" />}
                <span className="min-w-0 flex-1 truncate" title={entry.path}>{highlight(entry.path, keyword)}</span>
                {!entry.isDir && <span className="archive-preview-size">{formatSize(entry.size)}</span>}
              </div>
            ))}
            {matches.total === 0 && <p className="px-2 py-3 text-xs text-fg-faint">{t('没有匹配的文件或文件夹')}</p>}
            {matches.total > matches.found.length && <p className="px-2 py-2 text-2xs text-fg-faint">{t('仅显示前 {shown} 个匹配（共 {total} 个）', { shown: matches.found.length, total: matches.total })}</p>}
          </>
        ) : rows.map(({ node, depth }) => (
          <div
            key={node.path}
            role="treeitem"
            aria-expanded={node.isDir ? expanded.has(node.path) : undefined}
            tabIndex={node.isDir ? 0 : -1}
            className={`archive-preview-row ${node.isDir ? 'is-dir' : ''}`}
            style={{ paddingLeft: 8 + depth * 14 }}
            data-archive-entry={node.path}
            onClick={node.isDir ? () => toggle(node.path) : undefined}
            onKeyDown={node.isDir ? (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); toggle(node.path); } } : undefined}
          >
            {node.isDir
              ? <ChevronRight size={12} className={`shrink-0 text-fg-faint transition-transform ${expanded.has(node.path) ? 'rotate-90' : ''}`} aria-hidden="true" />
              : <span className="w-3 shrink-0" />}
            {node.isDir
              ? (expanded.has(node.path) ? <FolderOpen size={14} className="shrink-0 text-accent" aria-hidden="true" /> : <Folder size={14} className="shrink-0 text-accent" aria-hidden="true" />)
              : <File size={14} className="shrink-0 text-fg-subtle" aria-hidden="true" />}
            <span className="min-w-0 flex-1 truncate" title={node.path}>{node.name}</span>
            <span className="archive-preview-size">{formatSize(node.size)}</span>
          </div>
        ))}
      </div>
    </div>
  );
};

import type { DirectoryTreeEntry } from './types';
import type { GitChangeStatus } from '../../shared/types';
import { T } from './i18n';

/** 项目目录树的纯逻辑：缓存结构、扁平行计算、文件类型与 Git 变更标记（不依赖 React） */

export interface DirState {
  entries: DirectoryTreeEntry[];
  loading?: boolean;
  error?: string;
  truncated?: boolean;
  totalCount?: number;
}

export interface ProjectCache {
  expanded: Set<string>;
  dirs: Map<string, DirState>;
}

export type FlatRow =
  | {
      kind: 'entry';
      key: string;
      entry: DirectoryTreeEntry;
      depth: number;
      isExpanded: boolean;
      isLoading: boolean;
      parentPath: string;
      dimmed: boolean;
    }
  | { kind: 'empty'; key: string; depth: number }
  | { kind: 'error'; key: string; depth: number; message: string }
  | { kind: 'truncated'; key: string; depth: number; shown: number; total: number };

export interface ContextMenuState {
  x: number;
  y: number;
  entry: DirectoryTreeEntry;
  isExpanded: boolean;
  /** 在目录树空白处右键：只提供在项目根目录新建 */
  isRoot?: boolean;
}

export type FeedbackState = {
  key: string;
  kind: 'inserted' | 'insert-failed' | 'copied-rel' | 'copied-full' | 'copied-file' | 'copy-failed';
};

export const MAX_CACHED_PROJECTS = 20;
export const EMPTY_EXPANDED: ReadonlySet<string> = new Set();
export const EMPTY_DIRS: ReadonlyMap<string, DirState> = new Map();

export const CODE_EXTS = new Set([
  'ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs', 'mts', 'cts',
  'py', 'rs', 'go', 'java', 'kt', 'kts', 'swift', 'c', 'cpp', 'cc', 'h', 'hpp', 'cs',
  'css', 'scss', 'sass', 'less', 'html', 'htm', 'vue', 'svelte', 'astro',
  'sh', 'bash', 'zsh', 'ps1', 'psm1', 'bat', 'cmd', 'sql', 'graphql', 'gql', 'rb', 'php', 'lua',
]);
export const IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'ico', 'avif']);
export const VIDEO_EXTS = new Set(['mp4', 'm4v', 'webm', 'mov', 'ogv', 'mkv', 'avi']);
export const AUDIO_EXTS = new Set(['mp3', 'wav', 'ogg', 'm4a', 'flac', 'aac', 'opus']);

export const SHEET_EXTS = new Set(['xlsx', 'xlsm', 'xls', 'csv', 'tsv']);
export const SLIDE_EXTS = new Set(['pptx', 'pptm', 'ppt']);

/** 需要较大版面的文件（音视频、PDF、表格、幻灯片）在目录树右侧分栏打开，而不是挤在终端旁的窄面板里 */
export function opensInSplitView(filePath: string): boolean {
  const ext = filePath.toLowerCase().split(/[\\/]/).pop()?.split('.').pop() ?? '';
  return VIDEO_EXTS.has(ext) || AUDIO_EXTS.has(ext) || SHEET_EXTS.has(ext) || SLIDE_EXTS.has(ext) || ext === 'pdf';
}
export const JSON_EXTS = new Set(['json', 'jsonc', 'json5', 'yaml', 'yml', 'toml', 'xml']);
export const TEXT_EXTS = new Set(['md', 'mdx', 'txt', 'rst', 'log']);
export const ARCHIVE_EXTS = new Set(['zip', 'tar', 'gz', 'bz2', 'xz', 'zst', '7z', 'rar']);
export const CONFIG_EXTS = new Set(['env', 'ini', 'cfg', 'conf', 'properties', 'lock', 'gitignore', 'gitattributes', 'npmrc', 'editorconfig']);
/** 以下几组只用于目录树图标，不影响文件预览方式 */
export const DOC_EXTS = new Set(['docx', 'docm', 'doc', 'dotx', 'rtf', 'odt', 'wps', 'pages']);
export const EBOOK_EXTS = new Set(['epub', 'mobi', 'azw3']);
export const FONT_EXTS = new Set(['ttf', 'otf', 'woff', 'woff2', 'eot']);
export const BINARY_EXTS = new Set(['exe', 'msi', 'msix', 'appx', 'dll', 'dmg', 'pkg', 'apk', 'deb', 'rpm', 'jar']);
export const KEY_EXTS = new Set(['pem', 'key', 'crt', 'cer', 'pfx', 'p12', 'pub', 'gpg']);
export const DB_EXTS = new Set(['db', 'sqlite', 'sqlite3', 'mdb', 'accdb', 'parquet']);
export const SCRIPT_EXTS = new Set(['sh', 'bash', 'zsh', 'fish', 'ps1', 'psm1', 'bat', 'cmd']);
export const CONFIG_NAMES = new Set(['dockerfile', 'makefile', 'gnumakefile', 'justfile', 'procfile', 'rakefile', 'gemfile']);

/** Git 变更标记：文件显示字母，包含变更的文件夹显示圆点 */
export const GIT_MARK_LETTER: Record<GitChangeStatus, string> = {
  modified: 'M', added: 'A', deleted: 'D', renamed: 'R', untracked: 'U', conflicted: '!',
};
export const GIT_MARK_LABEL: Record<GitChangeStatus, string> = {
  modified: T('已修改'), added: T('已暂存新增'), deleted: T('已删除'), renamed: T('已重命名'), untracked: T('未跟踪'), conflicted: T('有冲突'),
};

export interface GitMarks {
  root: string;
  files: Map<string, GitChangeStatus>;
  dirs: Set<string>;
}

export function buildGitMarks(root: string, entries: Array<{ path: string; status: GitChangeStatus }>): GitMarks {
  const files = new Map<string, GitChangeStatus>();
  const dirs = new Set<string>();
  for (const entry of entries) {
    const rel = entry.path.replace(/\\/g, '/').replace(/\/$/, '');
    files.set(rel, entry.status);
    const parts = rel.split('/');
    for (let i = 1; i < parts.length; i++) dirs.add(parts.slice(0, i).join('/'));
  }
  return { root, files, dirs };
}

/** 按已展开的目录与筛选关键词，把缓存的目录内容展开为扁平的行列表（筛选时保留命中项的上级目录） */
export function buildFlatRows(dirs: ReadonlyMap<string, DirState>, expanded: ReadonlySet<string>, keyword: string): FlatRow[] {
  const buildRows = (
    relDir: string,
    depth: number,
    parentDimmed: boolean,
  ): { rows: FlatRow[]; hasMatch: boolean } => {
    const state = dirs.get(relDir);
    if (!state) return { rows: [], hasMatch: false };
    if (state.error) {
      return {
        rows: [{ kind: 'error', key: `err:${relDir}`, depth, message: state.error }],
        hasMatch: false,
      };
    }
    if (state.entries.length === 0) {
      if (!keyword && !state.loading) {
        return { rows: [{ kind: 'empty', key: `empty:${relDir}`, depth }], hasMatch: false };
      }
      return { rows: [], hasMatch: false };
    }

    const rows: FlatRow[] = [];
    let hasMatch = false;
    for (const entry of state.entries) {
      const selfMatch = !keyword
        || entry.name.toLowerCase().includes(keyword)
        || entry.relPath.toLowerCase().includes(keyword);
      // 只向真正的下级目录递归：异常的目录列表若把上级目录列为子项，也不会无限展开
      const isChildPath = relDir === '' || entry.relPath.startsWith(relDir + '/');
      const isExpanded = entry.isDir && isChildPath && expanded.has(entry.relPath);
      const entryDimmed = Boolean(parentDimmed || entry.dimmed);
      if (isExpanded) {
        const child = buildRows(entry.relPath, depth + 1, entryDimmed);
        if (!keyword || selfMatch || child.hasMatch) {
          if (selfMatch || child.hasMatch) hasMatch = true;
          rows.push({
            kind: 'entry',
            key: entry.relPath,
            entry,
            depth,
            isExpanded: true,
            isLoading: Boolean(dirs.get(entry.relPath)?.loading),
            parentPath: relDir,
            dimmed: entryDimmed,
          });
          rows.push(...child.rows);
        }
      } else if (selfMatch) {
        hasMatch = true;
        rows.push({
          kind: 'entry',
          key: entry.relPath,
          entry,
          depth,
          isExpanded: false,
          isLoading: false,
          parentPath: relDir,
          dimmed: entryDimmed,
        });
      }
    }

    if (state.truncated && !keyword) {
      rows.push({
        kind: 'truncated',
        key: `trunc:${relDir}`,
        depth,
        shown: state.entries.length,
        total: state.totalCount ?? state.entries.length,
      });
    }

    return { rows, hasMatch };
  };

  return buildRows('', 0, false).rows;
}

/** 目录树最大化时左侧文件栏的宽度：可拖动，默认 320，最大 500，且不超过工作区的 60%，给右侧预览留出空间 */
export const TREE_PANE_MIN_WIDTH = 240;
export const TREE_PANE_DEFAULT_WIDTH = 320;
export const TREE_PANE_MAX_WIDTH = 500;

export function clampTreePaneWidth(width: number, containerWidth: number): number {
  const max = Math.max(TREE_PANE_MIN_WIDTH, Math.min(TREE_PANE_MAX_WIDTH, Math.floor(containerWidth * 0.6)));
  return Math.max(TREE_PANE_MIN_WIDTH, Math.min(max, Math.round(width)));
}

/**
 * 目录树三栏视图中右侧 CLI 面板的宽度：可拖动，默认 420，最小 320，最大 720，且不超过主区域宽度的 45%。
 * 空间不够时上限优先：窄窗口下 45% 低于 320 时最小宽度让步，但不低于 240（与面板 CSS 的 max(240px, 45%) 一致）；
 * 传入 reserved（左栏目录树宽度 + 中栏最小宽度）时再保证中栏至少留出这部分空间。
 */
export const CLI_PANE_MIN_WIDTH = 320;
export const CLI_PANE_DEFAULT_WIDTH = 420;
export const CLI_PANE_MAX_WIDTH = 720;
export const CLI_PANE_FLOOR_WIDTH = 240;
/** 三栏视图中间文件预览区的最小宽度：调宽右侧 CLI 面板时不再挤占这部分 */
export const PREVIEW_PANE_MIN_WIDTH = 320;

export function clampCliPaneWidth(width: number, containerWidth: number, reserved = 0): number {
  if (!Number.isFinite(width)) return CLI_PANE_DEFAULT_WIDTH;
  const validContainer = Number.isFinite(containerWidth) && containerWidth > 0 ? containerWidth : 1200;
  const byRatio = Math.floor(validContainer * 0.45);
  const byRoom = Number.isFinite(reserved) && reserved > 0 ? Math.floor(validContainer - reserved) : Number.POSITIVE_INFINITY;
  const max = Math.max(CLI_PANE_FLOOR_WIDTH, Math.min(CLI_PANE_MAX_WIDTH, byRatio, byRoom));
  const min = Math.min(CLI_PANE_MIN_WIDTH, max);
  return Math.max(min, Math.min(max, Math.round(width)));
}

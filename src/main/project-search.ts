import fs from 'node:fs';
import path from 'node:path';
import { isPathInside, isSamePath, normalizePathKey, setBoundedMap } from './fs-utils';
import { DIMMED_DIR_NAMES } from './project-ignore';
import type { ProjectFileMatch, ProjectFileSearchResult } from '../shared/types';

/**
 * 项目内全局搜索文件与文件夹名（目录树「搜索整个项目」）：
 * 1. 广度优先遍历，完全跳过依赖与构建目录（node_modules、.git、dist 等），其他点开头的目录（如 .github）照常进入；
 * 2. 不跟随指向目录的符号链接，指向项目外的符号链接直接跳过；
 * 3. 关键词按空白拆分、忽略大小写，相对路径须包含全部关键词；
 * 4. 检查条目数与耗时都有上限，超出即停止并标记 truncated，保证大仓库也能在一两秒内返回。
 * 扫描（读磁盘）与过滤（按关键词匹配）分开：IPC 入口按目录缓存扫描出的清单，连续输入时只在内存里过滤，
 * 同一目录同时到达的多次查询共用一次扫描，不会因为每次按键都重扫整个项目。
 */
const DEFAULT_LIMIT = 200;
const DEFAULT_MAX_SCAN = 30_000;
const DEFAULT_TIME_BUDGET_MS = 1_500;
/** 扫描清单的缓存时长：足够覆盖一次连续输入，又能较快看到 CLI 新建的文件 */
const SCAN_CACHE_TTL_MS = 10_000;
const SCAN_CACHE_MAX_ROOTS = 2;

const naturalCollator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

interface ScanEntry extends ProjectFileMatch {
  relLower: string;
  nameLower: string;
  depth: number;
}

export interface ProjectScan {
  entries: ScanEntry[];
  /** 检查条目数或耗时达到上限，清单不完整 */
  truncated: boolean;
  scanned: number;
}

interface ScanOptions { maxScan?: number; timeBudgetMs?: number }

function rankOf(nameLower: string, query: string, firstKeyword: string): number {
  if (nameLower === query) return 0;
  if (nameLower.startsWith(firstKeyword)) return 1;
  if (nameLower.includes(firstKeyword)) return 2;
  return 3;
}

const errorResult = (error: string): ProjectFileSearchResult => ({ ok: false, matches: [], truncated: false, scanned: 0, error });
const emptyResult = (): ProjectFileSearchResult => ({ ok: true, matches: [], truncated: false, scanned: 0 });

async function resolveSearchRoot(rootPath: unknown): Promise<{ realRoot: string } | { error: string }> {
  const rawRoot = typeof rootPath === 'string' ? rootPath.trim() : '';
  if (!rawRoot) return { error: '目录不存在或无法访问' };
  try {
    const realRoot = await fs.promises.realpath(path.resolve(rawRoot));
    if (!(await fs.promises.stat(realRoot)).isDirectory()) return { error: '目标不是文件夹' };
    return { realRoot };
  } catch {
    return { error: '目录不存在或无法访问' };
  }
}

/** 列出项目内全部文件与文件夹（跳过依赖与构建目录），受条目数与耗时上限约束 */
export async function scanProjectEntries(realRoot: string, options: ScanOptions = {}): Promise<ProjectScan> {
  const maxScan = Math.max(1, Math.trunc(options.maxScan ?? DEFAULT_MAX_SCAN));
  const deadline = Date.now() + Math.max(1, options.timeBudgetMs ?? DEFAULT_TIME_BUDGET_MS);
  const entries: ScanEntry[] = [];
  const queue: string[] = [realRoot];
  let scanned = 0;
  let truncated = false;

  outer:
  for (let head = 0; head < queue.length; head++) {
    if (Date.now() > deadline) { truncated = true; break; }
    const dir = queue[head];
    let dirents: fs.Dirent[];
    try {
      dirents = await fs.promises.readdir(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const dirent of dirents) {
      if (scanned >= maxScan) { truncated = true; break outer; }
      scanned++;
      const full = path.join(dir, dirent.name);
      let isDir: boolean;
      if (dirent.isDirectory()) {
        if (DIMMED_DIR_NAMES.has(dirent.name.toLowerCase())) continue;
        isDir = true;
      } else if (dirent.isFile()) {
        isDir = false;
      } else if (dirent.isSymbolicLink()) {
        // 只接受指向项目内文件的符号链接；指向目录的不进入，避免循环与越界
        try {
          const real = await fs.promises.realpath(full);
          if (!isPathInside(realRoot, real) && !isSamePath(realRoot, real)) continue;
          if (!(await fs.promises.stat(real)).isFile()) continue;
        } catch {
          continue;
        }
        isDir = false;
      } else {
        continue;
      }

      const relPath = path.relative(realRoot, full).replace(/\\/g, '/');
      entries.push({
        name: dirent.name,
        relPath,
        fullPath: full,
        isDir,
        relLower: relPath.toLowerCase(),
        nameLower: dirent.name.toLowerCase(),
        depth: relPath.split('/').length,
      });
      if (isDir) queue.push(full);
    }
  }
  return { entries, truncated, scanned };
}

/** 在扫描清单里按关键词过滤并排序：完全同名 > 前缀 > 包含 > 仅路径命中，同档按层级浅、自然序 */
export function filterProjectEntries(scan: ProjectScan, query: string, limit = DEFAULT_LIMIT): ProjectFileSearchResult {
  const normalized = typeof query === 'string' ? query.trim().toLowerCase() : '';
  if (!normalized) return emptyResult();
  const keywords = normalized.split(/\s+/);
  const max = Math.max(1, Math.trunc(limit));
  const candidates = scan.entries
    .filter((entry) => keywords.every((keyword) => entry.relLower.includes(keyword)))
    .map((entry) => ({ entry, rank: rankOf(entry.nameLower, normalized, keywords[0]) }));
  candidates.sort((a, b) => a.rank - b.rank || a.entry.depth - b.entry.depth || naturalCollator.compare(a.entry.relPath, b.entry.relPath));
  const matches = candidates.slice(0, max).map(({ entry: { name, relPath, fullPath, isDir } }) => ({ name, relPath, fullPath, isDir }));
  return { ok: true, matches, truncated: scan.truncated || candidates.length > max, scanned: scan.scanned };
}

/** 单次搜索：每次都重新扫描（测试与一次性调用用；界面走带缓存的 createProjectSearch） */
export async function searchProjectFiles(
  rootPath: string,
  query: string,
  options: { limit?: number } & ScanOptions = {},
): Promise<ProjectFileSearchResult> {
  const root = await resolveSearchRoot(rootPath);
  if ('error' in root) return errorResult(root.error);
  if (typeof query !== 'string' || !query.trim()) return emptyResult();
  return filterProjectEntries(await scanProjectEntries(root.realRoot, options), query, options.limit);
}

/**
 * 带缓存的搜索：同一目录的扫描清单保留 ttlMs，期间的查询只在内存里过滤；
 * 正在扫描时到达的查询等待同一次扫描，不再并发重扫。最多缓存 SCAN_CACHE_MAX_ROOTS 个目录，过期即释放。
 */
export function createProjectSearch(options: { ttlMs?: number } & ScanOptions = {}) {
  const ttlMs = options.ttlMs ?? SCAN_CACHE_TTL_MS;
  const cache = new Map<string, { scan: Promise<ProjectScan>; expiresAt: number }>();
  return async (rootPath: string, query: string): Promise<ProjectFileSearchResult> => {
    const root = await resolveSearchRoot(rootPath);
    if ('error' in root) return errorResult(root.error);
    if (typeof query !== 'string' || !query.trim()) return emptyResult();
    const key = normalizePathKey(root.realRoot);
    const now = Date.now();
    let cached = cache.get(key);
    if (!cached || cached.expiresAt <= now) {
      const scan = scanProjectEntries(root.realRoot, options);
      const entry = { scan, expiresAt: Number.POSITIVE_INFINITY };
      cached = entry;
      setBoundedMap(cache, key, entry, SCAN_CACHE_MAX_ROOTS);
      // 扫描完成后才开始计时；到期后主动删除，抽屉关闭后不长期占用内存
      void scan.then(() => {
        entry.expiresAt = Date.now() + ttlMs;
        setTimeout(() => { if (cache.get(key) === entry) cache.delete(key); }, ttlMs).unref?.();
      }, () => { if (cache.get(key) === entry) cache.delete(key); });
    }
    return filterProjectEntries(await cached.scan, query);
  };
}

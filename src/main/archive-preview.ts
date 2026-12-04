import { spawn } from 'node:child_process';
import path from 'node:path';
import { setBoundedMap } from './fs-utils';
import { t } from './i18n';
import type { ArchiveEntry, ArchivePreview } from '../shared/types';
import { decodeName, legacyDecoder, readZipDirectory } from './zip-reader';

/**
 * 压缩包内容预览：只列目录，不解压。
 * - zip 系：直接解析文件末尾的中央目录（只读几十 KB 到几 MB），条目大小精确，兼容 UTF-8 与本机代码页文件名
 * - rar / 7z / tar 系：调用 Windows 自带的 tar.exe（libarchive）在后台流式列出，超过条目上限即结束进程，并有超时
 * 结果按「路径 + 大小 + 修改时间」缓存，重复打开或刷新不再重读。
 */

const ZIP_EXTS = new Set(['.zip', '.jar', '.apk', '.whl', '.nupkg', '.vsix', '.xpi', '.aar', '.epub']);
const TAR_ONLY_EXTS = new Set(['.tar']);
const LIBARCHIVE_EXTS = new Set(['.rar', '.7z', '.cab', '.iso', '.xar', '.lha', '.lzh']);
// 压缩的 tar 必须整包解压才能列出全部条目：超过此大小不列，避免长时间占用 CPU
const COMPRESSED_TAR = /\.(tar\.(gz|bz2|xz|zst|lz4|lzma)|tgz|tbz2?|txz|tzst)$/i;
const MAX_COMPRESSED_TAR_BYTES = 512 * 1024 * 1024;

export const MAX_ARCHIVE_ENTRIES = 20000;
const LIST_TIMEOUT_MS = 8000;
// 单行输出超过此长度视为异常（恶意或损坏的压缩包），立即结束进程，避免缓冲无限增长
const MAX_PENDING_LINE_BYTES = 1024 * 1024;
// 路径层级上限：异常深的路径会让目录树递归过深，超出部分合并为最后一段
const MAX_PATH_DEPTH = 64;

/** 规范化条目路径：统一斜杠、去掉开头的 ./ 与 /、去掉空段，并限制层级 */
export function normalizeEntryPath(raw: string): string {
  const parts = raw.replace(/\\/g, '/').split('/').filter((part) => part && part !== '.');
  if (parts.length > MAX_PATH_DEPTH) parts.splice(MAX_PATH_DEPTH - 1, parts.length, parts.slice(MAX_PATH_DEPTH - 1).join('_'));
  return parts.join('/');
}

export function archiveFormatOf(filePath: string): string | null {
  const lower = filePath.toLowerCase();
  if (COMPRESSED_TAR.test(lower)) return lower.match(COMPRESSED_TAR)![0].replace(/^\./, '');
  const ext = path.extname(lower);
  if (ZIP_EXTS.has(ext) || TAR_ONLY_EXTS.has(ext) || LIBARCHIVE_EXTS.has(ext)) return ext.slice(1);
  return null;
}

// ---------- zip：解析中央目录（共用 zip-reader） ----------

async function listZip(filePath: string): Promise<Omit<ArchivePreview, 'format'>> {
  const dir = await readZipDirectory(filePath, MAX_ARCHIVE_ENTRIES);
  const entries: ArchiveEntry[] = [];
  for (const entry of dir.entries) {
    const name = normalizeEntryPath(entry.name);
    if (name) entries.push({ path: name, isDir: entry.isDir, size: entry.isDir ? 0 : entry.size, compressedSize: entry.isDir ? 0 : entry.compressedSize, mtime: entry.mtime });
  }
  return { entries, total: dir.total, truncated: dir.parsed < dir.total, encrypted: dir.encrypted };
}

// ---------- rar / 7z / tar：tar.exe 流式列出 ----------

function tarExecutable(): string {
  return path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');
}

/** 解析 `tar -tv` 的一行：权限、链接数、属主、属组、大小、三段日期（月份随系统语言变化，按空白分段而不是按格式匹配）、路径 */
export function parseTarListLine(line: string): ArchiveEntry | null {
  const match = /^(\S{10})\s+\d+\s+\S+\s+\S+\s+(\d+)\s+\S+\s+\S+\s+\S+ (.+)$/.exec(line);
  if (!match) return null;
  const [, mode, size, rawPath] = match;
  const isDir = mode.startsWith('d');
  const clean = normalizeEntryPath(rawPath.replace(/ -> .*$/, ''));
  if (!clean) return null;
  return { path: clean, isDir, size: isDir ? 0 : Number(size) };
}

function listWithTar(filePath: string): Promise<Omit<ArchivePreview, 'format'>> {
  return new Promise((resolve, reject) => {
    void legacyDecoder().then((legacy) => {
      try {
      const child = spawn(tarExecutable(), ['-tvf', filePath], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
      const entries: ArchiveEntry[] = [];
      let pending: Buffer = Buffer.alloc(0);
      let stderr = '';
      let truncated = false;
      let settled = false;
      const finish = (error?: Error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (error && entries.length === 0) reject(error);
        else resolve({ entries, total: entries.length, truncated: truncated || Boolean(error), encrypted: false });
      };
      const timer = setTimeout(() => { truncated = true; child.kill(); finish(new Error(t('读取压缩包目录超时'))); }, LIST_TIMEOUT_MS);
      const takeLines = (final: boolean) => {
        let newline = pending.indexOf(10);
        while (newline >= 0) {
          const line = pending.subarray(0, newline);
          pending = pending.subarray(newline + 1);
          const text = decodeName(line, false, legacy).replace(/\r$/, '');
          const entry = parseTarListLine(text);
          if (entry) entries.push(entry);
          if (entries.length >= MAX_ARCHIVE_ENTRIES) {
            // 条目已够显示：结束进程，不再读取剩余部分
            truncated = true;
            child.kill();
            finish();
            return;
          }
          newline = pending.indexOf(10);
        }
        if (final && pending.length) {
          const entry = parseTarListLine(decodeName(pending, false, legacy).replace(/\r$/, ''));
          if (entry) entries.push(entry);
          pending = Buffer.alloc(0);
        }
      };
      child.stdout.on('data', (chunk: Buffer) => {
        if (settled) return;
        pending = pending.length ? Buffer.concat([pending, chunk]) : chunk;
        try { takeLines(false); } catch (error) { child.kill(); finish(error instanceof Error ? error : new Error(String(error))); return; }
        if (pending.length > MAX_PENDING_LINE_BYTES) { truncated = true; child.kill(); finish(new Error(t('无法读取压缩包目录'))); }
      });
      child.stderr.on('data', (chunk: Buffer) => { if (stderr.length < 4000) stderr += decodeName(chunk, false, legacy); });
      child.on('error', (error) => finish(error));
      child.on('close', (code) => {
        if (settled) return;
        try { takeLines(true); } catch { /* 末尾残行解析失败时忽略，已读到的条目照常返回 */ }
        if (code === 0 || entries.length > 0) finish();
        else finish(new Error(stderr.replace(/^tar(\.exe)?:\s*/i, '').trim().split(/\r?\n/)[0] || t('无法读取压缩包目录')));
      });
      } catch (error) {
        // spawn 同步抛错时同样只返回错误，不让异常逃出到主进程
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    }, reject);
  });
}

// ---------- 入口与缓存 ----------

const cache = new Map<string, Promise<ArchivePreview>>();

export async function listArchive(filePath: string, size: number, mtimeMs: number): Promise<ArchivePreview> {
  const format = archiveFormatOf(filePath);
  if (!format) return { format: '', entries: [], total: 0, truncated: false, encrypted: false, error: t('不支持的压缩格式') };
  const key = `${filePath}|${size}|${mtimeMs}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const task = (async (): Promise<ArchivePreview> => {
    try {
      if (COMPRESSED_TAR.test(filePath) && size > MAX_COMPRESSED_TAR_BYTES) {
        return { format, entries: [], total: 0, truncated: false, encrypted: false, error: t('压缩的 tar 包需要整体解压才能列出内容，超过 512 MB 不预览') };
      }
      const listed = ZIP_EXTS.has(path.extname(filePath).toLowerCase()) ? await listZip(filePath) : await listWithTar(filePath);
      return { format, ...listed };
    } catch (error) {
      cache.delete(key);
      return { format, entries: [], total: 0, truncated: false, encrypted: false, error: error instanceof Error ? error.message : String(error) };
    }
  })();
  setBoundedMap(cache, key, task, 16);
  return task;
}

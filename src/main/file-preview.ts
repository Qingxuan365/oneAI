import { app, ipcMain } from 'electron';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify, TextDecoder } from 'node:util';
import { isPathInside, isSamePath, normalizePathKey } from './fs-utils';
import type { FilePreviewChangeHunk, FilePreviewResult } from '../shared/types';
import { t } from './i18n';

export type { FilePreviewChangeHunk, FilePreviewResult };

const runGitFile = promisify(execFile);
const GIT_DIFF_OPTS = { windowsHide: true, timeout: 2500, maxBuffer: 2 * 1024 * 1024, encoding: 'utf8' as const };
const MAX_CHANGE_HUNKS = 200;
const MAX_HUNK_DELETED_LINES = 200;
const MAX_TOTAL_DELETED_LINES = 1000;

/** 解析 `git diff -U0` 的 hunk 头与被删除旧行，提取新文件中的修改/删除锚定范围（1-based）。 */
export function parseDiffChangeHunks(diffStdout: string, totalLines?: number): FilePreviewChangeHunk[] {
  const hunks: FilePreviewChangeHunk[] = [];
  let current: FilePreviewChangeHunk | null = null;
  let totalDeleted = 0;
  const clampLine = (line: number) => {
    const safe = Math.max(1, line);
    return totalLines && totalLines > 0 ? Math.min(totalLines, safe) : safe;
  };
  for (const rawLine of diffStdout.split(/\r?\n/)) {
    if (rawLine.startsWith('@@ ')) {
      const match = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/.exec(rawLine);
      if (!match) { current = null; continue; }
      if (hunks.length >= MAX_CHANGE_HUNKS) { current = null; break; }
      const newStart = Number(match[1]);
      const newCount = match[2] === undefined ? 1 : Number(match[2]);
      if (newCount === 0) {
        const anchor = clampLine(newStart);
        const insertBeforeLine = newStart <= 0 ? 1 : newStart + 1;
        current = { startLine: anchor, endLine: anchor, kind: 'delete', insertBeforeLine };
      } else {
        const startLine = clampLine(newStart);
        const endLine = clampLine(newStart + newCount - 1);
        current = { startLine, endLine: Math.max(startLine, endLine), kind: 'change', insertBeforeLine: startLine };
      }
      hunks.push(current);
      continue;
    }
    if (!current) continue;
    if (rawLine.startsWith('diff --git ') || rawLine.startsWith('--- ') || rawLine.startsWith('+++ ')) {
      current = null;
      continue;
    }
    if (rawLine.startsWith('-') && totalDeleted < MAX_TOTAL_DELETED_LINES) {
      if (!current.deletedLines) current.deletedLines = [];
      if (current.deletedLines.length < MAX_HUNK_DELETED_LINES) {
        current.deletedLines.push(rawLine.slice(1));
        totalDeleted++;
      }
    }
  }
  return hunks;
}

function findGitDirRoot(startDir: string): string | null {
  let current = path.resolve(startDir);
  while (true) {
    try {
      if (fs.existsSync(path.join(current, '.git'))) return current;
    } catch {
      return null;
    }
    const parent = path.dirname(current);
    if (parent === current) return null;
    current = parent;
  }
}

async function readPreviewFileChanges(targetPath: string, totalLines: number): Promise<FilePreviewChangeHunk[] | undefined> {
  const gitRoot = findGitDirRoot(path.dirname(targetPath));
  if (!gitRoot) return undefined;
  const relPath = path.relative(gitRoot, targetPath).replace(/\\/g, '/');
  if (!relPath || relPath.startsWith('../') || relPath === '..') return undefined;
  try {
    const { stdout } = await runGitFile('git', [
      '--no-optional-locks', '-C', gitRoot, '--no-pager', '--literal-pathspecs',
      'diff', '-U0', '--no-ext-diff', '--no-textconv', '--no-color', 'HEAD', '--', relPath,
    ], GIT_DIFF_OPTS);
    const hunks = parseDiffChangeHunks(stdout, totalLines);
    return hunks.length > 0 ? hunks : undefined;
  } catch {
    // 无 HEAD（首次提交前）时退回暂存区 diff，忽略非仓库或其他 Git 异常
    try {
      const { stdout } = await runGitFile('git', [
        '--no-optional-locks', '-C', gitRoot, '--no-pager', '--literal-pathspecs',
        'diff', '--cached', '-U0', '--no-ext-diff', '--no-textconv', '--no-color', '--', relPath,
      ], GIT_DIFF_OPTS);
      const hunks = parseDiffChangeHunks(stdout, totalLines);
      return hunks.length > 0 ? hunks : undefined;
    } catch {
      return undefined;
    }
  }
}

const MAX_TEXT_BYTES = 1024 * 1024;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const IMAGE_MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.bmp': 'image/bmp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

/** 用户亲手拖进或粘贴进终端的图片：本次运行内允许预览（只记图片的真实路径归一化键，不开放其所在目录） */
const allowedImages = new Set<string>();

export function isImageExtension(filePath: string): boolean {
  return Boolean(IMAGE_MIME[path.extname(filePath).toLowerCase()]);
}

export async function allowPreviewFilePaths(paths: unknown): Promise<boolean> {
  await Promise.all((Array.isArray(paths) ? paths.slice(0, 50) : []).map(async (item) => {
    try {
      const real = await fs.promises.realpath(path.resolve(String(item)));
      if ((await fs.promises.stat(real)).isFile() && isImageExtension(real)) {
        allowedImages.add(normalizePathKey(real));
      }
    } catch { /* 不存在或无权限的路径忽略 */ }
  }));
  return true;
}

async function safeRealpath(target: string): Promise<string | null> {
  try { return await fs.promises.realpath(target); } catch { return null; }
}

function isInsideOrSame(root: string, target: string): boolean {
  return isSamePath(root, target) || isPathInside(root, target);
}

async function resolveWithRoots(
  root: string | null,
  pasteDir: string | null,
  candidate: string,
): Promise<string | null> {
  if (!root) return null;
  try {
    const target = await fs.promises.realpath(path.resolve(root, String(candidate || '')));
    const stat = await fs.promises.stat(target);
    if (!stat.isFile()) return null;
    if (isInsideOrSame(root, target)) return target;
    if (allowedImages.has(normalizePathKey(target))) return target;
    return pasteDir && isInsideOrSame(pasteDir, target) && isImageExtension(target) ? target : null;
  } catch {
    return null;
  }
}

/**
 * 把候选路径解析为 cwd 内真实存在的文件；越界、不存在或不是文件时返回 null。
 * 例外：OneAI 自己写入的粘贴截图目录（%TEMP%/OneAI_Images）里的图片，或用户拖入 / 粘贴的图片文件也允许预览，其他位置一律拒绝。
 */
export async function resolveInside(cwd: string, candidate: string): Promise<string | null> {
  const [root, pasteDir] = await Promise.all([
    safeRealpath(path.resolve(String(cwd || ''))),
    safeRealpath(path.join(app.getPath('temp'), 'OneAI_Images')),
  ]);
  return resolveWithRoots(root, pasteDir, candidate);
}

export async function readPreview(cwd: string, candidate: string): Promise<FilePreviewResult> {
  const target = await resolveInside(cwd, candidate);
  if (!target) return { kind: 'error', path: String(candidate), message: t('文件不存在，或不在当前任务工作目录内') };
  try {
    const { size } = await fs.promises.stat(target);
    const mime = IMAGE_MIME[path.extname(target).toLowerCase()];
    if (mime) {
      if (size > MAX_IMAGE_BYTES) return { kind: 'too-large', path: target, size };
      const bytes = await fs.promises.readFile(target);
      return { kind: 'image', path: target, size, dataUrl: `data:${mime};base64,${bytes.toString('base64')}` };
    }
    if (size > MAX_TEXT_BYTES) return { kind: 'too-large', path: target, size };
    const buffer = await fs.promises.readFile(target);
    if (buffer.subarray(0, 8192).includes(0)) return { kind: 'binary', path: target, size };
    const content = buffer.toString('utf8');
    const totalLines = content.length === 0 ? 1 : content.replace(/\r\n?/g, '\n').split('\n').length;
    const changes = await readPreviewFileChanges(target, totalLines);
    return { kind: 'text', path: target, size, content, ...(changes ? { changes } : {}) };
  } catch (error) {
    return { kind: 'error', path: target, message: error instanceof Error ? error.message : String(error) };
  }
}

// Serialize saves so two editor requests cannot both pass the original-content check.
let saveQueue: Promise<unknown> = Promise.resolve();
export function savePreview(cwd: string, candidate: string, content: string, original: string): Promise<{ ok: boolean; message?: string }> {
  const operation = saveQueue.then(async () => {
    try {
      if (typeof content !== 'string' || typeof original !== 'string' || Buffer.byteLength(content) > MAX_TEXT_BYTES) throw new Error(t('文件过大或内容无效，无法保存'));
      const root = await fs.promises.realpath(cwd);
      const target = await fs.promises.realpath(path.resolve(root, candidate));
      if (!isPathInside(root, target) || !/\.(md|markdown|txt)$/i.test(target)) throw new Error(t('仅支持编辑工作目录内的 Markdown 和 TXT 文件'));
      const handle = await fs.promises.open(target, 'r+');
      try {
        const stat = await handle.stat();
        if (!stat.isFile() || stat.size > MAX_TEXT_BYTES) throw new Error(t('文件过大或内容无效，无法保存'));
        const bytes = await handle.readFile();
        // Fatal decoding prevents silently damaging legacy-encoded text. Preserve BOM as content.
        const current = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
        if (current.includes('\0')) throw new Error(t('文件过大或内容无效，无法保存'));
        if (current !== original) throw new Error(t('文件已被外部修改，请保留编辑内容并重新读取文件'));
        const next = Buffer.from(content, 'utf8');
        let offset = 0;
        while (offset < next.length) {
          const { bytesWritten } = await handle.write(next, offset, next.length - offset, offset);
          if (!bytesWritten) throw new Error(t('保存失败'));
          offset += bytesWritten;
        }
        await handle.truncate(next.length);
        await handle.sync();
        return { ok: true };
      } finally { await handle.close(); }
    } catch (error) { return { ok: false, message: error instanceof Error ? error.message : String(error) }; }
  });
  saveQueue = operation.catch(() => {});
  return operation;
}

export function setupFilePreview() {
  ipcMain.handle('preview:resolve', async (_event, cwd: string, candidates: unknown) => {
    const list = Array.isArray(candidates) ? candidates.slice(0, 20) : [];
    if (list.length === 0) return [];
    const [root, pasteDir] = await Promise.all([
      safeRealpath(path.resolve(String(cwd || ''))),
      safeRealpath(path.join(app.getPath('temp'), 'OneAI_Images')),
    ]);
    return Promise.all(list.map((item) => resolveWithRoots(root, pasteDir, String(item))));
  });
  ipcMain.handle('preview:allow-dropped', (_event, paths: unknown) => allowPreviewFilePaths(paths));
  ipcMain.handle('preview:read', (_event, cwd: string, filePath: string) => readPreview(cwd, filePath));
  ipcMain.handle('preview:save', (_event, cwd: string, filePath: string, content: string, original: string) => savePreview(cwd, filePath, content, original));
}

import { app, ipcMain, shell } from 'electron';
import { execFile } from './exec-worker';
import fs from 'node:fs';
import path from 'node:path';
import { isUtf8 } from 'node:buffer';
import { randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import { isPathInside, isSamePath, normalizePathKey, setBoundedMap } from './fs-utils';
import { MAX_PREVIEW_EDIT_BYTES, type FilePreviewChangeHunk, type FilePreviewResult, type SavePreviewResult } from '../shared/types';
import { scanProjectEntries } from './project-search';
import { t } from './i18n';
import { grantMediaPreview, mediaKindOf } from './media-preview';
import { archiveFormatOf, listArchive } from './archive-preview';
import { grantHtmlPreview, isHtmlFile } from './html-preview';
import { DECK_IMAGE_PREFIXES, DOCX_IMAGE_PREFIXES, MAX_DECK_FILE_BYTES, MAX_WORKBOOK_FILE_BYTES, officeKindOf, previewDeck, previewWorkbook, readDeckImage, WORKBOOK_IMAGE_PREFIXES } from './office-preview';
import { MAX_DOCUMENT_FILE_BYTES, previewDocument } from './docx-preview';
import { externalAppKindOf } from '../shared/external-apps';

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

// 编辑与保存仍限 1 MB；任何文本文件的只读预览放宽到 10 MB（日志、数据、打包产物常超过 1 MB），超过 1 MB 时渲染进程跳过语法高亮；图片预览上限 20 MB
export const MAX_PREVIEW_TEXT_BYTES = 10 * 1024 * 1024;
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
// PDF 交给内置的 PDF 查看器按需读取，这里只限制极端大小
export const MAX_PDF_BYTES = 300 * 1024 * 1024;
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

function isBinaryExtension(filePath: string): boolean {
  return /\.(exe|dll|sys|msi|lnk|node|wasm|bin)$/i.test(filePath);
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

/** Markdown 渲染时用来解析相对路径的图片与链接 */
export function isMarkdownFile(filePath: string): boolean {
  return /\.(md|markdown)$/i.test(filePath);
}

async function statInside(cwd: string, candidate: string): Promise<{ target: string; size: number; mtimeMs: number } | null> {
  const target = await resolveInside(cwd, candidate);
  if (!target) return null;
  try {
    const { size, mtimeMs } = await fs.promises.stat(target);
    return { target, size, mtimeMs };
  } catch {
    return null;
  }
}

/** 用系统默认程序打开预览中的文件：只接受工作目录内、在数据文件清单里的类型，不会运行程序或脚本 */
export async function openPreviewExternally(cwd: string, candidate: string): Promise<boolean> {
  const file = await statInside(cwd, candidate);
  if (!file || !externalAppKindOf(file.target)) return false;
  return (await shell.openPath(file.target)) === '';
}

/** 为终端悬浮缩略图与灯箱授权只读流式图片地址，避免把整张大图编码成 base64 传过 IPC */
export async function grantImagePreview(cwd: string, candidate: string): Promise<{ path: string; url: string } | null> {
  const file = await statInside(cwd, candidate);
  if (!file || file.size > MAX_IMAGE_BYTES) return null;
  const mime = IMAGE_MIME[path.extname(file.target).toLowerCase()];
  if (!mime) return null;
  return { path: file.target, url: grantMediaPreview(file.target, mime) };
}

/** gitChanges 为 false 时不计算 Git 修改标记（如视频旁的字幕只取内容，省掉一次 git 子进程） */
export async function readPreview(cwd: string, candidate: string, gitChanges = true): Promise<FilePreviewResult> {
  const target = await resolveInside(cwd, candidate);
  if (!target) return { kind: 'error', path: String(candidate), message: t('文件不存在，或不在当前任务工作目录内') };
  try {
    const { size, mtimeMs } = await fs.promises.stat(target);
    const mime = IMAGE_MIME[path.extname(target).toLowerCase()];
    if (mime) {
      if (size > MAX_IMAGE_BYTES) return { kind: 'too-large', path: target, size, limit: MAX_IMAGE_BYTES };
      const bytes = await fs.promises.readFile(target);
      return { kind: 'image', path: target, size, dataUrl: `data:${mime};base64,${bytes.toString('base64')}` };
    }
    const office = officeKindOf(target);
    if (office === 'workbook') {
      if (size > MAX_WORKBOOK_FILE_BYTES) return { kind: 'too-large', path: target, size, limit: MAX_WORKBOOK_FILE_BYTES };
      return { kind: 'sheet', path: target, size, workbook: await previewWorkbook(target, size, mtimeMs) };
    }
    if (office === 'deck') {
      if (size > MAX_DECK_FILE_BYTES) return { kind: 'too-large', path: target, size, limit: MAX_DECK_FILE_BYTES };
      return { kind: 'slides', path: target, size, deck: await previewDeck(target, size, mtimeMs) };
    }
    if (office === 'document') {
      if (size > MAX_DOCUMENT_FILE_BYTES) return { kind: 'too-large', path: target, size, limit: MAX_DOCUMENT_FILE_BYTES };
      return { kind: 'document', path: target, size, document: await previewDocument(target, size, mtimeMs) };
    }
    if (office === 'legacy-workbook') return { kind: 'binary', path: target, size, message: t('旧版 Excel 文件（.xls）不支持预览，可在 Excel 或 WPS 中另存为 .xlsx 后再预览。') };
    if (office === 'legacy-deck') return { kind: 'binary', path: target, size, message: t('旧版 PowerPoint 文件（.ppt）不支持预览，可在 PowerPoint 或 WPS 中另存为 .pptx 后再预览。') };
    if (office === 'legacy-document') return { kind: 'binary', path: target, size, message: t('旧版 Word 文件（.doc）不支持预览，可在 Word 或 WPS 中另存为 .docx 后再预览。') };
    if (path.extname(target).toLowerCase() === '.pdf') {
      if (size > MAX_PDF_BYTES) return { kind: 'too-large', path: target, size, limit: MAX_PDF_BYTES };
      return { kind: 'pdf', path: target, size, url: grantMediaPreview(target, 'application/pdf') };
    }
    if (archiveFormatOf(target)) return { kind: 'archive', path: target, size, archive: await listArchive(target, size, mtimeMs) };
    const media = mediaKindOf(target);
    if (media) return { kind: media.kind, path: target, size, mime: media.mime, url: grantMediaPreview(target, media.mime) };
    if (size > MAX_PREVIEW_TEXT_BYTES) return { kind: 'too-large', path: target, size, limit: MAX_PREVIEW_TEXT_BYTES };
    const buffer = await fs.promises.readFile(target);
    if (isBinaryExtension(target) || buffer.includes(0)) return { kind: 'binary', path: target, size };
    const content = buffer.toString('utf8');
    const readOnly = buffer.length > MAX_PREVIEW_EDIT_BYTES || !isUtf8(buffer);
    const totalLines = content.length === 0 ? 1 : content.replace(/\r\n?/g, '\n').split('\n').length;
    const changes = gitChanges ? await readPreviewFileChanges(target, totalLines) : undefined;
    // HTML 额外提供沙箱页面地址：只开放任务工作目录，渲染进程可切换「页面 / 源码」
    const root = isHtmlFile(target) || isMarkdownFile(target) ? await safeRealpath(path.resolve(String(cwd || ''))) : null;
    const pageUrl = root ? grantHtmlPreview(root, target) : null;
    return { kind: 'text', path: target, size, content, ...(readOnly ? { readOnly: true } : {}), ...(changes ? { changes } : {}), ...(pageUrl ? { pageUrl } : {}) };
  } catch (error) {
    return { kind: 'error', path: target, message: error instanceof Error ? error.message : String(error) };
  }
}

// Serialize saves so two editor requests cannot both pass the original-content check.
let saveQueue: Promise<unknown> = Promise.resolve();
export function savePreview(cwd: string, candidate: string, content: string, original: string): Promise<SavePreviewResult> {
  const operation = saveQueue.then(async () => {
    let temp: string | undefined;
    try {
      if (typeof content !== 'string' || typeof original !== 'string' || Buffer.byteLength(content) > MAX_PREVIEW_EDIT_BYTES || content.includes('\0')) {
        throw new Error(t('文件过大或内容无效，无法保存'));
      }
      const next = Buffer.from(content, 'utf8');
      if (next.toString('utf8') !== content) throw new Error(t('文件过大或内容无效，无法保存'));
      const root = await fs.promises.realpath(cwd);
      const target = await fs.promises.realpath(path.resolve(root, candidate));
      if (!isPathInside(root, target) || isImageExtension(target) || isBinaryExtension(target) || officeKindOf(target)
        || /\.pdf$/i.test(target) || archiveFormatOf(target) || mediaKindOf(target)) {
        throw new Error(t('仅支持编辑工作目录内的 UTF-8 文本文件'));
      }
      const stat = await fs.promises.stat(target);
      if (!stat.isFile() || stat.size > MAX_PREVIEW_EDIT_BYTES) throw new Error(t('文件过大或内容无效，无法保存'));
      await fs.promises.access(target, fs.constants.W_OK);
      const conflict = () => ({ ok: false, conflict: true as const, message: t('文件已被外部修改，请保留编辑内容并重新读取文件') });
      const expected = Buffer.from(original, 'utf8');
      const bytes = await fs.promises.readFile(target);
      if (bytes.length > MAX_PREVIEW_EDIT_BYTES || bytes.includes(0) || !isUtf8(bytes)) throw new Error(t('文件过大或内容无效，无法保存'));
      if (!bytes.equals(expected) || expected.toString('utf8') !== original) return conflict();

      const candidateTemp = path.join(path.dirname(target), `.oneai-preview-${randomUUID()}.tmp`);
      const handle = await fs.promises.open(candidateTemp, 'wx', stat.mode & 0o777);
      temp = candidateTemp;
      try {
        await handle.writeFile(next);
        if (process.platform !== 'win32') await handle.chmod(stat.mode & 0o777);
        await handle.sync();
      } finally { await handle.close(); }
      const currentPath = await safeRealpath(path.resolve(root, candidate));
      if (!currentPath || !isSamePath(currentPath, target)) return conflict();
      const current = await fs.promises.stat(target);
      if (!current.isFile() || current.ino !== stat.ino || current.dev !== stat.dev || current.size !== expected.length
        || !(await fs.promises.readFile(target)).equals(expected)) return conflict();
      await fs.promises.rename(temp, target);
      temp = undefined;
      return { ok: true };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : String(error) };
    } finally {
      if (temp) await fs.promises.unlink(temp).catch(() => {});
    }
  });
  saveQueue = operation.catch(() => {});
  return operation;
}

const BARE_INDEX_TTL_MS = 10_000;
const BARE_INDEX_MAX_ROOTS = 2;
const bareNameIndexCache = new Map<string, { index: Promise<Map<string, string | null>>; expiresAt: number }>();

function isBareFilename(candidate: string): boolean {
  return Boolean(candidate) && candidate !== '.' && candidate !== '..' && !/[\\/:]/.test(candidate);
}

async function getBareNameIndex(realRoot: string): Promise<Map<string, string | null>> {
  const key = normalizePathKey(realRoot);
  const now = Date.now();
  let cached = bareNameIndexCache.get(key);
  if (!cached || cached.expiresAt <= now) {
    const index = scanProjectEntries(realRoot).then((scan) => {
      const map = new Map<string, string | null>();
      for (const entry of scan.entries) {
        if (entry.isDir) continue;
        const nameKey = entry.name.toLowerCase();
        if (!map.has(nameKey)) map.set(nameKey, entry.fullPath);
        else map.set(nameKey, null);
      }
      return map;
    });
    const entry = { index, expiresAt: Number.POSITIVE_INFINITY };
    cached = entry;
    setBoundedMap(bareNameIndexCache, key, entry, BARE_INDEX_MAX_ROOTS);
    void index.then(() => {
      entry.expiresAt = Date.now() + BARE_INDEX_TTL_MS;
      setTimeout(() => { if (bareNameIndexCache.get(key) === entry) bareNameIndexCache.delete(key); }, BARE_INDEX_TTL_MS).unref?.();
    }, () => {
      if (bareNameIndexCache.get(key) === entry) bareNameIndexCache.delete(key);
    });
  }
  return cached.index;
}

/** 批量解析终端中的候选路径：先按真实路径解析，未命中且为裸文件名时若项目内唯一同名则自动匹配 */
export async function resolvePreviewCandidates(cwd: string, candidates: string[]): Promise<Array<string | null>> {
  const list = candidates.slice(0, 20);
  if (list.length === 0) return [];
  const [root, pasteDir] = await Promise.all([
    safeRealpath(path.resolve(String(cwd || ''))),
    safeRealpath(path.join(app.getPath('temp'), 'OneAI_Images')),
  ]);
  const direct = await Promise.all(list.map((item) => resolveWithRoots(root, pasteDir, String(item))));
  if (!root) return direct;
  const needBare = direct.some((hit, idx) => hit === null && isBareFilename(String(list[idx] || '')));
  if (!needBare) return direct;
  const bareIndex = await getBareNameIndex(root).catch(() => null);
  if (!bareIndex) return direct;
  return direct.map((hit, idx) => {
    if (hit !== null) return hit;
    const raw = String(list[idx] || '');
    if (!isBareFilename(raw)) return null;
    return bareIndex.get(raw.toLowerCase()) ?? null;
  });
}

export function setupFilePreview() {
  ipcMain.handle('preview:resolve', async (_event, cwd: string, candidates: unknown) => {
    const list = Array.isArray(candidates) ? candidates.map((item) => String(item ?? '')) : [];
    return resolvePreviewCandidates(cwd, list);
  });
  ipcMain.handle('preview:allow-dropped', (_event, paths: unknown) => allowPreviewFilePaths(paths));
  ipcMain.handle('preview:grant-image', (_event, cwd: string, filePath: string) => grantImagePreview(cwd, filePath));
  ipcMain.handle('preview:read', (_event, cwd: string, filePath: string, options?: { gitChanges?: boolean }) =>
    readPreview(cwd, filePath, options?.gitChanges !== false));
  ipcMain.handle('preview:sheet', async (_event, cwd: string, filePath: string, index: number) => {
    const file = await statInside(cwd, filePath);
    if (!file || officeKindOf(file.target) !== 'workbook' || file.size > MAX_WORKBOOK_FILE_BYTES) return null;
    return previewWorkbook(file.target, file.size, file.mtimeMs, Number(index) || 0);
  });
  ipcMain.handle('preview:deck-image', async (_event, cwd: string, filePath: string, entry: string) => {
    const file = await statInside(cwd, filePath);
    if (!file) return null;
    const kind = officeKindOf(file.target);
    if (kind === 'deck' && file.size <= MAX_DECK_FILE_BYTES) {
      return readDeckImage(file.target, file.size, file.mtimeMs, String(entry || ''), DECK_IMAGE_PREFIXES);
    }
    if (kind === 'document' && file.size <= MAX_DOCUMENT_FILE_BYTES) {
      return readDeckImage(file.target, file.size, file.mtimeMs, String(entry || ''), DOCX_IMAGE_PREFIXES);
    }
    if (kind === 'workbook' && file.size <= MAX_WORKBOOK_FILE_BYTES) {
      return readDeckImage(file.target, file.size, file.mtimeMs, String(entry || ''), WORKBOOK_IMAGE_PREFIXES);
    }
    return null;
  });
  ipcMain.handle('preview:open-default', (_event, cwd: string, filePath: string) => openPreviewExternally(cwd, filePath));
  ipcMain.handle('preview:save', (_event, cwd: string, filePath: string, content: string, original: string) => savePreview(cwd, filePath, content, original));
}

import { clipboard, dialog, ipcMain, type BrowserWindow } from 'electron';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { isRichMarkdownTheme, MAX_RICH_MARKDOWN_BYTES, renderRichMarkdown, type RichExportOptions } from '../shared/richCopy';
import { isPathInside } from './fs-utils';
import { t } from './i18n';

const MAX_INLINE_IMAGE_BYTES = 2 * 1024 * 1024;
const MAX_TOTAL_INLINE_IMAGE_BYTES = 8 * 1024 * 1024;

const IMAGE_MIMES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
};

const valid = (input: unknown): input is string => typeof input === 'string' && !!input.trim() && Buffer.byteLength(input) <= MAX_RICH_MARKDOWN_BYTES;

function parseExportOptions(raw: unknown): RichExportOptions {
  if (!raw || typeof raw !== 'object') return {};
  const { theme, cwd, filePath, style } = raw as RichExportOptions;
  return {
    style,
    ...(isRichMarkdownTheme(theme) ? { theme } : {}),
    ...(typeof cwd === 'string' && path.isAbsolute(cwd) ? { cwd } : {}),
    ...(typeof filePath === 'string' && filePath.trim() ? { filePath: filePath.trim() } : {}),
  };
}

/**
 * 构建项目目录边界内的本地安全位图解析器（仅放行 png / jpeg / gif / webp，不内联 svg 以杜绝脚本风险）。
 * 单张上限 2 MiB，整篇累计上限 8 MiB；越界、过大或不存在时返回 null（退化为纯文本占位）。
 */
export function buildLocalImageResolver(cwd?: string, filePath?: string): ((href: string) => string | null) | undefined {
  if (!cwd || !path.isAbsolute(cwd)) return undefined;
  let realRoot: string;
  try {
    realRoot = fs.realpathSync(cwd);
  } catch {
    return undefined;
  }
  let baseDir = realRoot;
  if (filePath) {
    try {
      const candidateFile = path.isAbsolute(filePath) ? filePath : path.resolve(realRoot, filePath);
      const realParent = fs.realpathSync(path.dirname(candidateFile));
      if (realParent === realRoot || isPathInside(realRoot, realParent)) {
        baseDir = realParent;
      }
    } catch {
      // 回退为项目根目录
    }
  }

  let totalBytes = 0;
  const cache = new Map<string, string | null>();
  return (rawHref: string): string | null => {
    const cleanHref = rawHref.trim().split(/[?#]/)[0];
    if (!cleanHref || /^[a-z][a-z0-9+.-]*:/i.test(cleanHref) || cleanHref.startsWith('//')) return null;
    let decoded = cleanHref;
    try { decoded = decodeURIComponent(cleanHref); } catch { /* 保留原串 */ }
    if (cache.has(decoded)) return cache.get(decoded) ?? null;

    const ext = path.extname(decoded).toLowerCase();
    const mime = IMAGE_MIMES[ext];
    if (!mime) {
      cache.set(decoded, null);
      return null;
    }

    const candidates = [path.resolve(baseDir, decoded)];
    if (baseDir !== realRoot) candidates.push(path.resolve(realRoot, decoded));

    for (const candidate of candidates) {
      try {
        const realImg = fs.realpathSync(candidate);
        if (!isPathInside(realRoot, realImg)) continue;
        const stat = fs.statSync(realImg);
        if (!stat.isFile() || stat.size <= 0 || stat.size > MAX_INLINE_IMAGE_BYTES) continue;
        if (totalBytes + stat.size > MAX_TOTAL_INLINE_IMAGE_BYTES) {
          cache.set(decoded, null);
          return null;
        }
        const buf = fs.readFileSync(realImg);
        totalBytes += buf.byteLength;
        const dataUrl = `data:${mime};base64,${buf.toString('base64')}`;
        cache.set(decoded, dataUrl);
        return dataUrl;
      } catch {
        continue;
      }
    }
    cache.set(decoded, null);
    return null;
  };
}

export function renderRichExport(source: string, rawOptions?: unknown): { html: string; document: string } {
  const opts = parseExportOptions(rawOptions);
  return renderRichMarkdown(source, {
    theme: opts.theme,
    style: opts.style,
    resolveImage: buildLocalImageResolver(opts.cwd, opts.filePath),
  });
}

export function setupWritingExport(getWindow: () => BrowserWindow | null): void {
  ipcMain.handle('writing:phone', (_event, source: unknown, options?: unknown) => {
    if (!valid(source)) return null;
    try { return renderRichExport(source, options).document; } catch { return null; }
  });
  ipcMain.handle('writing:copy-rich', (_event, source: unknown, options?: unknown) => {
    if (!valid(source)) return false;
    try {
      clipboard.write({ text: source, html: renderRichExport(source, options).html });
      return true;
    } catch { return false; }
  });
  ipcMain.handle('writing:export-html', async (_event, source: unknown, name: unknown, options?: unknown) => {
    if (!valid(source)) return { ok: false };
    try {
      const window = getWindow();
      if (!window) return { ok: false };
      const filename = typeof name === 'string' ? name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/\.(md|markdown)$/i, '').slice(0, 100) : '';
      const result = await dialog.showSaveDialog(window, {
        title: t('导出 HTML 文件'), defaultPath: `${filename || 'article'}.html`,
        filters: [{ name: 'HTML', extensions: ['html'] }],
      });
      if (result.canceled || !result.filePath) return { ok: false, canceled: true };
      await fsp.writeFile(result.filePath, renderRichExport(source, options).document, 'utf8');
      return { ok: true };
    } catch { return { ok: false }; }
  });
}

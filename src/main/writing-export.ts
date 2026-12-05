import { clipboard, dialog, ipcMain, type BrowserWindow } from 'electron';
import fs from 'node:fs/promises';
import { MAX_RICH_MARKDOWN_BYTES, renderRichMarkdown } from '../shared/richCopy';
import { t } from './i18n';

const valid = (input: unknown): input is string => typeof input === 'string' && !!input.trim() && Buffer.byteLength(input) <= MAX_RICH_MARKDOWN_BYTES;

export function setupWritingExport(getWindow: () => BrowserWindow | null): void {
  ipcMain.handle('writing:copy-rich', (_event, source: unknown) => {
    if (!valid(source)) return false;
    try {
      clipboard.write({ text: source, html: renderRichMarkdown(source).html });
      return true;
    } catch { return false; }
  });
  ipcMain.handle('writing:export-html', async (_event, source: unknown, name: unknown) => {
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
      await fs.writeFile(result.filePath, renderRichMarkdown(source).document, 'utf8');
      return { ok: true };
    } catch { return { ok: false }; }
  });
}

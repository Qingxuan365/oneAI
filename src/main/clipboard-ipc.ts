import { app, clipboard, ipcMain } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import { allowPreviewFilePaths, isImageExtension } from './file-preview';
import { quoteTerminalPath } from '../shared/paths';
import { encodeBgraToPng } from './png-encode';

export const pastedImagesDir = () => path.join(app.getPath('temp'), 'OneAI_Images');

/** 剪贴板 IPC：粘贴（文本、复制的文件转路径、位图存盘转路径）与写入纯文本 */
export function setupClipboard(): void {
  let pasteSeq = 0;
  ipcMain.handle('clipboard:read-paste-content', async () => {
    try {
      // 1. 优先读取纯文本（保留纯空格、缩进或换行文本，不再用 trim() 丢弃）
      const text = clipboard.readText();
      if (text && text.length > 0) {
        return { type: 'text', content: text };
      }

      // 2. 复制的是文件（资源管理器、微信等常以文件形式放图片）：readText / readImage 都为空，
      //    改读 FileNameW 拿到路径，与拖拽文件的行为一致；若是图片则同步登记至预览白名单
      const fileNameW = clipboard.readBuffer('FileNameW');
      if (fileNameW.length > 0) {
        const filePath = fileNameW.toString('utf16le').replace(/\0+$/, '');
        if (filePath) {
          try {
            await fs.promises.access(filePath);
            const isImage = isImageExtension(filePath);
            if (isImage) {
              await allowPreviewFilePaths([filePath]);
            }
            return { type: 'file-path', content: quoteTerminalPath(filePath), filePath, isImage };
          } catch {}
        }
      }

      // 3. 检查剪贴板是否含有位图（如截图、复制的图像）
      // 先看格式再读取，纯文本粘贴不碰位图；PNG 编码放到 worker，主线程只取原始像素（BGRA）
      const img = clipboard.availableFormats().some((format) => format.startsWith('image/')) ? clipboard.readImage() : null;
      if (img && !img.isEmpty()) {
        const { width, height } = img.getSize();
        const pngBuffer = await encodeBgraToPng(img.toBitmap(), width, height).catch(() => img.toPNG());
        const tempDir = pastedImagesDir();
        await fs.promises.mkdir(tempDir, { recursive: true });
        pasteSeq = (pasteSeq + 1) % 10000;
        const filename = pasteSeq === 1 ? `paste_${Date.now()}.png` : `paste_${Date.now()}_${pasteSeq}.png`;
        const fullPath = path.join(tempDir, filename);
        await fs.promises.writeFile(fullPath, pngBuffer);
        return { type: 'image-path', content: quoteTerminalPath(fullPath), filePath: fullPath, isImage: true };
      }
    } catch (e) {
      console.error('[OneAI] Error reading clipboard paste content:', e);
    }
    return { type: 'none', content: '' };
  });

  // 写入系统剪贴板纯文本
  ipcMain.handle('clipboard:write-text', async (_event, text: string) => {
    try {
      if (typeof text === 'string') {
        clipboard.writeText(text);
        return true;
      }
    } catch (e) {
      console.error('[OneAI] Error writing text to clipboard:', e);
    }
    return false;
  });
}

/** 粘贴截图时存入临时目录的 paste_<时间戳>.png 只在粘贴当下有用：启动时删掉 7 天前的，只动这个命名格式的文件 */
export async function cleanupPastedImages(): Promise<void> {
  const dir = pastedImagesDir();
  const cutoff = Date.now() - 7 * 24 * 3600_000;
  let names: string[];
  try { names = await fs.promises.readdir(dir); } catch { return; }
  for (const name of names) {
    if (!/^paste_\d+(?:_\d+)?\.png$/.test(name)) continue;
    const file = path.join(dir, name);
    try {
      if ((await fs.promises.stat(file)).mtimeMs < cutoff) await fs.promises.unlink(file);
    } catch { /* 文件正被占用或已删除时跳过 */ }
  }
}

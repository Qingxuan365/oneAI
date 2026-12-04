import { app, BrowserWindow, clipboard, dialog, ipcMain, nativeImage, type IpcMainInvokeEvent, type NativeImage } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { pastedImagesDir } from './clipboard-ipc';
import { allowPreviewFilePaths } from './file-preview';
import { encodeBgraToPng } from './png-encode';
import { LongScreenshotStitcher, type BgraFrame, type StitchStatus } from './screenshot-stitch';
import { t } from './i18n';

/**
 * 区域截图与长截图：只截 OneAI 自己的窗口（webContents.capturePage），选区坐标为窗口内的 CSS 像素。
 * 普通截图截一次；长截图在用户滚动时由界面反复请求截取同一选区，主进程按重叠部分拼接。
 * 完成后三种去向：复制到剪贴板、另存为 PNG、存入临时目录并返回路径（由界面插入当前任务的终端）。
 */

export type ScreenshotAction = 'copy' | 'save' | 'task';

interface Rect { x: number; y: number; width: number; height: number }

interface ScreenshotSession {
  senderId: number;
  rect: Rect;
  single?: BgraFrame;
  stitcher?: LongScreenshotStitcher;
}

let current: ScreenshotSession | null = null;
let fileSeq = 0;

function parseRect(value: unknown, sender: Electron.WebContents): Rect | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  const nums = [raw.x, raw.y, raw.width, raw.height].map((v) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : NaN));
  if (nums.some(Number.isNaN)) return null;
  const win = BrowserWindow.fromWebContents(sender);
  const bounds = win?.getContentBounds();
  if (!bounds) return null;
  const x = Math.max(0, nums[0]);
  const y = Math.max(0, nums[1]);
  const width = Math.min(nums[2], bounds.width - x);
  const height = Math.min(nums[3], bounds.height - y);
  if (width < 2 || height < 2) return null;
  return { x, y, width, height };
}

/** 取图片里分辨率最高的一份像素，避免高 DPI 屏幕上被缩成 1 倍 */
function toFrame(image: NativeImage): BgraFrame {
  const scale = Math.max(1, ...image.getScaleFactors());
  const { width, height } = image.getSize(scale);
  return { data: image.toBitmap({ scaleFactor: scale }), width, height };
}

const CAPTURE_ATTEMPTS = 5;
const CAPTURE_RETRY_MS = 50;

/**
 * capturePage 在页面刚重绘时偶尔返回空图（尺寸 0）：稍等后重试，仍为空就报错。
 * 空图不能交给长截图当首帧，否则之后每一帧尺寸都对不上、全部接不上。
 */
async function captureFrame(event: IpcMainInvokeEvent, rect: Rect): Promise<BgraFrame> {
  for (let attempt = 1; ; attempt++) {
    const image = await event.sender.capturePage(rect);
    if (!image.isEmpty()) return toFrame(image);
    if (attempt >= CAPTURE_ATTEMPTS) throw new Error(t('截图失败'));
    await new Promise((resolve) => setTimeout(resolve, CAPTURE_RETRY_MS));
  }
}

function sessionFor(event: IpcMainInvokeEvent): ScreenshotSession | null {
  return current && current.senderId === event.sender.id ? current : null;
}

function resultFrame(session: ScreenshotSession): BgraFrame | null {
  if (session.stitcher) return session.stitcher.toBitmap();
  return session.single ?? null;
}

function timestamp(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

async function encode(frame: BgraFrame): Promise<Buffer> {
  return encodeBgraToPng(frame.data, frame.width, frame.height)
    .catch(() => nativeImage.createFromBitmap(frame.data, { width: frame.width, height: frame.height }).toPNG());
}

async function deliver(event: IpcMainInvokeEvent, frame: BgraFrame, action: ScreenshotAction) {
  if (action === 'copy') {
    clipboard.writeImage(nativeImage.createFromBitmap(frame.data, { width: frame.width, height: frame.height }));
    return { ok: true as const };
  }
  if (action === 'save') {
    const win = BrowserWindow.fromWebContents(event.sender);
    const options = {
      title: t('保存截图'),
      defaultPath: path.join(app.getPath('pictures'), `OneAI-${timestamp()}.png`),
      filters: [{ name: t('PNG 图片 (*.png)'), extensions: ['png'] }],
    };
    const { canceled, filePath } = win ? await dialog.showSaveDialog(win, options) : await dialog.showSaveDialog(options);
    if (canceled || !filePath) return { ok: false as const, canceled: true };
    await fs.promises.writeFile(filePath, await encode(frame));
    return { ok: true as const, path: filePath };
  }
  // 发送到任务：与粘贴截图同一个临时目录与命名，启动时的 7 天清理同样适用
  const dir = pastedImagesDir();
  await fs.promises.mkdir(dir, { recursive: true });
  fileSeq = (fileSeq + 1) % 10000;
  const filePath = path.join(dir, `paste_${Date.now()}_${fileSeq}.png`);
  await fs.promises.writeFile(filePath, await encode(frame));
  await allowPreviewFilePaths([filePath]);
  return { ok: true as const, path: filePath };
}

export function setupScreenshot(): void {
  /** 普通截图：截取一次选区 */
  ipcMain.handle('screenshot:capture', async (event, rawRect: unknown) => {
    const rect = parseRect(rawRect, event.sender);
    if (!rect) return { ok: false, error: t('截图区域无效') };
    try {
      current = { senderId: event.sender.id, rect, single: await captureFrame(event, rect) };
      return { ok: true };
    } catch (error) {
      current = null;
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  });

  /** 长截图：截取第一帧并开始拼接 */
  ipcMain.handle('screenshot:long-start', async (event, rawRect: unknown) => {
    const rect = parseRect(rawRect, event.sender);
    if (!rect) return { ok: false, error: t('截图区域无效') };
    try {
      const stitcher = new LongScreenshotStitcher(await captureFrame(event, rect));
      current = { senderId: event.sender.id, rect, stitcher };
      return { ok: true, height: stitcher.height };
    } catch (error) {
      current = null;
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  });

  /** 长截图：滚动后再截一帧并拼接，返回拼接状态与当前高度（像素） */
  ipcMain.handle('screenshot:long-capture', async (event): Promise<{ ok: boolean; status?: StitchStatus; height?: number; error?: string }> => {
    const session = sessionFor(event);
    if (!session?.stitcher) return { ok: false, error: t('没有进行中的长截图') };
    try {
      const result = session.stitcher.push(await captureFrame(event, session.rect));
      return { ok: true, status: result.status, height: result.height };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  });

  /** 完成截图：按去向输出并结束本次截图 */
  ipcMain.handle('screenshot:finish', async (event, action: unknown) => {
    const session = sessionFor(event);
    if (!session) return { ok: false, error: t('没有进行中的截图') };
    if (action !== 'copy' && action !== 'save' && action !== 'task') return { ok: false, error: t('截图失败') };
    const frame = resultFrame(session);
    if (!frame) return { ok: false, error: t('没有进行中的截图') };
    try {
      const result = await deliver(event, frame, action);
      // 另存为时取消对话框：保留本次截图，用户可以改选其他去向
      if (result.ok) current = null;
      return result;
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  });

  ipcMain.handle('screenshot:cancel', (event) => {
    if (sessionFor(event)) current = null;
    return true;
  });
}

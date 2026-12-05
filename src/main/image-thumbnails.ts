import { ipcMain, nativeImage } from 'electron';
import fs from 'node:fs/promises';
import { isImageExtension } from './file-preview';
import { resolveProjectFile } from './fs-utils';

export async function readProjectThumbnail(cwd: unknown, candidate: unknown): Promise<string | null> {
  const file = await resolveProjectFile(cwd, candidate);
  if (!file || !isImageExtension(file) || /\.svg$/i.test(file)) return null;
  try {
    if ((await fs.stat(file)).size > 20 * 1024 * 1024) return null;
    const image = await nativeImage.createThumbnailFromPath(file, { width: 240, height: 160 });
    return image.isEmpty() ? null : image.toDataURL();
  } catch { return null; }
}

export function setupImageThumbnails(): void {
  ipcMain.handle('project:image-thumbnail', (_event, cwd, candidate) => readProjectThumbnail(cwd, candidate));
}

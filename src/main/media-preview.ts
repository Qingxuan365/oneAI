import { ipcMain, protocol } from 'electron';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { AUDIO_MIME, serveFileRange } from './music-library';

/** 文件预览里的音视频：经只读流式协议播放，支持拖动进度，不把整个文件读进内存 */
export const MEDIA_PREVIEW_SCHEME = 'oneai-media';

export const VIDEO_MIME: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.ogv': 'video/ogg',
  '.mkv': 'video/x-matroska',
};

export type MediaKind = 'video' | 'audio';

export function mediaKindOf(filePath: string): { kind: MediaKind; mime: string } | null {
  const ext = path.extname(filePath).toLowerCase();
  if (VIDEO_MIME[ext]) return { kind: 'video', mime: VIDEO_MIME[ext] };
  if (AUDIO_MIME[ext]) return { kind: 'audio', mime: AUDIO_MIME[ext] };
  return null;
}

// 只开放经 readPreview 校验过（在任务工作目录内）的文件；令牌随机生成，URL 里不出现本机路径，最多记最近 50 个
const MAX_GRANTS = 50;
const grants = new Map<string, { path: string; mime: string }>();

export function grantMediaPreview(realPath: string, mime: string): string {
  for (const [token, grant] of grants) {
    if (grant.path === realPath) {
      grants.delete(token);
      grants.set(token, grant);
      return `${MEDIA_PREVIEW_SCHEME}://file/${token}`;
    }
  }
  const token = randomUUID();
  grants.set(token, { path: realPath, mime });
  while (grants.size > MAX_GRANTS) grants.delete(grants.keys().next().value as string);
  return `${MEDIA_PREVIEW_SCHEME}://file/${token}`;
}

export function resolveMediaGrant(url: string): { path: string; mime: string } | null {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== `${MEDIA_PREVIEW_SCHEME}:` || parsed.hostname !== 'file') return null;
    return grants.get(parsed.pathname.replace(/^\/+/, '')) ?? null;
  } catch {
    return null;
  }
}

/** 须在 app.whenReady() 前调用 */
export function registerMediaPreviewScheme() {
  protocol.registerSchemesAsPrivileged([{
    scheme: MEDIA_PREVIEW_SCHEME,
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true },
  }]);
}

export async function readWaveformSource(url: string): Promise<Uint8Array | null> {
  const grant = resolveMediaGrant(url);
  if (!grant?.mime.startsWith('video/')) return null;
  try {
    const handle = await fs.promises.open(grant.path, 'r');
    try {
      const stat = await handle.stat();
      if (!stat.isFile() || !stat.size || stat.size > 32 * 1024 * 1024) return null;
      const bytes = Buffer.alloc(stat.size);
      return (await handle.read(bytes, 0, bytes.length, 0)).bytesRead === bytes.length ? bytes : null;
    } finally { await handle.close(); }
  } catch { return null; }
}

export function setupMediaPreview() {
  ipcMain.handle('media:waveform-source', (_event, url: string) => readWaveformSource(url));
  protocol.handle(MEDIA_PREVIEW_SCHEME, async (request) => {
    const grant = resolveMediaGrant(request.url);
    if (!grant) return new Response(null, { status: 403 });
    try {
      // 每次请求重新读取大小：预览期间文件被重新导出也能播放最新内容
      const stat = await fs.promises.stat(grant.path);
      if (!stat.isFile()) return new Response(null, { status: 404 });
      return serveFileRange(request, { path: grant.path, size: stat.size, mime: grant.mime });
    } catch {
      return new Response(null, { status: 404 });
    }
  });
}

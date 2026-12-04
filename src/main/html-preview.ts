import { protocol } from 'electron';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { isPathInside, isSamePath, normalizePathKey } from './fs-utils';
import { serveFileRange } from './music-library';

/**
 * HTML 页面预览：经 oneai-html://<令牌>/<项目内相对路径> 提供项目目录里的文件，
 * 渲染进程用沙箱 iframe（不含 allow-same-origin）加载，页面拿不到 OneAI 接口、读不到项目以外的文件。
 * 令牌只对应已预览过的项目根目录，URL 里不出现本机路径。
 */
export const HTML_PREVIEW_SCHEME = 'oneai-html';

const MIME: Record<string, string> = {
  '.html': 'text/html', '.htm': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.cjs': 'text/javascript', '.json': 'application/json', '.map': 'application/json', '.txt': 'text/plain', '.xml': 'application/xml',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp',
  '.avif': 'image/avif', '.ico': 'image/x-icon', '.bmp': 'image/bmp', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf',
  '.otf': 'font/otf', '.mp4': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4', '.wasm': 'application/wasm', '.pdf': 'application/pdf',
};
const TEXT_TYPES = new Set(['text/html', 'text/css', 'text/javascript', 'application/json', 'text/plain', 'application/xml', 'image/svg+xml']);

// 页面里的脚本可联网（与浏览器打开效果一致），但不能被嵌入到别处、不能提交表单到外部之外的危险能力由 iframe 沙箱限制
const PAGE_CSP = [
  "default-src oneai-html: data: blob: https: http: 'unsafe-inline' 'unsafe-eval'",
  "object-src 'none'",
  "base-uri oneai-html:",
].join('; ');

const MAX_ROOTS = 32;
const rootsByToken = new Map<string, string>();
const tokensByRoot = new Map<string, string>();

export function isHtmlFile(filePath: string): boolean {
  return /\.html?$/i.test(filePath);
}

/** 为项目根目录（真实路径）签发令牌，返回页面在 iframe 里的地址 */
export function grantHtmlPreview(root: string, target: string): string | null {
  if (!isSamePath(root, target) && !isPathInside(root, target)) return null;
  const key = normalizePathKey(root);
  let token = tokensByRoot.get(key);
  if (!token) {
    token = randomUUID();
    tokensByRoot.set(key, token);
    rootsByToken.set(token, root);
    while (rootsByToken.size > MAX_ROOTS) {
      const [oldToken, oldRoot] = rootsByToken.entries().next().value as [string, string];
      rootsByToken.delete(oldToken);
      tokensByRoot.delete(normalizePathKey(oldRoot));
    }
  }
  const rel = path.relative(root, target).split(path.sep).map(encodeURIComponent).join('/');
  return `${HTML_PREVIEW_SCHEME}://${token}/${rel}`;
}

/** 把请求地址解析为项目内的真实文件；越界、符号链接指向项目外或不存在时返回 null */
export async function resolveHtmlRequest(url: string): Promise<string | null> {
  let parsed: URL;
  try { parsed = new URL(url); } catch { return null; }
  if (parsed.protocol !== `${HTML_PREVIEW_SCHEME}:`) return null;
  const root = rootsByToken.get(parsed.hostname);
  if (!root) return null;
  let rel: string;
  try { rel = decodeURIComponent(parsed.pathname); } catch { return null; }
  const candidate = path.resolve(root, '.' + path.sep + rel.replace(/^\/+/, ''));
  if (!isSamePath(root, candidate) && !isPathInside(root, candidate)) return null;
  try {
    let real = await fs.promises.realpath(candidate);
    if (!isPathInside(root, real)) return null;
    let stat = await fs.promises.stat(real);
    if (stat.isDirectory()) {
      real = path.join(real, 'index.html');
      stat = await fs.promises.stat(real);
    }
    return stat.isFile() ? real : null;
  } catch {
    return null;
  }
}

const utf8 = new TextDecoder('utf-8', { fatal: true });

export function registerHtmlPreviewScheme() {
  protocol.registerSchemesAsPrivileged([{
    scheme: HTML_PREVIEW_SCHEME,
    // standard：页面里的相对路径（./style.css、../img/a.png）能按目录正确解析
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true },
  }]);
}

export function setupHtmlPreview() {
  protocol.handle(HTML_PREVIEW_SCHEME, async (request) => {
    try {
      const file = await resolveHtmlRequest(request.url);
      if (!file) return new Response(null, { status: 404 });
      const stat = await fs.promises.stat(file);
      let mime = MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream';
      // 文本资源按 UTF-8 校验后标注编码，中文页面不再乱码；其余交给浏览器按页面声明处理
      if (TEXT_TYPES.has(mime) && stat.size <= 10 * 1024 * 1024) {
        try { utf8.decode(await fs.promises.readFile(file)); mime += '; charset=utf-8'; } catch { /* 非 UTF-8 时不强加编码 */ }
      }
      const response = serveFileRange(request, { path: file, size: stat.size, mime });
      response.headers.set('Content-Security-Policy', PAGE_CSP);
      response.headers.set('X-Content-Type-Options', 'nosniff');
      response.headers.set('Cache-Control', 'no-store');
      return response;
    } catch {
      return new Response(null, { status: 500 });
    }
  });
}

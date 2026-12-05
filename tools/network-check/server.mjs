import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';

const token = randomBytes(24).toString('hex');
const keys = ['CLAUDE_CODE_PROXY_RESOLVES_HOSTS', 'DISABLE_TELEMETRY', 'CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC'];
const page = await readFile(new URL('index.html', import.meta.url), 'utf8');
const server = http.createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const origin = `http://127.0.0.1:${server.address().port}`;
  if (req.headers.host !== new URL(origin).host || (req.headers.origin && req.headers.origin !== origin) || req.method !== 'GET') {
    res.writeHead(403).end(); return;
  }
  if (req.url === '/') {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end(page.replace('__TOKEN__', token)); return;
  }
  if (req.url !== '/config' || req.headers['x-local-token'] !== token) { res.writeHead(404).end(); return; }
  const result = { scope: '用户配置；不代表运行中进程或项目覆盖后的最终值', settings: {}, proxyConfigured: {}, error: null };
  try {
    const config = JSON.parse((await readFile(join(process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude'), 'settings.json'), 'utf8')).replace(/^\uFEFF/, ''));
    for (const key of keys) result.settings[key] = { file: String(config.env?.[key] ?? '未设置').slice(0, 40), process: String(process.env[key] ?? '未设置').slice(0, 40) };
    for (const key of ['HTTPS_PROXY', 'HTTP_PROXY', 'ALL_PROXY', 'https_proxy', 'http_proxy']) result.proxyConfigured[key] = Boolean(config.env?.[key] || process.env[key]);
  } catch (error) { result.error = error.code === 'ENOENT' ? '未找到用户配置文件' : '配置无法读取或 JSON 无效'; }
  res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.end(JSON.stringify(result));
});
server.listen(0, '127.0.0.1', () => {
  const url = `http://127.0.0.1:${server.address().port}`;
  console.log(`Local Network Check: ${url}\nClose this terminal to stop.`);
  if (!process.argv.includes('--no-open') && process.platform === 'win32') spawn('explorer.exe', [url], { windowsHide: true, stdio: 'ignore' }).on('error', () => {});
});

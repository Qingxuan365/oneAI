import { app, ipcMain } from 'electron';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { ActiveOpenFilePayload } from '../shared/types';
import { readPreview, resolveInside } from './file-preview';

const MAX_UNSAVED_CHARS = 512_000;
const MAX_MCP_CONTENT_CHARS = 120_000;
const MAX_HTTP_BODY_BYTES = 256 * 1024;
const MCP_SERVER_KEY = 'oneai-workspace';

export interface ActiveFileDetail {
  open: boolean;
  kind?: string;
  cwd?: string;
  path?: string;
  relativePath?: string;
  line?: number;
  dirty?: boolean;
  source?: 'unsaved-buffer' | 'disk';
  size?: number;
  totalLines?: number;
  startLine?: number;
  endLine?: number;
  truncated?: boolean;
  content?: string;
  message?: string;
}

let currentActiveFile: ActiveOpenFilePayload | null = null;
let server: http.Server | null = null;
let serverUrl = '';
let mcpUrl = '';
let authToken = '';
let infoFilePath = '';
let bridgeFilePath = '';
let claudeMcpFilePath = '';

function safeRelativePath(cwd: string, fullPath: string, fallback: string): string {
  try {
    const rel = path.relative(path.resolve(cwd), path.resolve(fullPath)).replace(/\\/g, '/');
    if (rel && !rel.startsWith('..') && !path.isAbsolute(rel)) return rel;
  } catch {
    // ignore
  }
  return fallback || fullPath;
}

export function setActiveOpenFile(raw: unknown): void {
  if (!raw || typeof raw !== 'object') {
    currentActiveFile = null;
    return;
  }
  const obj = raw as Record<string, unknown>;
  const cwd = typeof obj.cwd === 'string' ? obj.cwd.trim() : '';
  const filePath = typeof obj.path === 'string' ? obj.path.trim() : '';
  if (!cwd || !filePath) {
    currentActiveFile = null;
    return;
  }
  const relativePath = typeof obj.relativePath === 'string' && obj.relativePath.trim()
    ? obj.relativePath.trim()
    : safeRelativePath(cwd, filePath, filePath);
  const line = typeof obj.line === 'number' && Number.isSafeInteger(obj.line) && obj.line > 0 ? obj.line : undefined;
  const dirty = obj.dirty === true;
  let unsavedContent = typeof obj.unsavedContent === 'string' ? obj.unsavedContent : undefined;
  if (unsavedContent !== undefined && unsavedContent.length > MAX_UNSAVED_CHARS) {
    unsavedContent = unsavedContent.slice(0, MAX_UNSAVED_CHARS);
  }
  currentActiveFile = {
    cwd,
    path: filePath,
    relativePath,
    ...(line !== undefined ? { line } : {}),
    ...(dirty ? { dirty: true } : {}),
    ...(unsavedContent !== undefined ? { unsavedContent } : {}),
  };
}

export function getActiveOpenFile(): ActiveOpenFilePayload | null {
  return currentActiveFile;
}

function sliceLinesAndCap(
  rawContent: string,
  startLine?: number,
  endLine?: number,
): { content: string; totalLines: number; startLine: number; endLine: number; truncated: boolean } {
  const normalized = rawContent.replace(/\r\n?/g, '\n');
  const allLines = normalized.split('\n');
  const totalLines = allLines.length;
  const from = startLine && Number.isSafeInteger(startLine) && startLine > 0 ? Math.min(startLine, totalLines) : 1;
  const to = endLine && Number.isSafeInteger(endLine) && endLine >= from ? Math.min(endLine, totalLines) : totalLines;
  let sliced = from === 1 && to === totalLines ? normalized : allLines.slice(from - 1, to).join('\n');
  let truncated = false;
  if (sliced.length > MAX_MCP_CONTENT_CHARS) {
    sliced = `${sliced.slice(0, MAX_MCP_CONTENT_CHARS)}\n… [truncated, ${sliced.length} chars total]`;
    truncated = true;
  }
  return { content: sliced, totalLines, startLine: from, endLine: to, truncated };
}

export async function readActiveOpenFileDetail(options?: {
  startLine?: number;
  endLine?: number;
  includeContent?: boolean;
}): Promise<ActiveFileDetail> {
  const snapshot = currentActiveFile;
  if (!snapshot) {
    return { open: false, message: 'No file is currently open in OneAI preview.' };
  }
  const target = await resolveInside(snapshot.cwd, snapshot.path);
  if (!target) {
    return { open: false, message: 'The currently open file does not exist or is outside the workspace.' };
  }
  const relativePath = safeRelativePath(snapshot.cwd, target, snapshot.relativePath);
  const includeContent = options?.includeContent !== false;

  if (snapshot.dirty && typeof snapshot.unsavedContent === 'string') {
    const base: ActiveFileDetail = {
      open: true,
      kind: 'text',
      cwd: snapshot.cwd,
      path: target,
      relativePath,
      ...(snapshot.line !== undefined ? { line: snapshot.line } : {}),
      dirty: true,
      source: 'unsaved-buffer',
      size: Buffer.byteLength(snapshot.unsavedContent, 'utf8'),
    };
    if (!includeContent) return base;
    const sliced = sliceLinesAndCap(snapshot.unsavedContent, options?.startLine, options?.endLine);
    return { ...base, ...sliced };
  }

  const preview = await readPreview(snapshot.cwd, target, false);
  if (preview.kind === 'text') {
    const base: ActiveFileDetail = {
      open: true,
      kind: 'text',
      cwd: snapshot.cwd,
      path: preview.path,
      relativePath,
      ...(snapshot.line !== undefined ? { line: snapshot.line } : {}),
      dirty: snapshot.dirty === true,
      source: 'disk',
      size: preview.size,
    };
    if (!includeContent) return base;
    const sliced = sliceLinesAndCap(preview.content, options?.startLine, options?.endLine);
    return { ...base, ...sliced };
  }

  if (preview.kind === 'sheet') {
    return {
      open: true,
      kind: 'sheet',
      cwd: snapshot.cwd,
      path: preview.path,
      relativePath,
      size: preview.size,
      message: `Spreadsheet with ${preview.workbook.sheets.length} sheet(s): ${preview.workbook.sheets.join(', ')}`,
    };
  }
  if (preview.kind === 'slides') {
    return {
      open: true,
      kind: 'slides',
      cwd: snapshot.cwd,
      path: preview.path,
      relativePath,
      size: preview.size,
      message: `Presentation with ${preview.deck.slides.length} slide(s).`,
    };
  }
  if (preview.kind === 'document') {
    const text = includeContent
      ? preview.document.blocks
          .map((block) => (block.type === 'paragraph' ? block.runs.map((r) => ('text' in r ? r.text : '')).join('') : ''))
          .filter(Boolean)
          .join('\n')
          .slice(0, MAX_MCP_CONTENT_CHARS)
      : undefined;
    return {
      open: true,
      kind: 'document',
      cwd: snapshot.cwd,
      path: preview.path,
      relativePath,
      size: preview.size,
      ...(text ? { content: text } : {}),
    };
  }

  return {
    open: true,
    kind: preview.kind,
    cwd: snapshot.cwd,
    path: preview.path || target,
    relativePath,
    ...('size' in preview ? { size: preview.size } : {}),
    ...('message' in preview && preview.message ? { message: preview.message } : {}),
  };
}

export const MCP_TOOLS = [
  {
    name: 'get_active_file',
    description:
      "Get the file currently open in OneAI's editor/preview pane, including its path, relativePath, workspace cwd, line number, unsaved status, and text content. Call this whenever the user asks about the currently open/active file (e.g. '当前打开文件', 'this file', 'current file').",
    inputSchema: {
      type: 'object',
      properties: {
        includeContent: {
          type: 'boolean',
          description: 'Whether to include file content (default true).',
        },
        startLine: {
          type: 'integer',
          minimum: 1,
          description: 'Optional 1-based inclusive start line when reading a slice.',
        },
        endLine: {
          type: 'integer',
          minimum: 1,
          description: 'Optional 1-based inclusive end line when reading a slice.',
        },
      },
      additionalProperties: false,
    },
  },
];

function formatToolResultText(detail: ActiveFileDetail): string {
  if (!detail.open) return detail.message || 'No file is currently open in OneAI.';
  const header: Record<string, unknown> = {
    open: true,
    kind: detail.kind,
    cwd: detail.cwd,
    path: detail.path,
    relativePath: detail.relativePath,
    ...(detail.line !== undefined ? { line: detail.line } : {}),
    ...(detail.dirty ? { dirty: true } : {}),
    ...(detail.source ? { source: detail.source } : {}),
    ...(detail.size !== undefined ? { size: detail.size } : {}),
    ...(detail.totalLines !== undefined ? { totalLines: detail.totalLines } : {}),
    ...(detail.startLine !== undefined ? { startLine: detail.startLine } : {}),
    ...(detail.endLine !== undefined ? { endLine: detail.endLine } : {}),
    ...(detail.truncated ? { truncated: true } : {}),
    ...(detail.message ? { message: detail.message } : {}),
  };
  if (typeof detail.content === 'string') {
    return `${JSON.stringify(header, null, 2)}\n\n--- FILE CONTENT ---\n${detail.content}`;
  }
  return JSON.stringify(header, null, 2);
}

export async function handleMcpJsonRpc(
  message: unknown,
  reader = readActiveOpenFileDetail,
): Promise<unknown | null> {
  if (!message || typeof message !== 'object') {
    return { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request' } };
  }
  const req = message as { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> };
  const id = req.id !== undefined ? req.id : null;
  const isNotification = !('id' in req) || req.id === undefined;
  const method = typeof req.method === 'string' ? req.method : '';

  if (method === 'notifications/initialized' || method.startsWith('notifications/')) {
    return null;
  }

  if (method === 'initialize') {
    const requestedVersion = typeof req.params?.protocolVersion === 'string' ? req.params.protocolVersion : '2025-03-26';
    return {
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: requestedVersion,
        capabilities: { tools: {} },
        serverInfo: { name: MCP_SERVER_KEY, version: '1.0.0' },
      },
    };
  }

  if (method === 'ping') {
    return isNotification ? null : { jsonrpc: '2.0', id, result: {} };
  }

  if (method === 'tools/list') {
    return { jsonrpc: '2.0', id, result: { tools: MCP_TOOLS } };
  }

  if (method === 'tools/call') {
    const name = typeof req.params?.name === 'string' ? req.params.name : '';
    if (name !== 'get_active_file') {
      return {
        jsonrpc: '2.0',
        id,
        error: { code: -32602, message: `Unknown tool: ${name}` },
      };
    }
    const args = (req.params?.arguments && typeof req.params.arguments === 'object'
      ? req.params.arguments
      : {}) as Record<string, unknown>;
    const detail = await reader({
      includeContent: args.includeContent !== false,
      startLine: typeof args.startLine === 'number' ? args.startLine : undefined,
      endLine: typeof args.endLine === 'number' ? args.endLine : undefined,
    });
    return {
      jsonrpc: '2.0',
      id,
      result: {
        content: [{ type: 'text', text: formatToolResultText(detail) }],
        isError: false,
      },
    };
  }

  if (isNotification) return null;
  return { jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } };
}

function isAuthorized(authHeader: string | undefined, expectedToken: string): boolean {
  if (!authHeader || !expectedToken) return false;
  const prefix = 'Bearer ';
  if (!authHeader.startsWith(prefix)) return false;
  const provided = Buffer.from(authHeader.slice(prefix.length), 'utf8');
  const expected = Buffer.from(expectedToken, 'utf8');
  if (provided.length !== expected.length) return false;
  return crypto.timingSafeEqual(provided, expected);
}

const MCP_BRIDGE_SCRIPT = `'use strict';
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const readline = require('node:readline');

const TOOLS = ${JSON.stringify(MCP_TOOLS)};

function resolveEndpoint() {
  const infoPath = process.env.ONEAI_CONTEXT_INFO;
  if (infoPath) {
    try {
      const parsed = JSON.parse(fs.readFileSync(infoPath, 'utf8'));
      if (parsed && parsed.mcpUrl && parsed.token) {
        return { mcpUrl: String(parsed.mcpUrl), token: String(parsed.token) };
      }
    } catch {}
  }
  if (process.env.ONEAI_CONTEXT_URL && process.env.ONEAI_CONTEXT_TOKEN) {
    return {
      mcpUrl: String(process.env.ONEAI_CONTEXT_URL).replace(/\\/active-file$/, '/mcp'),
      token: String(process.env.ONEAI_CONTEXT_TOKEN),
    };
  }
  return null;
}

function postMcp(endpoint, payload) {
  return new Promise((resolve, reject) => {
    const u = new URL(endpoint.mcpUrl);
    const body = Buffer.from(JSON.stringify(payload), 'utf8');
    const req = http.request({
      hostname: u.hostname,
      port: u.port,
      path: u.pathname,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': body.length,
        'Authorization': 'Bearer ' + endpoint.token,
      },
      timeout: 5000,
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        if (res.statusCode && res.statusCode >= 400) {
          reject(new Error('HTTP ' + res.statusCode));
          return;
        }
        try {
          resolve(text ? JSON.parse(text) : null);
        } catch (err) {
          reject(err);
        }
      });
    });
    req.on('timeout', () => { req.destroy(new Error('Request timed out')); });
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

function send(obj) {
  if (obj === null || obj === undefined) return;
  process.stdout.write(JSON.stringify(obj) + '\\n');
}

async function handleLine(line) {
  const trimmed = line.trim();
  if (!trimmed) return;
  let msg;
  try {
    msg = JSON.parse(trimmed);
  } catch {
    return;
  }
  if (!msg || typeof msg !== 'object') return;
  const method = msg.method;
  const hasId = Object.prototype.hasOwnProperty.call(msg, 'id') && msg.id !== undefined;
  if (typeof method === 'string' && method.startsWith('notifications/')) return;

  const endpoint = resolveEndpoint();
  if (endpoint) {
    try {
      const res = await postMcp(endpoint, msg);
      if (hasId && res) send(res);
      return;
    } catch {
      // Fallback below if OneAI is restarting or unreachable
    }
  }

  if (!hasId) return;
  if (method === 'initialize') {
    const pv = (msg.params && typeof msg.params.protocolVersion === 'string') ? msg.params.protocolVersion : '2025-03-26';
    send({
      jsonrpc: '2.0',
      id: msg.id,
      result: { protocolVersion: pv, capabilities: { tools: {} }, serverInfo: { name: '${MCP_SERVER_KEY}', version: '1.0.0' } },
    });
  } else if (method === 'ping') {
    send({ jsonrpc: '2.0', id: msg.id, result: {} });
  } else if (method === 'tools/list') {
    send({ jsonrpc: '2.0', id: msg.id, result: { tools: TOOLS } });
  } else if (method === 'tools/call') {
    send({
      jsonrpc: '2.0',
      id: msg.id,
      result: { content: [{ type: 'text', text: 'OneAI context server is not reachable right now.' }], isError: true },
    });
  } else {
    send({ jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: 'Method not found' } });
  }
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
let chain = Promise.resolve();
rl.on('line', (line) => {
  chain = chain.then(() => handleLine(line)).catch(() => {});
});
`;

export function registerWorkspaceMcpFile(
  configFile: string,
  entry: { command: string; args: string[]; env: Record<string, string> },
): { ok: boolean; changed?: boolean; reason?: string } {
  try {
    let parsed: Record<string, unknown> = {};
    if (fs.existsSync(configFile)) {
      const raw = fs.readFileSync(configFile, 'utf8').trim();
      if (raw) {
        const loaded = JSON.parse(raw);
        if (!loaded || typeof loaded !== 'object' || Array.isArray(loaded)) {
          return { ok: false, reason: 'invalid-root' };
        }
        parsed = loaded as Record<string, unknown>;
      }
    }
    const existingServers = parsed.mcpServers;
    if (existingServers !== undefined && (!existingServers || typeof existingServers !== 'object' || Array.isArray(existingServers))) {
      return { ok: false, reason: 'invalid-mcpServers' };
    }
    const servers: Record<string, unknown> = { ...(existingServers as Record<string, unknown> | undefined) };
    const prevSerialized = JSON.stringify(servers[MCP_SERVER_KEY] ?? null);
    const nextSerialized = JSON.stringify(entry);
    if (prevSerialized === nextSerialized) return { ok: true, changed: false };
    servers[MCP_SERVER_KEY] = entry;
    const nextDoc = { ...parsed, mcpServers: servers };
    fs.mkdirSync(path.dirname(configFile), { recursive: true });
    const temp = `${configFile}.oneai-${process.pid}.tmp`;
    fs.writeFileSync(temp, `${JSON.stringify(nextDoc, null, 2)}\n`, 'utf8');
    fs.renameSync(temp, configFile);
    return { ok: true, changed: true };
  } catch (err) {
    return { ok: false, reason: err instanceof Error ? err.message : String(err) };
  }
}

function writeAtomicJson(file: string, data: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.oneai-${process.pid}.tmp`;
  fs.writeFileSync(temp, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  fs.renameSync(temp, file);
}

function writeAtomicText(file: string, text: string): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.oneai-${process.pid}.tmp`;
  fs.writeFileSync(temp, text, 'utf8');
  fs.renameSync(temp, file);
}

export async function startActiveFileContextServer(): Promise<void> {
  if (server) return;
  authToken = crypto.randomBytes(24).toString('hex');
  const userDataDir = app.getPath('userData');
  infoFilePath = path.join(userDataDir, 'oneai-context-server.json');
  bridgeFilePath = path.join(userDataDir, 'oneai-mcp-bridge.cjs');
  claudeMcpFilePath = path.join(userDataDir, 'oneai-claude-mcp.json');

  const httpServer = http.createServer((req, res) => {
    const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
    if (!isAuthorized(req.headers.authorization, authToken)) {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Unauthorized' }));
      return;
    }

    if (req.method === 'GET' && reqUrl.pathname === '/active-file') {
      void readActiveOpenFileDetail()
        .then((detail) => {
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify(detail));
        })
        .catch(() => {
          res.writeHead(500, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Internal error' }));
        });
      return;
    }

    if (req.method === 'POST' && reqUrl.pathname === '/mcp') {
      const chunks: Buffer[] = [];
      let total = 0;
      let aborted = false;
      req.on('data', (chunk: Buffer) => {
        total += chunk.length;
        if (total > MAX_HTTP_BODY_BYTES) {
          aborted = true;
          res.writeHead(413, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Payload too large' }));
          req.destroy();
          return;
        }
        chunks.push(chunk);
      });
      req.on('end', () => {
        if (aborted) return;
        let payload: unknown;
        try {
          payload = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        } catch {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }));
          return;
        }
        void (async () => {
          if (Array.isArray(payload)) {
            const responses = (await Promise.all(payload.map((item) => handleMcpJsonRpc(item)))).filter((item) => item !== null);
            if (responses.length === 0) {
              res.writeHead(202);
              res.end();
              return;
            }
            res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify(responses));
            return;
          }
          const response = await handleMcpJsonRpc(payload);
          if (response === null) {
            res.writeHead(202);
            res.end();
            return;
          }
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify(response));
        })().catch(() => {
          if (!res.headersSent) {
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32603, message: 'Internal error' } }));
          }
        });
      });
      return;
    }

    if (req.method === 'DELETE' && reqUrl.pathname === '/mcp') {
      res.writeHead(200);
      res.end();
      return;
    }

    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Not found' }));
  });

  await new Promise<void>((resolve, reject) => {
    httpServer.once('error', reject);
    httpServer.listen(0, '127.0.0.1', () => {
      httpServer.off('error', reject);
      const addr = httpServer.address();
      if (!addr || typeof addr === 'string') {
        reject(new Error('Failed to bind context server'));
        return;
      }
      server = httpServer;
      serverUrl = `http://127.0.0.1:${addr.port}/active-file`;
      mcpUrl = `http://127.0.0.1:${addr.port}/mcp`;
      try {
        writeAtomicText(bridgeFilePath, MCP_BRIDGE_SCRIPT);
        writeAtomicJson(infoFilePath, { url: serverUrl, mcpUrl, token: authToken, pid: process.pid });
        const mcpEntry = {
          command: process.execPath,
          args: [bridgeFilePath],
          env: {
            ELECTRON_RUN_AS_NODE: '1',
            ONEAI_CONTEXT_INFO: infoFilePath,
          },
        };
        writeAtomicJson(claudeMcpFilePath, { mcpServers: { [MCP_SERVER_KEY]: mcpEntry } });
        const agyMcpConfig = path.join(os.homedir(), '.gemini', 'config', 'mcp_config.json');
        registerWorkspaceMcpFile(agyMcpConfig, mcpEntry);
      } catch (err) {
        console.error('[OneAI] Failed to initialize MCP context files:', err);
      }
      resolve();
    });
  }).catch((err) => {
    console.error('[OneAI] Active file context server failed to start:', err);
  });
}

export function getPtyContextEnv(): Record<string, string> {
  const env: Record<string, string> = {};
  if (infoFilePath) env.ONEAI_CONTEXT_INFO = infoFilePath;
  if (serverUrl) env.ONEAI_CONTEXT_URL = serverUrl;
  if (mcpUrl) env.ONEAI_MCP_URL = mcpUrl;
  if (authToken) env.ONEAI_CONTEXT_TOKEN = authToken;
  return env;
}

export function getClaudeMcpConfigPath(): string {
  return claudeMcpFilePath;
}

export function getCodexMcpUrl(): string {
  return mcpUrl;
}

export function shutdownActiveFileContext(): void {
  if (server) {
    try { server.close(); } catch { /* ignore */ }
    server = null;
  }
  if (infoFilePath) {
    try { fs.unlinkSync(infoFilePath); } catch { /* ignore */ }
  }
  serverUrl = '';
  mcpUrl = '';
  authToken = '';
}

export function setupActiveFileContext(): void {
  ipcMain.on('workspace:set-active-file', (_event, file: unknown) => {
    setActiveOpenFile(file);
  });
  void startActiveFileContextServer();
}

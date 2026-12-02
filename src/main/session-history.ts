import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isAccountCli, resolveConfigDir } from './account-env';
import { isPathInside, normalizePathKey, readSlice, readZstHead, setBoundedMap } from './fs-utils';
import { getSqliteSignature, readSqliteTable } from './sqlite-reader';
import type { HistoryAccountRef, HistoryEntry } from '../shared/types';
import { t } from './i18n';

export type { HistoryAccountRef, HistoryEntry };

interface DirScope {
  dir: string;
  accountId?: string;
  accountName?: string;
}

const MAX_PER_CLI = 200;
const SAFE_ID = /^[A-Za-z0-9_-]+$/;
const home = os.homedir();

// 最近一次列表中每个会话对应的磁盘路径或 CLI 删除动作；删除只信任此表，不接受渲染进程传入的路径
type DeleteAction =
  | { kind: 'files'; targets: string[] }
  | { kind: 'agy'; id: string; dbPath: string }
  | { kind: 'opencode'; id: string };
const deleteTargets = new Map<string, DeleteAction>();
const MAX_DELETE_TARGETS = 2500;
const AGY_DELETE_BATCH_SIZE = 40;
const DEFAULT_DELETE_ROOTS = [
  path.join(home, '.claude', 'projects'),
  path.join(home, '.codex', 'sessions'),
  path.join(home, '.codex', 'archived_sessions'),
  path.join(home, '.kimi-code', 'sessions'),
  path.join(home, '.pi', 'agent', 'sessions'),
];
let dynamicDeleteRoots: string[] = [...DEFAULT_DELETE_ROOTS];

// 按文件 mtime + size 缓存解析结果（LRU 容量淘汰，避免超限时整表 clear 引发重读尖峰）
const claudeCache = new Map<string, { sig: string; base: Omit<HistoryEntry, 'accountId' | 'accountName'> | null; targets?: string[] }>();
const codexMetaCache = new Map<string, { sig: string; meta: { id: string; cwd: string; prompt?: string } | null }>();
const codexIndexCache = new Map<string, { sig: string; names: Map<string, string> }>();
const kimiCache = new Map<string, { sig: string; base: Omit<HistoryEntry, 'accountId' | 'accountName'> | null; targets?: string[] }>();
const piCache = new Map<string, { sig: string; base: Omit<HistoryEntry, 'accountId' | 'accountName'> | null; targets?: string[] }>();
const agyHistoryWorkspaceCache = new Map<string, { sig: string; workspaces: Map<string, string> }>();
const agyDbCache = new Map<string, { sig: string; entries: HistoryEntry[] }>();
const opencodeDbCache = new Map<string, { sig: string; entries: HistoryEntry[] }>();
const MAX_HISTORY_CACHE = 1500;

function targetKey(cliId: HistoryEntry['cliId'], id: string, accountId?: string): string {
  return `${cliId}:${accountId || 'default'}:${id}`;
}

function recordDeleteTarget(key: string, targets: string[]): void {
  setBoundedMap(deleteTargets, key, { kind: 'files', targets }, MAX_DELETE_TARGETS);
}

function recordAgyDeleteTarget(key: string, id: string, dbPath: string): void {
  setBoundedMap(deleteTargets, key, { kind: 'agy', id, dbPath }, MAX_DELETE_TARGETS);
}

function recordOpencodeDeleteTarget(key: string, id: string): void {
  setBoundedMap(deleteTargets, key, { kind: 'opencode', id }, MAX_DELETE_TARGETS);
}

/** 默认目录优先；同目录的多账号配置自动去重并归入默认账号 */
function scopesForCli(defaultDir: string, cliId: HistoryEntry['cliId'], accounts: HistoryAccountRef[]): DirScope[] {
  const result = new Map<string, DirScope>([[normalizePathKey(defaultDir), { dir: defaultDir }]]);
  for (const acc of accounts) {
    if (!acc || !isAccountCli(acc.cliId) || acc.cliId !== cliId || typeof acc.id !== 'string' || !acc.id) continue;
    const resolved = resolveConfigDir(acc.configDir);
    if (!resolved) continue;
    const key = normalizePathKey(resolved);
    if (result.has(key)) continue;
    result.set(key, {
      dir: resolved,
      accountId: acc.id,
      accountName: typeof acc.name === 'string' && acc.name.trim() ? acc.name.trim() : acc.id,
    });
  }
  return [...result.values()];
}

function withAccount(base: Omit<HistoryEntry, 'accountId' | 'accountName'>, scope: DirScope): HistoryEntry {
  return scope.accountId
    ? { ...base, accountId: scope.accountId, accountName: scope.accountName }
    : { ...base };
}

function isInsideRoots(target: string): boolean {
  const resolvedTarget = path.resolve(target);
  return dynamicDeleteRoots.some((root) => isPathInside(root, resolvedTarget));
}

async function readHead(file: string, bytes: number): Promise<string> {
  return file.endsWith('.zst') ? readZstHead(file, bytes) : readSlice(file, 'head', bytes);
}

function decodeJsonString(raw: string | undefined): string {
  if (!raw) return '';
  try { return JSON.parse(`"${raw}"`); } catch { return raw; }
}

function clip(text: string): string {
  const oneLine = text.replace(/\s+/g, ' ').trim();
  return oneLine.length > 80 ? `${oneLine.slice(0, 80)}…` : oneLine;
}

async function listFiles(dir: string, match: (name: string) => boolean, depth: number): Promise<string[]> {
  let entries: fs.Dirent[];
  try { entries = await fs.promises.readdir(dir, { withFileTypes: true }); } catch { return []; }
  const files: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isFile() && match(entry.name)) files.push(full);
    else if (entry.isDirectory() && depth > 0) files.push(...await listFiles(full, match, depth - 1));
  }
  return files;
}

/** 扫描 Codex 会话文件（含 .jsonl 与 .jsonl.zst）；同目录同名明文与压缩包并存时以明文为主并附带压缩包删除目标 */
async function listCodexFiles(dir: string, depth: number, companions: Map<string, string[]>): Promise<string[]> {
  let entries: fs.Dirent[];
  try { entries = await fs.promises.readdir(dir, { withFileTypes: true }); } catch { return []; }
  const plainNames = new Set(entries.filter((e) => e.isFile() && e.name.endsWith('.jsonl')).map((e) => e.name));
  const files: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isFile() && entry.name.endsWith('.jsonl')) {
      files.push(full);
    } else if (entry.isFile() && entry.name.endsWith('.jsonl.zst')) {
      const plainName = entry.name.slice(0, -4);
      if (plainNames.has(plainName)) {
        const plainFull = path.join(dir, plainName);
        companions.set(plainFull, [...(companions.get(plainFull) ?? []), full]);
      } else {
        files.push(full);
      }
    } else if (entry.isDirectory() && depth > 0) {
      files.push(...await listCodexFiles(full, depth - 1, companions));
    }
  }
  return files;
}

async function newest(files: string[]): Promise<{ file: string; mtime: number; size: number }[]> {
  const stats = await Promise.all(files.map(async (file) => {
    try {
      const stat = await fs.promises.stat(file);
      return { file, mtime: stat.mtimeMs, size: stat.size };
    } catch { return null; }
  }));
  return stats.filter((item): item is { file: string; mtime: number; size: number } => item !== null)
    .sort((a, b) => b.mtime - a.mtime)
    .slice(0, MAX_PER_CLI);
}

// Claude Code：<CLAUDE_CONFIG_DIR>/projects/<项目>/<sessionId>.jsonl（仅顶层文件，子代理在子目录）
async function listClaudeScope(scope: DirScope): Promise<HistoryEntry[]> {
  const root = path.join(scope.dir, 'projects');
  const files = await listFiles(root, (name) => name.endsWith('.jsonl'), 1);
  const topLevel = files.filter((file) => path.dirname(path.dirname(file)) === root);
  const result = await Promise.all((await newest(topLevel)).map(async ({ file, mtime, size }): Promise<HistoryEntry | null> => {
    const sig = `${mtime}:${size}`;
    const hit = claudeCache.get(file);
    if (hit && hit.sig === sig) {
      setBoundedMap(claudeCache, file, hit, MAX_HISTORY_CACHE);
      if (!hit.base) return null;
      if (hit.targets) recordDeleteTarget(targetKey('claude', hit.base.id, scope.accountId), hit.targets);
      return withAccount(hit.base, scope);
    }
    try {
      const id = path.basename(file, '.jsonl');
      if (!SAFE_ID.test(id)) {
        setBoundedMap(claudeCache, file, { sig, base: null }, MAX_HISTORY_CACHE);
        return null;
      }
      const head = await readSlice(file, 'head', 256 * 1024);
      const cwd = decodeJsonString(head.match(/"cwd":"((?:[^"\\]|\\.)*)"/)?.[1]);
      if (!cwd) {
        setBoundedMap(claudeCache, file, { sig, base: null }, MAX_HISTORY_CACHE);
        return null;
      }
      const tail = await readSlice(file, 'tail', 64 * 1024);
      const titles = [...(tail + head).matchAll(/"(?:aiTitle|customTitle)":"((?:[^"\\]|\\.)*)"/g)];
      let title = decodeJsonString(titles[0]?.[1]);
      if (!title) {
        for (const line of head.split('\n')) {
          if (!line.includes('"type":"user"')) continue;
          try {
            const content = JSON.parse(line).message?.content;
            const text = typeof content === 'string' ? content : content?.find?.((part: { type: string }) => part.type === 'text')?.text;
            if (text && !text.startsWith('<')) { title = text; break; }
          } catch { /* 行被截断则跳过 */ }
        }
      }
      if (!title) {
        setBoundedMap(claudeCache, file, { sig, base: null }, MAX_HISTORY_CACHE);
        return null;
      }
      const targets = [file, path.join(path.dirname(file), id)];
      recordDeleteTarget(targetKey('claude', id, scope.accountId), targets);
      const base: Omit<HistoryEntry, 'accountId' | 'accountName'> = {
        id,
        cliId: 'claude',
        title: clip(title),
        cwd,
        updatedAt: mtime,
        command: `claude --resume ${id}`,
      };
      setBoundedMap(claudeCache, file, { sig, base, targets }, MAX_HISTORY_CACHE);
      return withAccount(base, scope);
    } catch { return null; }
  }));
  return result.filter((item): item is HistoryEntry => item !== null);
}

async function readCodexSessionNames(dir: string): Promise<Map<string, string>> {
  const indexFile = path.join(dir, 'session_index.jsonl');
  try {
    const stat = await fs.promises.stat(indexFile);
    const sig = `${stat.mtimeMs}:${stat.size}`;
    const cached = codexIndexCache.get(indexFile);
    if (cached && cached.sig === sig) {
      setBoundedMap(codexIndexCache, indexFile, cached, 32);
      return cached.names;
    }
    const names = new Map<string, string>();
    for (const line of (await fs.promises.readFile(indexFile, 'utf8')).split('\n')) {
      if (!line) continue;
      try {
        const item = JSON.parse(line);
        if (item.id && item.thread_name) names.set(item.id, item.thread_name);
      } catch { /* 忽略坏行 */ }
    }
    setBoundedMap(codexIndexCache, indexFile, { sig, names }, 32);
    return names;
  } catch {
    codexIndexCache.delete(indexFile);
    return new Map();
  }
}

// Codex：<CODEX_HOME>/sessions 与 archived_sessions 下的 rollout-*.jsonl(.zst)，名称优先取自 session_index.jsonl
async function listCodexScope(scope: DirScope): Promise<HistoryEntry[]> {
  const namesPromise = readCodexSessionNames(scope.dir);
  const companions = new Map<string, string[]>();
  const [names, activeFiles, archivedFiles] = await Promise.all([
    namesPromise,
    listCodexFiles(path.join(scope.dir, 'sessions'), 4, companions),
    listCodexFiles(path.join(scope.dir, 'archived_sessions'), 4, companions),
  ]);
  const files = [...activeFiles, ...archivedFiles];

  const parsed = await Promise.all((await newest(files)).map(async ({ file, mtime, size }) => {
    const sig = `${mtime}:${size}`;
    let meta: { id: string; cwd: string; prompt?: string } | null | undefined;
    const hit = codexMetaCache.get(file);
    if (hit && hit.sig === sig) {
      setBoundedMap(codexMetaCache, file, hit, MAX_HISTORY_CACHE);
      meta = hit.meta;
    } else {
      try {
        const head = await readHead(file, 32 * 1024);
        // source 为对象表示子代理（如 guardian 审查），不是用户会话
        if (!/"source":"/.test(head)) {
          setBoundedMap(codexMetaCache, file, { sig, meta: null }, MAX_HISTORY_CACHE);
          return null;
        }
        const id = head.match(/"id":"([^"]+)"/)?.[1];
        const cwd = decodeJsonString(head.match(/"cwd":"((?:[^"\\]|\\.)*)"/)?.[1]);
        let prompt: string | undefined;
        for (const line of head.split('\n')) {
          if (!line.includes('"user_message"')) continue;
          try {
            const evt = JSON.parse(line);
            if (evt?.type === 'event_msg' && evt.payload?.type === 'user_message' && typeof evt.payload.message === 'string' && evt.payload.message.trim()) {
              prompt = evt.payload.message.trim();
              break;
            }
          } catch { /* 行被截断则跳过 */ }
        }
        meta = id && SAFE_ID.test(id) && cwd ? { id, cwd, prompt } : null;
        setBoundedMap(codexMetaCache, file, { sig, meta }, MAX_HISTORY_CACHE);
      } catch {
        return null;
      }
    }
    if (!meta) return null;
    const title = names.get(meta.id) || meta.prompt || path.basename(meta.cwd) || t('Codex 会话');
    const targets = [file, ...(companions.get(file) ?? [])];
    return {
      entry: withAccount({
        id: meta.id,
        cliId: 'codex',
        title: clip(title),
        cwd: meta.cwd,
        updatedAt: mtime,
        command: `codex resume ${meta.id}`,
      }, scope),
      targets,
    };
  }));

  // 同一会话若同时存在于 sessions 与 archived_sessions，保留更新时间较新的一条并合并删除目标
  const byId = new Map<string, { entry: HistoryEntry; targets: string[] }>();
  for (const item of parsed) {
    if (!item) continue;
    const prev = byId.get(item.entry.id);
    if (!prev) {
      byId.set(item.entry.id, { entry: item.entry, targets: [...item.targets] });
    } else {
      prev.targets.push(...item.targets);
      if (item.entry.updatedAt > prev.entry.updatedAt) prev.entry = item.entry;
    }
  }
  const entries: HistoryEntry[] = [];
  for (const { entry, targets } of byId.values()) {
    recordDeleteTarget(targetKey('codex', entry.id, scope.accountId), [...new Set(targets)]);
    entries.push(entry);
  }
  return entries;
}

// Kimi Code：<KIMI_CODE_HOME>/sessions/<项目>/<session_id>/state.json
async function listKimiScope(scope: DirScope): Promise<HistoryEntry[]> {
  const files = await listFiles(path.join(scope.dir, 'sessions'), (name) => name === 'state.json', 2);
  const result = await Promise.all((await newest(files)).map(async ({ file, mtime, size }): Promise<HistoryEntry | null> => {
    const sig = `${mtime}:${size}`;
    const hit = kimiCache.get(file);
    if (hit && hit.sig === sig) {
      setBoundedMap(kimiCache, file, hit, MAX_HISTORY_CACHE);
      if (!hit.base) return null;
      if (hit.targets) recordDeleteTarget(targetKey('kimi', hit.base.id, scope.accountId), hit.targets);
      return withAccount(hit.base, scope);
    }
    try {
      const state = JSON.parse(await fs.promises.readFile(file, 'utf8'));
      if (state.archived || !state.cwd || !SAFE_ID.test(state.id || '')) {
        setBoundedMap(kimiCache, file, { sig, base: null }, MAX_HISTORY_CACHE);
        return null;
      }
      const title = state.title || state.lastPrompt;
      if (!title) {
        setBoundedMap(kimiCache, file, { sig, base: null }, MAX_HISTORY_CACHE);
        return null;
      }
      const sessionDir = path.dirname(file);
      const targets = path.basename(sessionDir) === state.id ? [sessionDir] : undefined;
      if (targets) recordDeleteTarget(targetKey('kimi', state.id, scope.accountId), targets);
      const base: Omit<HistoryEntry, 'accountId' | 'accountName'> = {
        id: state.id,
        cliId: 'kimi',
        title: clip(String(title)),
        cwd: String(state.cwd).replace(/\//g, '\\'),
        updatedAt: Number(state.updatedAt) || mtime,
        command: `kimi --session ${state.id}`,
      };
      setBoundedMap(kimiCache, file, { sig, base, targets }, MAX_HISTORY_CACHE);
      return withAccount(base, scope);
    } catch { return null; }
  }));
  return result.filter((item): item is HistoryEntry => item !== null);
}

function normalizeCwd(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  return process.platform === 'win32' ? trimmed.replace(/\//g, '\\') : trimmed;
}

function extractTextFromContent(content: unknown): string {
  if (typeof content === 'string') return content.trim();
  if (Array.isArray(content)) {
    for (const part of content) {
      if (part && typeof part === 'object' && (part as { type?: unknown }).type === 'text' && typeof (part as { text?: unknown }).text === 'string') {
        const text = (part as { text: string }).text.trim();
        if (text) return text;
      }
    }
  }
  return '';
}

function parseIsoTimestamp(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    if (raw <= 0) return 0;
    return raw < 1e12 ? raw * 1000 : raw;
  }
  if (typeof raw !== 'string' || !raw.trim()) return 0;
  // 兼容 Go / SQLite 形如 "2026-12-02 15:19:09.3100635+00:00" 的高精度时间
  const normalized = raw.trim().replace(' ', 'T').replace(/(\.\d{3})\d+/, '$1');
  const parsed = Date.parse(normalized);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function workspaceUriToPath(raw: unknown): string {
  if (typeof raw !== 'string' || !raw.trim()) return '';
  let candidate = raw.trim();
  if (candidate.startsWith('[')) {
    try {
      const list = JSON.parse(candidate);
      if (Array.isArray(list)) {
        const first = list.find((item) => typeof item === 'string' && item.trim());
        candidate = typeof first === 'string' ? first.trim() : '';
      }
    } catch {
      return '';
    }
  }
  if (!candidate) return '';
  if (/^file:\/\//i.test(candidate)) {
    try {
      return normalizeCwd(fileURLToPath(candidate));
    } catch {
      try {
        const stripped = decodeURIComponent(candidate.replace(/^file:\/\/\/?/i, ''));
        return normalizeCwd(stripped);
      } catch {
        return '';
      }
    }
  }
  return normalizeCwd(candidate);
}

// Pi：~/.pi/agent/sessions/<encoded-cwd>/<timestamp>_<uuid>.jsonl
export async function listPiSessions(sessionsRoot = path.join(home, '.pi', 'agent', 'sessions')): Promise<HistoryEntry[]> {
  const files = await listFiles(sessionsRoot, (name) => name.endsWith('.jsonl'), 2);
  const result = await Promise.all((await newest(files)).map(async ({ file, mtime, size }): Promise<HistoryEntry | null> => {
    const sig = `${mtime}:${size}`;
    const hit = piCache.get(file);
    if (hit && hit.sig === sig) {
      setBoundedMap(piCache, file, hit, MAX_HISTORY_CACHE);
      if (!hit.base) return null;
      if (hit.targets) recordDeleteTarget(targetKey('pi', hit.base.id), hit.targets);
      return { ...hit.base };
    }
    try {
      const head = await readSlice(file, 'head', 64 * 1024);
      const headLines = head.split('\n');
      let id = '';
      let cwd = '';
      let customName = '';
      let firstUserText = '';

      for (const line of headLines) {
        if (!line) continue;
        try {
          const item = JSON.parse(line);
          if (!id && item?.type === 'session') {
            if (typeof item.id === 'string') id = item.id.trim();
            if (typeof item.cwd === 'string') cwd = normalizeCwd(item.cwd);
          } else if (item?.type === 'session_info' && typeof item.name === 'string' && item.name.trim()) {
            customName = item.name.trim();
          } else if (!firstUserText && item?.type === 'message' && item.message?.role === 'user') {
            const text = extractTextFromContent(item.message.content);
            if (text) firstUserText = text;
          }
        } catch { /* 行被截断则跳过 */ }
      }

      if (!id || !SAFE_ID.test(id) || !cwd) {
        setBoundedMap(piCache, file, { sig, base: null }, MAX_HISTORY_CACHE);
        return null;
      }

      // 大文件尾部可能追加了重命名后的 session_info
      if (size > 64 * 1024) {
        const tail = await readSlice(file, 'tail', 32 * 1024);
        if (tail.includes('"session_info"')) {
          for (const line of tail.split('\n')) {
            if (!line.includes('"session_info"')) continue;
            try {
              const item = JSON.parse(line);
              if (item?.type === 'session_info' && typeof item.name === 'string' && item.name.trim()) {
                customName = item.name.trim();
              }
            } catch { /* 行被截断则跳过 */ }
          }
        }
      }

      const title = customName || firstUserText;
      if (!title) {
        setBoundedMap(piCache, file, { sig, base: null }, MAX_HISTORY_CACHE);
        return null;
      }

      const targets = [file];
      recordDeleteTarget(targetKey('pi', id), targets);
      const base: Omit<HistoryEntry, 'accountId' | 'accountName'> = {
        id,
        cliId: 'pi',
        title: clip(title),
        cwd,
        updatedAt: mtime,
        command: `pi --session ${id}`,
      };
      setBoundedMap(piCache, file, { sig, base, targets }, MAX_HISTORY_CACHE);
      return { ...base };
    } catch {
      return null;
    }
  }));
  return result.filter((item): item is HistoryEntry => item !== null);
}

async function readAgyHistoryWorkspaces(root: string): Promise<Map<string, string>> {
  const historyFile = path.join(root, 'history.jsonl');
  try {
    const stat = await fs.promises.stat(historyFile);
    const sig = `${stat.mtimeMs}:${stat.size}`;
    const hit = agyHistoryWorkspaceCache.get(historyFile);
    if (hit && hit.sig === sig) {
      setBoundedMap(agyHistoryWorkspaceCache, historyFile, hit, 16);
      return hit.workspaces;
    }
    const workspaces = new Map<string, string>();
    const raw = await fs.promises.readFile(historyFile, 'utf8');
    for (const line of raw.split('\n')) {
      if (!line.includes('"conversationId"')) continue;
      try {
        const item = JSON.parse(line);
        if (typeof item?.conversationId === 'string' && typeof item?.workspace === 'string' && item.workspace.trim()) {
          workspaces.set(item.conversationId, normalizeCwd(item.workspace));
        }
      } catch { /* 忽略坏行 */ }
    }
    setBoundedMap(agyHistoryWorkspaceCache, historyFile, { sig, workspaces }, 16);
    return workspaces;
  } catch {
    agyHistoryWorkspaceCache.delete(historyFile);
    return new Map();
  }
}

// Antigravity CLI：~/.gemini/antigravity-cli/conversation_summaries.db（过滤 app_data_dir='antigravity-cli' 与子代理）
export async function listAgySessions(agyRoot = path.join(home, '.gemini', 'antigravity-cli')): Promise<HistoryEntry[]> {
  const dbPath = path.join(agyRoot, 'conversation_summaries.db');
  const dbSig = await getSqliteSignature(dbPath);
  if (!dbSig) {
    agyDbCache.delete(dbPath);
    return [];
  }

  // 仅以 conversations/*.db 判定会话是否仍存在：
  // agy conversations clean 会删除 conversations/<id>.db 与 annotations/<id>.pbtxt，
  // 但会保留 brain/<id>（含用量 transcript 与产物）及 conversation_summaries.db 摘要行。
  const convDir = path.join(agyRoot, 'conversations');
  const convNames = await fs.promises.readdir(convDir).catch(() => [] as string[]);
  const existingIds = new Set<string>();
  for (const name of convNames) {
    if (name.endsWith('.db')) existingIds.add(name.slice(0, -3));
  }
  if (existingIds.size === 0) {
    agyDbCache.delete(dbPath);
    return [];
  }

  const workspaces = await readAgyHistoryWorkspaces(agyRoot);
  const existingSig = [...existingIds].sort().join(',');
  const cacheSig = `${dbSig}|${existingSig}|${workspaces.size}`;
  const hit = agyDbCache.get(dbPath);
  if (hit && hit.sig === cacheSig) {
    setBoundedMap(agyDbCache, dbPath, hit, 8);
    for (const entry of hit.entries) {
      recordAgyDeleteTarget(targetKey('agy', entry.id), entry.id, path.join(convDir, `${entry.id}.db`));
    }
    return hit.entries.map((entry) => ({ ...entry }));
  }

  const table = await readSqliteTable(dbPath, ['conversation_summaries']);
  if (!table) return [];

  const entries: HistoryEntry[] = [];
  for (const row of table.rows) {
    const id = typeof row.conversation_id === 'string' ? row.conversation_id.trim() : '';
    if (!id || !SAFE_ID.test(id) || !existingIds.has(id)) continue;

    // 仅收录 CLI 会话，排除桌面端 IDE（app_data_dir='antigravity'）和嵌套子代理会话
    const appDir = typeof row.app_data_dir === 'string' ? row.app_data_dir.trim() : '';
    if (appDir && appDir !== 'antigravity-cli') continue;
    const parentId = typeof row.parent_conversation_id === 'string' ? row.parent_conversation_id.trim() : '';
    const depth = Number(row.nesting_depth ?? 0);
    if (parentId || depth > 0) continue;

    const cwd = workspaceUriToPath(row.workspace_uris) || workspaces.get(id) || '';
    if (!cwd) continue;

    const rawTitle = (typeof row.title === 'string' && row.title.trim())
      || (typeof row.preview === 'string' && row.preview.trim())
      || path.basename(cwd)
      || t('Antigravity 会话');
    const updatedAt = parseIsoTimestamp(row.last_modified_time) || parseIsoTimestamp(row.last_user_input_time);
    if (!updatedAt) continue;

    entries.push({
      id,
      cliId: 'agy',
      title: clip(rawTitle),
      cwd,
      updatedAt,
      command: `agy --resume ${id}`,
    });
  }

  entries.sort((a, b) => b.updatedAt - a.updatedAt);
  const limited = entries.slice(0, MAX_PER_CLI);
  for (const entry of limited) {
    recordAgyDeleteTarget(targetKey('agy', entry.id), entry.id, path.join(convDir, `${entry.id}.db`));
  }
  setBoundedMap(agyDbCache, dbPath, { sig: cacheSig, entries: limited }, 8);
  return limited.map((entry) => ({ ...entry }));
}

function resolveOpencodeDbPaths(): string[] {
  const candidates: string[] = [];
  if (process.env.XDG_DATA_HOME) {
    candidates.push(path.join(process.env.XDG_DATA_HOME, 'opencode', 'opencode.db'));
  }
  const defaultPath = path.join(home, '.local', 'share', 'opencode', 'opencode.db');
  if (!candidates.some((p) => normalizePathKey(p) === normalizePathKey(defaultPath))) {
    candidates.push(defaultPath);
  }
  return candidates;
}

// OpenCode：~/.local/share/opencode/opencode.db（session_v2，兼容旧版 session 表）
export async function listOpencodeSessions(dbPathOverride?: string): Promise<HistoryEntry[]> {
  const candidates = dbPathOverride ? [dbPathOverride] : resolveOpencodeDbPaths();
  let dbPath = '';
  let sig: string | null = null;
  for (const candidate of candidates) {
    const s = await getSqliteSignature(candidate);
    if (s) {
      dbPath = candidate;
      sig = s;
      break;
    }
  }
  if (!dbPath || !sig) return [];

  const hit = opencodeDbCache.get(dbPath);
  if (hit && hit.sig === sig) {
    setBoundedMap(opencodeDbCache, dbPath, hit, 8);
    for (const entry of hit.entries) recordOpencodeDeleteTarget(targetKey('opencode', entry.id), entry.id);
    return hit.entries.map((entry) => ({ ...entry }));
  }

  const table = await readSqliteTable(dbPath, ['session_v2', 'session']);
  if (!table) return [];

  const entries: HistoryEntry[] = [];
  for (const row of table.rows) {
    const id = typeof row.id === 'string' ? row.id.trim() : '';
    if (!id || !SAFE_ID.test(id)) continue;
    // 跳过子会话和已归档会话
    if (typeof row.parent_id === 'string' && row.parent_id.trim()) continue;
    if (row.time_archived !== null && row.time_archived !== undefined && Number(row.time_archived) > 0) continue;

    const cwd = typeof row.directory === 'string' ? normalizeCwd(row.directory) : '';
    if (!cwd) continue;

    const updatedAt = parseIsoTimestamp(row.time_updated) || parseIsoTimestamp(row.time_created);
    if (!updatedAt) continue;

    const rawTitle = (typeof row.title === 'string' && row.title.trim()) || path.basename(cwd) || t('OpenCode 会话');
    entries.push({
      id,
      cliId: 'opencode',
      title: clip(rawTitle),
      cwd,
      updatedAt,
      command: `opencode --session ${id}`,
    });
  }

  entries.sort((a, b) => b.updatedAt - a.updatedAt);
  const limited = entries.slice(0, MAX_PER_CLI);
  for (const entry of limited) recordOpencodeDeleteTarget(targetKey('opencode', entry.id), entry.id);
  setBoundedMap(opencodeDbCache, dbPath, { sig, entries: limited }, 8);
  return limited.map((entry) => ({ ...entry }));
}

async function fileExists(target: string): Promise<boolean> {
  try {
    await fs.promises.access(target);
    return true;
  } catch {
    return false;
  }
}

function runCliViaShell(command: string, timeout: number): Promise<boolean> {
  const [file, args] = process.platform === 'win32'
    ? ['powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `${command}; exit $(if ($null -ne $LASTEXITCODE) { $LASTEXITCODE } elseif ($?) { 0 } else { 1 })`]]
    : ['/bin/sh', ['-c', command]];
  return new Promise((resolve) => {
    execFile(file, args, { windowsHide: true, timeout, encoding: 'utf8' }, (error) => {
      resolve(!error);
    });
  });
}

function runCliCommand(bin: string, args: string[], timeout: number): Promise<boolean> {
  return new Promise((resolve) => {
    execFile(bin, args, { windowsHide: true, timeout, encoding: 'utf8' }, (error) => {
      if (!error) { resolve(true); return; }
      const code = (error as NodeJS.ErrnoException).code;
      // Windows 上 .cmd / .ps1 包装脚本不能直接被 execFile 启动，回退到 PowerShell
      if (process.platform === 'win32' && (code === 'ENOENT' || code === 'EACCES' || code === 'UNKNOWN')) {
        void runCliViaShell(`${bin} ${args.join(' ')}`, timeout).then(resolve);
        return;
      }
      resolve(false);
    });
  });
}

function runAgyCleanCommand(ids: string[]): Promise<boolean> {
  if (ids.length === 0 || !ids.every((id) => SAFE_ID.test(id))) return Promise.resolve(false);
  const timeout = Math.min(90_000, 20_000 + ids.length * 1_500);
  return runCliCommand('agy', ['conversations', 'clean', '--yes', ...ids], timeout);
}

function runOpencodeDeleteCommand(id: string): Promise<boolean> {
  if (!SAFE_ID.test(id)) return Promise.resolve(false);
  return runCliCommand('opencode', ['session', 'delete', id], 20_000);
}

export interface DeleteSessionHistoryOptions {
  runAgyClean?: (ids: string[]) => Promise<boolean>;
  runOpencodeDelete?: (id: string) => Promise<boolean>;
}

export async function deleteSessionHistory(
  items: { cliId: HistoryEntry['cliId']; id: string; accountId?: string }[],
  options?: DeleteSessionHistoryOptions,
): Promise<{ deleted: number; failed: number }> {
  const runAgyClean = options?.runAgyClean ?? runAgyCleanCommand;
  const runOpencodeDelete = options?.runOpencodeDelete ?? runOpencodeDeleteCommand;
  let deleted = 0;
  let failed = 0;
  const agyPending: { key: string; id: string; dbPath: string }[] = [];

  for (const { cliId, id, accountId } of items) {
    const key = targetKey(cliId, id, accountId);
    const action = deleteTargets.get(key);
    if (!action) { failed++; continue; }

    if (action.kind === 'agy') {
      agyPending.push({ key, id: action.id, dbPath: action.dbPath });
      continue;
    }

    if (action.kind === 'opencode') {
      const ok = await runOpencodeDelete(action.id);
      if (ok) {
        deleteTargets.delete(key);
        opencodeDbCache.clear();
        deleted++;
      } else {
        failed++;
      }
      continue;
    }

    if (!action.targets.every(isInsideRoots)) { failed++; continue; }
    try {
      for (const target of action.targets) {
        await fs.promises.rm(target, { recursive: true, force: true });
        claudeCache.delete(target);
        codexMetaCache.delete(target);
        kimiCache.delete(path.join(target, 'state.json'));
        piCache.delete(target);
      }
      deleteTargets.delete(key);
      deleted++;
    } catch { failed++; }
  }

  if (agyPending.length > 0) {
    // 先过滤掉磁盘上已不存在的 .db（agy conversations clean 遇到任意不存在的 id 会整批失败）
    const existing: typeof agyPending = [];
    const checks = await Promise.all(agyPending.map(async (item) => ({ item, exists: await fileExists(item.dbPath) })));
    for (const { item, exists } of checks) {
      if (exists) {
        existing.push(item);
      } else {
        deleteTargets.delete(item.key);
        deleted++;
      }
    }

    // 按批次调用 agy conversations clean --yes <id...>，再逐条核对 .db 是否真正删除
    // （运行中的会话会被 agy 跳过且退出码仍为 0，必须以磁盘结果为准）
    for (let i = 0; i < existing.length; i += AGY_DELETE_BATCH_SIZE) {
      const chunk = existing.slice(i, i + AGY_DELETE_BATCH_SIZE);
      const batchOk = await runAgyClean(chunk.map((item) => item.id));
      let after = await Promise.all(chunk.map(async (item) => ({ item, stillExists: await fileExists(item.dbPath) })));

      // 若整批命令报错（如其中某条在并发下中途消失），对仍残留的条目逐条补删一次
      if (!batchOk && chunk.length > 1) {
        const survivors = after.filter((entry) => entry.stillExists).map((entry) => entry.item);
        for (const item of survivors) {
          if (await fileExists(item.dbPath)) {
            await runAgyClean([item.id]);
          }
        }
        after = await Promise.all(chunk.map(async (item) => ({ item, stillExists: await fileExists(item.dbPath) })));
      }

      for (const { item, stillExists } of after) {
        if (!stillExists) {
          deleteTargets.delete(item.key);
          deleted++;
        } else {
          failed++;
        }
      }
    }
    agyDbCache.clear();
  }

  return { deleted, failed };
}

export async function listSessionHistory(accounts: HistoryAccountRef[] = []): Promise<HistoryEntry[]> {
  const safeAccounts = Array.isArray(accounts) ? accounts : [];
  const claudeScopes = scopesForCli(path.join(home, '.claude'), 'claude', safeAccounts);
  const codexScopes = scopesForCli(path.join(home, '.codex'), 'codex', safeAccounts);
  const kimiScopes = scopesForCli(path.join(home, '.kimi-code'), 'kimi', safeAccounts);

  const roots = new Set<string>(DEFAULT_DELETE_ROOTS);
  for (const s of claudeScopes) roots.add(path.join(s.dir, 'projects'));
  for (const s of codexScopes) {
    roots.add(path.join(s.dir, 'sessions'));
    roots.add(path.join(s.dir, 'archived_sessions'));
  }
  for (const s of kimiScopes) roots.add(path.join(s.dir, 'sessions'));
  dynamicDeleteRoots = [...roots];

  const all = await Promise.all([
    ...claudeScopes.map((scope) => listClaudeScope(scope)),
    ...codexScopes.map((scope) => listCodexScope(scope)),
    ...kimiScopes.map((scope) => listKimiScope(scope)),
    listAgySessions(),
    listPiSessions(),
    listOpencodeSessions(),
  ]);
  return all.flat().sort((a, b) => b.updatedAt - a.updatedAt);
}

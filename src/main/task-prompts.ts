import fs from 'node:fs';
import readline from 'node:readline';
import { ipcMain } from 'electron';
import { normalizePathKey, readZstTail } from './fs-utils';
import { folderKey } from '../shared/paths';
import type { TaskPrompt, TaskPromptsResult } from '../shared/types';
import {
  DEFAULT_HOMES, assignSessions, claudeSessions, codexSessionsByFolder, kimiSessionsByFolder,
  parseClaudeUserLine, parseTasks, type SessionInfo, type SummaryTask,
} from './task-summary';

/** 只读会话文件末尾这么多字节，超长会话标记 truncated */
const MAX_READ_BYTES = 32 * 1024 * 1024;
const MAX_PROMPTS = 500;
const MAX_PROMPT_CHARS = 20_000;

function clipPrompt(text: string): string {
  return text.length > MAX_PROMPT_CHARS ? `${text.slice(0, MAX_PROMPT_CHARS)}…` : text;
}

/** Codex：event_msg / user_message 是用户实际输入的内容（不含系统注入的 AGENTS.md 等） */
export function parseCodexUserLine(line: string): TaskPrompt | null {
  if (!line.includes('"user_message"')) return null;
  try {
    const entry = JSON.parse(line);
    const message = entry?.payload?.message;
    if (entry?.type !== 'event_msg' || entry.payload?.type !== 'user_message' || typeof message !== 'string') return null;
    const text = message.trim();
    if (!text) return null;
    const at = typeof entry.timestamp === 'string' ? Date.parse(entry.timestamp) : NaN;
    return Number.isFinite(at) ? { text, at } : { text };
  } catch { return null; }
}

/** 逐行流式解析会话文件末尾 MAX_READ_BYTES（首行可能被截断，解析失败自动跳过），只保留最近 MAX_PROMPTS 条 */
async function collectPrompts(file: string, parse: (line: string) => TaskPrompt | null): Promise<{ prompts: TaskPrompt[]; truncated: boolean }> {
  const prompts: TaskPrompt[] = [];
  let clipped = false;
  const push = (line: string) => {
    const prompt = parse(line);
    if (!prompt) return;
    if (prompt.text.length > MAX_PROMPT_CHARS || prompts.length >= MAX_PROMPTS) clipped = true;
    prompts.push({ ...prompt, text: clipPrompt(prompt.text) });
    if (prompts.length > MAX_PROMPTS) prompts.shift();
  };
  if (file.endsWith('.zst')) {
    const text = await readZstTail(file, MAX_READ_BYTES);
    for (const line of text.split('\n')) push(line);
    return { prompts, truncated: clipped || text.length >= MAX_READ_BYTES };
  }
  const { size } = await fs.promises.stat(file);
  const start = Math.max(0, size - MAX_READ_BYTES);
  const lines = readline.createInterface({ input: fs.createReadStream(file, { start, encoding: 'utf8' }), crlfDelay: Infinity });
  for await (const line of lines) push(line);
  return { prompts, truncated: clipped || start > 0 };
}

/** 与侧栏摘要同一套归属规则，找到任务对应的会话 */
async function findTaskSession(target: SummaryTask, peers: SummaryTask[]): Promise<SessionInfo | undefined> {
  const home = target.configDir ?? DEFAULT_HOMES[target.cliId];
  const fKey = folderKey(target.cwd);
  let sessions: SessionInfo[] = [];
  if (target.cliId === 'claude') {
    sessions = await claudeSessions(home, target.cwd);
  } else {
    const earliest = Math.min(...peers.map((task) => task.createdAt));
    const wanted = new Set(peers.flatMap((task) => (task.historyId ? [task.historyId] : [])));
    const folders = new Set([fKey]);
    const grouped = target.cliId === 'codex'
      ? (await codexSessionsByFolder(home, folders, earliest, wanted, new Set())).byFolder
      : await kimiSessionsByFolder(home, folders, earliest, wanted);
    sessions = grouped.get(fKey) ?? [];
  }
  return assignSessions(peers, sessions).get(target.id);
}

/**
 * 读取任务会话里发过的提示词。raw.tasks 与 task:summaries 的参数格式相同，应包含同文件夹同 CLI 的其他任务，
 * 以便按相同规则区分会话归属。
 */
export async function readTaskPrompts(raw: unknown): Promise<TaskPromptsResult> {
  const { taskId, tasks } = (typeof raw === 'object' && raw !== null ? raw : {}) as { taskId?: unknown; tasks?: unknown };
  const parsed = parseTasks(tasks);
  const target = parsed.find((task) => task.id === taskId);
  if (!target) return { ok: false, prompts: [], error: 'unsupported' };
  const homeKey = normalizePathKey(target.configDir ?? DEFAULT_HOMES[target.cliId]);
  const peers = parsed.filter((task) => task.cliId === target.cliId
    && normalizePathKey(task.configDir ?? DEFAULT_HOMES[task.cliId]) === homeKey
    && folderKey(task.cwd) === folderKey(target.cwd));
  try {
    const session = await findTaskSession(target, peers);
    if (!session?.file) return { ok: true, prompts: [], error: 'no-session' };
    if (target.cliId === 'kimi') {
      const state = JSON.parse(await fs.promises.readFile(session.file, 'utf8'));
      const text = typeof state?.lastPrompt === 'string' ? state.lastPrompt.trim() : '';
      return { ok: true, prompts: text ? [{ text: clipPrompt(text) }] : [] };
    }
    const { prompts, truncated } = await collectPrompts(session.file, target.cliId === 'claude' ? parseClaudeUserLine : parseCodexUserLine);
    return truncated ? { ok: true, prompts, truncated } : { ok: true, prompts };
  } catch {
    return { ok: false, prompts: [], error: 'read-failed' };
  }
}

export function setupTaskPrompts(): void {
  ipcMain.handle('task:prompts', (_event, raw: unknown) => readTaskPrompts(raw));
}

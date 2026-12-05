import { ipcMain } from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { execFile } from './exec-worker';
import { isPathInside, readSlice, resolveProjectFile } from './fs-utils';
import { projectCacheDir, writeProjectCache } from './project-cache';
import { MAX_COMPARISON_BYTES, type WritingBaseline } from '../shared/writingCompare';

const runGit = promisify(execFile);
const cacheLimit = 2 * MAX_COMPARISON_BYTES;
const writing = new Set<string>();

function validText(text: unknown): text is string {
  return typeof text === 'string' && Buffer.byteLength(text) <= MAX_COMPARISON_BYTES && !/[\0\ufffd]/.test(text);
}

async function resolveMarkdown(cwd: string, candidate: unknown): Promise<string | null> {
  const file = await resolveProjectFile(cwd, candidate);
  return file && /\.(md|markdown)$/i.test(file) ? file : null;
}

async function snapshotFile(cwd: string, source: string, create: boolean): Promise<string> {
  const rel = path.relative(await fs.realpath(cwd), source);
  const key = process.platform === 'win32' ? rel.toLowerCase() : rel;
  const name = createHash('sha256').update(key).digest('hex');
  return path.join(await projectCacheDir(cwd, 'oneai-writing', create), `${name}.json`);
}

export async function saveWritingSnapshot(cwd: string, candidate: unknown, text: unknown): Promise<boolean> {
  if (!validText(text)) return false;
  try {
    const source = await resolveMarkdown(cwd, candidate);
    if (!source) return false;
    const file = await snapshotFile(cwd, source, true);
    if (writing.has(file)) return false;
    writing.add(file);
    try {
      const data = JSON.stringify({ text, savedAt: Date.now() });
      if (Buffer.byteLength(data) > cacheLimit) return false;
      await writeProjectCache(file, data);
      return true;
    } finally { writing.delete(file); }
  } catch { return false; }
}

async function readSnapshot(cwd: string, file: string): Promise<WritingBaseline | null> {
  try {
    const snapshot = await snapshotFile(cwd, file, false);
    const stat = await fs.lstat(snapshot);
    if (!stat.isFile() || stat.size > cacheLimit) return null;
    const data = JSON.parse(await readSlice(snapshot, 'head', cacheLimit + 1));
    if (!validText(data.text) || !Number.isFinite(data.savedAt) || Math.abs(data.savedAt) > 8.64e15) return null;
    return { text: data.text, savedAt: data.savedAt, source: 'snapshot' };
  } catch { return null; }
}

async function readGitBaseline(cwd: string, file: string): Promise<WritingBaseline | null> {
  try {
    const rootResult = await runGit('git', ['rev-parse', '--show-toplevel'], { cwd, timeout: 3000, maxBuffer: 8192, windowsHide: true });
    const root = await fs.realpath(rootResult.stdout.trim());
    if (!isPathInside(root, file)) return null;
    const relative = path.relative(root, file).split(path.sep).join('/');
    const { stdout } = await runGit('git', ['show', `HEAD:${relative}`], { cwd: root, timeout: 3000, maxBuffer: MAX_COMPARISON_BYTES, windowsHide: true });
    return validText(stdout) ? { source: 'git', text: stdout } : null;
  } catch { return null; }
}

export async function readWritingBaseline(cwd: string, candidate: unknown, gitOnly = false): Promise<WritingBaseline | null> {
  const file = await resolveMarkdown(cwd, candidate);
  if (!file) return null;
  return (!gitOnly && await readSnapshot(cwd, file)) || readGitBaseline(cwd, file);
}

export function setupWritingCompare(): void {
  ipcMain.handle('writing:save-snapshot', (_event, cwd, file, text) => saveWritingSnapshot(cwd, file, text));
  ipcMain.handle('writing:baseline', (_event, cwd, file, gitOnly) => readWritingBaseline(cwd, file, gitOnly === true));
}

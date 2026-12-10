import fs from 'node:fs';
import path from 'node:path';
import { ipcMain } from 'electron';
import type { HandoffFileStat, PrepareHandoffFileResult } from '../shared/types';
import { t } from './i18n';

/**
 * 一键交接的交接文件：只允许 `.tmp/handoffs/<文件名>.md`，放在任务工作目录内。
 * 目录里放一个只含 `*` 的 .gitignore，交接文件不会出现在 git status 与提交里，也不用改项目自己的 .gitignore。
 */
const HANDOFF_DIR = '.tmp/handoffs';
const HANDOFF_FILE_RE = /^\.tmp\/handoffs\/[^/\\:*?"<>|\x00-\x1f]{1,120}\.md$/;
const MAX_NAME_ATTEMPTS = 20;

function isValidHandoffPath(relPath: unknown): relPath is string {
  return typeof relPath === 'string' && HANDOFF_FILE_RE.test(relPath) && !relPath.includes('..');
}

async function isDirectory(dir: unknown): Promise<boolean> {
  if (typeof dir !== 'string' || !path.isAbsolute(dir)) return false;
  try {
    return (await fs.promises.stat(dir)).isDirectory();
  } catch {
    return false;
  }
}

async function exists(file: string): Promise<boolean> {
  try {
    await fs.promises.lstat(file);
    return true;
  } catch {
    return false;
  }
}

/** 建好交接目录与目录内 .gitignore，并返回一个当前不存在的文件路径（重名时加 -2、-3…），避免读到旧的交接文件 */
export async function prepareHandoffFile(cwd: unknown, relPath: unknown): Promise<PrepareHandoffFileResult> {
  if (!await isDirectory(cwd) || !isValidHandoffPath(relPath)) return { ok: false, error: t('交接文件路径无效') };
  const root = cwd as string;
  try {
    const dir = path.join(root, HANDOFF_DIR);
    await fs.promises.mkdir(dir, { recursive: true });
    // 目录被符号链接指到工作目录之外时不写
    const realRoot = await fs.promises.realpath(root);
    const realDir = await fs.promises.realpath(dir);
    const inside = path.relative(realRoot, realDir);
    if (inside.startsWith('..') || path.isAbsolute(inside)) {
      return { ok: false, error: t('交接文件路径无效') };
    }
    await fs.promises.writeFile(path.join(dir, '.gitignore'), '*\n', { flag: 'wx' }).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'EEXIST') throw error;
    });
    const stem = relPath.slice(0, -'.md'.length);
    for (let attempt = 1; attempt <= MAX_NAME_ATTEMPTS; attempt++) {
      const candidate = attempt === 1 ? relPath : `${stem}-${attempt}.md`;
      if (!await exists(path.join(root, candidate))) return { ok: true, path: candidate };
    }
    return { ok: false, error: t('交接文件路径无效') };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

/** 交接文件的大小与修改时间；不存在或路径不合法时返回 null */
export async function statHandoffFile(cwd: unknown, relPath: unknown): Promise<HandoffFileStat | null> {
  if (!await isDirectory(cwd) || !isValidHandoffPath(relPath)) return null;
  try {
    const stat = await fs.promises.stat(path.join(cwd as string, relPath));
    if (!stat.isFile()) return null;
    const handle = await fs.promises.open(path.join(cwd as string, relPath), 'r');
    try {
      const tail = Buffer.alloc(Math.min(stat.size, 256));
      await handle.read(tail, 0, tail.length, Math.max(0, stat.size - tail.length));
      if (!tail.toString('utf8').trimEnd().endsWith('<!-- ONEAI_HANDOFF_COMPLETE -->')) return null;
    } finally { await handle.close(); }
    return { size: stat.size, mtimeMs: stat.mtimeMs };
  } catch {
    return null;
  }
}

export function setupHandoffFiles(): void {
  ipcMain.handle('handoff:prepare', (_event, cwd: unknown, relPath: unknown) => prepareHandoffFile(cwd, relPath));
  ipcMain.handle('handoff:stat', (_event, cwd: unknown, relPath: unknown) => statHandoffFile(cwd, relPath));
}

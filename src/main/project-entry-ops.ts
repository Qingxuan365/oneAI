import { ipcMain, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { isPathInside, isSamePath } from './fs-utils';
import type { ProjectEntryKind, ProjectEntryResult } from '../shared/types';
import { t } from './i18n';

/**
 * 目录树里的新建文件 / 文件夹、重命名与删除（移到回收站）。
 * 所有路径都相对项目根目录，按 realpath 校验必须落在项目内；项目根目录本身不能重命名或删除；不覆盖已有文件。
 */

const INVALID_NAME_CHARS = /[<>:"/\\|?*\u0000-\u001f]/;
const RESERVED_NAMES = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;
const MAX_NAME_LENGTH = 255;

/** 校验单个文件名，返回错误文案；合法时返回 null */
export function validateEntryName(name: unknown): string | null {
  if (typeof name !== 'string' || !name.trim()) return t('名称不能为空');
  if (name !== name.trim()) return t('名称首尾不能有空格');
  if (name === '.' || name === '..') return t('名称不可用');
  if (name.length > MAX_NAME_LENGTH) return t('名称过长');
  if (INVALID_NAME_CHARS.test(name)) return t('名称不能包含 \\ / : * ? " < > | 等字符');
  if (/[. ]$/.test(name)) return t('名称不能以点或空格结尾');
  if (RESERVED_NAMES.test(name)) return t('名称是系统保留名');
  return null;
}

async function realRootOf(rootPath: unknown): Promise<string | null> {
  if (typeof rootPath !== 'string' || !rootPath.trim()) return null;
  try {
    const real = await fs.promises.realpath(path.resolve(rootPath.trim()));
    return (await fs.promises.stat(real)).isDirectory() ? real : null;
  } catch {
    return null;
  }
}

function cleanRel(relPath: unknown): string | null {
  if (typeof relPath !== 'string') return null;
  const rel = relPath.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  if (path.isAbsolute(rel) || rel.includes(':')) return null;
  // '.'、'..' 与空段一律拒绝：'.' 会解析成项目根目录本身
  if (rel && rel.split('/').some((part) => part === '' || part === '.' || part === '..')) return null;
  return rel;
}

/** 解析项目内的目录（'' 为根目录），返回其真实路径；超出项目或不是目录时返回 null */
async function resolveDir(realRoot: string, relDir: unknown): Promise<string | null> {
  const rel = cleanRel(relDir);
  if (rel === null) return null;
  try {
    const real = await fs.promises.realpath(path.resolve(realRoot, rel));
    if (!isSamePath(realRoot, real) && !isPathInside(realRoot, real)) return null;
    return (await fs.promises.stat(real)).isDirectory() ? real : null;
  } catch {
    return null;
  }
}

/** 解析项目内的已有条目（不能是根目录）：上级目录按 realpath 校验，条目本身不跟随符号链接 */
async function resolveEntry(realRoot: string, relPath: unknown): Promise<{ parent: string; full: string; name: string } | null> {
  const rel = cleanRel(relPath);
  if (!rel) return null;
  const parent = await resolveDir(realRoot, path.posix.dirname(rel) === '.' ? '' : path.posix.dirname(rel));
  if (!parent) return null;
  const name = path.posix.basename(rel);
  const full = path.join(parent, name);
  if (isSamePath(realRoot, full)) return null;
  try {
    await fs.promises.lstat(full);
    return { parent, full, name };
  } catch {
    return null;
  }
}

function relOf(realRoot: string, full: string): string {
  return path.relative(realRoot, full).replace(/\\/g, '/');
}

function errorText(error: unknown): string {
  const code = (error as NodeJS.ErrnoException | null)?.code;
  if (code === 'EEXIST') return t('已存在同名文件或文件夹');
  if (code === 'EPERM' || code === 'EACCES') return t('没有权限，或文件正被其他程序占用');
  if (code === 'EBUSY') return t('文件正被其他程序占用');
  return error instanceof Error ? error.message : String(error);
}

export async function createProjectEntry(rootPath: unknown, relDir: unknown, name: unknown, kind: unknown): Promise<ProjectEntryResult> {
  if (kind !== 'file' && kind !== 'dir') return { ok: false, error: t('操作无效') };
  const nameError = validateEntryName(name);
  if (nameError) return { ok: false, error: nameError };
  const realRoot = await realRootOf(rootPath);
  const dir = realRoot && await resolveDir(realRoot, relDir);
  if (!realRoot || !dir) return { ok: false, error: t('目标目录超出当前项目范围') };
  const full = path.join(dir, name as string);
  try {
    if (kind === 'dir') await fs.promises.mkdir(full);
    else await (await fs.promises.open(full, 'wx')).close();
    return { ok: true, relPath: relOf(realRoot, full), fullPath: full, kind: kind as ProjectEntryKind };
  } catch (error) {
    return { ok: false, error: errorText(error) };
  }
}

export async function renameProjectEntry(rootPath: unknown, relPath: unknown, newName: unknown): Promise<ProjectEntryResult> {
  const nameError = validateEntryName(newName);
  if (nameError) return { ok: false, error: nameError };
  const realRoot = await realRootOf(rootPath);
  const entry = realRoot && await resolveEntry(realRoot, relPath);
  if (!realRoot || !entry) return { ok: false, error: t('文件或文件夹不存在，或超出当前项目范围') };
  const target = path.join(entry.parent, newName as string);
  try {
    const stat = await fs.promises.lstat(entry.full);
    if (newName !== entry.name) {
      // 只改大小写时目标就是自身，允许；其余情况目标已存在一律拒绝，不覆盖
      const caseOnly = (newName as string).toLowerCase() === entry.name.toLowerCase();
      if (!caseOnly && await fs.promises.lstat(target).then(() => true, () => false)) return { ok: false, error: t('已存在同名文件或文件夹') };
      await fs.promises.rename(entry.full, target);
    }
    return { ok: true, relPath: relOf(realRoot, target), fullPath: target, kind: stat.isDirectory() ? 'dir' : 'file' };
  } catch (error) {
    return { ok: false, error: errorText(error) };
  }
}

/** 删除：移到系统回收站，可在回收站还原，不做永久删除 */
export async function trashProjectEntry(rootPath: unknown, relPath: unknown, trash: (full: string) => Promise<void> = (full) => shell.trashItem(full)): Promise<ProjectEntryResult> {
  const realRoot = await realRootOf(rootPath);
  const entry = realRoot && await resolveEntry(realRoot, relPath);
  if (!realRoot || !entry) return { ok: false, error: t('文件或文件夹不存在，或超出当前项目范围') };
  try {
    const stat = await fs.promises.lstat(entry.full);
    await trash(entry.full);
    return { ok: true, relPath: relOf(realRoot, entry.full), fullPath: entry.full, kind: stat.isDirectory() ? 'dir' : 'file' };
  } catch (error) {
    return { ok: false, error: errorText(error) };
  }
}

export function setupProjectEntryOps(): void {
  ipcMain.handle('fs:create-entry', (_event, rootPath: unknown, relDir: unknown, name: unknown, kind: unknown) => createProjectEntry(rootPath, relDir, name, kind));
  ipcMain.handle('fs:rename-entry', (_event, rootPath: unknown, relPath: unknown, newName: unknown) => renameProjectEntry(rootPath, relPath, newName));
  ipcMain.handle('fs:trash-entry', (_event, rootPath: unknown, relPath: unknown) => trashProjectEntry(rootPath, relPath));
}

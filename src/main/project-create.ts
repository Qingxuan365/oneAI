import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { ipcMain } from 'electron';
import type { CreateProjectOptions, CreateProjectResult, ValidateWorkspaceDirectoryResult } from '../shared/types';
import { resolveConfigDir } from './account-env';
import { t } from './i18n';

const runGit = promisify(execFile);

const INVALID_NAME_CHARS = /[<>:"/\\|?*\x00-\x1f]/;
const WINDOWS_RESERVED_NAME = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;

export type GitInitRunner = (dir: string) => Promise<void>;

function stripWrappingQuotes(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length >= 2 && ((trimmed.startsWith('"') && trimmed.endsWith('"')) || (trimmed.startsWith("'") && trimmed.endsWith("'")))) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function normalizedDirKey(dir: string): string {
  return path.resolve(dir).replace(/[\\/]+$/, '').toLowerCase();
}

export function validateProjectName(rawName: unknown): { ok: true; name: string } | { ok: false; error: string } {
  if (typeof rawName !== 'string') return { ok: false, error: t('请输入项目名称。') };
  const name = rawName.trim();
  if (!name) return { ok: false, error: t('请输入项目名称。') };
  if (name === '.' || name === '..' || INVALID_NAME_CHARS.test(name)) {
    return { ok: false, error: t('项目名称不能包含路径分隔符或特殊字符（< > : " / \\ | ? *）。') };
  }
  if (name.endsWith('.')) {
    return { ok: false, error: t('项目名称不能以点号结尾。') };
  }
  if (WINDOWS_RESERVED_NAME.test(name)) {
    return { ok: false, error: t('项目名称不能使用系统保留名称。') };
  }
  return { ok: true, name };
}

export async function validateWorkspaceDirectory(dir: unknown): Promise<ValidateWorkspaceDirectoryResult> {
  if (typeof dir !== 'string' || !dir.trim()) {
    return { ok: false, error: t('请选择或输入项目文件夹路径。') };
  }
  const resolved = resolveConfigDir(stripWrappingQuotes(dir));
  if (!resolved) {
    return { ok: false, error: t('请输入有效的绝对路径。') };
  }
  try {
    const stat = await fs.promises.stat(resolved);
    if (!stat.isDirectory()) {
      return { ok: false, error: t('所选路径不是文件夹。') };
    }
    return { ok: true, path: resolved };
  } catch {
    return { ok: false, error: t('文件夹不存在，请重新选择或检查路径。') };
  }
}

async function defaultGitInitRunner(dir: string): Promise<void> {
  await runGit('git', ['init'], { cwd: dir, windowsHide: true, timeout: 10_000 });
}

function formatErrorMessage(error: unknown): string {
  if (error instanceof Error && 'stderr' in error && typeof error.stderr === 'string' && error.stderr.trim()) {
    return error.stderr.trim();
  }
  return error instanceof Error ? error.message : String(error);
}

export async function createProjectDirectory(
  options: unknown,
  gitInitRunner: GitInitRunner = defaultGitInitRunner,
): Promise<CreateProjectResult> {
  if (!options || typeof options !== 'object') {
    return { ok: false, error: t('创建项目参数无效。') };
  }
  const { parentDir, name: rawName, initGit } = options as Partial<CreateProjectOptions>;
  const nameCheck = validateProjectName(rawName);
  if (!nameCheck.ok) return { ok: false, error: nameCheck.error };

  const parentCheck = await validateWorkspaceDirectory(parentDir);
  if (!parentCheck.ok || !parentCheck.path) {
    return { ok: false, error: parentCheck.error || t('存放位置不存在，请重新选择。') };
  }

  const targetDir = path.join(parentCheck.path, nameCheck.name);
  if (normalizedDirKey(path.dirname(targetDir)) !== normalizedDirKey(parentCheck.path)) {
    return { ok: false, error: t('项目路径无效，请检查项目名称。') };
  }

  try {
    await fs.promises.lstat(targetDir);
    return { ok: false, error: t('该位置已存在同名文件夹或文件，请更换项目名称，或切换到「打开已有文件夹」。') };
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code && code !== 'ENOENT') {
      return { ok: false, error: t('无法访问目标位置：{reason}', { reason: formatErrorMessage(err) }) };
    }
  }

  try {
    await fs.promises.mkdir(targetDir, { recursive: false });
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === 'EEXIST') {
      return { ok: false, error: t('该位置已存在同名文件夹或文件，请更换项目名称，或切换到「打开已有文件夹」。') };
    }
    return { ok: false, error: t('创建项目文件夹失败：{reason}', { reason: formatErrorMessage(err) }) };
  }

  if (initGit) {
    try {
      await gitInitRunner(targetDir);
      return { ok: true, path: targetDir, gitInitialized: true };
    } catch (err) {
      const code = (err as NodeJS.ErrnoException)?.code;
      const reason = code === 'ENOENT' ? t('未检测到 Git，请先安装 Git。') : formatErrorMessage(err);
      return {
        ok: true,
        path: targetDir,
        gitInitialized: false,
        gitWarning: t('项目文件夹已创建并加入侧栏，但 Git 初始化失败：{reason}', { reason }),
      };
    }
  }

  return { ok: true, path: targetDir, gitInitialized: false };
}

export function setupProjectCreate(): void {
  ipcMain.handle('workspace:create-project', (_event, options: unknown) => createProjectDirectory(options));
  ipcMain.handle('workspace:validate-directory', (_event, dir: unknown) => validateWorkspaceDirectory(dir));
}

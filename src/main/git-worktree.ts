import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { ipcMain } from 'electron';
import { execFile } from './exec-worker';
import { isSamePath } from './fs-utils';
import { t } from './i18n';
import type { GitWorktreeActionResult, GitWorktreeCreateResult, GitWorktreeStats, TaskWorktree } from '../shared/types';

/**
 * 任务级 Git 工作树：让多个 Agent 在同一仓库里并行改动、互不覆盖。
 * 工作树统一放在仓库旁边的 `<仓库名>.worktrees/` 目录，分支以 `oneai/` 开头；
 * 合并、删除只接受这个目录下、`oneai/` 分支的工作树，不会动用户自己建的工作树或分支。
 */
const runGit = promisify(execFile);
const GIT_TIMEOUT_MS = 20_000;
const MAX_STATS = 32;
const BRANCH_RE = /^oneai\/[A-Za-z0-9._-]+$/;

async function git(args: string[], timeout = GIT_TIMEOUT_MS): Promise<string> {
  const { stdout } = await runGit('git', args, { windowsHide: true, timeout });
  return String(stdout);
}

function gitError(error: unknown): string {
  if (error instanceof Error && 'stderr' in error && typeof error.stderr === 'string' && error.stderr.trim()) return error.stderr.trim();
  return error instanceof Error ? error.message : String(error);
}

/** 仓库 root 的工作树都放在它旁边的 `<名字>.worktrees` 目录 */
export function worktreesDirOf(root: string): string {
  return path.join(path.dirname(root), `${path.basename(root)}.worktrees`);
}

/** 任务名转成分支与目录用的短名：只留字母数字，其他字符变成连字符 */
export function worktreeSlug(title: string): string {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32).replace(/-+$/, '') || 'task';
}

/** 渲染进程传回来的工作树信息必须是 OneAI 自己创建的那种，才允许合并或删除 */
export function isManagedWorktree(value: unknown): value is TaskWorktree {
  if (!value || typeof value !== 'object') return false;
  const wt = value as Record<string, unknown>;
  const str = (v: unknown) => typeof v === 'string' && v.length > 0 && v.length < 1024;
  if (!str(wt.path) || !str(wt.root) || !str(wt.folder) || !str(wt.branch) || !str(wt.base)) return false;
  const { path: wtPath, root, branch, base } = wt as unknown as TaskWorktree;
  return path.isAbsolute(wtPath) && path.isAbsolute(root) && BRANCH_RE.test(branch) && !base.startsWith('-')
    && isSamePath(path.dirname(path.resolve(wtPath)), worktreesDirOf(path.resolve(root)));
}

async function currentBranch(dir: string): Promise<string> {
  const name = (await git(['-C', dir, 'rev-parse', '--abbrev-ref', 'HEAD'])).trim();
  return name === 'HEAD' ? (await git(['-C', dir, 'rev-parse', '--short', 'HEAD'])).trim() : name;
}

export async function createWorktree(dir: unknown, title: unknown): Promise<GitWorktreeCreateResult> {
  if (typeof dir !== 'string' || !path.isAbsolute(dir)) return { ok: false, error: t('工作目录无效') };
  let toplevel: string;
  let root: string;
  try {
    toplevel = path.resolve((await git(['-C', dir, 'rev-parse', '--show-toplevel'])).trim());
    // 若 dir 本身位于某个工作树内，用 --git-common-dir 定位主仓库根目录，避免在 .worktrees 里套娃建 .worktrees
    const commonRaw = (await git(['-C', dir, 'rev-parse', '--git-common-dir'])).trim();
    const commonDir = path.resolve(dir, commonRaw);
    root = path.basename(commonDir).toLowerCase() === '.git' ? path.dirname(commonDir) : toplevel;
  } catch {
    return { ok: false, error: t('这个文件夹不在 Git 仓库里，无法创建工作树') };
  }
  try {
    await git(['-C', root, 'rev-parse', '--verify', 'HEAD']);
  } catch {
    return { ok: false, error: t('仓库还没有任何提交，无法创建工作树') };
  }
  try {
    const base = await currentBranch(root);
    const name = `${worktreeSlug(typeof title === 'string' ? title : '')}-${randomBytes(2).toString('hex')}`;
    const branch = `oneai/${name}`;
    const wtPath = path.join(worktreesDirOf(root), name);
    await fs.promises.mkdir(path.dirname(wtPath), { recursive: true });
    await git(['-C', root, 'worktree', 'add', '-b', branch, wtPath, 'HEAD'], 60_000);
    // 在仓库子目录里新建时，任务也从工作树里对应的子目录启动
    const relative = path.relative(toplevel, path.resolve(dir));
    const nested = relative && !relative.startsWith('..') && !path.isAbsolute(relative) ? path.join(wtPath, relative) : wtPath;
    const cwd = fs.existsSync(nested) ? nested : wtPath;
    return { ok: true, cwd, worktree: { path: wtPath, root, folder: dir, branch, base } };
  } catch (error) {
    return { ok: false, error: t('创建工作树失败：{reason}', { reason: gitError(error) }) };
  }
}

export async function readWorktreeStats(wt: TaskWorktree): Promise<GitWorktreeStats | null> {
  if (!fs.existsSync(wt.path)) return null;
  try {
    const since = (await git(['-C', wt.path, 'merge-base', wt.base, 'HEAD'])).trim();
    if (!since) return null;
    const [numstat, status, count] = await Promise.all([
      git(['-C', wt.path, 'diff', '--numstat', since]),
      git(['-C', wt.path, 'status', '--porcelain', '--untracked-files=normal']),
      git(['-C', wt.path, 'rev-list', '--count', `${since}..HEAD`]),
    ]);
    let added = 0;
    let deleted = 0;
    let files = 0;
    for (const line of numstat.split(/\r?\n/)) {
      const [a, d] = line.split('\t');
      if (d === undefined) continue;
      files++;
      added += Number(a) || 0;
      deleted += Number(d) || 0;
    }
    const statusLines = status.split(/\r?\n/).filter(Boolean);
    files += statusLines.filter((line) => line.startsWith('??')).length;
    if (!/^\d+$/.test(count.trim())) return null;
    return { added, deleted, files, uncommitted: statusLines.length, commits: Number(count.trim()) };
  } catch {
    return null;
  }
}

export async function readWorktreeStatsMany(list: unknown): Promise<Record<string, GitWorktreeStats | null>> {
  const result: Record<string, GitWorktreeStats | null> = {};
  if (!Array.isArray(list)) return result;
  const valid = list.filter(isManagedWorktree).slice(0, MAX_STATS);
  const stats = await Promise.all(valid.map((wt) => readWorktreeStats(wt)));
  valid.forEach((wt, index) => { result[wt.path] = stats[index]; });
  return result;
}

async function verifyWorktree(wt: TaskWorktree): Promise<void> {
  const [branch, root, common] = await Promise.all([
    currentBranch(wt.path),
    git(['-C', wt.path, 'rev-parse', '--show-toplevel']),
    git(['-C', wt.path, 'rev-parse', '--git-common-dir']),
  ]);
  if (branch !== wt.branch || !isSamePath(root.trim(), wt.path)
    || !isSamePath(path.resolve(wt.path, common.trim()), path.join(wt.root, '.git'))) {
    throw new Error(t('工作树信息无效'));
  }
}

async function verifyMerged(wt: TaskWorktree): Promise<void> {
  if (await currentBranch(wt.root) !== wt.base) throw new Error(t('工作树信息无效'));
  await git(['-C', wt.root, 'merge-base', '--is-ancestor', 'refs/heads/' + wt.branch, 'HEAD']);
}

/** 把工作树分支合并回创建时的分支：要求工作树已提交、主工作区在该分支且没有未提交的改动；有冲突时撤销合并 */
export async function mergeWorktree(value: unknown): Promise<GitWorktreeActionResult> {
  if (!isManagedWorktree(value)) return { ok: false, error: t('工作树信息无效') };
  const wt = value;
  try {
    if (!fs.existsSync(wt.path)) return { ok: false, error: t('工作树目录不存在') };
    await verifyWorktree(wt);
    const stats = await readWorktreeStats(wt);
    if (!stats) return { ok: false, error: t('无法读取 Git 状态') };
    if (stats.uncommitted > 0) return { ok: false, error: t('工作树里还有 {n} 个未提交的文件，请先让 Agent 提交后再合并', { n: stats.uncommitted }) };
    const branch = await currentBranch(wt.root);
    if (branch !== wt.base) return { ok: false, error: t('主工作区当前在 {current} 分支，请先切回 {base} 再合并', { current: branch, base: wt.base }) };
    const dirty = (await git(['-C', wt.root, 'status', '--porcelain', '--untracked-files=no'])).trim();
    if (dirty) return { ok: false, error: t('主工作区有未提交的改动，请先提交或暂存后再合并') };
    try {
      if (stats.commits > 0) await git(['-C', wt.root, 'merge', '--no-ff', '--no-edit', 'refs/heads/' + wt.branch], 60_000);
    } catch (error) {
      await git(['-C', wt.root, 'merge', '--abort']).catch(() => '');
      return { ok: false, error: t('合并时出现冲突，已撤销这次合并，工作树保持不变：{reason}', { reason: gitError(error) }) };
    }
    await verifyMerged(wt);
    return { ok: true };
  } catch (error) {
    return { ok: false, error: gitError(error) };
  }
}

/** 自动清理必须重新核验合并结果。仅用户单独确认丢弃时允许删除未合并改动。 */
export async function removeWorktree(value: unknown, mode: 'merged' | 'discard' = 'merged'): Promise<GitWorktreeActionResult> {
  if (!isManagedWorktree(value)) return { ok: false, error: t('工作树信息无效') };
  const wt = value;
  const discard = mode === 'discard';
  try {
    await verifyWorktree(wt);
    if (!discard) {
      await verifyMerged(wt);
      const dirty = await git(['-C', wt.path, 'status', '--porcelain', '--untracked-files=normal']);
      if (dirty.trim()) return { ok: false, error: t('工作树里还有 {n} 个未提交的文件，请先让 Agent 提交后再合并', { n: dirty.trim().split('\n').length }) };
    }
    await git(['-C', wt.root, 'worktree', 'remove', ...(discard ? ['--force'] : []), wt.path], 60_000);
    await git(['-C', wt.root, 'branch', discard ? '-D' : '-d', wt.branch]);
  } catch (error) {
    return { ok: false, error: t('删除工作树失败：{reason}', { reason: gitError(error) }) };
  }
  // 最后一个工作树删掉后，顺手移除空的 .worktrees 目录
  await fs.promises.rmdir(worktreesDirOf(wt.root)).catch(() => {});
  return { ok: true };
}

export function setupGitWorktree(): void {
  ipcMain.handle('git:worktree-create', (_event, dir: unknown, title: unknown) => createWorktree(dir, title));
  ipcMain.handle('git:worktree-stats', (_event, list: unknown) => readWorktreeStatsMany(list));
  ipcMain.handle('git:worktree-merge', (_event, wt: unknown) => mergeWorktree(wt));
  ipcMain.handle('git:worktree-remove', (_event, wt: unknown, mode: unknown) => removeWorktree(wt, mode === 'discard' ? 'discard' : 'merged'));
}

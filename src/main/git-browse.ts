import { ipcMain } from 'electron';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import type { GitBrowseQuery, GitBrowseResult } from '../shared/types';
import { parseGitStatusPorcelain, readGitChangeDiff, resolveRepoRoot, repoHasHead } from './git-commit';
import { t } from './i18n';

const run = promisify(execFile);
export async function browseGit(dir: string, q: GitBrowseQuery): Promise<GitBrowseResult> {
  const invalid = { error: t('无法读取 Git 差异') };
  if (typeof dir !== 'string' || !path.isAbsolute(dir) || !q ||
      (q.hash !== undefined && (typeof q.hash !== 'string' || !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(q.hash)))) return invalid;
  try {
    const root = await resolveRepoRoot(dir);
    const git = async (...args: string[]) => (await run('git',
      ['--no-optional-locks', '--literal-pathspecs', '-C', root, '--no-pager', ...args],
      { windowsHide: true, timeout: 10000, maxBuffer: 8 * 1024 * 1024, encoding: 'utf8' })).stdout;
    if (q.kind === 'log') {
      const skip = q.skip ?? 0;
      if (!Number.isSafeInteger(skip) || skip < 0 || (q.branch && (typeof q.branch !== 'string' || /[\s~^:?*\[\\]|\.\./.test(q.branch)))) return invalid;
      const raw = await git('log', '--topo-order', '-51', '--skip=' + skip, '--date=short', '--format=%H%x00%P%x00%ad%x00%D%x00%s',
        q.branch ? 'refs/heads/' + q.branch : '--all', '--');
      return { commits: raw.trimEnd().split('\n').filter(Boolean).map(line => {
        const [hash, parents, date, refs, title] = line.split('\0');
        return { hash, date, refs, title, parents: parents.split(' ').filter(Boolean) };
      }) };
    }
    const opts = ['--no-color', '--no-ext-diff', '--no-textconv', '--no-renames'];
    const show = ['show', '--format=', '--diff-merges=first-parent', '--root', ...opts];
    if (q.kind === 'diff') {
      if (typeof q.file !== 'string' || !q.file || /(^|[\\/])\.\.([\\/]|$)|^[/\\]|:|\0/.test(q.file)) return invalid;
      if (!q.hash) return await readGitChangeDiff(root, q.file, !!q.full);
      return { diff: await git(...show, q.full ? '-U1000000' : '-U3', q.hash, '--', q.file) };
    }
    if (q.kind !== 'files') return invalid;
    const files = new Map<string, NonNullable<GitBrowseResult['files']>[number]>();
    const head = !q.hash && await repoHasHead(root);
    if (!q.hash) {
      const status = await git('status', '--porcelain=v1', '-z', '-uall');
      for (const entry of parseGitStatusPorcelain(status).entries) {
        files.set(entry.path, { path: entry.path, code: ({ modified:'M', added:'A', deleted:'D', renamed:'R', untracked:'?', conflicted:'U' })[entry.status] });
      }
    }
    const raw = q.hash ? await git(...show, '--raw', '--numstat', '-z', q.hash, '--')
      : head ? await git('diff', ...opts, '--numstat', '-z', 'HEAD', '--') : '';
    const fields = raw.split('\0');
    for (let i = 0; i < fields.length; i++) {
      const field = fields[i];
      if (field.startsWith(':')) {
        const name = fields[++i];
        files.set(name, { path: name, code: field.slice(-1) });
      } else {
        const match = /^(\d+|-)\t(\d+|-)\t([\s\S]+)$/.exec(field);
        const file = match && files.get(match[3]);
        if (file && match[1] !== '-') { file.plus = match[1]; file.minus = match[2]; }
      }
    }
    return { root, files: [...files.values()] };
  } catch (err) {
    return { error: err instanceof Error ? err.message : invalid.error };
  }
}

export function setupGitBrowse() {
  ipcMain.handle('git:browse', (_event, dir, query) => browseGit(dir, query));
}

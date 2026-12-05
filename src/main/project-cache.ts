import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { isPathInside, isSamePath } from './fs-utils';

export async function projectCacheDir(cwd: unknown, name: 'oneai-writing' | 'oneai-artifacts', create: boolean): Promise<string> {
  if (typeof cwd !== 'string' || !path.isAbsolute(cwd)) throw new Error('Invalid project directory');
  const root = await fs.realpath(cwd);
  let parent = root;
  for (const segment of ['.tmp', name]) {
    const dir = path.join(parent, segment);
    if (create) await fs.mkdir(dir).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'EEXIST') throw error;
    });
    parent = await fs.realpath(dir);
    if (!isPathInside(root, parent) || !isSamePath(dir, parent) || !(await fs.stat(parent)).isDirectory()) throw new Error('Invalid project cache');
  }
  if (create) await fs.writeFile(path.join(parent, '.gitignore'), '*\n', { flag: 'wx' }).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== 'EEXIST') throw error;
  });
  return parent;
}

export async function writeProjectCache(file: string, data: string): Promise<void> {
  const temp = path.join(path.dirname(file), `${randomUUID()}.tmp`);
  try {
    await fs.writeFile(temp, data, { flag: 'wx' });
    await fs.rename(temp, file);
  } finally {
    await fs.unlink(temp).catch(() => {});
  }
}

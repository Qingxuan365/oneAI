import { ipcMain, type WebContents } from 'electron';
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { isReviewAnnotation, MAX_ANNOTATIONS, type ReviewAnnotation } from '../shared/annotations';
import { isPathInside, isSamePath, normalizePathKey, readSlice, resolveProjectFile } from './fs-utils';
import { videoFileFrameRate } from './project-scripts';

const MAX_BYTES = 256 * 1024;
const REVIEW_DIR = '.tmp/oneai-annotations';

async function reviewDir(cwd: string, create: boolean): Promise<string> {
  if (typeof cwd !== 'string' || !path.isAbsolute(cwd)) throw new Error('Invalid project directory');
  const root = await fs.realpath(cwd);
  let parent = root;
  for (const segment of REVIEW_DIR.split('/')) {
    const dir = path.join(parent, segment);
    if (create) await fs.mkdir(dir).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'EEXIST') throw error;
    });
    parent = await fs.realpath(dir);
    if (!isPathInside(root, parent) || !isSamePath(dir, parent) || !(await fs.stat(parent)).isDirectory()) throw new Error('Invalid review directory');
  }
  return parent;
}

async function noteFile(cwd: string, candidate: string, create: boolean): Promise<string> {
  const file = await resolveProjectFile(cwd, candidate);
  if (!file) throw new Error('Invalid review target');
  const relative = path.relative(await fs.realpath(cwd), file);
  const name = createHash('sha256').update(process.platform === 'win32' ? relative.toLowerCase() : relative).digest('hex');
  return path.join(await reviewDir(cwd, create), `${name}.json`);
}

function validList(value: unknown): value is ReviewAnnotation[] {
  return Array.isArray(value) && value.length <= MAX_ANNOTATIONS && value.every(isReviewAnnotation)
    && new Set(value.map((item) => item.id)).size === value.length;
}

async function readNotes(file: string): Promise<ReviewAnnotation[]> {
  const stat = await fs.lstat(file);
  if (!stat.isFile() || stat.size > MAX_BYTES) throw new Error('Invalid review file');
  const raw = await readSlice(file, 'head', MAX_BYTES + 1);
  const items: unknown = JSON.parse(raw);
  if (!validList(items)) throw new Error('Invalid review data');
  return items;
}

export async function loadAnnotations(cwd: string, candidate: string): Promise<ReviewAnnotation[] | null> {
  try {
    return await readNotes(await noteFile(cwd, candidate, false));
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'ENOENT' ? [] : null;
  }
}

const writing = new Set<string>();

export async function saveAnnotations(cwd: string, candidate: string, items: unknown, previous: unknown): Promise<boolean> {
  if (!validList(items) || !validList(previous)) return false;
  const data = JSON.stringify(items);
  if (Buffer.byteLength(data) > MAX_BYTES) return false;
  try {
    const file = await noteFile(cwd, candidate, true);
    const key = normalizePathKey(file);
    if (writing.has(key)) return false;
    writing.add(key);
    try {
      const current = await readNotes(file).catch((error: NodeJS.ErrnoException) => {
        if (error.code === 'ENOENT') return [];
        throw error;
      });
      if (JSON.stringify(current) !== JSON.stringify(previous)) return false;
      const dir = path.dirname(file);
      await fs.writeFile(path.join(dir, '.gitignore'), '*\n', { flag: 'wx' }).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== 'EEXIST') throw error;
      });
      const temp = path.join(dir, `${randomUUID()}.tmp`);
      await fs.writeFile(temp, data, { flag: 'wx' });
      try { await fs.rename(temp, file); } finally { await fs.unlink(temp).catch(() => {}); }
      return true;
    } finally {
      writing.delete(key);
    }
  } catch {
    return false;
  }
}

async function captureAnnotationImage(sender: WebContents, cwd: string, bounds: unknown): Promise<string | null> {
  if (!bounds || typeof bounds !== 'object') return null;
  const { x, y, width, height } = bounds as Electron.Rectangle;
  if (![x, y, width, height].every(Number.isSafeInteger) || x < 0 || y < 0 || width < 1 || height < 1 || width > 3000 || height > 2000) return null;
  try {
    const image = await sender.capturePage({ x, y, width, height });
    if (image.isEmpty()) return null;
    const dir = await reviewDir(cwd, true);
    await fs.writeFile(path.join(dir, '.gitignore'), '*\n', { flag: 'wx' }).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'EEXIST') throw error;
    });
    const name = `${randomUUID()}.png`;
    await fs.writeFile(path.join(dir, name), (image.getSize().width > 1280 ? image.resize({ width: 1280 }) : image).toPNG(), { flag: 'wx' });
    return `${REVIEW_DIR}/${name}`;
  } catch {
    return null;
  }
}

export function setupAnnotationFiles(): void {
  ipcMain.handle('annotations:load', (_event, cwd, candidate) => loadAnnotations(cwd, candidate));
  ipcMain.handle('annotations:save', (_event, cwd, candidate, items, previous) => saveAnnotations(cwd, candidate, items, previous));
  ipcMain.handle('annotations:capture', (event, cwd, bounds) => captureAnnotationImage(event.sender, cwd, bounds));
  ipcMain.handle('annotations:fps', (_event, cwd, candidate) => videoFileFrameRate(cwd, candidate));
  ipcMain.handle('annotations:source-stamp', (_event, cwd, candidate) => readReviewSourceStamp(cwd, candidate));
}

export async function readReviewSourceStamp(cwd: unknown, candidate: unknown): Promise<string | null> {
  const file = await resolveProjectFile(cwd, candidate);
  if (!file) return null;
  try {
    const stat = await fs.stat(file);
    return stat.isFile() ? JSON.stringify([normalizePathKey(file), stat.size, stat.mtimeMs, stat.ctimeMs, stat.ino]) : null;
  } catch { return null; }
}

import { ipcMain } from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import type { Stats } from 'node:fs';
import { isPathInside, isSamePath, normalizePathKey, readSlice, setBoundedMap } from './fs-utils';
import { mediaKindOf } from './media-preview';
import { isImageExtension } from './file-preview';
import { projectCacheDir, writeProjectCache } from './project-cache';
import { normalizeOutputDirectory, type ArtifactKind, type ArtifactScan, type ProjectArtifact } from '../shared/projectArtifacts';

const MAX_WALK_ENTRIES = 700;
const MAX_CANDIDATES = 160;
const MAX_HISTORY = 320;
const MAX_FILE_BYTES = 512 * 1024 * 1024;
const MAX_CACHE_BYTES = 2 * 1024 * 1024 * 1024;
const MAX_INDEX_BYTES = 384 * 1024;
const SETTLE_MS = 1100;
const CACHE_PREFIX = '.tmp/oneai-artifacts/';
const CACHE_FILE = /^[a-f0-9]{40}\.[a-z0-9]{2,5}$/;

interface Candidate {
  path: string;
  kind: ArtifactKind;
  id: string;
  modifiedAt: number;
  size: number;
}

interface Observed extends Candidate { observedAt: number }
interface Archived extends Observed { cacheName: string }

interface Observation {
  seen: Map<string, { id: string; since: number }>;
  lastScan?: ArtifactScan;
  nextScanAt: number;
}

const observations = new Map<string, Observation>();
const activeProjects = new Set<string>();

function classify(file: string): ArtifactKind | null {
  return mediaKindOf(file)?.kind ?? (isImageExtension(file) ? 'image' : null);
}

function fileVersion(relative: string, stat: Stats): string {
  return createHash('sha1').update(JSON.stringify([relative, stat.size, stat.mtimeMs, stat.ctimeMs, stat.birthtimeMs, stat.ino])).digest('hex');
}

async function collect(root: string, directory: string): Promise<{ items: Candidate[]; limited: boolean }> {
  const items: Candidate[] = [];
  const queue = [{ dir: directory, depth: 0 }];
  let walked = 0;
  let limited = false;
  while (queue.length > 0 && !limited) {
    const { dir, depth } = queue.shift()!;
    const stream = await fs.opendir(dir).catch(() => null);
    if (!stream) continue;
    for await (const entry of stream) {
      walked++;
      if (walked > MAX_WALK_ENTRIES || items.length >= MAX_CANDIDATES) { limited = true; break; }
      if (entry.name.startsWith('.') || entry.name.toLowerCase() === 'node_modules') continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory() && depth < 8) {
        const real = await fs.realpath(full).catch(() => null);
        if (real && isPathInside(root, real) && isSamePath(real, full)) queue.push({ dir: real, depth: depth + 1 });
      } else if (entry.isFile()) {
        const kind = classify(full);
        if (!kind) continue;
        const stat = await fs.lstat(full).catch(() => null);
        if (!stat?.isFile() || !stat.size) continue;
        const relative = path.relative(root, full).split(path.sep).join('/');
        if (relative.length > 512) continue;
        // Copies can preserve an old mtime. Use the destination's change time as well.
        items.push({ path: relative, kind, modifiedAt: Math.max(stat.mtimeMs, stat.ctimeMs), size: stat.size, id: fileVersion(relative, stat) });
      }
    }
  }
  return { items, limited };
}

function isArchived(item: unknown): item is Archived {
  if (!item || typeof item !== 'object') return false;
  const entry = item as Archived;
  return typeof entry.path === 'string' && entry.path.length <= 512
    && normalizeOutputDirectory(path.posix.dirname(entry.path)) !== null
    && entry.kind === classify(entry.path) && ['image', 'video', 'audio'].includes(entry.kind)
    && typeof entry.id === 'string' && typeof entry.cacheName === 'string' && CACHE_FILE.test(entry.cacheName)
    && entry.cacheName === entry.id + path.extname(entry.path).toLowerCase()
    && Number.isFinite(entry.modifiedAt) && Number.isFinite(entry.observedAt) && Math.abs(entry.observedAt) <= 8.64e15
    && Number.isSafeInteger(entry.size) && entry.size > 0;
}

async function readHistory(dir: string | null): Promise<Archived[]> {
  if (!dir) return [];
  const index = path.join(dir, 'index.json');
  try {
    const stat = await fs.lstat(index);
    if (!stat.isFile() || stat.size > MAX_INDEX_BYTES) throw new Error('Invalid artifact index');
    const data: unknown = JSON.parse(await readSlice(index, 'head', MAX_INDEX_BYTES + 1));
    if (!Array.isArray(data) || data.length > MAX_HISTORY || !data.every(isArchived)) throw new Error('Invalid artifact index');
    return data;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
}

async function preserve(root: string, dir: string, item: Observed): Promise<Archived | null> {
  const full = path.join(root, item.path);
  const cacheName = item.id + path.extname(full).toLowerCase();
  const target = path.join(dir, cacheName);
  const temp = path.join(dir, `${randomUUID()}.tmp`);
  try {
    const real = await fs.realpath(full);
    if (!isPathInside(root, real) || !isSamePath(full, real) || fileVersion(item.path, await fs.lstat(real)) !== item.id) return null;
    const previous = await fs.lstat(target).catch(() => null);
    if (previous?.isFile() && previous.size === item.size) return { ...item, cacheName };
    await fs.copyFile(real, temp, fs.constants.COPYFILE_EXCL);
    if (fileVersion(item.path, await fs.lstat(real)) !== item.id) return null;
    await fs.rename(temp, target);
    return { ...item, cacheName };
  } catch { return null; }
  finally { await fs.unlink(temp).catch(() => {}); }
}

function groupArtifacts(history: Archived[], current: Observed[], prefix: string): ProjectArtifact[] {
  const groups = new Map<string, ProjectArtifact>();
  const pathKey = (file: string) => process.platform === 'win32' ? file.toLowerCase() : file;
  const directoryKey = pathKey(prefix);
  const add = (item: Observed, previewPath: string, front = false) => {
    const key = pathKey(item.path);
    const group = groups.get(key) ?? { path: item.path, kind: item.kind, versions: [] };
    groups.set(key, group);
    if (group.versions.some((version) => version.id === item.id)) return;
    const version = { id: item.id, modifiedAt: item.modifiedAt, observedAt: item.observedAt, size: item.size, previewPath };
    if (front) group.versions.unshift(version); else group.versions.push(version);
  };
  for (const item of current) add(item, item.path, true);
  for (const item of history.slice().reverse()) {
    if (pathKey(item.path).startsWith(directoryKey)) add(item, CACHE_PREFIX + item.cacheName);
  }
  return [...groups.values()].sort((a, b) => b.versions[0].observedAt - a.versions[0].observedAt || a.path.localeCompare(b.path));
}

export async function scanProjectArtifacts(cwd: string, output: unknown, now = Date.now()): Promise<ArtifactScan> {
  const invalid: ArtifactScan = { state: 'invalid', items: [], limited: false };
  const relative = normalizeOutputDirectory(output);
  if (!relative || typeof cwd !== 'string' || !path.isAbsolute(cwd)) return invalid;
  let root: string;
  try { root = await fs.realpath(cwd); } catch { return invalid; }
  const projectKey = normalizePathKey(root);
  const key = projectKey + '\0' + relative;
  const available: Observation = observations.get(key) ?? { seen: new Map(), nextScanAt: 0 };
  if (activeProjects.has(projectKey)) return { ...(available.lastScan ?? invalid), scanning: true };
  if (available.lastScan && now < available.nextScanAt) return available.lastScan;
  activeProjects.add(projectKey);
  try {
    const requested = path.join(root, relative);
    const outputDir = await fs.realpath(requested).catch(() => null);
    if (outputDir && (!isPathInside(root, outputDir) || !isSamePath(requested, outputDir) || !(await fs.stat(outputDir)).isDirectory())) return invalid;
    if (!outputDir && await fs.lstat(requested).catch(() => null)) return invalid;
    const data = outputDir ? await collect(root, outputDir) : { items: [], limited: false };
    let dir = await projectCacheDir(root, 'oneai-artifacts', false).catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return null;
      throw error;
    });
    const history = await readHistory(dir);
    const known = new Map(history.map((item) => [item.id, item]));
    const seen = new Map<string, { id: string; since: number }>();
    const current: Observed[] = [];
    const added: Archived[] = [];
    let used = history.reduce((n, item) => n + item.size, 0);
    let limited = data.limited;
    try {
      for (const item of data.items) {
        const previous = available.seen.get(item.path);
        const since = previous?.id === item.id ? previous.since : now;
        seen.set(item.path, { id: item.id, since });
        if (!known.has(item.id) && (now - since < SETTLE_MS || now - item.modifiedAt < SETTLE_MS)) continue;
        const observed = { ...item, observedAt: known.get(item.id)?.observedAt ?? since };
        current.push(observed);
        if (known.has(item.id)) continue;
        if (history.length + added.length >= MAX_HISTORY || item.size > MAX_FILE_BYTES || used + item.size > MAX_CACHE_BYTES) {
          limited = true;
          continue;
        }
        if (added.length >= 3) continue;
        dir ??= await projectCacheDir(root, 'oneai-artifacts', true);
        const preserved = await preserve(root, dir, observed);
        if (preserved) { added.push(preserved); used += preserved.size; }
        else limited = true;
      }
      if (dir && added.length) {
        const index = JSON.stringify([...history, ...added]);
        if (Buffer.byteLength(index) > MAX_INDEX_BYTES) throw new Error('Artifact index limit exceeded');
        await writeProjectCache(path.join(dir, 'index.json'), index);
      }
    } catch (error) {
      if (dir) for (const item of added) await fs.unlink(path.join(dir, item.cacheName)).catch(() => {});
      throw error;
    }
    const result: ArtifactScan = {
      state: outputDir ? 'ready' : 'missing', limited,
      items: groupArtifacts([...history, ...added], current, relative + '/'),
    };
    setBoundedMap(observations, key, { seen, lastScan: result, nextScanAt: now + SETTLE_MS }, 30);
    return result;
  } catch { return { state: 'error', items: [], limited: false }; }
  finally { activeProjects.delete(projectKey); }
}

export function setupArtifactWatch(): void {
  ipcMain.handle('artifacts:scan', (_event, cwd, output) => scanProjectArtifacts(cwd, output));
}

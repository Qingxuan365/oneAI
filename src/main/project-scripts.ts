import { ipcMain } from 'electron';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { COMPOSITION_ID, type ProjectActions, type RemotionComposition } from '../shared/projectActions';
import { hasRemotionDependency } from '../shared/workflows';
import { readSlice, resolveProjectFile } from './fs-utils';
import { mediaKindOf } from './media-preview';
import { readMp4FrameRate } from './mp4-frame-rate';

const exec = promisify(execFile);
const MAX_JSON = 256 * 1024;

function record(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

async function json(cwd: string, name: string): Promise<Record<string, unknown> | null> {
  const file = await resolveProjectFile(cwd, name);
  if (!file) {
    await fs.lstat(path.join(cwd, name));
    throw new Error('Invalid project file');
  }
  const stat = await fs.stat(file);
  if (!stat.isFile() || stat.size > MAX_JSON) throw new Error('Invalid project file');
  const parsed: unknown = JSON.parse((await readSlice(file, 'head', MAX_JSON + 1)).replace(/^\uFEFF/, ''));
  if (!record(parsed)) throw new Error('Invalid project JSON');
  return parsed;
}

export async function listProjectActions(cwd: string): Promise<ProjectActions | null> {
  if (typeof cwd !== 'string' || !path.isAbsolute(cwd)) return null;
  try {
    if (!(await fs.stat(cwd)).isDirectory()) return null;
  } catch { return null; }
  let invalidManifest = false;
  const read = (name: string) => json(cwd, name).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') invalidManifest = true;
    return null;
  });
  const [pkg, config] = await Promise.all([read('package.json'), read('oneai.json')]);
  const scripts = record(pkg?.scripts) ? Object.entries(pkg.scripts) : [];
  const actions = scripts
    .filter(([name, command]) => /^[A-Za-z0-9_][A-Za-z0-9_:.-]{0,95}$/.test(name) && typeof command === 'string' && Boolean(command.trim()))
    .slice(0, 80).map(([label]) => ({ label, command: `npm run ${label}` }));
  if (config && 'actions' in config) {
    if (!Array.isArray(config.actions)) invalidManifest = true;
    else for (const item of config.actions.slice(0, 40) as unknown[]) {
      if (record(item) && typeof item.label === 'string' && item.label.trim() && item.label.length <= 96
        && typeof item.command === 'string' && item.command.trim() && item.command.length <= 1000
        && !/[\x00-\x1f\x7f-\x9f]/.test(item.command)) {
        actions.push({ label: item.label.trim(), command: item.command.trim() });
      } else invalidManifest = true;
    }
  }
  return { actions, remotion: Boolean(pkg && hasRemotionDependency(JSON.stringify(pkg))), invalidManifest };
}

export function parseRemotionCompositions(output: string): RemotionComposition[] {
  const lines = output.replace(/\x1b\[[0-9;]*m/g, '').split(/\r?\n/);
  const header = lines.findIndex((line) => line.includes('The following compositions are available:'));
  if (header < 0) return [];
  const result: RemotionComposition[] = [];
  for (const line of lines.slice(header + 1)) {
    const match = /^\s*(\S+)\s+(?:(\d+(?:\.\d+)?)\s+)?\d+x\d+\s+(?:(\d+)\s+\([\d.]+ sec\)|(Still))\s*$/.exec(line);
    if (!match || !COMPOSITION_ID.test(match[1])) continue;
    result.push({ id: match[1], fps: match[2] ? Number(match[2]) : undefined, frames: match[4] ? 1 : Number(match[3]) });
    if (result.length >= 100) break;
  }
  return result;
}

const listing = new Set<string>();

export async function installedWindowsBrowser(): Promise<string | null> {
  if (process.platform !== 'win32') return null;
  const roots = [process.env.LOCALAPPDATA, process.env.ProgramFiles, process.env['ProgramFiles(x86)']];
  for (const root of roots) {
    if (!root || !path.isAbsolute(root)) continue;
    for (const relative of ['Google/Chrome/Application/chrome.exe', 'Microsoft/Edge/Application/msedge.exe']) {
      const file = path.join(root, relative);
      const stat = await fs.stat(file).catch(() => null);
      if (stat?.isFile()) return file;
    }
  }
  return null;
}

export async function listRemotionCompositions(cwd: string): Promise<RemotionComposition[] | null> {
  if (typeof cwd !== 'string' || !path.isAbsolute(cwd) || listing.has(cwd)) return null;
  listing.add(cwd);
  try {
    // Explicit UI action only. Resolve the locally installed CLI and pass arguments without a shell.
    const [cli, browser] = await Promise.all([
      resolveProjectFile(cwd, 'node_modules/@remotion/cli/remotion-cli.js'), installedWindowsBrowser(),
    ]);
    if (!cli || !browser) return null;
    const { stdout } = await exec('node', [cli, 'compositions', `--browser-executable=${browser}`], {
      cwd, timeout: 60_000, maxBuffer: 256 * 1024, windowsHide: true,
      env: { ...process.env, CI: '1', NO_COLOR: '1' },
    });
    return parseRemotionCompositions(stdout);
  } catch { return null; }
  finally { listing.delete(cwd); }
}

export async function videoFileFrameRate(cwd: string, candidate: string): Promise<number | null> {
  try {
    const file = await resolveProjectFile(cwd, candidate);
    if (!file || mediaKindOf(file)?.kind !== 'video') return null;
    if (/\.(mp4|m4v|mov)$/i.test(file)) return await readMp4FrameRate(file);
    const { stdout } = await exec('ffprobe', ['-v', 'error', '-protocol_whitelist', 'file,pipe', '-select_streams', 'v:0', '-show_entries',
      'stream=r_frame_rate,avg_frame_rate', '-of', 'json', file], {
      timeout: 3000, maxBuffer: 16 * 1024, windowsHide: true,
    });
    const stream = JSON.parse(stdout).streams?.[0];
    if (!stream || stream.r_frame_rate !== stream.avg_frame_rate || typeof stream.avg_frame_rate !== 'string') return null;
    const rate = /^(\d+)\/(\d+)$/.exec(stream.avg_frame_rate);
    const fps = rate ? Number(rate[1]) / Number(rate[2]) : 0;
    return fps >= 1 && fps <= 1000 ? fps : null;
  } catch { return null; }
}

export function setupProjectScripts(): void {
  ipcMain.handle('project:actions', (_event, cwd) => listProjectActions(cwd));
  ipcMain.handle('project:compositions', (_event, cwd) => listRemotionCompositions(cwd));
}

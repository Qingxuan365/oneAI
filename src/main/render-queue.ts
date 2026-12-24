import { app, ipcMain } from 'electron';
import { spawn, execFile, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { isSamePath, resolveProjectFile } from './fs-utils';
import { installedWindowsBrowser } from './project-scripts';
import { validRenderSpec, type RenderAction, type RenderJob } from '../shared/projectActions';

export function renderProgress(job: RenderJob, line: string) {
  const match = /\b(Rendered|Encoded)\s+(\d+)\s*\/\s*(\d+)/.exec(line.replace(/\x1b\[[0-9;]*m/g, ''));
  if (!match || !Number(match[3]) || Number(match[2]) > Number(match[3])) return;
  job.phase = match[1] === 'Rendered' ? 'render' : 'encode';
  job.frames = Number(match[2]);
  job.total = Number(match[3]);
}

function stopChild(child?: ChildProcess) {
  if (!child?.pid || child.exitCode !== null || child.signalCode !== null) return;
  if (process.platform === 'win32') {
    execFile('taskkill.exe', ['/T', '/F', '/PID', String(child.pid)], { windowsHide: true, timeout: 4000 },
      error => { if (error && child.exitCode === null) child.kill(); });
  } else child.kill();
}

export class RenderQueue {
  private jobs: RenderJob[] = [];
  private active?: RenderJob;
  private child?: ChildProcess;
  private stopped = false;

  request(cwd: string, action?: RenderAction): RenderJob[] | null {
    if (this.stopped || typeof cwd !== 'string' || !path.isAbsolute(cwd)) return null;
    const here = (job: RenderJob) => isSamePath(job.cwd, cwd);
    if (action) {
      const old = action.type === 'add' ? undefined : this.jobs.find(j => here(j) && j.id === action.id);
      if (action.type === 'cancel') {
        if (!old || !['queued', 'running'].includes(old.state)) return null;
        old.state = 'cancelled';
        if (old === this.active) stopChild(this.child);
      } else {
        const spec = action.type === 'add' ? action.spec : action.type === 'retry' && old && ['failed', 'cancelled'].includes(old.state) ? old : null;
        if (!spec || !validRenderSpec(spec) || this.jobs.filter(j => ['queued', 'running'].includes(j.state)).length >= 20) return null;
        const { composition, from, to } = spec;
        const id = randomUUID();
        const output = 'out/' + composition + '-' + id + '.mp4';
        this.jobs.push({ cwd, id, composition, from, to, output, state: 'queued' });
        if (this.jobs.length > 100) this.jobs.splice(this.jobs.findIndex(j => !['queued', 'running'].includes(j.state)), 1);
        this.pump();
      }
    }
    return this.jobs.filter(here).map(job => ({ ...job }));
  }

  stop() {
    this.stopped = true;
    stopChild(this.child);
  }

  private pump() {
    if (this.stopped || this.active) return;
    const job = this.jobs.find(j => j.state === 'queued');
    if (!job) return;
    this.active = job;
    job.state = 'running';
    void this.run(job).catch(() => {
      if (job.state !== 'cancelled') { job.state = 'failed'; job.error = 'process'; }
    }).finally(() => { this.child = undefined; this.active = undefined; this.pump(); });
  }

  private async run(job: RenderJob) {
    const cwd = await fs.realpath(job.cwd);
    const cli = await resolveProjectFile(cwd, 'node_modules/@remotion/cli/remotion-cli.js');
    const browser = await installedWindowsBrowser();
    if (this.stopped || job.state === 'cancelled') return;
    if (!cli || !browser) { job.state = 'failed'; job.error = 'cli'; return; }
    const output = path.join(cwd, job.output);
    const dir = path.dirname(output);
    await fs.mkdir(dir, { recursive: true });
    if (!isSamePath(dir, await fs.realpath(dir))) throw new Error('Invalid output directory');
    const args = [cli, 'render', job.composition, output, '--browser-executable=' + browser];
    if (job.from !== undefined) args.push('--frames=' + job.from + '-' + job.to);
    if (this.stopped || this.active?.state !== 'running') return;
    const code = await new Promise<number | null>((resolve, reject) => {
      const child = spawn('node', args, { cwd, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env, CI: '1', NO_COLOR: '1' } });
      this.child = child;
      for (const stream of [child.stdout, child.stderr]) {
        let tail = '';
        stream.setEncoding('utf8');
        stream.on('data', chunk => {
          const lines = (tail + chunk).split(/[\r\n]/);
          tail = lines.pop()!.slice(-256);
          for (const line of lines) renderProgress(job, line);
        });
        stream.on('end', () => renderProgress(job, tail));
      }
      child.once('error', reject);
      child.once('close', resolve);
    });
    const stat = await fs.lstat(output).catch(() => null);
    if (this.active?.state !== 'running') return;
    if (code !== 0 || !stat?.isFile() || !stat.size) {
      job.state = 'failed'; job.error = code === 0 ? 'output' : 'process';
    } else job.state = 'done';
  }
}

export function setupRenderQueue() {
  const queue = new RenderQueue();
  ipcMain.handle('render:queue', (_event, cwd, action) => queue.request(cwd, action));
  app.once('before-quit', () => queue.stop());
}

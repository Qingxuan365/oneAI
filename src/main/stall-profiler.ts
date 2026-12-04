import { Session } from 'node:inspector';
import fs from 'node:fs';
import path from 'node:path';

/**
 * 卡顿定位：主进程常驻一个低频 CPU 采样（每 5 ms 一次），每 30 秒丢弃旧数据重新开始；
 * 诊断检测到主线程阻塞时立即停下采样，统计阻塞时段内最耗时的函数写入诊断日志，并保存 .cpuprofile 供深入分析。
 * 日志只写函数名与文件名（不含完整路径），不记录任何参数或数据。
 */
const SAMPLE_INTERVAL_US = 5000;
const WINDOW_MS = 30_000;
const MIN_CAPTURE_GAP_MS = 60_000;
const KEEP_PROFILES = 5;
export const STALL_CAPTURE_MS = 800;

export interface CpuProfileNode {
  id: number;
  callFrame: { functionName: string; url: string; lineNumber: number; columnNumber: number };
  children?: number[];
}
export interface CpuProfile {
  nodes: CpuProfileNode[];
  startTime: number;
  endTime: number;
  samples?: number[];
  timeDeltas?: number[];
}
export interface StallHotspot {
  name: string;
  location: string;
  ms: number;
}
export interface StallSummary {
  sampledMs: number;
  self: StallHotspot[];
  total: StallHotspot[];
}

// 这些不是具体函数：自身耗时里保留 (program) / (garbage collector)，它们本身就是线索；累计耗时里只看真实函数
const NON_FUNCTION = new Set(['(root)', '(idle)', '(program)', '(garbage collector)']);

function frameOf(node: CpuProfileNode): { key: string; name: string; location: string } {
  const { functionName, url, lineNumber, columnNumber } = node.callFrame;
  const name = functionName || '(anonymous)';
  const file = url ? url.split(/[\\/]/).pop() ?? '' : '';
  const location = file ? `${file}:${lineNumber + 1}:${columnNumber + 1}` : '';
  return { key: `${name}@${location}`, name, location };
}

function topOf(map: Map<string, StallHotspot>, top: number): StallHotspot[] {
  return [...map.values()]
    .map((item) => ({ ...item, ms: Math.round(item.ms) }))
    .filter((item) => item.ms > 0)
    .sort((a, b) => b.ms - a.ms)
    .slice(0, top);
}

/** 只统计采样末尾 windowMs 内（即刚结束的阻塞时段）的样本 */
export function summarizeStallProfile(profile: CpuProfile, windowMs: number, top = 6): StallSummary {
  const nodes = new Map(profile.nodes.map((node) => [node.id, node]));
  const parents = new Map<number, number>();
  for (const node of profile.nodes) for (const child of node.children ?? []) parents.set(child, node.id);
  const samples = profile.samples ?? [];
  const deltas = profile.timeDeltas ?? [];
  const from = profile.endTime - windowMs * 1000;
  const self = new Map<string, StallHotspot>();
  const total = new Map<string, StallHotspot>();
  let sampledUs = 0;
  let time = profile.startTime;
  for (let i = 0; i < samples.length; i++) {
    time += deltas[i] ?? 0;
    if (time < from) continue;
    // 每个样本代表它到下一个样本之间的时间；最后一个样本按采样间隔计
    const weightUs = Math.max(0, Math.min(deltas[i + 1] ?? SAMPLE_INTERVAL_US, windowMs * 1000));
    const leaf = nodes.get(samples[i]);
    if (!leaf) continue;
    const leafFrame = frameOf(leaf);
    if (leafFrame.name === '(idle)' || leafFrame.name === '(root)') continue;
    sampledUs += weightUs;
    const selfItem = self.get(leafFrame.key) ?? { name: leafFrame.name, location: leafFrame.location, ms: 0 };
    selfItem.ms += weightUs / 1000;
    self.set(leafFrame.key, selfItem);
    const seen = new Set<string>();
    for (let id: number | undefined = leaf.id; id !== undefined; id = parents.get(id)) {
      const node = nodes.get(id);
      if (!node) break;
      const frame = frameOf(node);
      if (NON_FUNCTION.has(frame.name) || seen.has(frame.key)) continue;
      seen.add(frame.key);
      const item = total.get(frame.key) ?? { name: frame.name, location: frame.location, ms: 0 };
      item.ms += weightUs / 1000;
      total.set(frame.key, item);
    }
  }
  return { sampledMs: Math.round(sampledUs / 1000), self: topOf(self, top), total: topOf(total, top) };
}

export function formatStallSummary(summary: StallSummary): string {
  const list = (items: StallHotspot[]) => items.map((item) => `${item.name}${item.location ? ` (${item.location})` : ''} ${item.ms}ms`).join(', ') || '-';
  return `sampled ${summary.sampledMs}ms; self: ${list(summary.self)}; total: ${list(summary.total)}`;
}

export class StallProfiler {
  private session: Session | null = null;
  private startedAt = 0;
  private busy = false;
  private lastCaptureAt = 0;

  constructor(private dir: string, private log: (message: string) => void) {}

  private post<T = unknown>(method: string, params?: object): Promise<T> {
    return new Promise((resolve, reject) => {
      if (!this.session) return reject(new Error('profiler stopped'));
      this.session.post(method, params ?? {}, (error, result) => (error ? reject(error) : resolve(result as T)));
    });
  }

  async start(): Promise<void> {
    try {
      this.session = new Session();
      this.session.connect();
      await this.post('Profiler.enable');
      await this.post('Profiler.setSamplingInterval', { interval: SAMPLE_INTERVAL_US });
      await this.post('Profiler.start');
      this.startedAt = Date.now();
    } catch (error) {
      this.log(`[stall-profile] unavailable: ${error instanceof Error ? error.message : String(error)}`);
      this.stop();
    }
  }

  stop(): void {
    try { this.session?.disconnect(); } catch {}
    this.session = null;
  }

  /** 由诊断的事件循环检测定时器每次调用：阻塞足够长就采集，否则到期轮换采样窗口 */
  tick(lagMs: number): Promise<void> {
    if (!this.session || this.busy) return Promise.resolve();
    if (lagMs >= STALL_CAPTURE_MS && Date.now() - this.lastCaptureAt >= MIN_CAPTURE_GAP_MS) return this.capture(lagMs);
    if (Date.now() - this.startedAt >= WINDOW_MS) return this.restart(false).then(() => undefined);
    return Promise.resolve();
  }

  private async restart(keep: boolean): Promise<CpuProfile | null> {
    this.busy = true;
    try {
      const result = await this.post<{ profile: CpuProfile }>('Profiler.stop');
      await this.post('Profiler.start');
      this.startedAt = Date.now();
      return keep ? result.profile : null;
    } catch {
      return null;
    } finally {
      this.busy = false;
    }
  }

  private async capture(lagMs: number): Promise<void> {
    this.lastCaptureAt = Date.now();
    const profile = await this.restart(true);
    if (!profile) return;
    try {
      // 阻塞刚结束：采样末尾 lagMs 加上检测间隔的余量就是阻塞时段
      const summary = summarizeStallProfile(profile, lagMs + 300);
      const file = path.join(this.dir, `stall-${new Date().toISOString().replace(/[:.]/g, '-')}.cpuprofile`);
      await fs.promises.writeFile(file, JSON.stringify(profile));
      await this.prune();
      this.log(`[stall-profile] blocked ~${lagMs}ms; ${formatStallSummary(summary)}; saved ${path.basename(file)}`);
    } catch (error) {
      this.log(`[stall-profile] failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  private async prune(): Promise<void> {
    const files = (await fs.promises.readdir(this.dir)).filter((name) => /^stall-.*\.cpuprofile$/.test(name)).sort();
    for (const name of files.slice(0, Math.max(0, files.length - KEEP_PROFILES))) {
      await fs.promises.rm(path.join(this.dir, name), { force: true });
    }
  }
}

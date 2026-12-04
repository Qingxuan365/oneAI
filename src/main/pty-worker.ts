import { Worker } from 'node:worker_threads';
import { createRequire } from 'node:module';
import { EventEmitter } from 'node:events';
import type { IPty, IWindowsPtyForkOptions } from 'node-pty';

// One shared worker owns native PTYs, so ConPTY startup never blocks Electron's event loop.
const source = `
const { parentPort, workerData } = require('node:worker_threads');
const pty = require(workerData.modulePath);
const sessions = new Map();
const outstanding = new Map();
// 最近一次结束会话的时间：node-pty 在 kill / 退出后约 1 秒内仍在排空内部 conout worker
let lastSessionEndAt = 0;
const DRAIN_MS = 1500;
parentPort.on('message', ({ key, op, args }) => {
  try {
    if (op === 'shutdown') {
      const kills = [];
      if (sessions.size > 0) lastSessionEndAt = Date.now();
      for (const p of sessions.values()) {
        try { p.kill(); } catch {}
        if (process.platform === 'win32') {
          // Kill every process tree in parallel instead of one blocking taskkill per session.
          kills.push(new Promise((resolve) => {
            try {
              require('node:child_process').execFile('taskkill.exe', ['/T', '/F', '/PID', String(p.pid)], { windowsHide: true, timeout: 2000 }, () => resolve());
            } catch { resolve(); }
          }));
        }
      }
      // node-pty drains its nested conout worker for 1000 ms after kill.
      // Terminating this owner before that cleanup deadlocks Electron shutdown.
      // 没有活跃会话、且最近一次结束已超过排空时长时立即完成
      const drainLeft = Math.max(0, DRAIN_MS - (Date.now() - lastSessionEndAt));
      const drained = new Promise((resolve) => setTimeout(resolve, drainLeft));
      Promise.all([drained, ...kills]).then(() => {
        parentPort.postMessage({ event: 'shutdown-done' });
        parentPort.close();
      });
      return;
    }
    if (op === 'spawn') {
      const p = pty.spawn(...args);
      sessions.set(key, p);
      parentPort.postMessage({ key, event: 'ready', value: p.pid });
      p.onData(value => {
        const size = (outstanding.get(key) || 0) + value.length;
        outstanding.set(key, size);
        if (size >= 1048576) p.pause();
        parentPort.postMessage({ key, event: 'data', value });
      });
      p.onExit(value => {
        lastSessionEndAt = Date.now();
        sessions.delete(key);
        outstanding.delete(key);
        parentPort.postMessage({ key, event: 'exit', value });
      });
    } else {
      const p = sessions.get(key);
      if (p && op === 'acknowledge') {
        const size = Math.max(0, (outstanding.get(key) || 0) - args[0]);
        outstanding.set(key, size);
        if (size < 262144) p.resume();
      } else if (p) {
        if (op === 'kill') lastSessionEndAt = Date.now();
        p[op](...args);
      }
    }
  } catch (error) {
    parentPort.postMessage({ key, event: op === 'spawn' ? 'failure' : 'warning', value: error.message });
  }
});
`;

export type PtyProcess = Pick<IPty, 'pid' | 'onData' | 'onExit' | 'write' | 'resize' | 'pause' | 'resume' | 'kill'> & { acknowledge?: (size: number) => void };

let worker: Worker | undefined;
let nextKey = 0;
const clients = new Map<number, EventEmitter>();

let shuttingDown: Promise<void> | undefined;

/**
 * Asynchronously stops every PTY and the shared worker without blocking the main thread.
 * Repeated calls during shutdown share one Promise; the app should call quit again after it resolves.
 */
export function shutdownPtyWorker(): Promise<void> {
  if (shuttingDown) return shuttingDown;
  const current = worker;
  if (!current) return Promise.resolve();
  worker = undefined;
  clients.clear();
  shuttingDown = new Promise<void>((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      void current.terminate();
      resolve();
    };
    const timer = setTimeout(finish, 10_000);
    current.on('message', (message) => { if (message?.event === 'shutdown-done') finish(); });
    current.once('exit', finish);
    current.postMessage({ op: 'shutdown', args: [] });
  }).finally(() => { shuttingDown = undefined; });
  return shuttingDown;
}

export async function spawnPty(file: string, args: string[], options: IWindowsPtyForkOptions): Promise<PtyProcess> {
  if (!worker) {
    const current = new Worker(source, {
      eval: true,
      workerData: { modulePath: createRequire(import.meta.url).resolve('node-pty') },
    });
    worker = current;
    current.unref();
    current.on('message', ({ key, event, value }) => clients.get(key)?.emit(event, value));
    const fail = (error: Error) => {
      if (worker !== current) return;
      worker = undefined;
      for (const client of clients.values()) client.emit('failure', error.message);
      clients.clear();
    };
    current.on('error', fail);
    current.on('exit', (code) => fail(new Error(`PTY worker exited (${code})`)));
  }
  const current = worker;
  const key = ++nextKey;
  const events = new EventEmitter();
  events.on('warning', (message) => console.warn('[PTY worker]', message));
  clients.set(key, events);
  const send = (op: string, ...args: unknown[]) => current.postMessage({ key, op, args });
  return new Promise((resolve, reject) => {
    let ready = false;
    events.on('failure', (message: string) => {
      if (!ready) reject(new Error(message));
      else events.emit('exit', { exitCode: 1 });
      clients.delete(key);
    });
    events.once('ready', (pid: number) => {
      ready = true;
      const listen = (event: string, callback: (...args: any[]) => void) => {
        events.on(event, callback);
        return { dispose: () => events.off(event, callback) };
      };
      resolve({
        pid,
        acknowledge: (size) => send('acknowledge', size),
        onData: (callback) => listen('data', callback),
        onExit: (callback) => listen('exit', callback),
        write: (data) => send('write', data),
        resize: (cols, rows) => send('resize', cols, rows),
        pause: () => send('pause'),
        resume: () => send('resume'),
        kill: () => send('kill'),
      } as PtyProcess);
    });
    events.once('exit', () => clients.delete(key));
    send('spawn', file, args, options);
  });
}

import { Worker } from 'node:worker_threads';
import { promisify } from 'node:util';

/**
 * 在共享 worker 线程里执行 child_process.execFile。
 * Windows 上创建进程（CreateProcess）是同步的，杀毒软件扫描大体积可执行文件时可能拖到 2 秒，
 * 在主线程调用会让界面和全部 IPC 一起卡住；放进 worker 后主线程只等一条消息。
 * 对外与 Node 原生 execFile 保持一致：回调形式 (error, stdout, stderr)，promisify 后得到 { stdout, stderr }，
 * 错误对象带 code / killed / signal / cmd / stdout / stderr。只支持字符串输出与可序列化选项。
 */
const source = `
const { parentPort } = require('node:worker_threads');
const { execFile } = require('node:child_process');
parentPort.on('message', ({ id, file, args, options }) => {
  const reply = (error, stdout, stderr) => {
    parentPort.postMessage({
      id,
      error: error ? { message: error.message, code: error.code, killed: error.killed, signal: error.signal, cmd: error.cmd } : null,
      stdout: stdout == null ? '' : String(stdout),
      stderr: stderr == null ? '' : String(stderr),
    });
  };
  try {
    execFile(file, args, options, reply);
  } catch (error) {
    reply(error, '', '');
  }
});
`;

export interface ExecFileOptions {
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  timeout?: number;
  maxBuffer?: number;
  encoding?: BufferEncoding;
  windowsHide?: boolean;
}

export type ExecFileError = Error & {
  code?: string | number;
  killed?: boolean;
  signal?: NodeJS.Signals | null;
  cmd?: string;
  stdout: string;
  stderr: string;
};

type ExecFileCallback = (error: ExecFileError | null, stdout: string, stderr: string) => void;

interface WorkerReply {
  id: number;
  error: { message: string; code?: string | number; killed?: boolean; signal?: NodeJS.Signals | null; cmd?: string } | null;
  stdout: string;
  stderr: string;
}

let worker: Worker | undefined;
let nextId = 0;
const pending = new Map<number, ExecFileCallback>();

function failAll(message: string): void {
  const callbacks = [...pending.values()];
  pending.clear();
  for (const callback of callbacks) {
    callback(Object.assign(new Error(message), { stdout: '', stderr: '' }), '', '');
  }
}

function getWorker(): Worker {
  if (worker) return worker;
  const current = new Worker(source, { eval: true });
  worker = current;
  current.on('message', (reply: WorkerReply) => {
    const callback = pending.get(reply.id);
    if (!callback) return;
    pending.delete(reply.id);
    if (pending.size === 0) current.unref();
    const error = reply.error
      ? Object.assign(new Error(reply.error.message), { ...reply.error, stdout: reply.stdout, stderr: reply.stderr })
      : null;
    callback(error, reply.stdout, reply.stderr);
  });
  const drop = (message: string) => {
    if (worker !== current) return;
    worker = undefined;
    failAll(message);
  };
  current.on('error', (error) => drop(`exec worker failed: ${error.message}`));
  current.on('exit', (code) => drop(`exec worker exited with code ${code}`));
  // 挂监听会让 Worker 重新 ref，所以最后再 unref；之后只在有待完成的命令时 ref，空闲时不阻止进程退出
  current.unref();
  return current;
}

function execFileOffThread(file: string, args: readonly string[], options: ExecFileOptions | ExecFileCallback | undefined, callback?: ExecFileCallback): void {
  const done = typeof options === 'function' ? options : callback ?? (() => {});
  const opts = typeof options === 'function' || !options ? {} : options;
  const id = ++nextId;
  pending.set(id, done);
  try {
    // worker 的 process.env 是创建时的拷贝，主进程之后刷新的 PATH（如安装 CLI 后）不会同步过去，所以每次都传当前环境；
    // env 里可能有 undefined 值（如 mergeProcessEnv 去掉的变量），结构化克隆前去掉，保持与原生「未设置」一致
    const env = Object.fromEntries(Object.entries(opts.env ?? process.env).filter(([, value]) => value !== undefined));
    const current = getWorker();
    current.ref();
    current.postMessage({ id, file, args: [...args], options: { encoding: 'utf8', ...opts, env } });
  } catch (error) {
    pending.delete(id);
    if (pending.size === 0) worker?.unref();
    done(Object.assign(error instanceof Error ? error : new Error(String(error)), { stdout: '', stderr: '' }), '', '');
  }
}

type ExecFileFn = {
  (file: string, args: readonly string[], callback: ExecFileCallback): void;
  (file: string, args: readonly string[], options: ExecFileOptions, callback?: ExecFileCallback): void;
  [promisify.custom]: (file: string, args: readonly string[], options?: ExecFileOptions) => Promise<{ stdout: string; stderr: string }>;
};

export const execFile = execFileOffThread as ExecFileFn;
execFile[promisify.custom] = (file, args, options) => new Promise((resolve, reject) => {
  execFileOffThread(file, args, options, (error, stdout, stderr) => {
    if (error) reject(error);
    else resolve({ stdout, stderr });
  });
});

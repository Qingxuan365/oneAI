import { promisify } from 'node:util';
import { execFile } from './exec-worker';

/**
 * 任务正在监听的本机端口：用 netstat 列出处于监听状态的 TCP 端口及其进程，
 * 再沿进程快照（ProcessId,ParentProcessId,CreationDate,...）往上找到属于哪个任务终端。
 * 动态端口段（49152 以上）多是工具内部连接，不当作开发服务列出。
 */
const runNetstat = promisify(execFile);
const MAX_DEV_PORT = 49151;
const MAX_PORTS_PER_TASK = 6;

/**
 * 解析 `netstat -ano -p TCP` 输出：监听行的远端地址是 0.0.0.0:0 或 [::]:0，
 * 不依赖状态列文字（不同语言的系统里它会被翻译）。返回 进程 id → 端口。
 */
export function parseListeningPorts(output: string): Map<number, Set<number>> {
  const result = new Map<number, Set<number>>();
  for (const line of output.split(/\r?\n/)) {
    const m = /^\s*TCP\s+\S+:(\d+)\s+(?:0\.0\.0\.0|\[::\]|\*):0\s+\S+\s+(\d+)\s*$/i.exec(line);
    if (!m) continue;
    const port = Number(m[1]);
    const pid = Number(m[2]);
    if (!pid || !port || port > MAX_DEV_PORT) continue;
    const set = result.get(pid) ?? new Set<number>();
    set.add(port);
    result.set(pid, set);
  }
  return result;
}

/** 把监听进程归到最近的任务终端根进程；PID 被复用时（父进程比子进程晚创建）或属于 MCP 服务分支（role === 'service'）时忽略 */
export function portsByRoot(snapshot: string, roots: Iterable<number>, listeners: Map<number, Set<number>>): Map<number, number[]> {
  const rootIds = new Set(roots);
  const processes = new Map<number, { parent: number; created: bigint; role: string }>();
  for (const record of snapshot.split(';')) {
    const [id, parent, created, role = ''] = record.split(',');
    if (!/^\d+$/.test(created ?? '')) continue;
    processes.set(Number(id), { parent: Number(parent), created: BigInt(created), role });
  }
  const result = new Map<number, Set<number>>();
  for (const [pid, ports] of listeners) {
    let owner: number | null = rootIds.has(pid) ? pid : null;
    let current = processes.get(pid);
    if (current?.role === 'service') continue;
    const visited = new Set([pid]);
    while (owner === null && current && !visited.has(current.parent)) {
      visited.add(current.parent);
      const parent = processes.get(current.parent);
      // 父进程比子进程晚创建：父 PID 已被系统复用；遇到 MCP 服务分支时不当作开发服务端口
      if (parent && (parent.created > current.created || parent.role === 'service')) break;
      if (rootIds.has(current.parent)) { owner = current.parent; break; }
      if (!parent) break;
      current = parent;
    }
    if (owner === null) continue;
    const set = result.get(owner) ?? new Set<number>();
    ports.forEach((port) => set.add(port));
    result.set(owner, set);
  }
  return new Map([...result].map(([root, ports]) => [root, [...ports].sort((a, b) => a - b).slice(0, MAX_PORTS_PER_TASK)]));
}

export async function readListeningPorts(): Promise<Map<number, Set<number>>> {
  const read = async (protocol: string) => {
    try {
      const { stdout } = await runNetstat('netstat.exe', ['-ano', '-p', protocol], { windowsHide: true, timeout: 5000 });
      return String(stdout);
    } catch {
      return '';
    }
  };
  const [v4, v6] = await Promise.all([read('TCP'), read('TCPv6')]);
  return parseListeningPorts(`${v4}\n${v6}`);
}

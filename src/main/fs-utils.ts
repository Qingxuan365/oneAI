import fs from 'node:fs';
import path from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import { Decompress as ZstdDecompress } from 'fzstd';

/** 按平台归一化绝对路径比较键（Windows 下忽略大小写） */
export function normalizePathKey(target: string): string {
  const resolved = path.resolve(target);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

/** 判断两个目录路径是否指向同一位置 */
export function isSamePath(a: string, b: string): boolean {
  return normalizePathKey(a) === normalizePathKey(b);
}

/** 判断 target 是否位于 root 目录内部（基于已解析的真实路径，Windows 忽略大小写） */
export function isPathInside(root: string, target: string): boolean {
  const normRoot = normalizePathKey(root);
  const normTarget = normalizePathKey(target);
  const relative = path.relative(normRoot, normTarget);
  return relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative);
}

/** A file inside an explicitly selected project, without the preview's pasted-image exceptions. */
export async function resolveProjectFile(cwd: unknown, candidate: unknown): Promise<string | null> {
  if (typeof cwd !== 'string' || !path.isAbsolute(cwd) || typeof candidate !== 'string' || !candidate) return null;
  try {
    const root = await fs.promises.realpath(cwd);
    const file = await fs.promises.realpath(path.resolve(root, candidate));
    return isPathInside(root, file) && (await fs.promises.stat(file)).isFile() ? file : null;
  } catch {
    return null;
  }
}

/** 读取文件开头或末尾最多 bytes 字节（UTF-8） */
export async function readSlice(file: string, from: 'head' | 'tail', bytes: number): Promise<string> {
  const handle = await fs.promises.open(file, 'r');
  try {
    const { size } = await handle.stat();
    const length = Math.min(size, bytes);
    const buffer = Buffer.alloc(length);
    await handle.read(buffer, 0, length, from === 'head' ? 0 : size - length);
    return buffer.toString('utf8');
  } finally {
    await handle.close();
  }
}

/** 流式读取 .jsonl.zst 开头指定字节即中止解压，避免为提取会话元数据解压整个归档文件 */
export async function readZstHead(file: string, maxBytes: number): Promise<string> {
  const decoder = new StringDecoder('utf8');
  let out = '';
  let total = 0;
  const stream = fs.createReadStream(file, { highWaterMark: 16 * 1024 });
  try {
    const zstd = new ZstdDecompress((chunk) => {
      if (total >= maxBytes) return;
      const remain = maxBytes - total;
      const slice = chunk.byteLength > remain ? chunk.subarray(0, remain) : chunk;
      total += slice.byteLength;
      out += decoder.write(Buffer.from(slice.buffer, slice.byteOffset, slice.byteLength));
    });
    for await (const chunk of stream) {
      zstd.push(chunk as Buffer);
      if (total >= maxBytes) break;
    }
    if (total < maxBytes) zstd.push(new Uint8Array(0), true);
    out += decoder.end();
    return out;
  } finally {
    stream.destroy();
  }
}

/** 流式解压 .jsonl.zst 并仅保留末尾滑动窗口字节，用于读取归档会话的最近消息而不全量驻留内存 */
export async function readZstTail(file: string, maxBytes: number): Promise<string> {
  const chunks: Buffer[] = [];
  let buffered = 0;
  const stream = fs.createReadStream(file, { highWaterMark: 64 * 1024 });
  try {
    const zstd = new ZstdDecompress((chunk) => {
      if (chunk.byteLength === 0) return;
      const copy = Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength);
      chunks.push(copy);
      buffered += copy.length;
      while (buffered > maxBytes && chunks.length > 0) {
        const overflow = buffered - maxBytes;
        if (chunks[0].length <= overflow) {
          buffered -= chunks[0].length;
          chunks.shift();
        } else {
          chunks[0] = chunks[0].subarray(overflow);
          buffered -= overflow;
        }
      }
    });
    for await (const chunk of stream) {
      zstd.push(chunk as Buffer);
    }
    zstd.push(new Uint8Array(0), true);
    return Buffer.concat(chunks, buffered).toString('utf8');
  } finally {
    stream.destroy();
  }
}

/** 向 Map 写入键值并按插入顺序（LRU / FIFO）维持最大容量，避免超限时 clear() 造成整表缓存雪崩 */
export function setBoundedMap<K, V>(map: Map<K, V>, key: K, value: V, maxSize: number): void {
  if (map.has(key)) map.delete(key);
  map.set(key, value);
  while (map.size > maxSize) {
    const oldest = map.keys().next().value;
    if (oldest === undefined) break;
    map.delete(oldest);
  }
}

/** 逐行读取会话文件；按游标切分避免大块或超长单行产生 O(N^2) 字符串切片拷贝 */
export async function readLines(file: string, onLine: (line: string) => void): Promise<void> {
  const decoder = new StringDecoder('utf8');
  let pending = '';
  const feed = (chunk: Uint8Array) => {
    const str = decoder.write(Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength));
    const firstNl = str.indexOf('\n');
    if (firstNl < 0) {
      pending += str;
      return;
    }
    onLine(pending ? pending + str.slice(0, firstNl) : str.slice(0, firstNl));
    pending = '';
    let pos = firstNl + 1;
    let newline: number;
    while ((newline = str.indexOf('\n', pos)) >= 0) {
      onLine(str.slice(pos, newline));
      pos = newline + 1;
    }
    if (pos < str.length) pending = str.slice(pos);
  };
  const stream = fs.createReadStream(file);
  try {
    if (file.endsWith('.zst')) {
      const zstd = new ZstdDecompress((chunk) => feed(chunk));
      for await (const chunk of stream) zstd.push(chunk as Buffer);
      zstd.push(new Uint8Array(0), true);
    } else {
      for await (const chunk of stream) feed(chunk as Buffer);
    }
    pending += decoder.end();
    if (pending) onLine(pending);
  } finally {
    stream.destroy();
  }
}

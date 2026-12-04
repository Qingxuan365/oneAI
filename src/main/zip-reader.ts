import { execFile } from './exec-worker';
import fs from 'node:fs';
import { StringDecoder } from 'node:string_decoder';
import { promisify } from 'node:util';
import zlib from 'node:zlib';
import { t } from './i18n';

/**
 * 只读 zip 读取器：解析中央目录、按需解压单个条目（异步、在线程池里解压、有输出上限），或流式读取并可随时中止。
 * 供压缩包预览、Excel（xlsx）与 PPT（pptx）预览共用；不解压整个包，不写磁盘。
 */

export interface ZipEntry {
  /** 条目原始路径（统一为 / 分隔，未做层级截断） */
  name: string;
  isDir: boolean;
  size: number;
  compressedSize: number;
  method: number;
  localOffset: number;
  encrypted: boolean;
  mtime?: number;
}

export interface ZipDirectory {
  entries: ZipEntry[];
  total: number;
  parsed: number;
  encrypted: boolean;
}

const MAX_CENTRAL_DIRECTORY_BYTES = 32 * 1024 * 1024;

// ---------- 本机代码页（非 UTF-8 的 zip 文件名与 tar.exe 输出都按它解码） ----------

const CODEPAGE_LABELS: Record<string, string> = {
  '936': 'gbk', '54936': 'gb18030', '950': 'big5', '932': 'shift_jis', '949': 'euc-kr',
  '874': 'windows-874', '1250': 'windows-1250', '1251': 'windows-1251', '1252': 'windows-1252',
  '1253': 'windows-1253', '1254': 'windows-1254', '1255': 'windows-1255', '1256': 'windows-1256',
  '1257': 'windows-1257', '1258': 'windows-1258',
};
let legacyDecoderPromise: Promise<TextDecoder> | null = null;

export function legacyDecoder(): Promise<TextDecoder> {
  if (!legacyDecoderPromise) {
    legacyDecoderPromise = new Promise((resolve) => {
      const fallback = () => resolve(new TextDecoder('windows-1252'));
      if (process.platform !== 'win32') { fallback(); return; }
      try {
        execFile('reg', ['query', 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\Nls\\CodePage', '/v', 'ACP'], { windowsHide: true, timeout: 3000 }, (error, stdout) => {
          const cp = error ? '' : /ACP\s+REG_SZ\s+(\d+)/.exec(String(stdout))?.[1] ?? '';
          try { resolve(new TextDecoder(CODEPAGE_LABELS[cp] ?? 'windows-1252')); } catch { fallback(); }
        });
      } catch {
        fallback();
      }
    });
  }
  return legacyDecoderPromise;
}

const utf8Strict = new TextDecoder('utf-8', { fatal: true });
const utf8Loose = new TextDecoder('utf-8');
export function decodeName(bytes: Uint8Array, isUtf8: boolean, legacy: TextDecoder): string {
  if (isUtf8) return utf8Loose.decode(bytes);
  try { return utf8Strict.decode(bytes); } catch { return legacy.decode(bytes); }
}

// ---------- 中央目录 ----------

async function readAt(handle: fs.promises.FileHandle, position: number, length: number): Promise<Buffer> {
  const buffer = Buffer.alloc(Math.max(0, length));
  if (length <= 0) return buffer;
  const { bytesRead } = await handle.read(buffer, 0, length, position);
  return buffer.subarray(0, bytesRead);
}

function dosDateToMs(date: number, time: number): number | undefined {
  if (!date) return undefined;
  const ms = new Date(1980 + (date >> 9), ((date >> 5) & 0xf) - 1, date & 0x1f, time >> 11, (time >> 5) & 0x3f, (time & 0x1f) * 2).getTime();
  return Number.isFinite(ms) ? ms : undefined;
}

export async function readZipDirectory(filePath: string, maxEntries: number): Promise<ZipDirectory> {
  const handle = await fs.promises.open(filePath, 'r');
  try {
    const { size } = await handle.stat();
    const tailLength = Math.min(size, 65557);
    const tail = await readAt(handle, size - tailLength, tailLength);
    let eocd = -1;
    for (let i = tail.length - 22; i >= 0; i--) {
      if (tail.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error(t('不是有效的 zip 文件，或文件已损坏'));
    let total = tail.readUInt16LE(eocd + 10);
    let cdSize = tail.readUInt32LE(eocd + 12);
    let cdOffset = tail.readUInt32LE(eocd + 16);
    if (total === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) {
      // zip64：通过定位记录找到 zip64 目录结尾
      const locator = eocd - 20;
      if (locator >= 0 && tail.readUInt32LE(locator) === 0x07064b50) {
        const zip64 = await readAt(handle, Number(tail.readBigUInt64LE(locator + 8)), 56);
        if (zip64.length >= 56 && zip64.readUInt32LE(0) === 0x06064b50) {
          total = Number(zip64.readBigUInt64LE(32));
          cdSize = Number(zip64.readBigUInt64LE(40));
          cdOffset = Number(zip64.readBigUInt64LE(48));
        }
      }
    }
    const readable = Math.min(cdSize, MAX_CENTRAL_DIRECTORY_BYTES, Math.max(0, size - cdOffset));
    const cd = await readAt(handle, cdOffset, readable);
    const legacy = await legacyDecoder();
    const entries: ZipEntry[] = [];
    let encrypted = false;
    let offset = 0;
    let parsed = 0;
    while (offset + 46 <= cd.length && entries.length < maxEntries) {
      if (cd.readUInt32LE(offset) !== 0x02014b50) break;
      const flags = cd.readUInt16LE(offset + 8);
      const method = cd.readUInt16LE(offset + 10);
      const time = cd.readUInt16LE(offset + 12);
      const date = cd.readUInt16LE(offset + 14);
      let compressed = cd.readUInt32LE(offset + 20);
      let uncompressed = cd.readUInt32LE(offset + 24);
      const nameLength = cd.readUInt16LE(offset + 28);
      const extraLength = cd.readUInt16LE(offset + 30);
      const commentLength = cd.readUInt16LE(offset + 32);
      let localOffset = cd.readUInt32LE(offset + 42);
      const nameStart = offset + 46;
      if (nameStart + nameLength + extraLength > cd.length) break;
      // zip64 扩展字段：只有被置为 0xFFFFFFFF 的字段才会出现，顺序为原始大小、压缩大小、本地头偏移
      if (uncompressed === 0xffffffff || compressed === 0xffffffff || localOffset === 0xffffffff) {
        let extra = nameStart + nameLength;
        const extraEnd = extra + extraLength;
        while (extra + 4 <= extraEnd) {
          const id = cd.readUInt16LE(extra);
          const length = cd.readUInt16LE(extra + 2);
          if (id === 0x0001) {
            let field = extra + 4;
            if (uncompressed === 0xffffffff && field + 8 <= extraEnd) { uncompressed = Number(cd.readBigUInt64LE(field)); field += 8; }
            if (compressed === 0xffffffff && field + 8 <= extraEnd) { compressed = Number(cd.readBigUInt64LE(field)); field += 8; }
            if (localOffset === 0xffffffff && field + 8 <= extraEnd) { localOffset = Number(cd.readBigUInt64LE(field)); }
            break;
          }
          extra += 4 + length;
        }
      }
      const name = decodeName(cd.subarray(nameStart, nameStart + nameLength), Boolean(flags & 0x800), legacy).replace(/\\/g, '/');
      const isEncrypted = Boolean(flags & 0x1);
      if (isEncrypted) encrypted = true;
      entries.push({
        name,
        isDir: name.endsWith('/'),
        size: uncompressed,
        compressedSize: compressed,
        method,
        localOffset,
        encrypted: isEncrypted,
        mtime: dosDateToMs(date, time),
      });
      offset = nameStart + nameLength + extraLength + commentLength;
      parsed++;
    }
    return { entries, total: Math.max(total, entries.length), parsed, encrypted };
  } finally {
    await handle.close();
  }
}

// ---------- 读取单个条目 ----------

const inflateRaw = promisify(zlib.inflateRaw) as (buffer: Buffer, options: zlib.ZlibOptions) => Promise<Buffer>;

async function entryDataRange(filePath: string, entry: ZipEntry): Promise<{ start: number; end: number }> {
  if (entry.encrypted) throw new Error(t('文件已加密，无法预览'));
  if (entry.method !== 0 && entry.method !== 8) throw new Error(t('不支持的压缩方式'));
  const handle = await fs.promises.open(filePath, 'r');
  try {
    const header = await readAt(handle, entry.localOffset, 30);
    if (header.length < 30 || header.readUInt32LE(0) !== 0x04034b50) throw new Error(t('不是有效的 zip 文件，或文件已损坏'));
    const start = entry.localOffset + 30 + header.readUInt16LE(26) + header.readUInt16LE(28);
    return { start, end: start + entry.compressedSize };
  } finally {
    await handle.close();
  }
}

/** 解压读取一个条目；解压结果超过 maxBytes 时报错而不是继续占用内存（解压在线程池执行，不阻塞主进程） */
export async function readZipEntry(filePath: string, entry: ZipEntry, maxBytes: number): Promise<Buffer> {
  if (entry.size > maxBytes) throw new Error(t('文件过大，无法预览'));
  const { start, end } = await entryDataRange(filePath, entry);
  const handle = await fs.promises.open(filePath, 'r');
  let raw: Buffer;
  try {
    raw = await readAt(handle, start, end - start);
  } finally {
    await handle.close();
  }
  if (entry.method === 0) return raw.subarray(0, maxBytes);
  return inflateRaw(raw, { maxOutputLength: maxBytes });
}

/**
 * 以文本流方式读取一个条目：每解出一段就交给 onText，onText 返回 false 时立即停止读取与解压。
 * 用于大工作表：读够需要的行就停，不必解压整个文件。
 */
export async function streamZipEntryText(filePath: string, entry: ZipEntry, onText: (text: string) => boolean, timeoutMs = 8000): Promise<void> {
  const { start, end } = await entryDataRange(filePath, entry);
  if (end <= start) return;
  await new Promise<void>((resolve, reject) => {
    const source = fs.createReadStream(filePath, { start, end: end - 1, highWaterMark: 256 * 1024 });
    const inflate = entry.method === 8 ? zlib.createInflateRaw() : null;
    const output = inflate ?? source;
    const decoder = new StringDecoder('utf8');
    let done = false;
    const finish = (error?: Error) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      source.destroy();
      inflate?.destroy();
      if (error) reject(error); else resolve();
    };
    const timer = setTimeout(() => finish(), timeoutMs);
    output.on('data', (chunk: Buffer) => {
      if (done) return;
      let keepGoing = true;
      try { keepGoing = onText(decoder.write(chunk)); } catch (error) { finish(error instanceof Error ? error : new Error(String(error))); return; }
      if (!keepGoing) finish();
    });
    output.on('end', () => {
      if (done) return;
      try { onText(decoder.end()); } catch { /* 末尾残段解析失败时忽略 */ }
      finish();
    });
    output.on('error', (error: Error) => finish(error));
    source.on('error', (error) => finish(error));
    if (inflate) source.pipe(inflate);
  });
}

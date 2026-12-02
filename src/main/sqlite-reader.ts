import fs from 'node:fs';

export type SqliteValue = null | number | bigint | string | Uint8Array;
export type SqliteRow = Record<string, SqliteValue>;

const SQLITE_MAGIC = 'SQLite format 3\0';
const WAL_MAGIC_LE = 0x377f0682;
const WAL_MAGIC_BE = 0x377f0683;

interface DbMeta {
  pageSize: number;
  usableSize: number;
  encoding: 1 | 2 | 3; // 1=UTF-8, 2=UTF-16le, 3=UTF-16be
}

interface ParsedColumn {
  name: string;
  isIntegerPrimaryKey: boolean;
}

/** SQLite 官方 WAL 累积校验和：每 8 字节按 32-bit 整数累加 */
function walChecksum(buf: Buffer, offset: number, len: number, bigEndian: boolean, s0: number, s1: number): [number, number] {
  let a = s0 >>> 0;
  let b = s1 >>> 0;
  for (let i = offset; i + 8 <= offset + len; i += 8) {
    const x0 = bigEndian ? buf.readUInt32BE(i) : buf.readUInt32LE(i);
    const x1 = bigEndian ? buf.readUInt32BE(i + 4) : buf.readUInt32LE(i + 4);
    a = (a + x0 + b) >>> 0;
    b = (b + x1 + a) >>> 0;
  }
  return [a, b];
}

/** 读取并校验 WAL 文件，只提交到最后一个 dbSize > 0 的合法 commit 边界 */
async function readWalPages(walPath: string, expectedPageSize: number): Promise<Map<number, Buffer>> {
  const pages = new Map<number, Buffer>();
  let buf: Buffer;
  try {
    buf = await fs.promises.readFile(walPath);
  } catch {
    return pages;
  }
  if (buf.length < 32) return pages;

  const magic = buf.readUInt32BE(0);
  if (magic !== WAL_MAGIC_LE && magic !== WAL_MAGIC_BE) return pages;
  const bigEndian = magic === WAL_MAGIC_BE;
  const pageSize = buf.readUInt32BE(8);
  if (pageSize !== expectedPageSize) return pages;

  const salt1 = buf.readUInt32BE(16);
  const salt2 = buf.readUInt32BE(20);
  const expectedHdrCksum1 = buf.readUInt32BE(24);
  const expectedHdrCksum2 = buf.readUInt32BE(28);
  let [s0, s1] = walChecksum(buf, 0, 24, bigEndian, 0, 0);
  if (s0 !== expectedHdrCksum1 || s1 !== expectedHdrCksum2) return pages;

  const frameSize = 24 + pageSize;
  const pending = new Map<number, Buffer>();
  for (let pos = 32; pos + frameSize <= buf.length; pos += frameSize) {
    const fSalt1 = buf.readUInt32BE(pos + 8);
    const fSalt2 = buf.readUInt32BE(pos + 12);
    // salt 变化意味着旧 checkpoint 残留帧，WAL 在此结束
    if (fSalt1 !== salt1 || fSalt2 !== salt2) break;

    [s0, s1] = walChecksum(buf, pos, 8, bigEndian, s0, s1);
    [s0, s1] = walChecksum(buf, pos + 24, pageSize, bigEndian, s0, s1);
    const fCksum1 = buf.readUInt32BE(pos + 16);
    const fCksum2 = buf.readUInt32BE(pos + 20);
    if (s0 !== fCksum1 || s1 !== fCksum2) break;

    const pageNo = buf.readUInt32BE(pos);
    const dbSizeAfterCommit = buf.readUInt32BE(pos + 4);
    if (pageNo === 0) break;
    pending.set(pageNo, buf.subarray(pos + 24, pos + frameSize));

    if (dbSizeAfterCommit > 0) {
      for (const [pNo, pBuf] of pending) pages.set(pNo, pBuf);
      pending.clear();
    }
  }
  return pages;
}

/** 读取 SQLite 变长整数（最多 9 字节，第 9 字节全部 8 位为有效载荷） */
function readVarint(buf: Buffer, offset: number): { value: number; next: number } {
  let value = 0n;
  for (let i = 0; i < 8; i++) {
    if (offset + i >= buf.length) return { value: 0, next: buf.length };
    const byte = buf[offset + i];
    value = (value << 7n) | BigInt(byte & 0x7f);
    if ((byte & 0x80) === 0) {
      return { value: Number(value), next: offset + i + 1 };
    }
  }
  if (offset + 8 >= buf.length) return { value: 0, next: buf.length };
  value = (value << 8n) | BigInt(buf[offset + 8]);
  // 转为 64 位有符号（主要用于 rowid）
  const signed = BigInt.asIntN(64, value);
  return { value: Number(signed), next: offset + 9 };
}

function readSignedIntBE(buf: Buffer, offset: number, bytes: number): number | bigint {
  if (offset + bytes > buf.length) return 0;
  if (bytes === 1) return buf.readInt8(offset);
  if (bytes === 2) return buf.readInt16BE(offset);
  if (bytes === 3) {
    const v = (buf[offset] << 16) | (buf[offset + 1] << 8) | buf[offset + 2];
    return v & 0x800000 ? v | ~0xffffff : v;
  }
  if (bytes === 4) return buf.readInt32BE(offset);
  if (bytes === 6) {
    const hi = buf.readInt16BE(offset);
    const lo = buf.readUInt32BE(offset + 2);
    return hi * 0x100000000 + lo;
  }
  if (bytes === 8) {
    const bi = buf.readBigInt64BE(offset);
    if (bi >= BigInt(Number.MIN_SAFE_INTEGER) && bi <= BigInt(Number.MAX_SAFE_INTEGER)) {
      return Number(bi);
    }
    return bi;
  }
  return 0;
}

function decodeText(buf: Buffer, offset: number, len: number, encoding: 1 | 2 | 3): string {
  const slice = buf.subarray(offset, offset + len);
  if (encoding === 1) return slice.toString('utf8');
  if (encoding === 2) return slice.toString('utf16le');
  // UTF-16BE：交换高低字节后按 utf16le 解码
  const swapped = Buffer.from(slice);
  for (let i = 0; i + 1 < swapped.length; i += 2) {
    const t = swapped[i];
    swapped[i] = swapped[i + 1];
    swapped[i + 1] = t;
  }
  return swapped.toString('utf16le');
}

function parseRecord(payload: Buffer, encoding: 1 | 2 | 3): SqliteValue[] {
  if (payload.length === 0) return [];
  const hdr = readVarint(payload, 0);
  const headerEnd = hdr.value;
  if (headerEnd <= 0 || headerEnd > payload.length) return [];

  const serialTypes: number[] = [];
  let pos = hdr.next;
  while (pos < headerEnd) {
    const st = readVarint(payload, pos);
    serialTypes.push(st.value);
    pos = st.next;
  }

  const values: SqliteValue[] = [];
  let dataPos = headerEnd;
  for (const st of serialTypes) {
    if (st === 0) {
      values.push(null);
    } else if (st === 1) {
      values.push(readSignedIntBE(payload, dataPos, 1));
      dataPos += 1;
    } else if (st === 2) {
      values.push(readSignedIntBE(payload, dataPos, 2));
      dataPos += 2;
    } else if (st === 3) {
      values.push(readSignedIntBE(payload, dataPos, 3));
      dataPos += 3;
    } else if (st === 4) {
      values.push(readSignedIntBE(payload, dataPos, 4));
      dataPos += 4;
    } else if (st === 5) {
      values.push(readSignedIntBE(payload, dataPos, 6));
      dataPos += 6;
    } else if (st === 6) {
      values.push(readSignedIntBE(payload, dataPos, 8));
      dataPos += 8;
    } else if (st === 7) {
      values.push(dataPos + 8 <= payload.length ? payload.readDoubleBE(dataPos) : 0);
      dataPos += 8;
    } else if (st === 8) {
      values.push(0);
    } else if (st === 9) {
      values.push(1);
    } else if (st >= 12 && st % 2 === 0) {
      const len = (st - 12) / 2;
      values.push(Uint8Array.from(payload.subarray(dataPos, dataPos + len)));
      dataPos += len;
    } else if (st >= 13 && st % 2 === 1) {
      const len = (st - 13) / 2;
      values.push(decodeText(payload, dataPos, len, encoding));
      dataPos += len;
    } else {
      values.push(null);
    }
  }
  return values;
}

/** 从 CREATE TABLE DDL 中解析列定义（正确跳过嵌套括号、字符串与表级约束） */
export function parseCreateTableColumns(sql: string): ParsedColumn[] {
  const open = sql.indexOf('(');
  const close = sql.lastIndexOf(')');
  if (open < 0 || close <= open) return [];
  const body = sql.slice(open + 1, close);

  const parts: string[] = [];
  let start = 0;
  let depth = 0;
  let quote: string | null = null;
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (quote) {
      if (ch === quote) {
        if (body[i + 1] === quote) { i++; continue; }
        quote = null;
      } else if (quote === '[' && ch === ']') {
        quote = null;
      }
      continue;
    }
    if (ch === '"' || ch === '`' || ch === '\'') { quote = ch; continue; }
    if (ch === '[') { quote = '['; continue; }
    if (ch === '(') { depth++; continue; }
    if (ch === ')') { if (depth > 0) depth--; continue; }
    if (ch === ',' && depth === 0) {
      parts.push(body.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(body.slice(start));

  const TABLE_CONSTRAINT = /^(?:CONSTRAINT|PRIMARY|UNIQUE|CHECK|FOREIGN)\b/i;
  const cols: ParsedColumn[] = [];
  for (const rawPart of parts) {
    // 去掉行注释
    const cleaned = rawPart.replace(/--[^\r\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '').trim();
    if (!cleaned || TABLE_CONSTRAINT.test(cleaned)) continue;

    let name = '';
    let rest = '';
    const first = cleaned[0];
    if (first === '`' || first === '"' || first === '\'') {
      let end = 1;
      while (end < cleaned.length) {
        if (cleaned[end] === first) {
          if (cleaned[end + 1] === first) { end += 2; continue; }
          break;
        }
        end++;
      }
      name = cleaned.slice(1, end).replace(new RegExp(`${first}${first}`, 'g'), first);
      rest = cleaned.slice(end + 1);
    } else if (first === '[') {
      const end = cleaned.indexOf(']');
      if (end < 0) continue;
      name = cleaned.slice(1, end);
      rest = cleaned.slice(end + 1);
    } else {
      const m = cleaned.match(/^([^\s(,]+)/);
      if (!m) continue;
      name = m[1];
      rest = cleaned.slice(m[0].length);
    }

    if (!name) continue;
    const isIntegerPrimaryKey = /\bINTEGER\b[\s\S]*\bPRIMARY\s+KEY\b/i.test(rest) && !/\bDESC\b/i.test(rest);
    cols.push({ name, isIntegerPrimaryKey });
  }
  return cols;
}

class SqlitePageReader {
  private readonly cache = new Map<number, Buffer>();
  private readonly fh: fs.promises.FileHandle;
  private readonly meta: DbMeta;
  private readonly walPages: Map<number, Buffer>;

  constructor(fh: fs.promises.FileHandle, meta: DbMeta, walPages: Map<number, Buffer>) {
    this.fh = fh;
    this.meta = meta;
    this.walPages = walPages;
  }

  async readPage(pageNo: number): Promise<Buffer | null> {
    if (pageNo <= 0) return null;
    const cached = this.cache.get(pageNo);
    if (cached) return cached;
    const wal = this.walPages.get(pageNo);
    if (wal) {
      this.cache.set(pageNo, wal);
      return wal;
    }
    const buf = Buffer.alloc(this.meta.pageSize);
    const offset = (pageNo - 1) * this.meta.pageSize;
    const { bytesRead } = await this.fh.read(buf, 0, this.meta.pageSize, offset);
    if (bytesRead === 0) return null;
    this.cache.set(pageNo, buf);
    return buf;
  }

  /** 按 SQLite 表叶子 B-tree 规则组装完整 payload（必要时串接溢出页） */
  async readTableLeafPayload(page: Buffer, payloadStart: number, payloadSize: number): Promise<Buffer> {
    const U = this.meta.usableSize;
    const X = U - 35;
    if (payloadSize <= X) {
      return page.subarray(payloadStart, Math.min(page.length, payloadStart + payloadSize));
    }
    const M = Math.floor(((U - 12) * 32) / 255) - 23;
    const K = M + ((payloadSize - M) % (U - 4));
    const localSize = K <= X ? K : M;
    const chunks: Buffer[] = [page.subarray(payloadStart, Math.min(page.length, payloadStart + localSize))];
    let remaining = payloadSize - localSize;
    let overflowPageNo = payloadStart + localSize + 4 <= page.length
      ? page.readUInt32BE(payloadStart + localSize)
      : 0;

    const seen = new Set<number>();
    while (remaining > 0 && overflowPageNo > 0 && !seen.has(overflowPageNo)) {
      seen.add(overflowPageNo);
      const ovPage = await this.readPage(overflowPageNo);
      if (!ovPage) break;
      const nextPageNo = ovPage.readUInt32BE(0);
      const take = Math.min(remaining, U - 4);
      chunks.push(ovPage.subarray(4, 4 + take));
      remaining -= take;
      overflowPageNo = nextPageNo;
    }
    return Buffer.concat(chunks);
  }

  /** 扫描指定 rootpage 的全部表记录（支持 leaf 0x0d 与 interior 0x05） */
  async scanTable(rootPage: number): Promise<{ rowid: number; values: SqliteValue[] }[]> {
    const rows: { rowid: number; values: SqliteValue[] }[] = [];
    const visited = new Set<number>();
    const stack: number[] = [rootPage];

    while (stack.length > 0) {
      const pageNo = stack.pop()!;
      if (visited.has(pageNo)) continue;
      visited.add(pageNo);

      const page = await this.readPage(pageNo);
      if (!page) continue;

      const hdrOff = pageNo === 1 ? 100 : 0;
      if (hdrOff + 8 > page.length) continue;
      const pageType = page[hdrOff];
      const cellCount = page.readUInt16BE(hdrOff + 3);

      if (pageType === 0x05) {
        // Interior Table B-tree：先压入 right-most child，再逆序压入各 cell 的 left child，保证按序遍历
        const rightMost = page.readUInt32BE(hdrOff + 8);
        if (rightMost > 0) stack.push(rightMost);
        const ptrBase = hdrOff + 12;
        for (let i = cellCount - 1; i >= 0; i--) {
          if (ptrBase + i * 2 + 2 > page.length) continue;
          const cellOff = page.readUInt16BE(ptrBase + i * 2);
          if (cellOff + 4 <= page.length) {
            const leftChild = page.readUInt32BE(cellOff);
            if (leftChild > 0) stack.push(leftChild);
          }
        }
      } else if (pageType === 0x0d) {
        // Leaf Table B-tree
        const ptrBase = hdrOff + 8;
        for (let i = 0; i < cellCount; i++) {
          if (ptrBase + i * 2 + 2 > page.length) continue;
          const cellOff = page.readUInt16BE(ptrBase + i * 2);
          if (cellOff >= page.length) continue;
          const pSize = readVarint(page, cellOff);
          const rowId = readVarint(page, pSize.next);
          const payload = await this.readTableLeafPayload(page, rowId.next, pSize.value);
          const values = parseRecord(payload, this.meta.encoding);
          rows.push({ rowid: rowId.value, values });
        }
      }
    }
    return rows;
  }
}

/** 获取 SQLite 数据库及其 WAL 的合并签名，用于判断是否需要重新扫描 */
export async function getSqliteSignature(dbPath: string): Promise<string | null> {
  try {
    const dbStat = await fs.promises.stat(dbPath);
    let walSig = '0:0';
    try {
      const walStat = await fs.promises.stat(`${dbPath}-wal`);
      walSig = `${walStat.mtimeMs}:${walStat.size}`;
    } catch { /* 无 WAL 文件 */ }
    return `${dbStat.mtimeMs}:${dbStat.size}|${walSig}`;
  } catch {
    return null;
  }
}

/**
 * 只读扫描 SQLite 数据库中第一个命中的候选表（自动叠加合法的 `-wal` 帧）。
 * 全程只读、不加锁、零原生依赖；任何读取或格式异常均安全返回空结果。
 */
export async function readSqliteTable(
  dbPath: string,
  candidateTables: string[],
): Promise<{ table: string; rows: SqliteRow[] } | null> {
  let fh: fs.promises.FileHandle | null = null;
  try {
    fh = await fs.promises.open(dbPath, 'r');
    const hdr = Buffer.alloc(100);
    const { bytesRead } = await fh.read(hdr, 0, 100, 0);
    if (bytesRead < 100 || hdr.subarray(0, 16).toString('latin1') !== SQLITE_MAGIC) return null;

    const rawPageSize = hdr.readUInt16BE(16);
    const pageSize = rawPageSize === 1 ? 65536 : rawPageSize;
    if (pageSize < 512 || (pageSize & (pageSize - 1)) !== 0) return null;
    const reserved = hdr[20];
    const usableSize = pageSize - reserved;
    const rawEnc = hdr.readUInt32BE(56);
    const encoding: 1 | 2 | 3 = rawEnc === 2 ? 2 : rawEnc === 3 ? 3 : 1;

    const walPages = await readWalPages(`${dbPath}-wal`, pageSize);
    const reader = new SqlitePageReader(fh, { pageSize, usableSize, encoding }, walPages);

    // 扫描 sqlite_master（page 1），列顺序固定为：type, name, tbl_name, rootpage, sql
    const masterRows = await reader.scanTable(1);
    const tables = new Map<string, { rootPage: number; sql: string }>();
    for (const { values } of masterRows) {
      const type = values[0];
      const name = values[1];
      const rootPage = values[3];
      const sql = values[4];
      if (type === 'table' && typeof name === 'string' && typeof rootPage === 'number' && rootPage > 0 && typeof sql === 'string') {
        tables.set(name, { rootPage, sql });
      }
    }

    let pickedName: string | null = null;
    let pickedMeta: { rootPage: number; sql: string } | null = null;
    for (const name of candidateTables) {
      const found = tables.get(name);
      if (found) {
        pickedName = name;
        pickedMeta = found;
        break;
      }
    }
    if (!pickedName || !pickedMeta) return null;

    const cols = parseCreateTableColumns(pickedMeta.sql);
    const rawRows = await reader.scanTable(pickedMeta.rootPage);
    const rows: SqliteRow[] = rawRows.map(({ rowid, values }) => {
      const obj: SqliteRow = {};
      for (let i = 0; i < cols.length; i++) {
        const col = cols[i];
        const val = i < values.length ? values[i] : null;
        obj[col.name] = col.isIntegerPrimaryKey && val === null ? rowid : val;
      }
      return obj;
    });
    return { table: pickedName, rows };
  } catch {
    return null;
  } finally {
    await fh?.close().catch(() => {});
  }
}

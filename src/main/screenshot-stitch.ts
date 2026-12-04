/**
 * 长截图拼接（纯逻辑，不依赖 Electron）：输入同一选区先后截到的同尺寸 BGRA 帧，
 * 用逐行哈希找出内容向上滚动了多少行，只把新露出的行接到结果末尾。
 *
 * 选区顶部或底部不随滚动变化的部分（表头、输入框等）按「固定带」处理：比对只在中间滚动带里进行，
 * 拼接时先去掉结果末尾那段固定带，再接上新帧从「滚动带新增行」到底部的全部行，
 * 这样底部固定内容只在长图末尾出现一次。只支持向下滚动。
 */

export interface BgraFrame {
  data: Buffer;
  width: number;
  height: number;
}

export type StitchStatus = 'appended' | 'same' | 'lost' | 'full';

export interface StitchResult {
  status: StitchStatus;
  /** 本次新接上的行数 */
  added: number;
  /** 拼接结果的总高度（像素） */
  height: number;
}

interface RowInfo {
  hashes: Uint32Array;
  /** 行内（参与哈希的范围）颜色是否全部一致：纯色行不能作为对齐证据 */
  flat: Uint8Array;
}

/** 至少要有这么多「非纯色」行对得上，才认定找到了滚动距离 */
const MIN_EVIDENCE_ROWS = 6;
/** 滚动带里参与比对的非纯色行，至少这个比例要对上 */
const MIN_MATCH_RATIO = 0.9;
/** 滚动后新旧两帧至少要重叠这么多行，否则视为滚得太快、接不上 */
const MIN_OVERLAP_ROWS = 12;

/**
 * 逐行计算哈希。右侧留出一段不参与比对（滚动条的位置会随滚动变化），左侧留出几个像素防边框抖动。
 */
export function computeRowInfo(frame: BgraFrame): RowInfo {
  const { data, width, height } = frame;
  const stride = width * 4;
  const rightMargin = Math.min(32, Math.floor(width * 0.1));
  const leftMargin = Math.min(4, Math.floor(width * 0.05));
  const start = leftMargin * 4;
  const end = Math.max(start + 4, (width - rightMargin) * 4);
  const hashes = new Uint32Array(height);
  const flat = new Uint8Array(height);
  for (let y = 0; y < height; y++) {
    const offset = y * stride;
    let hash = 0x811c9dc5;
    const first = data.readUInt32LE(offset + start);
    let uniform = 1;
    for (let i = offset + start; i < offset + end; i += 4) {
      const pixel = data.readUInt32LE(i);
      if (pixel !== first) uniform = 0;
      hash = Math.imul(hash ^ pixel, 0x01000193) >>> 0;
    }
    hashes[y] = hash;
    flat[y] = uniform;
  }
  return { hashes, flat };
}

export interface ScrollMatch {
  /** 内容向上滚动的行数；0 表示没有变化 */
  dy: number;
  /** 顶部固定带的行数 */
  top: number;
  /** 底部固定带的行数 */
  bottom: number;
}

/**
 * 比较前后两帧，找出滚动距离。返回 null 表示两帧接不上（滚得太快、向上滚或画面整体变了）。
 */
export function findScrollOffset(prev: RowInfo, next: RowInfo): ScrollMatch | null {
  const height = prev.hashes.length;
  if (next.hashes.length !== height || height === 0) return null;
  let top = 0;
  while (top < height && prev.hashes[top] === next.hashes[top]) top++;
  if (top === height) return { dy: 0, top: height, bottom: 0 };
  let bottom = 0;
  while (bottom < height - top && prev.hashes[height - 1 - bottom] === next.hashes[height - 1 - bottom]) bottom++;
  const bandEnd = height - bottom;

  let best: { dy: number; matches: number; ratio: number } | null = null;
  for (let dy = 1; bandEnd - dy - top >= MIN_OVERLAP_ROWS; dy++) {
    let matches = 0;
    let mismatches = 0;
    // next 的第 y 行应等于 prev 的第 y + dy 行；只在滚动带内比对
    for (let y = top; y < bandEnd - dy; y++) {
      if (prev.flat[y + dy] && next.flat[y]) continue;
      if (prev.hashes[y + dy] === next.hashes[y]) matches++;
      else mismatches++;
    }
    if (matches < MIN_EVIDENCE_ROWS) continue;
    const ratio = matches / (matches + mismatches);
    if (ratio < MIN_MATCH_RATIO) continue;
    if (!best || ratio > best.ratio || (ratio === best.ratio && matches > best.matches)) best = { dy, matches, ratio };
  }
  return best ? { dy: best.dy, top, bottom } : null;
}

/** 把同一选区的连续帧拼成一张长图；超过像素上限后不再增长 */
export class LongScreenshotStitcher {
  readonly width: number;
  private readonly frameHeight: number;
  private readonly stride: number;
  private readonly maxRows: number;
  private rows: Buffer[] = [];
  private last: RowInfo;
  private lastFrame: BgraFrame;
  private full = false;

  constructor(first: BgraFrame, maxPixels = 32_000_000) {
    this.width = first.width;
    this.frameHeight = first.height;
    this.stride = first.width * 4;
    this.maxRows = Math.max(first.height, Math.floor(maxPixels / Math.max(1, first.width)));
    this.appendRows(first, 0, first.height);
    this.last = computeRowInfo(first);
    this.lastFrame = first;
  }

  get height(): number {
    return this.rows.length;
  }

  push(frame: BgraFrame): StitchResult {
    if (frame.width !== this.width || frame.height !== this.frameHeight) return { status: 'lost', added: 0, height: this.height };
    if (this.full) return { status: 'full', added: 0, height: this.height };
    const info = computeRowInfo(frame);
    const match = findScrollOffset(this.last, info);
    if (!match) return { status: 'lost', added: 0, height: this.height };
    if (match.dy === 0) return { status: 'same', added: 0, height: this.height };
    // 结果末尾是上一帧的底部固定带：去掉后接上新帧从新增滚动行开始到底部的所有行
    const from = this.frameHeight - match.bottom - match.dy;
    const before = this.rows.length;
    this.rows.length = Math.max(0, this.rows.length - match.bottom);
    const room = this.maxRows - this.rows.length;
    const wanted = this.frameHeight - from;
    if (wanted > room) {
      this.appendRows(frame, from, from + Math.max(0, room));
      this.full = true;
      return { status: 'full', added: this.rows.length - before, height: this.height };
    }
    this.appendRows(frame, from, this.frameHeight);
    this.last = info;
    this.lastFrame = frame;
    return { status: 'appended', added: this.rows.length - before, height: this.height };
  }

  /** 拼接结果的 BGRA 像素 */
  toBitmap(): BgraFrame {
    return { data: Buffer.concat(this.rows, this.rows.length * this.stride), width: this.width, height: this.rows.length };
  }

  /** 最近一帧（用于没有任何滚动时直接当普通截图） */
  latestFrame(): BgraFrame {
    return this.lastFrame;
  }

  private appendRows(frame: BgraFrame, from: number, to: number): void {
    for (let y = from; y < to; y++) {
      this.rows.push(Buffer.from(frame.data.subarray(y * this.stride, (y + 1) * this.stride)));
    }
  }
}

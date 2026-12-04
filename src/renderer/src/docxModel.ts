import type { DocxBlock, DocxPageSetup, DocxParagraph, DocxTable } from '../../shared/types';

const BULLETS = ['•', '◦', '▪'];

/** 默认 A4 纵向纸张与 Word 默认页边距（twips，1 英寸 = 1440 twips） */
export const DEFAULT_DOCX_PAGE: DocxPageSetup = {
  width: 11906,
  height: 16838,
  margins: [1440, 1800, 1440, 1800],
};

/** 连续阅读视图的默认换算比例：96 DPI 下 1 英寸 = 96 px = 1440 twips（1 px = 15 twips） */
export const DOCX_CONTINUOUS_PX_PER_TWIP = 1 / 15;

const MIN_PAGE_TWIPS = 2880;
const MAX_PAGE_TWIPS = 40000;

export interface DocxPageItem {
  block: DocxParagraph | DocxTable;
  blockIndex: number;
}

export interface DocxPageSlice {
  page: DocxPageSetup;
  items: DocxPageItem[];
}

export interface DocxSheetMetrics {
  aspectRatio: number;
  minHeightPx: number;
  paddingTopPx: number;
  paddingRightPx: number;
  paddingBottomPx: number;
  paddingLeftPx: number;
  contentHeightPx: number;
  pxPerTwip: number;
  landscape: boolean;
}

export interface DocxImageRenderSize {
  widthPx?: number;
  heightPx?: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/** 校验并钳位纸张尺寸与页边距，防止异常 XML 导致零宽或边距挤占正文 */
export function normalizeDocxPageSetup(page?: DocxPageSetup): DocxPageSetup {
  if (!page) return { ...DEFAULT_DOCX_PAGE, margins: [...DEFAULT_DOCX_PAGE.margins] };
  const width = clamp(Math.round(page.width || DEFAULT_DOCX_PAGE.width), MIN_PAGE_TWIPS, MAX_PAGE_TWIPS);
  const height = clamp(Math.round(page.height || DEFAULT_DOCX_PAGE.height), MIN_PAGE_TWIPS, MAX_PAGE_TWIPS);
  const raw = page.margins ?? DEFAULT_DOCX_PAGE.margins;
  const maxV = Math.round(height * 0.3);
  const maxH = Math.round(width * 0.3);
  return {
    width,
    height,
    margins: [
      clamp(Math.round(raw[0] ?? DEFAULT_DOCX_PAGE.margins[0]), 0, maxV),
      clamp(Math.round(raw[1] ?? DEFAULT_DOCX_PAGE.margins[1]), 0, maxH),
      clamp(Math.round(raw[2] ?? DEFAULT_DOCX_PAGE.margins[2]), 0, maxV),
      clamp(Math.round(raw[3] ?? DEFAULT_DOCX_PAGE.margins[3]), 0, maxH),
    ],
  };
}

/** 根据屏幕上的纸张渲染宽度，换算纸张最小高度、内边距与正文可用高度（像素） */
export function docxSheetMetrics(page: DocxPageSetup, renderWidthPx: number): DocxSheetMetrics {
  const safe = normalizeDocxPageSetup(page);
  const widthPx = Math.max(240, renderWidthPx);
  const aspectRatio = safe.width / safe.height;
  const minHeightPx = Math.round(widthPx / aspectRatio);
  const scale = widthPx / safe.width;
  const clampPadH = (twips: number) => Math.round(clamp(twips * scale, 16, widthPx * 0.16));
  const clampPadV = (twips: number) => Math.round(clamp(twips * scale, 18, minHeightPx * 0.14));
  const paddingTopPx = clampPadV(safe.margins[0]);
  const paddingRightPx = clampPadH(safe.margins[1]);
  const paddingBottomPx = Math.max(28, clampPadV(safe.margins[2]));
  const paddingLeftPx = clampPadH(safe.margins[3]);
  const contentHeightPx = Math.max(160, minHeightPx - paddingTopPx - paddingBottomPx);
  return {
    aspectRatio,
    minHeightPx,
    paddingTopPx,
    paddingRightPx,
    paddingBottomPx,
    paddingLeftPx,
    contentHeightPx,
    pxPerTwip: scale,
    landscape: safe.width > safe.height,
  };
}

/** 将 Word 图片的排版尺寸（twips）按当前缩放比例换算为 CSS 像素 */
export function docxImageRenderSize(
  size: { width?: number; height?: number },
  pxPerTwip: number,
): DocxImageRenderSize {
  if (!Number.isFinite(pxPerTwip) || pxPerTwip <= 0) return {};
  const toPx = (twips: number | undefined): number | undefined => {
    if (twips === undefined || !Number.isFinite(twips) || twips <= 0) return undefined;
    return Math.max(1, Math.round(twips * pxPerTwip));
  };
  const widthPx = toPx(size.width);
  const heightPx = toPx(size.height);
  const result: DocxImageRenderSize = {};
  if (widthPx !== undefined) result.widthPx = widthPx;
  if (heightPx !== undefined) result.heightPx = heightPx;
  return result;
}

/** 按文档里的手动分页、分节换页与 Word 软分页点，把块序列切成逻辑页 */
export function splitDocxHardPages(
  blocks: DocxBlock[],
  defaultPage?: DocxPageSetup,
): { pages: DocxPageSlice[]; hasRenderedBreaks: boolean } {
  const pages: DocxPageSlice[] = [];
  let currentSetup = normalizeDocxPageSetup(defaultPage);
  let currentItems: DocxPageItem[] = [];
  let hasRenderedBreaks = false;

  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i];
    if (block.type === 'page-break') {
      if (block.kind === 'rendered') hasRenderedBreaks = true;
      if (currentItems.length > 0) {
        pages.push({ page: currentSetup, items: currentItems });
        currentItems = [];
      }
      if (block.page) currentSetup = normalizeDocxPageSetup(block.page);
      continue;
    }
    currentItems.push({ block, blockIndex: i });
  }
  if (currentItems.length > 0) {
    pages.push({ page: currentSetup, items: currentItems });
  }
  return { pages, hasRenderedBreaks };
}

function isHeadingBlock(block: DocxParagraph | DocxTable): boolean {
  return block.type === 'paragraph' && block.style !== undefined && block.style !== 'quote';
}

/**
 * 按实测块高度把单个逻辑页自动切分为多页（仅用于无 Word 软分页点的文档）。
 * 单块超高时独占一页，不截断内容；页尾出现孤立标题时顺延到下一页开头。
 */
export function paginateItemsByHeights(
  items: DocxPageItem[],
  heights: ReadonlyMap<number, number>,
  contentHeightPx: number,
): DocxPageItem[][] {
  if (items.length === 0) return [];
  const limit = Math.max(160, contentHeightPx);
  const pages: DocxPageItem[][] = [];
  let current: DocxPageItem[] = [];
  let used = 0;

  for (const item of items) {
    const rawH = heights.get(item.blockIndex);
    const h = rawH && Number.isFinite(rawH) && rawH > 0 ? rawH : 28;
    if (current.length > 0 && used + h > limit) {
      const last = current[current.length - 1];
      const lastH = heights.get(last.blockIndex) ?? 28;
      // 孤标题保护：标题不单独留在页尾
      if (current.length >= 2 && isHeadingBlock(last.block) && lastH + h <= limit) {
        current.pop();
        pages.push(current);
        current = [last, item];
        used = lastH + h;
      } else {
        pages.push(current);
        current = [item];
        used = h;
      }
      continue;
    }
    current.push(item);
    used += h;
  }
  if (current.length > 0) pages.push(current);
  return pages;
}

/** 生成分页结果签名，用于判断重测高度后分页是否真正变化 */
export function docxPagesSignature(pages: DocxPageSlice[]): string {
  return pages.map((slice) => slice.items.map((item) => item.blockIndex).join(',')).join('|');
}

function toAlpha(n: number): string {
  let out = '';
  for (let value = n; value > 0; value = Math.floor((value - 1) / 26)) out = String.fromCharCode(97 + ((value - 1) % 26)) + out;
  return out;
}

function toRoman(n: number): string {
  const table: [number, string][] = [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']];
  let out = '';
  let value = n;
  for (const [unit, text] of table) while (value >= unit) { out += text; value -= unit; }
  return out;
}

/** 按层级轮换的编号样式：1. → a. → i. */
function orderedLabel(count: number, level: number): string {
  const style = level % 3;
  return `${style === 0 ? count : style === 1 ? toAlpha(count) : toRoman(count)}.`;
}

/**
 * 为每个块计算列表标记（非列表块为 null）。同一个列表 id 的编号跨越中间的普通段落继续累加（与 Word 一致），
 * 回到上层时清空更深层的计数。
 */
export function docxListLabels(blocks: DocxBlock[]): (string | null)[] {
  const counters = new Map<string, number[]>();
  return blocks.map((block) => {
    if (block.type !== 'paragraph' || !block.list) return null;
    const { id, ordered } = block.list;
    const level = Math.max(0, Math.min(8, block.list.level));
    if (!ordered) return BULLETS[level % BULLETS.length];
    const levels = counters.get(id) ?? [];
    levels.length = Math.max(levels.length, level + 1);
    levels[level] = (levels[level] ?? 0) + 1;
    levels.length = level + 1;
    counters.set(id, levels);
    return orderedLabel(levels[level], level);
  });
}

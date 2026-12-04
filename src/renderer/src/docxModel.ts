import type { DocxBlock } from '../../shared/types';

const BULLETS = ['•', '◦', '▪'];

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

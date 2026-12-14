/** 终端图片悬浮缩略图、已粘贴图片预览条与大图灯箱的纯逻辑（不依赖 DOM / React） */

export const TERMINAL_IMAGE_EXTENSIONS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.ico', '.svg', '.avif',
]);

export interface PastedImageItem {
  path: string;
  name: string;
  url: string;
  addedAt: number;
}

export interface HoverPopoverPos {
  left: number;
  top: number;
  placement: 'above' | 'below';
}

export const LIGHTBOX_MIN_ZOOM = 0.25;
export const LIGHTBOX_MAX_ZOOM = 5;
export const MAX_PASTED_IMAGE_TRAY = 6;

export function imagePathKey(filePath: string): string {
  return filePath.trim().replace(/\//g, '\\').toLowerCase();
}

export function isImagePath(filePath: string): boolean {
  const clean = filePath.trim().replace(/^["']+|["']+$/g, '');
  const dot = clean.lastIndexOf('.');
  if (dot <= 0) return false;
  return TERMINAL_IMAGE_EXTENSIONS.has(clean.slice(dot).toLowerCase());
}

export function imageFileName(filePath: string): string {
  const clean = filePath.trim().replace(/[\\/]+$/, '');
  const idx = Math.max(clean.lastIndexOf('\\'), clean.lastIndexOf('/'));
  return idx >= 0 ? clean.slice(idx + 1) : clean;
}

/** 从 insertTextToTerminal 传入的单条带引号/空格路径文本中提取图片路径（多路径或普通文本返回 null） */
export function extractSingleInsertedImagePath(text: string): string | null {
  const trimmed = text.trim();
  if (!trimmed || /[\r\n]/.test(trimmed)) return null;
  let candidate = trimmed;
  if ((candidate.startsWith('"') && candidate.endsWith('"')) || (candidate.startsWith("'") && candidate.endsWith("'"))) {
    candidate = candidate.slice(1, -1).trim();
  } else if (/\s/.test(candidate)) {
    return null;
  }
  if (!candidate || !isImagePath(candidate)) return null;
  // 排除把多条路径拼在一起的情况
  if (candidate.includes('"') || candidate.includes("'")) return null;
  return candidate;
}

export function upsertPastedImage(
  list: readonly PastedImageItem[],
  item: PastedImageItem,
  maxItems = MAX_PASTED_IMAGE_TRAY,
): PastedImageItem[] {
  const key = imagePathKey(item.path);
  const next = list.filter((entry) => imagePathKey(entry.path) !== key);
  next.push(item);
  return next.length > maxItems ? next.slice(next.length - maxItems) : next;
}

export function removePastedImage(
  list: readonly PastedImageItem[],
  targetPath: string,
): PastedImageItem[] {
  const key = imagePathKey(targetPath);
  return list.filter((entry) => imagePathKey(entry.path) !== key);
}

/** 计算悬浮缩略图在终端容器内的安全坐标：优先放在文件名正上方，上方不够时自动翻到下方 */
export function computeHoverPopoverPos(
  anchor: { x: number; y: number },
  container: { width: number; height: number },
  card: { width: number; height: number },
  margin = 12,
): HoverPopoverPos {
  const gapAbove = 14;
  const gapBelow = 18;
  const maxLeft = Math.max(margin, container.width - card.width - margin);
  const left = Math.min(Math.max(anchor.x - card.width / 2, margin), maxLeft);

  const aboveTop = anchor.y - card.height - gapAbove;
  if (aboveTop >= margin) {
    return { left, top: aboveTop, placement: 'above' };
  }
  const belowTop = Math.min(anchor.y + gapBelow, Math.max(margin, container.height - card.height - margin));
  return { left, top: belowTop, placement: 'below' };
}

export function clampLightboxZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1;
  return Math.min(LIGHTBOX_MAX_ZOOM, Math.max(LIGHTBOX_MIN_ZOOM, Math.round(zoom * 100) / 100));
}

export interface DraftImageRemovalPlan {
  nextDraft: string;
  sequence: string;
}

function buildPathSearchNeedles(candidates: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const push = (value: string) => {
    const s = value.trim();
    if (!s || seen.has(s)) return;
    seen.add(s);
    out.push(s);
  };
  for (const raw of candidates) {
    if (!raw) continue;
    const trimmed = raw.trim();
    const unquoted = trimmed.replace(/^["']+|["']+$/g, '');
    const slash = unquoted.replace(/\\/g, '/');
    const backslash = unquoted.replace(/\//g, '\\');
    // 优先匹配带引号的完整形式，避免删完留下孤立引号
    push(`"${unquoted}"`);
    push(`'${unquoted}'`);
    push(`"${backslash}"`);
    push(`"${slash}"`);
    push(trimmed);
    push(unquoted);
    push(backslash);
    push(slash);
  }
  return out.sort((a, b) => b.length - a.length);
}

/**
 * 规划如何从当前未提交的 CLI 输入框草稿中精准删掉指定图片路径：
 * 仅处理当前最后一行（避免多行跨行方向键在不同 CLI 下行为不一致），
 * 用「左移到目标末尾 -> 退格删掉目标 -> 右移回行尾」的转义序列实现，兼容各类 CLI 与 shell。
 */
export function planDraftImageRemoval(
  draftText: string,
  candidates: readonly string[],
): DraftImageRemovalPlan | null {
  if (!draftText) return null;
  const lastNewline = draftText.lastIndexOf('\n');
  const lineStart = lastNewline + 1;
  const currentLine = draftText.slice(lineStart);
  if (!currentLine) return null;

  const lowerLine = currentLine.toLowerCase();
  const needles = buildPathSearchNeedles(candidates);

  let matchIndex = -1;
  let matchLen = 0;
  for (const needle of needles) {
    const idx = lowerLine.lastIndexOf(needle.toLowerCase());
    if (idx >= 0) {
      matchIndex = idx;
      matchLen = needle.length;
      break;
    }
  }
  if (matchIndex < 0 || matchLen === 0) return null;

  let start = matchIndex;
  let end = matchIndex + matchLen;
  // 若外侧紧贴成对引号但未包含在 needle 中，一并吸收
  if (start > 0 && end < currentLine.length) {
    const before = currentLine[start - 1];
    const after = currentLine[end];
    if ((before === '"' && after === '"') || (before === "'" && after === "'")) {
      start--;
      end++;
    }
  }
  // 顺带清理相邻的一个分隔空格，避免删完留下双空格或末尾多余空格
  if (end < currentLine.length && currentLine[end] === ' ') {
    end++;
  } else if (start > 0 && currentLine[start - 1] === ' ') {
    start--;
  }

  const removeChars = Array.from(currentLine.slice(start, end)).length;
  const afterChars = Array.from(currentLine.slice(end)).length;
  if (removeChars <= 0) return null;

  const sequence =
    '\x1b[D'.repeat(afterChars) +
    '\x7f'.repeat(removeChars) +
    '\x1b[C'.repeat(afterChars);

  const nextLine = currentLine.slice(0, start) + currentLine.slice(end);
  return {
    nextDraft: draftText.slice(0, lineStart) + nextLine,
    sequence,
  };
}

export function canRemoveImageFromDraft(
  draftText: string,
  candidates: readonly string[],
): boolean {
  return planDraftImageRemoval(draftText, candidates) !== null;
}

/** 标题顶端滚到距视口顶部这么近（px）以内，就算进入了该章节 */
export const OUTLINE_ACTIVE_OFFSET = 48;

export interface OutlineScrollState {
  /** 各大纲项对应标题相对视口顶部的位置，找不到标题时为 Infinity */
  tops: number[];
  viewportHeight: number;
  /** 页面已滚到底 */
  atBottom: boolean;
  /** 用户刚点击的大纲项，没有则为 -1 */
  clicked: number;
}

/**
 * Markdown 预览大纲当前应高亮的项：最后一个已滚过顶部判定线的标题；
 * 还没滚到第一个标题时高亮第一项。
 * 页面滚到底时末尾几个短章节到不了判定线：刚点击的项仍在视口内就保留它，否则高亮最后一项。
 */
export function activeOutlineIndex({ tops, viewportHeight, atBottom, clicked }: OutlineScrollState): number {
  if (!tops.length) return -1;
  if (atBottom) {
    const top = tops[clicked];
    if (top !== undefined && top >= 0 && top < viewportHeight) return clicked;
    return tops.length - 1;
  }
  let active = 0;
  tops.forEach((top, index) => { if (top <= OUTLINE_ACTIVE_OFFSET) active = index; });
  return active;
}

/** 让高亮项留在大纲的可视区域内，返回大纲容器新的 scrollTop（不需要滚动时原样返回） */
export function outlineScrollTopFor(itemTop: number, itemHeight: number, scrollTop: number, viewHeight: number, margin = 24): number {
  if (itemTop - margin < scrollTop) return Math.max(0, itemTop - margin);
  if (itemTop + itemHeight + margin > scrollTop + viewHeight) return itemTop + itemHeight + margin - viewHeight;
  return scrollTop;
}

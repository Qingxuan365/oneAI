/**
 * 长截图的滚轮闸门（纯逻辑）：两次截帧之间放行的向下滚动量不超过选区高度的一半，
 * 保证相邻两帧有足够重叠，拼接不会因为滚得太快而接不上。
 * 每截完一帧调用 reset() 重新开闸；向上滚动不计入（拼接只支持向下，往回滚用于接不上时的恢复）。
 */

const LINE_PX = 16;

/** 滚轮事件的纵向滚动量换算成 CSS 像素（deltaMode：0 像素、1 行、2 页） */
export function wheelDeltaPx(deltaY: number, deltaMode: number, pageHeight: number): number {
  if (deltaMode === 1) return deltaY * LINE_PX;
  if (deltaMode === 2) return deltaY * pageHeight;
  return deltaY;
}

export class LongShotWheelGate {
  private used = 0;
  private readonly budget: number;

  constructor(selectionHeight: number) {
    this.budget = Math.max(24, Math.floor(selectionHeight / 2));
  }

  /** 是否放行这次滚轮；放行时计入本帧的滚动量。本帧第一次向下滚动总会放行，避免单格滚动量大于预算时完全滚不动 */
  allow(deltaPx: number): boolean {
    if (deltaPx <= 0) return true;
    if (this.used > 0 && this.used + deltaPx > this.budget) return false;
    this.used += deltaPx;
    return true;
  }

  /** 本帧是否放行过向下滚动（有待截取的新内容） */
  get pending(): boolean {
    return this.used > 0;
  }

  reset(): void {
    this.used = 0;
  }
}

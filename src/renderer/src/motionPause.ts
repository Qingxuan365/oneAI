/**
 * 装饰性循环动画（侧栏进线流光、顶栏运行脉冲、启动页轨道环与星云）在无人观看时暂停：
 * 窗口隐藏、窗口失去焦点，或超过 MOTION_IDLE_MS 没有键鼠操作。
 * 这些动画只要在播放，Chromium 就按 60 帧持续合成，常驻约 10% GPU；暂停后切到「减少动态效果」的静态样式。
 */
export const MOTION_IDLE_MS = 60_000;

export interface MotionPauseInput {
  hidden: boolean;
  focused: boolean;
  lastInputAt: number;
  now: number;
}

export function shouldPauseMotion({ hidden, focused, lastInputAt, now }: MotionPauseInput, idleMs = MOTION_IDLE_MS): boolean {
  return hidden || !focused || now - lastInputAt >= idleMs;
}

/** 距离进入空闲还要多久（毫秒）；已经空闲时为 0 */
export function msUntilIdle(lastInputAt: number, now: number, idleMs = MOTION_IDLE_MS): number {
  return Math.max(0, lastInputAt + idleMs - now);
}

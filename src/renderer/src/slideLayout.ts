import type { SlideGradient } from '../../shared/types';

/** 幻灯片坐标（宽度比例）转 CSS 长度：画布是 inline-size 容器，100cqw 等于整页宽度 */
export function slideUnit(value: number): string {
  if (!Number.isFinite(value)) return '0';
  return `${Number((value * 100).toFixed(4))}cqw`;
}

/** 渐变转 SVG 用的色标（排序、单色标补齐、位置夹在 0--1）与线性渐变的旋转：SVG 默认从左到右，即 CSS 的 90deg */
export function svgGradient(gradient: SlideGradient): { stops: Array<{ offset: number; color: string }>; rotate: number } {
  const sorted = [...gradient.stops].sort((a, b) => a.pos - b.pos);
  if (sorted.length === 1) sorted.push({ pos: 1, color: sorted[0].color });
  const angle = Number.isFinite(gradient.angle) ? ((gradient.angle as number) % 360 + 360) % 360 : 90;
  return {
    stops: sorted.map((stop) => ({ offset: Math.min(1, Math.max(0, stop.pos)), color: stop.color })),
    rotate: angle - 90,
  };
}

/** 幻灯片渐变转 CSS：线性按角度，radial 从中心向外；色标位置为 0--1 */
export function cssGradient(gradient: SlideGradient): string {
  const sorted = [...gradient.stops].sort((a, b) => a.pos - b.pos);
  if (sorted.length === 0) return 'none';
  // CSS 渐变至少需要两个色标：只有一个时按纯色铺满
  if (sorted.length === 1) sorted.push({ pos: 1, color: sorted[0].color });
  const stops = sorted
    .map((stop) => `${stop.color} ${Number((Math.min(1, Math.max(0, stop.pos)) * 100).toFixed(2))}%`)
    .join(', ');
  if (gradient.radial) return `radial-gradient(circle at center, ${stops})`;
  const angle = Number.isFinite(gradient.angle) ? ((gradient.angle as number) % 360 + 360) % 360 : 90;
  return `linear-gradient(${angle}deg, ${stops})`;
}

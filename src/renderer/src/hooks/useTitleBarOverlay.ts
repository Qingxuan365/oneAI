import { useEffect } from 'react';

const maskChange = 'oneai:caption-mask-change';

export function useTitleBarMask(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const notify = () => { window.dispatchEvent(new Event(maskChange)); };
    notify();
    return notify;
  }, [active]);
}

type Rgba = { r: number; g: number; b: number; a: number };

function parseRgba(css: string): Rgba | null {
  const m = css.match(/\d+(\.\d+)?/g);
  if (!m || m.length < 3) return null;
  return { r: Number(m[0]), g: Number(m[1]), b: Number(m[2]), a: m.length >= 4 ? Number(m[3]) : 1 };
}

const toHex = (r: number, g: number, b: number) => `#${[r, g, b].map((n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0')).join('')}`;

/**
 * 原生标题栏已隐藏：把窗口控件覆盖层的底色、符号色、高度及窗口底色同步为当前主题与玻璃材质的实际样式
 * （主进程持久化，供下次启动使用）。deps 为影响顶栏样式的外观设置。
 */
export function useTitleBarOverlay(deps: readonly unknown[]) {
  useEffect(() => {
    const header = document.querySelector('header');
    if (!header || !window.electronAPI?.setTitleBarOverlay) return;
    const headerBg = parseRgba(getComputedStyle(header).backgroundColor);
    const bodyBg = parseRgba(getComputedStyle(document.body).backgroundColor);
    const symbol = parseRgba(getComputedStyle(header).color);
    const color = headerBg
      ? (headerBg.a < 1 && bodyBg
        ? toHex(
          headerBg.r * headerBg.a + bodyBg.r * (1 - headerBg.a),
          headerBg.g * headerBg.a + bodyBg.g * (1 - headerBg.a),
          headerBg.b * headerBg.a + bodyBg.b * (1 - headerBg.a),
        )
        : toHex(headerBg.r, headerBg.g, headerBg.b))
      : null;
    const symbolColor = symbol ? toHex(symbol.r, symbol.g, symbol.b) : null;
    const backgroundColor = bodyBg ? toHex(bodyBg.r, bodyBg.g, bodyBg.b) : undefined;
    if (color && symbolColor) {
      const setOverlay = window.electronAPI.setTitleBarOverlay;
      const height = Math.max(24, Math.floor(header.getBoundingClientRect().height) - 1);
      const sync = () => {
        // 黑色遮罩逐层叠加，抽屉从顶栏下方开始，不参与计算。
        let brightness = 1;
        document.querySelectorAll('[data-title-bar-mask]').forEach((mask) => {
          brightness *= 1 - (parseRgba(getComputedStyle(mask).backgroundColor)?.a ?? 0);
        });
        setOverlay({ color, symbolColor, height, backgroundColor, brightness });
      };
      sync();
      window.addEventListener(maskChange, sync);
      return () => window.removeEventListener(maskChange, sync);
    }
    // deps 由调用方给出
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

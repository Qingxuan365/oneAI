import React, { useEffect, useRef } from 'react';
import { buildNebula, mixColor, parseRgbTriplet, type NebulaModel } from '../homeNebula';

/** 星流一个来回的秒数基准（越大越慢） */
const WARP_SECONDS = 26;
/** 星盘倾斜后的纵向压缩比例 */
const TILT = 0.4;
/** 整体旋转速度（弧度 / 秒），约 3 分钟转一圈 */
const SPIN = 0.035;
const FRAME_MS = 1000 / 30;

type Rgb = [number, number, number];

function readPalette(): { accent: Rgb; violet: Rgb; light: boolean } {
  const style = getComputedStyle(document.documentElement);
  return {
    accent: parseRgbTriplet(style.getPropertyValue('--color-accent'), [64, 156, 255]),
    violet: parseRgbTriplet(style.getPropertyValue('--color-violet'), [191, 90, 242]),
    light: document.documentElement.dataset.themeMode === 'light',
  };
}

/** 星系本体（星云团 + 恒星）预先画到离屏画布上，每帧只需旋转贴图 */
function renderGalaxy(model: NebulaModel, size: number, palette: ReturnType<typeof readPalette>): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  const c = size / 2;
  const R = size / 2 * 0.92;
  ctx.globalCompositeOperation = palette.light ? 'source-over' : 'lighter';
  for (const cloud of model.clouds) {
    const x = c + Math.cos(cloud.angle) * cloud.r * R;
    const y = c + Math.sin(cloud.angle) * cloud.r * R;
    const [r, g, b] = mixColor(palette.accent, palette.violet, cloud.hue);
    const grad = ctx.createRadialGradient(x, y, 0, x, y, cloud.radius * R);
    grad.addColorStop(0, `rgba(${r},${g},${b},${cloud.alpha * (palette.light ? 0.7 : 1)})`);
    grad.addColorStop(0.45, `rgba(${r},${g},${b},${cloud.alpha * (palette.light ? 0.3 : 0.45)})`);
    grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
    ctx.fillStyle = grad;
    ctx.fillRect(x - cloud.radius * R, y - cloud.radius * R, cloud.radius * R * 2, cloud.radius * R * 2);
  }
  // 明亮的核心
  const [cr, cg, cb] = mixColor(palette.accent, palette.violet, 0.3, palette.light ? 0.2 : 0.55);
  const core = ctx.createRadialGradient(c, c, 0, c, c, R * 0.3);
  core.addColorStop(0, `rgba(${cr},${cg},${cb},${palette.light ? 0.35 : 0.55})`);
  core.addColorStop(0.35, `rgba(${cr},${cg},${cb},${palette.light ? 0.12 : 0.18})`);
  core.addColorStop(1, `rgba(${cr},${cg},${cb},0)`);
  ctx.fillStyle = core;
  ctx.fillRect(0, 0, size, size);
  for (const star of model.stars) {
    const x = c + Math.cos(star.angle) * star.r * R;
    const y = c + Math.sin(star.angle) * star.r * R;
    const [r, g, b] = mixColor(palette.accent, palette.violet, star.hue, palette.light ? 0 : star.white);
    ctx.fillStyle = `rgba(${r},${g},${b},${star.alpha})`;
    ctx.beginPath();
    ctx.arc(x, y, star.size * (size / 520), 0, Math.PI * 2);
    ctx.fill();
  }
  return canvas;
}

/**
 * 启动页头部的漩涡星云背景：双旋臂星系缓慢旋转，星点从中心向外缓缓飘散，像在星空中向前航行。
 * 30 帧节流、页面不可见时暂停；「减少动态效果」时只画一帧静止画面；主题切换时重新取色。
 */
export const HomeNebula: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const model = buildNebula();
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    let palette = readPalette();
    let galaxy: HTMLCanvasElement | null = null;
    let width = 0;
    let height = 0;
    let frame = 0;
    let last = 0;
    let started = performance.now();
    let pausedAt = 0;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      galaxy = renderGalaxy(model, Math.round(Math.min(width, height / TILT) * 0.92 * dpr), palette);
    };

    const draw = (now: number) => {
      if (!galaxy || width === 0) return;
      const t = (now - started) / 1000;
      ctx.clearRect(0, 0, width, height);
      ctx.globalCompositeOperation = palette.light ? 'source-over' : 'lighter';
      // 星流：从中心向外飘散，越远越大越亮，到边缘淡出后回到中心重新出发
      const reach = Math.hypot(width, height) / 2;
      for (const star of model.field) {
        const p = reduced ? star.progress : (star.progress + t * star.speed / WARP_SECONDS) % 1;
        const eased = p * p;
        const x = width / 2 + Math.cos(star.angle) * eased * reach;
        const y = height / 2 + Math.sin(star.angle) * eased * reach * 0.7;
        const fade = Math.min(1, p * 4) * (1 - p);
        const twinkle = 0.7 + 0.3 * Math.sin(star.phase + t * 2);
        const alpha = fade * twinkle * (palette.light ? 0.5 : 0.85);
        ctx.fillStyle = palette.light ? `rgba(${palette.violet.join(',')},${alpha})` : `rgba(255,255,255,${alpha})`;
        ctx.beginPath();
        ctx.arc(x, y, star.size * (0.4 + p * 1.1), 0, Math.PI * 2);
        ctx.fill();
      }
      // 星系：在星盘平面内旋转，再压扁成倾斜视角
      const galaxySize = galaxy.width / (canvas.width / width);
      ctx.save();
      ctx.translate(width / 2, height / 2);
      ctx.scale(1, TILT);
      ctx.rotate(-0.35 + (reduced ? 0 : t * SPIN));
      ctx.drawImage(galaxy, -galaxySize / 2, -galaxySize / 2, galaxySize, galaxySize);
      ctx.restore();
    };

    // 窗口隐藏或无人观看（data-motion-paused，见 useMotionPause）时停掉循环，停在当前画面
    const paused = () => document.hidden || document.documentElement.dataset.motionPaused === 'true';
    const loop = (now: number) => {
      if (paused()) { frame = 0; pausedAt = now; return; }
      frame = requestAnimationFrame(loop);
      if (now - last < FRAME_MS) return;
      last = now;
      draw(now);
    };
    const resume = () => {
      if (reduced || frame || paused()) return;
      // 扣掉暂停的时长，恢复时从停下的画面接着转，不跳帧
      if (pausedAt) { started += performance.now() - pausedAt; pausedAt = 0; }
      frame = requestAnimationFrame(loop);
    };

    resize();
    if (reduced || paused()) draw(performance.now());
    resume();

    const observer = new ResizeObserver(() => { resize(); draw(performance.now()); });
    observer.observe(canvas);
    const pauseObserver = new MutationObserver(resume);
    pauseObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-motion-paused'] });
    document.addEventListener('visibilitychange', resume);
    // 主题切换后重新取色
    const themeObserver = new MutationObserver(() => { palette = readPalette(); resize(); draw(performance.now()); });
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-theme-mode', 'style', 'class'] });
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      pauseObserver.disconnect();
      document.removeEventListener('visibilitychange', resume);
      themeObserver.disconnect();
    };
  }, []);

  return <canvas ref={canvasRef} className="home-nebula" data-home-nebula aria-hidden="true" />;
};

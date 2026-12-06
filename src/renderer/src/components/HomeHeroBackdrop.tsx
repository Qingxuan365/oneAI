import React, { useEffect, useRef } from 'react';
import {
  buildHeroBackdrop,
  mixColor,
  parseRgbTriplet,
  sampleTechColor,
  type HeroBackdropModel,
  type RgbTriplet,
} from '../homeHeroBackdrop';

// 光场是缓慢变化的装饰背景，降低 Canvas 重绘频率，动效速度仍按实际经过时间计算。
const FRAME_MS = 1000 / 15;
/** 能量共振波周期（秒） */
const WAVE_PERIOD = 5.4;
const MAX_HERO_DPR = 2;
/** 限制头部画布总物理像素预算，避免 2K / 4K 超宽窗口下每帧合成带宽翻倍 */
const MAX_HERO_PIXELS = 1_250_000;
const HUE_BUCKETS = 9;
const COLOR_BUCKETS = 5;
const RETICLE_R = 124;
const RADAR_PAD = 4;
const RADAR_SIZE = (RETICLE_R + RADAR_PAD) * 2;

// 单张精灵图集布局（所有柔光、亮核、脉冲光束与雷达扇面合入同一张纹理，避免多画布切换打断 GPU 合批）
const NODE_TILE = 48;
const NODE_STEP = 52;
const NODE_STD_Y = 0;
const NODE_HUB_Y = 52;
const HALO_TILE = 32;
const HALO_STEP = 36;
const HALO_Y = 104;
const BEAM_W = 64;
const BEAM_H = 8;
const BEAM_STEP = 68;
const BEAM_Y = 140;
const RADAR_Y = 154;
const ATLAS_W = Math.max(HUE_BUCKETS * BEAM_STEP, RADAR_SIZE);
const ATLAS_H = RADAR_Y + RADAR_SIZE;

interface Palette {
  accent: RgbTriplet;
  cyan: RgbTriplet;
  violet: RgbTriplet;
  fg: RgbTriplet;
  light: boolean;
}

interface ThemeCache {
  palette: Palette;
  blend: GlobalCompositeOperation;
  amp: number;
  cyanRgb: string;
  accentRgb: string;
  atlas: HTMLCanvasElement;
  bucketRgbs: string[];
  nodeGlowBucket: Uint8Array;
  nodeColorBucket: Uint8Array;
  pulseSpriteBucket: Uint8Array;
  edgeBucket: Uint8Array;
  coreStemRgbs: string[];
  particleBucket: Uint8Array;
}

interface GeometryCache {
  staticCanvas: HTMLCanvasElement;
  rowGradient: CanvasGradient;
}

function readPalette(): Palette {
  const style = getComputedStyle(document.documentElement);
  const accent = parseRgbTriplet(style.getPropertyValue('--color-accent'), [64, 156, 255]);
  const violet = parseRgbTriplet(style.getPropertyValue('--color-violet'), [191, 90, 242]);
  const success = parseRgbTriplet(style.getPropertyValue('--color-success'), [48, 209, 88]);
  const fg = parseRgbTriplet(style.getPropertyValue('--color-fg'), [245, 245, 247]);
  // 青绿科技中间色：呼应 AppLogo 六边形芯片配色，同时完全跟随当前主题
  const cyan = mixColor(accent, success, 0.48);
  return {
    accent,
    cyan,
    violet,
    fg,
    light: document.documentElement.dataset.themeMode === 'light',
  };
}

function rgbStr(c: RgbTriplet): string {
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

function rgba(c: RgbTriplet, a: number): string {
  return `rgba(${c[0]},${c[1]},${c[2]},${Math.max(0, Math.min(1, a)).toFixed(3)})`;
}

function resolveHeroDpr(width: number, height: number): number {
  const raw = Math.min(window.devicePixelRatio || 1, MAX_HERO_DPR);
  const area = Math.max(1, width * height);
  return Math.max(1, Math.min(raw, Math.sqrt(MAX_HERO_PIXELS / area)));
}

function quantizeBucket(hue: number, count: number): number {
  return Math.min(count - 1, Math.max(0, Math.round(hue * (count - 1))));
}

/** 绘制正六边形路径（添加到当前 path 或独立成段） */
function appendHexagonPath(ctx: CanvasRenderingContext2D, cx: number, cy: number, radius: number, rotation: number): void {
  for (let i = 0; i < 6; i++) {
    const angle = rotation + (i * Math.PI) / 3 - Math.PI / 6;
    const x = cx + Math.cos(angle) * radius;
    const y = cy + Math.sin(angle) * radius;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

/** 预烘焙单张精灵图集（节点柔光+亮核、脉冲亮核、脉冲光束、雷达扇面）与离散色表 */
function buildThemeCache(model: HeroBackdropModel, palette: Palette): ThemeCache {
  const { accent, cyan, violet, light } = palette;
  const blend: GlobalCompositeOperation = light ? 'source-over' : 'lighter';
  const amp = light ? 0.72 : 1;

  const atlas = document.createElement('canvas');
  atlas.width = ATLAS_W;
  atlas.height = ATLAS_H;
  const aCtx = atlas.getContext('2d');

  if (aCtx) {
    const halfNode = NODE_TILE / 2;
    const halfHalo = HALO_TILE / 2;

    for (let b = 0; b < HUE_BUCKETS; b++) {
      const hue = b / (HUE_BUCKETS - 1);
      const nodeColor = sampleTechColor(accent, cyan, violet, hue, light ? 0 : 0.2);
      const coreColor = light ? nodeColor : mixColor(nodeColor, [255, 255, 255], 0.55);

      // 1) 普通节点与枢纽节点贴图（柔光径向渐变 + 中心实心亮核合为单次贴图）
      const bakeNode = (ox: number, oy: number, coreRatio: number) => {
        const cx = ox + halfNode;
        const cy = oy + halfNode;
        const r = halfNode - 1;
        const g = aCtx.createRadialGradient(cx, cy, 0, cx, cy, r);
        g.addColorStop(0, rgba(nodeColor, 0.58));
        g.addColorStop(0.5, rgba(nodeColor, 0.2));
        g.addColorStop(1, rgba(nodeColor, 0));
        aCtx.fillStyle = g;
        aCtx.fillRect(ox, oy, NODE_TILE, NODE_TILE);

        aCtx.fillStyle = rgbStr(coreColor);
        aCtx.beginPath();
        aCtx.arc(cx, cy, r * coreRatio, 0, Math.PI * 2);
        aCtx.fill();
      };
      bakeNode(b * NODE_STEP, NODE_STD_Y, 1.75 / 6.8);
      bakeNode(b * NODE_STEP, NODE_HUB_Y, 2.75 / 12.4);

      // 2) 脉冲亮核光晕（32x32）
      const pulseColor = sampleTechColor(accent, cyan, violet, hue, light ? 0 : 0.25);
      const hx = b * HALO_STEP;
      const hcx = hx + halfHalo;
      const hcy = HALO_Y + halfHalo;
      const hr = halfHalo - 1;
      const h = aCtx.createRadialGradient(hcx, hcy, 0, hcx, hcy, hr);
      h.addColorStop(0, rgba(light ? pulseColor : [255, 255, 255], 0.92));
      h.addColorStop(0.4, rgba(pulseColor, 0.5));
      h.addColorStop(1, rgba(pulseColor, 0));
      aCtx.fillStyle = h;
      aCtx.fillRect(hx, HALO_Y, HALO_TILE, HALO_TILE);

      // 3) 脉冲拖尾光束（64x8，左透明 -> 右亮核）
      const bx = b * BEAM_STEP;
      const bg = aCtx.createLinearGradient(bx, 0, bx + BEAM_W, 0);
      bg.addColorStop(0, rgba(pulseColor, 0));
      bg.addColorStop(1, rgba(pulseColor, light ? 0.65 : 0.85));
      aCtx.fillStyle = bg;
      aCtx.fillRect(bx, BEAM_Y + 2.5, BEAM_W, 3);
    }

    // 4) 全息雷达扫描扇面
    const rc = RADAR_SIZE / 2;
    const rcy = RADAR_Y + rc;
    const sweepSpan = 0.85;
    const sweepGrad = aCtx.createRadialGradient(rc, rcy, 40, rc, rcy, RETICLE_R);
    sweepGrad.addColorStop(0, rgba(cyan, light ? 0.11 : 0.16));
    sweepGrad.addColorStop(0.7, rgba(accent, light ? 0.05 : 0.08));
    sweepGrad.addColorStop(1, rgba(accent, 0));
    aCtx.fillStyle = sweepGrad;
    aCtx.beginPath();
    aCtx.moveTo(rc, rcy);
    aCtx.arc(rc, rcy, RETICLE_R, -sweepSpan, 0);
    aCtx.closePath();
    aCtx.fill();
  }

  // 5) 离散色桶映射表
  const bucketRgbs: string[] = [];
  for (let b = 0; b < COLOR_BUCKETS; b++) {
    const hue = b / (COLOR_BUCKETS - 1);
    bucketRgbs.push(rgbStr(sampleTechColor(accent, cyan, violet, hue, light ? 0 : 0.18)));
  }

  const nodeGlowBucket = new Uint8Array(model.nodes.length);
  const nodeColorBucket = new Uint8Array(model.nodes.length);
  for (let i = 0; i < model.nodes.length; i++) {
    const hue = model.nodes[i].hue;
    nodeGlowBucket[i] = quantizeBucket(hue, HUE_BUCKETS);
    nodeColorBucket[i] = quantizeBucket(hue, COLOR_BUCKETS);
  }

  const coreCount = Math.min(8, model.nodes.length);
  const coreStemRgbs: string[] = new Array(coreCount);
  for (let i = 0; i < coreCount; i++) {
    coreStemRgbs[i] = rgbStr(sampleTechColor(accent, cyan, violet, model.nodes[i].hue * 0.6 + 0.2));
  }

  const edgeBucket = new Uint8Array(model.edges.length);
  for (let i = 0; i < model.edges.length; i++) {
    const edge = model.edges[i];
    const avgHue = (model.nodes[edge.from].hue + model.nodes[edge.to].hue) * 0.5;
    edgeBucket[i] = quantizeBucket(avgHue, COLOR_BUCKETS);
  }

  const pulseSpriteBucket = new Uint8Array(model.pulses.length);
  for (let i = 0; i < model.pulses.length; i++) {
    pulseSpriteBucket[i] = quantizeBucket(model.pulses[i].hue, HUE_BUCKETS);
  }

  const particleBucket = new Uint8Array(model.particles.length);
  for (let i = 0; i < model.particles.length; i++) {
    particleBucket[i] = quantizeBucket(model.particles[i].hue, COLOR_BUCKETS);
  }

  return {
    palette,
    blend,
    amp,
    cyanRgb: rgbStr(cyan),
    accentRgb: rgbStr(accent),
    atlas,
    bucketRgbs,
    nodeGlowBucket,
    nodeColorBucket,
    pulseSpriteBucket,
    edgeBucket,
    coreStemRgbs,
    particleBucket,
  };
}

/**
 * 预渲染与时间无关的静态空间底图（全宽体积光域、地平线光脊、27 条透视放射经线、穹顶弧线、HUD 外环），
 * 以及可跨帧复用的全宽水平渐变对象；仅在画布尺寸或主题改变时重建。
 */
function buildGeometryCache(
  mainCtx: CanvasRenderingContext2D,
  width: number,
  height: number,
  dpr: number,
  cx: number,
  cy: number,
  theme: ThemeCache,
): GeometryCache {
  const { accent, cyan, violet, light } = theme.palette;
  const { blend, amp } = theme;

  const staticCanvas = document.createElement('canvas');
  staticCanvas.width = Math.max(1, Math.round(width * dpr));
  staticCanvas.height = Math.max(1, Math.round(height * dpr));
  const ctx = staticCanvas.getContext('2d');

  if (ctx && width > 0 && height > 0) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = blend;

    // 1) 全宽双光谱体积光域
    const wingOffset = Math.min(width * 0.24, 280);
    const auraDefs: Array<{ x: number; y: number; rx: number; ry: number; color: RgbTriplet; alpha: number }> = [
      { x: cx - wingOffset, y: cy + 8, rx: width * 0.36, ry: height * 0.52, color: accent, alpha: light ? 0.14 : 0.22 },
      { x: cx + wingOffset, y: cy + 6, rx: width * 0.36, ry: height * 0.52, color: violet, alpha: light ? 0.13 : 0.21 },
      { x: cx, y: cy, rx: Math.min(width * 0.28, 300), ry: height * 0.46, color: cyan, alpha: light ? 0.16 : 0.28 },
    ];
    for (const a of auraDefs) {
      ctx.save();
      ctx.translate(a.x, a.y);
      ctx.scale(1, a.ry / Math.max(1, a.rx));
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, a.rx);
      g.addColorStop(0, rgba(a.color, a.alpha));
      g.addColorStop(0.45, rgba(a.color, a.alpha * 0.36));
      g.addColorStop(1, rgba(a.color, 0));
      ctx.fillStyle = g;
      ctx.fillRect(-a.rx, -a.rx, a.rx * 2, a.rx * 2);
      ctx.restore();
    }

    // 2) 地平线极光光脊与光带
    const horizonY = cy + 6;
    const beamGrad = ctx.createLinearGradient(0, horizonY, width, horizonY);
    beamGrad.addColorStop(0, rgba(accent, 0));
    beamGrad.addColorStop(0.22, rgba(accent, 0.22 * amp));
    beamGrad.addColorStop(0.5, rgba(cyan, 0.46 * amp));
    beamGrad.addColorStop(0.78, rgba(violet, 0.22 * amp));
    beamGrad.addColorStop(1, rgba(violet, 0));
    ctx.strokeStyle = beamGrad;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, horizonY);
    ctx.lineTo(width, horizonY);
    ctx.stroke();

    const horizonBand = ctx.createLinearGradient(0, horizonY - 26, 0, horizonY + 34);
    horizonBand.addColorStop(0, rgba(accent, 0));
    horizonBand.addColorStop(0.44, rgba(cyan, light ? 0.06 : 0.11));
    horizonBand.addColorStop(1, rgba(violet, 0));
    ctx.fillStyle = horizonBand;
    ctx.fillRect(0, horizonY - 26, width, 60);

    // 3) 27 条透视放射经线
    const gridBottom = height + 10;
    const vanishY = horizonY - 34;
    const rayCount = 26;
    ctx.lineWidth = 0.75;
    for (let i = -rayCount / 2; i <= rayCount / 2; i++) {
      const ratio = i / (rayCount / 2);
      const spreadBottom = ratio * Math.max(width * 1.15, 1100);
      const x1 = cx + ratio * 22;
      const x2 = cx + spreadBottom;
      const centerDamp = Math.abs(ratio) < 0.12 ? 0.42 : 1;
      const edgeFade = Math.max(0.15, 1 - Math.abs(ratio) * 0.72);
      const color = ratio < 0 ? mixColor(accent, cyan, 1 + ratio * 0.7) : mixColor(cyan, violet, ratio * 0.85);
      const lineGrad = ctx.createLinearGradient(x1, horizonY, x2, gridBottom);
      lineGrad.addColorStop(0, rgba(color, 0.02));
      lineGrad.addColorStop(0.28, rgba(color, (light ? 0.16 : 0.22) * edgeFade * centerDamp));
      lineGrad.addColorStop(0.85, rgba(color, (light ? 0.08 : 0.12) * edgeFade * centerDamp));
      lineGrad.addColorStop(1, rgba(color, 0));
      ctx.strokeStyle = lineGrad;
      ctx.beginPath();
      ctx.moveTo(x1, Math.max(horizonY, vanishY + 34));
      ctx.lineTo(x2, gridBottom);
      ctx.stroke();
    }

    // 4) 上方穹顶宽幅科技弧线
    for (let k = 0; k < 3; k++) {
      const rx = Math.max(width * (0.28 + k * 0.15), 220 + k * 120);
      const ry = 74 + k * 42;
      const arcAlpha = (0.14 - k * 0.032) * amp;
      ctx.save();
      ctx.strokeStyle = rgba(k === 1 ? cyan : k === 0 ? accent : violet, arcAlpha);
      ctx.lineWidth = 0.8;
      if (k === 1) ctx.setLineDash([4, 9]);
      ctx.beginPath();
      ctx.ellipse(cx, cy + 12, rx, ry, 0, Math.PI * 1.08, Math.PI * 1.92);
      ctx.stroke();
      ctx.restore();
    }

    // 5) 静态 HUD 外圆环
    ctx.strokeStyle = rgba(violet, light ? 0.14 : 0.18);
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    ctx.arc(cx, cy, RETICLE_R, 0, Math.PI * 2);
    ctx.stroke();
  }

  // 水平纬线共用的横向渐变（仅与 x 相关，可配 globalAlpha 跨任意 y 复用）
  const rowGradient = mainCtx.createLinearGradient(0, 0, Math.max(1, width), 0);
  rowGradient.addColorStop(0, rgba(accent, 0));
  rowGradient.addColorStop(0.18, rgba(accent, 0.85));
  rowGradient.addColorStop(0.5, rgba(cyan, 0.6));
  rowGradient.addColorStop(0.82, rgba(violet, 0.85));
  rowGradient.addColorStop(1, rgba(violet, 0));

  return { staticCanvas, rowGradient };
}

/**
 * 绘制宽幅「AI 神经空间光场」单帧（零渐变对象创建、单图集贴图合批与分桶路径合并）
 */
function drawBackdrop(
  ctx: CanvasRenderingContext2D,
  model: HeroBackdropModel,
  theme: ThemeCache,
  geom: GeometryCache,
  coordX: Float32Array,
  coordY: Float32Array,
  coordWave: Float32Array,
  width: number,
  height: number,
  cx: number,
  cy: number,
  t: number,
  reduced: boolean,
): void {
  ctx.clearRect(0, 0, width, height);
  const { light } = theme.palette;
  const { blend, amp, cyanRgb, accentRgb, bucketRgbs, atlas } = theme;
  const breath = reduced ? 1 : 0.94 + 0.06 * Math.sin(t * 0.9);
  const waveProgress = reduced ? 0.42 : (t % WAVE_PERIOD) / WAVE_PERIOD;
  const maxWaveRadius = Math.max(width * 0.54, 440);
  const waveRadius = 46 + Math.pow(waveProgress, 0.82) * (maxWaveRadius - 46);
  const waveAlpha = Math.sin(waveProgress * Math.PI) * (1 - waveProgress * 0.45);

  // === Layer 1 & 静态底座：单次离屏贴图拷贝替代 30+ 个大渐变 ===
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = breath;
  ctx.drawImage(geom.staticCanvas, 0, 0, width, height);

  ctx.globalCompositeOperation = blend;

  // === Layer 2 动态部分：11 条水平推进透视纬线（共用单个缓存渐变） ===
  const horizonY = cy + 6;
  const gridHeight = Math.max(80, height + 10 - horizonY);
  const rowCount = 11;
  const drift = reduced ? 0.35 : (t * 0.15) % 1;
  ctx.strokeStyle = geom.rowGradient;
  for (let r = 0; r < rowCount; r++) {
    const u = (r + drift) / rowCount;
    const depth = Math.pow(u, 2.25);
    const y = horizonY + depth * gridHeight;
    ctx.globalAlpha = Math.sin(u * Math.PI) * (light ? 0.18 : 0.24);
    ctx.lineWidth = 0.7 + depth * 0.35;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }

  // === Layer 3 动态部分：中心双层全息六边形、合批刻度盘、雷达扇面与能量脉冲环 ===
  const hexSpin = reduced ? 0.15 : t * 0.08;
  ctx.strokeStyle = cyanRgb;
  ctx.globalAlpha = (light ? 0.26 : 0.34) * breath;
  ctx.lineWidth = 1;
  ctx.beginPath();
  appendHexagonPath(ctx, cx, cy, 62, hexSpin);
  ctx.stroke();

  ctx.strokeStyle = accentRgb;
  ctx.globalAlpha = (light ? 0.16 : 0.22) * breath;
  ctx.lineWidth = 0.8;
  ctx.setLineDash([10, 8]);
  ctx.beginPath();
  appendHexagonPath(ctx, cx, cy, 94, -hexSpin * 0.65);
  ctx.stroke();
  ctx.setLineDash([]);

  // 24 个 HUD 刻度合批为 2 次 stroke
  const tickCount = 24;
  const tickRot = reduced ? 0 : t * 0.04;
  ctx.strokeStyle = cyanRgb;
  ctx.globalAlpha = 0.38 * amp;
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  for (let i = 0; i < tickCount; i += 6) {
    const a = (i / tickCount) * Math.PI * 2 + tickRot;
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    ctx.moveTo(cx + cos * (RETICLE_R - 7), cy + sin * (RETICLE_R - 7));
    ctx.lineTo(cx + cos * (RETICLE_R + 5), cy + sin * (RETICLE_R + 5));
  }
  ctx.stroke();

  ctx.strokeStyle = accentRgb;
  ctx.globalAlpha = 0.18 * amp;
  ctx.lineWidth = 0.75;
  ctx.beginPath();
  for (let i = 0; i < tickCount; i++) {
    if (i % 6 === 0) continue;
    const a = (i / tickCount) * Math.PI * 2 + tickRot;
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    ctx.moveTo(cx + cos * (RETICLE_R - 3), cy + sin * (RETICLE_R - 3));
    ctx.lineTo(cx + cos * (RETICLE_R + 2), cy + sin * (RETICLE_R + 2));
  }
  ctx.stroke();

  // 向全宽扩散的能量共振脉冲波
  if (waveAlpha > 0.01) {
    ctx.strokeStyle = cyanRgb;
    ctx.globalAlpha = waveAlpha * (light ? 0.24 : 0.34);
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.ellipse(cx, cy, waveRadius, waveRadius * 0.52, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // === Layer 4: 全宽神经网络拓扑（原地更新 TypedArray，零对象分配） ===
  const spanX = Math.max(width * 0.49, 340);
  const spanY = Math.max(height * 0.46, 150);
  const nodeCount = model.nodes.length;
  for (let i = 0; i < nodeCount; i++) {
    const node = model.nodes[i];
    const dx = reduced ? 0 : Math.sin(t * 0.45 + node.driftPhase) * 3.2 * node.depth;
    const dy = reduced ? 0 : Math.cos(t * 0.38 + node.driftPhase * 1.3) * 2.4 * node.depth;
    const x = cx + node.nx * spanX + dx;
    const y = cy + node.ny * spanY + dy;
    const ellipDist = Math.hypot(x - cx, (y - cy) / 0.52);
    coordX[i] = x;
    coordY[i] = y;
    coordWave[i] = Math.max(0, 1 - Math.abs(ellipDist - waveRadius) / 56) * waveAlpha;
  }

  // 徽标外圈 -> 8 个核心接入点的放射主干神经线
  const coreCount = theme.coreStemRgbs.length;
  ctx.lineWidth = 1.05;
  for (let i = 0; i < coreCount; i++) {
    const tx = coordX[i];
    const ty = coordY[i];
    const angle = Math.atan2(ty - cy, tx - cx);
    ctx.strokeStyle = theme.coreStemRgbs[i];
    ctx.globalAlpha = (0.27 + coordWave[i] * 0.26) * amp;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(angle) * 44, cy + Math.sin(angle) * 44);
    ctx.lineTo(tx, ty);
    ctx.stroke();
  }

  // 两翼神经连线：按 5 个色相桶批量合并路径
  for (let b = 0; b < COLOR_BUCKETS; b++) {
    ctx.strokeStyle = bucketRgbs[b];

    ctx.globalAlpha = 0.16 * amp;
    ctx.lineWidth = 0.95;
    let hasPrimary = false;
    ctx.beginPath();
    for (let e = 0; e < model.edges.length; e++) {
      if (theme.edgeBucket[e] !== b) continue;
      const edge = model.edges[e];
      const minDepth = Math.min(model.nodes[edge.from].depth, model.nodes[edge.to].depth);
      if (!edge.primary && minDepth < 0.65) continue;
      ctx.moveTo(coordX[edge.from], coordY[edge.from]);
      ctx.lineTo(coordX[edge.to], coordY[edge.to]);
      hasPrimary = true;
    }
    if (hasPrimary) ctx.stroke();

    ctx.globalAlpha = 0.085 * amp;
    ctx.lineWidth = 0.72;
    let hasFar = false;
    ctx.beginPath();
    for (let e = 0; e < model.edges.length; e++) {
      if (theme.edgeBucket[e] !== b) continue;
      const edge = model.edges[e];
      const minDepth = Math.min(model.nodes[edge.from].depth, model.nodes[edge.to].depth);
      if (edge.primary || minDepth >= 0.65) continue;
      ctx.moveTo(coordX[edge.from], coordY[edge.from]);
      ctx.lineTo(coordX[edge.to], coordY[edge.to]);
      hasFar = true;
    }
    if (hasFar) ctx.stroke();
  }

  // 能量共振波扫过时的连线点亮叠加
  if (waveAlpha > 0.04) {
    ctx.strokeStyle = cyanRgb;
    ctx.globalAlpha = 0.18 * waveAlpha * amp;
    ctx.lineWidth = 1.05;
    let hasWaveEdges = false;
    ctx.beginPath();
    for (let e = 0; e < model.edges.length; e++) {
      const edge = model.edges[e];
      if (Math.max(coordWave[edge.from], coordWave[edge.to]) < 0.22) continue;
      ctx.moveTo(coordX[edge.from], coordY[edge.from]);
      ctx.lineTo(coordX[edge.to], coordY[edge.to]);
      hasWaveEdges = true;
    }
    if (hasWaveEdges) ctx.stroke();
  }

  // 枢纽节点外微缩六边形按色桶合批描边
  ctx.lineWidth = 0.85;
  for (let b = 0; b < COLOR_BUCKETS; b++) {
    ctx.strokeStyle = bucketRgbs[b];
    ctx.globalAlpha = 0.48 * amp;
    let hasHub = false;
    ctx.beginPath();
    for (let i = 0; i < nodeCount; i++) {
      const node = model.nodes[i];
      if (!node.hub || theme.nodeColorBucket[i] !== b) continue;
      appendHexagonPath(ctx, coordX[i], coordY[i], node.radius * 2.55 + coordWave[i] * 2.5, hexSpin * 0.5 + node.phase);
      hasHub = true;
    }
    if (hasHub) ctx.stroke();
  }

  // === 单图集连续贴图合批段（雷达扇面 + 18 个脉冲 + 60 个节点全部引用同一张 atlas，GPU 单批次完成） ===
  const sweepAngle = reduced ? -0.8 : t * 0.62;
  ctx.save();
  ctx.globalAlpha = 1;
  ctx.translate(cx, cy);
  ctx.rotate(sweepAngle);
  ctx.drawImage(atlas, 0, RADAR_Y, RADAR_SIZE, RADAR_SIZE, -RADAR_SIZE / 2, -RADAR_SIZE / 2, RADAR_SIZE, RADAR_SIZE);
  ctx.restore();

  for (let i = 0; i < model.pulses.length; i++) {
    const pulse = model.pulses[i];
    const edge = model.edges[pulse.edgeIndex];
    if (!edge) continue;
    const ax = coordX[edge.from];
    const ay = coordY[edge.from];
    const bx = coordX[edge.to];
    const by = coordY[edge.to];
    const raw = reduced ? pulse.offset : (pulse.offset + t * pulse.speed) % 1;
    const p = pulse.dir === 1 ? raw : 1 - raw;
    const tailP = Math.max(0, Math.min(1, p - pulse.dir * 0.18));
    const px = ax + (bx - ax) * p;
    const py = ay + (by - ay) * p;
    const tx = ax + (bx - ax) * tailP;
    const ty = ay + (by - ay) * tailP;
    const fade = Math.sin(raw * Math.PI);
    if (fade < 0.02) continue;

    const sb = theme.pulseSpriteBucket[i];
    const dx = px - tx;
    const dy = py - ty;
    const segLen = Math.hypot(dx, dy);
    ctx.globalAlpha = fade;
    if (segLen > 0.5) {
      ctx.save();
      ctx.translate(tx, ty);
      ctx.rotate(Math.atan2(dy, dx));
      ctx.drawImage(atlas, sb * BEAM_STEP, BEAM_Y, BEAM_W, BEAM_H, 0, -4, segLen, 8);
      ctx.restore();
    }
    ctx.drawImage(atlas, sb * HALO_STEP, HALO_Y, HALO_TILE, HALO_TILE, px - 7.5, py - 7.5, 15, 15);
  }

  for (let i = 0; i < nodeCount; i++) {
    const node = model.nodes[i];
    const x = coordX[i];
    const y = coordY[i];
    const waveHit = coordWave[i];
    const twinkle = reduced ? 0.85 : 0.72 + 0.28 * Math.sin(t * 1.8 + node.phase);
    const alpha = Math.min(1, (0.38 + node.depth * 0.45) * twinkle + waveHit * 0.45) * amp;
    const glowR = (node.hub ? 12 : 6.5) + waveHit * 7;
    const sx = theme.nodeGlowBucket[i] * NODE_STEP;
    const sy = node.hub ? NODE_HUB_Y : NODE_STD_Y;

    ctx.globalAlpha = alpha;
    ctx.drawImage(atlas, sx, sy, NODE_TILE, NODE_TILE, x - glowR, y - glowR, glowR * 2, glowR * 2);
  }

  // === Layer 5: 微光量子星尘（按 5 个色相桶合批填充） ===
  for (let b = 0; b < COLOR_BUCKETS; b++) {
    ctx.fillStyle = bucketRgbs[b];
    ctx.globalAlpha = 0.34 * amp;
    let hasPt = false;
    ctx.beginPath();
    for (let i = 0; i < model.particles.length; i++) {
      if (theme.particleBucket[i] !== b) continue;
      const pt = model.particles[i];
      const x = (((pt.x + (reduced ? 0 : t * pt.speedX)) % 1) + 1) % 1 * width;
      const y = (((pt.y + (reduced ? 0 : t * pt.speedY)) % 1) + 1) % 1 * height;
      const twinkle = reduced ? 0.85 : 0.6 + 0.4 * Math.sin(t * 2.1 + pt.phase);
      const r = pt.size * twinkle;
      ctx.moveTo(x + r, y);
      ctx.arc(x, y, r, 0, Math.PI * 2);
      hasPt = true;
    }
    if (hasPt) ctx.fill();
  }

  ctx.restore();
}

interface HomeHeroBackdropProps {
  /** 指向中心徽标元素，用于像素级对齐光场核心与徽标中心 */
  anchorRef?: React.RefObject<HTMLDivElement>;
  /** 被数据面板、运行中总览或全屏弹窗遮挡时显式暂停 */
  paused?: boolean;
}

/**
 * 启动页头部的全宽「AI 神经空间光场」背景：
 * 静态层离屏预渲染 + 单张精灵图集复用 + 路径合批、30fps 节流、
 * 页面隐藏 / 遮挡 / 滚出视口 / 无人观看时零空转暂停，并响应 25 套深浅主题切换。
 */
export const HomeHeroBackdrop: React.FC<HomeHeroBackdropProps> = ({ anchorRef, paused = false }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pausedPropRef = useRef(paused);
  const syncPlaybackRef = useRef<(() => void) | null>(null);
  pausedPropRef.current = paused;

  useEffect(() => {
    syncPlaybackRef.current?.();
  }, [paused]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const model = buildHeroBackdrop();
    const coordX = new Float32Array(model.nodes.length);
    const coordY = new Float32Array(model.nodes.length);
    const coordWave = new Float32Array(model.nodes.length);

    const mediaQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    let reduced = mediaQuery?.matches ?? false;
    let themeCache = buildThemeCache(model, readPalette());
    let geomCache: GeometryCache | null = null;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let cx = 0;
    let cy = 0;
    let inView = true;
    let frame = 0;
    let resizeRaf = 0;
    let last = 0;
    let started = performance.now();
    let pausedAt = 0;

    const syncAnchor = (): boolean => {
      let nextCx = width / 2;
      let nextCy = height * 0.42;
      const anchor = anchorRef?.current;
      if (anchor && width > 0 && height > 0) {
        const cRect = canvas.getBoundingClientRect();
        const aRect = anchor.getBoundingClientRect();
        if (cRect.width > 0 && aRect.width > 0) {
          nextCx = aRect.left + aRect.width / 2 - cRect.left;
          nextCy = aRect.top + aRect.height / 2 - cRect.top;
        }
      }
      const changed = Math.abs(nextCx - cx) > 0.5 || Math.abs(nextCy - cy) > 0.5;
      cx = nextCx;
      cy = nextCy;
      return changed;
    };

    const shouldPause = () =>
      pausedPropRef.current
      || document.hidden
      || document.documentElement.dataset.motionPaused === 'true'
      || width === 0
      || height === 0
      || !inView;

    const stopLoop = (now = performance.now()) => {
      if (frame) {
        cancelAnimationFrame(frame);
        frame = 0;
      }
      if (!pausedAt) pausedAt = now;
    };

    const resize = (forceRebuild = false) => {
      const nextWidth = canvas.clientWidth;
      const nextHeight = canvas.clientHeight;
      if (nextWidth === 0 || nextHeight === 0) {
        width = 0;
        height = 0;
        stopLoop();
        return;
      }
      const nextDpr = resolveHeroDpr(nextWidth, nextHeight);
      const pxW = Math.max(1, Math.round(nextWidth * nextDpr));
      const pxH = Math.max(1, Math.round(nextHeight * nextDpr));
      const sizeChanged = canvas.width !== pxW || canvas.height !== pxH || width !== nextWidth || height !== nextHeight;
      width = nextWidth;
      height = nextHeight;
      dpr = nextDpr;
      if (sizeChanged) {
        canvas.width = pxW;
        canvas.height = pxH;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const anchorChanged = syncAnchor();
      if (forceRebuild || sizeChanged || anchorChanged || !geomCache) {
        geomCache = buildGeometryCache(ctx, width, height, dpr, cx, cy, themeCache);
      }
    };

    const renderFrame = (now: number) => {
      if (width === 0 || height === 0 || !geomCache) return;
      const elapsed = Math.max(0, (now - started) / 1000);
      drawBackdrop(ctx, model, themeCache, geomCache, coordX, coordY, coordWave, width, height, cx, cy, elapsed, reduced);
    };

    const loop = (now: number) => {
      if (reduced || shouldPause()) {
        frame = 0;
        if (!pausedAt) pausedAt = now;
        return;
      }
      if (now - last < FRAME_MS) {
        frame = requestAnimationFrame(loop);
        return;
      }
      // 兜底：祖先容器被直接设 display:none 而 ResizeObserver 尚未回调时，立即感知并停止循环
      if (canvas.clientWidth === 0 || canvas.clientHeight === 0) {
        width = 0;
        height = 0;
        frame = 0;
        if (!pausedAt) pausedAt = now;
        return;
      }
      last = now;
      renderFrame(now);
      frame = requestAnimationFrame(loop);
    };

    const syncPlayback = () => {
      if (reduced || shouldPause()) {
        stopLoop();
        return;
      }
      if (frame) return;
      if (pausedAt) {
        started += performance.now() - pausedAt;
        pausedAt = 0;
      }
      frame = requestAnimationFrame(loop);
    };
    syncPlaybackRef.current = syncPlayback;

    resize(true);
    renderFrame(performance.now());
    syncPlayback();

    const scheduleResize = () => {
      if (canvas.clientWidth === 0 || canvas.clientHeight === 0) {
        resize();
        return;
      }
      if (resizeRaf) return;
      resizeRaf = requestAnimationFrame(() => {
        resizeRaf = 0;
        resize();
        renderFrame(performance.now());
        syncPlayback();
      });
    };

    const resizeObserver = new ResizeObserver(scheduleResize);
    resizeObserver.observe(canvas);
    if (anchorRef?.current) resizeObserver.observe(anchorRef.current);

    const intersectionObserver = typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver((entries) => {
        const entry = entries[0];
        if (!entry) return;
        inView = entry.isIntersecting;
        syncPlayback();
      })
      : null;
    intersectionObserver?.observe(canvas);

    const pauseObserver = new MutationObserver(syncPlayback);
    pauseObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-motion-paused'] });

    const themeObserver = new MutationObserver(() => {
      themeCache = buildThemeCache(model, readPalette());
      if (width > 0 && height > 0) {
        geomCache = buildGeometryCache(ctx, width, height, dpr, cx, cy, themeCache);
        renderFrame(performance.now());
      }
    });
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme', 'data-theme-mode', 'style', 'class'],
    });

    const onReducedChange = (e: MediaQueryListEvent) => {
      reduced = e.matches;
      renderFrame(performance.now());
      syncPlayback();
    };
    mediaQuery?.addEventListener?.('change', onReducedChange);
    document.addEventListener('visibilitychange', syncPlayback);

    return () => {
      syncPlaybackRef.current = null;
      cancelAnimationFrame(frame);
      cancelAnimationFrame(resizeRaf);
      resizeObserver.disconnect();
      intersectionObserver?.disconnect();
      pauseObserver.disconnect();
      themeObserver.disconnect();
      mediaQuery?.removeEventListener?.('change', onReducedChange);
      document.removeEventListener('visibilitychange', syncPlayback);
    };
  }, [anchorRef]);

  return (
    <div className="home-hero-stage" aria-hidden="true">
      <canvas ref={canvasRef} className="home-hero-canvas" data-home-hero-backdrop />
    </div>
  );
};

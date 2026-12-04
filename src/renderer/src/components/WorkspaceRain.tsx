import React, { useEffect, useRef } from 'react';
import { ThemeId } from '../types';
import { THEME_MODE } from '../themes';
import {
  ambientGust,
  readStatusTextSurfaces,
  registerAmbientCanvasLayer,
  updateAmbientLayerIntensity,
} from './statusTextSurfaces';

interface WorkspaceRainProps {
  /** 下雨强度：0 关闭，1 ~ 100 连续调节雨滴密度、尺寸与下落速度 */
  intensity: number;
  /** 当前生效主题，用于同步雨滴色调与明暗对比 */
  theme: ThemeId;
}

interface RainDrop {
  x: number;
  y: number;
  layer: 0 | 1 | 2;
  length: number;
  speed: number;
  jitter: number;
  impactY?: number;
}

interface SplashDroplet {
  /** 水平飞溅速度（px/s），左右不对称且微顺风向 */
  vx: number;
  /** 初始向上弹跳速度（px/s） */
  vy: number;
  /** 水珠微粒半径（px） */
  size: number;
}

interface RainSplash {
  x: number;
  y: number;
  age: number;
  maxAge: number;
  radius: number;
  /** 是否落在底部地面（相对文字表面更舒展） */
  onGround: boolean;
  droplets: SplashDroplet[];
}

/** 贴在玻璃上的静止小水珠，可缓慢出现、蒸发，或被下滑的大水滴吞并 */
interface GlassBead {
  x: number;
  y: number;
  radius: number;
  age: number;
  maxAge: number;
  /** 0 = 圆润微珠，1 = 轻微垂坠微珠 */
  variant: 0 | 1;
}

/** 水滴滑过玻璃后留在原位的极细湿痕节点（坐标钉死在玻璃上，按年龄蒸发） */
interface WetTrackPoint {
  x: number;
  y: number;
  age: number;
  maxAge: number;
}

/** 水滴滑过时在玻璃原位脱落的残留微珠（不随主水滴移动） */
interface ResidualBead {
  x: number;
  y: number;
  radius: number;
  age: number;
  maxAge: number;
}

/** 顺着玻璃走走停停下滑的较大水滴 */
interface GlassDrop {
  x: number;
  y: number;
  radius: number;
  baseRadius: number;
  speed: number;
  /** 当前横向微倾率（模拟玻璃表面亲疏水差异与微折，不是周期波浪） */
  drift: number;
  /** 距离下一次微折的剩余滑行距离 */
  nextTurnDist: number;
  /** 起步前的粘滞等待时间，或途中表面张力引起的短暂停顿时间 */
  pauseTimer: number;
  /** 距离下一次途中短停的剩余滑行距离 */
  nextStallDist: number;
  /** 本次滑行的剩余可滑距离（耗尽后停驻为静止水珠并淡出） */
  remainingTravel: number;
  /** 当前瞬时滑行速度（用于平滑加减速与粘滞起步） */
  velocity: number;
  /** 已经滑行的总距离 */
  traveled: number;
  /** 距离上一个记录的湿痕节点 / 残留微珠的滑行距离 */
  sinceTrack: number;
  sinceResidue: number;
  nextResidueGap: number;
  /** 停驻后的淡出计时 */
  fadeAge: number;
  /** 出生淡入计时，避免凭空硬闪 */
  bornAge: number;
  track: WetTrackPoint[];
  residues: ResidualBead[];
}

interface LightningBolt {
  mainPath: Path2D;
  branchPath: Path2D;
  originX: number;
  hasRestrike: boolean;
  skyGlow?: CanvasGradient | null;
}

/** 递归中点偏移生成自然高频锯齿电弧段，避免生硬折线与笔直分叉 */
function subdivideBolt(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  jitter: number,
  depth: number,
  out: Array<[number, number]>,
) {
  if (depth <= 0) {
    out.push([x1, y1]);
    return;
  }
  const mx = (x0 + x1) * 0.5 + (Math.random() - 0.5) * jitter;
  const my = (y0 + y1) * 0.5 + (Math.random() - 0.5) * jitter * 0.28;
  subdivideBolt(x0, y0, mx, my, jitter * 0.54, depth - 1, out);
  subdivideBolt(mx, my, x1, y1, jitter * 0.54, depth - 1, out);
}

/** 闪电双脉冲余晖曲线：主击穿 + 可选二次回击 + 柔和衰减 */
function lightningPulse(age: number, duration: number, hasRestrike: boolean): number {
  if (age < 0 || age >= duration) return 0;
  const t = age / duration;
  // 初次击穿：快速点亮并迅速回落
  const primary = t < 0.06 ? t / 0.06 : Math.exp(-(t - 0.06) * 11.5);
  // 二次回击：短暂回闪，模拟真实雷电回击闪动感
  const restrike = hasRestrike
    ? 0.62 * Math.exp(-Math.pow((t - 0.26) / 0.055, 2))
    : 0;
  // 尾段微弱余晖
  const tail = 0.22 * Math.exp(-Math.max(0, t - 0.22) * 5.2) * (1 - t);
  return Math.min(1, Math.max(primary, restrike) + tail * 0.35);
}

const SPLASH_ALPHA_BANDS = [0.86, 0.54, 0.24];
// 雨丝分段：[起点比例, 终点比例, 透明度]，从尾到头逐段变实
const STREAK_BANDS: ReadonlyArray<readonly [number, number, number]> = [[0, 0.34, 0.32], [0.34, 0.68, 0.72], [0.68, 1, 1]];
let streakBuffer = new Float32Array(1024);
const SPLASH_GRAVITY = 320;

function makeRainSplash(
  x: number,
  y: number,
  factor: number,
  onGround: boolean,
  windRatio: number,
): RainSplash {
  const count = onGround ? 4 + (Math.random() < 0.45 ? 1 : 0) : 3;
  const droplets: SplashDroplet[] = [];
  const scale = onGround ? 1 : 0.72;
  for (let k = 0; k < count; k++) {
    // 将飞溅水珠错落分布到左右两侧，并叠加轻微风向偏移，避免千篇一律对称印章
    const baseSide = count === 1 ? 0 : (k / (count - 1)) * 2 - 1;
    const spread = baseSide + (Math.random() - 0.5) * 0.42;
    const speedMag = (18 + factor * 30) * scale * (0.65 + Math.random() * 0.65);
    droplets.push({
      vx: spread * speedMag + windRatio * 18,
      vy: (42 + factor * 58) * scale * (0.62 + Math.random() * 0.58) * (1 - Math.abs(spread) * 0.22),
      size: (0.65 + Math.random() * 0.72) * scale,
    });
  }
  return {
    x,
    y,
    age: 0,
    maxAge: (onGround ? 0.34 : 0.28) + Math.random() * 0.14,
    radius: (onGround ? 4.2 + factor * 6.5 : 2.8 + factor * 4.2) * (0.85 + Math.random() * 0.3),
    onGround,
    droplets,
  };
}
const GLASS_SPRITE_CELL = 48;
const GLASS_ATLAS_CELLS = 3; // 0: 静止微珠  1: 下滑垂坠水珠  2: 残留小微珠
const MAX_TRACK_POINTS = 28;
const MAX_RESIDUAL_BEADS = 18;
const TRACK_FADE_SEC = 3.2;
const RESIDUE_FADE_SEC = 4.6;
const REST_FADE_SEC = 2.6;

function makeGlassBead(width: number, height: number, randomAge: boolean): GlassBead {
  const roll = Math.random();
  // 大多数是极细小的雾状微珠，少量稍大，保持画面清透不遮字
  const radius = roll < 0.72
    ? 0.95 + Math.random() * 0.85
    : 1.8 + Math.random() * 1.15;
  const maxAge = 14 + Math.random() * 20;
  return {
    x: Math.random() * width,
    y: Math.random() * height * 0.92,
    radius,
    age: randomAge ? Math.random() * maxAge : 0,
    maxAge,
    variant: radius > 2.1 ? 1 : 0,
  };
}

function makeGlassDrop(width: number, height: number, randomProgress: boolean): GlassDrop {
  const y = Math.random() * height * 0.62;
  const baseRadius = 2.3 + Math.random() * 1.45;
  const totalTravel = Math.min(95 + Math.random() * 340, Math.max(60, height * 0.9 - y));
  const drop: GlassDrop = {
    x: width * 0.04 + Math.random() * width * 0.92,
    y,
    radius: baseRadius,
    baseRadius,
    speed: 62 + Math.random() * 82,
    drift: (Math.random() - 0.5) * 0.09,
    nextTurnDist: 18 + Math.random() * 28,
    pauseTimer: 0.4 + Math.random() * 3.8,
    nextStallDist: 35 + Math.random() * 75,
    remainingTravel: totalTravel,
    velocity: 0,
    traveled: 0,
    sinceTrack: 0,
    sinceResidue: 0,
    nextResidueGap: 9 + Math.random() * 12,
    fadeAge: 0,
    bornAge: randomProgress ? 1 : 0,
    track: [],
    residues: [],
  };

  if (randomProgress && Math.random() < 0.55) {
    // 初始预演一小段历史湿痕（固定在玻璃原位），让首帧就有自然层次
    const steps = 3 + Math.floor(Math.random() * 6);
    let cx = drop.x;
    let cy = drop.y;
    const preStep = 6 + Math.random() * 5;
    drop.track.push({ x: cx, y: cy, age: steps * 0.18, maxAge: TRACK_FADE_SEC });
    for (let s = 1; s <= steps; s++) {
      cx += drop.drift * preStep + (Math.random() - 0.5) * 0.8;
      cy += preStep;
      const age = (steps - s) * 0.16;
      drop.track.push({ x: cx, y: cy, age, maxAge: TRACK_FADE_SEC });
      if (s % 2 === 1 && s < steps) {
        drop.residues.push({
          x: cx + (Math.random() - 0.5) * 0.6,
          y: cy,
          radius: 0.65 + Math.random() * 0.55,
          age: age * 0.85,
          maxAge: RESIDUE_FADE_SEC,
        });
      }
    }
    drop.x = cx;
    drop.y = cy;
    drop.traveled = steps * preStep;
    drop.remainingTravel = Math.max(24, drop.remainingTravel - drop.traveled);
    drop.pauseTimer = Math.random() < 0.5 ? 0.35 + Math.random() * 2.2 : 0;
  }

  return drop;
}

/**
 * 预烘焙透明玻璃水珠离屏图集：
 * 用透明中腹 + 极轻外投影 + 底部透光焦散弧 + 左上微高光表现液滴折射感，
 * 避免实心深色椭圆造成的「小黑点 / 蝌蚪头」观感，且帧循环只需一次 drawImage。
 */
function buildGlassDropletAtlas(isLight: boolean): HTMLCanvasElement | null {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
    return null;
  }
  const canvas = document.createElement('canvas');
  canvas.width = GLASS_SPRITE_CELL * GLASS_ATLAS_CELLS;
  canvas.height = GLASS_SPRITE_CELL;
  const sctx = canvas.getContext('2d');
  if (!sctx) return null;

  const paintDroplet = (cell: number, rxRatio: number, ryRatio: number, softResidue: boolean) => {
    const cx = cell * GLASS_SPRITE_CELL + GLASS_SPRITE_CELL / 2;
    const cy = GLASS_SPRITE_CELL / 2;
    const base = GLASS_SPRITE_CELL * 0.36;
    const rx = base * rxRatio;
    const ry = base * ryRatio;

    sctx.save();
    sctx.translate(cx, cy);

    // 1. 贴玻璃的极轻下方接触影（水珠厚重感来源，但不做成黑球）
    const shadowGrad = sctx.createRadialGradient(0, ry * 0.28, rx * 0.15, 0, ry * 0.28, rx * 1.28);
    shadowGrad.addColorStop(0, isLight ? 'rgba(15, 28, 44, 0.16)' : 'rgba(2, 6, 12, 0.34)');
    shadowGrad.addColorStop(0.7, isLight ? 'rgba(15, 28, 44, 0.06)' : 'rgba(2, 6, 12, 0.12)');
    shadowGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    sctx.fillStyle = shadowGrad;
    sctx.beginPath();
    sctx.ellipse(0, ry * 0.28, rx * 1.22, ry * 1.15, 0, 0, Math.PI * 2);
    sctx.fill();

    // 2. 透明水珠主体：中心完全透空，不画均匀整圈亮边（避免肥皂泡感），靠上下明暗折射立出体积
    sctx.save();
    sctx.scale(1, ry / rx);
    const bodyGrad = sctx.createLinearGradient(0, -rx, 0, rx);
    if (isLight) {
      bodyGrad.addColorStop(0, softResidue ? 'rgba(34, 56, 82, 0.22)' : 'rgba(26, 48, 74, 0.28)');
      bodyGrad.addColorStop(0.32, 'rgba(90, 125, 162, 0.04)');
      bodyGrad.addColorStop(0.72, 'rgba(220, 236, 252, 0.05)');
      bodyGrad.addColorStop(1, 'rgba(255, 255, 255, 0.34)');
    } else {
      bodyGrad.addColorStop(0, softResidue ? 'rgba(6, 12, 22, 0.30)' : 'rgba(4, 10, 20, 0.42)');
      bodyGrad.addColorStop(0.38, 'rgba(130, 170, 215, 0.03)');
      bodyGrad.addColorStop(0.74, 'rgba(185, 218, 252, 0.07)');
      bodyGrad.addColorStop(1, 'rgba(218, 238, 255, 0.24)');
    }
    sctx.fillStyle = bodyGrad;
    sctx.beginPath();
    sctx.arc(0, 0, rx, 0, Math.PI * 2);
    sctx.fill();

    // 3. 上边缘极细暗缘，增强贴合玻璃的重力轮廓
    sctx.strokeStyle = isLight ? 'rgba(22, 42, 66, 0.22)' : 'rgba(2, 8, 16, 0.48)';
    sctx.lineWidth = 1.2;
    sctx.beginPath();
    sctx.arc(0, 0, rx * 0.96, Math.PI * 1.10, Math.PI * 1.90);
    sctx.stroke();

    // 4. 底部半月形透光焦散弧（真实透明水珠最核心的光学特征）
    const causticGrad = sctx.createRadialGradient(0, rx * 0.62, rx * 0.04, 0, rx * 0.46, rx * 0.64);
    causticGrad.addColorStop(0, isLight ? 'rgba(255, 255, 255, 0.84)' : 'rgba(224, 240, 255, 0.60)');
    causticGrad.addColorStop(0.52, isLight ? 'rgba(232, 246, 255, 0.24)' : 'rgba(182, 216, 250, 0.16)');
    causticGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    sctx.fillStyle = causticGrad;
    sctx.beginPath();
    sctx.arc(0, 0, rx * 0.94, Math.PI * 0.16, Math.PI * 0.84);
    sctx.fill();

    // 底部细亮边弧线
    sctx.strokeStyle = isLight ? 'rgba(255, 255, 255, 0.68)' : 'rgba(228, 243, 255, 0.46)';
    sctx.lineWidth = softResidue ? 1.0 : 1.35;
    sctx.lineCap = 'round';
    sctx.beginPath();
    sctx.arc(0, 0, rx * 0.87, Math.PI * 0.24, Math.PI * 0.76);
    sctx.stroke();
    sctx.restore();

    // 5. 左上方微小锐利针尖高光
    if (!softResidue) {
      const specGrad = sctx.createRadialGradient(-rx * 0.30, -ry * 0.34, 0, -rx * 0.30, -ry * 0.34, rx * 0.24);
      specGrad.addColorStop(0, isLight ? 'rgba(255, 255, 255, 0.94)' : 'rgba(242, 249, 255, 0.82)');
      specGrad.addColorStop(0.45, isLight ? 'rgba(255, 255, 255, 0.26)' : 'rgba(220, 240, 255, 0.20)');
      specGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      sctx.fillStyle = specGrad;
      sctx.beginPath();
      sctx.ellipse(-rx * 0.30, -ry * 0.34, rx * 0.22, ry * 0.16, -0.45, 0, Math.PI * 2);
      sctx.fill();
    }

    sctx.restore();
  };

  // cell 0: 附着静止圆润微珠
  paintDroplet(0, 1.0, 1.04, false);
  // cell 1: 重力垂坠略拉长的滑落水珠（饱满不尖）
  paintDroplet(1, 0.96, 1.16, false);
  // cell 2: 滑过后遗留在玻璃上的小微珠
  paintDroplet(2, 0.95, 1.0, true);

  return canvas;
}

function drawDroplet(
  ctx: CanvasRenderingContext2D,
  atlas: HTMLCanvasElement | null,
  x: number,
  y: number,
  radius: number,
  cell: 0 | 1 | 2,
  alpha: number,
  isLight: boolean,
) {
  if (alpha <= 0.01 || radius <= 0.25) return;
  if (atlas) {
    // 图集里水珠主体半径约为 GLASS_SPRITE_CELL * 0.36，按此比例映射回 CSS 像素
    const drawSize = (radius / 0.36) * 2;
    ctx.globalAlpha = alpha;
    ctx.drawImage(
      atlas,
      cell * GLASS_SPRITE_CELL,
      0,
      GLASS_SPRITE_CELL,
      GLASS_SPRITE_CELL,
      x - drawSize / 2,
      y - drawSize / 2,
      drawSize,
      drawSize,
    );
    return;
  }
  // 无 DOM Canvas 回退（如 Node 确定性单元测试）：用轻量矢量弧表现透光微珠
  const ry = cell === 1 ? radius * 1.15 : radius * 1.03;
  ctx.globalAlpha = alpha * (isLight ? 0.18 : 0.22);
  ctx.fillStyle = isLight ? '#203854' : '#c8e2ff';
  ctx.beginPath();
  ctx.ellipse(x, y, radius, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = alpha * 0.56;
  ctx.strokeStyle = isLight ? '#ffffff' : '#e8f5ff';
  ctx.lineWidth = Math.max(0.6, radius * 0.25);
  ctx.beginPath();
  ctx.arc(x, y, radius * 0.82, Math.PI * 0.22, Math.PI * 0.78);
  ctx.stroke();
}

export function clampRainIntensity(value: unknown, fallback = 0): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.min(100, Math.round(value)));
}

function resolveRainColors(theme: ThemeId): [string, string, string, string] {
  const isLight = THEME_MODE[theme] === 'light';
  const styles = getComputedStyle(document.documentElement);
  const accent = styles.getPropertyValue('--color-accent').trim() || (isLight ? '0 113 227' : '64 156 255');
  const fg = styles.getPropertyValue('--color-fg').trim() || (isLight ? '29 29 31' : '245 245 247');
  if (isLight) {
    return [
      `rgb(${accent} / 0.14)`,
      `rgb(${accent} / 0.24)`,
      `rgb(${fg} / 0.22)`,
      `rgb(${accent} / 0.46)`,
    ];
  }
  return [
    `rgb(${fg} / 0.12)`,
    `rgb(${accent} / 0.22)`,
    `rgb(${fg} / 0.34)`,
    `rgb(${fg} / 0.56)`,
  ];
}

function makeDrop(width: number, height: number, factor: number, randomY: boolean): RainDrop {
  const roll = Math.random();
  // 远中近三层速度差拉开一些；雨丝长度 = 自身下落速度 × 曝光时间，越快越长，接近真实拍到的雨
  const layer: 0 | 1 | 2 = roll < 0.45 ? 0 : roll < 0.8 ? 1 : 2;
  const depth = layer === 0 ? 0.56 : layer === 1 ? 0.88 : 1.28;
  const speed = (440 + factor * 820) * depth * (0.86 + Math.random() * 0.28);
  const length = speed * 0.021 * (0.9 + Math.random() * 0.2);
  return {
    x: Math.random() * (width + 240) - 120,
    y: randomY ? Math.random() * height : -length - Math.random() * 140,
    layer,
    length,
    speed,
    jitter: (Math.random() - 0.5) * 0.04,
  };
}

/**
 * 全工作区下雨氛围层：与雪景共用单个全屏 Canvas 与 36 FPS 帧时钟，
 * pointer-events: none 不干扰任何交互，前景玻璃水珠采用预烘焙透明微透镜图集与
 * 原位湿痕残留珠，水花按透明度分桶合批描边，窗口隐藏或强度为 0 时零动画开销。
 */
export const WorkspaceRain: React.FC<WorkspaceRainProps> = React.memo(({ intensity, theme }) => {
  const level = clampRainIntensity(intensity, 0);
  const active = level > 0;
  const levelRef = useRef(level);
  levelRef.current = level;
  const reconcileRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!active) return;
    const colors = resolveRainColors(theme);
    const isLight = THEME_MODE[theme] === 'light';
    const dropletAtlas = buildGlassDropletAtlas(isLight);

    let width = Math.max(1, window.innerWidth);
    let height = Math.max(1, window.innerHeight);
    let drops: RainDrop[] = [];
    const splashes: RainSplash[] = [];
    const glassDrops: GlassDrop[] = [];
    const glassBeads: GlassBead[] = [];
    let lightning: LightningBolt | null = null;
    let lightningAge = 0;
    let lightningWait = 4 + Math.random() * 6;
    const lightningDuration = 0.56;
    let lastLightningZone = -1;

    // 每次雷电只生成主干与细分支两条有界分形路径，整次闪光复用；不分配额外画布、不使用 shadowBlur。
    const makeLightning = (): LightningBolt => {
      const mainPath = new Path2D();
      const branchPath = new Path2D();
      // Choose a different third of the window on every strike.
      const zone = lastLightningZone < 0 ? Math.floor(Math.random() * 3)
        : (lastLightningZone + 1 + Math.floor(Math.random() * 2)) % 3;
      lastLightningZone = zone;
      const startX = width * (0.08 + (zone + Math.random() * 0.78) * 0.29);
      const startY = -8;
      const endY = height * (0.50 + Math.random() * 0.34);
      const endX = Math.max(
        width * 0.05,
        Math.min(width * 0.95, startX + (Math.random() - 0.5) * Math.min(width * 0.22, 260)),
      );

      // 主干经 5 级中点偏移生成 32 段高频自然电弧，整条贯通无拼接断崖
      const mainPts: Array<[number, number]> = [[startX, startY]];
      subdivideBolt(startX, startY, endX, endY, Math.min(width * 0.11, 138), 5, mainPts);
      mainPath.moveTo(mainPts[0][0], mainPts[0][1]);
      for (let i = 1; i < mainPts.length; i++) {
        mainPath.lineTo(mainPts[i][0], mainPts[i][1]);
      }

      // 细分支：从主干不同高度分出 3 条高频曲折树状分叉（每条 8 段，再附 1 条 4 段次级分叉）
      const branchIndices = [6, 13, 21];
      for (let b = 0; b < branchIndices.length; b++) {
        const idx = Math.min(mainPts.length - 5, branchIndices[b] + Math.floor(Math.random() * 3));
        const [bx0, by0] = mainPts[idx];
        const dir = (b % 2 === 0 ? 1 : -1) * (Math.random() < 0.72 ? 1 : -1);
        const reachX = dir * (52 + Math.random() * 92) * (1 - b * 0.16);
        const reachY = (68 + Math.random() * 106) * (1 - b * 0.14);
        const bPts: Array<[number, number]> = [[bx0, by0]];
        subdivideBolt(bx0, by0, bx0 + reachX, by0 + reachY, 44 * (1 - b * 0.15), 3, bPts);
        branchPath.moveTo(bPts[0][0], bPts[0][1]);
        for (let k = 1; k < bPts.length; k++) {
          branchPath.lineTo(bPts[k][0], bPts[k][1]);
        }
        if (b === 0 && bPts.length >= 5) {
          const [sx0, sy0] = bPts[4];
          const subDir = dir * (Math.random() < 0.5 ? 1 : -0.75);
          const sPts: Array<[number, number]> = [[sx0, sy0]];
          subdivideBolt(sx0, sy0, sx0 + subDir * (34 + Math.random() * 36), sy0 + 42 + Math.random() * 44, 22, 2, sPts);
          branchPath.moveTo(sPts[0][0], sPts[0][1]);
          for (let k = 1; k < sPts.length; k++) {
            branchPath.lineTo(sPts[k][0], sPts[k][1]);
          }
        }
      }

      return {
        mainPath,
        branchPath,
        originX: startX,
        hasRestrike: Math.random() < 0.65,
      };
    };

    const currentFactor = () => Math.max(0.01, levelRef.current / 100);

    const targetCount = (factor: number) => {
      const areaScale = Math.max(0.55, Math.min(1.6, (width * height) / (1440 * 900)));
      return Math.round((12 + factor * 88) * areaScale);
    };

    const syncDropPool = (factor: number) => {
      const desired = targetCount(factor);
      if (drops.length < desired) {
        while (drops.length < desired) drops.push(makeDrop(width, height, factor, true));
      } else if (drops.length > desired) {
        drops.length = desired;
      }
      const glassCount = Math.min(10, Math.max(2, Math.round(2 + factor * 8)));
      while (glassDrops.length < glassCount) {
        glassDrops.push(makeGlassDrop(width, height, true));
      }
      glassDrops.length = glassCount;

      const beadCount = Math.min(68, Math.max(22, Math.round(22 + factor * 46)));
      while (glassBeads.length < beadCount) {
        glassBeads.push(makeGlassBead(width, height, true));
      }
      glassBeads.length = beadCount;
    };

    reconcileRef.current = () => {
      syncDropPool(currentFactor());
      updateAmbientLayerIntensity('rain', levelRef.current);
    };

    const unregister = registerAmbientCanvasLayer('rain', {
      order: 0,
      intensity: levelRef.current,
      onResize: (nextWidth, nextHeight) => {
        width = nextWidth;
        height = nextHeight;
        splashes.length = 0;
        glassDrops.length = 0;
        glassBeads.length = 0;
        lightning = null;
        syncDropPool(currentFactor());
      },
      onDraw: (ctx, drawWidth, drawHeight, _scaleX, _scaleY, dt, now) => {
        width = drawWidth;
        height = drawHeight;
        const factor = currentFactor();
        // 用动画步长计时：失焦 / 隐藏时不补播；减少动态效果的静态帧不产生雷电。
        if (dt <= 0) {
          lightning = null;
        } else if (lightning) {
          lightningAge += dt;
          if (lightningAge >= lightningDuration) lightning = null;
        } else {
          lightningWait -= dt;
          if (lightningWait <= 0) {
            lightning = makeLightning();
            lightningAge = 0;
            lightningWait = 7 + (1 - factor) * 13 + Math.random() * 9;
          }
        }

        if (lightning) {
          const pulse = lightningPulse(lightningAge, lightningDuration, lightning.hasRestrike);
          if (pulse > 0.01) {
            // 1. 以雷击云层入口为中心的局部柔和天光，替代刺眼的全屏纯色闪烁（整次闪光复用同一渐变）
            if (lightning.skyGlow === undefined) {
              const skyGlow = typeof ctx.createRadialGradient === 'function'
                ? ctx.createRadialGradient(
                    lightning.originX,
                    0,
                    0,
                    lightning.originX,
                    height * 0.08,
                    Math.max(width, height) * 0.62,
                  )
                : null;
              if (skyGlow && typeof skyGlow.addColorStop === 'function') {
                if (isLight) {
                  skyGlow.addColorStop(0, 'rgba(130, 178, 232, 0.16)');
                  skyGlow.addColorStop(0.42, 'rgba(148, 188, 232, 0.06)');
                  skyGlow.addColorStop(1, 'rgba(148, 188, 232, 0)');
                } else {
                  skyGlow.addColorStop(0, 'rgba(176, 212, 255, 0.18)');
                  skyGlow.addColorStop(0.38, 'rgba(130, 176, 238, 0.07)');
                  skyGlow.addColorStop(1, 'rgba(110, 158, 224, 0)');
                }
                lightning.skyGlow = skyGlow;
              } else {
                lightning.skyGlow = null;
              }
            }
            if (lightning.skyGlow) {
              ctx.fillStyle = lightning.skyGlow;
              ctx.globalAlpha = pulse * (0.75 + factor * 0.25);
            } else {
              ctx.fillStyle = isLight ? '#94bce8' : '#b6d4ff';
              ctx.globalAlpha = pulse * (isLight ? 0.05 : 0.08);
            }
            ctx.fillRect(0, 0, width, height);

            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            const intensityScale = 0.72 + factor * 0.28;

            // 2. 渐进柔光晕（多档极低透明度由宽到窄叠加，无硬边套管感，且零 shadowBlur 开销）
            ctx.globalAlpha = pulse * (isLight ? 0.055 : 0.065) * intensityScale;
            ctx.strokeStyle = isLight ? '#7ca5d6' : '#7cb8ff';
            ctx.lineWidth = 6.5;
            ctx.stroke(lightning.mainPath);

            ctx.globalAlpha = pulse * (isLight ? 0.14 : 0.18) * intensityScale;
            ctx.strokeStyle = isLight ? '#8db4e0' : '#9ccaff';
            ctx.lineWidth = 3.0;
            ctx.stroke(lightning.mainPath);

            // 3. 树状细分支（先淡晕后细芯，比主干更纤细且冷却略快）
            const branchFade = Math.max(0, 1 - (lightningAge / lightningDuration) * 1.15);
            ctx.globalAlpha = pulse * branchFade * (isLight ? 0.10 : 0.12) * intensityScale;
            ctx.strokeStyle = isLight ? '#86add8' : '#98c8ff';
            ctx.lineWidth = 2.1;
            ctx.stroke(lightning.branchPath);
            ctx.globalAlpha = pulse * branchFade * (isLight ? 0.36 : 0.54) * intensityScale;
            ctx.strokeStyle = isLight ? '#dbe9fa' : '#dceeff';
            ctx.lineWidth = 0.72;
            ctx.stroke(lightning.branchPath);

            // 4. 主干冷白内弧与炽白细电芯
            ctx.globalAlpha = pulse * (isLight ? 0.38 : 0.48) * intensityScale;
            ctx.strokeStyle = isLight ? '#a2c2e6' : '#cbe4ff';
            ctx.lineWidth = 1.45;
            ctx.stroke(lightning.mainPath);

            ctx.globalAlpha = pulse * (isLight ? 0.78 : 0.90) * intensityScale;
            ctx.strokeStyle = isLight ? '#ffffff' : '#f8fcff';
            ctx.lineWidth = 0.75;
            ctx.stroke(lightning.mainPath);

            ctx.globalAlpha = 1;
          }
        }
        const surfaces = dt > 0 ? readStatusTextSurfaces(now) : [];
        const firstTextY = surfaces[0]?.y ?? height;
        const lastTextY = surfaces[surfaces.length - 1]?.y ?? 0;
        const windRatio = 0.08 + factor * 0.14 + ambientGust(now) * (0.04 + factor * 0.06);
        const widths: [number, number, number] = [
          0.6 + factor * 0.3,
          0.85 + factor * 0.55,
          1.2 + factor * 0.8,
        ];

        // 雨丝分三段描边：尾部最淡、头部最亮，表现运动模糊的拖尾；平头端点避免分段接缝处出现亮点
        ctx.lineCap = 'butt';
        ctx.globalAlpha = 1;

        for (let layer = 0 as 0 | 1 | 2; layer < 3; layer = (layer + 1) as 0 | 1 | 2) {
          let segmentCount = 0;
          if (streakBuffer.length < drops.length * 4) streakBuffer = new Float32Array(drops.length * 8);
          ctx.strokeStyle = colors[layer];
          ctx.lineWidth = widths[layer];
          for (let i = 0; i < drops.length; i++) {
            const drop = drops[i];
            if (drop.layer !== layer) continue;
            const slant = windRatio + drop.jitter;
            if (dt > 0) {
              const previousTip = drop.y + drop.length;
              const dy = drop.speed * dt;
              drop.y += dy;
              drop.x += dy * slant;
              const tip = drop.y + drop.length;
              if (drop.impactY === undefined && tip >= firstTextY) {
                let hitTextY = -1;
                if (previousTip < lastTextY) {
                  for (let s = 0; s < surfaces.length; s++) {
                    const surface = surfaces[s];
                    if (previousTip >= surface.y || tip < surface.y) continue;
                    const x = drop.x + (surface.y - drop.y) * slant;
                    if (x >= surface.left && x <= surface.right) {
                      hitTextY = surface.y;
                      break;
                    }
                  }
                }
                const impactY = hitTextY >= 0 ? hitTextY : height;
                if (previousTip < impactY && tip >= impactY) {
                  drop.impactY = impactY;
                }
                const impactX = drop.x + (impactY - drop.y) * slant;
                if (drop.impactY !== undefined && layer > 0 && splashes.length < 32 && impactX >= 0 && impactX <= width
                  && Math.random() < (hitTextY >= 0 ? 0.55 : 0.16) + factor * 0.42) {
                  splashes.push(makeRainSplash(impactX, impactY - 1, factor, hitTextY < 0, windRatio));
                }
              }
              if (drop.y >= (drop.impactY ?? height) || drop.x > width + 140) {
                const next = makeDrop(width, height, factor, false);
                next.layer = layer;
                drops[i] = next;
                continue;
              }
            }
            const drawnLength = Math.max(0, Math.min(drop.length, (drop.impactY ?? height) - drop.y));
            if (drawnLength > 0.5) {
              const o = segmentCount * 4;
              streakBuffer[o] = drop.x;
              streakBuffer[o + 1] = drop.y;
              streakBuffer[o + 2] = drawnLength * slant;
              streakBuffer[o + 3] = drawnLength;
              segmentCount++;
            }
          }
          // 三段描边：尾部最淡、头部最实，表现运动模糊拖尾；复用缓冲区，每帧不新建对象
          for (let band = 0; band < STREAK_BANDS.length; band++) {
            const from = STREAK_BANDS[band][0];
            const to = STREAK_BANDS[band][1];
            ctx.globalAlpha = STREAK_BANDS[band][2];
            ctx.beginPath();
            for (let k = 0; k < segmentCount; k++) {
              const o = k * 4;
              const x = streakBuffer[o];
              const y = streakBuffer[o + 1];
              const dx = streakBuffer[o + 2];
              const dy = streakBuffer[o + 3];
              ctx.moveTo(x + dx * from, y + dy * from);
              ctx.lineTo(x + dx * to, y + dy * to);
            }
            ctx.stroke();
          }
          ctx.globalAlpha = 1;
        }

        // 1. 玻璃上的静止附着微珠：原地安静停驻，缓慢淡入淡出
        const baseBeadAlpha = isLight ? 0.66 : 0.74;
        for (let i = 0; i < glassBeads.length; i++) {
          const bead = glassBeads[i];
          if (dt > 0) {
            bead.age += dt;
            if (bead.age >= bead.maxAge) {
              glassBeads[i] = makeGlassBead(width, height, false);
              continue;
            }
          }
          const fadeIn = Math.min(1, bead.age / 0.9);
          const fadeOut = Math.min(1, (bead.maxAge - bead.age) / 2.2);
          const alpha = baseBeadAlpha * fadeIn * fadeOut;
          drawDroplet(ctx, dropletAtlas, bead.x, bead.y, bead.radius, bead.variant, alpha, isLight);
        }

        // 2. 较大玻璃水滴：受表面张力影响走走停停、沿途微折并吞并附近微珠，
        // 仅在玻璃原位留下极淡均匀湿痕与零星静止残留微珠，绝不拖着锥形尾巴移动。
        for (let i = 0; i < glassDrops.length; i++) {
          const bead = glassDrops[i];
          if (dt > 0) {
            bead.bornAge = Math.min(1, bead.bornAge + dt * 2.2);

            // 原位湿痕节点与残留微珠独立蒸发淡出
            for (let t = bead.track.length - 1; t >= 0; t--) {
              bead.track[t].age += dt;
              if (bead.track[t].age >= bead.track[t].maxAge) {
                bead.track.splice(t, 1);
              }
            }
            for (let r = bead.residues.length - 1; r >= 0; r--) {
              bead.residues[r].age += dt;
              if (bead.residues[r].age >= bead.residues[r].maxAge) {
                bead.residues.splice(r, 1);
              }
            }

            if (bead.pauseTimer > 0) {
              bead.pauseTimer = Math.max(0, bead.pauseTimer - dt);
              bead.velocity *= Math.max(0, 1 - dt * 10);
            } else if (bead.remainingTravel > 0 && bead.y < height * 0.91) {
              // 表面张力突破后的非线性滑行：大水滴更重、滑得更顺
              const weightBoost = 0.72 + (bead.radius / 3.4) * 0.55;
              const targetVel = bead.speed * (0.62 + factor * 0.78) * weightBoost;
              bead.velocity += (targetVel - bead.velocity) * Math.min(1, dt * 6.5);
              const dy = Math.min(bead.remainingTravel, Math.max(0, bead.velocity * dt));
              if (dy > 0) {
                // 首次开始移动时记下起点，确保湿痕钉死在玻璃原位
                if (bead.track.length === 0) {
                  bead.track.push({ x: bead.x, y: bead.y, age: 0, maxAge: TRACK_FADE_SEC });
                }
                const dx = dy * bead.drift;
                bead.x = Math.max(6, Math.min(width - 6, bead.x + dx));
                bead.y += dy;
                bead.traveled += dy;
                bead.remainingTravel -= dy;
                bead.sinceTrack += dy;
                bead.sinceResidue += dy;
                bead.nextTurnDist -= dy;
                bead.nextStallDist -= dy;

                // 留下水分导致体积极缓慢微缩（不会缩成尖点）
                bead.radius = Math.max(bead.baseRadius * 0.78, bead.radius - dy * 0.0012);

                // 玻璃亲疏水差异引起的微小不规则折向
                if (bead.nextTurnDist <= 0) {
                  bead.drift = Math.max(-0.18, Math.min(0.18, bead.drift * 0.28 + (Math.random() - 0.5) * 0.26));
                  bead.nextTurnDist = 14 + Math.random() * 24;
                }

                // 吞并路径附近的静止微珠：增加水量并轻微加速，模拟真实玻璃汇流
                for (let b = 0; b < glassBeads.length; b++) {
                  const staticBead = glassBeads[b];
                  const distX = staticBead.x - bead.x;
                  const distY = staticBead.y - bead.y;
                  const reach = bead.radius + staticBead.radius + 4.5;
                  if (distX * distX + distY * distY <= reach * reach) {
                    bead.radius = Math.min(4.4, Math.hypot(bead.radius, staticBead.radius * 0.55));
                    bead.velocity *= 1.18;
                    bead.remainingTravel = Math.min(height * 0.91 - bead.y, bead.remainingTravel + 24);
                    // 汇流瞬间略微偏向被吸收水珠的方向
                    bead.drift = Math.max(-0.15, Math.min(0.15, bead.drift + Math.sign(distX) * 0.035));
                    glassBeads[b] = makeGlassBead(width, height, false);
                  }
                }

                // 在玻璃原位记录极淡湿痕节点
                if (bead.sinceTrack >= 5.5) {
                  bead.sinceTrack = 0;
                  bead.track.push({ x: bead.x, y: bead.y, age: 0, maxAge: TRACK_FADE_SEC });
                  if (bead.track.length > MAX_TRACK_POINTS) bead.track.shift();
                }

                // 沿途在玻璃原位脱落极细小的残留微珠（不跟着主水滴走）
                if (bead.sinceResidue >= bead.nextResidueGap) {
                  bead.sinceResidue = 0;
                  bead.nextResidueGap = 11 + Math.random() * 16;
                  bead.residues.push({
                    x: bead.x + (Math.random() - 0.5) * 0.9,
                    y: bead.y - bead.radius * 0.9,
                    radius: Math.max(0.58, bead.radius * (0.20 + Math.random() * 0.14)),
                    age: 0,
                    maxAge: RESIDUE_FADE_SEC * (0.75 + Math.random() * 0.5),
                  });
                  if (bead.residues.length > MAX_RESIDUAL_BEADS) bead.residues.shift();
                }

                // 途中遇阻短暂停顿（stick-slip 顿挫感）
                if (bead.nextStallDist <= 0 && bead.remainingTravel > 18) {
                  bead.pauseTimer = 0.18 + Math.random() * 0.85;
                  bead.velocity = 0;
                  bead.nextStallDist = 42 + Math.random() * 88;
                }
              }
            } else {
              bead.velocity = 0;
              bead.fadeAge += dt;
              if (bead.fadeAge >= REST_FADE_SEC && bead.track.length === 0 && bead.residues.length === 0) {
                glassDrops[i] = makeGlassDrop(width, height, false);
                continue;
              }
            }
          }
        }

        // 将所有滑落水滴的原位湿痕合并进全局 3 档透明度批处理（每帧最多 3 次 stroke，避免逐滴描边）
        const trackColor = isLight ? '#2b4460' : '#cfe2f8';
        ctx.strokeStyle = trackColor;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.lineWidth = 0.95;
        const maxTrackAlpha = isLight ? 0.055 : 0.068;
        for (let band = 0; band < 3; band++) {
          const bandFactor = band === 0 ? 1 : band === 1 ? 0.58 : 0.26;
          ctx.globalAlpha = maxTrackAlpha * bandFactor;
          let hasSeg = false;
          ctx.beginPath();
          for (let i = 0; i < glassDrops.length; i++) {
            const pts = glassDrops[i].track;
            if (pts.length < 2) continue;
            for (let t = 1; t < pts.length; t++) {
              const p0 = pts[t - 1];
              const p1 = pts[t];
              const life = 1 - p1.age / p1.maxAge;
              if (life <= 0) continue;
              const segBand = life > 0.66 ? 0 : life > 0.33 ? 1 : 2;
              if (segBand !== band) continue;
              hasSeg = true;
              ctx.moveTo(p0.x, p0.y);
              ctx.lineTo(p1.x, p1.y);
            }
          }
          if (hasSeg) ctx.stroke();
        }

        // 绘制残留微珠与主滑落水滴（离屏图集单次 drawImage，零路径重建）
        for (let i = 0; i < glassDrops.length; i++) {
          const bead = glassDrops[i];
          for (let r = 0; r < bead.residues.length; r++) {
            const res = bead.residues[r];
            const life = Math.max(0, 1 - res.age / res.maxAge);
            const alpha = (isLight ? 0.56 : 0.66) * life;
            const shrunken = res.radius * (0.72 + 0.28 * life);
            drawDroplet(ctx, dropletAtlas, res.x, res.y, shrunken, 2, alpha, isLight);
          }

          const dropFadeOut = Math.max(0, 1 - bead.fadeAge / REST_FADE_SEC);
          const dropAlpha = (isLight ? 0.80 : 0.88) * bead.bornAge * dropFadeOut;
          const isMoving = bead.pauseTimer <= 0 && bead.velocity > 12;
          drawDroplet(ctx, dropletAtlas, bead.x, bead.y, bead.radius, isMoving ? 1 : 0, dropAlpha, isLight);
        }
        ctx.globalAlpha = 1;

        if (splashes.length > 0) {
          if (dt > 0) {
            for (let i = splashes.length - 1; i >= 0; i--) {
              const s = splashes[i];
              s.age += dt;
              if (s.age >= s.maxAge) {
                splashes[i] = splashes[splashes.length - 1];
                splashes.pop();
              }
            }
          }
          if (splashes.length > 0) {
            // 1. 贴地扩散水波纹 + 击中刹那的小水冠（按 3 档透明度分桶合批描边）
            ctx.strokeStyle = colors[3];
            ctx.fillStyle = isLight ? '#537ea8' : '#dcecff';
            ctx.lineCap = 'round';
            for (let band = 0; band < SPLASH_ALPHA_BANDS.length; band++) {
              let hasRipple = false;
              ctx.lineWidth = band === 0 ? 1.05 : band === 1 ? 0.85 : 0.65;
              ctx.beginPath();
              for (let i = 0; i < splashes.length; i++) {
                const s = splashes[i];
                const progress = s.age / s.maxAge;
                const splashBand = progress < 0.33 ? 0 : progress < 0.66 ? 1 : 2;
                if (splashBand !== band) continue;
                hasRipple = true;
                // 缓出扩散水环：贴地更平展，带自然浅视角压扁椭圆
                const ease = 1 - Math.pow(1 - progress, 2.2);
                const rx = s.radius * (0.28 + ease * 1.15);
                const ry = Math.max(0.75, rx * (s.onGround ? 0.24 : 0.20));
                const rippleY = s.onGround ? s.y - ry * 0.6 : s.y;
                ctx.moveTo(s.x + rx, rippleY);
                ctx.ellipse(s.x, rippleY, rx, ry, 0, 0, Math.PI * 2);

                // 刚落地刹那的内圈次级涟漪（前 45% 周期，增强击水波纹真实感）
                if (s.onGround && progress < 0.55) {
                  const innerR = rx * 0.52;
                  const innerRy = Math.max(0.55, ry * 0.52);
                  ctx.moveTo(s.x + innerR, rippleY);
                  ctx.ellipse(s.x, rippleY, innerR, innerRy, 0, 0, Math.PI * 2);
                }

                // 飞溅微水珠的速度拉伸短丝（前段初速高时有轻微水丝拖曳，顶点后自然收圆）
                if (progress < 0.62) {
                  const tNow = s.age;
                  const tPrev = Math.max(0, tNow - 0.022);
                  for (let d = 0; d < s.droplets.length; d++) {
                    const p = s.droplets[d];
                    const yNow = p.vy * tNow - 0.5 * SPLASH_GRAVITY * tNow * tNow;
                    if (yNow <= 0.2) continue;
                    const yPrev = Math.max(0, p.vy * tPrev - 0.5 * SPLASH_GRAVITY * tPrev * tPrev);
                    ctx.moveTo(s.x + p.vx * tPrev, s.y - yPrev);
                    ctx.lineTo(s.x + p.vx * tNow, s.y - yNow);
                  }
                }
              }
              if (hasRipple) {
                ctx.globalAlpha = SPLASH_ALPHA_BANDS[band] * (isLight ? 0.85 : 0.92);
                ctx.stroke();
              }
            }

            // 2. 沿真实重力抛物线飞溅散开的晶莹细小水珠点（按透明度分桶批量 fill）
            ctx.fillStyle = isLight ? '#537ea8' : '#dcecff';
            for (let band = 0; band < SPLASH_ALPHA_BANDS.length; band++) {
              let hasBead = false;
              ctx.beginPath();
              for (let i = 0; i < splashes.length; i++) {
                const s = splashes[i];
                const progress = s.age / s.maxAge;
                const splashBand = progress < 0.33 ? 0 : progress < 0.66 ? 1 : 2;
                if (splashBand !== band) continue;
                const tNow = s.age;
                const sizeScale = 1 - progress * 0.45;
                for (let d = 0; d < s.droplets.length; d++) {
                  const p = s.droplets[d];
                  const lift = p.vy * tNow - 0.5 * SPLASH_GRAVITY * tNow * tNow;
                  if (lift <= 0.1) continue;
                  const px = s.x + p.vx * tNow;
                  const py = s.y - lift;
                  const pr = Math.max(0.45, p.size * sizeScale);
                  hasBead = true;
                  ctx.moveTo(px + pr, py);
                  ctx.arc(px, py, pr, 0, Math.PI * 2);
                }
              }
              if (hasBead) {
                ctx.globalAlpha = SPLASH_ALPHA_BANDS[band] * (isLight ? 0.68 : 0.85);
                ctx.fill();
              }
            }
            ctx.globalAlpha = 1;
          }
        }
      },
    });

    return () => {
      reconcileRef.current = null;
      unregister();
    };
  }, [active, theme]);

  useEffect(() => {
    if (active) reconcileRef.current?.();
  }, [active, level]);

  return null;
});

WorkspaceRain.displayName = 'WorkspaceRain';

import React, { useEffect, useRef } from 'react';
import { ThemeId } from '../types';
import { THEME_MODE } from '../themes';
import {
  ambientGust,
  readStatusTextSurfaces,
  registerAmbientCanvasLayer,
  StatusTextSurface,
  updateAmbientLayerIntensity,
} from './statusTextSurfaces';

interface WorkspaceSnowProps {
  /** 下雪强度：0 关闭，1 ~ 100 连续调节雪花密度、尺寸与飘落速度 */
  intensity: number;
  /** 当前生效主题，用于同步雪花色调与明暗对比 */
  theme: ThemeId;
}

interface SnowFlake {
  x: number;
  y: number;
  /** 图集单元序号，决定雪花形状（圆点 / 小雪片 / 树枝状雪片 / 团状雪片） */
  cell: number;
  /** 绘制边长（CSS 像素） */
  size: number;
  radius: number;
  speed: number;
  drift: number;
  swayAmp: number;
  swayFreq: number;
  phase: number;
  /** 第二个摆动分量的相位，让左右飘不再是规整的正弦 */
  phase2: number;
  /** 受阵风影响的程度：远层小、近层大，形成视差 */
  gustScale: number;
  alphaBucket: 0 | 1 | 2;
  /** 近层大雪片：旋转并带翻转感，走单独的变换绘制路径 */
  spins: boolean;
  rotation: number;
  spin: number;
}

interface SnowPalette {
  core: [string, string, string];
  glow: [string, string, string];
  flakeStroke: string;
  flakeFill: string;
  settledTop: string;
  settledBottom: string;
  settledRim: string;
  settledSparkle: string;
}

interface SnowColumn {
  depth: number;
  visibleDepth: number;
  meltAfter: number;
}

interface SnowBank {
  left: number;
  right: number;
  y: number;
  columnWidth: number;
  columns: SnowColumn[];
}

/** 图集单元边长；所有雪花精灵画在同一张离屏 canvas 上，帧循环只做 drawImage 取图 */
const SPRITE_CELL = 64;
const SPRITE_HALF = SPRITE_CELL / 2;
const CELL_DOT = 0; // 3 个：远 / 中 / 近三档透明度的柔和圆点
const CELL_SIMPLE = 3; // 3 个：简化六角雪片，预烘焙三种朝向（六角对称，无需实时旋转）
const CELL_DENDRITE = 6; // 1 个：精细树枝状六角雪片
const CELL_FLUFFY = 7; // 2 个：蓬松团状雪片
const ATLAS_CELLS = 9;
const FLOOR_COLUMN_WIDTH = 14;
const TEXT_COLUMN_WIDTH = 10;
const SNOW_BANK_HOLD_SEC = 7.5;
const MAX_TEXT_BANK_DEPTH = 6.5;
const FLAKE_ALPHA_BUCKETS = [0.72, 0.86, 1] as const;
const DEPOSIT_KERNEL: readonly (readonly [number, number])[] = [
  [-2, 0.16],
  [-1, 0.48],
  [0, 1.0],
  [1, 0.48],
  [2, 0.16],
];

function resizeBank(bank: SnowBank, left: number, right: number, y: number, columnWidth = bank.columnWidth) {
  bank.left = left;
  bank.right = right;
  bank.y = y;
  bank.columnWidth = columnWidth;
  const count = Math.max(4, Math.ceil((right - left) / columnWidth) + 1);
  if (bank.columns.length !== count) {
    bank.columns = Array.from({ length: count }, (_, i) => bank.columns[i] ?? { depth: 0, visibleDepth: 0, meltAfter: 0 });
  }
}

function columnIndexAt(bank: SnowBank, x: number): number {
  const span = Math.max(1e-3, bank.right - bank.left);
  const rawIndex = Math.round(((x - bank.left) / span) * (bank.columns.length - 1));
  return Math.max(0, Math.min(bank.columns.length - 1, rawIndex));
}

/** 每列自然起伏包络（0.52 ~ 1.0），避免雪下满时被统一上限削成生硬的平顶直线 */
function moundProfile(index: number, count: number): number {
  const edge = Math.min(index, count - 1 - index);
  const edgeTaper = edge === 0 ? 0.18 : edge === 1 ? 0.56 : edge === 2 ? 0.84 : 1;
  const wave = 0.72 + 0.18 * Math.sin(index * 0.52 + 0.4) + 0.10 * Math.cos(index * 1.13);
  return Math.max(0.15, Math.min(1, wave * edgeTaper));
}

/** 雪花落地按高斯核铺展到邻列并按安息角柔和流平，形成蓬松连绵的雪坡而非孤立尖包 */
function depositSnow(bank: SnowBank, index: number, amount: number, maxDepth: number, holdUntil: number) {
  const { columns } = bank;
  for (let k = 0; k < DEPOSIT_KERNEL.length; k++) {
    const [offset, weight] = DEPOSIT_KERNEL[k];
    const target = index + offset;
    if (target < 0 || target >= columns.length) continue;
    const col = columns[target];
    const cap = maxDepth * moundProfile(target, columns.length);
    if (col.depth < cap) {
      col.depth = Math.min(cap, col.depth + amount * weight);
    }
    col.meltAfter = Math.max(col.meltAfter, holdUntil);
  }
  // 局部安息角松弛：削平相邻列过陡落差
  const lo = Math.max(1, index - 2);
  const hi = Math.min(columns.length - 2, index + 2);
  for (let i = lo; i <= hi; i++) {
    const cur = columns[i];
    const avg = (columns[i - 1].depth + columns[i + 1].depth) * 0.5;
    if (cur.depth - avg > 2.2) {
      const transfer = (cur.depth - avg - 2.2) * 0.32;
      cur.depth -= transfer;
      const leftCap = maxDepth * moundProfile(i - 1, columns.length);
      const rightCap = maxDepth * moundProfile(i + 1, columns.length);
      columns[i - 1].depth = Math.min(leftCap, columns[i - 1].depth + transfer * 0.5);
      columns[i + 1].depth = Math.min(rightCap, columns[i + 1].depth + transfer * 0.5);
    }
  }
}

export function clampSnowIntensity(value: unknown, fallback = 0): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.min(100, Math.round(value)));
}

function resolveSnowPalette(theme: ThemeId): SnowPalette {
  const isLight = THEME_MODE[theme] === 'light';
  const styles = getComputedStyle(document.documentElement);
  const accent = styles.getPropertyValue('--color-accent').trim() || (isLight ? '0 113 227' : '64 156 255');
  const fg = styles.getPropertyValue('--color-fg').trim() || (isLight ? '29 29 31' : '245 245 247');
  if (isLight) {
    return {
      core: [
        `rgb(${accent} / 0.24)`,
        `rgb(${accent} / 0.36)`,
        `rgb(${fg} / 0.30)`,
      ],
      glow: [
        `rgb(${accent} / 0.08)`,
        `rgb(${accent} / 0.14)`,
        `rgb(${accent} / 0.18)`,
      ],
      flakeStroke: `rgb(${accent} / 0.62)`,
      flakeFill: `rgb(${accent} / 0.20)`,
      settledTop: 'rgba(255, 255, 255, 0.94)',
      settledBottom: 'rgba(186, 210, 236, 0.56)',
      settledRim: `rgb(${accent} / 0.34)`,
      settledSparkle: 'rgba(255, 255, 255, 0.95)',
    };
  }
  return {
    core: [
      'rgb(255 255 255 / 0.36)',
      'rgb(240 248 255 / 0.58)',
      'rgb(255 255 255 / 0.82)',
    ],
    glow: [
      `rgb(${accent} / 0.10)`,
      `rgb(${accent} / 0.16)`,
      'rgb(255 255 255 / 0.22)',
    ],
    flakeStroke: 'rgb(248 252 255 / 0.92)',
    flakeFill: 'rgb(235 246 255 / 0.30)',
    settledTop: 'rgba(244, 250, 255, 0.86)',
    settledBottom: 'rgba(166, 198, 232, 0.36)',
    settledRim: 'rgba(255, 255, 255, 0.82)',
    settledSparkle: 'rgba(255, 255, 255, 0.92)',
  };
}

function drawDot(sctx: CanvasRenderingContext2D, cx: number, cy: number, coreColor: string, glowColor: string) {
  const unitR = SPRITE_HALF / 2;
  sctx.fillStyle = glowColor;
  sctx.beginPath();
  sctx.arc(cx, cy, unitR * 1.9, 0, Math.PI * 2);
  sctx.fill();
  sctx.fillStyle = coreColor;
  sctx.beginPath();
  sctx.arc(cx, cy, unitR, 0, Math.PI * 2);
  sctx.fill();
}

interface FlakeBranch {
  at: number;
  len: number;
}

/** 六角雪片：实心六边形中心加六条主臂，每条主臂按 60° 长出对称分叉 */
function drawSnowflake(
  sctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  orientation: number,
  hubRadius: number,
  branches: readonly FlakeBranch[],
  palette: SnowPalette,
) {
  const r = SPRITE_HALF * 0.8;
  sctx.save();
  sctx.translate(cx, cy);
  sctx.rotate(orientation);
  sctx.fillStyle = palette.glow[2];
  sctx.beginPath();
  sctx.arc(0, 0, r * 1.25, 0, Math.PI * 2);
  sctx.fill();

  sctx.strokeStyle = palette.flakeStroke;
  sctx.fillStyle = palette.flakeFill;
  sctx.lineWidth = Math.max(2, r * 0.17);
  sctx.lineCap = 'round';
  sctx.lineJoin = 'round';
  sctx.beginPath();
  for (let k = 0; k < 6; k++) {
    const a = (k * Math.PI) / 3;
    const hx = Math.cos(a) * r * hubRadius;
    const hy = Math.sin(a) * r * hubRadius;
    if (k === 0) sctx.moveTo(hx, hy);
    else sctx.lineTo(hx, hy);
  }
  sctx.closePath();
  sctx.fill();
  sctx.stroke();

  sctx.beginPath();
  for (let arm = 0; arm < 6; arm++) {
    const a = (arm * Math.PI) / 3;
    const ux = Math.cos(a);
    const uy = Math.sin(a);
    sctx.moveTo(ux * r * hubRadius, uy * r * hubRadius);
    sctx.lineTo(ux * r, uy * r);
    for (const { at, len } of branches) {
      const bx = ux * r * at;
      const by = uy * r * at;
      for (const dir of [-1, 1]) {
        const b = a + (dir * Math.PI) / 3;
        sctx.moveTo(bx, by);
        sctx.lineTo(bx + Math.cos(b) * r * len, by + Math.sin(b) * r * len);
      }
    }
  }
  sctx.stroke();
  sctx.restore();
}

/** 蓬松团状雪片：若干半透明圆团叠加，中心自然更密；偏移量固定，重建主题时外形一致 */
const FLUFFY_BLOBS: readonly (readonly [number, number, number][])[] = [
  [[0, 0, 0.42], [-0.34, -0.12, 0.3], [0.32, -0.2, 0.28], [0.1, 0.34, 0.3], [-0.2, 0.3, 0.24], [0.4, 0.18, 0.2]],
  [[0, 0, 0.4], [0.3, 0.1, 0.32], [-0.36, 0.16, 0.26], [-0.1, -0.36, 0.3], [0.22, -0.32, 0.22], [-0.3, -0.3, 0.2]],
];

function drawFluffy(sctx: CanvasRenderingContext2D, cx: number, cy: number, variant: number, palette: SnowPalette) {
  const r = SPRITE_HALF * 0.78;
  const blobs = FLUFFY_BLOBS[variant];
  sctx.fillStyle = palette.glow[2];
  for (const [ox, oy, br] of blobs) {
    sctx.beginPath();
    sctx.arc(cx + ox * r, cy + oy * r, br * r * 1.45, 0, Math.PI * 2);
    sctx.fill();
  }
  sctx.fillStyle = palette.core[1];
  for (const [ox, oy, br] of blobs) {
    sctx.beginPath();
    sctx.arc(cx + ox * r, cy + oy * r, br * r, 0, Math.PI * 2);
    sctx.fill();
  }
}

const SIMPLE_BRANCHES: readonly FlakeBranch[] = [{ at: 0.58, len: 0.28 }];
const DENDRITE_BRANCHES: readonly FlakeBranch[] = [
  { at: 0.4, len: 0.3 },
  { at: 0.68, len: 0.2 },
];

/** 把全部雪花形状一次性画进单张图集；仅在启用或主题变化时重建 */
function createSnowAtlas(palette: SnowPalette): HTMLCanvasElement {
  const atlas = document.createElement('canvas');
  atlas.width = SPRITE_CELL * ATLAS_CELLS;
  atlas.height = SPRITE_CELL;
  const sctx = atlas.getContext('2d');
  if (!sctx) return atlas;
  const centerOf = (cell: number) => cell * SPRITE_CELL + SPRITE_HALF;
  for (let i = 0; i < 3; i++) {
    drawDot(sctx, centerOf(CELL_DOT + i), SPRITE_HALF, palette.core[i], palette.glow[i]);
    drawSnowflake(sctx, centerOf(CELL_SIMPLE + i), SPRITE_HALF, (i * Math.PI) / 9, 0.34, SIMPLE_BRANCHES, palette);
  }
  drawSnowflake(sctx, centerOf(CELL_DENDRITE), SPRITE_HALF, 0, 0.2, DENDRITE_BRANCHES, palette);
  drawFluffy(sctx, centerOf(CELL_FLUFFY), SPRITE_HALF, 0, palette);
  drawFluffy(sctx, centerOf(CELL_FLUFFY + 1), SPRITE_HALF, 1, palette);
  return atlas;
}

function makeFlake(width: number, height: number, factor: number, randomY: boolean): SnowFlake {
  const roll = Math.random();
  const layer: 0 | 1 | 2 = roll < 0.45 ? 0 : roll < 0.82 ? 1 : 2;
  const depth = layer === 0 ? 0.58 : layer === 1 ? 0.92 : 1.32;
  const radius = (1.1 + factor * 1.4) * depth * (0.78 + Math.random() * 0.48);
  const baseSpeed = (22 + factor * 56) * depth;
  // 远层保持柔和圆点作景深虚化；中层为简化六角雪片；近层 70% 树枝状雪片、30% 蓬松团状雪片
  let cell: number;
  let size: number;
  let spins = false;
  if (layer === 0) {
    cell = CELL_DOT + Math.floor(Math.random() * 3);
    size = radius * 4;
  } else if (layer === 1) {
    cell = CELL_SIMPLE + Math.floor(Math.random() * 3);
    size = radius * 4.6;
  } else if (Math.random() < 0.7) {
    cell = CELL_DENDRITE;
    size = radius * 4.8;
    spins = true;
  } else {
    cell = CELL_FLUFFY + Math.floor(Math.random() * 2);
    size = radius * 5.2;
    spins = true;
  }
  // 透明度随远近偏移：远层偏淡、近层偏实，景深更明显
  const alphaRoll = Math.random() + (layer - 1) * 0.25;
  const alphaBucket: 0 | 1 | 2 = alphaRoll < 0.33 ? 0 : alphaRoll < 0.67 ? 1 : 2;
  // 旋转速度有快有慢：多数缓慢转动，少数快速翻滚
  const spinRoll = Math.random();
  const spin = (Math.random() < 0.5 ? -1 : 1) * (0.12 + spinRoll * spinRoll * 1.3);
  return {
    x: Math.random() * (width + 48) - 24,
    y: randomY ? Math.random() * height : -radius * 4 - Math.random() * 120,
    cell,
    size,
    radius: layer === 0 ? radius : radius * 1.2,
    speed: baseSpeed * (0.78 + Math.random() * 0.44),
    drift: (6 + factor * 22) * depth * (0.65 + Math.random() * 0.7),
    swayAmp: (8 + factor * 16) * (layer === 0 ? 0.65 : layer === 1 ? 1 : 1.25),
    swayFreq: 0.55 + Math.random() * 0.95,
    phase: Math.random() * Math.PI * 2,
    phase2: Math.random() * Math.PI * 2,
    gustScale: layer === 0 ? 0.5 : layer === 1 ? 1 : 1.4,
    alphaBucket,
    spins,
    rotation: Math.random() * Math.PI * 2,
    spin,
  };
}

/**
 * 全工作区下雪氛围层：与雨景共用单个全屏 Canvas 与 36 FPS 帧时钟，
 * 雪花使用离屏精灵并按透明度分桶绘制，底部与状态栏积雪合并成一条轮廓，
 * 滑块热更新不重分配帧缓冲，窗口隐藏/失焦或强度为 0 时零动画开销。
 */
export const WorkspaceSnow: React.FC<WorkspaceSnowProps> = React.memo(({ intensity, theme }) => {
  const level = clampSnowIntensity(intensity, 0);
  const active = level > 0;
  const levelRef = useRef(level);
  levelRef.current = level;
  const reconcileRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!active) return;
    const palette = resolveSnowPalette(theme);
    const atlas = createSnowAtlas(palette);

    let width = Math.max(1, window.innerWidth);
    let height = Math.max(1, window.innerHeight);
    let flakes: SnowFlake[] = [];
    const floor: SnowBank = { left: 0, right: width, y: height, columnWidth: FLOOR_COLUMN_WIDTH, columns: [] };
    let surfaces: readonly StatusTextSurface[] = [];
    let textBanks = new Map<Text, SnowBank>();
    let elapsed = 0;

    const currentFactor = () => Math.max(0.01, levelRef.current / 100);

    const targetCount = (factor: number) => {
      const areaScale = Math.max(0.55, Math.min(1.6, (width * height) / (1440 * 900)));
      return Math.round((28 + factor * 172) * areaScale);
    };

    const syncFlakePool = (factor: number) => {
      const desired = targetCount(factor);
      if (flakes.length < desired) {
        while (flakes.length < desired) flakes.push(makeFlake(width, height, factor, true));
      } else if (flakes.length > desired) {
        flakes.length = desired;
      }
    };

    let floorGrad: { y: number; h: number; fill: CanvasGradient | string } | null = null;
    let textGrad: { y: number; fill: CanvasGradient | string } | null = null;

    const resolveBankFill = (
      ctx: CanvasRenderingContext2D,
      y: number,
      spanHeight: number,
      isFloor: boolean,
    ): CanvasGradient | string => {
      const h = Math.max(4, Math.ceil(spanHeight));
      if (isFloor && floorGrad && floorGrad.y === y && Math.abs(floorGrad.h - h) < 2) {
        return floorGrad.fill;
      }
      if (!isFloor && textGrad && Math.abs(textGrad.y - y) < 1) {
        return textGrad.fill;
      }
      const grad = typeof ctx.createLinearGradient === 'function'
        ? ctx.createLinearGradient(0, y - h, 0, y)
        : null;
      let fill: CanvasGradient | string = palette.settledTop;
      if (grad && typeof grad.addColorStop === 'function') {
        grad.addColorStop(0, palette.settledTop);
        grad.addColorStop(0.65, palette.settledTop);
        grad.addColorStop(1, palette.settledBottom);
        fill = grad;
      }
      if (isFloor) floorGrad = { y, h, fill };
      else textGrad = { y, fill };
      return fill;
    };

    const advanceSnowBank = (bank: SnowBank, dt: number): number => {
      const { columns } = bank;
      let maxVisible = 0;
      for (let i = 0; i < columns.length; i++) {
        const column = columns[i];
        if (dt > 0) {
          if (elapsed > column.meltAfter && column.depth > 0) {
            column.depth = Math.max(0, column.depth - (0.38 + column.depth * 0.12) * dt);
          }
          const delta = column.depth - column.visibleDepth;
          if (Math.abs(delta) > 0.01) {
            const rate = delta > 0 ? 4.2 : 3.0;
            column.visibleDepth += delta * Math.min(1, rate * dt);
          } else {
            column.visibleDepth = column.depth;
          }
        }
        if (column.visibleDepth > maxVisible) maxVisible = column.visibleDepth;
      }
      return maxVisible;
    };

    const traceSnowSpans = (ctx: CanvasRenderingContext2D, bank: SnowBank, closedFill: boolean): boolean => {
      const { left, right, y, columns } = bank;
      if (columns.length < 2) return false;
      const step = (right - left) / (columns.length - 1);
      let traced = false;
      let i = 0;
      while (i < columns.length) {
        if (columns[i].visibleDepth <= 0.08) {
          i++;
          continue;
        }
        const start = Math.max(0, i - 1);
        let end = i;
        while (end + 1 < columns.length && columns[end + 1].visibleDepth > 0.08) end++;
        const stop = Math.min(columns.length - 1, end + 1);
        const startX = left + start * step;
        traced = true;
        if (closedFill) {
          ctx.moveTo(startX, y);
          ctx.lineTo(startX, y - columns[start].visibleDepth);
        } else {
          ctx.moveTo(startX, y - columns[start].visibleDepth);
        }
        for (let j = start + 1; j <= stop; j++) {
          const x = left + j * step;
          const middleX = x - step * 0.5;
          const prevY = y - columns[j - 1].visibleDepth;
          const nextY = y - columns[j].visibleDepth;
          ctx.bezierCurveTo(middleX, prevY, middleX, nextY, x, nextY);
        }
        if (closedFill) {
          ctx.lineTo(left + stop * step, y);
          ctx.closePath();
        }
        i = stop + 1;
      }
      return traced;
    };

    /** 更新并合批绘制底部雪坡与状态栏文字积雪（复用缓存渐变，零每帧渐变对象分配） */
    const renderAllSnowBanks = (ctx: CanvasRenderingContext2D, dt: number) => {
      // 1. 底部地面雪坡：1 次 fill + 1 次雪脊 stroke + 1 次冰晶微光 fill
      const floorMax = advanceSnowBank(floor, dt);
      if (floorMax > 0.08) {
        ctx.beginPath();
        if (traceSnowSpans(ctx, floor, true)) {
          ctx.fillStyle = resolveBankFill(ctx, floor.y, floorMax, true);
          ctx.fill();
          ctx.beginPath();
          traceSnowSpans(ctx, floor, false);
          ctx.strokeStyle = palette.settledRim;
          ctx.lineWidth = 1.25;
          ctx.lineCap = 'round';
          ctx.stroke();
        }
        if (floorMax >= 3.2 && floor.columns.length >= 4) {
          const step = (floor.right - floor.left) / (floor.columns.length - 1);
          ctx.fillStyle = palette.settledSparkle;
          ctx.beginPath();
          let hasSparkle = false;
          for (let colIdx = 2; colIdx < floor.columns.length - 2; colIdx += 3) {
            const d = floor.columns[colIdx].visibleDepth;
            if (d < 3.2) continue;
            const glint = Math.sin(elapsed * 1.4 + colIdx * 2.3);
            if (glint < 0.55) continue;
            const sx = floor.left + colIdx * step;
            const sy = floor.y - d * (0.42 + ((colIdx * 37) % 10) * 0.04);
            const sr = 0.65 + (glint - 0.55) * 0.9;
            ctx.moveTo(sx + sr, sy);
            ctx.arc(sx, sy, sr, 0, Math.PI * 2);
            hasSparkle = true;
          }
          if (hasSparkle) ctx.fill();
        }
      }

      // 2. 所有状态栏文字积雪合批成 1 次 fill + 1 次 stroke（无论有多少段文字）
      if (textBanks.size > 0) {
        let textMax = 0;
        let textY = height;
        for (const bank of textBanks.values()) {
          const m = advanceSnowBank(bank, dt);
          if (m > textMax) {
            textMax = m;
            textY = bank.y;
          }
        }
        if (textMax > 0.08) {
          ctx.beginPath();
          let hasTextSnow = false;
          for (const bank of textBanks.values()) {
            hasTextSnow = traceSnowSpans(ctx, bank, true) || hasTextSnow;
          }
          if (hasTextSnow) {
            ctx.fillStyle = resolveBankFill(ctx, textY, MAX_TEXT_BANK_DEPTH, false);
            ctx.fill();
            ctx.beginPath();
            for (const bank of textBanks.values()) traceSnowSpans(ctx, bank, false);
            ctx.strokeStyle = palette.settledRim;
            ctx.lineWidth = 0.95;
            ctx.lineCap = 'round';
            ctx.stroke();
          }
        }
      }
    };

    reconcileRef.current = () => {
      syncFlakePool(currentFactor());
      updateAmbientLayerIntensity('snow', levelRef.current);
    };

    const unregister = registerAmbientCanvasLayer('snow', {
      order: 1,
      intensity: levelRef.current,
      onResize: (nextWidth, nextHeight) => {
        width = nextWidth;
        height = nextHeight;
        resizeBank(floor, 0, width, height, FLOOR_COLUMN_WIDTH);
        syncFlakePool(currentFactor());
      },
      onDraw: (ctx, drawWidth, drawHeight, scaleX, scaleY, dt, now) => {
        width = drawWidth;
        height = drawHeight;
        const factor = currentFactor();
        elapsed += dt;
        const currentSurfaces = dt > 0 ? readStatusTextSurfaces(now) : surfaces;
        if (surfaces !== currentSurfaces) {
          surfaces = currentSurfaces;
          const next = new Map<Text, SnowBank>();
          for (let s = 0; s < surfaces.length; s++) {
            const { node, left, right, y } = surfaces[s];
            const bank = textBanks.get(node) ?? { left, right, y, columnWidth: TEXT_COLUMN_WIDTH, columns: [] };
            resizeBank(bank, left, right, y, TEXT_COLUMN_WIDTH);
            next.set(node, bank);
          }
          textBanks = next;
        }
        const firstTextY = surfaces[0]?.y ?? height;
        const hitThresholdY = firstTextY - (surfaces.length ? MAX_TEXT_BANK_DEPTH : 18);

        if (dt > 0) {
          const wind = ambientGust(elapsed);
          const gust = wind * (62 + factor * 72);
          for (let i = 0; i < flakes.length; i++) {
            const f = flakes[i];
            const swing = elapsed * f.swayFreq + f.phase;
            const dy = f.speed * (0.82 + 0.18 * Math.abs(Math.cos(swing)) - 0.36 * Math.abs(wind)) * dt;
            f.y += dy;
            f.x += (f.drift + gust * f.gustScale
              + (Math.sin(swing) + 0.35 * Math.sin(swing * 2.3 + f.phase2)) * f.swayAmp) * dt;
            if (f.spins) f.rotation += (f.spin + wind * 1.8) * dt;
            if (f.x > width + 24) f.x -= width + 48;
            else if (f.x < -24) f.x += width + 48;
            const tip = f.y + f.radius;
            let landed = tip >= height;
            if (tip >= hitThresholdY && f.x >= 0 && f.x <= width) {
              const previousY = f.y - dy;
              let hitNode: Text | null = null;
              for (let s = 0; s < surfaces.length; s++) {
                const surface = surfaces[s];
                if (f.x >= surface.left && f.x <= surface.right && tip >= surface.y - MAX_TEXT_BANK_DEPTH && previousY <= surface.y) {
                  hitNode = surface.node;
                  break;
                }
              }
              const bank = (hitNode && textBanks.get(hitNode)) || floor;
              if (bank.columns.length > 0) {
                const colIndex = columnIndexAt(bank, f.x);
                const column = bank.columns[colIndex];
                landed = tip >= bank.y - column.visibleDepth || landed;
                const maxDepth = bank === floor ? 4.5 + factor * 11.5 : 2.2 + factor * (MAX_TEXT_BANK_DEPTH - 2.2);
                if (landed) {
                  const amount = (bank === floor ? 0.55 : 0.42) + f.radius * 0.48;
                  depositSnow(bank, colIndex, amount, maxDepth, elapsed + SNOW_BANK_HOLD_SEC);
                }
              }
            }
            if (landed) {
              flakes[i] = makeFlake(width, height, factor, false);
            }
          }
        }

        // 圆点与小雪片不旋转，按透明度分桶从图集批量取图，每帧 globalAlpha 切换仅 3 次
        for (let bucket = 0; bucket < FLAKE_ALPHA_BUCKETS.length; bucket++) {
          ctx.globalAlpha = FLAKE_ALPHA_BUCKETS[bucket];
          for (let i = 0; i < flakes.length; i++) {
            const f = flakes[i];
            if (f.spins || f.alphaBucket !== bucket) continue;
            const half = f.size * 0.5;
            ctx.drawImage(atlas, f.cell * SPRITE_CELL, 0, SPRITE_CELL, SPRITE_CELL, f.x - half, f.y - half, f.size, f.size);
          }
        }

        // 近层大雪片集中绘制：旋转加横向缩放模拟空中翻转，最后统一恢复单位变换
        let drewSpinner = false;
        for (let bucket = 0; bucket < FLAKE_ALPHA_BUCKETS.length; bucket++) {
          let alphaSet = false;
          for (let i = 0; i < flakes.length; i++) {
            const f = flakes[i];
            if (!f.spins || f.alphaBucket !== bucket) continue;
            if (!alphaSet) {
              ctx.globalAlpha = FLAKE_ALPHA_BUCKETS[bucket];
              alphaSet = true;
            }
            drewSpinner = true;
            const half = f.size * 0.5;
            const flip = 0.5 + 0.5 * Math.abs(Math.cos(elapsed * f.swayFreq * 1.3 + f.phase));
            const cos = Math.cos(f.rotation);
            const sin = Math.sin(f.rotation);
            ctx.setTransform(cos * flip * scaleX, sin * flip * scaleY, -sin * scaleX, cos * scaleY, f.x * scaleX, f.y * scaleY);
            ctx.drawImage(atlas, f.cell * SPRITE_CELL, 0, SPRITE_CELL, SPRITE_CELL, -half, -half, f.size, f.size);
          }
        }
        if (drewSpinner) ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);

        ctx.globalAlpha = 1;
        renderAllSnowBanks(ctx, dt);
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

WorkspaceSnow.displayName = 'WorkspaceSnow';

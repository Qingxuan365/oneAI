/**
 * 启动页头部的漩涡星云：生成双旋臂星系的恒星、星云团与背景星，坐标都以星系半径为 1 归一化，
 * 由 HomeNebula.tsx 画到 canvas 上。用固定种子的伪随机数，每次打开形状一致。
 */

export interface NebulaStar {
  /** 星系平面内的极坐标（半径 0~1、角度弧度） */
  r: number;
  angle: number;
  size: number;
  alpha: number;
  /** 0 = 强调色，1 = 紫色，越靠近核心越偏白（white 0~1） */
  hue: number;
  white: number;
}

export interface NebulaCloud {
  r: number;
  angle: number;
  /** 半径，相对星系半径 */
  radius: number;
  alpha: number;
  hue: number;
}

/** 星流：从徽标附近向外缓缓飘散的星点，营造向前航行的感觉 */
export interface FieldStar {
  /** 飘散方向（弧度）与起始进度 0~1 */
  angle: number;
  progress: number;
  size: number;
  /** 闪烁相位与飘散速度 */
  phase: number;
  speed: number;
}

export interface NebulaModel {
  stars: NebulaStar[];
  clouds: NebulaCloud[];
  field: FieldStar[];
}

/** 旋臂从核心到外缘绕过的角度 */
const ARM_TWIST = 2.8;
const ARMS = 2;

/** mulberry32：小而稳定的种子随机数 */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 近似正态分布（三个均匀数求和） */
const gauss = (rand: () => number) => (rand() + rand() + rand() - 1.5) / 1.5;

export function buildNebula(starCount = 1800, cloudCount = 120, fieldCount = 110, seed = 20261204): NebulaModel {
  const rand = seededRandom(seed);
  const stars: NebulaStar[] = [];
  for (let i = 0; i < starCount; i++) {
    const r = Math.pow(rand(), 0.75);
    const arm = i % ARMS;
    // 越往外越松散；少部分恒星不在旋臂上，铺满星盘
    const onArm = rand() < 0.6;
    const spread = onArm ? (0.42 + 0.55 * r) : Math.PI;
    const angle = arm * (Math.PI * 2 / ARMS) + r * ARM_TWIST + gauss(rand) * spread;
    stars.push({
      r: r + gauss(rand) * 0.03,
      angle,
      size: 0.35 + Math.pow(rand(), 3) * 1.5,
      alpha: 0.15 + rand() * 0.5,
      hue: Math.min(1, Math.max(0, r * 0.9 + gauss(rand) * 0.3)),
      white: Math.max(0, 1 - r * 2.4) * 0.85 + (rand() < 0.08 ? 0.6 : 0),
    });
  }
  const clouds: NebulaCloud[] = [];
  for (let i = 0; i < cloudCount; i++) {
    const r = 0.12 + Math.pow(rand(), 0.9) * 0.85;
    const arm = i % ARMS;
    clouds.push({
      r,
      angle: arm * (Math.PI * 2 / ARMS) + r * ARM_TWIST + gauss(rand) * 0.7,
      radius: 0.18 + rand() * 0.26 * (1.2 - r * 0.5),
      alpha: 0.035 + rand() * 0.06,
      hue: Math.min(1, Math.max(0, r + gauss(rand) * 0.35)),
    });
  }
  const field: FieldStar[] = [];
  for (let i = 0; i < fieldCount; i++) {
    field.push({ angle: rand() * Math.PI * 2, progress: rand(), size: 0.5 + Math.pow(rand(), 2) * 1.2, phase: rand() * Math.PI * 2, speed: 0.6 + rand() * 0.8 });
  }
  return { stars, clouds, field };
}

/** "r g b" 形式的主题色变量转成数组；格式不对时用回退色 */
export function parseRgbTriplet(value: string, fallback: [number, number, number]): [number, number, number] {
  const parts = value.trim().split(/[\s,]+/).map(Number);
  return parts.length >= 3 && parts.slice(0, 3).every((n) => Number.isFinite(n) && n >= 0 && n <= 255)
    ? [parts[0], parts[1], parts[2]]
    : fallback;
}

/** 两色按 t 混合，再按 white 向白色靠拢 */
export function mixColor(a: [number, number, number], b: [number, number, number], t: number, white = 0): [number, number, number] {
  const k = Math.min(1, Math.max(0, white));
  return [0, 1, 2].map((i) => Math.round((a[i] + (b[i] - a[i]) * t) * (1 - k) + 255 * k)) as [number, number, number];
}

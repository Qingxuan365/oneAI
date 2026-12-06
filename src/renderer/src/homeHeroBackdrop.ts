/**
 * 启动页头部「AI 神经空间光场」的纯几何与拓扑模型：
 * 生成宽幅神经网络节点、突触连线、数据脉冲与微光量子尘，
 * 坐标以相对画布的归一化值表达，使用固定种子保证每次打开布局稳定且均衡。
 */

import { mixColor, parseRgbTriplet, seededRandom } from './homeNebula';

export type RgbTriplet = [number, number, number];

export interface HeroNode {
  /** 归一化 X（-1 ~ 1，0 为徽标中心） */
  nx: number;
  /** 归一化 Y（-1 ~ 1，0 为徽标中心） */
  ny: number;
  /** 景深（0.35 ~ 1，越大越近越清晰） */
  depth: number;
  /** 节点基础半径（px） */
  radius: number;
  /** 颜色倾向：0 = 主强调色，0.5 = 青绿科技色，1 = 神经紫 */
  hue: number;
  /** 是否为高权重枢纽节点（绘制外圈/微六边形） */
  hub: boolean;
  /** 呼吸闪烁相位 */
  phase: number;
  /** 缓慢漂移幅度的相位 */
  driftPhase: number;
}

export interface HeroEdge {
  from: number;
  to: number;
  /** 归一化距离，用于决定基础透明度 */
  dist: number;
  /** 是否与核心区相连的主干突触 */
  primary: boolean;
}

export interface HeroPulse {
  edgeIndex: number;
  /** 0 ~ 1 初始进度 */
  offset: number;
  /** 速度（每秒走过整条边的比例） */
  speed: number;
  /** 方向：1 正向，-1 反向 */
  dir: 1 | -1;
  /** 颜色倾向 0 ~ 1 */
  hue: number;
}

export interface HeroParticle {
  /** 归一化 X（0 ~ 1） */
  x: number;
  /** 归一化 Y（0 ~ 1） */
  y: number;
  size: number;
  alpha: number;
  speedX: number;
  speedY: number;
  phase: number;
  hue: number;
}

export interface HeroBackdropModel {
  nodes: HeroNode[];
  edges: HeroEdge[];
  pulses: HeroPulse[];
  particles: HeroParticle[];
}

export { mixColor, parseRgbTriplet };

/** 根据三色主题色板（强调蓝、科技青、神经紫）按 0~1 插值 */
export function sampleTechColor(
  accent: RgbTriplet,
  cyan: RgbTriplet,
  violet: RgbTriplet,
  t: number,
  white = 0,
): RgbTriplet {
  const clamped = Math.min(1, Math.max(0, t));
  const base = clamped < 0.5
    ? mixColor(accent, cyan, clamped * 2)
    : mixColor(cyan, violet, (clamped - 0.5) * 2);
  return white > 0 ? mixColor(base, [255, 255, 255], white) : base;
}

/**
 * 构建 AI 未来科技头部背景模型：
 * 节点在左右两翼宽阔铺开，中心徽标周围保留一圈辐射接口点，
 * 标题与芯片文字正下方适度留白以保证前景清晰可读。
 */
export function buildHeroBackdrop(
  wingNodeCount = 52,
  pulseCount = 18,
  particleCount = 54,
  seed = 20261206,
): HeroBackdropModel {
  const rand = seededRandom(seed);
  const nodes: HeroNode[] = [];

  // 1) 核心外围 8 个辐射接入节点，形成以徽标为中心的多 Agent 神经调度中枢
  const coreRings = 8;
  for (let i = 0; i < coreRings; i++) {
    const angle = (i / coreRings) * Math.PI * 2 + 0.22;
    const rx = 0.145 + (i % 2) * 0.035;
    const ry = 0.24 + (i % 2) * 0.05;
    nodes.push({
      nx: Math.cos(angle) * rx,
      ny: Math.sin(angle) * ry,
      depth: 0.92,
      radius: 2.3,
      hue: i % 2 === 0 ? 0.25 : 0.72,
      hub: true,
      phase: rand() * Math.PI * 2,
      driftPhase: rand() * Math.PI * 2,
    });
  }

  // 2) 两翼神经网络星群：左右对称分布带自然错落，横向铺满整个宽幅头部
  const half = Math.floor(wingNodeCount / 2);
  for (let side = -1; side <= 1; side += 2) {
    for (let i = 0; i < half; i++) {
      // 沿 X 从 0.18 铺展到 0.96，略向中近翼聚焦同时覆盖远端边缘
      const spreadX = 0.18 + Math.pow(rand(), 0.82) * 0.79;
      const nx = side * spreadX;
      // 纵向铺满头部（-0.86 ~ +0.78），避开底缘过低
      let ny = (rand() * 2 - 1) * 0.82;
      // 靠近中心下方的标题与芯片区略微让位，避免亮节点压住文字
      if (Math.abs(nx) < 0.26 && ny > 0.1 && ny < 0.72) {
        ny = ny < 0.42 ? -0.34 - rand() * 0.36 : 0.74 + rand() * 0.1;
      }
      const depth = 0.38 + rand() * 0.62;
      const hub = depth > 0.74 && rand() < 0.34;
      // 左翼偏主色/青，右翼偏青/紫，中间自然融合
      const baseHue = side < 0 ? 0.12 + rand() * 0.42 : 0.46 + rand() * 0.5;
      nodes.push({
        nx,
        ny,
        depth,
        radius: hub ? 2.2 + rand() * 1.1 : 1.0 + depth * 1.2,
        hue: Math.min(1, Math.max(0, baseHue)),
        hub,
        phase: rand() * Math.PI * 2,
        driftPhase: rand() * Math.PI * 2,
      });
    }
  }

  // 3) 神经拓扑连线：按加权椭圆距离连接邻近节点，限制单节点度数保持精密不杂乱
  const edges: HeroEdge[] = [];
  const degree = new Array<number>(nodes.length).fill(0);
  const edgeSet = new Set<string>();
  const addEdge = (a: number, b: number, dist: number, primary: boolean) => {
    const key = a < b ? `${a}:${b}` : `${b}:${a}`;
    if (edgeSet.has(key)) return;
    edgeSet.add(key);
    edges.push({ from: a, to: b, dist, primary });
    degree[a]++;
    degree[b]++;
  };

  // 核心接入环相互连成精密外圈，再各自向同侧两翼牵出主干神经线
  for (let i = 0; i < coreRings; i++) {
    const next = (i + 1) % coreRings;
    const dx = (nodes[i].nx - nodes[next].nx) * 1.45;
    const dy = (nodes[i].ny - nodes[next].ny) * 0.75;
    addEdge(i, next, Math.hypot(dx, dy), true);

    // 为每个核心接入点连接 2 个最近的外围同侧节点，形成放射状神经干线
    const candidates: Array<{ idx: number; d: number }> = [];
    for (let j = coreRings; j < nodes.length; j++) {
      if (nodes[i].nx * nodes[j].nx < -0.02) continue;
      const d = Math.hypot((nodes[i].nx - nodes[j].nx) * 1.35, (nodes[i].ny - nodes[j].ny) * 0.7);
      if (d < 0.42) candidates.push({ idx: j, d });
    }
    candidates.sort((u, v) => u.d - v.d);
    for (const c of candidates.slice(0, 2)) {
      addEdge(i, c.idx, c.d, true);
    }
  }

  // 两翼节点之间的近邻神经连线
  for (let i = coreRings; i < nodes.length; i++) {
    const neighbors: Array<{ idx: number; d: number }> = [];
    for (let j = i + 1; j < nodes.length; j++) {
      // 不跨过正中心标题区拉长横线
      if (nodes[i].nx * nodes[j].nx < 0 && Math.abs(nodes[i].ny + nodes[j].ny) * 0.5 > -0.1) continue;
      const d = Math.hypot((nodes[i].nx - nodes[j].nx) * 1.4, (nodes[i].ny - nodes[j].ny) * 0.78);
      if (d > 0.05 && d < 0.34) neighbors.push({ idx: j, d });
    }
    neighbors.sort((u, v) => u.d - v.d);
    for (const n of neighbors) {
      if (degree[i] >= 4) break;
      if (degree[n.idx] >= 4) continue;
      addEdge(i, n.idx, n.d, false);
    }
  }

  // 4) 动态突触数据脉冲：优先分布在主干与枢纽连线上
  const pulses: HeroPulse[] = [];
  if (edges.length > 0) {
    const primaryIndices = edges.map((e, idx) => (e.primary ? idx : -1)).filter((idx) => idx >= 0);
    for (let i = 0; i < pulseCount; i++) {
      const usePrimary = primaryIndices.length > 0 && i < Math.ceil(pulseCount * 0.55);
      const edgeIndex = usePrimary
        ? primaryIndices[i % primaryIndices.length]
        : Math.floor(rand() * edges.length);
      pulses.push({
        edgeIndex,
        offset: rand(),
        speed: 0.24 + rand() * 0.32,
        dir: rand() < 0.5 ? 1 : -1,
        hue: rand(),
      });
    }
  }

  // 5) 微光量子粒子
  const particles: HeroParticle[] = [];
  for (let i = 0; i < particleCount; i++) {
    particles.push({
      x: rand(),
      y: rand(),
      size: 0.6 + Math.pow(rand(), 2) * 1.4,
      alpha: 0.16 + rand() * 0.45,
      speedX: (rand() - 0.5) * 0.012,
      speedY: -0.004 - rand() * 0.01,
      phase: rand() * Math.PI * 2,
      hue: rand(),
    });
  }

  return { nodes, edges, pulses, particles };
}

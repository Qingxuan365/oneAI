import React, { useEffect, useRef } from 'react';
import { ThemeId } from '../types';
import { THEME_MODE } from '../themes';
import {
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

interface RainSplash {
  x: number;
  y: number;
  age: number;
  maxAge: number;
  radius: number;
  lift: number;
}

interface GlassDrop {
  x: number;
  y: number;
  radius: number;
  speed: number;
  phase: number;
  length: number;
  travel: number;
  maxTravel: number;
  fadeAge: number;
  bend: number;
  wait: number;
}

interface GlassBead {
  x: number;
  y: number;
  radius: number;
}

function drawGlassBead(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, opacity: number) {
  // Filled translucent lenses with a tiny reflection, rather than outlined ovals.
  ctx.globalAlpha = opacity * 0.22;
  ctx.fillStyle = '#09131d';
  ctx.beginPath();
  ctx.ellipse(x, y, radius, radius * 1.25, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = opacity * 0.62;
  ctx.fillStyle = '#e8f3ff';
  ctx.beginPath();
  ctx.ellipse(x - radius * 0.28, y - radius * 0.4, radius * 0.42, radius * 0.22, -0.35, 0, Math.PI * 2);
  ctx.fill();
}

function makeGlassDrop(width: number, height: number, randomProgress: boolean): GlassDrop {
  const y = Math.random() * height * 0.72;
  const maxTravel = Math.min(80 + Math.random() * 340, height * 0.92 - y);
  return {
    x: Math.random() * width,
    y,
    radius: 2.2 + Math.random() * 1.6,
    speed: 75 + Math.random() * 95,
    phase: Math.random() * Math.PI * 2,
    length: 28 + Math.random() * 34,
    travel: randomProgress ? Math.random() * maxTravel : 0,
    maxTravel,
    fadeAge: 0,
    bend: (Math.random() - 0.5) * 3,
    wait: 0.5 + Math.random() * 5,
  };
}

// The path belongs to the glass: advancing the tip never moves the existing trail sideways.
function glassPathX(bead: GlassDrop, distance: number): number {
  // A small fixed deflection models merging into a nearby wet track, without periodic waves.
  const mergeAt = bead.maxTravel * (0.3 + bead.phase / (Math.PI * 2) * 0.4);
  const offset = (d: number) => bead.bend * Math.tanh((d - mergeAt) / 22);
  return bead.x + offset(distance) - offset(0);
}

const SPLASH_SPRAY = [-0.9, 0.15, 0.95];
const SPLASH_ALPHA_BANDS = [0.85, 0.55, 0.25];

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
  const layer: 0 | 1 | 2 = roll < 0.42 ? 0 : roll < 0.8 ? 1 : 2;
  const depth = layer === 0 ? 0.62 : layer === 1 ? 0.88 : 1.18;
  const baseLen = (9 + factor * 19) * depth;
  const baseSpeed = (440 + factor * 820) * depth;
  return {
    x: Math.random() * (width + 240) - 120,
    y: randomY ? Math.random() * height : -baseLen - Math.random() * 140,
    layer,
    length: baseLen * (0.8 + Math.random() * 0.45),
    speed: baseSpeed * (0.86 + Math.random() * 0.28),
    jitter: (Math.random() - 0.5) * 0.04,
  };
}

/**
 * 全工作区下雨氛围层：与雪景共用单个全屏 Canvas 与 36 FPS 帧时钟，
 * pointer-events: none 不干扰任何交互，水花按透明度分桶合批描边，
 * 拖动滑块热更新雨滴数量不重分配 GPU 帧缓冲，窗口隐藏/失焦或强度为 0 时零动画开销。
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

    let width = Math.max(1, window.innerWidth);
    let height = Math.max(1, window.innerHeight);
    let drops: RainDrop[] = [];
    const splashes: RainSplash[] = [];
    const glassDrops: GlassDrop[] = [];
    const glassBeads: GlassBead[] = [];
    const isLight = THEME_MODE[theme] === 'light';
    let lightningPath: Path2D | null = null;
    let lightningAge = 0;
    let lightningWait = 4 + Math.random() * 6;
    const lightningDuration = 0.48;
    let lastLightningZone = -1;

    // 每次雷电只生成一条有界路径，整次闪光复用；不分配额外画布、不使用全屏模糊或 shadowBlur。
    const makeLightning = () => {
      const path = new Path2D();
      // Choose a different third of the window on every strike.
      const zone = lastLightningZone < 0 ? Math.floor(Math.random() * 3)
        : (lastLightningZone + 1 + Math.floor(Math.random() * 2)) % 3;
      lastLightningZone = zone;
      let x = width * (0.06 + (zone + Math.random() * 0.8) * 0.3);
      let y = -8;
      const step = Math.min(height * 0.065, 58);
      path.moveTo(x, y);
      for (let i = 0; i < 11; i++) {
        x += (Math.random() - 0.5) * Math.min(width * 0.09, 100);
        y += step * (0.65 + Math.random() * 0.7);
        path.lineTo(x, y);
        if (i === 3 || i === 6) {
          const direction = Math.random() < 0.5 ? -1 : 1;
          path.lineTo(x + direction * step * 0.7, y + step * 0.45);
          path.lineTo(x + direction * step * 1.3, y + step * 1.05);
          path.moveTo(x, y);
        }
      }
      return path;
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
      const glassCount = Math.min(12, Math.max(2, Math.round(desired * 0.1)));
      while (glassDrops.length < glassCount) {
        glassDrops.push(makeGlassDrop(width, height, true));
      }
      glassDrops.length = glassCount;
      const beadCount = Math.round(30 + desired * 0.7);
      while (glassBeads.length < beadCount) {
        glassBeads.push({ x: Math.random() * width, y: Math.random() * height, radius: 1.1 + Math.random() * 2 });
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
        lightningPath = null;
        syncDropPool(currentFactor());
      },
      onDraw: (ctx, drawWidth, drawHeight, _scaleX, _scaleY, dt, now) => {
        width = drawWidth;
        height = drawHeight;
        const factor = currentFactor();
        // 用动画步长计时：失焦 / 隐藏时不补播；减少动态效果的静态帧不产生雷电。
        if (dt <= 0) {
          lightningPath = null;
        } else if (lightningPath) {
          lightningAge += dt;
          if (lightningAge >= lightningDuration) lightningPath = null;
        } else {
          lightningWait -= dt;
          if (lightningWait <= 0) {
            lightningPath = makeLightning();
            lightningAge = 0;
            lightningWait = 7 + (1 - factor) * 13 + Math.random() * 9;
          }
        }

        if (lightningPath) {
          const glow = Math.exp(-lightningAge * 9);
          ctx.fillStyle = isLight ? '#94bce8' : '#b6d4ff';
          ctx.globalAlpha = glow * (isLight ? 0.055 : 0.09);
          ctx.fillRect(0, 0, width, height);
          ctx.globalAlpha = glow * (0.45 + factor * 0.25);
          ctx.strokeStyle = isLight ? '#648cb8' : '#99c4ff';
          ctx.lineWidth = 4;
          ctx.stroke(lightningPath);
          ctx.strokeStyle = isLight ? '#eef6ff' : '#f0f7ff';
          ctx.lineWidth = 1.25;
          ctx.stroke(lightningPath);
          ctx.globalAlpha = 1;
        }
        const surfaces = dt > 0 ? readStatusTextSurfaces(now) : [];
        const firstTextY = surfaces[0]?.y ?? height;
        const lastTextY = surfaces[surfaces.length - 1]?.y ?? 0;
        const windRatio = 0.08 + factor * 0.14;
        const widths: [number, number, number] = [
          0.65 + factor * 0.35,
          0.85 + factor * 0.55,
          1.15 + factor * 0.75,
        ];

        ctx.lineCap = 'round';
        ctx.globalAlpha = 1;

        for (let layer = 0 as 0 | 1 | 2; layer < 3; layer = (layer + 1) as 0 | 1 | 2) {
          ctx.beginPath();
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
                if (drop.impactY !== undefined && layer > 0 && splashes.length < 28 && impactX >= 0 && impactX <= width
                  && Math.random() < (hitTextY >= 0 ? 0.55 : 0.12) + factor * 0.4) {
                  splashes.push({
                    x: impactX,
                    y: impactY - 1,
                    age: 0,
                    maxAge: 0.3 + Math.random() * 0.12,
                    radius: 3 + factor * 5,
                    lift: (5 + factor * 9) * (0.8 + Math.random() * 0.4),
                  });
                }
              }
              if (drop.y >= (drop.impactY ?? height) || drop.x > width + 140) {
                const next = makeDrop(width, height, factor, false);
                next.layer = layer;
                drops[i] = next;
                continue;
              }
            }
            ctx.moveTo(drop.x, drop.y);
            const drawnLength = Math.max(0, Math.min(drop.length, (drop.impactY ?? height) - drop.y));
            ctx.lineTo(drop.x + drawnLength * slant, drop.y + drawnLength);
          }
          ctx.stroke();
        }

        // Most droplets cling to the glass; larger drops pause, release and leave a short wet wake.
        for (const bead of glassBeads) drawGlassBead(ctx, bead.x, bead.y, bead.radius, isLight ? 0.65 : 0.8);
        for (let i = 0; i < glassDrops.length; i++) {
          const bead = glassDrops[i];
          if (dt > 0) {
            if (bead.wait > 0) {
              bead.wait = Math.max(0, bead.wait - dt);
            } else if (bead.travel < bead.maxTravel) {
              const flow = 0.45 + 0.55 * Math.min(1, bead.travel / 60);
              bead.travel = Math.min(bead.maxTravel, bead.travel + bead.speed * (0.65 + factor) * flow * dt);
            } else {
              bead.fadeAge += dt;
              if (bead.fadeAge >= 1.4) {
                glassDrops[i] = makeGlassDrop(width, height, false);
                continue;
              }
            }
          }
          const length = Math.min(bead.travel, bead.length * (0.85 + factor * 0.3));
          const opacity = Math.min(1, bead.travel / 18) * Math.max(0, 1 - bead.fadeAge / 1.4);
          ctx.strokeStyle = isLight ? '#34465b' : '#d3dbe8';
          for (let segment = 0; segment < 20; segment++) {
            const start = segment / 20;
            const end = (segment + 1) / 20;
            const tail = bead.travel - length * (1 - start);
            const head = bead.travel - length * (1 - end);
            ctx.globalAlpha = (0.01 + Math.pow(end, 3) * 0.18) * opacity * (isLight ? 0.8 : 1);
            ctx.lineWidth = bead.radius * (0.2 + end * 0.55);
            ctx.beginPath();
            ctx.moveTo(glassPathX(bead, tail), bead.y + tail);
            ctx.lineTo(glassPathX(bead, head), bead.y + head);
            ctx.stroke();
          }
          drawGlassBead(ctx, glassPathX(bead, bead.travel), bead.y + bead.travel, bead.radius, Math.max(0, 1 - bead.fadeAge / 1.4));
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
            ctx.strokeStyle = colors[3];
            ctx.lineWidth = 0.85;
            for (let band = 0; band < SPLASH_ALPHA_BANDS.length; band++) {
              let hasPath = false;
              ctx.beginPath();
              for (let i = 0; i < splashes.length; i++) {
                const s = splashes[i];
                const progress = s.age / s.maxAge;
                const splashBand = progress < 0.33 ? 0 : progress < 0.66 ? 1 : 2;
                if (splashBand !== band) continue;
                hasPath = true;
                const rx = s.radius * (0.35 + progress * 0.95);
                const ry = Math.max(0.8, rx * 0.28);
                ctx.moveTo(s.x - rx, s.y);
                ctx.ellipse(s.x, s.y, rx, ry, 0, Math.PI, Math.PI * 2);
                if (progress < 0.8) {
                  const flight = progress / 0.8;
                  const tail = Math.max(0, flight - 0.13);
                  const lift = s.lift * 4 * flight * (1 - flight);
                  const tailLift = s.lift * 4 * tail * (1 - tail);
                  for (let d = 0; d < SPLASH_SPRAY.length; d++) {
                    const direction = SPLASH_SPRAY[d];
                    const spread = direction * s.radius * 1.65;
                    const rise = 1 - Math.abs(direction) * 0.35;
                    ctx.moveTo(s.x + spread * tail, s.y - tailLift * rise);
                    ctx.lineTo(s.x + spread * flight, s.y - lift * rise);
                  }
                }
              }
              if (hasPath) {
                ctx.globalAlpha = SPLASH_ALPHA_BANDS[band];
                ctx.stroke();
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

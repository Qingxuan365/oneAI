import { useEffect, useRef } from 'react';
import type { ThemeId } from '../types';
import { THEME_MODE } from '../themes';
import { ambientGust, registerAmbientCanvasLayer, updateAmbientLayerIntensity } from './statusTextSurfaces';

interface Particle {
  x: number;
  y: number;
  depth: number;
  phase: number;
  pace: number;
  sprite: number;
}

const CELL = 48;
const TAU = Math.PI * 2;
const LEAF_COLORS = [
  ['#e59b45', '#a3482b'],
  ['#dc7847', '#8b3029'],
  ['#efd378', '#a66a2f'],
];

function createAtlas(leaves: boolean, light: boolean) {
  const atlas = document.createElement('canvas');
  atlas.width = CELL * LEAF_COLORS.length;
  atlas.height = CELL;
  const ctx = atlas.getContext('2d');
  if (!ctx) return atlas;

  if (!leaves) {
    const glow = ctx.createRadialGradient(24, 24, 0, 24, 24, 23);
    glow.addColorStop(0, light ? '#57772f' : '#faffbf');
    glow.addColorStop(0.12, light ? '#7e9425' : '#e3fb80');
    glow.addColorStop(0.29, light ? '#95ae4d55' : '#bddb4c66');
    glow.addColorStop(1, '#a6c24a00');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, CELL, CELL);
    return atlas;
  }

  LEAF_COLORS.forEach(([tip, base], index) => {
    ctx.save();
    ctx.translate(index * CELL, 0);
    const fill = ctx.createLinearGradient(12, 7, 34, 35);
    fill.addColorStop(0, tip);
    fill.addColorStop(1, base);
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(24, 36);
    ctx.lineTo(15, 35);
    ctx.lineTo(17, 30);
    ctx.lineTo(8, 27);
    ctx.lineTo(4, 19);
    ctx.lineTo(11, 21);
    ctx.lineTo(12, 14);
    ctx.lineTo(20, 22);
    ctx.lineTo(19, 13);
    ctx.lineTo(24, 4);
    ctx.lineTo(30, 14);
    ctx.lineTo(28, 22);
    ctx.lineTo(37, 13);
    ctx.lineTo(37, 20);
    ctx.lineTo(44, 18);
    ctx.lineTo(39, 28);
    ctx.lineTo(31, 31);
    ctx.lineTo(33, 35);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#633627';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(22, 44);
    ctx.quadraticCurveTo(26, 34, 25, 12);
    ctx.moveTo(25, 32);
    ctx.lineTo(12, 24);
    ctx.moveTo(25, 30);
    ctx.lineTo(38, 23);
    ctx.stroke();
    ctx.restore();
  });
  return atlas;
}

export function WorkspaceSeasonParticles({ effect, intensity, theme }: {
  effect: 'fireflies' | 'leaves';
  intensity: number;
  theme: ThemeId;
}) {
  const level = useRef(intensity);
  level.current = intensity;

  useEffect(() => {
    const leaves = effect === 'leaves';
    const atlas = createAtlas(leaves, THEME_MODE[theme] === 'light');
    const particles: Particle[] = [];
    let elapsed = 0;
    const spawn = (width: number, height: number, entering = false): Particle => ({
      x: Math.random() * (width + 100) - 50,
      y: entering ? -24 - Math.random() * 70 : height * (leaves ? Math.random() : 0.46 + Math.random() * 0.48),
      depth: 0.35 + Math.random() * 0.65,
      phase: Math.random() * TAU,
      pace: 0.65 + Math.random() * 0.8,
      sprite: Math.floor(Math.random() * LEAF_COLORS.length),
    });
    const fillPool = (width: number, height: number) => {
      const area = Math.min(1.45, Math.max(0.45, Math.sqrt(width * height / 900_000)));
      const count = Math.ceil(area * (3 + level.current * (leaves ? 0.19 : 0.24)));
      while (particles.length < count) particles.push(spawn(width, height));
      particles.length = count;
    };

    return registerAmbientCanvasLayer(effect, {
      order: 0,
      intensity: level.current,
      onResize(width, height) {
        particles.length = 0;
        fillPool(width, height);
      },
      onDraw(ctx, width, height, _sx, _sy, dt) {
        elapsed += dt;
        fillPool(width, height);
        const gust = leaves ? ambientGust(elapsed) : 0;
        for (let index = 0; index < particles.length; index++) {
          const p = particles[index];
          const swing = elapsed * p.pace + p.phase;
          if (leaves) {
            const wind = gust * (0.45 + 0.55 * p.depth);
            p.x += (13 + 158 * wind + 27 * Math.sin(swing) * p.depth) * dt;
            p.y += ((22 + 39 * p.depth) * (0.8 + 0.2 * Math.abs(Math.cos(swing)))
              - Math.abs(wind) * (72 + 24 * Math.sin(swing))) * dt;
            if (p.x > width + 24) p.x -= width + 48;
            else if (p.x < -24) p.x += width + 48;
            if (p.y > height + 24) {
              particles[index] = spawn(width, height, true);
              continue;
            }

            const size = 8 + 17 * p.depth;
            const flip = Math.cos(swing * 1.4 + p.phase + wind * 3);
            ctx.save();
            ctx.translate(p.x, p.y);
            ctx.rotate(p.phase + swing * 0.38 + 0.46 * Math.sin(swing) + wind * 2.4);
            ctx.scale(flip, 1);
            ctx.globalAlpha = (0.22 + 0.36 * p.depth) * (0.6 + 0.4 * Math.abs(flip));
            ctx.drawImage(atlas, CELL * p.sprite, 0, CELL, CELL, -size / 2, -size / 2, size, size);
            ctx.restore();
          } else {
            const cycle = (elapsed * p.pace * 0.26 + p.phase) % TAU;
            const pulse = Math.pow(Math.max(0, Math.cos(cycle)), 5);
            const size = 6 + 15 * p.depth;
            const x = p.x + (12 + 18 * p.depth) * Math.sin(swing);
            const y = p.y + (5 + 12 * p.depth) * Math.sin(swing * 0.71 + p.phase);
            ctx.globalAlpha = (0.05 + 0.55 * pulse) * p.depth;
            ctx.drawImage(atlas, 0, 0, CELL, CELL, x - size / 2, y - size / 2, size, size);
            ctx.globalAlpha = 1;
          }
        }
      },
    });
  }, [effect, theme]);

  useEffect(() => {
    updateAmbientLayerIntensity(effect, intensity);
  }, [effect, intensity]);

  return null;
}

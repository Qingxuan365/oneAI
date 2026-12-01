// Deterministic rain lifecycle, glass-droplet physics and lightning drawing-budget regression checks.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const source = fs.readFileSync(new URL('../src/renderer/src/components/WorkspaceRain.tsx', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React },
}).outputText;

function fixture(intensity, theme = 'dark', random = () => 0.5) {
  let layer;
  let paths = 0;
  let segments = 0;
  let unregistered = false;
  const strikeZones = [];
  const cleanups = [];
  const react = {
    memo: fn => fn,
    useRef: value => ({ current: value }),
    useEffect: fn => { const cleanup = fn(); if (cleanup) cleanups.push(cleanup); },
  };
  const context = {
    exports: {},
    require: name => {
      if (name === 'react') return { ...react, default: react };
      if (name === '../themes') return { THEME_MODE: { dark: 'dark', light: 'light' } };
      if (name === './statusTextSurfaces') return {
        readStatusTextSurfaces: () => [],
        registerAmbientCanvasLayer: (_id, value) => { layer = value; return () => { unregistered = true; }; },
        updateAmbientLayerIntensity: () => {},
      };
      throw new Error('Unexpected import: ' + name);
    },
    Math: Object.assign(Object.create(Math), { random }),
    window: { innerWidth: 1440, innerHeight: 900 },
    document: { documentElement: {} },
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    Path2D: class {
      constructor() { paths++; }
      moveTo(x, y) { if (y === -8) strikeZones.push(Math.floor(x / (1440 / 3))); }
      lineTo() { segments++; }
    },
  };
  vm.runInNewContext(compiled, context);
  context.exports.WorkspaceRain({ intensity, theme });
  let fills = 0;
  let pathStrokes = 0;
  let point;
  let trackSegments = [];
  let droplets = [];
  const ctx = new Proxy({}, {
    get: (target, key) => key in target ? target[key] : (...args) => {
      if (key === 'fillRect') fills++;
      if (key === 'stroke' && args.length) pathStrokes++;
      if (key === 'ellipse' && args[5] === 0 && args[6] === Math.PI * 2 && ['#203854', '#c8e2ff'].includes(target.fillStyle)) {
        droplets.push({
          x: args[0],
          y: args[1],
          rx: args[2],
          ry: args[3],
          alpha: target.globalAlpha,
        });
      }
      if (key === 'moveTo') point = args;
      if (key === 'lineTo' && point && ['#2b4460', '#cfe2f8'].includes(target.strokeStyle)) {
        trackSegments.push({
          x0: point[0],
          y0: point[1],
          x1: args[0],
          y1: args[1],
          lineWidth: target.lineWidth,
          alpha: target.globalAlpha,
        });
      }
    },
  });
  return {
    get layer() { return layer; },
    get paths() { return paths; },
    get segments() { return segments; },
    get strikeZones() { return strikeZones; },
    checkGlassShape() {
      // Sparse field: 22..68 static beads + up to 10 sliding drops + residual micro-beads.
      assert.ok(droplets.length >= 22 && droplets.length <= 260, `unexpected droplet count: ${droplets.length}`);
      for (const d of droplets) {
        assert.ok(d.rx > 0 && d.rx <= 4.6, `droplet radius out of bounds: ${d.rx}`);
        assert.ok(d.ry / d.rx <= 1.2, `droplet should stay round/plump rather than stretched: ${d.ry / d.rx}`);
      }
      // Wet tracks stay subtle, narrow and even-width (no tapered tadpole tail).
      assert.ok(trackSegments.length <= 10 * 28, `too many track segments: ${trackSegments.length}`);
      for (const seg of trackSegments) {
        assert.ok(seg.lineWidth >= 0.7 && seg.lineWidth <= 1.2, `wet track width should stay thin and even: ${seg.lineWidth}`);
        assert.ok(seg.alpha <= 0.08, `wet track must stay subtle: ${seg.alpha}`);
        assert.ok(Math.abs(seg.x1 - seg.x0) <= 6, `track segment should not jump sideways: ${seg.x1 - seg.x0}`);
        assert.ok(seg.y1 >= seg.y0, 'wet track points must progress downward');
      }
    },
    get tracks() { return trackSegments; },
    get droplets() { return droplets; },
    draw(dt, width = 1440, height = 900, now = 0) {
      fills = 0;
      pathStrokes = 0;
      trackSegments = [];
      droplets = [];
      layer.onDraw(ctx, width, height, 1, 1, dt, now);
      assert.equal(ctx.globalAlpha, 1, 'rain must restore alpha for the snow layer');
      assert.ok(fills <= 1 && pathStrokes <= 6, 'lightning drawing budget exceeded');
      return { fills, pathStrokes };
    },
    dispose() { cleanups.forEach(fn => fn()); assert.ok(unregistered); },
  };
}

assert.equal(fixture(0).layer, undefined, 'disabled rain must not register a layer');

// 1. Multi-seed physical invariants: static beads stay anchored, sliding drops leave stationary wet tracks & residues.
for (let seed = 1; seed <= 8; seed++) {
  let state = seed;
  const rain = fixture(35, 'dark', () => ((state = (state * 1664525 + 1013904223) >>> 0) / 4294967296));
  rain.draw(0);
  rain.checkGlassShape();
  const initialBeads = rain.droplets.slice(0, 15).map(b => `${b.x.toFixed(2)},${b.y.toFixed(2)}`);
  rain.draw(1 / 36);
  const nextBeads = rain.droplets.slice(0, 15).map(b => `${b.x.toFixed(2)},${b.y.toFixed(2)}`);
  assert.deepEqual(nextBeads, initialBeads, 'static glass beads must remain anchored between frames');

  // Verify wet track segments stay fixed on the glass rather than translating with the sliding head.
  let pinnedMatches = 0;
  let sawTrack = false;
  let prevTrackKeys = new Set();
  for (let frame = 0; frame < 300; frame++) {
    rain.draw(1 / 36);
    rain.checkGlassShape();
    const curKeys = new Set(rain.tracks.map(s => `${s.x0.toFixed(1)},${s.y0.toFixed(1)}->${s.x1.toFixed(1)},${s.y1.toFixed(1)}`));
    if (curKeys.size > 0) sawTrack = true;
    for (const k of curKeys) {
      if (prevTrackKeys.has(k)) pinnedMatches++;
    }
    prevTrackKeys = curKeys;
  }
  assert.ok(sawTrack && pinnedMatches > 50, 'wet track segments must stay pinned on glass across frames');
  rain.dispose();
}

// 2. Full lifecycle: stick-slip progression, stopping before bottom, fading out, and respawning.
let lifeState = 42;
const lifecycle = fixture(35, 'dark', () => ((lifeState = (lifeState * 1664525 + 1013904223) >>> 0) / 4294967296));
lifecycle.layer.onResize(1440, 900);
let sawSlide = false;
let sawPauseOrFade = false;
let sawRespawn = false;
let lastMaxY = 0;
for (let frame = 0; frame < 1200; frame++) {
  lifecycle.draw(1 / 36);
  const large = lifecycle.droplets.filter(d => d.rx >= 2.1);
  assert.ok(large.length > 0, 'sliding drops should remain active');
  for (const d of large) {
    assert.ok(d.y < 900 * 0.94, 'glass drops must stop before the very bottom');
  }
  const maxY = Math.max(...large.map(d => d.y));
  if (lastMaxY > 0) {
    if (maxY > lastMaxY + 0.5) sawSlide = true;
    if (Math.abs(maxY - lastMaxY) < 0.01) sawPauseOrFade = true;
    if (maxY < lastMaxY - 40) sawRespawn = true;
  }
  lastMaxY = maxY;
}
assert.ok(sawSlide && sawPauseOrFade && sawRespawn, 'drops must cling/pause, slide, stop and respawn');
lifecycle.dispose();

// 3. Lightning lifecycle, static frames, resize and theme/intensity matrix.
for (const theme of ['dark', 'light']) {
  for (const intensity of [1, 35, 100]) {
    const rain = fixture(intensity, theme);
    rain.layer.onResize(1440, 900);
    rain.draw(0);
    rain.checkGlassShape();
    for (let i = 0; i < 144; i++) assert.equal(rain.draw(1 / 36).fills, 0, 'no immediate startup flash');
    let flashFrames = 0;
    for (let i = 0; i < 36 * 60; i++) {
      if (rain.draw(1 / 36).fills) flashFrames++;
    }
    const strikes = rain.paths / 2;
    assert.ok(Number.isInteger(strikes) && strikes >= 2 && strikes <= 6, `lightning must stay infrequent: ${strikes}`);
    assert.ok(rain.strikeZones.every((zone, i, zones) => i === 0 || zone !== zones[i - 1]),
      'consecutive lightning strikes must move to another part of the window');
    assert.equal(rain.segments, strikes * 60, 'bounded fractal main+branch paths regenerated only on strikes');
    assert.ok(flashFrames > 0 && flashFrames < 140, 'short flash lifetime');
    const pathsBeforePause = rain.paths;
    for (let i = 0; i < 100; i++) assert.equal(rain.draw(0, 1440, 900, 1e9).fills, 0);
    assert.equal(rain.paths, pathsBeforePause, 'static/reduced-motion frames must never spawn lightning');
    let nextStrike = false;
    for (let i = 0; i < 36 * 40 && !nextStrike; i++) nextStrike = rain.draw(1 / 36).fills > 0;
    assert.ok(nextStrike, 'animation must resume after static frames');
    rain.layer.onResize(3840, 2160);
    assert.equal(rain.draw(1 / 36, 3840, 2160).fills, 0, 'resize discards old strike geometry');
    rain.dispose();
  }
}
console.log('Rain glass-droplet & lightning checks passed: 8 seeds, stick-slip lifecycle, 6 theme/intensity scenarios.');

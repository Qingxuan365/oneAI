// Deterministic rain lifecycle and lightning drawing-budget regression checks.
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
  let glassSegments = [];
  let glassBeads = [];
  const ctx = new Proxy({}, {
    get: (target, key) => key in target ? target[key] : (...args) => {
      if (key === 'fillRect') fills++;
      if (key === 'stroke' && args.length) pathStrokes++;
      if (key === 'ellipse') {
        if (target.fillStyle === '#09131d') glassBeads.push(args);
      }
      if (key === 'moveTo') point = args;
      if (key === 'lineTo' && point && ['#34465b', '#d3dbe8'].includes(target.strokeStyle)) {
        glassSegments.push({ x: args[0], y: args[1], dx: args[0] - point[0], alpha: target.globalAlpha });
      }
    },
  });
  return {
    get layer() { return layer; },
    get paths() { return paths; },
    get segments() { return segments; },
    get strikeZones() { return strikeZones; },
    checkGlassShape() {
      assert.ok(glassBeads.length >= 30 && glassBeads.length <= 170, 'glass must retain a bounded field of small attached droplets');
      for (let start = 0; start < glassSegments.length; start += 20) {
        const trail = glassSegments.slice(start, start + 20);
        assert.ok(Math.max(...trail.map(s => s.x)) - Math.min(...trail.map(s => s.x)) < 4,
          'glass drops must fall almost vertically without snake-like waves');
        assert.ok(trail.at(-1).y - trail[0].y < 75,
          'glass drops must leave short thin wakes rather than long moving bodies');
      }
      assert.ok(glassSegments.length <= 12 * 20, 'foreground must remain sparse');
    },
    get glass() { return glassSegments; },
    get beads() { return glassBeads; },
    draw(dt, width = 1440, height = 900, now = 0) {
      fills = 0;
      pathStrokes = 0;
      glassSegments = [];
      glassBeads = [];
      layer.onDraw(ctx, width, height, 1, 1, dt, now);
      assert.equal(ctx.globalAlpha, 1, 'rain must restore alpha for the snow layer');
      assert.ok(fills <= 1 && pathStrokes <= 2, 'lightning drawing budget exceeded');
      return { fills, pathStrokes };
    },
    dispose() { cleanups.forEach(fn => fn()); assert.ok(unregistered); },
  };
}

assert.equal(fixture(0).layer, undefined, 'disabled rain must not register a layer');
for (let seed = 1; seed <= 8; seed++) {
  let state = seed;
  const rain = fixture(35, 'dark', () => ((state = (state * 1664525 + 1013904223) >>> 0) / 4294967296));
  rain.draw(0);
  rain.checkGlassShape();
  const attached = JSON.stringify(rain.beads.slice(0, 30));
  const tip = rain.glass[19].y;
  rain.draw(1 / 36);
  assert.equal(JSON.stringify(rain.beads.slice(0, 30)), attached, 'small beads remain attached instead of crawling');
  assert.equal(rain.glass[19].y, tip, 'large drops cling briefly before releasing');
  for (let frame = 0; frame < 300; frame++) {
    rain.draw(1 / 36);
    rain.checkGlassShape();
  }
  rain.dispose();
}
const lifecycle = fixture(35);
lifecycle.layer.onResize(1440, 900);
let previousTip;
let fading = false;
let renewed = false;
for (let frame = 0; frame < 900; frame++) {
  lifecycle.draw(1 / 36);
  const tip = lifecycle.glass[19];
  if (!tip) continue;
  assert.ok(tip.y < 900 * 0.93, 'glass trails must stop before the bottom');
  if (previousTip && tip.y === previousTip.y && tip.alpha < previousTip.alpha) fading = true;
  if (previousTip && tip.y < previousTip.y) renewed = true;
  previousTip = tip;
}
assert.ok(fading && renewed, 'rivulets must stop, fade and respawn at a new impact');
lifecycle.dispose();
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
    assert.ok(rain.paths >= 2 && rain.paths <= 6, 'lightning must stay infrequent');
    assert.ok(rain.strikeZones.every((zone, i, zones) => i === 0 || zone !== zones[i - 1]),
      'consecutive lightning strikes must move to another part of the window');
    assert.equal(rain.segments, rain.paths * 15, 'bounded path regenerated only on strikes');
    assert.ok(flashFrames > 0 && flashFrames < 120, 'short flash lifetime');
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
console.log('Rain lightning checks passed: 6 theme/intensity scenarios, bounded drawing, static frames, resize, cleanup and Off.');

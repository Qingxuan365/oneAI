// Run the real shared rain/snow scheduler with a deterministic RAF clock.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const source = fs.readFileSync(new URL('../src/renderer/src/components/statusTextSurfaces.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;

function fixture({ hidden = false, focused = true, reduced = false } = {}) {
  const windowEvents = new Map();
  const documentEvents = new Map();
  const frames = new Map();
  let nextId = 0;
  let removed = false;
  const ctx = { setTransform() {}, clearRect() {} };
  const canvas = { setAttribute() {}, removeAttribute() {}, getContext: () => ctx, remove() { removed = true; } };
  const document = {
    hidden, hasFocus: () => focused,
    createElement: () => canvas, body: { appendChild() {} },
    addEventListener: (name, fn) => documentEvents.set(name, fn),
    removeEventListener: (name) => documentEvents.delete(name),
  };
  const window = {
    innerWidth: 1440, innerHeight: 900, devicePixelRatio: 1,
    matchMedia: () => ({ matches: reduced }),
    addEventListener: (name, fn) => windowEvents.set(name, fn),
    removeEventListener: (name) => windowEvents.delete(name),
  };
  const context = {
    exports: {}, window, document, performance: { now: () => 0 },
    requestAnimationFrame: (fn) => { const id = ++nextId; frames.set(id, fn); return id; },
    cancelAnimationFrame: (id) => frames.delete(id),
  };
  vm.runInNewContext(compiled, context);
  const draws = [];
  const register = (id) => context.exports.registerAmbientCanvasLayer(id, {
    order: id === 'rain' ? 1 : 2, intensity: 35, onResize() {},
    onDraw: (_ctx, _w, _h, _sx, _sy, dt) => draws.push({ id, dt }),
  });
  return {
    register, draws, frames, gust: context.exports.ambientGust,
    emitWindow: (name) => windowEvents.get(name)?.(),
    visibility(value) { document.hidden = value; documentEvents.get('visibilitychange')?.(); },
    step(now) { const pending = [...frames.values()]; frames.clear(); pending.forEach((fn) => fn(now)); },
    get removed() { return removed; },
    get listeners() { return windowEvents.size + documentEvents.size; },
  };
}

const active = fixture();
const winds = Array.from({ length: 1801 }, (_, frame) => active.gust(frame / 30));
assert.equal(winds[0], 0);
assert.ok(winds.every(value => Math.abs(value) <= 1), 'wind stays bounded');
assert.ok(winds.filter(value => Math.abs(value) < 0.1).length > winds.length / 3, 'calm spells between gusts');
assert.ok(winds.every((value, i) => !i || Math.abs(value - winds[i - 1]) < 0.05), 'no sharp direction changes');
assert.ok(Math.max(...winds.slice(0, 120)) > 0.7 && Math.min(...winds.slice(120, 300)) < -0.7,
  'wind picks up and reverses within ten seconds');
const stopRain = active.register('rain');
const stopSnow = active.register('snow');
active.step(40);
assert.equal(active.draws.length, 2);
active.emitWindow('blur');
assert.equal(active.frames.size, 1, 'visible rain/snow must keep running after taskbar blur');
active.step(80);
assert.equal(active.draws.length, 4);
active.visibility(true);
assert.equal(active.frames.size, 0, 'hidden/minimized window must stop scheduling frames');
active.visibility(false);
assert.equal(active.frames.size, 1, 'restoring visibility resumes one shared clock');
active.step(10000);
assert.ok(active.draws.at(-1).dt <= 0.05, 'resuming must not jump by the whole hidden interval');
stopRain();
assert.equal(active.frames.size, 1, 'snow keeps running when only rain is disabled');
stopSnow();
assert.equal(active.frames.size, 0);
assert.equal(active.listeners, 0);
assert.equal(active.removed, true);

const unfocused = fixture({ focused: false });
const stopUnfocused = unfocused.register('rain');
assert.equal(unfocused.frames.size, 1, 'a visible window starts weather even without focus');
stopUnfocused();

const hidden = fixture({ hidden: true });
const stopHidden = hidden.register('snow');
assert.equal(hidden.frames.size, 0);
hidden.emitWindow('focus');
assert.equal(hidden.frames.size, 0, 'focus cannot restart a still-hidden window');
stopHidden();

const reduced = fixture({ reduced: true });
const stopReduced = reduced.register('rain');
assert.equal(reduced.frames.size, 0);
assert.ok(reduced.draws.every(({ dt }) => dt === 0), 'reduced motion stays static');
reduced.emitWindow('blur');
reduced.emitWindow('focus');
assert.equal(reduced.frames.size, 0);
stopReduced();
console.log('Ambient scheduler: blur, initial unfocused state, visibility, resume, reduced motion and cleanup passed.');

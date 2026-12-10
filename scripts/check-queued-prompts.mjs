import { build } from 'esbuild';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
const dir = new URL('../.tmp/check-queued-prompts/', import.meta.url);
await fs.mkdir(dir, { recursive: true });
const outfile = new URL('hook.mjs', dir);
try {
  await build({ entryPoints: ['src/renderer/src/hooks/useQueuedPrompts.ts'], bundle: true, platform: 'node', format: 'esm', outfile: outfile.pathname.replace(/^\/(\w:)/, '$1'), plugins: [{ name: 'react-stub', setup(b) {
    b.onResolve({ filter: /^react$/ }, () => ({ path: 'react', namespace: 'stub' }));
    b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: 'export const useRef = current => ({current}); export const useState = init => [init(), () => {}];' }));
  } }] });
  const { useQueuedPrompts } = await import(pathToFileURL(outfile.pathname.replace(/^\/(\w:)/, '$1')));
  for (const mode of ['success', 'false', 'throw', 'enter-false', 'enter-throw']) {
    const timers = new Map(); let seq = 0; const writes = []; const blocked = [];
    globalThis.window = { setTimeout(fn, ms) { if (ms === 250) { queueMicrotask(fn); return ++seq; } timers.set(++seq, fn); return seq; }, clearTimeout(id) { timers.delete(id); }, electronAPI: { async writeSession(id, text) {
      writes.push(text);
      if (mode === 'throw' || (mode === 'enter-throw' && text === '\r')) throw Error('write failed');
      return !(mode === 'false' || (mode === 'enter-false' && text === '\r'));
    } } };
    const instance = { inputVersion: 0, term: { modes: {}, focus() {} } };
    const hook = useQueuedPrompts({ instancesRef: { current: new Map([['task', instance]]) }, tasksRef: { current: [{ id: 'task' }] }, activeTaskIdRef: { current: 'task' }, hiddenRef: { current: false }, onQueuedPromptBlockedRef: { current: (...args) => blocked.push(args) } });
    hook.queuePromptOnReady('task', 'review'); hook.noteQueuedPromptOutput('task', 'Ready');
    [...timers.values()].at(-1)();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(blocked.length, mode === 'success' ? 0 : 1, mode);
    if (blocked.length) assert.deepEqual(blocked[0], ['task', 'review', 'write']);
    assert.equal(writes.length, ['false', 'throw'].includes(mode) ? 1 : 2);
    if (mode === 'success') assert.equal(instance.hasDraft, false);
  }
  console.log('Queued prompt delivery: 5 cases passed');
} finally { await fs.rm(dir, { recursive: true, force: true }); }

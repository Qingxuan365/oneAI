import { build } from 'esbuild';
import assert from 'node:assert/strict';
const result = await build({ stdin: { contents: `export {probeCliInstallSources} from './src/main/cli-install-network'; export {chooseInstallSource} from './src/shared/cliInstallSource'; export {useCliUpdateCheck} from './src/renderer/src/hooks/useCliUpdateCheck';`, resolveDir: process.cwd() }, bundle: true, platform: 'node', format: 'cjs', write: false, plugins: [{ name: 'stubs', setup(b) {
  b.onResolve({ filter: /^(electron|react)$/ }, a => ({ path: a.path, namespace: 'stub' }));
  b.onLoad({ filter: /.*/, namespace: 'stub' }, a => ({ contents: a.path === 'electron' ? 'export const net = {fetch: (...args) => globalThis.fetchMock(...args)};' : 'export const useRef = current => ({current}); export const useCallback = fn => fn; export const useEffect = () => {}; export const useState = value => { const i = globalThis.states.push(value)-1; return [value, next => {globalThis.states[i] = typeof next === "function" ? next(globalThis.states[i]) : next;}]; };' }));
} }] });
const mod = { exports: {} }; new Function('module', 'exports', result.outputFiles[0].text)(mod, mod.exports);
const installer = { powershellCommand: 'irm https://example.test/install.ps1 | iex', npmMirrorPackage: 'pkg' };
for (const [status, fallback, expected] of [[200,200,true],[403,200,false],[404,200,false],[405,206,true],[501,403,false]]) {
  const methods = []; let canceled = 0;
  globalThis.fetchMock = async (_url, opts) => { methods.push(opts.method); const code = opts.method === 'HEAD' ? status : fallback; return {status:code,ok:code>=200&&code<300,body:{cancel:async()=>{canceled++;}}}; };
  const report = await mod.exports.probeCliInstallSources([{id:'test',installer}],{force:true});
  assert.equal(report.probes[0].official,expected);
  assert.equal(methods.includes('GET'),status===405||status===501);
  assert.equal(canceled,methods.length);
}
globalThis.fetchMock = async () => {throw Error('offline');};
assert.equal((await mod.exports.probeCliInstallSources([{id:'test',installer}],{force:true})).probes[0].official,false);
assert.equal(mod.exports.chooseInstallSource(installer,{official:false,mirror:true}).source,'mirror');
for (const version of ['1.0.0','2.0.0','2.1.0',undefined]) {
  globalThis.states = [];
  globalThis.window = {electronAPI:{checkCliUpdates:async mode => mode === 'installed' ? {ok:true,updates:[],versions:version?{test:version}:{}} : {ok:true,updates:[{cliId:'test',currentVersion:'1.0.0',latestVersion:'2.0.0'}]}}};
  const hook = mod.exports.useCliUpdateCheck(false);
  hook.check(); await new Promise(resolve=>setImmediate(resolve));
  assert.equal(Object.keys(states[0]).length,1);
  hook.readInstalledVersions(); await new Promise(resolve=>setImmediate(resolve));
  assert.equal(Object.keys(states[0]).length,version==='2.0.0'||version==='2.1.0'?0:1);
}
console.log('CLI probe and update-state checks: 10 cases passed');

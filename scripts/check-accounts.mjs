// 多账号真实环境回归：用本机真实 PowerShell / ConPTY 与已安装的 CLI 验证账号隔离。
// 只使用临时配置目录与假的环境变量值，不发起任何登录，不读取默认账号的凭据内容（只比对文件的修改时间与大小）。
// 运行：node scripts/check-accounts.mjs
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { build } from 'esbuild';

const root = path.resolve(import.meta.dirname, '..');
const dir = path.join(root, '.tmp', 'check-accounts');
await fs.rm(dir, { recursive: true, force: true });
await fs.mkdir(dir, { recursive: true });

const stubPlugin = {
  name: 'electron-stub',
  setup(b) {
    b.onResolve({ filter: /^electron$/ }, () => ({ path: 'electron', namespace: 'stub' }));
    b.onLoad({ filter: /^electron$/, namespace: 'stub' }, () => ({
      contents: 'export const BrowserWindow = class {}; export const app = { isPackaged: false, getPath: () => process.cwd() };',
      loader: 'js',
    }));
  },
};
await fs.writeFile(path.join(dir, 'entry.ts'), `
export { PtyManager } from '../../src/main/pty-manager';
export { spawnPty, shutdownPtyWorker } from '../../src/main/pty-worker';
export { checkAccountLogin } from '../../src/main/account-login';
export { buildAccountEnv } from '../../src/main/account-env';
`);
await build({
  entryPoints: [path.join(dir, 'entry.ts')], bundle: true, platform: 'node', format: 'esm',
  outfile: path.join(dir, 'bundle.mjs'), plugins: [stubPlugin], external: ['node-pty'], logLevel: 'error',
});

await fs.writeFile(path.join(dir, 'suite.mjs'), String.raw`
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { PtyManager, spawnPty, shutdownPtyWorker, checkAccountLogin, buildAccountEnv } from './bundle.mjs';

const work = path.join(process.cwd(), '.tmp', 'check-accounts', 'homes');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const has = (cmd) => spawnSync('powershell.exe', ['-NoProfile', '-Command', 'if (Get-Command ' + cmd + ' -ErrorAction SilentlyContinue) { exit 0 } else { exit 1 }'], { windowsHide: true }).status === 0;
const results = [];
const rawError = console.error;
console.error = (...args) => { if (!String(args[0]).startsWith('[PTY]')) rawError(...args); };
console.log = ((log) => (...args) => { if (!String(args[0]).startsWith('[PTY]')) log(...args); })(console.log);
const test = async (name, fn) => {
  try { await fn(); results.push('ok   ' + name); }
  catch (error) { results.push('FAIL ' + name + '\n     ' + String(error.message).split('\n').join('\n     ')); process.exitCode = 1; }
};
const skip = (name, why) => results.push('skip ' + name + ' (' + why + ')');

// 全局凭据变量：用明显的假值模拟用户在系统环境里配置了 API Key
const FAKE = { OPENAI_API_KEY: 'oneai-fake-openai', CODEX_API_KEY: 'oneai-fake-codex', ANTHROPIC_API_KEY: 'oneai-fake-anthropic', ANTHROPIC_AUTH_TOKEN: 'oneai-fake-token', CLAUDE_CODE_OAUTH_TOKEN: 'oneai-fake-oauth', KIMI_API_KEY: 'oneai-fake-kimi', MOONSHOT_API_KEY: 'oneai-fake-moonshot', XAI_API_KEY: 'oneai-fake-xai' };
Object.assign(process.env, FAKE);

// 默认账号凭据：只记录修改时间与大小，测试结束后比对，确认未被改写
const home = os.homedir();
const guarded = [
  path.join(home, '.codex', 'auth.json'), path.join(home, '.codex', 'config.toml'),
  // ~/.claude.json 不在此列：正在运行的 Claude Code 会随时改写它；Claude 写到账号目录这一点在下方单独断言
  path.join(home, '.claude', '.credentials.json'),
  path.join(home, '.kimi-code', 'credentials', 'kimi-code.json'), path.join(home, '.grok', 'auth.json'),
];
const fingerprint = () => guarded.map((file) => { try { const s = fs.statSync(file); return file + ':' + s.size + ':' + s.mtimeMs; } catch { return file + ':missing'; } });
const before = fingerprint();

const spawned = [];
const manager = new PtyManager((file, args, options) => { spawned.push({ file, args, env: options.env }); return spawnPty(file, args, options); });
let seq = 0;
const ESC = String.fromCharCode(27);
const plain = (text) => text.split(ESC).map((part, i) => (i === 0 ? part : part.replace(/^\[[0-9;?]*[A-Za-z]|^\][^\u0007]*\u0007|^./, ''))).join('').replace(/\r/g, '');
async function run(options, timeout = 20000) {
  const id = options.id ?? 'acct-' + (++seq);
  const created = await manager.createSession({ cols: 200, rows: 40, cwd: process.cwd(), ...options, id });
  assert.ok(created.success, 'session starts: ' + (created.error ?? ''));
  const deadline = Date.now() + timeout;
  while (manager.getSessionSnapshot(id).alive && Date.now() < deadline) await sleep(50);
  const snap = manager.getSessionSnapshot(id);
  if (snap.alive) manager.killSession(id);
  assert.ok(!snap.alive, 'session exits in time');
  return { id, out: plain(snap.buffer), exitCode: snap.exitCode, spawn: spawned[spawned.length - 1] };
}
const ENV_PROBE = (vars) => vars.map((v) => 'Write-Output ("' + v + '=[" + $env:' + v + ' + "]")').join('; ');
const value = (out, name) => (out.match(new RegExp(name + '=\\[([^\\]]*)\\]')) || [])[1];
const account = (cliId, name, extra) => ({ cliId, configDir: path.join(work, cliId + '-' + name), ...(extra ? { env: extra } : {}) });

const CLIS = [
  { cliId: 'codex', homeVar: 'CODEX_HOME', keys: ['OPENAI_API_KEY', 'CODEX_API_KEY'], version: 'codex --version', status: true },
  { cliId: 'claude', homeVar: 'CLAUDE_CONFIG_DIR', keys: ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN'], version: 'claude --version', status: true },
  { cliId: 'kimi', homeVar: 'KIMI_CODE_HOME', keys: ['KIMI_API_KEY', 'MOONSHOT_API_KEY'], version: 'kimi --version' },
  { cliId: 'grok', homeVar: 'GROK_HOME', keys: ['XAI_API_KEY'], version: 'grok --version' },
];

try {
  for (const cli of CLIS) {
    const a = account(cli.cliId, 'a');
    const b = account(cli.cliId, 'b');
    const probe = ENV_PROBE([cli.homeVar, ...cli.keys]);

    await test(cli.cliId + ': account session gets its own config dir, -NoProfile and no inherited API keys', async () => {
      const r = await run({ command: probe, account: a });
      assert.equal(r.spawn.args[0], '-NoProfile');
      assert.equal(value(r.out, cli.homeVar), a.configDir);
      for (const key of cli.keys) assert.equal(value(r.out, key), '', key + ' must not leak into the account session');
      assert.ok(fs.statSync(a.configDir).isDirectory(), 'config dir is created');
    });

    await test(cli.cliId + ': default session keeps the user profile and global keys', async () => {
      const r = await run({ command: probe });
      assert.ok(!r.spawn.args.includes('-NoProfile'));
      for (const key of cli.keys) assert.equal(value(r.out, key), FAKE[key]);
    });

    await test(cli.cliId + ': a key set in the account extra env is kept', async () => {
      const r = await run({ command: probe, account: account(cli.cliId, 'keyed', { [cli.keys[0]]: 'oneai-account-own-key' }) });
      assert.equal(value(r.out, cli.keys[0]), 'oneai-account-own-key');
      for (const key of cli.keys.slice(1)) assert.equal(value(r.out, key), '');
    });

    await test(cli.cliId + ': extra env cannot override the config dir variable in any letter case', async () => {
      const r = await run({ command: probe, account: account(cli.cliId, 'override', { [cli.homeVar.toLowerCase()]: 'C:\\elsewhere' }) });
      assert.equal(value(r.out, cli.homeVar), account(cli.cliId, 'override').configDir);
    });

    await test(cli.cliId + ': restarting a task keeps its account environment', async () => {
      const id = 'restart-' + cli.cliId;
      await run({ id, command: probe, account: b });
      const r = await run({ id, command: probe });
      assert.equal(r.spawn.args[0], '-NoProfile');
      assert.equal(value(r.out, cli.homeVar), b.configDir);
    });

    await test(cli.cliId + ': two accounts run side by side with separate config dirs', async () => {
      const slow = (acc) => ({ command: 'Start-Sleep -Milliseconds 800; ' + probe, account: acc });
      const [ra, rb] = await Promise.all([run(slow(a)), run(slow(b))]);
      assert.equal(value(ra.out, cli.homeVar), a.configDir);
      assert.equal(value(rb.out, cli.homeVar), b.configDir);
    });

    await test(cli.cliId + ': the dedicated launch branch also gets the account env and -NoProfile', async () => {
      // 只核对启动参数与环境，不真正启动交互式 CLI
      let captured;
      const fake = new PtyManager(async (file, args, options) => { captured = { file, args, env: options.env }; throw new Error('captured'); });
      const r = await fake.createSession({ id: 'dedicated', command: cli.cliId, account: a, cwd: process.cwd() });
      assert.equal(r.success, false);
      assert.equal(captured.args[0], '-NoProfile');
      assert.equal(captured.env[cli.homeVar], a.configDir);
      for (const key of cli.keys) assert.ok(!(key in captured.env), key + ' removed');
    });

    if (has(cli.cliId)) {
      await test(cli.cliId + ': the real CLI runs under an account environment', async () => {
        const r = await run({ command: cli.version, account: a }, 60000);
        assert.equal(r.exitCode, 0, r.out.slice(-400));
        assert.match(r.out, /\d+\.\d+/);
      });
      if (cli.status) {
        await test(cli.cliId + ': login status of an empty account dir is not logged in (real CLI)', async () => {
          const status = await checkAccountLogin(a);
          assert.deepEqual(status.loggedIn, false, JSON.stringify(status));
          if (cli.cliId === 'claude') assert.ok(fs.existsSync(path.join(a.configDir, '.claude.json')), 'Claude Code keeps its state inside the account dir');
        });
      }
    } else {
      skip(cli.cliId + ': real CLI checks', cli.cliId + ' not on PATH');
    }
    if (!cli.status) {
      await test(cli.cliId + ': credential file check follows the account dir', async () => {
        const c = account(cli.cliId, 'cred');
        assert.equal((await checkAccountLogin(c)).loggedIn, false);
        const file = cli.cliId === 'grok' ? path.join(c.configDir, 'auth.json') : path.join(c.configDir, 'credentials', 'kimi-code.json');
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, '');
        assert.equal((await checkAccountLogin(c)).loggedIn, false, 'an empty file is not a login');
        fs.writeFileSync(file, '{}');
        assert.equal((await checkAccountLogin(c)).loggedIn, true);
      });
    }
  }

  // 未传账号（null）表示默认账号；账号被删除后由界面拒绝启动（check-main 覆盖），这里只验证无效账号对象
  await test('invalid accounts are refused instead of falling back to the default account', async () => {
    for (const bad of [{ cliId: 'codex', configDir: '' }, { cliId: 'codex', configDir: 'relative/dir' }, { cliId: 'agy', configDir: path.join(work, 'agy') }, { cliId: 'claude', configDir: path.join(work, 'x'), env: { 'BAD-KEY': '1' } }]) {
      const r = await manager.createSession({ id: 'bad-' + (++seq), command: 'Write-Output hi', account: bad, cwd: process.cwd() });
      assert.equal(r.success, false, JSON.stringify(bad));
      assert.ok('error' in buildAccountEnv(bad));
    }
  });
} finally {
  await shutdownPtyWorker();
}

await test('default account credential files are untouched', async () => {
  assert.deepEqual(fingerprint(), before);
});
console.log(results.join('\n'));
const failed = results.filter((line) => line.startsWith('FAIL')).length;
console.log('\n' + results.filter((l) => l.startsWith('ok')).length + ' ok, ' + failed + ' failed, ' + results.filter((l) => l.startsWith('skip')).length + ' skipped');
process.exit(failed ? 1 : 0);
`);

const result = spawnSync(path.join(root, 'node_modules/electron/dist/electron.exe'), [path.join(dir, 'suite.mjs')], {
  cwd: root, windowsHide: true, env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, encoding: 'utf8', timeout: 300_000,
});
process.stdout.write((result.stdout || '').split('\n').filter((line) => !line.startsWith('[PTY]')).join('\n'));
process.stderr.write(result.stderr || '');
if (result.error) console.error(result.error.message);
process.exitCode = result.status ?? 1;
if (process.exitCode === 0) await fs.rm(dir, { recursive: true, force: true });
void os;

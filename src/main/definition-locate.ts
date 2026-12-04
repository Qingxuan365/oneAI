import { ipcMain } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { isPathInside, isSamePath } from './fs-utils';
import { findExportedDefinition, identifierAt, type DefinitionLocation } from '../shared/definition';
import { buildDefinitionRequest, splitLines, type DefinitionRequest, type DefinitionTarget } from '../shared/definitionRequest';

/**
 * 文件预览的跨文件「跳转到定义」：按渲染进程给出的导入路径找到目标文件，再在里面找定义。
 * 支持 TS / JS（相对路径、tsconfig / jsconfig 的 paths 与 baseUrl、index 文件、再导出）、
 * Python（相对导入、包与子模块）、Go（go.mod 内的包与同包文件）、Java（按 package 推出源码根、同包类）。
 * 只读任务目录内、不超过 1 MB 的文件；第三方依赖与标准库不在范围内。
 */
const MAX_FILE_BYTES = 1024 * 1024;
const MAX_GO_FILES = 300;
const MAX_FOLLOW_DEPTH = 3;

const TS_EXTS = ['.ts', '.tsx', '.d.ts', '.js', '.jsx', '.mts', '.cts', '.mjs', '.cjs', '.vue', '.svelte'];
const JS_TO_TS: Record<string, string[]> = { '.js': ['.ts', '.tsx'], '.jsx': ['.tsx'], '.mjs': ['.mts'], '.cjs': ['.cts'] };

interface Ctx {
  root: string;
  fromFile: string;
}

const isFile = async (p: string) => {
  try {
    return (await fs.promises.stat(p)).isFile();
  } catch {
    return false;
  }
};

/** 真实路径在任务目录内且是文件时返回真实路径 */
async function inside(ctx: Ctx, candidate: string): Promise<string | null> {
  try {
    const real = await fs.promises.realpath(candidate);
    if (!isPathInside(ctx.root, real) && !isSamePath(ctx.root, real)) return null;
    return (await isFile(real)) ? real : null;
  } catch {
    return null;
  }
}

async function readLines(file: string): Promise<string[] | null> {
  try {
    const { size } = await fs.promises.stat(file);
    if (size > MAX_FILE_BYTES) return null;
    return splitLines(await fs.promises.readFile(file, 'utf8'));
  } catch {
    return null;
  }
}

const target = (ctx: Ctx, file: string, loc: DefinitionLocation): DefinitionTarget => ({
  path: file, line: loc.line, start: loc.start, end: loc.end, sameFile: isSamePath(file, ctx.fromFile),
});
const fileStart = (ctx: Ctx, file: string): DefinitionTarget => target(ctx, file, { line: 0, start: 0, end: 0 });

/** 目录从下往上到任务目录为止 */
function* ancestors(ctx: Ctx, dir: string): Generator<string> {
  let current = dir;
  while (isPathInside(ctx.root, current) || isSamePath(ctx.root, current)) {
    yield current;
    const parent = path.dirname(current);
    if (parent === current) return;
    current = parent;
  }
}

async function firstInside(ctx: Ctx, candidates: string[]): Promise<string | null> {
  for (const candidate of candidates) {
    const found = await inside(ctx, candidate);
    if (found) return found;
  }
  return null;
}

/* ---------------- TS / JS ---------------- */

function tsProbeList(base: string): string[] {
  const ext = path.extname(base).toLowerCase();
  const list = [base];
  for (const replacement of JS_TO_TS[ext] ?? []) list.push(base.slice(0, -ext.length) + replacement);
  for (const e of TS_EXTS) list.push(base + e);
  for (const e of TS_EXTS) list.push(path.join(base, 'index' + e));
  return list;
}

/** 去掉 JSON 里的注释与尾随逗号（tsconfig 允许），字符串里的内容原样保留 */
function stripJsonComments(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      const end = /"(?:[^"\\]|\\.)*"/y;
      end.lastIndex = i;
      const m = end.exec(text);
      if (m) { out += m[0]; i += m[0].length - 1; continue; }
    }
    if (ch === '/' && text[i + 1] === '/') { while (i < text.length && text[i] !== '\n') i++; out += '\n'; continue; }
    if (ch === '/' && text[i + 1] === '*') { const close = text.indexOf('*/', i + 2); i = close < 0 ? text.length : close + 1; continue; }
    out += ch;
  }
  return out.replace(/,(\s*[}\]])/g, '$1');
}

interface TsPaths {
  dir: string;
  baseUrl?: string;
  paths?: Record<string, string[]>;
}

async function readTsConfig(ctx: Ctx, file: string, depth = 0): Promise<TsPaths | null> {
  const lines = await readLines(file);
  if (!lines) return null;
  let json: { extends?: unknown; compilerOptions?: { baseUrl?: unknown; paths?: unknown } };
  try {
    json = JSON.parse(stripJsonComments(lines.join('\n')));
  } catch {
    return null;
  }
  const dir = path.dirname(file);
  const options = json.compilerOptions ?? {};
  let result: TsPaths = { dir };
  // 只跟随一层相对路径的 extends，取被继承配置的 baseUrl / paths（它们的路径相对被继承文件）
  if (depth === 0 && typeof json.extends === 'string' && json.extends.startsWith('.')) {
    const parentFile = json.extends.endsWith('.json') ? json.extends : `${json.extends}.json`;
    const parentPath = await inside(ctx, path.resolve(dir, parentFile));
    const parent = parentPath ? await readTsConfig(ctx, parentPath, 1) : null;
    if (parent) result = parent;
  }
  if (typeof options.baseUrl === 'string') result = { ...result, dir, baseUrl: options.baseUrl };
  if (options.paths && typeof options.paths === 'object') {
    result = { ...result, paths: options.paths as Record<string, string[]> };
    if (typeof options.baseUrl !== 'string' && result.baseUrl === undefined) result.dir = dir;
  }
  return result;
}

async function nearestTsConfig(ctx: Ctx): Promise<TsPaths | null> {
  for (const dir of ancestors(ctx, path.dirname(ctx.fromFile))) {
    for (const name of ['tsconfig.json', 'jsconfig.json', 'tsconfig.app.json']) {
      const file = await inside(ctx, path.join(dir, name));
      if (!file) continue;
      const config = await readTsConfig(ctx, file);
      if (config?.paths || config?.baseUrl) return config;
    }
  }
  return null;
}

async function resolveTsModule(ctx: Ctx, fromFile: string, specifier: string): Promise<string | null> {
  if (specifier.startsWith('.') || path.isAbsolute(specifier)) {
    return firstInside(ctx, tsProbeList(path.resolve(path.dirname(fromFile), specifier)));
  }
  const config = await nearestTsConfig({ ...ctx, fromFile });
  if (!config) return null;
  const base = path.resolve(config.dir, config.baseUrl ?? '.');
  for (const [pattern, targets] of Object.entries(config.paths ?? {})) {
    if (!Array.isArray(targets)) continue;
    const star = pattern.indexOf('*');
    let rest: string | null = null;
    if (star < 0) rest = pattern === specifier ? '' : null;
    else if (specifier.startsWith(pattern.slice(0, star)) && specifier.endsWith(pattern.slice(star + 1))) {
      rest = specifier.slice(star, specifier.length - (pattern.length - star - 1));
    }
    if (rest === null) continue;
    for (const t of targets) {
      if (typeof t !== 'string') continue;
      const found = await firstInside(ctx, tsProbeList(path.resolve(base, t.replace('*', rest))));
      if (found) return found;
    }
  }
  return config.baseUrl !== undefined ? firstInside(ctx, tsProbeList(path.resolve(base, specifier))) : null;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** 目标文件里找不到定义时：跟随 export * from / export { a as b } from，以及「先导入再导出」的名字 */
async function followTsReexports(ctx: Ctx, file: string, lines: string[], name: string, depth: number): Promise<DefinitionTarget | null> {
  if (depth >= MAX_FOLLOW_DEPTH) return null;
  const text = lines.join('\n');
  for (const m of text.matchAll(/export\s*\{([^}]*)\}\s*from\s*['"]([^'"\n]+)['"]/g)) {
    for (const raw of m[1].split(',')) {
      const piece = raw.trim().replace(/^type\s+/, '');
      const as = /^([\w$]+)(?:\s+as\s+([\w$]+))?$/.exec(piece);
      if (!as || (as[2] ?? as[1]) !== name) continue;
      const next = await resolveTsModule(ctx, file, m[2]);
      if (next) return findInTsFile(ctx, next, as[1], depth + 1);
    }
  }
  if (name !== 'default') {
    for (const m of text.matchAll(/export\s*\*\s*from\s*['"]([^'"\n]+)['"]/g)) {
      const next = await resolveTsModule(ctx, file, m[1]);
      const found = next ? await findInTsFile(ctx, next, name, depth + 1) : null;
      if (found) return found;
    }
  }
  return followImportedName(ctx, file, lines, name, depth);
}

/** 名字在目标文件里只是导入进来的（如 Python 包的 __init__.py、TS 的桶文件），顺着它的导入继续找 */
async function followImportedName(ctx: Ctx, file: string, lines: string[], name: string, depth: number): Promise<DefinitionTarget | null> {
  if (name === 'default' || depth >= MAX_FOLLOW_DEPTH) return null;
  const re = new RegExp(`(^|[^\\w$])${escapeRe(name)}(?![\\w$])`);
  for (let line = 0; line < lines.length; line++) {
    if (!/\b(import|require)\b/.test(lines[line])) continue;
    const m = re.exec(lines[line]);
    if (!m) continue;
    const col = m.index + m[1].length;
    if (identifierAt(lines[line], col)?.name !== name) continue;
    const req = buildDefinitionRequest(lines, line, col, file);
    if (req?.scope === 'module') return locateFrom({ ...ctx }, file, req, depth + 1);
  }
  return null;
}

async function findInTsFile(ctx: Ctx, file: string, name: string | null, depth = 0): Promise<DefinitionTarget | null> {
  if (name === null) return fileStart(ctx, file);
  const lines = await readLines(file);
  if (!lines) return null;
  const loc = findExportedDefinition(lines, name === 'default' ? '' : name, file, name === 'default');
  if (loc) return target(ctx, file, loc);
  return followTsReexports(ctx, file, lines, name, depth);
}

/* ---------------- Python ---------------- */

async function pyRoots(ctx: Ctx, fromFile: string): Promise<string[]> {
  let top = path.dirname(fromFile);
  // 一直往上走到最外层带 __init__.py 的包，其上一级就是导入根
  for (const dir of ancestors(ctx, path.dirname(fromFile))) {
    if (!(await inside(ctx, path.join(dir, '__init__.py')))) break;
    top = path.dirname(dir);
  }
  return [...new Set([top, ctx.root, path.join(ctx.root, 'src'), path.dirname(fromFile)])];
}

async function resolvePyModule(ctx: Ctx, fromFile: string, specifier: string): Promise<string | null> {
  const dots = /^\.*/.exec(specifier)?.[0].length ?? 0;
  const parts = specifier.slice(dots).split('.').filter(Boolean);
  const probe = (base: string) => firstInside(ctx, parts.length
    ? [path.join(base, ...parts) + '.py', path.join(base, ...parts, '__init__.py'), path.join(base, ...parts) + '.pyi']
    : [path.join(base, '__init__.py')]);
  if (dots > 0) {
    let base = path.dirname(fromFile);
    for (let i = 1; i < dots; i++) base = path.dirname(base);
    return probe(base);
  }
  for (const root of await pyRoots(ctx, fromFile)) {
    const found = await probe(root);
    if (found) return found;
  }
  return null;
}

async function findInPyModule(ctx: Ctx, fromFile: string, specifier: string, name: string | null, depth: number): Promise<DefinitionTarget | null> {
  const file = await resolvePyModule(ctx, fromFile, specifier);
  if (file) {
    if (name === null) return fileStart(ctx, file);
    const lines = await readLines(file);
    const loc = lines && findExportedDefinition(lines, name, file);
    if (loc) return target(ctx, file, loc);
    const followed = lines && await followImportedName(ctx, file, lines, name, depth);
    if (followed) return followed;
  }
  // from pkg import submodule：名字本身是子模块
  if (name !== null) {
    const sub = await resolvePyModule(ctx, fromFile, specifier.endsWith('.') ? specifier + name : `${specifier}.${name}`);
    if (sub) return fileStart(ctx, sub);
  }
  return null;
}

/* ---------------- Go ---------------- */

async function goPackageDir(ctx: Ctx, fromFile: string, specifier: string): Promise<string | null> {
  for (const dir of ancestors(ctx, path.dirname(fromFile))) {
    const modFile = await inside(ctx, path.join(dir, 'go.mod'));
    if (!modFile) continue;
    const module = (await readLines(modFile))?.map((l) => /^\s*module\s+(\S+)/.exec(l)?.[1]).find(Boolean);
    if (!module) return null;
    if (specifier !== module && !specifier.startsWith(module + '/')) return null;
    return path.join(dir, ...specifier.slice(module.length).split('/').filter(Boolean));
  }
  return null;
}

async function goFiles(ctx: Ctx, dir: string, exclude?: string): Promise<string[]> {
  let names: string[];
  try {
    names = await fs.promises.readdir(dir);
  } catch {
    return [];
  }
  const files = names.filter((n) => n.endsWith('.go')).sort((a, b) => Number(a.endsWith('_test.go')) - Number(b.endsWith('_test.go')) || a.localeCompare(b));
  const out: string[] = [];
  for (const name of files.slice(0, MAX_GO_FILES)) {
    const file = await inside(ctx, path.join(dir, name));
    if (file && !(exclude && isSamePath(file, exclude))) out.push(file);
  }
  return out;
}

async function findInGoDir(ctx: Ctx, dir: string, name: string | null, exclude?: string): Promise<DefinitionTarget | null> {
  const files = await goFiles(ctx, dir, exclude);
  for (const file of files) {
    const lines = await readLines(file);
    if (!lines) continue;
    if (name === null) {
      const line = lines.findIndex((l) => /^\s*package\s+\w+/.test(l));
      const start = line >= 0 ? lines[line].indexOf('package') : 0;
      return target(ctx, file, { line: Math.max(line, 0), start, end: line >= 0 ? start + 'package'.length : 0 });
    }
    const loc = findExportedDefinition(lines, name, file);
    if (loc) return target(ctx, file, loc);
  }
  return null;
}

/* ---------------- Java ---------------- */

async function javaSourceRoot(fromFile: string): Promise<string | null> {
  const lines = await readLines(fromFile);
  const pkg = lines?.map((l) => /^\s*package\s+([\w.]+)\s*;/.exec(l)?.[1]).find(Boolean);
  let dir = path.dirname(fromFile);
  if (!pkg) return dir;
  for (const segment of pkg.split('.').reverse()) {
    if (path.basename(dir) !== segment) return null;
    dir = path.dirname(dir);
  }
  return dir;
}

async function findInJavaFile(ctx: Ctx, file: string, name: string, member?: string): Promise<DefinitionTarget | null> {
  const lines = await readLines(file);
  if (!lines) return null;
  const loc = findExportedDefinition(lines, member || name, file) ?? (member ? findExportedDefinition(lines, name, file) : null);
  return loc ? target(ctx, file, loc) : fileStart(ctx, file);
}

async function findJavaClass(ctx: Ctx, fromFile: string, fqn: string, member?: string): Promise<DefinitionTarget | null> {
  const root = await javaSourceRoot(fromFile);
  if (!root) return null;
  const segments = fqn.split('.');
  // a.b.Outer.Inner：先找 a/b/Outer/Inner.java，再找 a/b/Outer.java 里的 Inner
  for (let k = segments.length; k > 0; k--) {
    if (!/^[A-Z]/.test(segments[k - 1])) break;
    const file = await inside(ctx, path.join(root, ...segments.slice(0, k)) + '.java');
    if (file) return findInJavaFile(ctx, file, segments[segments.length - 1], member);
  }
  return null;
}

async function findJavaInPackage(ctx: Ctx, fromFile: string, name: string, member?: string): Promise<DefinitionTarget | null> {
  const same = await inside(ctx, path.join(path.dirname(fromFile), `${name}.java`));
  if (same && !isSamePath(same, fromFile)) return findInJavaFile(ctx, same, name, member);
  // import a.b.*; 通配导入
  const lines = await readLines(fromFile);
  for (const line of lines ?? []) {
    const m = /^\s*import\s+([\w.]+)\.\*\s*;/.exec(line);
    if (!m || /^(java|javax|jdk|sun|kotlin)\./.test(m[1])) continue;
    const found = await findJavaClass(ctx, fromFile, `${m[1]}.${name}`, member);
    if (found) return found;
  }
  return null;
}

/* ---------------- 调度 ---------------- */

async function locateFrom(ctx: Ctx, fromFile: string, req: DefinitionRequest, depth = 0): Promise<DefinitionTarget | null> {
  if (depth > MAX_FOLLOW_DEPTH) return null;
  const { language, scope, specifier, name, member } = req;
  if (language === 'ts') {
    if (scope !== 'module' || !specifier) return null;
    const file = await resolveTsModule(ctx, fromFile, specifier);
    return file ? findInTsFile(ctx, file, name, depth) : null;
  }
  if (language === 'py') {
    return scope === 'module' && specifier ? findInPyModule(ctx, fromFile, specifier, name, depth) : null;
  }
  if (language === 'go') {
    if (scope === 'package') return name ? findInGoDir(ctx, path.dirname(fromFile), name, fromFile) : null;
    const dir = specifier ? await goPackageDir(ctx, fromFile, specifier) : null;
    return dir ? findInGoDir(ctx, dir, name) : null;
  }
  if (!name) return null;
  if (scope === 'package') return findJavaInPackage(ctx, fromFile, name, member);
  return specifier ? findJavaClass(ctx, fromFile, specifier, member) : null;
}

const LANGUAGES = new Set(['ts', 'py', 'go', 'java']);

function validRequest(req: unknown): req is DefinitionRequest {
  if (!req || typeof req !== 'object') return false;
  const r = req as Record<string, unknown>;
  const shortString = (v: unknown) => typeof v === 'string' && v.length > 0 && v.length <= 512;
  return LANGUAGES.has(r.language as string)
    && (r.scope === 'module' || r.scope === 'package')
    && (r.specifier === undefined || shortString(r.specifier))
    && (r.name === null || shortString(r.name))
    && (r.member === undefined || shortString(r.member));
}

/** 在任务目录 cwd 内，从 fromFile 出发按请求找定义；找不到或越界时返回 null */
export async function locateDefinition(cwd: string, fromFile: string, req: unknown): Promise<DefinitionTarget | null> {
  if (typeof cwd !== 'string' || typeof fromFile !== 'string' || !validRequest(req)) return null;
  try {
    const root = await fs.promises.realpath(path.resolve(cwd));
    const ctx: Ctx = { root, fromFile: '' };
    const from = await inside(ctx, path.resolve(root, fromFile));
    if (!from) return null;
    ctx.fromFile = from;
    return await locateFrom(ctx, from, req);
  } catch {
    return null;
  }
}

export function setupDefinitionLocate() {
  ipcMain.handle('preview:locate-definition', (_event, cwd: unknown, fromFile: unknown, req: unknown) =>
    locateDefinition(cwd as string, fromFile as string, req));
}

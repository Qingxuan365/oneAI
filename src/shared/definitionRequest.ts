/**
 * 跨文件跳转定义：根据点击位置判断应该到哪个模块 / 包里找，生成交给主进程解析的请求。
 * 只做语法层面的判断（import 语句、包限定名），不读文件；路径解析与读取在主进程 definition-locate.ts。
 */
import { identifierAt } from './definition';

export type DefinitionLanguage = 'ts' | 'py' | 'go' | 'java';

export interface DefinitionRequest {
  language: DefinitionLanguage;
  /** module：按导入路径找文件；package：在当前文件所在目录里找（Go 同包、Java 同包的类） */
  scope: 'module' | 'package';
  /**
   * module 时的导入路径：TS 模块说明符（'./x'、'@/x'）、Python 模块（可带前导点）、
   * Go 导入路径、Java 全限定类名（'a.b.C'）
   */
  specifier?: string;
  /** 要找的名字；null 表示打开模块本身；TS 的 'default' 表示默认导出；Java 时是类名 */
  name: string | null;
  /** Java：类里的成员（`Bar.method` 的 method、静态导入的成员） */
  member?: string;
}

export interface DefinitionTarget {
  /** 目标文件的绝对路径 */
  path: string;
  /** 从 0 开始的行号与列范围 */
  line: number;
  start: number;
  end: number;
  /** 目标就在发起跳转的文件里 */
  sameFile: boolean;
}

const LANGUAGE_BY_EXT: Record<string, DefinitionLanguage> = {
  ts: 'ts', tsx: 'ts', mts: 'ts', cts: 'ts', js: 'ts', jsx: 'ts', mjs: 'ts', cjs: 'ts', vue: 'ts', svelte: 'ts',
  py: 'py', pyw: 'py', go: 'go', java: 'java',
};

export function definitionLanguageOf(filePath: string): DefinitionLanguage | null {
  const ext = filePath.split(/[\\/]/).pop()?.toLowerCase().split('.').pop() || '';
  return LANGUAGE_BY_EXT[ext] ?? null;
}

/** Go 预声明标识符：不在任何文件里，不发起同包查找 */
const GO_BUILTINS = new Set([
  'bool', 'byte', 'complex64', 'complex128', 'error', 'float32', 'float64', 'int', 'int8', 'int16', 'int32', 'int64', 'rune', 'string',
  'uint', 'uint8', 'uint16', 'uint32', 'uint64', 'uintptr', 'any', 'comparable', 'true', 'false', 'iota', 'nil', 'append', 'cap', 'clear',
  'close', 'complex', 'copy', 'delete', 'imag', 'len', 'make', 'max', 'min', 'new', 'panic', 'print', 'println', 'real', 'recover', '_',
]);
/** java.lang 里不用导入的常用类 */
const JAVA_LANG = new Set([
  'String', 'Object', 'Integer', 'Long', 'Double', 'Float', 'Boolean', 'Character', 'Byte', 'Short', 'Number', 'Math', 'System', 'Thread',
  'Exception', 'RuntimeException', 'Error', 'Throwable', 'StringBuilder', 'StringBuffer', 'Override', 'Deprecated', 'SuppressWarnings',
  'FunctionalInterface', 'Iterable', 'Comparable', 'Runnable', 'Void', 'Class', 'Enum', 'Record', 'CharSequence', 'AutoCloseable',
  'IllegalArgumentException', 'IllegalStateException', 'NullPointerException', 'UnsupportedOperationException', 'InterruptedException',
]);

interface ImportBinding {
  specifier: string;
  /** TS：'default' / '*' / 导出名；Python：from 导入的名字，null 表示整个模块；Java：类名；Go：null */
  imported: string | null;
  /** Java 静态导入的成员 */
  member?: string;
}

const NL = /\r?\n/;

/** TS / JS：import 语句（含多行）、require 与 import 的绑定 */
function tsImports(text: string): Map<string, ImportBinding> {
  const map = new Map<string, ImportBinding>();
  for (const m of text.matchAll(/^[ \t]*import\s+(?:type\s+)?([^;'"]*?)\s*from\s*['"]([^'"\n]+)['"]/gm)) {
    const [clause, specifier] = [m[1], m[2]];
    const brace = clause.indexOf('{');
    const head = (brace >= 0 ? clause.slice(0, brace) : clause).trim().replace(/,$/, '').trim();
    for (const part of head.split(',').map((p) => p.trim()).filter(Boolean)) {
      const ns = /^\*\s+as\s+([A-Za-z_$][\w$]*)$/.exec(part);
      if (ns) map.set(ns[1], { specifier, imported: '*' });
      else if (/^[A-Za-z_$][\w$]*$/.test(part)) map.set(part, { specifier, imported: 'default' });
    }
    if (brace >= 0) {
      const inner = clause.slice(brace + 1, clause.lastIndexOf('}') > brace ? clause.lastIndexOf('}') : undefined);
      for (const raw of inner.split(',')) {
        const piece = raw.trim().replace(/^type\s+/, '');
        const as = /^([A-Za-z_$][\w$]*)\s+as\s+([A-Za-z_$][\w$]*)$/.exec(piece);
        if (as) map.set(as[2], { specifier, imported: as[1] });
        else if (/^[A-Za-z_$][\w$]*$/.test(piece)) map.set(piece, { specifier, imported: piece });
      }
    }
  }
  for (const m of text.matchAll(/\b(?:const|let|var)\s+([A-Za-z_$][\w$]*|\{[^}]*\})\s*=\s*require\(\s*['"]([^'"\n]+)['"]\s*\)/g)) {
    const [binding, specifier] = [m[1], m[2]];
    if (!binding.startsWith('{')) { map.set(binding, { specifier, imported: 'default' }); continue; }
    for (const raw of binding.slice(1, -1).split(',')) {
      const piece = raw.trim();
      const rename = /^([A-Za-z_$][\w$]*)\s*:\s*([A-Za-z_$][\w$]*)$/.exec(piece);
      if (rename) map.set(rename[2], { specifier, imported: rename[1] });
      else if (/^[A-Za-z_$][\w$]*$/.test(piece)) map.set(piece, { specifier, imported: piece });
    }
  }
  return map;
}

/** Python：from M import a as b（含括号多行）、import a.b as c、import a.b */
function pyImports(lines: string[]): { bindings: Map<string, ImportBinding>; modules: Set<string> } {
  const bindings = new Map<string, ImportBinding>();
  const modules = new Set<string>();
  for (let i = 0; i < lines.length; i++) {
    const from = /^\s*from\s+(\.*[\w.]*)\s+import\s+(.*)$/.exec(lines[i]);
    if (from) {
      let names = from[2];
      if (names.trim().startsWith('(') && !names.includes(')')) {
        while (++i < lines.length) { names += ' ' + lines[i]; if (lines[i].includes(')')) break; }
      }
      for (const raw of names.replace(/[()]/g, '').replace(/#.*$/, '').split(',')) {
        const piece = raw.trim();
        const as = /^([A-Za-z_]\w*)\s+as\s+([A-Za-z_]\w*)$/.exec(piece);
        if (as) bindings.set(as[2], { specifier: from[1], imported: as[1] });
        else if (/^[A-Za-z_]\w*$/.test(piece)) bindings.set(piece, { specifier: from[1], imported: piece });
      }
      continue;
    }
    const imp = /^\s*import\s+(.*)$/.exec(lines[i]);
    if (!imp) continue;
    for (const raw of imp[1].replace(/#.*$/, '').split(',')) {
      const piece = raw.trim();
      const as = /^([\w.]+)\s+as\s+([A-Za-z_]\w*)$/.exec(piece);
      if (as) bindings.set(as[2], { specifier: as[1], imported: null });
      else if (/^[A-Za-z_][\w.]*$/.test(piece)) {
        modules.add(piece);
        const top = piece.split('.')[0];
        if (!bindings.has(top)) bindings.set(top, { specifier: top, imported: null });
      }
    }
  }
  return { bindings, modules };
}

/** Go：单行与分组 import，本地名是别名或路径最后一段（/v2 这类版本后缀取前一段） */
function goImports(lines: string[]): Map<string, ImportBinding> {
  const map = new Map<string, ImportBinding>();
  let block = false;
  for (const line of lines) {
    if (/^\s*import\s*\(\s*$/.test(line)) { block = true; continue; }
    if (block && /^\s*\)/.test(line)) { block = false; continue; }
    const m = (block ? /^\s*([A-Za-z_]\w*|\.)?\s*"([^"]+)"/ : /^\s*import\s+([A-Za-z_]\w*|\.)?\s*"([^"]+)"/).exec(line);
    if (!m) continue;
    const [alias, specifier] = [m[1], m[2]];
    if (alias === '_' || alias === '.') continue;
    const segments = specifier.split('/');
    const last = segments[segments.length - 1];
    const local = alias || (/^v\d+$/.test(last) && segments.length > 1 ? segments[segments.length - 2] : last).replace(/[^\w]/g, '_');
    map.set(local, { specifier, imported: null });
  }
  return map;
}

/** Java：import a.b.C; / import static a.b.C.m; */
function javaImports(lines: string[]): Map<string, ImportBinding> {
  const map = new Map<string, ImportBinding>();
  for (const line of lines) {
    const st = /^\s*import\s+static\s+([\w.]+)\.([A-Za-z_]\w*)\s*;/.exec(line);
    if (st) {
      const cls = st[1].split('.').pop() as string;
      map.set(st[2], { specifier: st[1], imported: cls, member: st[2] });
      continue;
    }
    const m = /^\s*import\s+([\w.]+)\.([A-Z]\w*)\s*;/.exec(line);
    if (m) map.set(m[2], { specifier: `${m[1]}.${m[2]}`, imported: m[2] });
  }
  return map;
}

/** Go 标准库（导入路径首段不含点）与 Java / Kotlin 平台包不在项目里 */
const isExternalGo = (specifier: string) => !specifier.split('/')[0].includes('.');
const isPlatformJava = (specifier: string) => /^(java|javax|jdk|sun|kotlin)\./.test(specifier);

const joinPy = (specifier: string, name: string) => (specifier.endsWith('.') ? specifier + name : `${specifier}.${name}`);

/**
 * 点击位置是否指向别的文件里的定义，是的话返回查找请求。
 * scope 为 module 的请求（导入的名字）应优先于当前文件内的结果；package 请求只在当前文件找不到时使用。
 */
export function buildDefinitionRequest(lines: string[], line: number, col: number, filePath: string): DefinitionRequest | null {
  const language = definitionLanguageOf(filePath);
  const text = lines[line];
  if (!language || text === undefined || text.length > 2000) return null;
  const word = identifierAt(text, col);
  if (!word) return null;
  const chainMatch = /((?:[A-Za-z_$][\w$]*\s*\.\s*)+)$/.exec(text.slice(0, word.start));
  const chain = chainMatch ? chainMatch[1].replace(/\s+/g, '').replace(/\.$/, '') : '';
  const parts = chain ? chain.split('.') : [];
  if (parts[0] === 'this' || parts[0] === 'self' || parts[0] === 'cls') return null;
  if (chain && /\.\.\.$/.test(text.slice(0, word.start).trimEnd())) return null;

  if (language === 'ts') {
    const imports = tsImports(lines.join('\n'));
    if (parts.length === 1) {
      const binding = imports.get(parts[0]);
      // 命名空间导入 ns.foo，或默认导入的对象 utils.foo：到被导入的模块里找 foo
      return binding ? { language, scope: 'module', specifier: binding.specifier, name: word.name } : null;
    }
    if (parts.length > 1) return null;
    const binding = imports.get(word.name);
    if (!binding) return null;
    return { language, scope: 'module', specifier: binding.specifier, name: binding.imported === '*' ? null : binding.imported };
  }

  if (language === 'py') {
    const { bindings, modules } = pyImports(lines);
    if (parts.length > 0) {
      if (modules.has(chain)) return { language, scope: 'module', specifier: chain, name: word.name };
      const head = bindings.get(parts[0]);
      if (!head) return null;
      // import a.b as m → m.x；from pkg import mod → mod.x（mod 可能是子模块）
      const base = head.imported === null ? head.specifier : joinPy(head.specifier, head.imported);
      const specifier = [base, ...parts.slice(1)].join('.');
      return { language, scope: 'module', specifier, name: word.name };
    }
    const binding = bindings.get(word.name);
    if (!binding) return null;
    return { language, scope: 'module', specifier: binding.specifier, name: binding.imported };
  }

  if (language === 'go') {
    const imports = goImports(lines);
    if (parts.length === 1) {
      const binding = imports.get(parts[0]);
      if (!binding || isExternalGo(binding.specifier)) return null;
      return { language, scope: 'module', specifier: binding.specifier, name: word.name };
    }
    if (parts.length > 1) return null;
    const binding = imports.get(word.name);
    if (binding) return isExternalGo(binding.specifier) ? null : { language, scope: 'module', specifier: binding.specifier, name: null };
    return GO_BUILTINS.has(word.name) ? null : { language, scope: 'package', name: word.name };
  }

  // Java
  const imports = javaImports(lines);
  if (parts.length > 0) {
    const cls = parts[parts.length - 1];
    if (!/^[A-Z]/.test(cls)) return null;
    const binding = imports.get(cls);
    if (binding) return isPlatformJava(binding.specifier) ? null : { language, scope: 'module', specifier: binding.specifier, name: cls, member: word.name };
    if (parts.length > 1 || JAVA_LANG.has(cls)) return null;
    return { language, scope: 'package', name: cls, member: word.name };
  }
  const binding = imports.get(word.name);
  if (binding) {
    if (isPlatformJava(binding.specifier)) return null;
    return binding.member
      ? { language, scope: 'module', specifier: binding.specifier, name: binding.imported, member: binding.member }
      : { language, scope: 'module', specifier: binding.specifier, name: word.name };
  }
  if (!/^[A-Z]/.test(word.name) || JAVA_LANG.has(word.name)) return null;
  return { language, scope: 'package', name: word.name };
}

/** 主进程按行读取文件内容时共用的换行拆分 */
export const splitLines = (content: string) => content.split(NL);

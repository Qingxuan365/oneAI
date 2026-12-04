/**
 * 文件预览里 Ctrl+单击跳转到定义：只在当前文件内按常见写法查找，不依赖语言服务。
 * 覆盖函数 / 类 / 接口 / 类型、变量与解构、函数参数、import 绑定、方法与 C 系函数签名；
 * 有多个同名定义时按缩进估算作用域，优先选点击位置之前最近的一个，没有再选之后的。
 */

export interface DefinitionLocation {
  /** 从 0 开始的行号 */
  line: number;
  start: number;
  end: number;
}

const ID = '[A-Za-z_$][\\w$]*';
const ID_RE = /[A-Za-z_$][\w$]*/g;
const MAX_SIGNATURE_LINES = 20;
const MAX_LINE_CHARS = 2000;

const CODE_EXTS = new Set([
  'js', 'jsx', 'mjs', 'cjs', 'ts', 'tsx', 'mts', 'cts', 'vue', 'svelte',
  'py', 'pyw', 'java', 'kt', 'kts', 'scala', 'swift', 'c', 'h', 'cpp', 'cc', 'cxx', 'hpp', 'hh', 'hxx', 'cs',
  'go', 'rs', 'rb', 'php', 'lua', 'dart', 'sh', 'bash', 'zsh', 'ps1', 'psm1',
]);

/** 是否为支持跳转定义的代码文件 */
export function supportsDefinitionJump(filePath: string): boolean {
  const name = filePath.split(/[\\/]/).pop()?.toLowerCase() || '';
  return CODE_EXTS.has(name.split('.').pop() || '');
}

/** 不是标识符或不该当作定义名的词 */
const KEYWORDS = new Set([
  'if', 'else', 'for', 'while', 'do', 'switch', 'case', 'default', 'break', 'continue', 'return', 'throw', 'try', 'catch', 'finally',
  'new', 'delete', 'typeof', 'instanceof', 'void', 'in', 'of', 'await', 'yield', 'async', 'function', 'class', 'const', 'let', 'var',
  'import', 'export', 'from', 'as', 'extends', 'implements', 'super', 'this', 'self', 'null', 'undefined', 'true', 'false', 'None',
  'True', 'False', 'def', 'lambda', 'pass', 'with', 'elif', 'except', 'raise', 'not', 'and', 'or', 'is', 'sizeof', 'echo', 'print',
  'public', 'private', 'protected', 'static', 'readonly', 'abstract', 'override', 'final', 'struct', 'enum', 'interface', 'type',
  'fn', 'func', 'fun', 'let', 'mut', 'impl', 'use', 'package', 'go', 'defer', 'select', 'using', 'namespace', 'then', 'end', 'local',
]);
/** 出现在签名前面时说明这一行是调用或表达式，不是函数定义 */
const CALL_PREFIXES = new Set(['return', 'new', 'await', 'throw', 'else', 'yield', 'typeof', 'delete', 'case', 'echo', 'print', 'not', 'and', 'or', 'in', 'of', 'do']);
const PARAM_MODIFIERS = new Set(['public', 'private', 'protected', 'readonly', 'override', 'final', 'const', 'mut', 'ref', 'out', 'in', 'params', 'var', 'val', 'let']);

interface Candidate extends DefinitionLocation {
  /** 参数等只在函数体内可见：作用域缩进比所在行更深 */
  bodyScope: boolean;
  /** import 绑定对整个文件可见，不按缩进判断 */
  fileScope?: boolean;
  /** 来自 import 语句的绑定（跨文件查找导出时排除） */
  imported?: boolean;
}

const indentOf = (text: string) => text.length - text.trimStart().length;
const isCommentLine = (trimmed: string) => /^(\/\/|\/\*|\*|#(?!define\b)|--|<!--)/.test(trimmed);

function pushIds(out: Candidate[], line: number, from: number, segment: string, bodyScope = false) {
  for (const m of segment.matchAll(ID_RE)) {
    if (KEYWORDS.has(m[0])) continue;
    out.push({ line, start: from + m.index, end: from + m.index + m[0].length, bodyScope });
  }
}

/** 解构或 import 花括号里的绑定名：`a`、`b: c` 里的 c、`d as e` 里的 e、`...rest` */
function pushBindings(out: Candidate[], line: number, from: number, segment: string, bodyScope = false) {
  let offset = 0;
  for (const raw of segment.split(',')) {
    const piece = raw.replace(/=.*$/s, '');
    const asMatch = /\bas\s+([A-Za-z_$][\w$]*)/.exec(piece);
    const colon = piece.indexOf(':');
    let target: { text: string; at: number } | null = null;
    if (asMatch) target = { text: asMatch[1], at: asMatch.index + asMatch[0].length - asMatch[1].length };
    else {
      const tail = colon >= 0 ? piece.slice(colon + 1) : piece;
      const m = /[A-Za-z_$][\w$]*/.exec(tail.replace(/^\s*type\s+(?=[A-Za-z_$])/, (s) => ' '.repeat(s.length)));
      if (m) target = { text: m[0], at: (colon >= 0 ? colon + 1 : 0) + m.index };
    }
    if (target && !KEYWORDS.has(target.text) && !/[{[]/.test(piece.slice(colon + 1))) {
      out.push({ line, start: from + offset + target.at, end: from + offset + target.at + target.text.length, bodyScope });
    }
    offset += raw.length + 1;
  }
}

/** 参数列表（不含括号）里每个参数的名字 */
function pushParams(out: Candidate[], line: number, from: number, list: string, goStyle: boolean) {
  let depth = 0;
  let pieceStart = 0;
  const flush = (end: number) => {
    const piece = list.slice(pieceStart, end);
    const destructure = /^\s*[{[]/.exec(piece);
    if (destructure) {
      const close = piece.lastIndexOf(piece.trimStart()[0] === '{' ? '}' : ']');
      const inner = piece.slice(destructure[0].length, close > 0 ? close : piece.length);
      pushBindings(out, line, from + pieceStart + destructure[0].length, inner, true);
      return;
    }
    const head = piece.replace(/[=:].*$/s, '');
    const ids = [...head.matchAll(ID_RE)].filter((m) => !PARAM_MODIFIERS.has(m[0]) && m[0] !== 'self' && m[0] !== 'this');
    const hasType = /:/.test(piece) || /=/.test(piece);
    const pick = ids.length === 0 ? undefined : (hasType || goStyle ? ids[0] : ids[ids.length - 1]);
    if (pick && !KEYWORDS.has(pick[0])) out.push({ line, start: from + pieceStart + pick.index, end: from + pieceStart + pick.index + pick[0].length, bodyScope: true });
  };
  for (let i = 0; i < list.length; i++) {
    const ch = list[i];
    if (ch === '(' || ch === '[' || ch === '{' || ch === '<') depth++;
    else if (ch === ')' || ch === ']' || ch === '}' || (ch === '>' && list[i - 1] !== '=')) depth = Math.max(0, depth - 1);
    else if (ch === ',' && depth === 0) { flush(i); pieceStart = i + 1; }
  }
  flush(list.length);
}

/** 从 (line, col) 处的 `(` 开始取出参数列表，签名可以跨多行 */
function collectParams(out: Candidate[], lines: string[], line: number, openCol: number, goStyle: boolean) {
  let depth = 0;
  for (let ln = line; ln < Math.min(lines.length, line + MAX_SIGNATURE_LINES); ln++) {
    const text = lines[ln];
    const startCol = ln === line ? openCol : 0;
    let segStart = ln === line ? openCol + 1 : 0;
    for (let i = startCol; i < text.length; i++) {
      const ch = text[i];
      if (ch === '(') { depth++; continue; }
      if (ch === ')') {
        depth--;
        if (depth === 0) { pushParams(out, ln, segStart, text.slice(segStart, i), goStyle); return; }
      }
    }
    if (depth <= 0) return;
    pushParams(out, ln, segStart, text.slice(segStart), goStyle);
    segStart = 0;
  }
}

const DECL_RE = new RegExp(`\\b(?:function\\*?|class|interface|type|enum|struct|trait|union|def|fn|func|fun|sub|object|record|typedef\\s+struct|#define|alias)\\s+(${ID})`, 'g');
const GO_METHOD_RE = new RegExp(`\\bfunc\\s*\\([^)]*\\)\\s*(${ID})`, 'g');
const VAR_RE = new RegExp(`\\b(?:const|let|var|val|my|our|local|static|auto)\\s+(?:mut\\s+)?(${ID})`, 'g');
const DESTRUCTURE_RE = /\b(?:const|let|var|val)\s*([{[])/g;
const GO_SHORT_RE = new RegExp(`(?:^|[\\s(;])(${ID}(?:\\s*,\\s*${ID})*)\\s*:=`, 'g');
const ARROW_PARAMS_RE = /\(([^()]*(?:\([^()]*\)[^()]*)*)\)\s*(?::[^=()]+)?=>/g;
const ARROW_SINGLE_RE = new RegExp(`(?:^|[^\\w$.])(${ID})\\s*=>`, 'g');
const CATCH_RE = new RegExp(`\\bcatch\\s*\\(\\s*(${ID})`, 'g');
const PY_FOR_RE = new RegExp(`\\bfor\\s+(${ID}(?:\\s*,\\s*${ID})*)\\s+in\\b`, 'g');
const AS_RE = new RegExp(`\\b(?:as|except\\s+[\\w.]+\\s+as)\\s+(${ID})\\s*[:,)]?\\s*$`);
const LAMBDA_RE = /\blambda\s+([^:]*):/g;
const ASSIGN_RE = new RegExp(`^\\s*(\\$?${ID}(?:\\s*,\\s*\\$?${ID})*)\\s*(?::\\s*[^=]+)?=(?!=)`);
const METHOD_RE = new RegExp(`^(\\s*(?:(?:public|private|protected|internal|static|async|readonly|override|abstract|virtual|final|get|set|export|default|inline|extern|synchronized|unsafe|pub(?:\\([^)]*\\))?)\\s+)*\\*?)(${ID})\\s*(?:<[^()]*>)?\\s*\\(`);
/** C 系带类型的变量声明：`int n = 1;`、`List<String> items;`、`for (auto& x : xs)`；第一组是类型的首词 */
const C_VAR_RE = new RegExp(`(?:^\\s*|[;(]\\s*)(?:(?:public|private|protected|internal|final|const|static|volatile|unsigned|signed|readonly)\\s+)*([A-Za-z_][\\w.:]*)(?:<[^;=()]*>)?(?:\\[\\])*\\s*[*&]*\\s+[*&]?(${ID})\\s*(?=[=;:,)\\[])`, 'g');
const C_TYPE_WORDS = new Set(['var', 'auto', 'const', 'struct', 'enum']);
const C_FUNC_RE = new RegExp(`^(\\s*(?:[\\w$<>\\[\\],.?*&:]+\\s+)+[*&]?)(${ID})\\s*\\(`);

function findCandidates(lines: string[], name: string, family: Family): Candidate[] {
  const out: Candidate[] = [];
  const own = (line: number, text: string, re: RegExp, bodyScope = false) => {
    for (const m of text.matchAll(re)) {
      pushIds(out, line, m.index + m[0].lastIndexOf(m[1]), m[1], bodyScope);
    }
  };
  let importBlock = false;
  let goBlock = false;
  for (let line = 0; line < lines.length; line++) {
    const text = lines[line];
    // Go 的分组声明 const ( … ) / var ( … ) / type ( … )：块内每行开头的名字都是包级定义
    if (family === 'go') {
      if (goBlock && /^\s*\)/.test(text)) { goBlock = false; continue; }
      if (/^\s*(?:const|var|type)\s*\(\s*$/.test(text)) { goBlock = true; continue; }
      if (goBlock) {
        const m = /^\s*([A-Za-z_]\w*(?:\s*,\s*[A-Za-z_]\w*)*)/.exec(text);
        if (m && text.includes(name)) {
          const mark = out.length;
          pushIds(out, line, m[0].length - m[1].length, m[1]);
          for (let i = mark; i < out.length; i++) out[i].fileScope = true;
        }
        continue;
      }
    }
    if (text.length > MAX_LINE_CHARS || !text.includes(name)) {
      // 多行 import 里的名字所在行一定包含它，不含时只需要维护 import 块状态
      if (importBlock && /}/.test(text)) importBlock = false;
      if (/^\s*import\s*(?:type\s*)?\{[^}]*$/.test(text)) importBlock = true;
      continue;
    }
    const trimmed = text.trimStart();
    if (isCommentLine(trimmed)) continue;

    // import：JS / TS 的默认、命名、命名空间与多行导入，Python 的 import / from ... import；导入的名字对整个文件可见
    const mark = out.length;
    const fileScoped = () => { for (let i = mark; i < out.length; i++) { out[i].fileScope = true; out[i].imported = true; } };
    if (importBlock) {
      const close = text.indexOf('}');
      pushBindings(out, line, 0, close >= 0 ? text.slice(0, close) : text);
      if (close >= 0) importBlock = false;
      fileScoped();
      continue;
    }
    const jsImport = /^(\s*import\s+(?:type\s+)?)(.*?)(\s+from\s+.*)?$/.exec(text);
    if (jsImport && !/^\s*import\s*\(/.test(text)) {
      const clause = jsImport[2];
      const base = jsImport[1].length;
      const brace = clause.indexOf('{');
      const head = brace >= 0 ? clause.slice(0, brace) : clause;
      const def = /^\s*([A-Za-z_$][\w$]*)\s*(?:,|$)/.exec(head);
      if (def && def[1] !== 'type' && (jsImport[3] || brace >= 0 || family !== 'py')) out.push({ line, start: base + def.index + def[0].indexOf(def[1]), end: base + def.index + def[0].indexOf(def[1]) + def[1].length, bodyScope: false });
      const ns = /\*\s+as\s+([A-Za-z_$][\w$]*)/.exec(head);
      if (ns) out.push({ line, start: base + ns.index + ns[0].length - ns[1].length, end: base + ns.index + ns[0].length, bodyScope: false });
      if (brace >= 0) {
        const close = clause.indexOf('}', brace);
        pushBindings(out, line, base + brace + 1, clause.slice(brace + 1, close >= 0 ? close : undefined));
        if (close < 0) importBlock = true;
      }
      if (family === 'py' && !jsImport[3]) {
        // Python：import a.b as c / import os, sys
        for (const part of clause.split(',')) {
          const asM = /\bas\s+([A-Za-z_]\w*)/.exec(part);
          const at = text.indexOf(part, base);
          if (asM) out.push({ line, start: at + asM.index + asM[0].length - asM[1].length, end: at + asM.index + asM[0].length, bodyScope: false });
          else { const m = /^\s*([A-Za-z_]\w*)/.exec(part); if (m) out.push({ line, start: at + m.index + m[0].length - m[1].length, end: at + m.index + m[0].length, bodyScope: false }); }
        }
      }
      fileScoped();
      continue;
    }
    const pyFrom = /^(\s*from\s+[\w.]+\s+import\s+\(?)(.*?)\)?\s*$/.exec(text);
    if (pyFrom) { pushBindings(out, line, pyFrom[1].length, pyFrom[2]); fileScoped(); continue; }

    // 函数 / 类 / 类型等声明，以及它们的参数
    for (const re of family === 'go' ? [DECL_RE, GO_METHOD_RE] : [DECL_RE]) {
      for (const m of text.matchAll(re)) {
        const at = m.index + m[0].length - m[1].length;
        out.push({ line, start: at, end: at + m[1].length, bodyScope: false });
        const paren = text.indexOf('(', at + m[1].length);
        if (paren >= 0 && /^\s*(?:<[^()]*>)?\s*$/.test(text.slice(at + m[1].length, paren))) collectParams(out, lines, line, paren, family === 'go');
      }
    }
    // 方法与 C 系函数签名：名字后面跟参数列表，并以 { 结尾（或带类型前缀且不以分号结尾）
    const jsMethod = METHOD_RE.exec(text);
    const method = jsMethod ?? (family === 'c' ? C_FUNC_RE.exec(text) : null);
    if (method && !KEYWORDS.has(method[2]) && !/\b(?:function|def|fn|func|fun|class)\s*$/.test(method[1])) {
      const prefixes = method[1].trim().split(/\s+/).filter(Boolean);
      const looksLikeDefinition = jsMethod
        ? /\)\s*(?::[^{;=]*)?\{\s*$/.test(text.slice(method[0].length))
        : !prefixes.some((p) => CALL_PREFIXES.has(p)) && !/;\s*$/.test(text);
      if (looksLikeDefinition) {
        const at = method[1].length;
        out.push({ line, start: at, end: at + method[2].length, bodyScope: false });
        collectParams(out, lines, line, method[0].length - 1, family === 'go');
      }
    }
    // 变量、解构、Go 短声明、箭头函数 / lambda 参数、catch、Python for 与 as
    own(line, text, VAR_RE);
    for (const m of text.matchAll(DESTRUCTURE_RE)) {
      const open = m.index + m[0].length - 1;
      const close = text.indexOf(m[1] === '{' ? '}' : ']', open);
      if (close > open) pushBindings(out, line, open + 1, text.slice(open + 1, close));
    }
    if (family === 'go') own(line, text, GO_SHORT_RE);
    if (family === 'c') {
      for (const m of text.matchAll(C_VAR_RE)) {
        if (CALL_PREFIXES.has(m[1]) || KEYWORDS.has(m[1]) && !C_TYPE_WORDS.has(m[1])) continue;
        const at = m.index + m[0].lastIndexOf(m[2]);
        out.push({ line, start: at, end: at + m[2].length, bodyScope: false });
      }
    }
    for (const m of text.matchAll(ARROW_PARAMS_RE)) {
      const open = m.index;
      if (!/\b(?:if|for|while|switch|catch)\s*$/.test(text.slice(0, open))) pushParams(out, line, open + 1, m[1], false);
    }
    own(line, text, ARROW_SINGLE_RE, true);
    own(line, text, CATCH_RE, true);
    if (family === 'py') {
      own(line, text, PY_FOR_RE);
      own(line, text, LAMBDA_RE, true);
      const asM = AS_RE.exec(text);
      if (asM) { const at = asM.index + asM[0].indexOf(asM[1]); out.push({ line, start: at, end: at + asM[1].length, bodyScope: false }); }
    }
    if (family !== 'other') {
      const assign = ASSIGN_RE.exec(text);
      if (assign) pushIds(out, line, assign[0].indexOf(assign[1]), assign[1]);
    }
  }
  // 同一位置可能被多条规则命中，去重后只保留名字完全相同的
  const seen = new Set<string>();
  return out.filter((c) => {
    const key = `${c.line}:${c.start}`;
    if (seen.has(key) || lines[c.line].slice(c.start, c.end) !== name) return false;
    seen.add(key);
    return true;
  }).sort((a, b) => a.line - b.line || a.start - b.start);
}

/**
 * 候选定义到点击位置之间作用域没有结束，候选才可见。
 * 花括号语言只认缩进更浅的 `}` 为块结束（顶格的多行字符串不算）；Python 等缩进语言认任何缩进更浅的代码行。
 */
function visibleFrom(lines: string[], cand: Candidate, clickLine: number, family: Family): boolean {
  const base = indentOf(lines[cand.line]) + (cand.bodyScope ? 1 : 0);
  if (base === 0 || cand.fileScope) return true;
  const [from, to] = cand.line < clickLine ? [cand.line + 1, clickLine] : [clickLine, cand.line];
  for (let ln = from; ln < to; ln++) {
    const trimmed = lines[ln].trim();
    if (!trimmed || trimmed === '{' || isCommentLine(trimmed)) continue;
    // 签名换行时的参数行与收尾的 `) {` 仍属于签名本身
    if (cand.bodyScope && ln > cand.line && ln <= cand.line + MAX_SIGNATURE_LINES && /^\)/.test(trimmed)) continue;
    if (family !== 'py' && !/^[}\]]|^end\b/.test(trimmed)) continue;
    if (indentOf(lines[ln]) < base) return false;
  }
  if (cand.line > clickLine && indentOf(lines[clickLine]) < base) return false;
  return true;
}

type Family = 'go' | 'py' | 'c' | 'other';

function familyOf(filePath: string): Family {
  const ext = filePath.split('.').pop()?.toLowerCase() || '';
  if (ext === 'go') return 'go';
  if (['java', 'c', 'h', 'cpp', 'cc', 'cxx', 'hpp', 'hh', 'hxx', 'cs', 'dart'].includes(ext)) return 'c';
  if (['py', 'pyw', 'rb', 'lua', 'sh', 'bash', 'zsh', 'ps1', 'psm1'].includes(ext)) return 'py';
  return 'other';
}

/** 点击位置所在的标识符；没有或是关键字时返回 null */
export function identifierAt(text: string, col: number): { name: string; start: number; end: number } | null {
  const isId = (ch: string | undefined) => Boolean(ch && /[\w$]/.test(ch));
  let start = col;
  let end = col;
  if (!isId(text[col]) && isId(text[col - 1])) { start = col - 1; end = col - 1; }
  if (!isId(text[start])) return null;
  while (start > 0 && isId(text[start - 1])) start--;
  while (end < text.length && isId(text[end])) end++;
  const name = text.slice(start, end);
  if (!/^[A-Za-z_$][\w$]*$/.test(name) || KEYWORDS.has(name)) return null;
  return { name, start, end };
}

/**
 * 查找 lines[line] 第 col 列处标识符的定义。
 * 点在定义自身上、`obj.name` 这类成员访问（this. / self. 除外）或找不到时返回 null。
 */
export function findDefinition(lines: string[], line: number, col: number, filePath = ''): DefinitionLocation | null {
  const text = lines[line];
  if (text === undefined || text.length > MAX_LINE_CHARS) return null;
  const word = identifierAt(text, col);
  if (!word) return null;
  const before = text.slice(0, word.start);
  if (/\.\s*$/.test(before) && !/(?:^|[^\w$.])(?:this|self|cls)\s*\.\s*$/.test(before) && !/\.\.\.\s*$/.test(before)) return null;
  const family = familyOf(filePath);
  const candidates = findCandidates(lines, word.name, family);
  if (candidates.some((c) => c.line === line && c.start === word.start)) return null;
  const visible = candidates.filter((c) => visibleFrom(lines, c, line, family));
  const preceding = visible.filter((c) => c.line < line || (c.line === line && c.start < word.start));
  const pick = preceding[preceding.length - 1] ?? visible.find((c) => c.line > line || (c.line === line && c.start > word.start));
  return pick ? { line: pick.line, start: pick.start, end: pick.end } : null;
}

/** 在当前文件内找到的定义是不是 import 语句里的绑定（这时应再到被导入的文件里找） */
export function isImportBinding(lines: string[], location: DefinitionLocation, filePath = ''): boolean {
  const name = lines[location.line]?.slice(location.start, location.end);
  if (!name) return false;
  return findCandidates(lines, name, familyOf(filePath)).some((c) => c.line === location.line && c.start === location.start && c.imported);
}

/**
 * 在被跳转到的文件里找某个名字的顶层定义：TS 优先 export 的、其次缩进最浅的；
 * isDefault 时找 `export default`。import 绑定与函数参数不算。
 */
export function findExportedDefinition(lines: string[], name: string, filePath = '', isDefault = false): DefinitionLocation | null {
  if (isDefault) {
    for (let line = 0; line < lines.length; line++) {
      const m = /^(\s*export\s+default\s+)(?:(?:async\s+)?function\*?\s+|class\s+|abstract\s+class\s+)?([A-Za-z_$][\w$]*)?/.exec(lines[line]);
      if (!m) continue;
      const word = m[2] && !KEYWORDS.has(m[2]) ? m[2] : '';
      const start = word ? m[0].length - word.length : lines[line].indexOf('default');
      return { line, start, end: start + (word ? word.length : 'default'.length) };
    }
    return null;
  }
  const exported = (c: Candidate) => (/^\s*export\b/.test(lines[c.line]) ? 0 : 1);
  const pick = findCandidates(lines, name, familyOf(filePath))
    .filter((c) => !c.bodyScope && !c.imported)
    .sort((a, b) => exported(a) - exported(b) || indentOf(lines[a.line]) - indentOf(lines[b.line]) || a.line - b.line)[0];
  return pick ? { line: pick.line, start: pick.start, end: pick.end } : null;
}

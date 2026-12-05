/** 中文排版检查与自动修复（纯函数，主进程与渲染进程共用，不依赖 Electron / Node / React） */

export type TypographyRule = 'cjk-latin-space' | 'fullwidth-punct' | 'dash' | 'space-around-fullwidth';

export interface TypographyIssue {
  rule: TypographyRule;
  line: number;        // 1-based，原文中的行号
  column: number;      // 0-based，原文该行内的 UTF-16 偏移
  length: number;      // 原文被替换片段的长度（插入空格时为 0）
  original: string;    // 原文片段（插入时为空串）
  replacement: string; // 替换成的内容
}

interface Edit {
  rule: TypographyRule;
  start: number;
  length: number;
  line: number;
  column: number;
  replacement: string;
}

interface HtmlFailState {
  comment: boolean;
  tagUntil: number;
  inlineAngleUntil: number;
}

interface ScanState {
  readonly text: string;
  readonly n: number;
  readonly edits: Edit[];
  readonly failedInlineByLen: Map<number, number>;
  readonly failedHtml: HtmlFailState;
  i: number;
  line: number;
  lineStart: number;
  prevNormalIdx: number;
}

const DEFAULT_ISSUE_LIMIT = 500;
/** 行首只有 Markdown 块标记（列表、引用、标题、任务框）时，其后的空格是语法的一部分，不能删 */
const BLOCK_MARKER_PREFIX_RE = /^[ \t]*(?:(?:[-*+>]|#{1,6}|\d{1,9}[.)]|\[[ xX]\])[ \t]*)+$/;
const MAX_LINK_TARGET_SCAN = 4096;

const SPACE = 0x20;
const TAB = 0x09;
const LF = 0x0a;
const CR = 0x0d;
const BACKTICK = 0x60;
const TILDE = 0x7e;
const EM_DASH = 0x2014;
const EN_DASH = 0x2013;

const FULLWIDTH_PUNCT_CODES = new Set(
  Array.from('，。！？；：、「」『』（）《》【】', (ch) => ch.charCodeAt(0))
);

const AFTER_CJK_PUNCT = new Map<number, string>([
  [0x2c, '，'], // ,
  [0x3b, '；'], // ;
  [0x3a, '：'], // :
  [0x21, '！'], // !
  [0x3f, '？'], // ?
  [0x29, '）'], // )
]);

const isCjk = (c: number): boolean =>
  (c >= 0x3400 && c <= 0x4dbf) || (c >= 0x4e00 && c <= 0x9fff) || (c >= 0xf900 && c <= 0xfaff);

const isLatinOrDigit = (c: number): boolean =>
  (c >= 0x41 && c <= 0x5a) || (c >= 0x61 && c <= 0x7a) || (c >= 0x30 && c <= 0x39);

const isLineBreak = (c: number): boolean => c === LF || c === CR;
const isHspace = (c: number): boolean => c === SPACE || c === TAB;
const isWhitespace = (c: number): boolean => isHspace(c) || isLineBreak(c);

const isTagStartChar = (c: number): boolean =>
  (c >= 0x41 && c <= 0x5a) || (c >= 0x61 && c <= 0x7a) || c === 0x2f || c === 0x21 || c === 0x3f;

function consumeLineBreak(text: string, i: number): number {
  return text.charCodeAt(i) === CR && i + 1 < text.length && text.charCodeAt(i + 1) === LF ? i + 2 : i + 1;
}

function nextLineOffset(text: string, from: number): number {
  let i = from;
  while (i < text.length && !isLineBreak(text.charCodeAt(i))) i++;
  return i < text.length ? consumeLineBreak(text, i) : i;
}

/** 统计跳过的片段 [from, to) 内的换行，保持 line / lineStart 与原文一致 */
function advanceLinePos(state: ScanState, from: number, to: number): void {
  const { text } = state;
  for (let i = from; i < to; i++) {
    const ch = text.charCodeAt(i);
    if (!isLineBreak(ch)) continue;
    if (ch === CR && i + 1 < to && text.charCodeAt(i + 1) === LF) i++;
    state.line++;
    state.lineStart = i + 1;
  }
}

function scanSpaces(text: string, from: number): { end: number; isTrailing: boolean } {
  let end = from;
  while (end < text.length && text.charCodeAt(end) === SPACE) end++;
  return { end, isTrailing: end === text.length || isLineBreak(text.charCodeAt(end)) };
}

function isBlankLineStart(text: string, lineStart: number): boolean {
  let i = lineStart;
  while (i < text.length && isHspace(text.charCodeAt(i))) i++;
  return i === text.length || isLineBreak(text.charCodeAt(i));
}

function isOnlyHyphenLine(text: string, start: number, end: number): boolean {
  if (end - start < 3 || !text.startsWith('---', start)) return false;
  for (let k = start + 3; k < end; k++) {
    if (!isHspace(text.charCodeAt(k))) return false;
  }
  return true;
}

/** 若文件以成对的 --- YAML frontmatter 开头，返回其结束偏移；否则返回 0 */
function findFrontmatterEnd(text: string): number {
  if (!text.startsWith('---')) return 0;
  let i = 3;
  while (i < text.length && isHspace(text.charCodeAt(i))) i++;
  if (i >= text.length || !isLineBreak(text.charCodeAt(i))) return 0;
  i = consumeLineBreak(text, i);

  while (i < text.length) {
    const lineStart = i;
    while (i < text.length && !isLineBreak(text.charCodeAt(i))) i++;
    const lineEnd = i;
    if (i < text.length) i = consumeLineBreak(text, i);
    if (isOnlyHyphenLine(text, lineStart, lineEnd)) return i;
  }
  return 0;
}

function isClosingFenceLine(text: string, lineStart: number, fenceChar: number, fenceLen: number): boolean {
  let i = lineStart;
  while (i < text.length && isHspace(text.charCodeAt(i))) i++;
  let closeLen = 0;
  while (i < text.length && text.charCodeAt(i) === fenceChar) {
    closeLen++;
    i++;
  }
  if (closeLen < fenceLen) return false;
  while (i < text.length && isHspace(text.charCodeAt(i))) i++;
  return i === text.length || isLineBreak(text.charCodeAt(i));
}

/** 若 lineStart 是围栏代码块（``` 或 ~~~）起始行，返回到结束行后的偏移；否则返回 -1 */
function findFencedBlockEnd(text: string, lineStart: number): number {
  let i = lineStart;
  while (i < text.length && isHspace(text.charCodeAt(i))) i++;
  const fenceChar = text.charCodeAt(i);
  if (fenceChar !== BACKTICK && fenceChar !== TILDE) return -1;

  let fenceLen = 0;
  while (i < text.length && text.charCodeAt(i) === fenceChar) {
    fenceLen++;
    i++;
  }
  if (fenceLen < 3) return -1;

  while (i < text.length && !isLineBreak(text.charCodeAt(i))) {
    // 反引号围栏的 info string 不能再包含反引号，否则属于行内代码
    if (fenceChar === BACKTICK && text.charCodeAt(i) === BACKTICK) return -1;
    i++;
  }
  i = i < text.length ? consumeLineBreak(text, i) : text.length;
  while (i < text.length) {
    const next = nextLineOffset(text, i);
    if (isClosingFenceLine(text, i, fenceChar, fenceLen)) return next;
    i = next;
  }
  return text.length;
}

function findInlineCodeEnd(state: ScanState, start: number, tickCount: number): number {
  const cachedFail = state.failedInlineByLen.get(tickCount);
  if (cachedFail !== undefined && start < cachedFail) return -1;
  const { text, n } = state;
  let i = start + tickCount;
  while (i < n) {
    const ch = text.charCodeAt(i);
    if (ch === BACKTICK) {
      let run = 0;
      while (i + run < n && text.charCodeAt(i + run) === BACKTICK) run++;
      if (run === tickCount) return i + run;
      i += run;
    } else if (isLineBreak(ch)) {
      i = consumeLineBreak(text, i);
      if (i < n && isBlankLineStart(text, i)) {
        state.failedInlineByLen.set(tickCount, i);
        return -1;
      }
    } else {
      i++;
    }
  }
  state.failedInlineByLen.set(tickCount, n);
  return -1;
}

function findUrlEnd(text: string, start: number): number {
  if (start + 7 > text.length) return -1;
  const sub = text.slice(start, start + 8).toLowerCase();
  const prefixLen = sub.startsWith('https://') ? 8 : sub.startsWith('http://') ? 7 : 0;
  if (prefixLen === 0) return -1;

  let i = start + prefixLen;
  while (i < text.length && !isWhitespace(text.charCodeAt(i)) && text.charCodeAt(i) !== 0x29) i++;
  return i;
}

function findLinkTargetEnd(text: string, start: number): number {
  if (start + 1 >= text.length || text.charCodeAt(start) !== 0x5d || text.charCodeAt(start + 1) !== 0x28) return -1;
  const limit = Math.min(text.length, start + MAX_LINK_TARGET_SCAN);
  let depth = 1;
  let i = start + 2;
  while (i < limit) {
    const ch = text.charCodeAt(i);
    if (ch === 0x5c && i + 1 < limit && !isLineBreak(text.charCodeAt(i + 1))) {
      i += 2;
      continue;
    }
    if (ch === 0x28) depth++;
    else if (ch === 0x29 && --depth === 0) return i + 1;
    else if (isLineBreak(ch)) {
      const next = consumeLineBreak(text, i);
      if (next < limit && isBlankLineStart(text, next)) return -1;
      i = next;
      continue;
    }
    i++;
  }
  return -1;
}

function findHtmlTagEnd(state: ScanState, start: number): number {
  const { text, n, failedHtml } = state;
  if (start + 1 >= n) return -1;
  if (text.startsWith('<!--', start)) {
    if (failedHtml.comment) return -1;
    const closeIdx = text.indexOf('-->', start + 4);
    if (closeIdx !== -1) return closeIdx + 3;
    failedHtml.comment = true;
    return -1;
  }
  const next = text.charCodeAt(start + 1);
  if (isWhitespace(next) || next === 0x3c || next === 0x3e) return -1;
  const allowMultiline = isTagStartChar(next);
  if ((allowMultiline && start < failedHtml.tagUntil) || (!allowMultiline && start < failedHtml.inlineAngleUntil)) {
    return -1;
  }
  for (let i = start + 1; i < n; ) {
    const ch = text.charCodeAt(i);
    if (ch === 0x3e) return i + 1;
    if (!isLineBreak(ch)) {
      i++;
      continue;
    }
    if (!allowMultiline) {
      failedHtml.inlineAngleUntil = i;
      return -1;
    }
    i = consumeLineBreak(text, i);
    if (i < n && isBlankLineStart(text, i)) {
      failedHtml.tagUntil = i;
      return -1;
    }
  }
  if (allowMultiline) failedHtml.tagUntil = n;
  else failedHtml.inlineAngleUntil = n;
  return -1;
}

function skipRange(state: ScanState, end: number, countLines: boolean): boolean {
  if (end === -1) return false;
  if (countLines) advanceLinePos(state, state.i, end);
  state.i = end;
  return true;
}

function trySkipToken(state: ScanState): boolean {
  const { text, n, i } = state;
  const code = text.charCodeAt(i);
  if (code === BACKTICK) {
    let tickCount = 1;
    while (i + tickCount < n && text.charCodeAt(i + tickCount) === BACKTICK) tickCount++;
    if (!skipRange(state, findInlineCodeEnd(state, i, tickCount), true)) state.i = i + tickCount;
    return true;
  }
  if (code === 0x68 || code === 0x48) return skipRange(state, findUrlEnd(text, i), false);
  if (code === 0x5d) return skipRange(state, findLinkTargetEnd(text, i), true);
  if (code === 0x3c) return skipRange(state, findHtmlTagEnd(state, i), true);
  return false;
}

function pushEdit(state: ScanState, rule: TypographyRule, start: number, length: number, replacement: string): void {
  state.edits.push({ rule, start, length, line: state.line, column: start - state.lineStart, replacement });
}

function handleSpace(state: ScanState): void {
  const { text, n, i } = state;
  const { end, isTrailing } = scanSpaces(text, i);
  if (i > state.lineStart && !isTrailing && !BLOCK_MARKER_PREFIX_RE.test(text.slice(state.lineStart, i))) {
    const leftIsFullwidth = state.prevNormalIdx === i - 1 && FULLWIDTH_PUNCT_CODES.has(text.charCodeAt(i - 1));
    const rightCode = text.charCodeAt(end);
    const rightBecomesFullwidth = rightCode === 0x28 && end + 1 < n && isCjk(text.charCodeAt(end + 1));
    if (leftIsFullwidth || FULLWIDTH_PUNCT_CODES.has(rightCode) || rightBecomesFullwidth) {
      pushEdit(state, 'space-around-fullwidth', i, end - i, '');
    }
  }
  state.i = end;
}

function tryHandleDashOrPunct(state: ScanState, code: number): boolean {
  const { text, n, i } = state;
  if (code === EM_DASH) {
    const len = i + 1 < n && text.charCodeAt(i + 1) === EM_DASH ? 2 : 1;
    pushEdit(state, 'dash', i, len, '--');
    state.i = i + len;
    return true;
  }
  if (code === EN_DASH && i + 1 < n && text.charCodeAt(i + 1) === EN_DASH) {
    pushEdit(state, 'dash', i, 2, '--');
    state.i = i + 2;
    return true;
  }
  if (code === 0x28 && i + 1 < n && isCjk(text.charCodeAt(i + 1))) {
    pushEdit(state, 'fullwidth-punct', i, 1, '（');
    state.i = i + 1;
    return true;
  }
  if (state.prevNormalIdx !== i - 1 || !isCjk(text.charCodeAt(i - 1))) return false;
  // `![` 是 Markdown 图片语法的开头，不是感叹号
  if (code === 0x21 && text.charCodeAt(i + 1) === 0x5b) return false;
  let fullwidth = AFTER_CJK_PUNCT.get(code) ?? null;
  if (fullwidth === null && code === 0x2e) {
    const validAfter = i + 1 === n || isWhitespace(text.charCodeAt(i + 1)) || isCjk(text.charCodeAt(i + 1));
    if (validAfter) fullwidth = '。';
  }
  if (fullwidth === null) return false;
  const sp = i + 1 < n && text.charCodeAt(i + 1) === SPACE ? scanSpaces(text, i + 1) : null;
  const len = sp && !sp.isTrailing ? sp.end - i : 1;
  pushEdit(state, 'fullwidth-punct', i, len, fullwidth);
  state.i = i + len;
  return true;
}

function stepScan(state: ScanState): void {
  const { text } = state;
  if (state.i === state.lineStart && skipRange(state, findFencedBlockEnd(text, state.i), true)) return;

  const code = text.charCodeAt(state.i);
  if (isLineBreak(code)) {
    state.i = consumeLineBreak(text, state.i);
    state.line++;
    state.lineStart = state.i;
    return;
  }
  if (trySkipToken(state)) return;
  if (code === SPACE) {
    handleSpace(state);
    return;
  }
  if (tryHandleDashOrPunct(state, code)) return;

  if (state.prevNormalIdx === state.i - 1) {
    const prevCode = text.charCodeAt(state.i - 1);
    if ((isCjk(prevCode) && isLatinOrDigit(code)) || (isLatinOrDigit(prevCode) && isCjk(code))) {
      pushEdit(state, 'cjk-latin-space', state.i, 0, ' ');
    }
  }
  state.prevNormalIdx = state.i;
  state.i++;
}

/** 扫描原文并生成按出现顺序排列、互不重叠的编辑列表 */
function collectEdits(text: string, maxEdits: number): Edit[] {
  if (!text || maxEdits <= 0) return [];
  const state: ScanState = {
    text,
    n: text.length,
    edits: [],
    failedInlineByLen: new Map<number, number>(),
    failedHtml: { comment: false, tagUntil: -1, inlineAngleUntil: -1 },
    i: 0,
    line: 1,
    lineStart: 0,
    prevNormalIdx: -1,
  };
  const frontmatterEnd = findFrontmatterEnd(text);
  if (frontmatterEnd > 0) skipRange(state, frontmatterEnd, true);
  while (state.i < state.n && state.edits.length < maxEdits) stepScan(state);
  return state.edits;
}

/** 按出现顺序返回文本中的中文排版问题，默认最多返回 500 条 */
export function findTypographyIssues(text: string, limit = DEFAULT_ISSUE_LIMIT): TypographyIssue[] {
  if (!text) return [];
  const maxIssues = Number.isFinite(limit)
    ? Math.max(0, Math.floor(limit))
    : limit === Infinity
      ? Infinity
      : DEFAULT_ISSUE_LIMIT;
  if (maxIssues === 0) return [];

  return collectEdits(text, maxIssues).map((edit) => ({
    rule: edit.rule,
    line: edit.line,
    column: edit.column,
    length: edit.length,
    original: text.slice(edit.start, edit.start + edit.length),
    replacement: edit.replacement,
  }));
}

/** 按规则一次性修复文本中的全部中文排版问题 */
export function fixTypography(text: string): string {
  if (!text) return text;
  const edits = collectEdits(text, Infinity);
  if (edits.length === 0) return text;

  const parts: string[] = [];
  let cursor = 0;
  for (const edit of edits) {
    if (edit.start > cursor) parts.push(text.slice(cursor, edit.start));
    if (edit.replacement) parts.push(edit.replacement);
    cursor = edit.start + edit.length;
  }
  if (cursor < text.length) parts.push(text.slice(cursor));
  return parts.join('');
}

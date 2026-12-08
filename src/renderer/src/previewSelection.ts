import { resolveInsertPath } from './treeCliPane';

/**
 * 文件预览「发送到任务」：把预览里选中的内容或视频时间点整理成交给 CLI 的提示词（纯函数）。
 * 终端支持括号粘贴（Claude Code、Codex 等 AI CLI 都会开启）时发送带原文引用的多行版本，
 * 否则只发单行版本，避免多行粘贴在普通 shell 里被逐行执行。
 */
export interface TerminalPrompt {
  multiline: string;
  singleLine: string;
  forTerminalCwd?: (targetCwd: string) => Pick<TerminalPrompt, 'multiline' | 'singleLine'>;
}

export interface PreviewSelection {
  text: string;
  /** 从 1 开始；渲染视图里定位不到源码行时缺省 */
  startLine?: number;
  endLine?: number;
}

/** 多行版本最多引用的字符数，超出部分截断，CLI 可按行号自行读取全文 */
export const MAX_QUOTE_CHARS = 8000;
const MAX_SINGLE_LINE_QUOTE = 200;

/** 文件在任务目录内时返回相对路径（统一用正斜杠），否则原样返回 */
export function relativeToCwd(filePath: string, cwd: string): string {
  const file = filePath.replace(/\\/g, '/');
  const base = cwd.replace(/\\/g, '/').replace(/\/+$/, '');
  if (!/^([a-z]:)?\//i.test(file)) return file.replace(/^\.\//, '');
  if (base && file.toLowerCase().startsWith(`${base.toLowerCase()}/`)) return file.slice(base.length + 1);
  return file;
}

export function formatLineRef(path: string, startLine?: number, endLine?: number): string {
  if (!startLine) return path;
  return endLine && endLine > startLine ? `${path}:${startLine}-${endLine}` : `${path}:${startLine}`;
}

export function extractComposerBody(cursorLine: string): string {
  return cursorLine.trimStart().replace(/^[>\u203a\u276f]\s*/, '').trim();
}

/**
 * 判断在 AI CLI 终端按下回车时是否自动附带当前打开文件引用；
 * 仅在有真实文本草稿、非斜杠命令、非确认选项且未重复引用时返回后缀文本。
 * 兼容 Ink 系隐藏真实光标的 CLI（回退读取 draftText）与 Git 工作树（taskRootCwd）。
 */
export function buildAutoAttachPromptSuffix(input: {
  enabled: boolean;
  cliGroupId: string;
  taskCwd: string;
  taskRootCwd?: string;
  activeFile: { cwd: string; path?: string; relativePath: string; line?: number } | null;
  hasDraft: boolean;
  bracketedPaste: boolean;
  screenBlocked: boolean;
  cursorLine: string;
  draftText?: string;
}): string | null {
  if (!input.enabled || !input.activeFile || input.cliGroupId === 'terminal') return null;
  if (!input.hasDraft || !input.bracketedPaste || input.screenBlocked) return null;
  const norm = (p: string) => p.replace(/[\\/]+$/, '').replace(/\//g, '\\').toLowerCase();
  const taskBase = norm(input.taskCwd);
  const rootBase = input.taskRootCwd ? norm(input.taskRootCwd) : '';
  const fileBase = norm(input.activeFile.cwd);
  if (!fileBase || (taskBase !== fileBase && rootBase !== fileBase)) return null;
  const rel = input.activeFile.relativePath.trim();
  const refPath = taskBase === fileBase ? rel : (input.activeFile.path?.trim() || rel);
  if (!refPath) return null;
  const body = extractComposerBody(input.cursorLine) || (input.draftText ?? '').trim();
  if (!body || body.startsWith('/')) return null;
  if (/^(?:y|n|yes|no|\d{1,2})$/i.test(body)) return null;
  if (body.includes(rel) || body.includes(refPath)) return null;
  return ` (当前打开文件: ${formatLineRef(refPath, input.activeFile.line)})`;
}

/** 路径含空格等字符时加引号，保证单行提示词里的路径仍可被识别 */
function quoteRef(ref: string): string {
  return /\s|"/.test(ref) ? `"${ref.replace(/"/g, '\\"')}"` : ref;
}

function collapse(text: string, max: number): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max)}…` : flat;
}

function scopedPrompt(filePath: string, cwd: string, format: (path: string) => Pick<TerminalPrompt, 'multiline' | 'singleLine'>): TerminalPrompt {
  const path = relativeToCwd(filePath, cwd);
  return { ...format(path), forTerminalCwd: (targetCwd) => format(resolveInsertPath(targetCwd, cwd, path)) };
}

export function buildSelectionPrompt(selection: PreviewSelection, filePath: string, cwd: string): TerminalPrompt | null {
  const text = selection.text.replace(/\r\n?/g, '\n').replace(/^\n+|\s+$/g, '');
  if (!text.trim()) return null;
  const quoted = text.length > MAX_QUOTE_CHARS ? `${text.slice(0, MAX_QUOTE_CHARS)}\n…` : text;
  const quote = quoted.split('\n').map((line) => line ? `> ${line}` : '>').join('\n');
  const excerpt = collapse(text, MAX_SINGLE_LINE_QUOTE);
  return scopedPrompt(filePath, cwd, (path) => {
    const ref = formatLineRef(path, selection.startLine, selection.endLine);
    return { multiline: `\`${ref}\`\n${quote}\n`, singleLine: `${quoteRef(ref)} "${excerpt}" ` };
  });
}

/** 秒数转 `mm:ss.s`，超过一小时为 `h:mm:ss.s` */
export function formatMediaTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) seconds = 0;
  const tenths = Math.floor(seconds * 10 + 1e-6);
  const h = Math.floor(tenths / 36000);
  const m = Math.floor((tenths % 36000) / 600);
  const s = ((tenths % 600) / 10).toFixed(1).padStart(4, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${String(m).padStart(2, '0')}:${s}`;
}

/** 视频 / 音频当前时间点：始终是单行，带上当前字幕（如有） */
export function buildTimestampPrompt(filePath: string, cwd: string, seconds: number, cueText?: string): TerminalPrompt {
  const cue = cueText ? ` "${collapse(cueText, MAX_SINGLE_LINE_QUOTE)}"` : '';
  const timestamp = formatMediaTime(seconds);
  return scopedPrompt(filePath, cwd, (path) => {
    const line = `${quoteRef(path)} @ ${timestamp}${cue} `;
    return { multiline: line, singleLine: line };
  });
}

/** textarea 的选区偏移换算成行号（从 1 开始）；选区结束在行首时不算进下一行 */
export function lineRangeOfOffsets(content: string, start: number, end: number): { startLine: number; endLine: number } {
  const lineOf = (offset: number) => {
    let line = 1;
    for (let i = 0; i < offset && i < content.length; i++) if (content.charCodeAt(i) === 10) line++;
    return line;
  };
  const startLine = lineOf(start);
  let endLine = lineOf(end);
  if (endLine > startLine && content[end - 1] === '\n') endLine--;
  return { startLine, endLine };
}

/**
 * 渲染后的 Markdown 里选中的文字定位回源码行：取选区首尾两行在源码里查找，
 * 首行只出现一次时才认定（标题、列表符号等语法差异会导致找不到，此时返回 undefined，只发路径）。
 */
export function locateLinesInSource(source: string, text: string): { startLine: number; endLine: number } | undefined {
  const picked = text.split(/\n/).map((line) => line.trim()).filter((line) => line.length >= 2);
  if (picked.length === 0) return undefined;
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  const probe = (needle: string) => needle.slice(0, 60);
  const find = (needle: string, from: number) => {
    for (let i = from; i < lines.length; i++) if (lines[i].includes(needle)) return i;
    return -1;
  };
  const first = probe(picked[0]);
  const start = find(first, 0);
  if (start < 0 || find(first, start + 1) >= 0) return undefined;
  const lastNeedle = picked[picked.length - 1];
  const last = find(lastNeedle.slice(-60), start);
  return { startLine: start + 1, endLine: (last >= 0 ? last : start) + 1 };
}

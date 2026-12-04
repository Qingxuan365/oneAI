import path from 'node:path';
import { t } from './i18n';
import { attr, openPackage, parseRels, readPart, relsPathOf, SLIDE_IMAGE_MIME } from './office-preview';
import { tokenizeXml } from './ooxml';
import type { DocxBlock, DocxParagraph, DocxRun, DocxTable, DocumentPreview } from '../shared/types';

/**
 * Word（.docx / .docm）的轻量只读预览：
 * 复用 office-preview 的 zip 读取与关系解析，直接解析 word/document.xml、styles.xml 与 numbering.xml，
 * 输出结构化的段落、标题、列表、表格与内嵌图片占位；图片在渲染时按需另行读取。
 */

export const MAX_DOCUMENT_FILE_BYTES = 100 * 1024 * 1024;
const MAX_DOCUMENT_XML_BYTES = 32 * 1024 * 1024;
const MAX_DOC_BLOCKS = 3000;
const MAX_DOC_PARA_CHARS = 10000;
const MAX_DOC_TABLE_ROWS = 300;
const MAX_DOC_TABLE_COLS = 50;
const MAX_DOC_CELL_CHARS = 2000;
const MAX_DOC_IMAGES = 100;
const MAX_STYLE_INHERIT_DEPTH = 5;

const SKIPPED_TAGS = new Set([
  'mc:Fallback',
  'w:txbxContent',
  'w:del',
  'w:delText',
  'w:instrText',
  'w:sectPr',
  'w:pPrChange',
  'w:rPrChange',
  'w:tblPrChange',
  'w:moveFrom',
]);

const STYLE_NAME_MAP: Record<string, DocxParagraph['style']> = {
  'heading 1': 'h1',
  'heading 2': 'h2',
  'heading 3': 'h3',
  'heading 4': 'h4',
  'heading 5': 'h5',
  'heading 6': 'h6',
  title: 'title',
  subtitle: 'subtitle',
  quote: 'quote',
  'intense quote': 'quote',
};

const OUTLINE_LEVEL_STYLES: DocxParagraph['style'][] = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'];

export interface DocxContext {
  styles: Map<string, DocxParagraph['style']>;
  numbering: Map<string, boolean[]>;
  images: Map<string, string>;
}

type DocxTextRun = Extract<DocxRun, { text: string }>;

interface RunFormat {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  dstrike: boolean;
  link: boolean;
}

interface RawStyleEntry {
  style?: DocxParagraph['style'];
  basedOn?: string;
  outline?: DocxParagraph['style'];
}

interface ParaState {
  styleId?: string;
  outlineStyle?: DocxParagraph['style'];
  align?: DocxParagraph['align'];
  numId?: string;
  ilvl: number;
  runs: DocxRun[];
  charCount: number;
  charLimitReached: boolean;
}

interface TableState {
  rows: string[][];
  truncated: boolean;
  currentRow: string[] | null;
  rowSkipped: boolean;
  currentCellParas: string[] | null;
  cellSkipped: boolean;
  cellChars: number;
  cellParaText: string | null;
}

type StackRole = 'skip' | 'body-p' | 'cell-p' | 'top-table' | 'nested-table' | 'top-row' | 'top-cell' | 'drawing' | 'hyperlink' | 'pPr' | 'rPr' | 'numPr' | 'r' | 't';

interface StackFrame {
  tag: string;
  role?: StackRole;
}

function isAllowedDocxImageExt(entryPath: string): boolean {
  return Boolean(SLIDE_IMAGE_MIME[path.posix.extname(entryPath).toLowerCase()]);
}

function parseOutlineStyle(xmlChunk: string): DocxParagraph['style'] {
  const tag = /<w:outlineLvl\b[^>]*>/.exec(xmlChunk)?.[0];
  if (!tag) return undefined;
  const raw = attr(tag, 'w:val');
  if (raw === undefined || !/^\d+$/.test(raw)) return undefined;
  return OUTLINE_LEVEL_STYLES[Number(raw)];
}

/** 解析 word/styles.xml，按样式名称与继承链（最多 5 层）映射为语义样式 */
export function parseStyles(xml: string): Map<string, DocxParagraph['style']> {
  const result = new Map<string, DocxParagraph['style']>();
  if (!xml) return result;
  const raw = new Map<string, RawStyleEntry>();
  for (const match of xml.matchAll(/<w:style\b([^>]*)>([\s\S]*?)<\/w:style>/g)) {
    const openTag = `<w:style${match[1]}>`;
    const type = attr(openTag, 'w:type');
    if (type && type !== 'paragraph') continue;
    const styleId = attr(openTag, 'w:styleId');
    if (!styleId) continue;
    const body = match[2];
    const nameTag = /<w:name\b[^>]*>/.exec(body)?.[0];
    const name = nameTag ? attr(nameTag, 'w:val')?.trim().toLowerCase() : undefined;
    const basedTag = /<w:basedOn\b[^>]*>/.exec(body)?.[0];
    const basedOn = basedTag ? attr(basedTag, 'w:val') : undefined;
    raw.set(styleId, {
      style: name ? STYLE_NAME_MAP[name] : undefined,
      basedOn,
      outline: parseOutlineStyle(body),
    });
  }
  const resolveByChain = (startId: string, pick: (entry: RawStyleEntry) => DocxParagraph['style']): DocxParagraph['style'] => {
    const visited = new Set<string>();
    let currentId: string | undefined = startId;
    for (let depth = 0; depth <= MAX_STYLE_INHERIT_DEPTH && currentId; depth++) {
      if (visited.has(currentId)) break;
      visited.add(currentId);
      const entry = raw.get(currentId);
      if (!entry) break;
      const found = pick(entry);
      if (found) return found;
      currentId = entry.basedOn;
    }
    return undefined;
  };
  for (const styleId of raw.keys()) {
    const resolved = resolveByChain(styleId, (e) => e.style) ?? resolveByChain(styleId, (e) => e.outline);
    if (resolved) result.set(styleId, resolved);
  }
  return result;
}

/** 解析 word/numbering.xml：numId → 各缩进级别（0--8）是否为有序列表 */
export function parseNumbering(xml: string): Map<string, boolean[]> {
  const result = new Map<string, boolean[]>();
  if (!xml) return result;
  const abstracts = new Map<string, boolean[]>();
  for (const match of xml.matchAll(/<w:abstractNum\b([^>]*)>([\s\S]*?)<\/w:abstractNum>/g)) {
    const absId = attr(`<w:abstractNum${match[1]}>`, 'w:abstractNumId');
    if (!absId) continue;
    const levels = Array<boolean>(9).fill(false);
    for (const lvlMatch of match[2].matchAll(/<w:lvl\b([^>]*)>([\s\S]*?)<\/w:lvl>/g)) {
      const ilvl = Number(attr(`<w:lvl${lvlMatch[1]}>`, 'w:ilvl'));
      if (!Number.isInteger(ilvl) || ilvl < 0 || ilvl > 8) continue;
      const fmtTag = /<w:numFmt\b[^>]*>/.exec(lvlMatch[2])?.[0];
      const fmt = fmtTag ? attr(fmtTag, 'w:val')?.toLowerCase() : undefined;
      if (fmt !== undefined) levels[ilvl] = fmt !== 'bullet' && fmt !== 'none';
    }
    abstracts.set(absId, levels);
  }
  for (const match of xml.matchAll(/<w:num\b([^>]*)>([\s\S]*?)<\/w:num>/g)) {
    const numId = attr(`<w:num${match[1]}>`, 'w:numId');
    const absTag = /<w:abstractNumId\b[^>]*>/.exec(match[2])?.[0];
    const absId = absTag ? attr(absTag, 'w:val') : undefined;
    if (!numId || !absId) continue;
    const levels = abstracts.get(absId);
    if (levels) result.set(numId, levels);
  }
  return result;
}

function mapAlign(val: string | undefined): DocxParagraph['align'] {
  const lower = val?.toLowerCase();
  if (lower === 'center') return 'center';
  if (lower === 'right' || lower === 'end') return 'right';
  if (lower === 'both' || lower === 'distribute') return 'justify';
  return undefined;
}

function isFlagEnabled(openTag: string, isUnderline = false): boolean {
  const val = attr(openTag, 'w:val')?.toLowerCase();
  if (val === '0' || val === 'false') return false;
  if (isUnderline && val === 'none') return false;
  return true;
}

function createRunFormat(link: boolean): RunFormat {
  return { bold: false, italic: false, underline: false, strike: false, dstrike: false, link };
}

function appendRunText(para: ParaState, text: string, fmt: RunFormat): void {
  if (!text || para.charLimitReached) return;
  const remaining = MAX_DOC_PARA_CHARS - para.charCount;
  let chunk = text;
  if (text.length > remaining) {
    chunk = `${text.slice(0, Math.max(0, remaining))}…`;
    para.charLimitReached = true;
  }
  para.charCount += Math.min(text.length, remaining);
  const strike = fmt.strike || fmt.dstrike;
  const last = para.runs[para.runs.length - 1];
  if (
    last &&
    'text' in last &&
    Boolean(last.bold) === fmt.bold &&
    Boolean(last.italic) === fmt.italic &&
    Boolean(last.underline) === fmt.underline &&
    Boolean(last.strike) === strike &&
    Boolean(last.link) === fmt.link
  ) {
    last.text += chunk;
    return;
  }
  const run: DocxTextRun = { text: chunk };
  if (fmt.bold) run.bold = true;
  if (fmt.italic) run.italic = true;
  if (fmt.underline) run.underline = true;
  if (strike) run.strike = true;
  if (fmt.link) run.link = true;
  para.runs.push(run);
}

function finalizeParagraph(para: ParaState, ctx: DocxContext): DocxParagraph | null {
  const hasContent = para.runs.some((run) => 'image' in run || run.text.trim().length > 0);
  if (!hasContent) return null;
  const style = (para.styleId ? ctx.styles.get(para.styleId) : undefined) ?? para.outlineStyle;
  const result: DocxParagraph = { type: 'paragraph', runs: para.runs };
  if (style) result.style = style;
  if (para.align) result.align = para.align;
  if (para.numId && para.numId !== '0') {
    const ordered = ctx.numbering.get(para.numId)?.[para.ilvl] ?? false;
    result.list = { id: para.numId, level: para.ilvl, ordered };
  }
  return result;
}

/** 解析 word/document.xml 为结构化段落与表格块（纯函数，无 I/O） */
export function parseDocumentXml(xml: string, ctx: DocxContext): DocumentPreview {
  const bodyMatch = /<w:body\b[^>]*>([\s\S]*)<\/w:body>/.exec(xml);
  const source = bodyMatch ? bodyMatch[1] : xml;
  const blocks: DocxBlock[] = [];
  let truncated = false;
  let stopped = false;
  let imageCount = 0;

  const stack: StackFrame[] = [];
  let skipDepth = 0;
  let tableDepth = 0;
  let drawingDepth = 0;
  let hyperlinkDepth = 0;
  let pPrDepth = 0;
  let rPrDepth = 0;
  let numPrDepth = 0;
  let rDepth = 0;
  let tDepth = 0;

  let currentPara: ParaState | null = null;
  let currentRunFmt: RunFormat | null = null;
  let currentTable: TableState | null = null;

  const pushBlock = (block: DocxBlock) => {
    if (blocks.length >= MAX_DOC_BLOCKS) {
      truncated = true;
      stopped = true;
      return;
    }
    blocks.push(block);
  };

  const tryAddImage = (rId: string | undefined) => {
    if (!currentPara || !rId || imageCount >= MAX_DOC_IMAGES) return;
    const target = ctx.images.get(rId);
    if (!target || !isAllowedDocxImageExt(target)) return;
    currentPara.runs.push({ image: target });
    imageCount++;
  };

  const appendText = (decoded: string) => {
    if (skipDepth > 0 || !decoded) return;
    if (currentPara && rDepth > 0 && tDepth > 0 && currentRunFmt) {
      appendRunText(currentPara, decoded, currentRunFmt);
      return;
    }
    if (currentTable && currentTable.cellParaText !== null && tDepth > 0 && currentTable.cellChars <= MAX_DOC_CELL_CHARS) {
      const limit = MAX_DOC_CELL_CHARS + 1 - currentTable.cellChars;
      const chunk = decoded.length > limit ? decoded.slice(0, limit) : decoded;
      currentTable.cellParaText += chunk;
      currentTable.cellChars += chunk.length;
    }
  };

  const applyRunProp = (tagName: string, openTag: string) => {
    if (!currentRunFmt) return;
    if (tagName === 'w:b') currentRunFmt.bold = isFlagEnabled(openTag);
    else if (tagName === 'w:i') currentRunFmt.italic = isFlagEnabled(openTag);
    else if (tagName === 'w:u') currentRunFmt.underline = isFlagEnabled(openTag, true);
    else if (tagName === 'w:strike') currentRunFmt.strike = isFlagEnabled(openTag);
    else if (tagName === 'w:dstrike') currentRunFmt.dstrike = isFlagEnabled(openTag);
  };

  const applyParaProp = (tagName: string, openTag: string) => {
    if (!currentPara) return;
    if (tagName === 'w:pStyle' && numPrDepth === 0) currentPara.styleId = attr(openTag, 'w:val');
    else if (tagName === 'w:outlineLvl') currentPara.outlineStyle = parseOutlineStyle(openTag);
    else if (tagName === 'w:jc') currentPara.align = mapAlign(attr(openTag, 'w:val'));
    else if (tagName === 'w:numId' && numPrDepth > 0) currentPara.numId = attr(openTag, 'w:val');
    else if (tagName === 'w:ilvl' && numPrDepth > 0) {
      const level = Number(attr(openTag, 'w:val'));
      if (Number.isInteger(level) && level >= 0 && level <= 8) currentPara.ilvl = level;
    }
  };

  const openElement = (tagName: string, rawAttrs: string): StackRole | undefined => {
    if (SKIPPED_TAGS.has(tagName)) {
      skipDepth++;
      return 'skip';
    }
    if (skipDepth > 0) return undefined;
    const openTag = `<${tagName}${rawAttrs}>`;
    if (tagName === 'w:tbl') {
      tableDepth++;
      if (tableDepth === 1 && !currentPara) {
        currentTable = { rows: [], truncated: false, currentRow: null, rowSkipped: false, currentCellParas: null, cellSkipped: false, cellChars: 0, cellParaText: null };
        return 'top-table';
      }
      return 'nested-table';
    }
    if (currentTable && tableDepth === 1) {
      if (tagName === 'w:tr' && currentTable.currentRow === null && !currentTable.rowSkipped) {
        if (currentTable.rows.length >= MAX_DOC_TABLE_ROWS) {
          currentTable.truncated = true;
          currentTable.rowSkipped = true;
        } else {
          currentTable.currentRow = [];
        }
        return 'top-row';
      }
      if (tagName === 'w:tc' && currentTable.currentRow !== null && currentTable.currentCellParas === null && !currentTable.cellSkipped) {
        if (currentTable.currentRow.length >= MAX_DOC_TABLE_COLS) {
          currentTable.truncated = true;
          currentTable.cellSkipped = true;
        } else {
          currentTable.currentCellParas = [];
          currentTable.cellChars = 0;
        }
        return 'top-cell';
      }
    }
    if (tagName === 'w:p') {
      if (tableDepth === 0 && !currentPara) {
        currentPara = { ilvl: 0, runs: [], charCount: 0, charLimitReached: false };
        return 'body-p';
      }
      if (currentTable && currentTable.currentCellParas !== null && currentTable.cellParaText === null) {
        currentTable.cellParaText = '';
        return 'cell-p';
      }
      return undefined;
    }
    if (currentTable && currentTable.cellParaText !== null) {
      if (tagName === 'w:t') { tDepth++; return 't'; }
      if (tagName === 'w:tab' && currentTable.cellChars <= MAX_DOC_CELL_CHARS) { currentTable.cellParaText += '\t'; currentTable.cellChars++; }
      else if ((tagName === 'w:br' || tagName === 'w:cr') && currentTable.cellChars <= MAX_DOC_CELL_CHARS) { currentTable.cellParaText += '\n'; currentTable.cellChars++; }
      return undefined;
    }
    if (!currentPara) return undefined;
    if (tagName === 'w:pPr' && rDepth === 0) { pPrDepth++; return 'pPr'; }
    if (tagName === 'w:numPr' && pPrDepth > 0 && rDepth === 0) { numPrDepth++; return 'numPr'; }
    if (pPrDepth > 0 && rDepth === 0) { applyParaProp(tagName, openTag); return undefined; }
    if (tagName === 'w:hyperlink') { hyperlinkDepth++; return 'hyperlink'; }
    if (tagName === 'w:r') { rDepth++; currentRunFmt = createRunFormat(hyperlinkDepth > 0); return 'r'; }
    if (tagName === 'w:rPr' && rDepth > 0 && pPrDepth === 0) { rPrDepth++; return 'rPr'; }
    if (rPrDepth > 0 && rDepth > 0 && pPrDepth === 0) { applyRunProp(tagName, openTag); return undefined; }
    if (tagName === 'w:drawing') { drawingDepth++; return 'drawing'; }
    if (tagName === 'a:blip' && drawingDepth > 0) { tryAddImage(attr(openTag, 'r:embed')); return undefined; }
    if (tagName === 'v:imagedata') { tryAddImage(attr(openTag, 'r:id')); return undefined; }
    if (tagName === 'w:t' && rDepth > 0) { tDepth++; return 't'; }
    if (rDepth > 0 && currentRunFmt) {
      if (tagName === 'w:tab') appendRunText(currentPara, '\t', currentRunFmt);
      else if (tagName === 'w:br' || tagName === 'w:cr') appendRunText(currentPara, '\n', currentRunFmt);
    }
    return undefined;
  };

  const closeRole = (role: StackRole | undefined) => {
    if (!role) return;
    if (role === 'skip') { skipDepth--; return; }
    if (role === 't') { tDepth--; return; }
    if (role === 'rPr') { rPrDepth--; return; }
    if (role === 'r') { rDepth--; currentRunFmt = rDepth > 0 ? currentRunFmt : null; return; }
    if (role === 'drawing') { drawingDepth--; return; }
    if (role === 'hyperlink') { hyperlinkDepth--; return; }
    if (role === 'numPr') { numPrDepth--; return; }
    if (role === 'pPr') { pPrDepth--; return; }
    if (role === 'body-p') {
      const built = currentPara ? finalizeParagraph(currentPara, ctx) : null;
      currentPara = null;
      if (built) pushBlock(built);
      return;
    }
    if (role === 'cell-p' && currentTable) {
      const text = currentTable.cellParaText ?? '';
      currentTable.cellParaText = null;
      if (text.trim().length > 0) currentTable.currentCellParas?.push(text);
      return;
    }
    if (role === 'top-cell' && currentTable) {
      if (currentTable.cellSkipped) {
        currentTable.cellSkipped = false;
      } else if (currentTable.currentRow && currentTable.currentCellParas) {
        let cellText = currentTable.currentCellParas.join('\n');
        if (cellText.length > MAX_DOC_CELL_CHARS) {
          cellText = `${cellText.slice(0, MAX_DOC_CELL_CHARS)}…`;
          currentTable.truncated = true;
        }
        currentTable.currentRow.push(cellText);
        currentTable.currentCellParas = null;
      }
      return;
    }
    if (role === 'top-row' && currentTable) {
      if (currentTable.rowSkipped) {
        currentTable.rowSkipped = false;
      } else if (currentTable.currentRow) {
        currentTable.rows.push(currentTable.currentRow);
        currentTable.currentRow = null;
      }
      return;
    }
    if (role === 'top-table') {
      tableDepth--;
      const tbl = currentTable;
      currentTable = null;
      if (tbl && tbl.rows.length > 0) {
        const block: DocxTable = { type: 'table', rows: tbl.rows };
        if (tbl.truncated) block.truncated = true;
        pushBlock(block);
      }
      return;
    }
    if (role === 'nested-table') tableDepth--;
  };

  tokenizeXml(source, (token) => {
    if (stopped) return false;
    if (token.type === 'text') {
      appendText(token.text);
      return !stopped;
    }
    if (token.type === 'open') {
      const role = openElement(token.tag, token.rawAttrs);
      if (token.selfClosing) closeRole(role);
      else stack.push({ tag: token.tag, role });
      return !stopped;
    }
    for (let i = stack.length - 1; i >= 0; i--) {
      if (stack[i].tag === token.tag) {
        while (stack.length > i) closeRole(stack.pop()?.role);
        break;
      }
    }
    return !stopped;
  });

  return { blocks, truncated };
}

/** 读取并解析 .docx / .docm 包，异常时返回带 error 的结果对象而不抛出 */
export async function previewDocument(file: string, size: number, mtimeMs: number): Promise<DocumentPreview> {
  try {
    const pkg = await openPackage(file, size, mtimeMs);
    const documentXml = await readPart(pkg, 'word/document.xml', MAX_DOCUMENT_XML_BYTES);
    if (!documentXml) throw new Error(t('不是有效的 Word 文档，或文件已损坏'));
    const rels = parseRels((await readPart(pkg, relsPathOf('word/document.xml'))) ?? '', 'word/document.xml');
    const stylesEntry = [...rels.values()].find((rel) => rel.type.endsWith('/styles'))?.target ?? 'word/styles.xml';
    const numberingEntry = [...rels.values()].find((rel) => rel.type.endsWith('/numbering'))?.target ?? 'word/numbering.xml';
    const [stylesXml, numberingXml] = await Promise.all([
      readPart(pkg, stylesEntry),
      readPart(pkg, numberingEntry),
    ]);
    const images = new Map<string, string>();
    for (const [id, rel] of rels) {
      if (rel.target.startsWith('word/') && !rel.target.includes('..') && isAllowedDocxImageExt(rel.target)) {
        images.set(id, rel.target);
      }
    }
    return parseDocumentXml(documentXml, {
      styles: parseStyles(stylesXml ?? ''),
      numbering: parseNumbering(numberingXml ?? ''),
      images,
    });
  } catch (error) {
    return { blocks: [], truncated: false, error: error instanceof Error ? error.message : String(error) };
  }
}

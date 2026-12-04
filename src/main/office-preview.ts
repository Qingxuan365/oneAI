import path from 'node:path';
import { setBoundedMap } from './fs-utils';
import { t } from './i18n';
import { attr, decodeXmlText } from './ooxml';
import { parseSlideLayout, type DeckPackageReader } from './pptx-layout';
import {
  extractDispImgId,
  isDispImgPlaceholder,
  parseDrawingImages,
  parseRichValueImages,
  parseWpsCellImages,
  type CellImageTarget,
} from './xlsx-images';
import { readZipDirectory, readZipEntry, streamZipEntryText, type ZipEntry } from './zip-reader';
import type { SheetData, SheetImage, SlideDeckPreview, SlidePreview, WorkbookPreview } from '../shared/types';

export { attr, decodeXmlText };

/**
 * Excel（.xlsx / .xlsm）与 PowerPoint（.pptx）的轻量只读预览：
 * 直接读 zip 里的 XML，不依赖第三方解析库，不执行宏，不写磁盘。
 * - 工作表流式解压，读够 MAX_SHEET_ROWS 行就停，不解压整张表
 * - 幻灯片只取标题、文字与图片引用，图片在卡片滚动到可见时再单独读取
 * 所有上限都可以在超出时给出「请用 Excel / PowerPoint 打开」的提示。
 */

export const MAX_WORKBOOK_FILE_BYTES = 100 * 1024 * 1024;
export const MAX_DECK_FILE_BYTES = 300 * 1024 * 1024;
export const MAX_SHEET_ROWS = 1000;
export const MAX_SHEET_COLS = 100;
export const MAX_SHEET_IMAGES = 100;
const MAX_ZIP_ENTRIES = 20000;
const MAX_XML_PART_BYTES = 8 * 1024 * 1024;
const MAX_SHARED_STRINGS_BYTES = 40 * 1024 * 1024;
const MAX_PENDING_SHEET_TEXT = 8 * 1024 * 1024;
const MAX_CELL_CHARS = 2000;
export const MAX_SLIDES = 200;
const MAX_SLIDE_LINES = 80;
const MAX_SLIDE_IMAGES = 4;
const MAX_SLIDE_IMAGE_BYTES = 5 * 1024 * 1024;
export const SLIDE_IMAGE_MIME: Record<string, string> = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.bmp': 'image/bmp', '.webp': 'image/webp', '.svg': 'image/svg+xml',
};
export const DECK_IMAGE_PREFIXES = ['ppt/', 'media/'] as const;
export const DOCX_IMAGE_PREFIXES = ['word/', 'media/'] as const;
export const WORKBOOK_IMAGE_PREFIXES = ['xl/', 'media/'] as const;

export function matchesAllowedPrefix(name: string, allowedPrefix: string | readonly string[]): boolean {
  const prefixes = typeof allowedPrefix === 'string' ? [allowedPrefix] : allowedPrefix;
  return prefixes.some((prefix) => Boolean(prefix) && name.startsWith(prefix));
}

export function officeKindOf(filePath: string): 'workbook' | 'deck' | 'document' | 'legacy-workbook' | 'legacy-deck' | 'legacy-document' | null {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.xlsx' || ext === '.xlsm') return 'workbook';
  if (ext === '.pptx' || ext === '.pptm') return 'deck';
  if (ext === '.docx' || ext === '.docm') return 'document';
  if (ext === '.xls') return 'legacy-workbook';
  if (ext === '.ppt') return 'legacy-deck';
  if (ext === '.doc') return 'legacy-document';
  return null;
}

// ---------- XML 小工具（只处理 Office 生成的规整 XML） ----------

/** 取出元素内所有 <t> / <a:t> 文本并拼接（跳过日文注音 rPh） */
function joinText(xml: string, tagName: 't' | 'a:t'): string {
  const body = xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '');
  const re = tagName === 't' ? /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g : /<a:t(?:\s[^>]*)?>([\s\S]*?)<\/a:t>/g;
  let out = '';
  for (let match = re.exec(body); match; match = re.exec(body)) out += decodeXmlText(match[1]);
  return out;
}

export function relsPathOf(partPath: string): string {
  return path.posix.join(path.posix.dirname(partPath), '_rels', `${path.posix.basename(partPath)}.rels`);
}

function safeDecodeUri(value: string): string {
  if (!value.includes('%')) return value;
  try { return decodeURIComponent(value); } catch { return value; }
}

export function parseRels(xml: string, basePart: string): Map<string, { target: string; type: string }> {
  const rels = new Map<string, { target: string; type: string }>();
  const baseDir = path.posix.dirname(basePart);
  for (const match of xml.matchAll(/<Relationship\b[^>]*>/g)) {
    const id = attr(match[0], 'Id');
    const target = attr(match[0], 'Target');
    if (!id || !target || attr(match[0], 'TargetMode') === 'External') continue;
    const normalized = safeDecodeUri(target.replace(/\\/g, '/'));
    const resolved = normalized.startsWith('/') ? normalized.slice(1) : path.posix.normalize(path.posix.join(baseDir, normalized));
    rels.set(id, { target: resolved, type: attr(match[0], 'Type') ?? '' });
  }
  return rels;
}

// ---------- zip 目录缓存 ----------

export interface OfficePackage {
  file: string;
  entries: Map<string, ZipEntry>;
}

const packageCache = new Map<string, Promise<OfficePackage>>();

export function openPackage(file: string, size: number, mtimeMs: number): Promise<OfficePackage> {
  const key = `${file}|${size}|${mtimeMs}`;
  const cached = packageCache.get(key);
  if (cached) return cached;
  const task = readZipDirectory(file, MAX_ZIP_ENTRIES).then((dir) => {
    const entries = new Map<string, ZipEntry>();
    for (const entry of dir.entries) if (!entry.isDir) entries.set(entry.name.replace(/^\/+/, ''), entry);
    return { file, entries };
  });
  task.catch(() => packageCache.delete(key));
  setBoundedMap(packageCache, key, task, 8);
  return task;
}

export async function readPart(pkg: OfficePackage, name: string, maxBytes = MAX_XML_PART_BYTES): Promise<string | null> {
  const entry = pkg.entries.get(name);
  if (!entry) return null;
  return (await readZipEntry(pkg.file, entry, maxBytes)).toString('utf8');
}

// ---------- Excel ----------

export interface WorkbookMeta {
  pkg: OfficePackage;
  sheets: { name: string; part: string }[];
  sharedStrings: string[];
  dateStyles: Set<number>;
  timeOnlyStyles: Set<number>;
  date1904: boolean;
  /** WPS 单元格内嵌图片（DISPIMG ID → 包内媒体路径） */
  wpsCellImages?: Map<string, CellImageTarget>;
  /** Excel 365 单元格内嵌图片（1-based vm → 包内媒体路径） */
  richValueImages?: Map<number, CellImageTarget>;
}

const BUILTIN_DATE_FORMATS = new Set([14, 15, 16, 17, 22, 27, 28, 29, 30, 31, 34, 35, 36, 50, 51, 52, 53, 54, 57, 58]);
const BUILTIN_TIME_FORMATS = new Set([18, 19, 20, 21, 32, 33, 45, 46, 47, 55, 56]);

/** 判断自定义数字格式是否为日期 / 时间（去掉引号里的文字、[颜色] 等方括号段后看是否含 y m d h s） */
export function classifyNumberFormat(code: string): 'date' | 'time' | null {
  const clean = code.replace(/"[^"]*"/g, '').replace(/\[[^\]]*\]/g, '').replace(/\\./g, '');
  if (/^general$/i.test(clean.trim())) return null;
  const hasDate = /[yd]/i.test(clean) || (/m/i.test(clean) && !/[hs]/i.test(clean));
  if (hasDate) return 'date';
  return /[hs]/i.test(clean) ? 'time' : null;
}

function parseStyles(xml: string | null): { dateStyles: Set<number>; timeOnlyStyles: Set<number> } {
  const dateStyles = new Set<number>();
  const timeOnlyStyles = new Set<number>();
  if (!xml) return { dateStyles, timeOnlyStyles };
  const custom = new Map<number, 'date' | 'time' | null>();
  for (const match of xml.matchAll(/<numFmt\b[^>]*>/g)) {
    const id = Number(attr(match[0], 'numFmtId'));
    const code = attr(match[0], 'formatCode') ?? '';
    if (Number.isFinite(id)) custom.set(id, classifyNumberFormat(code));
  }
  const cellXfs = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(xml)?.[1] ?? '';
  let index = 0;
  for (const match of cellXfs.matchAll(/<xf\b[^>]*>/g)) {
    const fmt = Number(attr(match[0], 'numFmtId') ?? '0');
    const kind = custom.has(fmt) ? custom.get(fmt) : BUILTIN_DATE_FORMATS.has(fmt) ? 'date' : BUILTIN_TIME_FORMATS.has(fmt) ? 'time' : null;
    if (kind === 'date') dateStyles.add(index);
    if (kind === 'time') timeOnlyStyles.add(index);
    index++;
  }
  return { dateStyles, timeOnlyStyles };
}

const pad = (value: number) => String(value).padStart(2, '0');

/** Excel 序列日期转文本：整数部分为日期，小数部分为时间；按 UTC 计算避免时区偏移 */
export function formatExcelDate(serial: number, date1904: boolean, timeOnly: boolean): string {
  if (!Number.isFinite(serial)) return String(serial);
  const totalSeconds = Math.round(serial * 86400);
  const seconds = ((totalSeconds % 86400) + 86400) % 86400;
  const time = `${pad(Math.floor(seconds / 3600))}:${pad(Math.floor((seconds % 3600) / 60))}:${pad(seconds % 60)}`;
  if (timeOnly) return time;
  const days = Math.floor(totalSeconds / 86400);
  // 1900 体系把 1900-02-29 当成存在的日期（Lotus 兼容），序号 60 之后要减一天
  const epoch = date1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 31);
  const offset = !date1904 && days >= 60 ? days - 1 : days;
  const date = new Date(epoch + offset * 86400000);
  const day = `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
  return seconds === 0 ? day : `${day} ${time}`;
}

function parseSharedStrings(xml: string | null): string[] {
  if (!xml) return [];
  const strings: string[] = [];
  for (const match of xml.matchAll(/<si>([\s\S]*?)<\/si>|<si\/>/g)) strings.push(match[1] ? joinText(match[1], 't') : '');
  return strings;
}

const workbookCache = new Map<string, Promise<WorkbookMeta>>();

function loadWorkbook(file: string, size: number, mtimeMs: number): Promise<WorkbookMeta> {
  const key = `${file}|${size}|${mtimeMs}`;
  const cached = workbookCache.get(key);
  if (cached) return cached;
  const task = (async (): Promise<WorkbookMeta> => {
    const pkg = await openPackage(file, size, mtimeMs);
    const workbookXml = await readPart(pkg, 'xl/workbook.xml');
    if (!workbookXml) throw new Error(t('不是有效的 Excel 文件，或文件已损坏'));
    const rels = parseRels((await readPart(pkg, 'xl/_rels/workbook.xml.rels')) ?? '', 'xl/workbook.xml');
    const sheets: { name: string; part: string }[] = [];
    for (const match of workbookXml.matchAll(/<sheet\b[^>]*>/g)) {
      const rel = rels.get(attr(match[0], 'r:id') ?? '');
      if (rel && pkg.entries.has(rel.target)) sheets.push({ name: attr(match[0], 'name') ?? `Sheet${sheets.length + 1}`, part: rel.target });
    }
    if (sheets.length === 0) throw new Error(t('这个 Excel 文件里没有可预览的工作表'));
    const sharedEntry = [...rels.values()].find((rel) => rel.type.endsWith('/sharedStrings'))?.target ?? 'xl/sharedStrings.xml';
    const stylesEntry = [...rels.values()].find((rel) => rel.type.endsWith('/styles'))?.target ?? 'xl/styles.xml';
    const cellImagesEntry = [...rels.values()].find((rel) => rel.type.toLowerCase().includes('cellimages'))?.target ?? 'xl/cellimages.xml';
    const metadataEntry = [...rels.values()].find((rel) => rel.type.endsWith('/sheetMetadata'))?.target ?? 'xl/metadata.xml';
    const richValuesEntry = [...rels.values()].find((rel) => rel.type.endsWith('/rdRichValue'))?.target ?? 'xl/richData/rdrichvalue.xml';
    const richStructEntry = [...rels.values()].find((rel) => rel.type.endsWith('/rdRichValueStructure'))?.target ?? 'xl/richData/rdrichvaluestructure.xml';
    const richRelEntry = [...rels.values()].find((rel) => rel.type.endsWith('/richValueRel'))?.target ?? 'xl/richData/richValueRel.xml';
    const sharedSize = pkg.entries.get(sharedEntry)?.size ?? 0;
    if (sharedSize > MAX_SHARED_STRINGS_BYTES) throw new Error(t('表格里的文本内容过多，无法预览'));
    const hasCellImages = pkg.entries.has(cellImagesEntry);
    const hasRichImages = pkg.entries.has(metadataEntry) && pkg.entries.has(richValuesEntry) && pkg.entries.has(richRelEntry);
    const [
      sharedXml,
      stylesXml,
      cellImagesXml,
      cellImagesRelsXml,
      metadataXml,
      richValuesXml,
      richStructXml,
      richRelXml,
      richRelRelsXml,
    ] = await Promise.all([
      readPart(pkg, sharedEntry, MAX_SHARED_STRINGS_BYTES),
      readPart(pkg, stylesEntry),
      hasCellImages ? readPart(pkg, cellImagesEntry) : Promise.resolve(null),
      hasCellImages ? readPart(pkg, relsPathOf(cellImagesEntry)) : Promise.resolve(null),
      hasRichImages ? readPart(pkg, metadataEntry) : Promise.resolve(null),
      hasRichImages ? readPart(pkg, richValuesEntry) : Promise.resolve(null),
      hasRichImages ? readPart(pkg, richStructEntry) : Promise.resolve(null),
      hasRichImages ? readPart(pkg, richRelEntry) : Promise.resolve(null),
      hasRichImages ? readPart(pkg, relsPathOf(richRelEntry)) : Promise.resolve(null),
    ]);
    const wpsCellImages = hasCellImages
      ? parseWpsCellImages(cellImagesXml, parseRels(cellImagesRelsXml ?? '', cellImagesEntry), WORKBOOK_IMAGE_PREFIXES, SLIDE_IMAGE_MIME)
      : new Map<string, CellImageTarget>();
    const richValueImages = hasRichImages
      ? parseRichValueImages(
        metadataXml,
        richValuesXml,
        richStructXml,
        richRelXml,
        parseRels(richRelRelsXml ?? '', richRelEntry),
        WORKBOOK_IMAGE_PREFIXES,
        SLIDE_IMAGE_MIME,
      )
      : new Map<number, CellImageTarget>();
    return {
      pkg,
      sheets,
      sharedStrings: parseSharedStrings(sharedXml),
      ...parseStyles(stylesXml),
      date1904: /<workbookPr\b[^>]*\sdate1904="(1|true)"/.test(workbookXml),
      wpsCellImages,
      richValueImages,
    };
  })();
  task.catch(() => workbookCache.delete(key));
  // 共享字符串可能较大，只缓存最近 3 个工作簿
  setBoundedMap(workbookCache, key, task, 3);
  return task;
}

/** 列字母转 0-based 序号：A → 0，AA → 26 */
export function columnIndex(ref: string): number {
  let index = 0;
  for (const char of ref) {
    const code = char.charCodeAt(0);
    if (code < 65 || code > 90) break;
    index = index * 26 + (code - 64);
  }
  return index - 1;
}

function cellText(cell: string, meta: WorkbookMeta): string {
  const type = attr(cell, 't');
  const value = /<v>([\s\S]*?)<\/v>/.exec(cell)?.[1];
  let text: string;
  if (type === 's') text = meta.sharedStrings[Number(value)] ?? '';
  else if (type === 'inlineStr') text = joinText(cell, 't');
  else if (value === undefined || value === '') {
    // 没有缓存结果的公式（例如由脚本生成、从未在 Excel 里打开过）显示公式本身
    const formula = /<f(?:\s[^>]*)?>([\s\S]*?)<\/f>/.exec(cell)?.[1];
    text = formula ? `=${decodeXmlText(formula)}` : '';
  }
  else if (type === 'b') text = value === '1' ? 'TRUE' : 'FALSE';
  else if (type === 'str' || type === 'e') text = decodeXmlText(value);
  else {
    const number = Number(value);
    const style = Number(attr(cell, 's') ?? '-1');
    if (meta.dateStyles.has(style)) text = formatExcelDate(number, meta.date1904, false);
    else if (meta.timeOnlyStyles.has(style)) text = formatExcelDate(number, meta.date1904, true);
    // Excel 存的是 17 位有效数字，按 15 位显示去掉 0.30000000000000004 这类浮点尾巴
    else text = Number.isFinite(number) ? String(Number(number.toPrecision(15))) : value;
  }
  return text.length > MAX_CELL_CHARS ? `${text.slice(0, MAX_CELL_CHARS)}…` : text;
}

function pushSheetImage(data: SheetData, image: SheetImage): void {
  const list = data.images ?? (data.images = []);
  if (list.length >= MAX_SHEET_IMAGES) {
    data.truncatedImages = true;
    return;
  }
  list.push(image);
}

/** 解析工作表 XML 片段里的完整 <row>，返回是否需要继续读 */
export function parseSheetRows(xml: string, meta: WorkbookMeta, data: SheetData): boolean {
  const wpsImages = meta.wpsCellImages;
  const richImages = meta.richValueImages;
  for (const match of xml.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const rowNumber = Number(attr(match[0].slice(0, match[0].indexOf('>') + 1), 'r') ?? data.rows.length + 1);
    // 中间跳过的空行补成空数组，保持行号一致
    while (data.rows.length < rowNumber - 1 && data.rows.length < MAX_SHEET_ROWS) data.rows.push([]);
    if (data.rows.length >= MAX_SHEET_ROWS) { data.truncatedRows = true; return false; }
    const rowIndex = data.rows.length;
    const row: string[] = [];
    const body = match[2] ?? '';
    let next = 0;
    for (const cellMatch of body.matchAll(/<c\b[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g)) {
      const cell = cellMatch[0];
      const openTag = cell.slice(0, cell.indexOf('>') + 1);
      const ref = attr(openTag, 'r');
      const col = ref ? columnIndex(ref) : next;
      next = col + 1;
      if (col >= MAX_SHEET_COLS) { data.truncatedCols = true; continue; }
      if (col < 0) continue;

      let text = cellText(cell, meta);
      let cellImage: CellImageTarget | undefined;
      if (richImages && richImages.size > 0) {
        const vm = Number(attr(openTag, 'vm'));
        if (Number.isInteger(vm) && vm > 0) cellImage = richImages.get(vm);
      }
      if (!cellImage && wpsImages && wpsImages.size > 0) {
        const formula = /<f(?:\s[^>]*)?>([\s\S]*?)<\/f>/.exec(cell)?.[1];
        const dispId = (formula ? extractDispImgId(decodeXmlText(formula)) : null) ?? extractDispImgId(text);
        if (dispId) {
          cellImage = wpsImages.get(dispId);
          if (cellImage && isDispImgPlaceholder(text)) text = '';
        }
      }
      if (cellImage) {
        if (attr(openTag, 't') === 'e' && text === '#VALUE!') text = '';
        pushSheetImage(data, {
          row: rowIndex,
          col,
          entry: cellImage.entry,
          kind: 'cell',
          ...(cellImage.name ? { name: cellImage.name } : {}),
        });
        while (row.length <= col) row.push('');
        if (text !== '') row[col] = text;
        continue;
      }
      if (text === '') continue;
      while (row.length < col) row.push('');
      row[col] = text;
    }
    data.rows.push(row);
  }
  return data.rows.length < MAX_SHEET_ROWS;
}

async function readSheetDrawings(meta: WorkbookMeta, sheetPart: string, data: SheetData): Promise<void> {
  const relsXml = await readPart(meta.pkg, relsPathOf(sheetPart));
  if (!relsXml) return;
  const rels = parseRels(relsXml, sheetPart);
  const drawingParts = [...rels.values()]
    .filter((rel) => rel.type.endsWith('/drawing') && meta.pkg.entries.has(rel.target))
    .map((rel) => rel.target);
  for (const drawingPart of drawingParts) {
    const [drawingXml, drawingRelsXml] = await Promise.all([
      readPart(meta.pkg, drawingPart),
      readPart(meta.pkg, relsPathOf(drawingPart)),
    ]);
    if (!drawingXml) continue;
    const drawingRels = parseRels(drawingRelsXml ?? '', drawingPart);
    const parsed = parseDrawingImages(drawingXml, drawingRels, WORKBOOK_IMAGE_PREFIXES, SLIDE_IMAGE_MIME);
    for (const img of parsed) {
      if (img.row !== undefined && img.col !== undefined) {
        if (img.row >= MAX_SHEET_ROWS || img.col >= MAX_SHEET_COLS) {
          data.truncatedImages = true;
          continue;
        }
        pushSheetImage(data, img);
        if (data.images && data.images[data.images.length - 1] === img) {
          while (data.rows.length <= img.row) data.rows.push([]);
          const targetRow = data.rows[img.row];
          while (targetRow.length <= img.col) targetRow.push('');
        }
      } else {
        pushSheetImage(data, img);
      }
    }
  }
}

async function readSheet(meta: WorkbookMeta, index: number): Promise<SheetData> {
  const sheet = meta.sheets[index];
  const entry = sheet ? meta.pkg.entries.get(sheet.part) : undefined;
  const data: SheetData = { rows: [], truncatedRows: false, truncatedCols: false };
  if (!entry) return { ...data, error: t('找不到这个工作表') };
  let pending = '';
  let sawDimension = false;
  await streamZipEntryText(meta.pkg.file, entry, (text) => {
    pending += text;
    if (!sawDimension) {
      const dimension = /<dimension\b[^>]*\sref="[A-Z]+\d+:[A-Z]+(\d+)"/.exec(pending);
      if (dimension) { data.totalRows = Number(dimension[1]); sawDimension = true; }
      else if (pending.includes('<sheetData')) sawDimension = true;
    }
    const cut = pending.lastIndexOf('</row>');
    if (cut >= 0) {
      const complete = pending.slice(0, cut + 6);
      pending = pending.slice(cut + 6);
      if (!parseSheetRows(complete, meta, data)) return false;
    } else if (pending.length > MAX_PENDING_SHEET_TEXT) {
      throw new Error(t('工作表内容异常，无法预览'));
    }
    if (pending.includes('</sheetData>')) {
      parseSheetRows(pending, meta, data);
      return false;
    }
    return true;
  });
  if (pending && !pending.includes('</sheetData>') && data.rows.length < MAX_SHEET_ROWS) parseSheetRows(pending, meta, data);
  // 流式读取可能提前结束，直接经工作表 rels 解析关联的 drawing 浮动图片
  await readSheetDrawings(meta, sheet.part, data);
  // 去掉末尾既无文字也无图片的空行
  let lastImageRow = -1;
  for (const img of data.images ?? []) {
    if (img.row !== undefined && img.row > lastImageRow) lastImageRow = img.row;
  }
  while (data.rows.length > lastImageRow + 1 && data.rows[data.rows.length - 1].length === 0) data.rows.pop();
  if (data.totalRows !== undefined && data.totalRows > data.rows.length) data.truncatedRows = data.truncatedRows || data.totalRows > MAX_SHEET_ROWS;
  return data;
}

export async function previewWorkbook(file: string, size: number, mtimeMs: number, sheetIndex = 0): Promise<WorkbookPreview> {
  try {
    const meta = await loadWorkbook(file, size, mtimeMs);
    const active = Math.min(Math.max(0, Math.floor(sheetIndex) || 0), meta.sheets.length - 1);
    const data = await readSheet(meta, active).catch((error: unknown) => ({
      rows: [], truncatedRows: false, truncatedCols: false, error: error instanceof Error ? error.message : String(error),
    }));
    return { sheets: meta.sheets.map((sheet) => sheet.name), active, data };
  } catch (error) {
    return { sheets: [], active: 0, data: { rows: [], truncatedRows: false, truncatedCols: false }, error: error instanceof Error ? error.message : String(error) };
  }
}

// ---------- PowerPoint ----------

function slideText(xml: string): { title: string; lines: string[] } {
  let title = '';
  const lines: string[] = [];
  const shapes = xml.match(/<p:sp\b[\s\S]*?<\/p:sp>|<p:graphicFrame\b[\s\S]*?<\/p:graphicFrame>/g) ?? [];
  for (const shape of shapes) {
    const isTitle = /<p:ph\b[^>]*\stype="(title|ctrTitle)"/.test(shape);
    for (const paragraph of shape.match(/<a:p\b[\s\S]*?<\/a:p>/g) ?? []) {
      const text = joinText(paragraph, 'a:t').replace(/\s+/g, ' ').trim();
      if (!text) continue;
      if (isTitle && !title) { title = text; continue; }
      if (lines.length < MAX_SLIDE_LINES) lines.push(text.length > 400 ? `${text.slice(0, 400)}…` : text);
    }
  }
  return { title, lines };
}

export async function previewDeck(file: string, size: number, mtimeMs: number): Promise<SlideDeckPreview> {
  try {
    const pkg = await openPackage(file, size, mtimeMs);
    const presentation = await readPart(pkg, 'ppt/presentation.xml');
    if (!presentation) throw new Error(t('不是有效的 PowerPoint 文件，或文件已损坏'));
    const rels = parseRels((await readPart(pkg, 'ppt/_rels/presentation.xml.rels')) ?? '', 'ppt/presentation.xml');
    const slideSize = /<p:sldSz\b[^>]*>/.exec(presentation)?.[0] ?? '';
    const cx = Number(attr(slideSize, 'cx'));
    const cy = Number(attr(slideSize, 'cy'));
    const aspect = cx > 0 && cy > 0 ? cx / cy : 16 / 9;
    const parts = [...presentation.matchAll(/<p:sldId\b[^>]*>/g)]
      .map((match) => rels.get(attr(match[0], 'r:id') ?? '')?.target)
      .filter((part): part is string => Boolean(part && pkg.entries.has(part)));
    const deckReader: DeckPackageReader = {
      entries: pkg.entries,
      readPart: (name) => readPart(pkg, name),
      parseRels,
      relsPathOf,
      imageMimes: SLIDE_IMAGE_MIME,
    };
    const slides: SlidePreview[] = [];
    for (const [index, part] of parts.slice(0, MAX_SLIDES).entries()) {
      try {
        const xml = (await readPart(pkg, part)) ?? '';
        const layout = await parseSlideLayout(pkg, deckReader, presentation, part, xml, MAX_SLIDE_IMAGES);
        let images = layout.images;
        if (!images) {
          const slideRels = parseRels((await readPart(pkg, relsPathOf(part))) ?? '', part);
          images = [];
          for (const blip of xml.matchAll(/<(?:a:blip|asvg:svgBlip)\b[^>]*\sr:embed="([^"]+)"/g)) {
            const target = slideRels.get(blip[1])?.target;
            if (target && SLIDE_IMAGE_MIME[path.posix.extname(target).toLowerCase()] && !images.includes(target)) images.push(target);
            if (images.length >= MAX_SLIDE_IMAGES) break;
          }
        }
        const slide: SlidePreview = { index: index + 1, ...slideText(xml), images };
        if (layout.elements !== undefined) slide.elements = layout.elements;
        if (layout.background !== undefined) slide.background = layout.background;
        slides.push(slide);
      } catch {
        slides.push({ index: index + 1, title: '', lines: [t('这一页无法读取')], images: [] });
      }
    }
    return { slides, total: parts.length, truncated: parts.length > MAX_SLIDES, aspect };
  } catch (error) {
    return { slides: [], total: 0, truncated: false, aspect: 16 / 9, error: error instanceof Error ? error.message : String(error) };
  }
}

/** 按需读取幻灯片或文档里的一张图片，返回 data URL；只允许指定前缀下的包内图片且有大小上限 */
export async function readDeckImage(
  file: string,
  size: number,
  mtimeMs: number,
  entryName: string,
  allowedPrefix: string | readonly string[] = 'ppt/',
): Promise<string | null> {
  const name = String(entryName || '');
  const mime = SLIDE_IMAGE_MIME[path.posix.extname(name).toLowerCase()];
  if (!mime || !matchesAllowedPrefix(name, allowedPrefix) || name.includes('..')) return null;
  try {
    const pkg = await openPackage(file, size, mtimeMs);
    const entry = pkg.entries.get(name);
    if (!entry || entry.size > MAX_SLIDE_IMAGE_BYTES) return null;
    const bytes = await readZipEntry(file, entry, MAX_SLIDE_IMAGE_BYTES);
    return `data:${mime};base64,${bytes.toString('base64')}`;
  } catch {
    return null;
  }
}

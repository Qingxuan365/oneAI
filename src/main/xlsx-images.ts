import path from 'node:path';
import type { SheetImage } from '../shared/types';
import { parseXml, type XmlNode } from './ooxml';

export type RelMap = Map<string, { target: string; type: string }>;

export interface CellImageTarget {
  entry: string;
  name?: string;
}

const DISPIMG_RE = /(?:_xlfn\.)?DISPIMG\s*\(\s*["']([^"']+)["']/i;
const DISPIMG_ONLY_RE = /^\s*=?\s*(?:_xlfn\.)?DISPIMG\s*\(/i;

function localName(tag: string): string {
  const idx = tag.indexOf(':');
  return idx >= 0 ? tag.slice(idx + 1) : tag;
}

function findChild(node: XmlNode | null | undefined, name: string): XmlNode | undefined {
  return node?.children.find((item) => localName(item.tag) === name);
}

function findChildren(node: XmlNode | null | undefined, name: string): XmlNode[] {
  if (!node) return [];
  return node.children.filter((item) => localName(item.tag) === name);
}

function findAttrByLocal(node: XmlNode | undefined, name: string): string | undefined {
  if (!node) return undefined;
  if (node.attrs[name] !== undefined) return node.attrs[name];
  const suffix = `:${name}`;
  for (const [key, value] of Object.entries(node.attrs)) {
    if (key.endsWith(suffix)) return value;
  }
  return undefined;
}

function isAllowedWorkbookImage(
  target: string | undefined,
  allowedPrefixes: readonly string[],
  imageMimes: Record<string, string>,
): target is string {
  if (!target || target.includes('..')) return false;
  if (!allowedPrefixes.some((prefix) => target.startsWith(prefix))) return false;
  return Boolean(imageMimes[path.posix.extname(target).toLowerCase()]);
}

function extractBlipImage(
  blipFill: XmlNode | undefined,
  rels: RelMap,
  allowedPrefixes: readonly string[],
  imageMimes: Record<string, string>,
): string | undefined {
  const blip = findChild(blipFill, 'blip');
  if (!blip) return undefined;
  let svgRid: string | undefined;
  for (const ext of findChild(blip, 'extLst')?.children ?? []) {
    const svgNode = ext.children.find((item) => localName(item.tag) === 'svgBlip');
    const rid = findAttrByLocal(svgNode, 'embed');
    if (rid) {
      svgRid = rid;
      break;
    }
  }
  const svgTarget = svgRid ? rels.get(svgRid)?.target : undefined;
  const mainRid = findAttrByLocal(blip, 'embed');
  const mainTarget = mainRid ? rels.get(mainRid)?.target : undefined;
  if (isAllowedWorkbookImage(svgTarget, allowedPrefixes, imageMimes)) return svgTarget;
  if (isAllowedWorkbookImage(mainTarget, allowedPrefixes, imageMimes)) return mainTarget;
  return undefined;
}

function extractPicInfo(
  picNode: XmlNode,
  rels: RelMap,
  allowedPrefixes: readonly string[],
  imageMimes: Record<string, string>,
): { id?: string; name?: string; entry?: string } {
  const cNvPr = findChild(findChild(picNode, 'nvPicPr'), 'cNvPr');
  const id = cNvPr?.attrs.name?.trim() || undefined;
  const descr = cNvPr?.attrs.descr?.trim() || undefined;
  const entry = extractBlipImage(findChild(picNode, 'blipFill'), rels, allowedPrefixes, imageMimes);
  return { id, name: descr || id, entry };
}

function collectPics(node: XmlNode, out: XmlNode[], depth = 0): void {
  if (depth > 12) return;
  for (const child of node.children) {
    const lname = localName(child.tag);
    if (lname === 'pic') {
      out.push(child);
    } else if (lname === 'grpSp' || lname === 'AlternateContent' || lname === 'Choice') {
      collectPics(child, out, depth + 1);
    }
  }
}

/** 从 WPS 公式或缓存值中提取 DISPIMG 的图片 ID（例如 ID_9A3F...） */
export function extractDispImgId(text: string): string | null {
  const match = DISPIMG_RE.exec(text);
  return match?.[1] ?? null;
}

/** 判断单元格文字是否仅为 WPS 的 DISPIMG 占位公式 */
export function isDispImgPlaceholder(text: string): boolean {
  return DISPIMG_ONLY_RE.test(text);
}

/** 解析 WPS 嵌入单元格图片表（xl/cellimages.xml）：图片 ID → 包内媒体路径 */
export function parseWpsCellImages(
  xml: string | null,
  rels: RelMap,
  allowedPrefixes: readonly string[],
  imageMimes: Record<string, string>,
): Map<string, CellImageTarget> {
  const result = new Map<string, CellImageTarget>();
  if (!xml) return result;
  const root = parseXml(xml);
  if (!root) return result;
  const pics: XmlNode[] = [];
  for (const item of root.children) {
    if (localName(item.tag) === 'cellImage') collectPics(item, pics);
    else if (localName(item.tag) === 'pic') pics.push(item);
  }
  for (const pic of pics) {
    const info = extractPicInfo(pic, rels, allowedPrefixes, imageMimes);
    if (info.id && info.entry) {
      const displayName = info.name && info.name !== info.id ? info.name : undefined;
      result.set(info.id, displayName ? { entry: info.entry, name: displayName } : { entry: info.entry });
    }
  }
  return result;
}

/**
 * 解析 Excel 365 单元格内嵌图片（Rich Data）：
 * 单元格 vm（1-based）→ metadata.xml valueMetadata → rdrichvalue.xml → richValueRel.xml → xl/media/*
 */
export function parseRichValueImages(
  metadataXml: string | null,
  richValuesXml: string | null,
  structuresXml: string | null,
  richValueRelXml: string | null,
  richValueRelRels: RelMap,
  allowedPrefixes: readonly string[],
  imageMimes: Record<string, string>,
): Map<number, CellImageTarget> {
  const result = new Map<number, CellImageTarget>();
  if (!metadataXml || !richValuesXml || !richValueRelXml) return result;

  const relRoot = parseXml(richValueRelXml);
  const metaRoot = parseXml(metadataXml);
  const rvRoot = parseXml(richValuesXml);
  if (!relRoot || !metaRoot || !rvRoot) return result;

  // 1. richValueRel.xml：0-based relIndex → 包内图片路径
  const relEntries: Array<string | undefined> = [];
  for (const relNode of findChildren(relRoot, 'rel')) {
    const rid = findAttrByLocal(relNode, 'id');
    const target = rid ? richValueRelRels.get(rid)?.target : undefined;
    relEntries.push(isAllowedWorkbookImage(target, allowedPrefixes, imageMimes) ? target : undefined);
  }
  if (relEntries.every((item) => !item)) return result;

  // 2. rdrichvaluestructure.xml（可选）：找到每个结构中 LocalImageIdentifier 与 AltText 的字段位置
  const structInfo = new Map<number, { imageKeyIndex: number; altKeyIndex: number }>();
  if (structuresXml) {
    const structRoot = parseXml(structuresXml);
    if (structRoot) {
      let sIndex = 0;
      for (const sNode of findChildren(structRoot, 's')) {
        const keys = findChildren(sNode, 'k');
        let imageKeyIndex = -1;
        let altKeyIndex = -1;
        keys.forEach((kNode, idx) => {
          const keyName = kNode.attrs.n ?? '';
          if (keyName === '_rvRel:LocalImageIdentifier' || keyName.endsWith(':LocalImageIdentifier')) imageKeyIndex = idx;
          else if (keyName === 'AltText' || keyName === 'Text') altKeyIndex = idx;
        });
        if (imageKeyIndex >= 0) structInfo.set(sIndex, { imageKeyIndex, altKeyIndex });
        sIndex++;
      }
    }
  }

  // 3. rdrichvalue.xml：0-based rvIndex → { entry, name }
  const rvTargets = new Map<number, CellImageTarget>();
  let rvIndex = 0;
  for (const rvNode of findChildren(rvRoot, 'rv')) {
    const sIdx = Number(rvNode.attrs.s ?? '0');
    const values = findChildren(rvNode, 'v');
    const info = structInfo.get(sIdx);
    const imgFieldIdx = info ? info.imageKeyIndex : (structInfo.size === 0 ? 0 : -1);
    if (imgFieldIdx >= 0 && imgFieldIdx < values.length) {
      const relIdx = Number(values[imgFieldIdx].text.trim());
      const entry = Number.isInteger(relIdx) && relIdx >= 0 ? relEntries[relIdx] : undefined;
      if (entry) {
        const alt = info && info.altKeyIndex >= 0 && info.altKeyIndex < values.length
          ? values[info.altKeyIndex].text.trim() || undefined
          : undefined;
        rvTargets.set(rvIndex, alt ? { entry, name: alt } : { entry });
      }
    }
    rvIndex++;
  }
  if (rvTargets.size === 0) return result;

  // 4. metadata.xml valueMetadata：1-based vm → rvIndex → target
  const valueMeta = findChild(metaRoot, 'valueMetadata');
  let vm = 1;
  for (const bkNode of findChildren(valueMeta, 'bk')) {
    for (const rcNode of findChildren(bkNode, 'rc')) {
      const rvIdx = Number(rcNode.attrs.v);
      const target = Number.isInteger(rvIdx) ? rvTargets.get(rvIdx) : undefined;
      if (target) {
        result.set(vm, target);
        break;
      }
    }
    vm++;
  }
  return result;
}

function parseAnchorCoord(anchorNode: XmlNode): { row: number; col: number } | null {
  const from = findChild(anchorNode, 'from');
  if (!from) return null;
  const colText = findChild(from, 'col')?.text.trim();
  const rowText = findChild(from, 'row')?.text.trim();
  if (!colText || !rowText) return null;
  const col = Number(colText);
  const row = Number(rowText);
  if (!Number.isInteger(col) || !Number.isInteger(row) || col < 0 || row < 0) return null;
  return { row, col };
}

/** 解析工作表关联的 drawing XML（xl/drawings/drawing*.xml）里的浮动图片 */
export function parseDrawingImages(
  xml: string | null,
  rels: RelMap,
  allowedPrefixes: readonly string[],
  imageMimes: Record<string, string>,
): SheetImage[] {
  if (!xml) return [];
  const root = parseXml(xml);
  if (!root) return [];
  const images: SheetImage[] = [];
  for (const anchor of root.children) {
    const lname = localName(anchor.tag);
    if (lname !== 'twoCellAnchor' && lname !== 'oneCellAnchor' && lname !== 'absoluteAnchor') continue;
    const coord = lname === 'absoluteAnchor' ? null : parseAnchorCoord(anchor);
    const pics: XmlNode[] = [];
    collectPics(anchor, pics);
    for (const pic of pics) {
      const info = extractPicInfo(pic, rels, allowedPrefixes, imageMimes);
      if (!info.entry) continue;
      const item: SheetImage = { entry: info.entry, kind: 'floating' };
      if (coord) {
        item.row = coord.row;
        item.col = coord.col;
      }
      if (info.name) item.name = info.name;
      images.push(item);
    }
  }
  return images;
}

import path from 'node:path';
import type { SlideElement, SlidePreview, SlideTextBody } from '../shared/types';
import { boolAttr, childOf, numAttr, parseXml, type XmlNode } from './ooxml';
import { parseCustomGeometry } from './pptx-geometry';
import { parseTextBody, type TextStyleChain } from './pptx-text';
import {
  DEFAULT_COLOR_MAP,
  DEFAULT_SLIDE_CX,
  DEFAULT_SLIDE_CY,
  parseColorMap,
  parseGradient,
  parseLine,
  parseTextStyleList,
  parseThemeXml,
  resolveColorInContainer,
  resolveColorMapOverride,
  type ColorMap,
  type TextStyleLevels,
  type ThemeData,
} from './pptx-theme';

export const MAX_SLIDE_ELEMENTS = 400;
const MAX_GROUP_DEPTH = 16;

type RelMap = Map<string, { target: string; type: string }>;

export interface DeckPackageReader {
  entries: Map<string, unknown>;
  readPart: (name: string) => Promise<string | null>;
  parseRels: (xml: string, basePart: string) => RelMap;
  relsPathOf: (partPath: string) => string;
  imageMimes: Record<string, string>;
}

interface RawXfrm {
  x: number;
  y: number;
  w: number;
  h: number;
  rotate?: number;
  flipH?: true;
  flipV?: true;
}

interface AffineTransform {
  ax: number;
  bx: number;
  ay: number;
  by: number;
}

interface PhRef {
  idx?: string;
  type?: string;
}

interface PlaceholderEntry extends PhRef {
  xfrm?: RawXfrm;
  lstStyle: TextStyleLevels;
  geometry?: SlideElement['geometry'];
  radiusRatio?: number;
}

interface MasterData {
  theme: ThemeData;
  clrMap: ColorMap;
  titleStyle: TextStyleLevels;
  bodyStyle: TextStyleLevels;
  otherStyle: TextStyleLevels;
  defaultTextStyle: TextStyleLevels;
  placeholders: PlaceholderEntry[];
  spTree?: XmlNode;
  bgNode?: XmlNode;
  rels: RelMap;
}

interface LayoutData {
  master: MasterData | null;
  clrMap: ColorMap;
  showMasterSp: boolean;
  placeholders: PlaceholderEntry[];
  spTree?: XmlNode;
  bgNode?: XmlNode;
  rels: RelMap;
}

interface DeckContext {
  reader: DeckPackageReader;
  slideCx: number;
  slideCy: number;
  defaultTextStyleNode?: XmlNode;
  themes: Map<string, Promise<ThemeData>>;
  masters: Map<string, Promise<MasterData | null>>;
  layouts: Map<string, Promise<LayoutData | null>>;
}

const deckContextCache = new WeakMap<object, Promise<DeckContext>>();

function isAllowedSlideImage(target: string | undefined, imageMimes: Record<string, string>): target is string {
  if (!target || target.includes('..')) return false;
  return Boolean(imageMimes[path.posix.extname(target).toLowerCase()]);
}

function parseXfrm(xfrmNode: XmlNode | undefined): RawXfrm | undefined {
  if (!xfrmNode) return undefined;
  const off = childOf(xfrmNode, 'a:off');
  const ext = childOf(xfrmNode, 'a:ext');
  const x = numAttr(off, 'x');
  const y = numAttr(off, 'y');
  const w = numAttr(ext, 'cx');
  const h = numAttr(ext, 'cy');
  if (x === undefined || y === undefined || w === undefined || h === undefined) return undefined;
  const result: RawXfrm = { x, y, w, h };
  const rot = numAttr(xfrmNode, 'rot');
  if (rot !== undefined && rot !== 0) result.rotate = rot / 60000;
  if (boolAttr(xfrmNode, 'flipH') === true) result.flipH = true;
  if (boolAttr(xfrmNode, 'flipV') === true) result.flipV = true;
  return result;
}

function parseGeometry(spPr: XmlNode | undefined): { geometry: SlideElement['geometry']; radiusRatio?: number } {
  const prstGeom = childOf(spPr, 'a:prstGeom');
  const prst = prstGeom?.attrs.prst;
  if (prst === 'roundRect') {
    const avLst = childOf(prstGeom, 'a:avLst');
    const gd = avLst?.children.find((item) => item.tag === 'a:gd' && item.attrs.name === 'adj') ?? childOf(avLst, 'a:gd');
    const match = /^val\s+(-?\d+(?:\.\d+)?)/.exec((gd?.attrs.fmla ?? '').trim());
    const adj = match ? Math.min(50000, Math.max(0, Number(match[1]))) : 16667;
    return { geometry: 'roundRect', radiusRatio: adj / 100000 };
  }
  if (prst === 'ellipse' || prst === 'line' || prst === 'rect') return { geometry: prst };
  return { geometry: 'rect' };
}

function parsePhRef(container: XmlNode): PhRef | undefined {
  const nv = childOf(container, 'p:nvSpPr') ?? childOf(container, 'p:nvPicPr') ?? childOf(container, 'p:nvGraphicFramePr');
  const ph = childOf(childOf(nv, 'p:nvPr'), 'p:ph');
  return ph ? { idx: ph.attrs.idx, type: ph.attrs.type } : undefined;
}

function collectPlaceholders(
  spTree: XmlNode | undefined,
  slideCx: number,
  theme: ThemeData,
  clrMap: ColorMap,
): PlaceholderEntry[] {
  const list: PlaceholderEntry[] = [];
  if (!spTree) return list;
  for (const child of spTree.children) {
    if (child.tag !== 'p:sp' && child.tag !== 'p:pic' && child.tag !== 'p:graphicFrame') continue;
    const ph = parsePhRef(child);
    if (!ph) continue;
    const spPr = childOf(child, 'p:spPr');
    const xfrm = parseXfrm(childOf(spPr, 'a:xfrm') ?? childOf(child, 'p:xfrm'));
    const lstStyle = parseTextStyleList(childOf(childOf(child, 'p:txBody'), 'a:lstStyle'), slideCx, theme, clrMap);
    const geom = spPr && (childOf(spPr, 'a:prstGeom') || childOf(spPr, 'a:custGeom')) ? parseGeometry(spPr) : undefined;
    list.push({ ...ph, xfrm, lstStyle, geometry: geom?.geometry, radiusRatio: geom?.radiusRatio });
  }
  return list;
}

function findLayoutPlaceholder(list: PlaceholderEntry[], ph: PhRef): PlaceholderEntry | undefined {
  if (ph.idx !== undefined) {
    const byIdx = list.find((item) => item.idx === ph.idx);
    if (byIdx) return byIdx;
  }
  if (ph.type !== undefined) {
    const byType = list.find((item) => item.type === ph.type);
    if (byType) return byType;
    if (ph.type === 'ctrTitle') return list.find((item) => item.type === 'title');
    if (ph.type === 'subTitle') return list.find((item) => item.type === 'body');
  }
  return undefined;
}

function findMasterPlaceholder(list: PlaceholderEntry[], ph: PhRef): PlaceholderEntry | undefined {
  const effectiveType = ph.type ?? (ph.idx !== undefined ? 'body' : undefined);
  if (!effectiveType) return undefined;
  const exact = list.find((item) => item.type === effectiveType);
  if (exact) return exact;
  if (effectiveType === 'ctrTitle') return list.find((item) => item.type === 'title');
  if (effectiveType === 'subTitle' || effectiveType === 'obj') return list.find((item) => item.type === 'body');
  return undefined;
}

function selectMasterTxStyle(master: MasterData | null, ph: PhRef | undefined): TextStyleLevels | undefined {
  if (!master || !ph) return undefined;
  const effectiveType = ph.type ?? (ph.idx !== undefined ? 'body' : undefined);
  if (effectiveType === 'title' || effectiveType === 'ctrTitle') return master.titleStyle;
  if (effectiveType === 'body' || effectiveType === 'obj' || !effectiveType) return master.bodyStyle;
  return master.otherStyle;
}

async function readRels(reader: DeckPackageReader, partPath: string): Promise<RelMap> {
  const xml = await reader.readPart(reader.relsPathOf(partPath));
  return xml ? reader.parseRels(xml, partPath) : new Map();
}

function loadTheme(ctx: DeckContext, themePart: string): Promise<ThemeData> {
  const cached = ctx.themes.get(themePart);
  if (cached) return cached;
  const task = ctx.reader.readPart(themePart).then((xml) => parseThemeXml(xml));
  ctx.themes.set(themePart, task);
  return task;
}

function loadMaster(ctx: DeckContext, masterPart: string): Promise<MasterData | null> {
  const cached = ctx.masters.get(masterPart);
  if (cached) return cached;
  const task = (async (): Promise<MasterData | null> => {
    const [xml, rels] = await Promise.all([ctx.reader.readPart(masterPart), readRels(ctx.reader, masterPart)]);
    const root = xml ? parseXml(xml) : null;
    if (!root) return null;
    const themeRel = [...rels.values()].find((item) => item.type.endsWith('/theme'))?.target ?? 'ppt/theme/theme1.xml';
    const theme = await loadTheme(ctx, themeRel);
    const clrMap = parseColorMap(childOf(root, 'p:clrMap'));
    const cSld = childOf(root, 'p:cSld');
    const spTree = childOf(cSld, 'p:spTree');
    const txStyles = childOf(root, 'p:txStyles');
    return {
      theme,
      clrMap,
      titleStyle: parseTextStyleList(childOf(txStyles, 'p:titleStyle'), ctx.slideCx, theme, clrMap),
      bodyStyle: parseTextStyleList(childOf(txStyles, 'p:bodyStyle'), ctx.slideCx, theme, clrMap),
      otherStyle: parseTextStyleList(childOf(txStyles, 'p:otherStyle'), ctx.slideCx, theme, clrMap),
      defaultTextStyle: parseTextStyleList(ctx.defaultTextStyleNode, ctx.slideCx, theme, clrMap),
      placeholders: collectPlaceholders(spTree, ctx.slideCx, theme, clrMap),
      spTree,
      bgNode: childOf(cSld, 'p:bg'),
      rels,
    };
  })();
  ctx.masters.set(masterPart, task);
  return task;
}

function loadLayout(ctx: DeckContext, layoutPart: string): Promise<LayoutData | null> {
  const cached = ctx.layouts.get(layoutPart);
  if (cached) return cached;
  const task = (async (): Promise<LayoutData | null> => {
    const [xml, rels] = await Promise.all([ctx.reader.readPart(layoutPart), readRels(ctx.reader, layoutPart)]);
    const root = xml ? parseXml(xml) : null;
    if (!root) return null;
    const masterPart = [...rels.values()].find((item) => item.type.endsWith('/slideMaster'))?.target;
    const master = masterPart ? await loadMaster(ctx, masterPart) : null;
    const theme = master?.theme ?? { colors: new Map(), fonts: {} };
    const clrMap = resolveColorMapOverride(childOf(root, 'p:clrMapOvr'), master?.clrMap ?? DEFAULT_COLOR_MAP);
    const cSld = childOf(root, 'p:cSld');
    const spTree = childOf(cSld, 'p:spTree');
    return {
      master,
      clrMap,
      showMasterSp: boolAttr(cSld, 'showMasterSp') !== false,
      placeholders: collectPlaceholders(spTree, ctx.slideCx, theme, clrMap),
      spTree,
      bgNode: childOf(cSld, 'p:bg'),
      rels,
    };
  })();
  ctx.layouts.set(layoutPart, task);
  return task;
}

function getDeckContext(pkgKey: object, reader: DeckPackageReader, slideCx: number, slideCy: number, presNode: XmlNode): Promise<DeckContext> {
  const cached = deckContextCache.get(pkgKey);
  if (cached) return cached;
  const promise = Promise.resolve<DeckContext>({
    reader,
    slideCx,
    slideCy,
    defaultTextStyleNode: childOf(presNode, 'p:defaultTextStyle'),
    themes: new Map(),
    masters: new Map(),
    layouts: new Map(),
  });
  deckContextCache.set(pkgKey, promise);
  return promise;
}

function parseBlipFill(
  blipFill: XmlNode | undefined,
  rels: RelMap,
  imageMimes: Record<string, string>,
): { image?: string; crop?: [number, number, number, number]; opacity?: number } {
  const blip = childOf(blipFill, 'a:blip');
  if (!blip) return {};
  let svgRid: string | undefined;
  for (const ext of childOf(blip, 'a:extLst')?.children ?? []) {
    const svgNode = ext.children.find((item) => item.tag === 'svgBlip' || item.tag.endsWith(':svgBlip'));
    if (svgNode?.attrs['r:embed']) {
      svgRid = svgNode.attrs['r:embed'];
      break;
    }
  }
  const svgTarget = svgRid ? rels.get(svgRid)?.target : undefined;
  const mainTarget = blip.attrs['r:embed'] ? rels.get(blip.attrs['r:embed'])?.target : undefined;
  const image = isAllowedSlideImage(svgTarget, imageMimes)
    ? svgTarget
    : isAllowedSlideImage(mainTarget, imageMimes)
      ? mainTarget
      : undefined;

  const amt = numAttr(childOf(blip, 'a:alphaModFix'), 'amt');
  const opacity = amt !== undefined && amt < 99990 ? Math.min(1, Math.max(0, amt / 100000)) : undefined;

  const srcRect = childOf(blipFill, 'a:srcRect');
  let crop: [number, number, number, number] | undefined;
  if (srcRect) {
    const l = (numAttr(srcRect, 'l') ?? 0) / 100000;
    const t = (numAttr(srcRect, 't') ?? 0) / 100000;
    const r = (numAttr(srcRect, 'r') ?? 0) / 100000;
    const b = (numAttr(srcRect, 'b') ?? 0) / 100000;
    if (l !== 0 || t !== 0 || r !== 0 || b !== 0) crop = [l, t, r, b];
  }
  return { image, crop, opacity };
}

function mapBox(xfrm: RawXfrm, tr: AffineTransform, slideCx: number) {
  return {
    x: (xfrm.x * tr.ax + tr.bx) / slideCx,
    y: (xfrm.y * tr.ay + tr.by) / slideCx,
    w: (xfrm.w * tr.ax) / slideCx,
    h: (xfrm.h * tr.ay) / slideCx,
    ...(xfrm.rotate !== undefined ? { rotate: xfrm.rotate } : {}),
    ...(xfrm.flipH ? { flipH: true as const } : {}),
    ...(xfrm.flipV ? { flipV: true as const } : {}),
  };
}

function applyGeometry(el: SlideElement, geometry: SlideElement['geometry'] | undefined, radiusRatio: number | undefined): void {
  if (!geometry) return;
  el.geometry = geometry;
  if (geometry === 'roundRect' && radiusRatio !== undefined && radiusRatio > 0) {
    el.radius = radiusRatio * Math.min(el.w, el.h);
  }
}

interface TreeWalkEnv {
  slideCx: number;
  theme: ThemeData | null;
  clrMap: ColorMap;
  rels: RelMap;
  imageMimes: Record<string, string>;
  layout: LayoutData | null;
  master: MasterData | null;
  fallbackDefaultTextStyle?: TextStyleLevels;
  skipPlaceholders: boolean;
}

interface PhResolved {
  layoutPh?: PlaceholderEntry;
  masterPh?: PlaceholderEntry;
  masterPhRef?: PhRef;
}

function buildShapeElement(node: XmlNode, tr: AffineTransform, env: TreeWalkEnv, ph: PhResolved): SlideElement | null {
  const { slideCx, theme, clrMap, rels, imageMimes, master, fallbackDefaultTextStyle } = env;
  const spPr = childOf(node, 'p:spPr');
  const xfrm = parseXfrm(childOf(spPr, 'a:xfrm')) ?? ph.layoutPh?.xfrm ?? ph.masterPh?.xfrm;
  if (!xfrm) return null;
  const box = mapBox(xfrm, tr, slideCx);
  const hasGeom = spPr && (childOf(spPr, 'a:prstGeom') || childOf(spPr, 'a:custGeom'));
  const geom = hasGeom
    ? parseGeometry(spPr)
    : { geometry: ph.layoutPh?.geometry ?? ph.masterPh?.geometry ?? 'rect', radiusRatio: ph.layoutPh?.radiusRatio ?? ph.masterPh?.radiusRatio };

  const blipNode = childOf(spPr, 'a:blipFill');
  const blip = blipNode ? parseBlipFill(blipNode, rels, imageMimes) : {};
  const el: SlideElement = { kind: blip.image ? 'image' : 'shape', ...box };
  applyGeometry(el, geom.geometry, geom.radiusRatio);
  const paths = blip.image ? undefined : parseCustomGeometry(childOf(spPr, 'a:custGeom'), xfrm.w, xfrm.h);
  if (paths) {
    el.geometry = 'path';
    el.paths = paths;
  }

  if (blip.image) {
    el.image = blip.image;
    if (blip.crop) el.crop = blip.crop;
    if (blip.opacity !== undefined) el.opacity = blip.opacity;
  } else if (!childOf(spPr, 'a:noFill')) {
    const solid = childOf(spPr, 'a:solidFill');
    const grad = childOf(spPr, 'a:gradFill');
    if (solid) {
      const fill = resolveColorInContainer(solid, theme, clrMap);
      if (fill) el.fill = fill;
    } else if (grad) {
      const gradient = parseGradient(grad, theme, clrMap);
      if (gradient) el.gradient = gradient;
    }
  }

  const line = parseLine(childOf(spPr, 'a:ln'), slideCx, theme, clrMap);
  if (line) el.line = line;

  const textChain: TextStyleChain = {
    defaultStyle: master?.defaultTextStyle ?? fallbackDefaultTextStyle,
    txStyle: selectMasterTxStyle(master, ph.masterPhRef),
    masterPhStyle: ph.masterPh?.lstStyle,
    layoutPhStyle: ph.layoutPh?.lstStyle,
  };
  const text = parseTextBody(childOf(node, 'p:txBody'), slideCx, theme, clrMap, textChain);
  if (text) el.text = text;
  return el;
}

function buildPicElement(node: XmlNode, tr: AffineTransform, env: TreeWalkEnv, ph: PhResolved): SlideElement | null {
  const { slideCx, theme, clrMap, rels, imageMimes } = env;
  const spPr = childOf(node, 'p:spPr');
  const xfrm = parseXfrm(childOf(spPr, 'a:xfrm')) ?? ph.layoutPh?.xfrm ?? ph.masterPh?.xfrm;
  if (!xfrm) return null;
  const blip = parseBlipFill(childOf(node, 'p:blipFill'), rels, imageMimes);
  if (!blip.image) return null;
  const el: SlideElement = { kind: 'image', ...mapBox(xfrm, tr, slideCx), image: blip.image };
  if (blip.crop) el.crop = blip.crop;
  if (blip.opacity !== undefined) el.opacity = blip.opacity;
  if (spPr && (childOf(spPr, 'a:prstGeom') || childOf(spPr, 'a:custGeom'))) {
    const geom = parseGeometry(spPr);
    applyGeometry(el, geom.geometry, geom.radiusRatio);
  }
  const line = parseLine(childOf(spPr, 'a:ln'), slideCx, theme, clrMap);
  if (line) el.line = line;
  return el;
}

function buildGraphicFrameElement(node: XmlNode, tr: AffineTransform, env: TreeWalkEnv, ph: PhResolved): SlideElement | null {
  const { slideCx, theme, clrMap, master, fallbackDefaultTextStyle } = env;
  const xfrm = parseXfrm(childOf(node, 'p:xfrm') ?? childOf(node, 'a:xfrm')) ?? ph.layoutPh?.xfrm ?? ph.masterPh?.xfrm;
  if (!xfrm) return null;
  const box = mapBox(xfrm, tr, slideCx);
  const tbl = childOf(childOf(childOf(node, 'a:graphic'), 'a:graphicData'), 'a:tbl');
  if (!tbl) return { kind: 'shape', ...box, geometry: 'rect', fill: 'rgba(127,127,127,0.12)' };

  const rawCols = childOf(tbl, 'a:tblGrid')?.children
    .filter((item) => item.tag === 'a:gridCol')
    .map((item) => Math.max(0, numAttr(item, 'w') ?? 0)) ?? [];
  const rows: Array<Array<{ text: SlideTextBody; fill?: string }>> = [];
  for (const trNode of tbl.children) {
    if (trNode.tag !== 'a:tr') continue;
    const row: Array<{ text: SlideTextBody; fill?: string }> = [];
    for (const tcNode of trNode.children) {
      if (tcNode.tag !== 'a:tc') continue;
      const tcPr = childOf(tcNode, 'a:tcPr');
      const fill = resolveColorInContainer(childOf(tcPr, 'a:solidFill'), theme, clrMap);
      const cellText = parseTextBody(
        childOf(tcNode, 'a:txBody'),
        slideCx,
        theme,
        clrMap,
        { defaultStyle: master?.defaultTextStyle ?? fallbackDefaultTextStyle },
        tcPr,
        true,
      )!;
      row.push(fill ? { text: cellText, fill } : { text: cellText });
    }
    if (row.length > 0) rows.push(row);
  }
  const colCount = rawCols.length || rows[0]?.length || 1;
  const totalW = rawCols.reduce((sum, w) => sum + w, 0);
  const colWidths = totalW > 0 ? rawCols.map((w) => w / totalW) : Array.from({ length: colCount }, () => 1 / colCount);
  return { kind: 'table', ...box, table: { colWidths, rows } };
}

function walkShapeTree(
  treeNode: XmlNode | undefined,
  tr: AffineTransform,
  env: TreeWalkEnv,
  out: SlideElement[],
  depth = 0,
): void {
  if (!treeNode || out.length >= MAX_SLIDE_ELEMENTS || depth > MAX_GROUP_DEPTH) return;
  for (const child of treeNode.children) {
    if (out.length >= MAX_SLIDE_ELEMENTS) break;
    if (child.tag === 'p:grpSp') {
      const xfrm = childOf(childOf(child, 'p:grpSpPr'), 'a:xfrm');
      const off = childOf(xfrm, 'a:off');
      const ext = childOf(xfrm, 'a:ext');
      const chOff = childOf(xfrm, 'a:chOff');
      const chExt = childOf(xfrm, 'a:chExt');
      const extX = numAttr(ext, 'cx') ?? 0;
      const extY = numAttr(ext, 'cy') ?? 0;
      const chExtX = numAttr(chExt, 'cx') ?? 0;
      const chExtY = numAttr(chExt, 'cy') ?? 0;
      const sx = extX > 0 && chExtX > 0 ? extX / chExtX : 1;
      const sy = extY > 0 && chExtY > 0 ? extY / chExtY : 1;
      walkShapeTree(
        child,
        {
          ax: tr.ax * sx,
          bx: tr.ax * ((numAttr(off, 'x') ?? 0) - (numAttr(chOff, 'x') ?? 0) * sx) + tr.bx,
          ay: tr.ay * sy,
          by: tr.ay * ((numAttr(off, 'y') ?? 0) - (numAttr(chOff, 'y') ?? 0) * sy) + tr.by,
        },
        env,
        out,
        depth + 1,
      );
      continue;
    }

    const ph = parsePhRef(child);
    if (env.skipPlaceholders && ph) continue;
    const layoutPh = ph && env.layout ? findLayoutPlaceholder(env.layout.placeholders, ph) : undefined;
    const masterPhRef: PhRef | undefined = ph ? { idx: ph.idx, type: ph.type ?? layoutPh?.type } : undefined;
    const masterPh = masterPhRef && env.master ? findMasterPlaceholder(env.master.placeholders, masterPhRef) : undefined;
    const phResolved: PhResolved = { layoutPh, masterPh, masterPhRef };

    let built: SlideElement | null = null;
    if (child.tag === 'p:sp' || child.tag === 'p:cxnSp') built = buildShapeElement(child, tr, env, phResolved);
    else if (child.tag === 'p:pic') built = buildPicElement(child, tr, env, phResolved);
    else if (child.tag === 'p:graphicFrame') built = buildGraphicFrameElement(child, tr, env, phResolved);
    if (built) out.push(built);
  }
}

function parseBackground(
  bgNode: XmlNode | undefined,
  rels: RelMap,
  theme: ThemeData | null,
  clrMap: ColorMap,
  imageMimes: Record<string, string>,
): { resolved: boolean; background?: SlidePreview['background'] } {
  if (!bgNode) return { resolved: false };
  const bgPr = childOf(bgNode, 'p:bgPr');
  if (bgPr) {
    if (childOf(bgPr, 'a:noFill')) return { resolved: true, background: undefined };
    const solid = childOf(bgPr, 'a:solidFill');
    if (solid) {
      const fill = resolveColorInContainer(solid, theme, clrMap);
      return { resolved: true, background: fill ? { fill } : undefined };
    }
    const grad = childOf(bgPr, 'a:gradFill');
    if (grad) {
      const gradient = parseGradient(grad, theme, clrMap);
      return { resolved: true, background: gradient ? { gradient } : undefined };
    }
    const blip = parseBlipFill(childOf(bgPr, 'a:blipFill'), rels, imageMimes);
    return { resolved: true, background: blip.image ? { image: blip.image } : undefined };
  }
  const bgRef = childOf(bgNode, 'p:bgRef');
  if (bgRef) {
    const fill = resolveColorInContainer(bgRef, theme, clrMap);
    return { resolved: true, background: fill ? { fill } : undefined };
  }
  return { resolved: false };
}

function collectUsedImages(elements: SlideElement[], background: SlidePreview['background'] | undefined, maxImages: number): string[] {
  const images: string[] = [];
  const pushUnique = (img: string | undefined) => {
    if (!img || images.includes(img) || images.length >= maxImages) return;
    images.push(img);
  };
  pushUnique(background?.image);
  for (const el of elements) pushUnique(el.image);
  return images;
}

export interface ParsedSlideLayout {
  elements?: SlideElement[];
  background?: SlidePreview['background'];
  images?: string[];
}

export async function parseSlideLayout(
  pkgKey: object,
  reader: DeckPackageReader,
  presXml: string,
  slidePart: string,
  slideXml: string,
  maxImages: number,
): Promise<ParsedSlideLayout> {
  try {
    const presRoot = parseXml(presXml);
    if (!presRoot) return {};
    const sldSz = childOf(presRoot, 'p:sldSz');
    const cx = numAttr(sldSz, 'cx');
    const cy = numAttr(sldSz, 'cy');
    const slideCx = cx && cx > 0 ? cx : DEFAULT_SLIDE_CX;
    const slideCy = cy && cy > 0 ? cy : DEFAULT_SLIDE_CY;
    const ctx = await getDeckContext(pkgKey, reader, slideCx, slideCy, presRoot);

    const slideRoot = parseXml(slideXml, { strict: true });
    if (!slideRoot || slideRoot.tag !== 'p:sld') return {};
    const cSld = childOf(slideRoot, 'p:cSld');
    const spTree = childOf(cSld, 'p:spTree');
    if (!spTree) return {};

    const slideRels = await readRels(reader, slidePart);
    const layoutPart = [...slideRels.values()].find((item) => item.type.endsWith('/slideLayout'))?.target;
    const layout = layoutPart ? await loadLayout(ctx, layoutPart) : null;
    const master = layout?.master ?? null;
    const theme = master?.theme ?? null;
    const baseClrMap = layout?.clrMap ?? master?.clrMap ?? DEFAULT_COLOR_MAP;
    const clrMap = resolveColorMapOverride(childOf(slideRoot, 'p:clrMapOvr'), baseClrMap);

    const showMaster = (layout ? layout.showMasterSp : true) && boolAttr(cSld, 'showMasterSp') !== false;
    const fallbackDefaultTextStyle = !master && ctx.defaultTextStyleNode
      ? parseTextStyleList(ctx.defaultTextStyleNode, slideCx, theme, clrMap)
      : undefined;
    const elements: SlideElement[] = [];
    const identity: AffineTransform = { ax: 1, bx: 0, ay: 1, by: 0 };

    if (showMaster && master?.spTree) {
      walkShapeTree(master.spTree, identity, {
        slideCx, theme, clrMap, rels: master.rels, imageMimes: reader.imageMimes,
        layout: null, master: null, fallbackDefaultTextStyle, skipPlaceholders: true,
      }, elements);
    }
    if (layout?.spTree) {
      walkShapeTree(layout.spTree, identity, {
        slideCx, theme, clrMap, rels: layout.rels, imageMimes: reader.imageMimes,
        layout: null, master, fallbackDefaultTextStyle, skipPlaceholders: true,
      }, elements);
    }
    walkShapeTree(spTree, identity, {
      slideCx, theme, clrMap, rels: slideRels, imageMimes: reader.imageMimes,
      layout, master, fallbackDefaultTextStyle, skipPlaceholders: false,
    }, elements);

    let background: SlidePreview['background'];
    for (const candidate of [
      { node: childOf(cSld, 'p:bg'), rels: slideRels },
      { node: layout?.bgNode, rels: layout?.rels ?? slideRels },
      { node: master?.bgNode, rels: master?.rels ?? slideRels },
    ]) {
      const res = parseBackground(candidate.node, candidate.rels, theme, clrMap, reader.imageMimes);
      if (res.resolved) {
        background = res.background;
        break;
      }
    }

    return {
      elements,
      ...(background ? { background } : {}),
      images: collectUsedImages(elements, background, maxImages),
    };
  } catch {
    return {};
  }
}

import type { SlideElement, SlideGradient, SlideParagraph } from '../shared/types';
import { boolAttr, childOf, numAttr, parseXml, type XmlNode } from './ooxml';

export const EMU_PER_PT = 12700;
export const DEFAULT_SLIDE_CX = 12192000;
export const DEFAULT_SLIDE_CY = 6858000;

export type ColorMap = Record<string, string>;

export const DEFAULT_COLOR_MAP: ColorMap = {
  bg1: 'lt1',
  tx1: 'dk1',
  bg2: 'lt2',
  tx2: 'dk2',
  accent1: 'accent1',
  accent2: 'accent2',
  accent3: 'accent3',
  accent4: 'accent4',
  accent5: 'accent5',
  accent6: 'accent6',
  hlink: 'hlink',
  folHlink: 'folHlink',
};

export interface FontScheme {
  majorLatin?: string;
  majorEa?: string;
  minorLatin?: string;
  minorEa?: string;
}

export interface ThemeData {
  colors: Map<string, string>;
  fonts: FontScheme;
}

export interface RawRunStyle {
  size?: number;
  color?: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  fontLatin?: string;
  fontEa?: string;
  spacing?: number;
  baseline?: number;
}

export type BulletStyle =
  | { kind: 'none' }
  | { kind: 'char'; char: string; color?: string }
  | { kind: 'auto'; type: string; startAt: number; color?: string };

export interface RawParaStyle {
  align?: SlideParagraph['align'];
  lineHeight?: number | null;
  lineHeightAbs?: number | null;
  spaceBeforeAbs?: number | null;
  spaceBeforePct?: number | null;
  spaceAfterAbs?: number | null;
  spaceAfterPct?: number | null;
  marginLeft?: number;
  indent?: number;
  bullet?: BulletStyle;
  bulletColor?: string;
  defRPr?: RawRunStyle;
}

export type TextStyleLevels = Record<number, RawParaStyle>;

const PRESET_COLORS: Record<string, string> = {
  black: '000000',
  white: 'ffffff',
  red: 'ff0000',
  green: '008000',
  lime: '00ff00',
  blue: '0000ff',
  yellow: 'ffff00',
  cyan: '00ffff',
  aqua: '00ffff',
  magenta: 'ff00ff',
  fuchsia: 'ff00ff',
  gray: '808080',
  grey: '808080',
  dkgray: 'a9a9a9',
  darkgray: 'a9a9a9',
  ltgray: 'd3d3d3',
  lightgray: 'd3d3d3',
  silver: 'c0c0c0',
  maroon: '800000',
  olive: '808000',
  purple: '800080',
  teal: '008080',
  navy: '000080',
  orange: 'ffa500',
  pink: 'ffc0cb',
  brown: 'a52a2a',
  gold: 'ffd700',
};

const SYS_COLORS: Record<string, string> = {
  windowtext: '000000',
  window: 'ffffff',
  btntext: '000000',
  btnface: 'f0f0f0',
  highlight: '0078d7',
  highlighttext: 'ffffff',
};

const COLOR_MAP_KEYS = Object.keys(DEFAULT_COLOR_MAP);

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function normalizeHex(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const clean = raw.trim().replace(/^#/, '');
  return /^[0-9a-f]{6}$/i.test(clean) ? clean.toLowerCase() : undefined;
}

function parseHexRgb(hex: string): [number, number, number] {
  return [
    parseInt(hex.slice(0, 2), 16),
    parseInt(hex.slice(2, 4), 16),
    parseInt(hex.slice(4, 6), 16),
  ];
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [h / 6, s, l];
}

function hueToRgb(p: number, q: number, t: number): number {
  let wrapped = t;
  if (wrapped < 0) wrapped += 1;
  if (wrapped > 1) wrapped -= 1;
  if (wrapped < 1 / 6) return p + (q - p) * 6 * wrapped;
  if (wrapped < 1 / 2) return q;
  if (wrapped < 2 / 3) return p + (q - p) * (2 / 3 - wrapped) * 6;
  return p;
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  if (s === 0) {
    const v = clamp(Math.round(l * 255), 0, 255);
    return [v, v, v];
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [
    clamp(Math.round(hueToRgb(p, q, h + 1 / 3) * 255), 0, 255),
    clamp(Math.round(hueToRgb(p, q, h) * 255), 0, 255),
    clamp(Math.round(hueToRgb(p, q, h - 1 / 3) * 255), 0, 255),
  ];
}

function formatCssColor(r: number, g: number, b: number, alpha: number): string {
  const cr = clamp(Math.round(r), 0, 255);
  const cg = clamp(Math.round(g), 0, 255);
  const cb = clamp(Math.round(b), 0, 255);
  const ca = clamp(alpha, 0, 1);
  if (ca < 0.9999) return `rgba(${cr},${cg},${cb},${Number(ca.toFixed(3))})`;
  const toHex = (v: number) => v.toString(16).padStart(2, '0');
  return `#${toHex(cr)}${toHex(cg)}${toHex(cb)}`;
}

function resolveRawColorHex(node: XmlNode, theme: ThemeData | null, clrMap: ColorMap, phClr?: string): string | undefined {
  if (node.tag === 'a:srgbClr') return normalizeHex(node.attrs.val);
  if (node.tag === 'a:sysClr') return normalizeHex(node.attrs.lastClr) ?? SYS_COLORS[(node.attrs.val ?? '').toLowerCase()];
  if (node.tag === 'a:prstClr') return PRESET_COLORS[(node.attrs.val ?? '').toLowerCase()];
  if (node.tag === 'a:schemeClr') {
    const val = node.attrs.val;
    if (!val) return undefined;
    if (val === 'phClr') return normalizeHex(phClr);
    const mapped = clrMap[val] ?? val;
    return theme?.colors.get(mapped);
  }
  return undefined;
}

export function resolveColorNode(
  node: XmlNode | undefined,
  theme: ThemeData | null,
  clrMap: ColorMap,
  phClr?: string,
): string | undefined {
  if (!node) return undefined;
  const baseHex = resolveRawColorHex(node, theme, clrMap, phClr);
  if (!baseHex) return undefined;
  let [r, g, b] = parseHexRgb(baseHex);
  let alpha = 1;
  let hsl: [number, number, number] | null = null;
  const flushHsl = () => {
    if (hsl) {
      [r, g, b] = hslToRgb(hsl[0], hsl[1], clamp(hsl[2], 0, 1));
      hsl = null;
    }
  };

  for (const mod of node.children) {
    const val = numAttr(mod, 'val');
    if (val === undefined) continue;
    const ratio = val / 100000;
    if (mod.tag === 'a:lumMod' || mod.tag === 'a:lumOff') {
      if (!hsl) hsl = rgbToHsl(r, g, b);
      hsl[2] = mod.tag === 'a:lumMod' ? hsl[2] * ratio : hsl[2] + ratio;
    } else if (mod.tag === 'a:tint') {
      flushHsl();
      r = r * ratio + 255 * (1 - ratio);
      g = g * ratio + 255 * (1 - ratio);
      b = b * ratio + 255 * (1 - ratio);
    } else if (mod.tag === 'a:shade') {
      flushHsl();
      r *= ratio;
      g *= ratio;
      b *= ratio;
    } else if (mod.tag === 'a:alpha') {
      alpha *= ratio;
    }
  }
  flushHsl();
  return formatCssColor(r, g, b, alpha);
}

const COLOR_TAGS = new Set(['a:srgbClr', 'a:schemeClr', 'a:sysClr', 'a:prstClr']);

export function resolveColorInContainer(
  container: XmlNode | undefined,
  theme: ThemeData | null,
  clrMap: ColorMap,
  phClr?: string,
): string | undefined {
  if (!container) return undefined;
  const colorNode = container.children.find((item) => COLOR_TAGS.has(item.tag));
  return resolveColorNode(colorNode, theme, clrMap, phClr);
}

export function parseGradient(
  gradNode: XmlNode,
  theme: ThemeData | null,
  clrMap: ColorMap,
  phClr?: string,
): SlideGradient | undefined {
  const gsLst = childOf(gradNode, 'a:gsLst');
  if (!gsLst) return undefined;
  const stops: Array<{ pos: number; color: string }> = [];
  for (const gs of gsLst.children) {
    if (gs.tag !== 'a:gs') continue;
    const color = resolveColorInContainer(gs, theme, clrMap, phClr);
    if (!color) continue;
    const pos = clamp((numAttr(gs, 'pos') ?? 0) / 100000, 0, 1);
    stops.push({ pos, color });
  }
  if (stops.length === 0) return undefined;
  stops.sort((a, b) => a.pos - b.pos);
  const pathNode = childOf(gradNode, 'a:path');
  const pathKind = pathNode?.attrs.path;
  if (pathKind === 'circle' || pathKind === 'shape') return { radial: true, stops };
  const lin = childOf(gradNode, 'a:lin');
  const ang = numAttr(lin, 'ang') ?? 0;
  const angle = ((ang / 60000 + 90) % 360 + 360) % 360;
  return { angle, stops };
}

const DOT_DASH_VALUES = new Set(['dot', 'sysdot']);
const DASH_VALUES = new Set([
  'dash', 'lgdash', 'dashdot', 'lgdashdot', 'lgdashdotdot', 'sysdash', 'sysdashdot', 'sysdashdotdot',
]);

export function parseLine(
  lnNode: XmlNode | undefined,
  slideCx: number,
  theme: ThemeData | null,
  clrMap: ColorMap,
  phClr?: string,
): SlideElement['line'] | undefined {
  if (!lnNode || childOf(lnNode, 'a:noFill')) return undefined;
  const solid = childOf(lnNode, 'a:solidFill');
  const color = resolveColorInContainer(solid, theme, clrMap, phClr);
  if (!color) return undefined;
  const wEmu = numAttr(lnNode, 'w') ?? EMU_PER_PT;
  if (wEmu <= 0) return undefined;
  const dashRaw = (childOf(lnNode, 'a:prstDash')?.attrs.val ?? '').toLowerCase();
  const dash = DOT_DASH_VALUES.has(dashRaw) ? 'dot' : DASH_VALUES.has(dashRaw) ? 'dash' : undefined;
  return { color, width: wEmu / slideCx, ...(dash ? { dash } : {}) };
}

function readFontGroup(group: XmlNode | undefined): { latin?: string; ea?: string } {
  if (!group) return {};
  const latin = childOf(group, 'a:latin')?.attrs.typeface?.trim() || undefined;
  let ea = childOf(group, 'a:ea')?.attrs.typeface?.trim() || undefined;
  if (!ea) {
    const hans = group.children.find((item) => item.tag === 'a:font' && item.attrs.script === 'Hans');
    ea = hans?.attrs.typeface?.trim() || undefined;
  }
  return { latin, ea };
}

export function parseThemeXml(xml: string | null): ThemeData {
  const colors = new Map<string, string>();
  const fonts: FontScheme = {};
  if (!xml) return { colors, fonts };
  const root = parseXml(xml);
  const elements = childOf(root, 'a:themeElements');
  const clrScheme = childOf(elements, 'a:clrScheme');
  if (clrScheme) {
    for (const item of clrScheme.children) {
      const name = item.tag.replace(/^a:/, '');
      const colorChild = item.children.find((child) => COLOR_TAGS.has(child.tag));
      if (!colorChild) continue;
      const hex = resolveRawColorHex(colorChild, null, DEFAULT_COLOR_MAP);
      if (hex) colors.set(name, hex);
    }
  }
  const fontScheme = childOf(elements, 'a:fontScheme');
  if (fontScheme) {
    const major = readFontGroup(childOf(fontScheme, 'a:majorFont'));
    const minor = readFontGroup(childOf(fontScheme, 'a:minorFont'));
    fonts.majorLatin = major.latin;
    fonts.majorEa = major.ea;
    fonts.minorLatin = minor.latin;
    fonts.minorEa = minor.ea;
  }
  return { colors, fonts };
}

export function parseColorMap(node: XmlNode | undefined, base?: ColorMap): ColorMap {
  const map: ColorMap = { ...(base ?? DEFAULT_COLOR_MAP) };
  if (!node) return map;
  for (const key of COLOR_MAP_KEYS) {
    const val = node.attrs[key];
    if (val) map[key] = val;
  }
  return map;
}

export function resolveColorMapOverride(ovrNode: XmlNode | undefined, masterMap: ColorMap): ColorMap {
  if (!ovrNode) return masterMap;
  const override = childOf(ovrNode, 'a:overrideClrMapping');
  return override ? parseColorMap(override, masterMap) : masterMap;
}

export function resolveThemeFont(typeface: string | undefined, fonts: FontScheme | undefined): string | undefined {
  const raw = typeface?.trim();
  if (!raw) return undefined;
  if (raw === '+mj-lt') return fonts?.majorLatin;
  if (raw === '+mn-lt') return fonts?.minorLatin;
  if (raw === '+mj-ea') return fonts?.majorEa ?? fonts?.majorLatin;
  if (raw === '+mn-ea') return fonts?.minorEa ?? fonts?.minorLatin;
  return raw;
}

export function parseRunProps(
  node: XmlNode | undefined,
  slideCx: number,
  theme: ThemeData | null,
  clrMap: ColorMap,
): RawRunStyle {
  if (!node) return {};
  const style: RawRunStyle = {};
  const sz = numAttr(node, 'sz');
  if (sz !== undefined && sz > 0) style.size = (sz / 100) * EMU_PER_PT / slideCx;
  const bold = boolAttr(node, 'b');
  if (bold !== undefined) style.bold = bold;
  const italic = boolAttr(node, 'i');
  if (italic !== undefined) style.italic = italic;
  if (node.attrs.u !== undefined) style.underline = node.attrs.u !== 'none';
  if (node.attrs.strike !== undefined) style.strike = node.attrs.strike !== 'noStrike';
  const spc = numAttr(node, 'spc');
  if (spc !== undefined) style.spacing = (spc / 100) * EMU_PER_PT / slideCx;
  const baseline = numAttr(node, 'baseline');
  if (baseline !== undefined) style.baseline = baseline / 100000;
  const color = resolveColorInContainer(childOf(node, 'a:solidFill'), theme, clrMap);
  if (color) style.color = color;
  const latin = resolveThemeFont(childOf(node, 'a:latin')?.attrs.typeface, theme?.fonts);
  if (latin) style.fontLatin = latin;
  const ea = resolveThemeFont(childOf(node, 'a:ea')?.attrs.typeface, theme?.fonts);
  if (ea) style.fontEa = ea;
  return style;
}

function mapAlign(algn: string | undefined): SlideParagraph['align'] {
  if (algn === 'l') return 'left';
  if (algn === 'ctr') return 'center';
  if (algn === 'r') return 'right';
  if (algn === 'just' || algn === 'dist' || algn === 'thaiDist') return 'justify';
  return undefined;
}

export function parseParagraphProps(
  pPr: XmlNode | undefined,
  slideCx: number,
  theme: ThemeData | null,
  clrMap: ColorMap,
): RawParaStyle {
  if (!pPr) return {};
  const style: RawParaStyle = {};
  const align = mapAlign(pPr.attrs.algn);
  if (align) style.align = align;
  const marL = numAttr(pPr, 'marL');
  if (marL !== undefined) style.marginLeft = marL / slideCx;
  const indent = numAttr(pPr, 'indent');
  if (indent !== undefined) style.indent = indent / slideCx;

  const lnSpc = childOf(pPr, 'a:lnSpc');
  if (lnSpc) {
    const pct = numAttr(childOf(lnSpc, 'a:spcPct'), 'val');
    const pts = numAttr(childOf(lnSpc, 'a:spcPts'), 'val');
    if (pct !== undefined && pct > 0) {
      style.lineHeight = pct / 100000;
      style.lineHeightAbs = null;
    } else if (pts !== undefined && pts > 0) {
      style.lineHeightAbs = (pts / 100) * EMU_PER_PT / slideCx;
      style.lineHeight = null;
    }
  }

  const spcBef = childOf(pPr, 'a:spcBef');
  if (spcBef) {
    const pts = numAttr(childOf(spcBef, 'a:spcPts'), 'val');
    const pct = numAttr(childOf(spcBef, 'a:spcPct'), 'val');
    if (pts !== undefined) {
      style.spaceBeforeAbs = (pts / 100) * EMU_PER_PT / slideCx;
      style.spaceBeforePct = null;
    } else if (pct !== undefined) {
      style.spaceBeforePct = pct / 100000;
      style.spaceBeforeAbs = null;
    }
  }

  const spcAft = childOf(pPr, 'a:spcAft');
  if (spcAft) {
    const pts = numAttr(childOf(spcAft, 'a:spcPts'), 'val');
    const pct = numAttr(childOf(spcAft, 'a:spcPct'), 'val');
    if (pts !== undefined) {
      style.spaceAfterAbs = (pts / 100) * EMU_PER_PT / slideCx;
      style.spaceAfterPct = null;
    } else if (pct !== undefined) {
      style.spaceAfterPct = pct / 100000;
      style.spaceAfterAbs = null;
    }
  }

  const buClr = resolveColorInContainer(childOf(pPr, 'a:buClr'), theme, clrMap);
  if (buClr) style.bulletColor = buClr;
  if (childOf(pPr, 'a:buNone')) {
    style.bullet = { kind: 'none' };
  } else {
    const buChar = childOf(pPr, 'a:buChar');
    const buAuto = childOf(pPr, 'a:buAutoNum');
    if (buChar?.attrs.char) style.bullet = { kind: 'char', char: buChar.attrs.char };
    else if (buAuto) {
      style.bullet = {
        kind: 'auto',
        type: buAuto.attrs.type ?? 'arabicPeriod',
        startAt: Math.max(1, Math.floor(numAttr(buAuto, 'startAt') ?? 1)),
      };
    }
  }

  const defRPr = childOf(pPr, 'a:defRPr');
  if (defRPr) style.defRPr = parseRunProps(defRPr, slideCx, theme, clrMap);
  return style;
}

export function parseTextStyleList(
  node: XmlNode | undefined,
  slideCx: number,
  theme: ThemeData | null,
  clrMap: ColorMap,
): TextStyleLevels {
  const levels: TextStyleLevels = {};
  if (!node) return levels;
  for (const child of node.children) {
    if (child.tag === 'a:defPPr') {
      levels[-1] = parseParagraphProps(child, slideCx, theme, clrMap);
      continue;
    }
    const match = /^a:lvl([1-9])pPr$/.exec(child.tag);
    if (match) levels[Number(match[1]) - 1] = parseParagraphProps(child, slideCx, theme, clrMap);
  }
  return levels;
}

export function mergeRunStyle(base: RawRunStyle | undefined, over: RawRunStyle | undefined): RawRunStyle {
  if (!base) return over ? { ...over } : {};
  if (!over) return { ...base };
  return {
    size: over.size ?? base.size,
    color: over.color ?? base.color,
    bold: over.bold ?? base.bold,
    italic: over.italic ?? base.italic,
    underline: over.underline ?? base.underline,
    strike: over.strike ?? base.strike,
    fontLatin: over.fontLatin ?? base.fontLatin,
    fontEa: over.fontEa ?? base.fontEa,
    spacing: over.spacing ?? base.spacing,
    baseline: over.baseline ?? base.baseline,
  };
}

export function mergeParaStyle(base: RawParaStyle | undefined, over: RawParaStyle | undefined): RawParaStyle {
  if (!base) return over ? { ...over, defRPr: over.defRPr ? { ...over.defRPr } : undefined } : {};
  if (!over) return { ...base, defRPr: base.defRPr ? { ...base.defRPr } : undefined };
  return {
    align: over.align ?? base.align,
    lineHeight: over.lineHeight !== undefined ? over.lineHeight : base.lineHeight,
    lineHeightAbs: over.lineHeightAbs !== undefined ? over.lineHeightAbs : base.lineHeightAbs,
    spaceBeforeAbs: over.spaceBeforeAbs !== undefined ? over.spaceBeforeAbs : base.spaceBeforeAbs,
    spaceBeforePct: over.spaceBeforePct !== undefined ? over.spaceBeforePct : base.spaceBeforePct,
    spaceAfterAbs: over.spaceAfterAbs !== undefined ? over.spaceAfterAbs : base.spaceAfterAbs,
    spaceAfterPct: over.spaceAfterPct !== undefined ? over.spaceAfterPct : base.spaceAfterPct,
    marginLeft: over.marginLeft ?? base.marginLeft,
    indent: over.indent ?? base.indent,
    bullet: over.bullet ?? base.bullet,
    bulletColor: over.bulletColor ?? base.bulletColor,
    defRPr: mergeRunStyle(base.defRPr, over.defRPr),
  };
}

function toAlphaLower(n: number): string {
  let val = Math.max(1, Math.floor(n));
  let out = '';
  while (val > 0) {
    val--;
    out = String.fromCharCode(97 + (val % 26)) + out;
    val = Math.floor(val / 26);
  }
  return out;
}

const ROMAN_PAIRS: Array<[number, string]> = [
  [1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'],
  [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'],
  [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i'],
];

function toRomanLower(n: number): string {
  if (n < 1 || n >= 4000) return String(n);
  let val = Math.floor(n);
  let out = '';
  for (const [num, sym] of ROMAN_PAIRS) {
    while (val >= num) {
      out += sym;
      val -= num;
    }
  }
  return out;
}

export function formatBulletNumber(type: string, n: number): string {
  if (type === 'arabicParenR') return `${n})`;
  if (type === 'alphaLcPeriod') return `${toAlphaLower(n)}.`;
  if (type === 'romanLcPeriod') return `${toRomanLower(n)}.`;
  return `${n}.`;
}

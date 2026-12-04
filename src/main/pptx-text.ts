import type { SlideParagraph, SlideTextBody, SlideTextRun } from '../shared/types';
import { childOf, numAttr, type XmlNode } from './ooxml';
import {
  EMU_PER_PT,
  formatBulletNumber,
  mergeParaStyle,
  mergeRunStyle,
  parseParagraphProps,
  parseRunProps,
  parseTextStyleList,
  type ColorMap,
  type RawParaStyle,
  type RawRunStyle,
  type TextStyleLevels,
  type ThemeData,
} from './pptx-theme';

export interface TextStyleChain {
  defaultStyle?: TextStyleLevels;
  txStyle?: TextStyleLevels;
  masterPhStyle?: TextStyleLevels;
  layoutPhStyle?: TextStyleLevels;
}

const CJK_RE = /[\u3000-\u9fff\uf900-\ufaff]/;

function pickFont(style: RawRunStyle, text: string): string | undefined {
  if (CJK_RE.test(text)) return style.fontEa ?? style.fontLatin;
  return style.fontLatin ?? style.fontEa;
}

function buildTextRun(text: string, style: RawRunStyle, fontScale: number, fallbackSize: number): SlideTextRun {
  const run: SlideTextRun = {
    text,
    size: (style.size ?? fallbackSize) * fontScale,
  };
  if (style.color) run.color = style.color;
  if (style.bold) run.bold = true;
  if (style.italic) run.italic = true;
  if (style.underline) run.underline = true;
  if (style.strike) run.strike = true;
  const font = pickFont(style, text);
  if (font) run.font = font;
  if (style.spacing !== undefined && style.spacing !== 0) run.spacing = style.spacing;
  if (style.baseline !== undefined && style.baseline !== 0) run.baseline = style.baseline;
  return run;
}

function pushMergedRun(runs: SlideTextRun[], next: SlideTextRun): void {
  const last = runs[runs.length - 1];
  if (
    last &&
    last.size === next.size &&
    last.color === next.color &&
    last.bold === next.bold &&
    last.italic === next.italic &&
    last.underline === next.underline &&
    last.strike === next.strike &&
    last.font === next.font &&
    last.spacing === next.spacing &&
    last.baseline === next.baseline
  ) {
    last.text += next.text;
    return;
  }
  runs.push(next);
}

function collectRunText(node: XmlNode): string {
  let out = '';
  for (const child of node.children) {
    if (child.tag === 'a:t') out += child.text;
  }
  return out;
}

function resolveStyleLevel(levels: TextStyleLevels | undefined, lvl: number): RawParaStyle | undefined {
  if (!levels) return undefined;
  if (levels[-1] && levels[lvl]) return mergeParaStyle(levels[-1], levels[lvl]);
  return levels[lvl] ?? levels[-1];
}

export function parseTextBody(
  txBodyNode: XmlNode | undefined,
  slideCx: number,
  theme: ThemeData | null,
  clrMap: ColorMap,
  chain: TextStyleChain,
  tcPrNode?: XmlNode,
  alwaysReturn = false,
): SlideTextBody | undefined {
  if (!txBodyNode) return alwaysReturn ? { anchor: 'top', insets: [0, 0, 0, 0], wrap: true, paragraphs: [] } : undefined;
  const bodyPr = childOf(txBodyNode, 'a:bodyPr');
  const anchorAttr = bodyPr?.attrs.anchor ?? tcPrNode?.attrs.anchor;
  const anchor: SlideTextBody['anchor'] = anchorAttr === 'ctr' ? 'middle' : anchorAttr === 'b' ? 'bottom' : 'top';
  const ins = (name: string, tcName: string, fallback: number) =>
    (numAttr(bodyPr, name) ?? numAttr(tcPrNode, tcName) ?? fallback) / slideCx;
  const insets: [number, number, number, number] = [
    ins('lIns', 'marL', 91440),
    ins('tIns', 'marT', 45720),
    ins('rIns', 'marR', 91440),
    ins('bIns', 'marB', 45720),
  ];
  const wrap = bodyPr?.attrs.wrap !== 'none';
  const vert = bodyPr?.attrs.vert;
  const vertical = vert && vert !== 'horz' ? true : undefined;
  const normAutofit = childOf(bodyPr, 'a:normAutofit');
  const fontScale = Math.min(2, Math.max(0.1, (numAttr(normAutofit, 'fontScale') ?? 100000) / 100000));
  const lnSpcScale = Math.min(1, Math.max(0.2, 1 - (numAttr(normAutofit, 'lnSpcReduction') ?? 0) / 100000));
  const shapeLstStyle = parseTextStyleList(childOf(txBodyNode, 'a:lstStyle'), slideCx, theme, clrMap);
  const fallbackSize = (18 * EMU_PER_PT) / slideCx;

  const paragraphs: SlideParagraph[] = [];
  const autoCounters = new Map<number, number>();
  let hasContent = false;

  for (const p of txBodyNode.children) {
    if (p.tag !== 'a:p') continue;
    const pPr = childOf(p, 'a:pPr');
    const lvl = Math.min(8, Math.max(0, Math.floor(numAttr(pPr, 'lvl') ?? 0)));
    let mergedPara: RawParaStyle = {};
    for (const source of [chain.defaultStyle, chain.txStyle, chain.masterPhStyle, chain.layoutPhStyle, shapeLstStyle]) {
      const levelStyle = resolveStyleLevel(source, lvl);
      if (levelStyle) mergedPara = mergeParaStyle(mergedPara, levelStyle);
    }
    mergedPara = mergeParaStyle(mergedPara, parseParagraphProps(pPr, slideCx, theme, clrMap));
    const baseRun = mergeRunStyle({ size: fallbackSize }, mergedPara.defRPr);

    const runs: SlideTextRun[] = [];
    for (const child of p.children) {
      if (child.tag === 'a:r' || child.tag === 'a:fld') {
        const text = collectRunText(child);
        if (!text) continue;
        const rStyle = mergeRunStyle(baseRun, parseRunProps(childOf(child, 'a:rPr'), slideCx, theme, clrMap));
        pushMergedRun(runs, buildTextRun(text, rStyle, fontScale, fallbackSize));
      } else if (child.tag === 'a:br') {
        const rStyle = mergeRunStyle(baseRun, parseRunProps(childOf(child, 'a:rPr'), slideCx, theme, clrMap));
        pushMergedRun(runs, buildTextRun('\n', rStyle, fontScale, fallbackSize));
      }
    }

    const para: SlideParagraph = { runs };
    if (mergedPara.align) para.align = mergedPara.align;
    if (mergedPara.marginLeft !== undefined) para.marginLeft = mergedPara.marginLeft;
    if (mergedPara.indent !== undefined) para.indent = mergedPara.indent;

    let emptySize: number | undefined;
    if (runs.length === 0) {
      const endStyle = mergeRunStyle(baseRun, parseRunProps(childOf(p, 'a:endParaRPr'), slideCx, theme, clrMap));
      emptySize = (endStyle.size ?? fallbackSize) * fontScale;
      para.emptySize = emptySize;
    }

    if (mergedPara.bullet?.kind === 'char') {
      para.bullet = mergedPara.bullet.char;
      if (mergedPara.bulletColor) para.bulletColor = mergedPara.bulletColor;
    } else if (mergedPara.bullet?.kind === 'auto') {
      for (const key of [...autoCounters.keys()]) if (key > lvl) autoCounters.delete(key);
      const next = autoCounters.has(lvl) ? autoCounters.get(lvl)! + 1 : mergedPara.bullet.startAt;
      autoCounters.set(lvl, next);
      para.bullet = formatBulletNumber(mergedPara.bullet.type, next);
      if (mergedPara.bulletColor) para.bulletColor = mergedPara.bulletColor;
    } else {
      for (const key of [...autoCounters.keys()]) if (key >= lvl) autoCounters.delete(key);
    }

    if (mergedPara.lineHeight != null) para.lineHeight = mergedPara.lineHeight * lnSpcScale;
    else if (mergedPara.lineHeightAbs != null) para.lineHeightAbs = mergedPara.lineHeightAbs * lnSpcScale;

    const paraSize = runs[0]?.size ?? emptySize ?? fallbackSize * fontScale;
    const spBef = mergedPara.spaceBeforeAbs ?? (mergedPara.spaceBeforePct != null ? mergedPara.spaceBeforePct * paraSize : undefined);
    if (spBef !== undefined && spBef > 0) para.spaceBefore = spBef;
    const spAft = mergedPara.spaceAfterAbs ?? (mergedPara.spaceAfterPct != null ? mergedPara.spaceAfterPct * paraSize : undefined);
    if (spAft !== undefined && spAft > 0) para.spaceAfter = spAft;

    if (runs.length > 0 || para.bullet !== undefined) hasContent = true;
    paragraphs.push(para);
  }

  if (!hasContent && !alwaysReturn) return undefined;
  return {
    anchor,
    insets,
    wrap,
    ...(vertical ? { vertical: true } : {}),
    paragraphs,
  };
}

import type { SlidePath } from '../shared/types';
import { childOf, type XmlNode } from './ooxml';

/** 单个形状最多转换的路径指令数，超出时退回矩形，避免极复杂的矢量图拖慢预览 */
const MAX_PATH_COMMANDS = 4000;

const round = (value: number) => Math.round(value * 1000) / 1000;

/** 读取路径点的坐标；引用公式（guide 名称）等非数字坐标返回 undefined，由调用方整体退回矩形 */
function point(node: XmlNode | undefined): [number, number] | undefined {
  if (!node) return undefined;
  const x = Number(node.attrs.x);
  const y = Number(node.attrs.y);
  if (node.attrs.x === undefined || node.attrs.y === undefined || !Number.isFinite(x) || !Number.isFinite(y)) return undefined;
  return [x, y];
}

function points(node: XmlNode, count: number): Array<[number, number]> | undefined {
  const list = node.children.filter((child) => child.tag === 'a:pt').map(point);
  if (list.length !== count || list.some((item) => !item)) return undefined;
  return list as Array<[number, number]>;
}

/**
 * arcTo：从当前点出发，沿半径 wR / hR 的椭圆，由起始角 stAng 转过 swAng（单位 1/60000 度）。
 * 先由当前点和起始角反推圆心，再求终点，转成 SVG 的 A 指令。
 */
function arcTo(node: XmlNode, current: [number, number]): { d: string; end: [number, number] } | undefined {
  const wR = Number(node.attrs.wR);
  const hR = Number(node.attrs.hR);
  const stAng = Number(node.attrs.stAng);
  const swAng = Number(node.attrs.swAng);
  if (![wR, hR, stAng, swAng].every(Number.isFinite)) return undefined;
  const start = (stAng / 60000) * (Math.PI / 180);
  const sweep = (swAng / 60000) * (Math.PI / 180);
  const cx = current[0] - wR * Math.cos(start);
  const cy = current[1] - hR * Math.sin(start);
  const end: [number, number] = [cx + wR * Math.cos(start + sweep), cy + hR * Math.sin(start + sweep)];
  if (wR === 0 || hR === 0 || swAng === 0) return { d: `L${round(end[0])} ${round(end[1])}`, end };
  const largeArc = Math.abs(swAng) > 180 * 60000 ? 1 : 0;
  const sweepFlag = swAng > 0 ? 1 : 0;
  return { d: `A${round(wR)} ${round(hR)} 0 ${largeArc} ${sweepFlag} ${round(end[0])} ${round(end[1])}`, end };
}

function convertPath(node: XmlNode, extW: number, extH: number, budget: { left: number }): SlidePath | undefined {
  const w = Number(node.attrs.w ?? 0) || extW;
  const h = Number(node.attrs.h ?? 0) || extH;
  if (!(w > 0) || !(h > 0)) return undefined;
  const parts: string[] = [];
  let current: [number, number] = [0, 0];
  let start: [number, number] = [0, 0];
  for (const cmd of node.children) {
    if (--budget.left < 0) return undefined;
    if (cmd.tag === 'a:moveTo' || cmd.tag === 'a:lnTo') {
      const [p] = points(cmd, 1) ?? [];
      if (!p) return undefined;
      parts.push(`${cmd.tag === 'a:moveTo' ? 'M' : 'L'}${round(p[0])} ${round(p[1])}`);
      current = p;
      if (cmd.tag === 'a:moveTo') start = p;
    } else if (cmd.tag === 'a:cubicBezTo' || cmd.tag === 'a:quadBezTo') {
      const count = cmd.tag === 'a:cubicBezTo' ? 3 : 2;
      const list = points(cmd, count);
      if (!list) return undefined;
      parts.push(`${count === 3 ? 'C' : 'Q'}${list.map(([x, y]) => `${round(x)} ${round(y)}`).join(' ')}`);
      current = list[list.length - 1];
    } else if (cmd.tag === 'a:arcTo') {
      const arc = arcTo(cmd, current);
      if (!arc) return undefined;
      parts.push(arc.d);
      current = arc.end;
    } else if (cmd.tag === 'a:close') {
      parts.push('Z');
      current = start;
    }
  }
  if (parts.length === 0) return undefined;
  const result: SlidePath = { w, h, d: parts.join('') };
  if (node.attrs.fill === 'none') result.noFill = true;
  if (node.attrs.stroke === '0' || node.attrs.stroke === 'false') result.noStroke = true;
  return result;
}

/** 把 a:custGeom 转成 SVG 路径（坐标系为各路径自己的 w × h）；含公式坐标或过于复杂时返回 undefined，调用方按矩形处理 */
export function parseCustomGeometry(custGeom: XmlNode | undefined, extW: number, extH: number): SlidePath[] | undefined {
  const pathLst = childOf(custGeom, 'a:pathLst');
  if (!pathLst) return undefined;
  const budget = { left: MAX_PATH_COMMANDS };
  const paths: SlidePath[] = [];
  for (const node of pathLst.children) {
    if (node.tag !== 'a:path') continue;
    const converted = convertPath(node, extW, extH, budget);
    if (!converted) return undefined;
    paths.push(converted);
  }
  return paths.length > 0 ? paths : undefined;
}

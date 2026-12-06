/**
 * 文件夹「+」径向轮盘的纯几何与视觉配色计算（无 React 依赖，可独立单测）。
 * 负责环形尺寸自适应、圆角扇区路径、外缘彩弧 / 中心受激弧、CLI 品牌色与激光连接坐标。
 */

export interface WheelGeometry {
  size: number;
  cx: number;
  cy: number;
  rIn: number;
  rOut: number;
  rMid: number;
  /** 中心圆半径（相对 rIn 适当内收，为激光束留出清晰可见的能量槽隙） */
  rHub: number;
  hubDiameter: number;
  /** 中心圆与外环内缘之间的环形能量槽宽度 */
  channelGap: number;
  iconSize: number;
  gapPx: number;
  cornerRadius: number;
}

export interface LaserSegment {
  /** 激光起点半径（靠近图标内缘，随扇区外弹偏移） */
  rStart: number;
  /** 激光终点半径（精准命中中心圆外缘） */
  rEnd: number;
  /** 激光可见长度（px） */
  length: number;
  /** 角度（度），0° 为正右，-90° 为正上 */
  angleDeg: number;
  /** 起点坐标 */
  startX: number;
  startY: number;
  /** 命中中心圆外缘坐标 */
  hitX: number;
  hitY: number;
}

const WHEEL_PADDING = 16;

/**
 * 已知 CLI 品牌色（RGB 通道三元组，供 CSS `rgb(var(--sector-rgb) / alpha)` 与 `color-mix` 使用）。
 * 未知或自定义 CLI 返回 null，由样式回落到当前主题的 `--color-accent`。
 */
const CLI_BRAND_RGB: Record<string, string> = {
  claude: '217 119 87',       // Anthropic 暖赤陶橙 (#D97757)
  codex: '16 163 127',        // OpenAI 翡翠绿 (#10A37F)
  kimi: '23 131 255',         // Moonshot 电光蓝 (#1783FF)
  opencode: '56 189 248',     // OpenCode 极光天蓝 (#38BDF8)
  agy: '124 138 255',         // Antigravity 极光靛紫 (#7C8AFF)
  antigravity: '124 138 255',
  grok: '192 132 252',        // xAI 星云紫 (#C084FC)
  terminal: '52 211 153',     // 终端翡翠绿 (#34D399)
};

export function resolveCliBrandRgb(cliId: string, icon?: string): string | null {
  const byId = CLI_BRAND_RGB[cliId.toLowerCase()];
  if (byId) return byId;
  if (icon) {
    const byIcon = CLI_BRAND_RGB[icon.toLowerCase()];
    if (byIcon) return byIcon;
  }
  return null;
}

export function polarPoint(cx: number, cy: number, r: number, angle: number): [number, number] {
  return [cx + r * Math.cos(angle), cy + r * Math.sin(angle)];
}

export function fmtCoord(n: number): string {
  return n.toFixed(2);
}

/** 按已安装 CLI 数量自适应计算环形尺寸，为激光连接在内外环间保留环形能量槽 */
export function computeRadialWheelGeometry(count: number): WheelGeometry {
  const n = Math.max(1, count);
  const ringThickness = n >= 11 ? 46 : 50;
  const minArcPerSlot = n >= 11 ? 46 : 52;
  const minMidRadius = n <= 2 ? 90 : Math.ceil((minArcPerSlot * n) / (2 * Math.PI));
  const rMid = Math.max(92, Math.min(134, minMidRadius));
  const rIn = Math.max(66, Math.round(rMid - ringThickness / 2));
  const rOut = Math.round(rMid + ringThickness / 2);
  const channelGap = n >= 11 ? 10 : 11;
  const rHub = Math.max(52, rIn - channelGap);
  const size = (rOut + WHEEL_PADDING) * 2;
  const hubDiameter = rHub * 2;
  return {
    size,
    cx: size / 2,
    cy: size / 2,
    rIn,
    rOut,
    rMid,
    rHub,
    hubDiameter,
    channelGap: rIn - rHub,
    iconSize: n >= 11 ? 19 : 21,
    // 扇区无缝拼成整块圆环，靠精致描边与外缘品牌弧分隔
    gapPx: 0,
    cornerRadius: 0,
  };
}

/**
 * 生成等宽缝隙 + 四角圆角的环形扇区 SVG 路径（中空分瓣圆盘单片）。
 * 两侧径向边以 `asin(halfGap / r)` 偏移，保证缝隙从内环到外环严格平行。
 */
export function buildRoundedSectorPath(
  cx: number,
  cy: number,
  rIn: number,
  rOut: number,
  index: number,
  total: number,
  gapPx: number,
  cornerRadius: number,
): { d: string; midAngle: number; startAngle: number; endAngle: number } {
  const n = Math.max(1, total);
  const step = (2 * Math.PI) / n;
  const midAngle = -Math.PI / 2 + step * index;
  const startSpoke = midAngle - step / 2;
  const endSpoke = midAngle + step / 2;

  if (n === 1) {
    // 单个 CLI 时绘制完整圆环（外圈顺时针 + 内圈逆时针）
    const d = [
      `M ${fmtCoord(cx)} ${fmtCoord(cy - rOut)}`,
      `A ${fmtCoord(rOut)} ${fmtCoord(rOut)} 0 1 1 ${fmtCoord(cx)} ${fmtCoord(cy + rOut)}`,
      `A ${fmtCoord(rOut)} ${fmtCoord(rOut)} 0 1 1 ${fmtCoord(cx)} ${fmtCoord(cy - rOut)}`,
      `M ${fmtCoord(cx)} ${fmtCoord(cy - rIn)}`,
      `A ${fmtCoord(rIn)} ${fmtCoord(rIn)} 0 1 0 ${fmtCoord(cx)} ${fmtCoord(cy + rIn)}`,
      `A ${fmtCoord(rIn)} ${fmtCoord(rIn)} 0 1 0 ${fmtCoord(cx)} ${fmtCoord(cy - rIn)}`,
      'Z',
    ].join(' ');
    return { d, midAngle, startAngle: startSpoke, endAngle: endSpoke };
  }

  const halfGap = gapPx / 2;
  const leftAngleAt = (r: number) => startSpoke + Math.asin(Math.min(0.92, halfGap / r));
  const rightAngleAt = (r: number) => endSpoke - Math.asin(Math.min(0.92, halfGap / r));

  const aOutStart = leftAngleAt(rOut);
  const aOutEnd = rightAngleAt(rOut);
  const aInStart = leftAngleAt(rIn);
  const aInEnd = rightAngleAt(rIn);

  const innerSpan = Math.max(0.02, aInEnd - aInStart);
  const outerSpan = Math.max(0.02, aOutEnd - aOutStart);
  const cr = cornerRadius <= 0 ? 0 : Math.max(
    1.5,
    Math.min(
      cornerRadius,
      (rOut - rIn) * 0.34,
      (innerSpan * rIn) * 0.38,
      (outerSpan * rOut) * 0.38,
    ),
  );

  const dOut = cr / rOut;
  const dIn = cr / rIn;
  const outerArcStart = aOutStart + dOut;
  const outerArcEnd = aOutEnd - dOut;
  const innerArcStart = aInStart + dIn;
  const innerArcEnd = aInEnd - dIn;
  const largeArcOuter = outerArcEnd - outerArcStart > Math.PI ? 1 : 0;
  const largeArcInner = innerArcEnd - innerArcStart > Math.PI ? 1 : 0;

  const [pLeftInEdgeX, pLeftInEdgeY] = polarPoint(cx, cy, rIn + cr, leftAngleAt(rIn + cr));
  const [pLeftOutEdgeX, pLeftOutEdgeY] = polarPoint(cx, cy, rOut - cr, leftAngleAt(rOut - cr));
  const [cLeftOutX, cLeftOutY] = polarPoint(cx, cy, rOut, aOutStart);
  const [pOutStartX, pOutStartY] = polarPoint(cx, cy, rOut, outerArcStart);
  const [pOutEndX, pOutEndY] = polarPoint(cx, cy, rOut, outerArcEnd);
  const [cRightOutX, cRightOutY] = polarPoint(cx, cy, rOut, aOutEnd);
  const [pRightOutEdgeX, pRightOutEdgeY] = polarPoint(cx, cy, rOut - cr, rightAngleAt(rOut - cr));
  const [pRightInEdgeX, pRightInEdgeY] = polarPoint(cx, cy, rIn + cr, rightAngleAt(rIn + cr));
  const [cRightInX, cRightInY] = polarPoint(cx, cy, rIn, aInEnd);
  const [pInEndX, pInEndY] = polarPoint(cx, cy, rIn, innerArcEnd);
  const [pInStartX, pInStartY] = polarPoint(cx, cy, rIn, innerArcStart);
  const [cLeftInX, cLeftInY] = polarPoint(cx, cy, rIn, aInStart);

  const d = [
    `M ${fmtCoord(pLeftInEdgeX)} ${fmtCoord(pLeftInEdgeY)}`,
    `L ${fmtCoord(pLeftOutEdgeX)} ${fmtCoord(pLeftOutEdgeY)}`,
    `Q ${fmtCoord(cLeftOutX)} ${fmtCoord(cLeftOutY)} ${fmtCoord(pOutStartX)} ${fmtCoord(pOutStartY)}`,
    `A ${fmtCoord(rOut)} ${fmtCoord(rOut)} 0 ${largeArcOuter} 1 ${fmtCoord(pOutEndX)} ${fmtCoord(pOutEndY)}`,
    `Q ${fmtCoord(cRightOutX)} ${fmtCoord(cRightOutY)} ${fmtCoord(pRightOutEdgeX)} ${fmtCoord(pRightOutEdgeY)}`,
    `L ${fmtCoord(pRightInEdgeX)} ${fmtCoord(pRightInEdgeY)}`,
    `Q ${fmtCoord(cRightInX)} ${fmtCoord(cRightInY)} ${fmtCoord(pInEndX)} ${fmtCoord(pInEndY)}`,
    `A ${fmtCoord(rIn)} ${fmtCoord(rIn)} 0 ${largeArcInner} 0 ${fmtCoord(pInStartX)} ${fmtCoord(pInStartY)}`,
    `Q ${fmtCoord(cLeftInX)} ${fmtCoord(cLeftInY)} ${fmtCoord(pLeftInEdgeX)} ${fmtCoord(pLeftInEdgeY)}`,
    'Z',
  ].join(' ');

  return { d, midAngle, startAngle: startSpoke, endAngle: endSpoke };
}

/** 生成一段顺时针 SVG 圆弧路径，供扇区外缘品牌色弧条与中心圆受激弧使用 */
export function buildArcPath(
  cx: number,
  cy: number,
  r: number,
  startAngle: number,
  endAngle: number,
): string {
  const span = endAngle - startAngle;
  if (span >= Math.PI * 1.999) {
    return [
      `M ${fmtCoord(cx)} ${fmtCoord(cy - r)}`,
      `A ${fmtCoord(r)} ${fmtCoord(r)} 0 1 1 ${fmtCoord(cx)} ${fmtCoord(cy + r)}`,
      `A ${fmtCoord(r)} ${fmtCoord(r)} 0 1 1 ${fmtCoord(cx)} ${fmtCoord(cy - r)}`,
    ].join(' ');
  }
  const [x1, y1] = polarPoint(cx, cy, r, startAngle);
  const [x2, y2] = polarPoint(cx, cy, r, endAngle);
  const largeArc = span > Math.PI ? 1 : 0;
  return `M ${fmtCoord(x1)} ${fmtCoord(y1)} A ${fmtCoord(r)} ${fmtCoord(r)} 0 ${largeArc} 1 ${fmtCoord(x2)} ${fmtCoord(y2)}`;
}

/** 计算悬停扇区指向中心圆外缘的激光连接段（起点贴近图标内缘，避免穿透镂空图标中心） */
export function computeLaserSegment(
  geom: WheelGeometry,
  midAngle: number,
  popDistance = 3.5,
): LaserSegment {
  const rStart = Math.max(geom.rIn + 10, geom.rMid - 6 + popDistance);
  const rEnd = geom.rHub;
  const length = Math.max(18, rStart - rEnd);
  const [startX, startY] = polarPoint(geom.cx, geom.cy, rStart, midAngle);
  const [hitX, hitY] = polarPoint(geom.cx, geom.cy, rEnd, midAngle);
  return {
    rStart,
    rEnd,
    length,
    angleDeg: (midAngle * 180) / Math.PI,
    startX,
    startY,
    hitX,
    hitY,
  };
}

/**
 * 角度连续展开：在相邻扇区之间切换时按最短圆弧路径累加角度，
 * 避免跨越 ±180° 时激光旋转反向绕一整圈。
 */
export function advanceShortestAngle(prevDeg: number | null, targetDeg: number): number {
  if (prevDeg === null) return targetDeg;
  let delta = ((targetDeg - prevDeg + 180) % 360 + 360) % 360 - 180;
  if (delta === -180) delta = 180;
  return prevDeg + delta;
}

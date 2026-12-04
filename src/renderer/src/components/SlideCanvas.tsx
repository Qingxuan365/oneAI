import React, { useId, useRef } from 'react';
import type { SlideElement, SlideGradient, SlideParagraph, SlidePreview, SlideTextBody, SlideTextRun } from '../../../shared/types';
import { usePackageImage } from '../hooks/usePackageImage';
import { cssGradient, slideUnit as u, svgGradient } from '../slideLayout';

interface PackageRef {
  cwd: string;
  filePath: string;
}

/** 字体名带上中文与通用兜底，缺字体时也不会退回衬线体 */
const fontStack = (font?: string) => `${font ? `"${font}", ` : ''}"Microsoft YaHei", "PingFang SC", sans-serif`;

const Run: React.FC<{ run: SlideTextRun }> = ({ run }) => {
  const decoration = [run.underline && 'underline', run.strike && 'line-through'].filter(Boolean).join(' ');
  const style: React.CSSProperties = {
    fontSize: u(run.baseline ? run.size * 0.7 : run.size),
    color: run.color,
    fontWeight: run.bold ? 700 : undefined,
    fontStyle: run.italic ? 'italic' : undefined,
    textDecoration: decoration || undefined,
    fontFamily: run.font ? fontStack(run.font) : undefined,
    letterSpacing: run.spacing ? u(run.spacing) : undefined,
    verticalAlign: run.baseline ? (run.baseline > 0 ? 'super' : 'sub') : undefined,
  };
  return <span style={style}>{run.text}</span>;
};

const Paragraph: React.FC<{ paragraph: SlideParagraph }> = ({ paragraph }) => {
  const firstSize = paragraph.runs[0]?.size ?? paragraph.emptySize ?? 0.015;
  const style: React.CSSProperties = {
    textAlign: paragraph.align,
    // PowerPoint 的 100% 行距约等于字号的 1.2 倍
    lineHeight: paragraph.lineHeightAbs ? u(paragraph.lineHeightAbs) : String((paragraph.lineHeight ?? 1) * 1.2),
    marginTop: paragraph.spaceBefore ? u(paragraph.spaceBefore) : undefined,
    marginBottom: paragraph.spaceAfter ? u(paragraph.spaceAfter) : undefined,
    paddingLeft: paragraph.marginLeft ? u(paragraph.marginLeft) : undefined,
    textIndent: paragraph.indent ? u(paragraph.indent) : undefined,
    fontSize: u(firstSize),
  };
  if (paragraph.runs.length === 0) return <p className="slide-para" style={style}>{' '}</p>;
  return (
    <p className="slide-para" style={style}>
      {paragraph.bullet && (
        <span className="slide-bullet" style={{ color: paragraph.bulletColor ?? paragraph.runs[0]?.color, fontSize: u(firstSize) }}>{paragraph.bullet}</span>
      )}
      {paragraph.runs.map((run, index) => <Run key={index} run={run} />)}
    </p>
  );
};

const TextBody: React.FC<{ body: SlideTextBody; className?: string }> = ({ body, className = 'slide-text' }) => {
  const [l, t, r, b] = body.insets;
  const style: React.CSSProperties = {
    padding: `${u(t)} ${u(r)} ${u(b)} ${u(l)}`,
    justifyContent: body.anchor === 'middle' ? 'center' : body.anchor === 'bottom' ? 'flex-end' : 'flex-start',
    whiteSpace: body.wrap ? 'pre-wrap' : 'pre',
    writingMode: body.vertical ? 'vertical-rl' : undefined,
  };
  return (
    <div className={className} style={style}>
      {body.paragraphs.map((paragraph, index) => <Paragraph key={index} paragraph={paragraph} />)}
    </div>
  );
};

/** 图片元素：按裁剪比例放大并偏移，外层按元素框裁切（圆角也由外层负责） */
const ElementImage: React.FC<PackageRef & { entry: string; crop?: [number, number, number, number]; opacity?: number }> = ({ cwd, filePath, entry, crop, opacity }) => {
  const ref = useRef<HTMLDivElement>(null);
  const src = usePackageImage(ref, cwd, filePath, entry);
  const [cl, ct, cr, cb] = crop ?? [0, 0, 0, 0];
  const visibleW = Math.max(0.01, 1 - cl - cr);
  const visibleH = Math.max(0.01, 1 - ct - cb);
  return (
    <div ref={ref} className="slide-el-image" data-slide-image={src ? 'loaded' : src === null ? 'failed' : 'pending'}>
      {src && (
        <img
          src={src}
          alt=""
          decoding="async"
          draggable={false}
          style={{
            width: `${100 / visibleW}%`,
            height: `${100 / visibleH}%`,
            left: `${(-cl / visibleW) * 100}%`,
            top: `${(-ct / visibleH) * 100}%`,
            opacity,
          }}
        />
      )}
    </div>
  );
};

function shapeStyle(el: SlideElement): React.CSSProperties {
  const transforms = [
    el.rotate ? `rotate(${el.rotate}deg)` : '',
    el.flipH ? 'scaleX(-1)' : '',
    el.flipV ? 'scaleY(-1)' : '',
  ].filter(Boolean).join(' ');
  const style: React.CSSProperties = {
    left: u(el.x),
    top: u(el.y),
    width: u(el.w),
    height: u(el.h),
    transform: transforms || undefined,
  };
  if (el.geometry !== 'line' && el.geometry !== 'path') {
    if (el.gradient) style.backgroundImage = cssGradient(el.gradient);
    else if (el.fill) style.backgroundColor = el.fill;
    if (el.line) style.border = `${u(el.line.width)} ${el.line.dash === 'dash' ? 'dashed' : el.line.dash === 'dot' ? 'dotted' : 'solid'} ${el.line.color}`;
    if (el.geometry === 'ellipse') style.borderRadius = '50%';
    else if (el.radius) style.borderRadius = u(el.radius);
  }
  if (el.opacity !== undefined && !el.image) style.opacity = el.opacity;
  return style;
}

const LineShape: React.FC<{ el: SlideElement }> = ({ el }) => (
  <svg className="slide-el-line" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
    <line
      x1="0" y1="0" x2="100" y2="100"
      stroke={el.line?.color ?? el.fill ?? '#000'}
      style={{ strokeWidth: u(el.line?.width ?? 0.001) }}
      strokeDasharray={el.line?.dash === 'dash' ? '6 4' : el.line?.dash === 'dot' ? '1 3' : undefined}
      vectorEffect="non-scaling-stroke"
    />
  </svg>
);

/** 自定义形状（a:custGeom）：每条路径按自己的坐标系拉伸到元素框，填充支持纯色与渐变 */
const PathShape: React.FC<{ el: SlideElement }> = ({ el }) => {
  const gradientId = `slide-grad-${useId().replace(/:/g, '')}`;
  const gradient = el.gradient ? svgGradient(el.gradient) : undefined;
  const stops = gradient?.stops.map((stop, index) => <stop key={index} offset={stop.offset} stopColor={stop.color} />);
  const fill = gradient ? `url(#${gradientId})` : el.fill ?? 'none';
  return (
    <>
      {(el.paths ?? []).map((path, index) => (
        <svg key={index} className="slide-el-line" viewBox={`0 0 ${path.w} ${path.h}`} preserveAspectRatio="none" aria-hidden="true" data-slide-path>
          {gradient && index === 0 && (
            <defs>
              {el.gradient?.radial
                ? <radialGradient id={gradientId}>{stops}</radialGradient>
                : <linearGradient id={gradientId} gradientTransform={`rotate(${gradient.rotate} 0.5 0.5)`}>{stops}</linearGradient>}
            </defs>
          )}
          <path
            d={path.d}
            fill={path.noFill ? 'none' : fill}
            stroke={path.noStroke || !el.line ? 'none' : el.line.color}
            style={el.line && !path.noStroke ? { strokeWidth: u(el.line.width) } : undefined}
            strokeDasharray={el.line?.dash === 'dash' ? '6 4' : el.line?.dash === 'dot' ? '1 3' : undefined}
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      ))}
    </>
  );
};

const TableElement: React.FC<{ el: SlideElement }> = ({ el }) => {
  if (!el.table) return null;
  const columns = el.table.colWidths.map((w) => `${w * 100}%`).join(' ');
  return (
    <div className="slide-el-table" style={{ gridTemplateColumns: columns }}>
      {el.table.rows.flatMap((row, r) => row.map((cell, c) => (
        <div key={`${r}-${c}`} className="slide-el-cell" style={{ backgroundColor: cell.fill }}>
          <TextBody body={cell.text} className="slide-text slide-cell-text" />
        </div>
      )))}
    </div>
  );
};

const Element: React.FC<PackageRef & { el: SlideElement }> = ({ el, cwd, filePath }) => (
  <div className="slide-el" style={shapeStyle(el)} data-slide-el={el.kind}>
    {el.geometry === 'line' && <LineShape el={el} />}
    {el.geometry === 'path' && <PathShape el={el} />}
    {el.image && <ElementImage cwd={cwd} filePath={filePath} entry={el.image} crop={el.crop} opacity={el.opacity} />}
    {el.kind === 'table' && <TableElement el={el} />}
    {el.text && el.text.paragraphs.length > 0 && <TextBody body={el.text} />}
  </div>
);

function backgroundStyle(background: SlidePreview['background']): React.CSSProperties {
  if (!background) return {};
  if (background.gradient) return { backgroundImage: cssGradient(background.gradient as SlideGradient) };
  if (background.fill) return { backgroundColor: background.fill };
  return {};
}

/** 按页面坐标绘制一页幻灯片：元素绝对定位，长度用容器宽度（cqw）换算，面板宽窄变化时等比缩放 */
export const SlideCanvas: React.FC<PackageRef & { slide: SlidePreview; aspect: number }> = ({ slide, aspect, cwd, filePath }) => (
  <div className="slide-canvas" style={{ aspectRatio: String(aspect), ...backgroundStyle(slide.background) }} data-slide-canvas>
    {slide.background?.image && (
      <div className="slide-el" style={{ left: 0, top: 0, width: '100%', height: '100%' }}>
        <ElementImage cwd={cwd} filePath={filePath} entry={slide.background.image} />
      </div>
    )}
    {(slide.elements ?? []).map((el, index) => <Element key={index} el={el} cwd={cwd} filePath={filePath} />)}
  </div>
);

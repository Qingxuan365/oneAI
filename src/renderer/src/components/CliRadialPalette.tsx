import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Pin, SlidersHorizontal, User } from 'lucide-react';
import { Account, CliDef } from '../types';
import { folderName } from '../workspaceState';
import { BrandIcon } from './BrandIcon';
import { t } from '../i18n';
import { createExitGhostRef } from '../exitGhost';

interface CliRadialPaletteProps {
  /** 触发按钮的屏幕位置（用于计算圆盘初始锚点与可视区避让） */
  anchorRect: { left: number; right: number; top: number; bottom: number; width: number; height: number };
  folderPath: string;
  clis: CliDef[];
  pinnedCliSet: ReadonlySet<string>;
  accountsForCli: (cliId: string) => Account[];
  focusFirst?: boolean;
  onSelectCli: (cliId: string, accountId?: string) => void;
  onTogglePin?: (cliId: string) => void;
  onCustomNewTask?: () => void;
  onClose: () => void;
}

interface WheelGeometry {
  size: number;
  cx: number;
  cy: number;
  rIn: number;
  rOut: number;
  rMid: number;
  hubDiameter: number;
  iconSize: number;
  gapPx: number;
  cornerRadius: number;
}

const WHEEL_PADDING = 14;
const PIN_BUTTON_SIZE = 18;

/** 按已安装 CLI 数量自适应计算环形尺寸，保证任意数量下扇形块等角均分且互不重叠 */
export function computeRadialWheelGeometry(count: number): WheelGeometry {
  const n = Math.max(1, count);
  const ringThickness = n >= 11 ? 46 : 50;
  const minArcPerSlot = n >= 11 ? 46 : 52;
  const minMidRadius = n <= 2 ? 84 : Math.ceil((minArcPerSlot * n) / (2 * Math.PI));
  const rMid = Math.max(86, Math.min(132, minMidRadius));
  const rIn = Math.max(58, Math.round(rMid - ringThickness / 2));
  const rOut = Math.round(rMid + ringThickness / 2);
  const size = (rOut + WHEEL_PADDING) * 2;
  // 中心圆与扇区内缘贴合，整个圆盘之间不留空隙
  const hubDiameter = rIn * 2;
  return {
    size,
    cx: size / 2,
    cy: size / 2,
    rIn,
    rOut,
    rMid,
    hubDiameter,
    iconSize: n >= 11 ? 19 : 21,
    // 扇区无缝拼成整块圆盘，只靠描边分隔
    gapPx: 0,
    cornerRadius: 0,
  };
}

function polar(cx: number, cy: number, r: number, angle: number): [number, number] {
  return [cx + r * Math.cos(angle), cy + r * Math.sin(angle)];
}

function fmt(n: number): string {
  return n.toFixed(2);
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
): { d: string; midAngle: number } {
  const n = Math.max(1, total);
  const step = (2 * Math.PI) / n;
  const midAngle = -Math.PI / 2 + step * index;

  if (n === 1) {
    // 单个 CLI 时绘制完整圆环（外圈顺时针 + 内圈逆时针）
    const d = [
      `M ${fmt(cx)} ${fmt(cy - rOut)}`,
      `A ${fmt(rOut)} ${fmt(rOut)} 0 1 1 ${fmt(cx)} ${fmt(cy + rOut)}`,
      `A ${fmt(rOut)} ${fmt(rOut)} 0 1 1 ${fmt(cx)} ${fmt(cy - rOut)}`,
      `M ${fmt(cx)} ${fmt(cy - rIn)}`,
      `A ${fmt(rIn)} ${fmt(rIn)} 0 1 0 ${fmt(cx)} ${fmt(cy + rIn)}`,
      `A ${fmt(rIn)} ${fmt(rIn)} 0 1 0 ${fmt(cx)} ${fmt(cy - rIn)}`,
      'Z',
    ].join(' ');
    return { d, midAngle };
  }

  const startSpoke = midAngle - step / 2;
  const endSpoke = midAngle + step / 2;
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

  const [pLeftInEdgeX, pLeftInEdgeY] = polar(cx, cy, rIn + cr, leftAngleAt(rIn + cr));
  const [pLeftOutEdgeX, pLeftOutEdgeY] = polar(cx, cy, rOut - cr, leftAngleAt(rOut - cr));
  const [cLeftOutX, cLeftOutY] = polar(cx, cy, rOut, aOutStart);
  const [pOutStartX, pOutStartY] = polar(cx, cy, rOut, outerArcStart);
  const [pOutEndX, pOutEndY] = polar(cx, cy, rOut, outerArcEnd);
  const [cRightOutX, cRightOutY] = polar(cx, cy, rOut, aOutEnd);
  const [pRightOutEdgeX, pRightOutEdgeY] = polar(cx, cy, rOut - cr, rightAngleAt(rOut - cr));
  const [pRightInEdgeX, pRightInEdgeY] = polar(cx, cy, rIn + cr, rightAngleAt(rIn + cr));
  const [cRightInX, cRightInY] = polar(cx, cy, rIn, aInEnd);
  const [pInEndX, pInEndY] = polar(cx, cy, rIn, innerArcEnd);
  const [pInStartX, pInStartY] = polar(cx, cy, rIn, innerArcStart);
  const [cLeftInX, cLeftInY] = polar(cx, cy, rIn, aInStart);

  const d = [
    `M ${fmt(pLeftInEdgeX)} ${fmt(pLeftInEdgeY)}`,
    `L ${fmt(pLeftOutEdgeX)} ${fmt(pLeftOutEdgeY)}`,
    `Q ${fmt(cLeftOutX)} ${fmt(cLeftOutY)} ${fmt(pOutStartX)} ${fmt(pOutStartY)}`,
    `A ${fmt(rOut)} ${fmt(rOut)} 0 ${largeArcOuter} 1 ${fmt(pOutEndX)} ${fmt(pOutEndY)}`,
    `Q ${fmt(cRightOutX)} ${fmt(cRightOutY)} ${fmt(pRightOutEdgeX)} ${fmt(pRightOutEdgeY)}`,
    `L ${fmt(pRightInEdgeX)} ${fmt(pRightInEdgeY)}`,
    `Q ${fmt(cRightInX)} ${fmt(cRightInY)} ${fmt(pInEndX)} ${fmt(pInEndY)}`,
    `A ${fmt(rIn)} ${fmt(rIn)} 0 ${largeArcInner} 0 ${fmt(pInStartX)} ${fmt(pInStartY)}`,
    `Q ${fmt(cLeftInX)} ${fmt(cLeftInY)} ${fmt(pLeftInEdgeX)} ${fmt(pLeftInEdgeY)}`,
    'Z',
  ].join(' ');

  return { d, midAngle };
}

export const CliRadialPalette: React.FC<CliRadialPaletteProps> = ({
  anchorRect,
  folderPath,
  clis,
  pinnedCliSet,
  accountsForCli,
  focusFirst,
  onSelectCli,
  onTogglePin,
  onCustomNewTask,
  onClose,
}) => {
  const menuRef = useRef<HTMLDivElement | null>(null);
  // 关闭时留下残影播放收起动画；残影去掉进场类，避免扇区重放弹出
  const menuGhostRef = useMemo(() => createExitGhostRef<HTMLDivElement>('radial-palette-exit', ['radial-palette-enter'], (node) => { menuRef.current = node; }), []);
  const [activeCliId, setActiveCliId] = useState<string | null>(null);
  const [accountCliId, setAccountCliId] = useState<string | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  const geom = useMemo(() => computeRadialWheelGeometry(clis.length), [clis.length]);

  const sectors = useMemo(
    () =>
      clis.map((cli, index) => {
        const { d, midAngle } = buildRoundedSectorPath(
          geom.cx,
          geom.cy,
          geom.rIn,
          geom.rOut,
          index,
          clis.length,
          geom.gapPx,
          geom.cornerRadius,
        );
        const [ix, iy] = polar(geom.cx, geom.cy, geom.rMid, midAngle);
        const [pinX, pinY] = polar(geom.cx, geom.cy, geom.rOut - 8, midAngle + Math.min(0.24, Math.PI / Math.max(clis.length * 2.1, 4)));
        return {
          cli,
          d,
          midAngle,
          ix,
          iy,
          pinX,
          pinY,
          popX: Math.cos(midAngle) * 3.5,
          popY: Math.sin(midAngle) * 3.5,
        };
      }),
    [clis, geom],
  );

  // 若某个 CLI 有多账号且当前悬停/聚焦在其上，展示紧贴圆盘下方的紧凑账号选择条
  const hoveredCli = useMemo(() => clis.find((item) => item.id === activeCliId) ?? null, [clis, activeCliId]);
  const shownAccountCli = useMemo(() => {
    const id = accountCliId ?? activeCliId;
    if (!id) return null;
    const cli = clis.find((item) => item.id === id);
    if (!cli || accountsForCli(cli.id).length === 0) return null;
    return cli;
  }, [accountCliId, activeCliId, clis, accountsForCli]);
  const shownAccounts = shownAccountCli ? accountsForCli(shownAccountCli.id) : [];

  const fallbackPos = useMemo(() => {
    const preferredLeft = anchorRect.right + 10;
    const preferredTop = anchorRect.top + anchorRect.height / 2 - geom.size / 2;
    const maxLeft = Math.max(8, window.innerWidth - geom.size - 8);
    const maxTop = Math.max(48, window.innerHeight - geom.size - 8);
    const left = preferredLeft <= maxLeft
      ? Math.max(8, preferredLeft)
      : Math.max(8, Math.min(anchorRect.left - geom.size - 10, maxLeft));
    const top = Math.max(48, Math.min(preferredTop, maxTop));
    return { left, top };
  }, [anchorRect, geom.size]);

  useLayoutEffect(() => {
    if (!menuRef.current) { setPos(null); return; }
    const maxLeft = Math.max(8, window.innerWidth - menuRef.current.offsetWidth - 8);
    const maxTop = Math.max(48, window.innerHeight - menuRef.current.offsetHeight - 8);
    setPos({
      left: Math.max(8, Math.min(fallbackPos.left, maxLeft)),
      top: Math.max(48, Math.min(fallbackPos.top, maxTop)),
    });
  }, [fallbackPos]);

  useEffect(() => {
    const root = menuRef.current;
    if (!root) return;
    const target = focusFirst
      ? root.querySelector<HTMLElement>('[role="menuitem"]:not(:disabled)') ?? root
      : root;
    requestAnimationFrame(() => target.focus());
  }, [focusFirst]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const root = menuRef.current;
    if (!root) return;
    const items = [...root.querySelectorAll<HTMLButtonElement>(':is([role="menuitem"], [role="menuitemcheckbox"]):not(:disabled)')];
    if (items.length === 0) return;
    const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
      e.preventDefault();
      e.stopPropagation();
      items[(currentIndex + 1) % items.length]?.focus();
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
      e.preventDefault();
      e.stopPropagation();
      items[(currentIndex <= 0 ? items.length : currentIndex) - 1]?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      e.stopPropagation();
      items[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      e.stopPropagation();
      items[items.length - 1]?.focus();
    }
  };

  const finalPos = pos ?? fallbackPos;
  const folderShortName = folderName(folderPath);

  return (
    <div
      ref={menuGhostRef}
      role="menu"
      aria-label={t('在 {name} 中新建任务', { name: folderShortName })}
      data-cli-radial-palette
      tabIndex={-1}
      style={{ left: finalPos.left, top: finalPos.top, width: geom.size }}
      className="radial-palette-enter pointer-events-none fixed z-50 select-none overflow-visible outline-none"
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={handleKeyDown}
      onMouseLeave={() => {
        setActiveCliId(null);
        setAccountCliId(null);
      }}
    >
      <div className="relative" style={{ width: geom.size, height: geom.size }}>
        {/* 中空圆角分瓣色环底盘：中性磨砂底色，悬停/聚焦时主题强调色高亮并微幅外扩 */}
        <svg
          width={geom.size}
          height={geom.size}
          viewBox={`0 0 ${geom.size} ${geom.size}`}
          className="radial-palette-svg pointer-events-none block overflow-visible"
          aria-hidden="true"
        >
          {/* 圆形透明垫片：覆盖瓣间缝隙防止划过时闪烁，同时让圆盘外四个角仍可点击关闭 */}
          <circle
            cx={geom.cx}
            cy={geom.cy}
            r={geom.rOut + 6}
            fill="transparent"
            className="pointer-events-auto"
          />
          {/* 不透明灰色整盘底：扇区弹出或描边之间都不会透出底部内容 */}
          <circle cx={geom.cx} cy={geom.cy} r={geom.rOut} className="radial-palette-disc" />
          {sectors.map(({ cli, d, popX, popY }, index) => {
            const isActive = activeCliId === cli.id;
            const isPinned = pinnedCliSet.has(cli.id);
            return (
              <path
                key={cli.id}
                d={d}
                data-radial-sector={cli.id}
                data-active={isActive ? 'true' : undefined}
                data-pinned={isPinned ? 'true' : undefined}
                style={{
                  transform: isActive ? `translate(${fmt(popX)}px, ${fmt(popY)}px)` : 'translate(0px, 0px)',
                  '--i': index,
                } as React.CSSProperties}
                className="radial-palette-sector pointer-events-auto cursor-pointer"
                onMouseEnter={() => {
                  setActiveCliId(cli.id);
                  setAccountCliId(accountsForCli(cli.id).length > 0 ? cli.id : null);
                }}
                onClick={() => {
                  onSelectCli(cli.id);
                  onClose();
                }}
              />
            );
          })}
        </svg>
        <span
          aria-hidden="true"
          className="radial-palette-scan pointer-events-none absolute rounded-full"
          style={{ left: geom.cx - geom.rOut, top: geom.cy - geom.rOut, width: geom.rOut * 2, height: geom.rOut * 2 }}
        />

        {/* 每个扇形块中心的 CLI 图标按钮与外缘置顶角标 */}
        {sectors.map(({ cli, ix, iy, pinX, pinY, popX, popY }, index) => {
          const isActive = activeCliId === cli.id;
          const isPinned = pinnedCliSet.has(cli.id);
          const cliAccounts = accountsForCli(cli.id);
          const hasAccounts = cliAccounts.length > 0;
          const slotSize = Math.max(36, Math.min(44, geom.rOut - geom.rIn - 4));
          return (
            <React.Fragment key={cli.id}>
              <button
                type="button"
                role="menuitem"
                data-cli-menu-item={cli.id}
                title={cli.name}
                style={{
                  left: ix - slotSize / 2,
                  top: iy - slotSize / 2,
                  width: slotSize,
                  height: slotSize,
                  transform: isActive ? `translate(${fmt(popX)}px, ${fmt(popY)}px) scale(1.08)` : 'translate(0px, 0px) scale(1)',
                  '--i': index,
                  '--fx': `${fmt(geom.cx - ix)}px`,
                  '--fy': `${fmt(geom.cy - iy)}px`,
                } as React.CSSProperties}
                className="cli-menu-neon-item radial-palette-slot pointer-events-auto absolute flex items-center justify-center rounded-full text-fg outline-none transition-transform duration-150"
                onMouseEnter={() => {
                  setActiveCliId(cli.id);
                  setAccountCliId(hasAccounts ? cli.id : null);
                }}
                onFocus={() => {
                  setActiveCliId(cli.id);
                  setAccountCliId(hasAccounts ? cli.id : null);
                }}
                onClick={() => {
                  onSelectCli(cli.id);
                  onClose();
                }}
              >
                <span className="cli-menu-neon-ring" aria-hidden="true" data-cli-menu-neon />
                <BrandIcon icon={cli.icon} size={geom.iconSize} />
                <span className="sr-only truncate">{cli.name}</span>
                {hasAccounts && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute bottom-0.5 left-1/2 h-1.5 w-1.5 -translate-x-1/2 rounded-full bg-accent ring-1 ring-elevated"
                  />
                )}
              </button>

              {onTogglePin && (
                <button
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={isPinned}
                  aria-label={t('置顶 {name}', { name: cli.name })}
                  title={isPinned ? t('取消置顶 {name}', { name: cli.name }) : t('置顶 {name}', { name: cli.name })}
                  style={{
                    left: pinX - PIN_BUTTON_SIZE / 2,
                    top: pinY - PIN_BUTTON_SIZE / 2,
                    width: PIN_BUTTON_SIZE,
                    height: PIN_BUTTON_SIZE,
                    transform: isActive ? `translate(${fmt(popX)}px, ${fmt(popY)}px)` : 'translate(0px, 0px)',
                  }}
                  className={`radial-palette-pin pointer-events-auto absolute flex items-center justify-center rounded-full border transition-all duration-150 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent ${
                    isPinned
                      ? 'border-accent/60 bg-elevated text-accent opacity-100 shadow-sm'
                      : isActive
                        ? 'border-line-strong/80 bg-elevated text-fg-faint opacity-100 hover:border-accent/60 hover:text-accent'
                        : 'border-line-strong/70 bg-elevated text-fg-faint opacity-0 hover:opacity-100'
                  }`}
                  onMouseEnter={() => setActiveCliId(cli.id)}
                  onFocus={() => setActiveCliId(cli.id)}
                  onClick={(e) => {
                    e.stopPropagation();
                    const button = e.currentTarget;
                    onTogglePin(cli.id);
                    requestAnimationFrame(() => {
                      if (button.isConnected && document.activeElement === document.body) button.focus();
                    });
                  }}
                >
                  <Pin size={10} className={isPinned ? 'fill-current' : undefined} />
                </button>
              )}
            </React.Fragment>
          );
        })}

        {/* 圆环中心圆盘：悬停时显示当前 CLI 名称；常态显示文件夹简称与自定义新建入口 */}
        <div
          style={{
            left: geom.cx - geom.hubDiameter / 2,
            top: geom.cy - geom.hubDiameter / 2,
            width: geom.hubDiameter,
            height: geom.hubDiameter,
          }}
          className="radial-palette-hub bg-elevated pointer-events-auto absolute flex flex-col items-center justify-center rounded-full border border-line-strong/75 px-2 text-center"
          onMouseEnter={() => {
            setActiveCliId(null);
            setAccountCliId(null);
          }}
        >
          {hoveredCli ? (
            <div className="pointer-events-none flex w-full flex-col items-center justify-center gap-1 px-1">
              <BrandIcon icon={hoveredCli.icon} size={18} />
              <span className="max-w-full truncate text-xs font-medium leading-tight text-fg" data-radial-center-label>
                {hoveredCli.name}
              </span>
              {pinnedCliSet.has(hoveredCli.id) && (
                <Pin size={9} className="fill-current text-accent" aria-hidden="true" />
              )}
            </div>
          ) : (
            <div className="flex w-full flex-col items-center justify-center gap-1.5">
              <span className="max-w-full truncate px-1 text-xs font-medium text-fg-subtle" title={folderPath}>
                {folderShortName}
              </span>
              {onCustomNewTask && (
                <button
                  type="button"
                  role="menuitem"
                  title={t('自定义命令与目录…')}
                  className="inline-flex items-center gap-1 rounded-full border border-line-strong/75 bg-surface/80 px-2 py-0.5 text-2xs text-fg-muted transition-colors hover:border-accent/60 hover:bg-hover hover:text-fg focus-visible:border-accent focus-visible:bg-hover focus-visible:text-fg focus-visible:outline-none"
                  onClick={() => {
                    onCustomNewTask();
                    onClose();
                  }}
                >
                  <SlidersHorizontal size={10} className="shrink-0" />
                  <span>{t('自定义')}</span>
                  <span className="sr-only">{t('自定义命令与目录…')}</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* 多账号快速选择条：悬停或聚焦到配置了多账号的 CLI 时紧贴圆盘底部浮现 */}
      {shownAccountCli && shownAccounts.length > 0 && (
        <div
          className="radial-palette-accounts bg-elevated pointer-events-auto mt-1.5 flex flex-wrap items-center justify-center gap-1 rounded-xl border border-line-strong/80 px-2 py-1.5 shadow-lg"
          onMouseEnter={() => {
            setActiveCliId(shownAccountCli.id);
            setAccountCliId(shownAccountCli.id);
          }}
        >
          <button
            type="button"
            role="menuitem"
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-fg-muted transition-colors hover:bg-hover hover:text-fg focus-visible:bg-hover focus-visible:text-fg focus-visible:outline-none"
            onClick={() => {
              onSelectCli(shownAccountCli.id);
              onClose();
            }}
          >
            <BrandIcon icon={shownAccountCli.icon} size={12} />
            <span>{t('默认账号')}</span>
          </button>
          {shownAccounts.map((account) => (
            <button
              key={account.id}
              type="button"
              role="menuitem"
              data-cli-menu-item={`${shownAccountCli.id}:${account.id}`}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-fg-subtle transition-colors hover:bg-hover hover:text-fg focus-visible:bg-hover focus-visible:text-fg focus-visible:outline-none"
              onClick={() => {
                onSelectCli(shownAccountCli.id, account.id);
                onClose();
              }}
            >
              <User size={11} className="shrink-0" />
              <span className="max-w-[7.5rem] truncate">{t('用 {name} 新建', { name: account.name })}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

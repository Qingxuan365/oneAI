import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Pin, SlidersHorizontal, User } from 'lucide-react';
import { Account, CliDef } from '../types';
import { folderName } from '../workspaceState';
import { BrandIcon } from './BrandIcon';
import { t } from '../i18n';
import { createExitGhostRef } from '../exitGhost';
import {
  advanceShortestAngle,
  buildArcPath,
  buildRoundedSectorPath,
  computeLaserSegment,
  computeRadialWheelGeometry,
  fmtCoord,
  polarPoint,
  resolveCliBrandRgb,
} from '../radialPalette';

export { buildRoundedSectorPath, computeRadialWheelGeometry } from '../radialPalette';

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

interface LaserVisualState {
  angleDeg: number;
  length: number;
  rgb: string | null;
  animateRotate: boolean;
  pulseKey: number;
}

const PIN_BUTTON_SIZE = 16;
const SECTOR_POP_PX = 3.5;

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
  const [laserState, setLaserState] = useState<LaserVisualState | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  const geom = useMemo(() => computeRadialWheelGeometry(clis.length), [clis.length]);

  const sectors = useMemo(
    () =>
      clis.map((cli, index) => {
        const { d, midAngle, startAngle, endAngle } = buildRoundedSectorPath(
          geom.cx,
          geom.cy,
          geom.rIn,
          geom.rOut,
          index,
          clis.length,
          geom.gapPx,
          geom.cornerRadius,
        );
        const [ix, iy] = polarPoint(geom.cx, geom.cy, geom.rMid, midAngle);
        const pinAngleOffset = clis.length <= 1 ? 0.34 : Math.min(0.36, (Math.PI / clis.length) * 0.62);
        const [pinX, pinY] = polarPoint(geom.cx, geom.cy, geom.rOut - 15, midAngle + pinAngleOffset);
        const arcPad = clis.length <= 1 ? 0 : Math.min(0.08, ((endAngle - startAngle) * 0.12));
        const outerArcD = buildArcPath(
          geom.cx,
          geom.cy,
          geom.rOut - 2.4,
          startAngle + arcPad,
          endAngle - arcPad,
        );
        const brandRgb = resolveCliBrandRgb(cli.id, cli.icon);
        return {
          cli,
          d,
          outerArcD,
          brandRgb,
          midAngle,
          ix,
          iy,
          pinX,
          pinY,
          popX: Math.cos(midAngle) * SECTOR_POP_PX,
          popY: Math.sin(midAngle) * SECTOR_POP_PX,
        };
      }),
    [clis, geom],
  );

  // 中心圆外缘受激弧路径（局部坐标系以圆心为原点，正 X 轴对准命中点，随激光旋转层同步转向）
  const hubImpactArcD = useMemo(
    () => buildArcPath(0, 0, geom.rHub + 1.2, -0.5, 0.5),
    [geom.rHub],
  );

  const activateSector = useCallback((cliId: string | null, syncAccounts = true) => {
    setActiveCliId(cliId);
    if (syncAccounts) {
      setAccountCliId(cliId && accountsForCli(cliId).length > 0 ? cliId : null);
    }
    if (!cliId) return;
    const target = sectors.find((item) => item.cli.id === cliId);
    if (!target) return;
    const segment = computeLaserSegment(geom, target.midAngle, SECTOR_POP_PX);
    setLaserState((prev) => {
      const wasActive = activeCliId !== null && prev !== null;
      const sameTarget = activeCliId === cliId && prev !== null;
      if (sameTarget) return prev;
      return {
        angleDeg: wasActive ? advanceShortestAngle(prev.angleDeg, segment.angleDeg) : segment.angleDeg,
        length: segment.length,
        rgb: target.brandRgb,
        animateRotate: wasActive,
        pulseKey: (prev?.pulseKey ?? 0) + 1,
      };
    });
  }, [accountsForCli, activeCliId, geom, sectors]);

  // 若某个 CLI 有多账号且当前悬停/聚焦在其上，展示紧贴圆盘下方的紧凑账号选择条
  const activeSector = useMemo(() => sectors.find((item) => item.cli.id === activeCliId) ?? null, [sectors, activeCliId]);
  const hoveredCli = activeSector?.cli ?? null;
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
  const hasActive = activeSector !== null;
  const activeBrandRgb = activeSector?.brandRgb ?? null;

  return (
    <div
      ref={menuGhostRef}
      role="menu"
      aria-label={t('在 {name} 中新建任务', { name: folderShortName })}
      data-cli-radial-palette
      data-has-active={hasActive ? 'true' : undefined}
      tabIndex={-1}
      style={{
        left: finalPos.left,
        top: finalPos.top,
        width: geom.size,
        ...(activeBrandRgb ? { '--active-rgb': activeBrandRgb } : {}),
      } as React.CSSProperties}
      className="radial-palette-enter pointer-events-none fixed z-50 select-none overflow-visible outline-none"
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={handleKeyDown}
      onMouseLeave={() => activateSector(null)}
    >
      <div className="relative" style={{ width: geom.size, height: geom.size }}>
        {/* 品牌色分层圆环底盘：各 CLI 扇区带低饱和品牌色与外缘彩弧，内侧凹槽为激光束留出清晰通道 */}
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
          {/* 不透明整盘底：扇区弹出或描边之间都不会透出底部内容 */}
          <circle cx={geom.cx} cy={geom.cy} r={geom.rOut} className="radial-palette-disc" />
          {sectors.map(({ cli, d, popX, popY, brandRgb }, index) => {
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
                  transform: isActive ? `translate(${fmtCoord(popX)}px, ${fmtCoord(popY)}px)` : 'translate(0px, 0px)',
                  '--i': index,
                  ...(brandRgb ? { '--sector-rgb': brandRgb } : {}),
                } as React.CSSProperties}
                className="radial-palette-sector pointer-events-auto cursor-pointer"
                onMouseEnter={() => activateSector(cli.id)}
                onClick={() => {
                  onSelectCli(cli.id);
                  onClose();
                }}
              />
            );
          })}
          {/* 外缘品牌光谱弧：打破单调灰环，悬停时该扇区外弧点亮增粗 */}
          {sectors.map(({ cli, outerArcD, popX, popY, brandRgb }, index) => {
            const isActive = activeCliId === cli.id;
            return (
              <path
                key={`arc-${cli.id}`}
                d={outerArcD}
                data-radial-arc={cli.id}
                data-active={isActive ? 'true' : undefined}
                fill="none"
                strokeLinecap="round"
                style={{
                  transform: isActive ? `translate(${fmtCoord(popX)}px, ${fmtCoord(popY)}px)` : 'translate(0px, 0px)',
                  '--i': index,
                  ...(brandRgb ? { '--sector-rgb': brandRgb } : {}),
                } as React.CSSProperties}
                className="radial-palette-arc pointer-events-none"
              />
            );
          })}
          {/* 内环能量槽：位于扇区内缘与中心圆之间，形成深邃的激光飞行通道 */}
          <circle cx={geom.cx} cy={geom.cy} r={geom.rIn} className="radial-palette-channel" />
          <circle
            cx={geom.cx}
            cy={geom.cy}
            r={geom.rHub + geom.channelGap / 2}
            fill="none"
            className="radial-palette-channel-ring"
            data-active={hasActive ? 'true' : undefined}
          />
        </svg>

        {/* 悬停激光连接系统：以圆心为极坐标原点旋转追踪，从扇区图标内缘射入中心圆边界 */}
        {laserState && (
          <div
            aria-hidden="true"
            data-radial-laser
            data-active={hasActive ? 'true' : undefined}
            data-animate-rotate={laserState.animateRotate ? 'true' : undefined}
            style={{
              left: geom.cx,
              top: geom.cy,
              transform: `rotate(${fmtCoord(laserState.angleDeg)}deg)`,
              ...(laserState.rgb ? { '--laser-rgb': laserState.rgb } : {}),
            } as React.CSSProperties}
            className="radial-laser-layer pointer-events-none absolute z-[4]"
          >
            {/* 命中点两侧贴合中心圆外缘的受激能量弧 */}
            <svg
              width="2"
              height="2"
              viewBox="-1 -1 2 2"
              className="radial-laser-hub-arc-svg pointer-events-none absolute left-0 top-0 overflow-visible"
            >
              <path
                d={hubImpactArcD}
                fill="none"
                strokeLinecap="round"
                className="radial-laser-hub-arc"
              />
            </svg>
            {/* 激光光束三层本体（宽柔光晕 + 饱和主束 + 亮芯 + 高速能量光粒） */}
            <div
              key={laserState.pulseKey}
              data-radial-laser-beam
              style={{
                left: geom.rHub,
                width: laserState.length,
                '--laser-len': `${fmtCoord(laserState.length)}px`,
              } as React.CSSProperties}
              className="radial-laser-track absolute top-0"
            >
              <span className="radial-laser-glow" />
              <span className="radial-laser-beam" />
              <span className="radial-laser-core" />
              <span className="radial-laser-lane">
                <span className="radial-laser-pulse" />
              </span>
            </div>
            {/* 命中中心圆外缘的能量焊点与扩散涟漪 */}
            <span
              key={`hit-${laserState.pulseKey}`}
              style={{ left: geom.rHub }}
              className="radial-laser-impact"
            />
            <span
              key={`rip-${laserState.pulseKey}`}
              style={{ left: geom.rHub }}
              className="radial-laser-ripple"
            />
          </div>
        )}

        <span
          aria-hidden="true"
          className="radial-palette-scan pointer-events-none absolute rounded-full"
          style={{ left: geom.cx - geom.rOut, top: geom.cy - geom.rOut, width: geom.rOut * 2, height: geom.rOut * 2 }}
        />

        {/* 每个扇形块中心的 CLI 图标按钮与外缘置顶角标 */}
        {sectors.map(({ cli, ix, iy, pinX, pinY, popX, popY, brandRgb }, index) => {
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
                data-active={isActive ? 'true' : undefined}
                title={cli.name}
                style={{
                  left: ix - slotSize / 2,
                  top: iy - slotSize / 2,
                  width: slotSize,
                  height: slotSize,
                  transform: isActive ? `translate(${fmtCoord(popX)}px, ${fmtCoord(popY)}px) scale(1.12)` : 'translate(0px, 0px) scale(1)',
                  '--i': index,
                  '--fx': `${fmtCoord(geom.cx - ix)}px`,
                  '--fy': `${fmtCoord(geom.cy - iy)}px`,
                  ...(brandRgb ? { '--sector-rgb': brandRgb } : {}),
                } as React.CSSProperties}
                className="cli-menu-neon-item radial-palette-slot pointer-events-auto absolute z-[5] flex items-center justify-center rounded-full text-fg outline-none transition-transform duration-150"
                onMouseEnter={() => activateSector(cli.id)}
                onFocus={() => activateSector(cli.id)}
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
                  data-pinned={isPinned ? 'true' : undefined}
                  data-sector-active={isActive ? 'true' : undefined}
                  style={{
                    left: pinX - PIN_BUTTON_SIZE / 2,
                    top: pinY - PIN_BUTTON_SIZE / 2,
                    width: PIN_BUTTON_SIZE,
                    height: PIN_BUTTON_SIZE,
                    transform: isActive ? `translate(${fmtCoord(popX)}px, ${fmtCoord(popY)}px)` : 'translate(0px, 0px)',
                    '--i': index,
                    ...(brandRgb ? { '--sector-rgb': brandRgb } : {}),
                  } as React.CSSProperties}
                  className="radial-palette-pin pointer-events-auto absolute z-[6] flex items-center justify-center rounded-full border outline-none transition-all duration-150"
                  onMouseEnter={() => activateSector(cli.id, false)}
                  onFocus={() => activateSector(cli.id, false)}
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

        {/* 圆环中心圆盘：悬停时受激光激发显示当前 CLI；常态显示文件夹简称与自定义新建入口 */}
        <div
          data-active={hasActive ? 'true' : undefined}
          style={{
            left: geom.cx - geom.hubDiameter / 2,
            top: geom.cy - geom.hubDiameter / 2,
            width: geom.hubDiameter,
            height: geom.hubDiameter,
            ...(activeBrandRgb ? { '--hub-rgb': activeBrandRgb } : {}),
          } as React.CSSProperties}
          className="radial-palette-hub bg-elevated pointer-events-auto absolute z-[3] flex flex-col items-center justify-center rounded-full border border-line-strong/75 px-2 text-center"
          onMouseEnter={() => activateSector(null)}
        >
          {hoveredCli ? (
            <div key={hoveredCli.id} className="radial-hub-active-content pointer-events-none flex w-full flex-col items-center justify-center gap-1 px-1">
              <span className="radial-hub-icon-halo flex h-7 w-7 items-center justify-center rounded-full">
                <BrandIcon icon={hoveredCli.icon} size={18} />
              </span>
              <span className="max-w-full truncate text-xs font-medium leading-tight text-fg" data-radial-center-label>
                {hoveredCli.name}
              </span>
              {pinnedCliSet.has(hoveredCli.id) && (
                <Pin size={9} className="radial-hub-pin fill-current" aria-hidden="true" />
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
            activateSector(shownAccountCli.id, false);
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

import React, { useLayoutEffect, useRef, useState } from 'react';
import { buildTaskLeadPath, type FolderTaskRoute } from '../../sidebarModel';

/**
 * 文件夹里运行中任务的「电路」进线：沿竖线流入卡片左缘的数据包脉冲，随行布局变化重新测量。
 * 导轨是静态 SVG，只绘制一次；数据包、焊盘闪光与涟漪都是只动 transform / opacity 的 HTML 元素，由合成器驱动，
 * 任务长时间运行时不会让侧栏逐帧重绘（SVG 的 stroke-dashoffset 与子元素 transform 动画都无法合成）。
 */
/** 数据包包体长度（px）与裁切通道半宽 */
const PACKET_LEN = 30;
const LANE_HALF = 3;

export function FolderTaskPulses({ runningIds, layoutKey }: { runningIds: string; layoutKey: string }) {
  const svg = useRef<HTMLDivElement>(null);
  const [routes, setRoutes] = useState<FolderTaskRoute[]>([]);

  useLayoutEffect(() => {
    const list = svg.current?.parentElement;
    if (!list) return;
    const running = new Set(runningIds.split('\0'));
    const rows = Array.from(list.children).filter((node): node is HTMLElement =>
      node instanceof HTMLElement && running.has(node.dataset.taskId ?? ''));
    const measure = () => {
      const next: FolderTaskRoute[] = rows.map((row) => {
        // 容器有 1px border-l，SVG 位于 -left-px -top-[5px]；加 1px 与容器外沿对齐，精准接入卡片左缘中点
        const cardLeft = row.offsetLeft + 1;
        const cardTop = 5 + row.offsetTop;
        const cardHeight = Math.max(18, row.offsetHeight);
        const { d, length, cy } = buildTaskLeadPath(cardLeft, cardTop, cardHeight);
        return {
          id: row.dataset.taskId!,
          d,
          length,
          y: cy,
          x: cardLeft,
        };
      });
      setRoutes((previous) => previous.length === next.length
        && previous.every((route, i) =>
          route.id === next[i].id
          && route.d === next[i].d
          && route.length === next[i].length)
        ? previous : next);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(list);
    rows.forEach((row) => observer.observe(row));
    return () => {
      observer.disconnect();
    };
  }, [runningIds, layoutKey]);

  const yMax = Math.max(0, ...routes.map((route) => route.y + 4));
  const xMax = Math.max(1, ...routes.map((route) => route.x + 3));
  const trunkEndY = Math.max(0, ...routes.map((route) => route.y));

  return (
    <div ref={svg} data-folder-task-pulses aria-hidden="true"
      className="pointer-events-none absolute -left-px -top-[5px] z-[2] !mt-0 text-accent"
      style={{ width: xMax, height: yMax }}>
      <svg width={xMax} height={yMax} className="absolute left-0 top-0 overflow-visible"
        fill="none" strokeLinecap="round" strokeLinejoin="round">
        {/* 柔和导轨底线：垂直主干 + 各运行中卡片的接入支线（静态，只绘制一次） */}
        {trunkEndY > 0 && (
          <path data-folder-task-trunk d={`M 1 0 V ${trunkEndY.toFixed(2)}`} className="folder-task-rail-line" />
        )}
        {routes.map((route) => (
          <path key={route.id} d={route.d} data-folder-task-lead={route.id} className="folder-task-rail-line" />
        ))}
      </svg>
      {routes.map((route) => {
        // 数据包沿「竖段 → 横段」匀速前进：两段各是一条裁切通道，包体在通道内平移；
        // 两段共用同一时间轴，前缘离开竖段的同一刻进入横段。行程含包长，拖尾全部流进卡片后才消失，
        // 前缘到达卡片左缘时接入焊盘同步闪亮并扩散一圈涟漪
        const x0 = 1;
        const vertical = route.y;
        const horizontal = Math.max(0, route.x - x0);
        const lead = vertical + horizontal;
        const travel = lead + PACKET_LEN;
        const travelSec = Math.min(2.2, Math.max(0.9, travel / 115));
        // 行程占整个周期的 78%，其余时间留白，形成「一包一包」的数据节奏
        const cycleSec = travelSec / 0.78;
        const arriveSec = travelSec * (lead / travel);
        const timing = {
          '--flow-duration': `${cycleSec.toFixed(2)}s`,
          '--arrive-delay': `${arriveSec.toFixed(2)}s`,
        } as React.CSSProperties;
        const packet = (from: number, to: number) => ({
          ...timing,
          '--flow-from': `${from.toFixed(1)}px`,
          '--flow-to': `${to.toFixed(1)}px`,
        } as React.CSSProperties);
        return (
          <div key={route.id} data-folder-task-circuit={route.id}>
            <div className="folder-task-lane" style={{ left: x0 - LANE_HALF, top: 0, width: LANE_HALF * 2, height: vertical }}>
              <div className="folder-task-packet folder-task-packet-y" data-folder-task-pulse={route.id}
                style={packet(-PACKET_LEN, lead)} />
            </div>
            {horizontal > 0 && (
              <div className="folder-task-lane" style={{ left: x0, top: vertical - LANE_HALF, width: horizontal, height: LANE_HALF * 2 }}>
                <div className="folder-task-packet folder-task-packet-x" style={packet(-vertical - PACKET_LEN, horizontal)} />
              </div>
            )}
            <div className="folder-task-pad-ping" style={{ ...timing, left: route.x - 2.4, top: route.y - 2.4 }} />
            <div className="folder-task-pad" data-folder-task-pad={route.id} style={{ ...timing, left: route.x - 2, top: route.y - 2 }} />
          </div>
        );
      })}
    </div>
  );
}


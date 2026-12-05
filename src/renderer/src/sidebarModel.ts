import type { CliDef, FolderEntry, GitStatusResult, TaskSession, UpdateState } from './types';
import { folderKey, orderedTasks, taskFolder } from './workspaceState';
import { t } from './i18n';

/** 侧栏的纯逻辑：任务分组与序号、进线路径、宽度限制、更新徽标文案与审核 / 交接 Agent 排序（不依赖 React） */

// 一个文件夹的任务数超过这个值时，侧栏对屏幕外的任务行启用 content-visibility
export const LARGE_FOLDER_TASKS = 30;
// 右键任务菜单按需读取 Git 状态的短缓存：避免重复右键或点选审核 Agent 时重复拉起 git 子进程
export const REVIEW_STATUS_CACHE_TTL_MS = 3_000;
export const REVIEW_STATUS_CACHE_MAX = 24;

export type ReviewGitHint =
  | { kind: 'changes'; count: number; status: GitStatusResult }
  | { kind: 'clean'; status: GitStatusResult }
  | { kind: 'non-git' }
  /** 读取失败但不能确定不是仓库（git 未安装、超时等）：不显示徽标，审核时按 Git 仓库处理 */
  | { kind: 'unknown'; status: GitStatusResult };

export type MenuAnchorRect = { left: number; right: number; top: number; bottom: number; width: number; height: number };
export type MenuState = { x: number; y: number; kind: 'new' | 'folder' | 'task' | 'recent-folder'; folderPath?: string; taskId?: string; focusFirst?: boolean; anchorRect?: MenuAnchorRect };

export interface FolderTaskRoute {
  id: string;
  /** 从文件夹起点沿竖线向下、圆润拐弯向右流进卡片左缘中点的单段进线路径 */
  d: string;
  /** 进线总长（px），用于保持脉冲点平稳流速 */
  length: number;
  /** 卡片左缘中点 y，用于合并主干高度 */
  y: number;
  /** 卡片左缘 x，用于 SVG 宽度 */
  x: number;
}

/** 构造「顶部 (1, 0) → 沿竖线向下 → 圆润拐弯向右 → 卡片左缘中点」的进线路径 */
export function buildTaskLeadPath(
  left: number,
  top: number,
  height: number,
): { d: string; length: number; cy: number } {
  const x0 = 1;
  const xCard = Math.max(x0 + 4, left);
  const h = Math.max(18, height);
  const cy = top + h / 2;
  const cornerR = Math.min(5, (xCard - x0) / 2, Math.max(0, cy - 1));

  const d = [
    `M ${x0} 0`,
    `V ${(cy - cornerR).toFixed(2)}`,
    `Q ${x0} ${cy.toFixed(2)} ${(x0 + cornerR).toFixed(2)} ${cy.toFixed(2)}`,
    `H ${xCard.toFixed(2)}`,
  ].join(' ');

  const leadLen = Math.max(0, cy - cornerR) + (Math.PI * 0.5 * cornerR) + Math.max(0, xCard - x0 - cornerR);
  return { d, length: Math.round(leadLen * 10) / 10, cy };
}

export const SIDEBAR_MIN_WIDTH = 240;
export const SIDEBAR_MAX_WIDTH = 550;

export function clampSidebarWidth(width: number, viewportWidth = window.innerWidth): number {
  const max = Math.max(SIDEBAR_MIN_WIDTH, Math.min(SIDEBAR_MAX_WIDTH, Math.floor(viewportWidth * 0.45)));
  return Math.max(SIDEBAR_MIN_WIDTH, Math.min(max, Math.round(width)));
}

/** 任务按文件夹分组；序号与 App 中 Ctrl+数字 的顺序一致（按侧栏从上到下），单遍建立映射避免 O(folders × tasks) */
export function groupTasksByFolder(folders: FolderEntry[], tasks: TaskSession[]) {
  const byFolder = new Map<string, TaskSession[]>();
  for (const task of tasks) {
    const key = folderKey(taskFolder(task));
    const list = byFolder.get(key);
    if (list) list.push(task);
    else byFolder.set(key, [task]);
  }
  const order = new Map<string, number>();
  orderedTasks(folders, tasks).forEach((task, index) => order.set(task.id, index + 1));
  return { taskOrder: order, tasksByFolder: byFolder };
}

/**
 * 「待我处理」：后台有新输出还没看的任务，以及 Agent 跑完一轮、等待输入的任务；
 * 正在查看、运行中或启动中的任务不列入。
 * 传入 waitingSince 时按等待开始时间升序（等得最久的排最前）；未传或时间相同时，未读在前、其余按侧栏顺序。
 */
export function attentionTasks(
  ordered: TaskSession[],
  unread: ReadonlySet<string> | undefined,
  viewingId: string | null,
  waitingSince?: Readonly<Record<string, number>>,
): TaskSession[] {
  const unreadRank = new Map<string, number>();
  let idx = 0;
  for (const id of unread ?? []) unreadRank.set(id, idx++);
  const orderRank = new Map(ordered.map((task, i) => [task.id, i]));
  const items = ordered.filter((task) => {
    if (task.id === viewingId) return false;
    if (task.status === 'running' || task.status === 'starting') return false;
    return unreadRank.has(task.id) || task.status === 'waiting';
  });
  return items.sort((a, b) => {
    const sa = waitingSince?.[a.id];
    const sb = waitingSince?.[b.id];
    if (sa !== undefined && sb !== undefined && sa !== sb) return sa - sb;
    if (sa !== undefined && sb === undefined) return -1;
    if (sa === undefined && sb !== undefined) return 1;
    const ua = unreadRank.get(a.id);
    const ub = unreadRank.get(b.id);
    if (ua !== undefined && ub !== undefined) return ua - ub;
    if (ua !== undefined) return -1;
    if (ub !== undefined) return 1;
    return (orderRank.get(a.id) ?? 0) - (orderRank.get(b.id) ?? 0);
  });
}

/** 版本号旁的更新徽标：有可用（且未被忽略）、下载中或已就绪的更新时显示 */
export function describeUpdateBadge(updateState: UpdateState | null, ignoredUpdateVersion: string, canOpen: boolean) {
  const show = Boolean(
    canOpen && updateState && (
    updateState.phase === 'downloaded'
    || updateState.phase === 'downloading'
    || (updateState.phase === 'available' && updateState.latestVersion && updateState.latestVersion !== ignoredUpdateVersion)
    ),
  );
  const text = updateState?.phase === 'downloaded'
    ? t('重启更新')
    : updateState?.phase === 'downloading'
      ? `${updateState.progress?.percent ?? 0}%`
      : updateState?.latestVersion
        ? `v${updateState.latestVersion}`
        : '';
  const title = updateState?.phase === 'downloaded'
    ? t('新版本 v{version} 已下载完成，点击重启并安装', { version: updateState.latestVersion ?? '' })
    : updateState?.phase === 'downloading'
      ? t('正在下载新版本（{percent}%）', { percent: updateState.progress?.percent ?? 0 })
      : t('发现新版本 v{version}，点击查看更新', { version: updateState?.latestVersion ?? '' });
  return { show, text, title };
}

/** 一键审核：把当前任务使用的 CLI 沉到底部，防止顺手点到自己审核自己 */
export function orderReviewClis(aiClis: CliDef[], currentCliId?: string): CliDef[] {
  if (!currentCliId) return aiClis;
  return [...aiClis.filter((cli) => cli.id !== currentCliId), ...aiClis.filter((cli) => cli.id === currentCliId)];
}

/** 一键交接：把当前任务使用的 CLI 放在最顶部，方便同 CLI 开干净上下文续跑，也支持切换其他 CLI */
export function orderHandoffClis(aiClis: CliDef[], currentCliId?: string): CliDef[] {
  if (!currentCliId) return aiClis;
  return [...aiClis.filter((cli) => cli.id === currentCliId), ...aiClis.filter((cli) => cli.id !== currentCliId)];
}

/** 右键任务菜单读到的 Git 状态转成审核时可复用的预取结果：确认不是仓库为 null，尚未读到为 undefined，读取失败原样传递 */
export function prefetchedReviewStatus(hint: ReviewGitHint | null): GitStatusResult | null | undefined {
  return hint ? (hint.kind === 'non-git' ? null : hint.status) : undefined;
}

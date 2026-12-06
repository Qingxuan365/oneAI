import type { Terminal } from '@xterm/xterm';
import type { FitAddon } from '@xterm/addon-fit';
import type { WebglAddon } from '@xterm/addon-webgl';
import type { SearchAddon } from '@xterm/addon-search';
import { noteUserActivity } from './taskStatus';

/** xterm 实例与 PTY 之间共用的结构与写入入口（TerminalViewport 与其 hooks 共用） */

// 发给 PTY 的键盘输入与尺寸变化都记一笔，紧随其后的回显 / 重绘输出不算任务在干活（见 taskStatus.ts 的 USER_ECHO_MS）
export const writePty = (id: string, data: string) => { noteUserActivity(id); return window.electronAPI?.writeSession(id, data); };
export const resizePty = (id: string, cols: number, rows: number) => { noteUserActivity(id); return window.electronAPI?.resizeSession(id, cols, rows); };

/** 排队的提示词没有自动发送的原因：CLI 在等待确认信任目录或登录、启动后长时间没有输出，或用户已在终端里自己输入过 */
export type QueuedPromptBlockReason = 'auth' | 'timeout' | 'input';

/**
 * 根据用户发给终端的一段输入推断 CLI 输入框里是否留有未发送的内容（只用于自动投递前的保护，宁可误判为有）：
 * 回车提交、Ctrl+C、Ctrl+U 视为清空；方向键等转义序列与退格无法判断，保持原状；其余文字与粘贴视为有草稿
 */
export function nextDraftState(prev: boolean, data: string): boolean {
  if (!data) return prev;
  if (data.startsWith('\x1b[200~')) return true;
  if (data === '\x03' || data === '\x15') return false;
  if (data === '\x1b\r') return true;
  if (data.endsWith('\r')) return false;
  if (data.startsWith('\x1b') || data === '\x7f' || data === '\b') return prev;
  return /[^\x00-\x1f\x7f]/.test(data) ? true : prev;
}

export type AltScrollPos = 'bottom' | 'middle' | 'top';

export interface TerminalInstance {
  term: Terminal;
  fitAddon: FitAddon;
  searchAddon: SearchAddon;
  webglAddon?: WebglAddon;
  disposeImeAnchor?: () => void;
  disposeScrollListeners?: () => void;
  container: HTMLDivElement;
  pendingData: string;
  flushTimer: NodeJS.Timeout | null;
  lastFlushAt: number;
  flush: () => void;
  /** 滚动到底部时记录的 baseY，用来判断上翻期间是否有新输出 */
  bottomMark: number;
  /** 备用屏（Claude Code / OpenCode 全屏模式）下的滚动位置状态：bottom 仅显回到顶部，middle 双按钮，top 仅显回到底部 */
  altScrollPos: AltScrollPos;
  /** 取消备用屏自动连续跳顶的定时器（用户滚轮、点回到底部、输入或关闭时立刻中止） */
  cancelAltTopScroll?: () => void;
  snapshotLoaded: boolean;
  lastSeq: number;
  earlyChunks: Array<{ data: string; seq?: number }>;
  pendingExitCode?: number;
  resetStoppedHint: () => void;
  inputVersion: number;
  /** 用户输入后输入框里可能还有未发送的内容（见 nextDraftState） */
  hasDraft: boolean;
}

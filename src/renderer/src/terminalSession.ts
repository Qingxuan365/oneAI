import type { Terminal } from '@xterm/xterm';
import type { FitAddon } from '@xterm/addon-fit';
import type { WebglAddon } from '@xterm/addon-webgl';
import type { SearchAddon } from '@xterm/addon-search';
import { noteUserActivity } from './taskStatus';

/** xterm 实例与 PTY 之间共用的结构与写入入口（TerminalViewport 与其 hooks 共用） */

// 发给 PTY 的键盘输入与尺寸变化都记一笔，紧随其后的回显 / 重绘输出不算任务在干活（见 taskStatus.ts 的 USER_ECHO_MS）
export const writePty = (id: string, data: string) => { noteUserActivity(id); return window.electronAPI?.writeSession(id, data); };
export const resizePty = (id: string, cols: number, rows: number) => { noteUserActivity(id); return window.electronAPI?.resizeSession(id, cols, rows); };

/** 排队的提示词没有自动发送的原因：CLI 在等待确认信任目录或登录，或启动后长时间没有输出 */
export type QueuedPromptBlockReason = 'auth' | 'timeout';

export interface TerminalInstance {
  term: Terminal;
  fitAddon: FitAddon;
  searchAddon: SearchAddon;
  webglAddon?: WebglAddon;
  disposeImeAnchor?: () => void;
  container: HTMLDivElement;
  pendingData: string;
  flushTimer: NodeJS.Timeout | null;
  lastFlushAt: number;
  flush: () => void;
  /** 滚动到底部时记录的 baseY，用来判断上翻期间是否有新输出 */
  bottomMark: number;
  /** 备用屏（Claude Code 全屏模式）下是否已切到顶部；为 true 时右下角按钮切换为「回到底部」 */
  altAtTop: boolean;
  snapshotLoaded: boolean;
  lastSeq: number;
  earlyChunks: Array<{ data: string; seq?: number }>;
  pendingExitCode?: number;
  resetStoppedHint: () => void;
  inputVersion: number;
}

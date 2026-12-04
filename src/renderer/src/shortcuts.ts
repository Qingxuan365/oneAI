/**
 * 全局快捷键的按键判定：纯逻辑，不依赖 React 与 DOM。
 * 只占用终端程序基本不用的组合（Ctrl+Tab、Ctrl+数字、Ctrl+Shift+字母、Ctrl+,）；
 * 返回 null 表示不处理（按键继续交给终端），其余结果都要阻止按键继续传播。
 */

export type ShortcutAction =
  | { type: 'none' }
  | { type: 'toggle-file-tree' }
  | { type: 'select-task'; id: string }
  | { type: 'open-settings' }
  | { type: 'new-task'; quick: boolean }
  | { type: 'close-task' }
  | { type: 'toggle-sidebar' }
  | { type: 'toggle-dashboard' }
  | { type: 'open-history' }
  | { type: 'open-usage' };

export type ShortcutKey = Pick<KeyboardEvent, 'ctrlKey' | 'altKey' | 'metaKey' | 'shiftKey' | 'key' | 'code'>;

export interface ShortcutState {
  /** 有弹窗或提醒打开时，快捷键全部让给弹窗 */
  blocked: boolean;
  /** 目录树打开时只保留 Ctrl+Shift+E（关闭目录树） */
  fileTreeOpen: boolean;
  /** 侧栏显示顺序的任务 id，用于 Ctrl+Tab 与 Ctrl+数字 */
  orderedTaskIds: () => readonly string[];
  activeTaskId: string | null;
}

/** 是否可能是全局快捷键：只有单独按住 Ctrl 的组合才需要读取界面状态 */
export const isShortcutCandidate = (e: ShortcutKey) => e.ctrlKey && !e.altKey && !e.metaKey;

export function resolveShortcut(e: ShortcutKey, state: ShortcutState): ShortcutAction | null {
  if (!isShortcutCandidate(e) || state.blocked) return null;
  const key = e.key.toLowerCase();
  if (e.shiftKey && key === 'e') return { type: 'toggle-file-tree' };
  if (state.fileTreeOpen) return null;
  if (key === 'tab') {
    const ordered = state.orderedTaskIds();
    if (ordered.length < 2) return { type: 'none' };
    const index = ordered.indexOf(state.activeTaskId ?? '');
    const next = index < 0
      ? ordered[e.shiftKey ? ordered.length - 1 : 0]
      : ordered[(index + (e.shiftKey ? -1 : 1) + ordered.length) % ordered.length];
    return { type: 'select-task', id: next };
  }
  if (!e.shiftKey && e.code.startsWith('Digit') && e.code !== 'Digit0') {
    const target = state.orderedTaskIds()[Number(e.code.slice(5)) - 1];
    return target ? { type: 'select-task', id: target } : { type: 'none' };
  }
  if (!e.shiftKey && key === ',') return { type: 'open-settings' };
  if (!e.shiftKey) return null;
  switch (key) {
    case 't': return { type: 'new-task', quick: true };
    case 'n': return { type: 'new-task', quick: false };
    case 'w': return { type: 'close-task' };
    case 'b': return { type: 'toggle-sidebar' };
    case 'd': return { type: 'toggle-dashboard' };
    case 'h': return { type: 'open-history' };
    case 'u': return { type: 'open-usage' };
    default: return null;
  }
}

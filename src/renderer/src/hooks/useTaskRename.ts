import { useLayoutEffect, useRef, useState } from 'react';

/** 任务重命名：Esc 取消、Enter / 失焦保存；键盘结束时把焦点还给任务行并抑制焦点外框 */
export function useTaskRename(onRenameTask?: (taskId: string, title: string) => void) {
  const [editing, setEditing] = useState<{ id: string; draft: string } | null>(null);
  const [pendingRenameFocusId, setPendingRenameFocusId] = useState<string | null>(null);
  const taskButtons = useRef(new Map<string, HTMLButtonElement>());
  const finishingRef = useRef(false);

  // 结束重命名：Esc 取消、Enter / 失焦保存；键盘结束时把焦点还给任务行，避免落到 body，并抑制蓝色焦点外框
  const finishRename = (save: boolean, refocus: boolean) => {
    if (!editing || finishingRef.current) return;
    finishingRef.current = true;
    const { id, draft } = editing;
    const title = draft.trim();
    if (save && title) onRenameTask?.(id, title);
    setEditing(null);
    if (refocus) setPendingRenameFocusId(id);
    queueMicrotask(() => { finishingRef.current = false; });
  };

  useLayoutEffect(() => {
    if (!pendingRenameFocusId || editing) return;
    const button = taskButtons.current.get(pendingRenameFocusId);
    setPendingRenameFocusId(null);
    if (button) {
      button.dataset.renameFocused = 'true';
      button.focus();
    }
  }, [pendingRenameFocusId, editing]);
  return { editing, setEditing, finishRename, taskButtons };
}

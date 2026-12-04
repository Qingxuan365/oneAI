import { useState } from 'react';

/** 拖拽排序的状态：文件夹以手柄拖动整行；任务只能在所属文件夹内调整顺序 */
export function useSidebarDrag() {
  const [draggedFolder, setDraggedFolder] = useState<string | null>(null);
  const [folderDropTarget, setFolderDropTarget] = useState<string | null>(null);
  const [folderDropPosition, setFolderDropPosition] = useState<'before' | 'after'>('before');
  const [draggedTask, setDraggedTask] = useState<{ id: string; folder: string } | null>(null);
  const [taskDropTargetId, setTaskDropTargetId] = useState<string | null>(null);
  return { draggedFolder, setDraggedFolder, folderDropTarget, setFolderDropTarget, folderDropPosition, setFolderDropPosition, draggedTask, setDraggedTask, taskDropTargetId, setTaskDropTargetId };
}

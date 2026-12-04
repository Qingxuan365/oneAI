/** 目录树里可聚焦的条目按钮（键盘导航用） */
export function getTreeItemButtons(container: HTMLElement | null): HTMLButtonElement[] {
  if (!container) return [];
  return Array.from(container.querySelectorAll<HTMLButtonElement>('button[role="treeitem"]'));
}

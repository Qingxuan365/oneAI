import type React from 'react';
import type { Account, CliDef, FolderEntry, TaskSession } from '../../types';
import type { MenuState } from '../../sidebarModel';
import type { FolderGitChange } from '../../hooks/useFolderGitChanges';
import type { useTaskRename } from '../../hooks/useTaskRename';
import type { useSidebarDrag } from '../../hooks/useSidebarDrag';

/** 文件夹树、任务行与折叠窄条共用的数据与操作，由 Sidebar 每次渲染时组装 */
export interface SidebarTreeContext {
  folders: FolderEntry[];
  isDashboardActive: boolean;
  activeTaskId: string | null;
  unreadTaskIds?: ReadonlySet<string>;
  summaries: Record<string, { text: string | null }>;
  clockOffsetHours: number;
  taskOrder: Map<string, number>;
  gitBranches: Record<string, string | null>;
  gitChanges: Record<string, FolderGitChange>;
  cliOf: (task: TaskSession) => CliDef | undefined;
  accountOf: (task: TaskSession) => Account | undefined;
  rename: ReturnType<typeof useTaskRename>;
  drag: ReturnType<typeof useSidebarDrag>;
  menu: MenuState | null;
  setMenu: (menu: MenuState | null) => void;
  menuTriggerRef: React.MutableRefObject<HTMLElement | null>;
  openNewMenu: (e: React.MouseEvent, folderPath: string) => void;
  onSelectTask: (taskId: string) => void;
  onCloseTask: (taskId: string, e: React.MouseEvent) => void;
  onRenameTask?: (taskId: string, title: string) => void;
  onReorderTask?: (sourceId: string, targetId: string) => void;
  onReorderFolder: (sourcePath: string, targetPath: string) => void;
  onToggleFolder: (folderPath: string) => void;
  /** 文件夹行悬停出现的目录树按钮：打开以该文件夹为根的目录树，再点同一文件夹则关闭 */
  onOpenFolderTree?: (folderPath: string) => void;
  /** 折叠窄条点文件夹：展开侧栏并展开、定位到该文件夹 */
  onRevealFolder?: (folderPath: string) => void;
  /** 侧栏较窄时分支徽标只显示图标，把宽度留给文件夹名 */
  compactBranches: boolean;
}

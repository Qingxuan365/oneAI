import { useCallback, useState } from 'react';
import type { DirectoryTreeEntry } from '../types';
import type { ProjectEntryKind, ProjectEntryResult } from '../../../shared/types';
import type { ConfirmOptions } from '../components/ConfirmDialog';
import { t } from '../i18n';

/** 正在填写名称的操作：在某目录新建文件 / 文件夹，或重命名已有条目 */
export type EntryNameRequest =
  | { mode: 'create'; kind: ProjectEntryKind; relDir: string }
  | { mode: 'rename'; entry: DirectoryTreeEntry };

interface TreeEntryOpsOptions {
  rootPath: string;
  askConfirm: (options: ConfirmOptions) => Promise<boolean>;
  notify: (title: string, message: string) => Promise<boolean>;
  /** 编辑面板正打开的文件（完整路径）及是否有未保存修改 */
  editorPath: string | null;
  editorDirty: boolean;
  /** 操作成功后刷新目录树；removed 为被删除 / 改名前的完整路径 */
  onChanged: (result: Extract<ProjectEntryResult, { ok: true }>, change: { mode: 'create' | 'rename' | 'delete'; removed?: string }) => void | Promise<void>;
}

const norm = (value: string) => value.replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase();
/** target 是否就是 changed，或位于 changed 这个文件夹里（Windows 路径不区分大小写） */
export const isSameOrInside = (changed: string, target: string) => norm(target) === norm(changed) || norm(target).startsWith(`${norm(changed)}\\`);

/** 目录树右键的新建、重命名与删除（移到回收站）：名称弹窗状态、确认与结果回调 */
export function useTreeEntryOps({ rootPath, askConfirm, notify, editorPath, editorDirty, onChanged }: TreeEntryOpsOptions) {
  const [nameRequest, setNameRequest] = useState<EntryNameRequest | null>(null);

  // 编辑中的文件（或其所在文件夹）有未保存修改时，不允许改名或删除
  const blockedByUnsaved = useCallback((entry: DirectoryTreeEntry) => {
    if (!editorPath || !editorDirty) return false;
    return isSameOrInside(entry.fullPath, editorPath);
  }, [editorPath, editorDirty]);

  const openCreate = useCallback((relDir: string, kind: ProjectEntryKind) => setNameRequest({ mode: 'create', kind, relDir }), []);

  const openRename = useCallback((entry: DirectoryTreeEntry) => {
    if (blockedByUnsaved(entry)) {
      void notify(t('无法重命名'), t('「{name}」里有未保存的修改，请先保存或放弃修改。', { name: entry.name }));
      return;
    }
    setNameRequest({ mode: 'rename', entry });
  }, [blockedByUnsaved, notify]);

  const closeNameRequest = useCallback(() => setNameRequest(null), []);

  /** 提交名称；成功返回 null 并关闭弹窗，失败返回错误文案留在弹窗里显示 */
  const submitName = useCallback(async (name: string): Promise<string | null> => {
    const request = nameRequest;
    const api = window.electronAPI;
    if (!request || !api) return t('操作无效');
    const result = request.mode === 'create'
      ? await api.createProjectEntry?.(rootPath, request.relDir, name, request.kind)
      : await api.renameProjectEntry?.(rootPath, request.entry.relPath, name);
    if (!result) return t('操作无效');
    if (!result.ok) return result.error;
    setNameRequest(null);
    await onChanged(result, request.mode === 'create' ? { mode: 'create' } : { mode: 'rename', removed: request.entry.fullPath });
    return null;
  }, [nameRequest, rootPath, onChanged]);

  const requestDelete = useCallback(async (entry: DirectoryTreeEntry) => {
    if (blockedByUnsaved(entry)) {
      void notify(t('无法删除'), t('「{name}」里有未保存的修改，请先保存或放弃修改。', { name: entry.name }));
      return;
    }
    const confirmed = await askConfirm({
      title: entry.isDir ? t('删除文件夹') : t('删除文件'),
      message: entry.isDir
        ? t('确定删除文件夹「{name}」及其中的全部内容吗？删除后会移到回收站，可从回收站还原。', { name: entry.relPath })
        : t('确定删除文件「{name}」吗？删除后会移到回收站，可从回收站还原。', { name: entry.relPath }),
      confirmLabel: t('删除'),
      danger: true,
    });
    if (!confirmed) return;
    const result = await window.electronAPI?.trashProjectEntry?.(rootPath, entry.relPath);
    if (!result) return;
    if (!result.ok) {
      void notify(t('删除失败'), result.error);
      return;
    }
    await onChanged(result, { mode: 'delete', removed: entry.fullPath });
  }, [blockedByUnsaved, askConfirm, notify, rootPath, onChanged]);

  return { nameRequest, openCreate, openRename, closeNameRequest, submitName, requestDelete };
}

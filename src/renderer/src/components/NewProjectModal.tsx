import React, { useEffect, useRef, useState } from 'react';
import { FolderOpen, FolderPlus, GitBranch } from 'lucide-react';
import { Modal } from './Modal';
import { t } from '../i18n';

export type NewProjectMode = 'create' | 'existing';

export interface NewProjectModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** 创建新项目时的默认存放位置（父目录） */
  defaultParentDir: string;
  /** 打开已有文件夹时的起始浏览路径 */
  defaultExistingDir: string;
  /** 创建或打开已有文件夹成功后的回调 */
  onProjectAdded: (folderPath: string, options?: { gitWarning?: string; rememberParentDir?: string }) => void;
}

function joinPreviewPath(parentDir: string, projectName: string): string {
  const parent = parentDir.trim();
  const name = projectName.trim();
  if (!parent || !name) return '';
  const sep = parent.includes('\\') || /^[A-Za-z]:/.test(parent) ? '\\' : '/';
  const cleaned = parent.replace(/[\\/]+$/, '');
  if (/^[A-Za-z]:$/.test(cleaned)) return `${cleaned}\\${name}`;
  if (!cleaned && parent.startsWith('/')) return `/${name}`;
  return `${cleaned}${sep}${name}`;
}

export const NewProjectModal: React.FC<NewProjectModalProps> = ({
  isOpen,
  onClose,
  defaultParentDir,
  defaultExistingDir,
  onProjectAdded,
}) => {
  const [mode, setMode] = useState<NewProjectMode>('create');
  const [projectName, setProjectName] = useState('');
  const [parentDir, setParentDir] = useState(defaultParentDir);
  const [initGit, setInitGit] = useState(true);
  const [existingDir, setExistingDir] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const existingInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setMode('create');
    setProjectName('');
    setParentDir(defaultParentDir);
    setInitGit(true);
    setExistingDir('');
    setError('');
    setIsSubmitting(false);
  }, [isOpen, defaultParentDir]);

  useEffect(() => {
    if (!isOpen) return;
    const raf = requestAnimationFrame(() => {
      if (mode === 'create') nameInputRef.current?.focus();
      else existingInputRef.current?.focus();
    });
    return () => cancelAnimationFrame(raf);
  }, [isOpen, mode]);

  if (!isOpen) return null;

  const previewPath = joinPreviewPath(parentDir, projectName);
  const canSubmit = mode === 'create'
    ? Boolean(projectName.trim() && parentDir.trim())
    : Boolean(existingDir.trim());

  const handleChooseParentDir = async () => {
    try {
      const selected = await window.electronAPI?.selectWorkspaceDirectory?.(
        parentDir || defaultParentDir,
        t('选择项目存放位置'),
      );
      if (selected) {
        setParentDir(selected);
        setError('');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('无法选择存放位置'));
    }
  };

  const handleChooseExistingDir = async () => {
    try {
      const selected = await window.electronAPI?.selectWorkspaceDirectory?.(
        existingDir || defaultExistingDir,
        t('选择已有项目文件夹'),
      );
      if (selected) {
        setExistingDir(selected);
        setError('');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('无法选择项目文件夹'));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit || isSubmitting) return;
    setIsSubmitting(true);
    setError('');
    try {
      if (mode === 'create') {
        const trimmedParent = parentDir.trim();
        const trimmedName = projectName.trim();
        if (window.electronAPI?.createProject) {
          const result = await window.electronAPI.createProject({
            parentDir: trimmedParent,
            name: trimmedName,
            initGit,
          });
          if (!result.ok || !result.path) {
            setError(result.error || t('创建项目文件夹失败，请检查项目名称和存放位置。'));
            return;
          }
          onProjectAdded(result.path, {
            gitWarning: result.gitWarning,
            rememberParentDir: trimmedParent,
          });
          onClose();
        } else {
          const fallbackPath = joinPreviewPath(trimmedParent, trimmedName);
          if (!fallbackPath) {
            setError(t('请输入项目名称和存放位置。'));
            return;
          }
          onProjectAdded(fallbackPath, { rememberParentDir: trimmedParent });
          onClose();
        }
      } else {
        const trimmedDir = existingDir.trim();
        if (window.electronAPI?.validateWorkspaceDirectory) {
          const check = await window.electronAPI.validateWorkspaceDirectory(trimmedDir);
          if (!check.ok || !check.path) {
            setError(check.error || t('文件夹不存在，请重新选择或检查路径。'));
            return;
          }
          onProjectAdded(check.path);
          onClose();
        } else {
          onProjectAdded(trimmedDir);
          onClose();
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('操作失败，请重试。'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const label = 'mb-1.5 block text-xs font-medium text-fg-muted';
  const hint = 'mt-1.5 text-xs text-fg-faint';

  return (
    <Modal
      isOpen
      onClose={onClose}
      closeDisabled={isSubmitting}
      titleId="new-project-modal-title"
      title={t('新建项目')}
      icon={<FolderPlus size={18} className="text-accent" />}
      footer={(
        <>
          <button type="button" onClick={onClose} disabled={isSubmitting} className="btn-secondary">
            {t('取消')}
          </button>
          <button
            type="submit"
            form="new-project-form"
            disabled={isSubmitting || !canSubmit}
            className="btn-primary"
          >
            {mode === 'create' ? <FolderPlus size={13} /> : <FolderOpen size={13} />}
            <span>
              {isSubmitting
                ? (mode === 'create' ? t('正在创建…') : t('正在打开…'))
                : (mode === 'create' ? t('创建项目') : t('打开文件夹'))}
            </span>
          </button>
        </>
      )}
    >
      <form id="new-project-form" onSubmit={handleSubmit} className="space-y-4">
        {/* 模式切换：创建新项目 / 打开已有文件夹 */}
        <div
          role="tablist"
          aria-label={t('项目添加方式')}
          className="grid grid-cols-2 gap-1 rounded-lg border border-line bg-muted/60 p-1"
        >
          <button
            type="button"
            role="tab"
            data-project-mode="create"
            aria-selected={mode === 'create'}
            disabled={isSubmitting}
            onClick={() => { setMode('create'); setError(''); }}
            className={`flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              mode === 'create'
                ? 'bg-surface text-fg shadow-sm'
                : 'text-fg-muted hover:text-fg'
            }`}
          >
            <FolderPlus size={13} className={mode === 'create' ? 'text-accent' : ''} />
            <span>{t('创建新项目')}</span>
          </button>
          <button
            type="button"
            role="tab"
            data-project-mode="existing"
            aria-selected={mode === 'existing'}
            disabled={isSubmitting}
            onClick={() => { setMode('existing'); setError(''); }}
            className={`flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              mode === 'existing'
                ? 'bg-surface text-fg shadow-sm'
                : 'text-fg-muted hover:text-fg'
            }`}
          >
            <FolderOpen size={13} className={mode === 'existing' ? 'text-accent' : ''} />
            <span>{t('打开已有文件夹')}</span>
          </button>
        </div>

        {error && (
          <div role="alert" className="rounded-md border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger">
            {error}
          </div>
        )}

        {mode === 'create' ? (
          <>
            <div>
              <label htmlFor="new-project-name" className={label}>{t('项目名称')}</label>
              <input
                ref={nameInputRef}
                id="new-project-name"
                type="text"
                value={projectName}
                onChange={(e) => { setProjectName(e.target.value); if (error) setError(''); }}
                className="input"
                placeholder={t('例如：my-app')}
                disabled={isSubmitting}
                required
              />
            </div>

            <div>
              <label htmlFor="new-project-parent" className={label}>{t('存放位置')}</label>
              <div className="flex gap-2">
                <input
                  id="new-project-parent"
                  type="text"
                  value={parentDir}
                  onChange={(e) => { setParentDir(e.target.value); if (error) setError(''); }}
                  className="input min-w-0 flex-1 font-mono"
                  placeholder={defaultParentDir}
                  disabled={isSubmitting}
                  required
                />
                <button
                  type="button"
                  onClick={handleChooseParentDir}
                  disabled={isSubmitting}
                  className="btn-secondary shrink-0"
                  title={t('选择项目存放位置')}
                >
                  <FolderOpen size={14} />
                  <span>{t('选择文件夹')}</span>
                </button>
              </div>
              {previewPath && (
                <p
                  data-project-preview-path
                  className="mt-1.5 truncate rounded bg-muted/60 px-2 py-1 font-mono text-xs text-fg-subtle"
                  title={previewPath}
                >
                  {t('将创建：{path}', { path: previewPath })}
                </p>
              )}
            </div>

            <div className="rounded-lg border border-line/80 bg-surface/60 px-3 py-2.5">
              <label htmlFor="new-project-init-git" className="flex cursor-pointer items-center gap-2 text-ui text-fg">
                <input
                  id="new-project-init-git"
                  type="checkbox"
                  checked={initGit}
                  onChange={(e) => setInitGit(e.target.checked)}
                  disabled={isSubmitting}
                  className="h-3.5 w-3.5 rounded border-line-strong accent-accent"
                />
                <GitBranch size={13} className="shrink-0 text-fg-subtle" aria-hidden="true" />
                <span className="font-medium">{t('初始化 Git 仓库')}</span>
              </label>
              <p className="mt-1 pl-5 text-xs text-fg-faint">
                {t('在新建文件夹中运行 git init，便于使用分支管理与提交功能。')}
              </p>
            </div>
          </>
        ) : (
          <div>
            <label htmlFor="existing-project-dir" className={label}>{t('项目文件夹')}</label>
            <div className="flex gap-2">
              <input
                ref={existingInputRef}
                id="existing-project-dir"
                type="text"
                value={existingDir}
                onChange={(e) => { setExistingDir(e.target.value); if (error) setError(''); }}
                className="input min-w-0 flex-1 font-mono"
                placeholder={defaultExistingDir}
                disabled={isSubmitting}
                required
              />
              <button
                type="button"
                onClick={handleChooseExistingDir}
                disabled={isSubmitting}
                className="btn-secondary shrink-0"
                title={t('选择已有项目文件夹')}
              >
                <FolderOpen size={14} />
                <span>{t('浏览…')}</span>
              </button>
            </div>
            <p className={hint}>{t('把本地已有文件夹加入侧栏，不会结束已在运行的终端。')}</p>
          </div>
        )}
      </form>
    </Modal>
  );
};

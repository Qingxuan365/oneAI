import React, { useEffect, useRef, useState } from 'react';
import { BookOpen, Bot, Check, CircleAlert, FileText, FolderOpen, FolderPlus, GitBranch, ShieldOff, TerminalSquare } from 'lucide-react';
import type { ProjectStarterFile } from '../../../shared/types';
import { Modal } from './Modal';
import { BrandIcon } from './BrandIcon';
import { t, T } from '../i18n';
import { isRemotionProjectName, workflowEntryFile, workflowTemplate, type ProjectWorkflow, type VideoAspectRatio, type VideoFps, type VideoWorkflow } from '../../../shared/workflows';
import { WORKFLOW_META } from './WorkflowBadge';
import { ProjectTypePicker, RemotionScaffoldOption, VIDEO_WORKFLOW_LABELS, VideoFormatPicker, VideoWorkflowPicker } from './ProjectTypePicker';

export type NewProjectMode = 'create' | 'existing';

export interface NewProjectCli {
  id: string;
  name: string;
  icon: string;
}

export interface NewProjectAddedOptions {
  gitWarning?: string;
  rememberParentDir?: string;
  /** 添加后立即在该项目里启动的 CLI */
  startCliId?: string;
  /** 视频与写作项目的类型；编程项目不记录，保留自动识别 */
  workflow?: ProjectWorkflow;
  /** 新建视频与写作项目完成后的第一现场入口文件（如 script.md / edit-brief.md / ideas.md） */
  entryFile?: string;
  /** 只建了空目录，需要在终端里运行 Remotion 脚手架 */
  scaffold?: boolean;
}

export interface NewProjectModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** 创建新项目时的默认存放位置（父目录） */
  defaultParentDir: string;
  /** 打开已有文件夹时的起始浏览路径 */
  defaultExistingDir: string;
  /** 侧栏已有项目所在的父目录，作为常用存放位置快捷选择 */
  recentParents?: string[];
  /** 本机可用的 CLI，用于「创建后启动」 */
  clis?: NewProjectCli[];
  /** 打开时预选的项目类型（主页三张入口卡片），缺省为编程 */
  initialWorkflow?: ProjectWorkflow;
  /** 创建或打开已有文件夹成功后的回调 */
  onProjectAdded: (folderPath: string, options?: NewProjectAddedOptions) => void;
}

const PREFS_KEY = 'oneai_new_project_prefs';
interface NewProjectPrefs {
  initGit: boolean;
  starters: ProjectStarterFile[];
  startCliId: string;
}
const DEFAULT_PREFS: NewProjectPrefs = { initGit: true, starters: [], startCliId: '' };

function loadPrefs(): NewProjectPrefs {
  try {
    const raw = JSON.parse(localStorage.getItem(PREFS_KEY) || 'null');
    if (!raw || typeof raw !== 'object') return DEFAULT_PREFS;
    return {
      initGit: typeof raw.initGit === 'boolean' ? raw.initGit : true,
      starters: Array.isArray(raw.starters) ? raw.starters.filter((item: unknown) => STARTERS.some((s) => s.id === item)) : [],
      startCliId: typeof raw.startCliId === 'string' ? raw.startCliId : '',
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

function savePrefs(prefs: NewProjectPrefs) {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch {}
}

const STARTERS: Array<{ id: ProjectStarterFile; file: string; hint: string; icon: typeof FileText }> = [
  { id: 'readme', file: 'README.md', hint: T('项目说明'), icon: BookOpen },
  { id: 'gitignore', file: '.gitignore', hint: T('忽略依赖、构建产物与密钥'), icon: ShieldOff },
  { id: 'agents', file: 'AGENTS.md', hint: T('写给 AI 编程 CLI 的项目规则'), icon: Bot },
];

// 与主进程 validateProjectName 同一套规则，输入时即时提示；最终仍以主进程校验为准
const INVALID_NAME_CHARS = /[<>:"/\\|?*\x00-\x1f]/;
const WINDOWS_RESERVED_NAME = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;
function projectNameError(raw: string): string {
  const name = raw.trim();
  if (!name) return '';
  if (name === '.' || name === '..' || INVALID_NAME_CHARS.test(name)) return t('项目名称不能包含路径分隔符或特殊字符（< > : " / \\ | ? *）。');
  if (name.endsWith('.')) return t('项目名称不能以点号结尾。');
  if (WINDOWS_RESERVED_NAME.test(name)) return t('项目名称不能使用系统保留名称。');
  return '';
}

function joinPreviewPath(parentDir: string, projectName: string): string {
  const parent = parentDir.trim();
  const name = projectName.trim();
  if (!parent || !name) return '';
  // 沿用用户输入的斜杠方向；都没有时 Windows 盘符用反斜杠
  const sep = parent.includes('\\') ? '\\' : parent.includes('/') ? '/' : /^[A-Za-z]:/.test(parent) ? '\\' : '/';
  const cleaned = parent.replace(/[\\/]+$/, '');
  if (/^[A-Za-z]:$/.test(cleaned)) return `${cleaned}\\${name}`;
  if (!cleaned && parent.startsWith('/')) return `/${name}`;
  return `${cleaned}${sep}${name}`;
}

const shortDir = (dir: string) => dir.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || dir;

/** 目标路径状态：输入时异步检查存放位置是否存在、同名文件夹是否已存在 */
type TargetState = 'idle' | 'checking' | 'available' | 'exists' | 'missing-parent';

const SectionHead: React.FC<{ label: string; children?: React.ReactNode }> = ({ label, children }) => (
  <div className="home-section-head">
    <span className="home-section-label">{label}</span>
    <span className="home-rule" aria-hidden="true" />
    {children}
  </div>
);

export const NewProjectModal: React.FC<NewProjectModalProps> = ({
  isOpen,
  onClose,
  defaultParentDir,
  defaultExistingDir,
  recentParents = [],
  clis = [],
  initialWorkflow,
  onProjectAdded,
}) => {
  const [workflow, setWorkflow] = useState<ProjectWorkflow>(initialWorkflow ?? 'code');
  const [videoWorkflow, setVideoWorkflow] = useState<VideoWorkflow>('remotion');
  const [aspectRatio, setAspectRatio] = useState<VideoAspectRatio>('16:9');
  const [fps, setFps] = useState<VideoFps>(30);
  const [scaffold, setScaffold] = useState(false);
  const [mode, setMode] = useState<NewProjectMode>('create');
  const [projectName, setProjectName] = useState('');
  const [parentDir, setParentDir] = useState(defaultParentDir);
  const [initGit, setInitGit] = useState(true);
  const [starters, setStarters] = useState<ProjectStarterFile[]>([]);
  const [startCliId, setStartCliId] = useState('');
  const [existingDir, setExistingDir] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [target, setTarget] = useState<TargetState>('idle');
  const nameInputRef = useRef<HTMLInputElement>(null);
  const existingInputRef = useRef<HTMLInputElement>(null);

  // 只在弹窗打开的那一刻重置；打开期间默认存放位置随侧栏数据变化时，不清掉用户已输入的内容
  const defaultParentRef = useRef(defaultParentDir);
  defaultParentRef.current = defaultParentDir;
  const initialWorkflowRef = useRef(initialWorkflow);
  initialWorkflowRef.current = initialWorkflow;
  useEffect(() => {
    if (!isOpen) return;
    const prefs = loadPrefs();
    setMode('create');
    setWorkflow(initialWorkflowRef.current ?? 'code');
    setVideoWorkflow('remotion');
    setAspectRatio('16:9');
    setFps(30);
    setScaffold(false);
    setProjectName('');
    setParentDir(defaultParentRef.current);
    setInitGit(prefs.initGit);
    setStarters(prefs.starters);
    setStartCliId(prefs.startCliId);
    setExistingDir('');
    setError('');
    setIsSubmitting(false);
    setTarget('idle');
  }, [isOpen]);
  // 打开时默认位置尚未就绪（为空）的话，就绪后再补上；用户已填写的不覆盖
  useEffect(() => {
    if (isOpen && defaultParentDir) setParentDir((current) => (current.trim() ? current : defaultParentDir));
  }, [isOpen, defaultParentDir]);

  useEffect(() => {
    if (!isOpen) return;
    const raf = requestAnimationFrame(() => {
      if (mode === 'create') nameInputRef.current?.focus();
      else existingInputRef.current?.focus();
    });
    return () => cancelAnimationFrame(raf);
  }, [isOpen, mode]);

  // 脚手架只用于视频项目；create-video 把文件夹名当作项目名，只接受字母、数字和 @ . - _
  const showVideoWorkflow = mode === 'create' && workflow === 'video';
  const showScaffold = showVideoWorkflow && videoWorkflow === 'remotion';
  const useScaffold = showScaffold && scaffold;
  const nameError = projectNameError(projectName)
    || (useScaffold && projectName.trim() && !isRemotionProjectName(projectName) ? t('使用 Remotion 脚手架时，项目名称只能包含字母、数字和 @ . - _。') : '');
  const template = workflowTemplate(workflow, videoWorkflow);
  const templateEntries = template ? [...template.files.map((item) => item.file), ...template.dirs.map((dir) => `${dir}/`)] : [];
  // 专属模板自带 AGENTS.md，不再提供通用的 AGENTS.md 起始文件
  const visibleStarters = STARTERS.filter((item) => !(template && item.id === 'agents'));
  const workflowOption = workflow !== 'code' ? { workflow } : {};
  const previewPath = joinPreviewPath(parentDir, projectName);

  // 停止输入 250 ms 后检查：存放位置不存在、或同名文件夹已存在时提前提示，不必等到提交
  useEffect(() => {
    if (!isOpen || mode !== 'create' || !parentDir.trim()) { setTarget('idle'); return; }
    const validate = window.electronAPI?.validateWorkspaceDirectory;
    if (!validate) { setTarget('idle'); return; }
    let cancelled = false;
    setTarget('checking');
    const timer = window.setTimeout(async () => {
      try {
        const parent = await validate(parentDir.trim());
        if (cancelled) return;
        if (!parent.ok) { setTarget('missing-parent'); return; }
        if (!previewPath || nameError) { setTarget('idle'); return; }
        const existing = await validate(previewPath);
        if (!cancelled) setTarget(existing.ok ? 'exists' : 'available');
      } catch {
        if (!cancelled) setTarget('idle');
      }
    }, 250);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [isOpen, mode, parentDir, previewPath, nameError]);

  if (!isOpen) return null;

  const visibleClis = clis.filter((cli) => cli.id);
  const chosenCli = visibleClis.find((cli) => cli.id === startCliId);
  const parentChoices = [...new Set(recentParents.filter((dir) => dir && dir.trim()))]
    .filter((dir) => dir.replace(/[\\/]+$/, '').toLowerCase() !== parentDir.trim().replace(/[\\/]+$/, '').toLowerCase())
    .slice(0, 4);
  const canSubmit = mode === 'create'
    ? Boolean(projectName.trim() && parentDir.trim() && !nameError && target !== 'exists' && target !== 'missing-parent')
    : Boolean(existingDir.trim());

  // 选项随改随存，下次打开沿用；用函数式更新，连续点击也不会丢失选择
  const persist = (patch: Partial<NewProjectPrefs>) => savePrefs({ ...loadPrefs(), ...patch });
  const toggleStarter = (id: ProjectStarterFile) => setStarters((prev) => {
    const next = prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id];
    persist({ starters: next });
    return next;
  });
  const toggleGit = () => setInitGit((prev) => { persist({ initGit: !prev }); return !prev; });
  const chooseCli = (id: string) => { setStartCliId(id); persist({ startCliId: id }); };

  const handleChooseParentDir = async () => {
    try {
      const selected = await window.electronAPI?.selectWorkspaceDirectory?.(parentDir || defaultParentDir, t('选择项目存放位置'));
      if (selected) { setParentDir(selected); setError(''); }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('无法选择存放位置'));
    }
  };

  const handleChooseExistingDir = async () => {
    try {
      const selected = await window.electronAPI?.selectWorkspaceDirectory?.(existingDir || defaultExistingDir, t('选择已有项目文件夹'));
      if (selected) { setExistingDir(selected); setError(''); }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('无法选择项目文件夹'));
    }
  };

  /** 同名文件夹已存在：直接切到「打开已有文件夹」并填好路径 */
  const openExistingTarget = () => {
    setExistingDir(previewPath);
    setMode('existing');
    setError('');
  };

  const startOption = chosenCli && !useScaffold ? { startCliId: chosenCli.id } : {};
  const effectiveStarters = starters.filter((id) => visibleStarters.some((item) => item.id === id));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit || isSubmitting) return;
    setIsSubmitting(true);
    setError('');
    try {
      if (mode === 'create') {
        const trimmedParent = parentDir.trim();
        const trimmedName = projectName.trim();
        const entryCandidate = !useScaffold ? workflowEntryFile(workflow, showVideoWorkflow ? videoWorkflow : undefined) : null;
        if (window.electronAPI?.createProject) {
          const result = await window.electronAPI.createProject({
            parentDir: trimmedParent,
            name: trimmedName,
            initGit: useScaffold ? false : initGit,
            starterFiles: useScaffold ? [] : effectiveStarters,
            workflow,
            ...(showVideoWorkflow ? { videoWorkflow } : {}),
            ...(showVideoWorkflow && !useScaffold ? { aspectRatio, fps } : {}),
            ...(useScaffold ? { scaffold: true } : {}),
          });
          if (!result.ok || !result.path) {
            setError(result.error || t('创建项目文件夹失败，请检查项目名称和存放位置。'));
            return;
          }
          const entryFile = entryCandidate && (!result.createdFiles || result.createdFiles.includes(entryCandidate)) ? { entryFile: entryCandidate } : {};
          onProjectAdded(result.path, { gitWarning: result.gitWarning, rememberParentDir: trimmedParent, ...startOption, ...workflowOption, ...entryFile, ...(result.scaffold ? { scaffold: true } : {}) });
          onClose();
        } else {
          const fallbackPath = joinPreviewPath(trimmedParent, trimmedName);
          if (!fallbackPath) {
            setError(t('请输入项目名称和存放位置。'));
            return;
          }
          const entryFile = entryCandidate ? { entryFile: entryCandidate } : {};
          onProjectAdded(fallbackPath, { rememberParentDir: trimmedParent, ...startOption, ...workflowOption, ...entryFile });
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
          onProjectAdded(check.path, { ...startOption, ...workflowOption });
        } else {
          onProjectAdded(trimmedDir, { ...startOption, ...workflowOption });
        }
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('操作失败，请重试。'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const fieldLabel = 'mb-1.5 block text-xs font-medium text-fg-muted';
  const targetTone = nameError || target === 'missing-parent' ? 'danger' : target === 'exists' ? 'warning' : target === 'available' ? 'success' : 'idle';
  const targetText = nameError
    ? nameError
    : target === 'missing-parent' ? t('存放位置不存在，请重新选择。')
      : target === 'exists' ? t('这里已有同名文件夹')
        : target === 'available' ? t('可以创建')
          : target === 'checking' ? t('检查中…') : '';
  const submitLabel = isSubmitting
    ? (mode === 'create' ? t('正在创建…') : t('正在打开…'))
    : mode === 'create'
      ? (useScaffold ? t('创建并运行脚手架') : chosenCli ? t('创建并启动 {name}', { name: chosenCli.name }) : t('创建项目'))
      : (chosenCli ? t('打开并启动 {name}', { name: chosenCli.name }) : t('打开文件夹'));

  const optionCard = (active: boolean) => `hud-item project-option ${active ? 'project-option-on' : ''}`;

  return (
    <Modal
      isOpen
      onClose={onClose}
      closeDisabled={isSubmitting}
      titleId="new-project-modal-title"
      title={t('新建项目')}
      icon={<FolderPlus size={16} className="text-accent" />}
      widthClass="max-w-xl"
      panelClassName="hud-surface"
      footer={(
        <>
          <span className="mr-auto hidden items-center gap-1.5 text-2xs text-fg-faint sm:inline-flex">
            <kbd className="home-kbd">Enter</kbd>{mode === 'create' ? t('创建') : t('打开')}
            <kbd className="home-kbd ml-2">Esc</kbd>{t('关闭')}
          </span>
          <button type="button" onClick={onClose} disabled={isSubmitting} className="btn-secondary">
            {t('取消')}
          </button>
          <button type="submit" form="new-project-form" disabled={isSubmitting || !canSubmit} className="btn-primary" data-project-submit>
            {useScaffold ? <TerminalSquare size={13} /> : chosenCli ? <BrandIcon icon={chosenCli.icon} size={13} /> : mode === 'create' ? <FolderPlus size={13} /> : <FolderOpen size={13} />}
            <span>{submitLabel}</span>
          </button>
        </>
      )}
    >
      <form id="new-project-form" onSubmit={handleSubmit} className="project-form space-y-5">
        <div role="tablist" aria-label={t('项目添加方式')} className="project-mode" data-mode={mode}>
          <span className="project-mode-thumb" aria-hidden="true" />
          {([
            { id: 'create', label: t('创建新项目'), icon: FolderPlus },
            { id: 'existing', label: t('打开已有文件夹'), icon: FolderOpen },
          ] as const).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              data-project-mode={id}
              aria-selected={mode === id}
              disabled={isSubmitting}
              onClick={() => { setMode(id); setError(''); }}
              className="project-mode-tab"
            >
              <Icon size={13} aria-hidden="true" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        <div className="space-y-2">
          <SectionHead label={t('项目类型')} />
          <ProjectTypePicker value={workflow} disabled={isSubmitting} onChange={(id) => { setWorkflow(id); setError(''); }} />
        </div>

        {error && (
          <div role="alert" className="flex items-start gap-2 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger">
            <CircleAlert size={13} className="mt-px shrink-0" aria-hidden="true" />
            <span className="whitespace-pre-line">{error}</span>
          </div>
        )}

        {mode === 'create' ? (
          <section className="space-y-3">
            {showVideoWorkflow && (
              <div className="space-y-2">
                <SectionHead label={t('视频制作方式')} />
                <VideoWorkflowPicker value={videoWorkflow} disabled={isSubmitting}
                  onChange={(value) => { setVideoWorkflow(value); setScaffold(false); setError(''); }} />
                {!useScaffold && (
                  <div className="pt-1">
                    <label className={fieldLabel}>{t('目标画幅与帧率')}</label>
                    <VideoFormatPicker
                      aspectRatio={aspectRatio}
                      fps={fps}
                      disabled={isSubmitting}
                      onAspectChange={setAspectRatio}
                      onFpsChange={setFps}
                    />
                  </div>
                )}
              </div>
            )}
            <div>
              <label htmlFor="new-project-name" className={fieldLabel}>{t('项目名称')}</label>
              <input
                ref={nameInputRef}
                id="new-project-name"
                type="text"
                value={projectName}
                onChange={(e) => { setProjectName(e.target.value); if (error) setError(''); }}
                className={`input project-name-input ${nameError ? 'border-danger/70 focus:border-danger focus:ring-danger/25' : ''}`}
                placeholder={t('例如：my-app')}
                aria-invalid={Boolean(nameError)}
                aria-describedby="new-project-target"
                disabled={isSubmitting}
                spellCheck={false}
                autoComplete="off"
                required
              />
            </div>

            <div>
              <label htmlFor="new-project-parent" className={fieldLabel}>{t('存放位置')}</label>
              <div className="flex gap-2">
                <input
                  id="new-project-parent"
                  type="text"
                  value={parentDir}
                  onChange={(e) => { setParentDir(e.target.value); if (error) setError(''); }}
                  className="input min-w-0 flex-1 font-mono text-xs"
                  placeholder={defaultParentDir}
                  disabled={isSubmitting}
                  spellCheck={false}
                  required
                />
                <button type="button" onClick={handleChooseParentDir} disabled={isSubmitting} className="btn-secondary shrink-0" title={t('选择项目存放位置')}>
                  <FolderOpen size={14} />
                  <span>{t('选择文件夹')}</span>
                </button>
              </div>
              {parentChoices.length > 0 && (
                <div className="mt-2 flex flex-wrap items-center gap-1.5" data-project-recent-parents>
                  <span className="text-2xs text-fg-faint">{t('常用位置')}</span>
                  {parentChoices.map((dir) => (
                    <button key={dir} type="button" className="home-chip home-chip-action" title={dir} disabled={isSubmitting}
                      onClick={() => { setParentDir(dir); setError(''); }}>
                      <FolderOpen size={11} aria-hidden="true" />
                      <span className="max-w-[9rem] truncate">{shortDir(dir)}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div id="new-project-target" className="project-target" data-tone={targetTone} aria-live="polite">
              <span className="home-prompt shrink-0" aria-hidden="true">›</span>
              <span className="min-w-0 flex-1 truncate font-mono" data-project-preview-path={previewPath ? '' : undefined} title={previewPath || undefined}>
                {previewPath ? t('将创建：{path}', { path: previewPath }) : t('输入项目名称后显示完整路径')}
              </span>
              {targetText && (
                <span className="project-target-status" data-project-target-status={nameError ? 'invalid-name' : target}>
                  {targetTone === 'success' && <Check size={11} aria-hidden="true" />}
                  {targetText}
                </span>
              )}
              {!nameError && target === 'exists' && (
                <button type="button" className="home-link shrink-0 text-2xs" onClick={openExistingTarget} data-project-open-existing>
                  {t('改为打开它')}
                </button>
              )}
            </div>

            <div className="space-y-2 pt-1">
              <SectionHead label={t('初始化')} />
              {templateEntries.length > 0 && !useScaffold && (
                <p className="text-2xs text-fg-faint" data-project-template-files>
                  {t('{type}模板会写入：{files}', { type: t(showVideoWorkflow ? VIDEO_WORKFLOW_LABELS[videoWorkflow] : WORKFLOW_META[workflow].label), files: templateEntries.join(' · ') })}
                </p>
              )}
              {useScaffold && (
                <p className="text-2xs leading-relaxed text-fg-faint" data-project-scaffold-note>
                  {t('脚手架需要空目录：OneAI 只创建文件夹，模板文件与 Git 由 create-video 处理。命令需要联网，会在新的终端任务里运行，由你在终端里选择模板。')}
                </p>
              )}
              <div className="grid grid-cols-2 gap-2">
                {showScaffold && (
                  <RemotionScaffoldOption checked={scaffold} disabled={isSubmitting} onToggle={() => { setScaffold((prev) => !prev); setError(''); }} />
                )}
                <button type="button" role="switch" aria-checked={initGit && !useScaffold} onClick={toggleGit} disabled={isSubmitting || useScaffold}
                  className={`${optionCard(initGit && !useScaffold)} disabled:opacity-50`} id="new-project-init-git" data-project-option="git">
                  <span className="project-option-icon"><GitBranch size={14} aria-hidden="true" /></span>
                  <span className="min-w-0 flex-1 text-left">
                    <span className="block truncate text-ui font-medium text-fg">{t('Git 仓库')}</span>
                    <span className="block truncate text-2xs text-fg-faint">git init</span>
                  </span>
                  <span className="project-option-check" aria-hidden="true"><Check size={11} /></span>
                </button>
                {visibleStarters.map(({ id, file, hint, icon: Icon }) => (
                  <button key={id} type="button" role="switch" aria-checked={starters.includes(id) && !useScaffold} onClick={() => toggleStarter(id)} disabled={isSubmitting || useScaffold}
                    className={`${optionCard(starters.includes(id) && !useScaffold)} disabled:opacity-50`} data-project-option={id} title={t(hint)}>
                    <span className="project-option-icon"><Icon size={14} aria-hidden="true" /></span>
                    <span className="min-w-0 flex-1 text-left">
                      <span className="block truncate font-mono text-xs font-medium text-fg">{file}</span>
                      <span className="block truncate text-2xs text-fg-faint">{t(hint)}</span>
                    </span>
                    <span className="project-option-check" aria-hidden="true"><Check size={11} /></span>
                  </button>
                ))}
              </div>
            </div>
          </section>
        ) : (
          <section>
            <label htmlFor="existing-project-dir" className={fieldLabel}>{t('项目文件夹')}</label>
            <div className="flex gap-2">
              <input
                ref={existingInputRef}
                id="existing-project-dir"
                type="text"
                value={existingDir}
                onChange={(e) => { setExistingDir(e.target.value); if (error) setError(''); }}
                className="input min-w-0 flex-1 font-mono text-xs"
                placeholder={defaultExistingDir}
                disabled={isSubmitting}
                spellCheck={false}
                required
              />
              <button type="button" onClick={handleChooseExistingDir} disabled={isSubmitting} className="btn-secondary shrink-0" title={t('选择已有项目文件夹')}>
                <FolderOpen size={14} />
                <span>{t('浏览…')}</span>
              </button>
            </div>
            <p className="mt-1.5 text-xs text-fg-faint">{t('把本地已有文件夹加入侧栏，不会结束已在运行的终端。')}</p>
          </section>
        )}

        {visibleClis.length > 0 && !useScaffold && (
          <div className="space-y-2" data-project-start-cli>
            <SectionHead label={t('完成后启动')} />
            <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={t('完成后启动')}>
              <button type="button" role="radio" aria-checked={!chosenCli} onClick={() => chooseCli('')} disabled={isSubmitting}
                className={`project-cli ${!chosenCli ? 'project-cli-on' : ''}`} data-project-cli="">
                <TerminalSquare size={13} aria-hidden="true" />
                <span>{t('不启动')}</span>
              </button>
              {visibleClis.map((cli) => (
                <button key={cli.id} type="button" role="radio" aria-checked={chosenCli?.id === cli.id} onClick={() => chooseCli(cli.id)} disabled={isSubmitting}
                  className={`project-cli ${chosenCli?.id === cli.id ? 'project-cli-on' : ''}`} data-project-cli={cli.id}>
                  <BrandIcon icon={cli.icon} size={13} />
                  <span>{cli.name}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </form>
    </Modal>
  );
};

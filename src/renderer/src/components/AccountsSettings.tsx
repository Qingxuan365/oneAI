import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeftRight, FolderCog, FolderOpen, LogIn, Pencil, Plus, RotateCw, Trash2 } from 'lucide-react';
import { Account, LoginStatus } from '../types';
import { getLanguage, t } from '../i18n';
import { ACCOUNT_CLIS, accountCli, credentialStorageNote, countEnvLines, defaultConfigDir, nextAccountName, parseEnvLines, suggestConfigDir, toSessionAccount, validateAccount } from '../accounts';
import { Modal } from './Modal';

interface AccountsSettingsProps {
  isActive: boolean;                       // 页面可见时才检查登录状态
  accounts: Account[];
  onChange: (accounts: Account[]) => void;
  onLogin: (account: Account) => void;
  /** 切换 Antigravity 账号；未提供时不显示该区域 */
  /** 各 CLI 是否已安装（null 表示尚在检测）：未安装时不新建账号、不自动启动登录 */
  installed?: Record<string, boolean> | null;
  onSwitchAgyAccount?: () => void;
  /** 各账号当前的任务数，删除确认时提示 */
  taskCounts?: Record<string, number>;
}

type StatusEntry = LoginStatus | { error: string } | 'checking';

const LOGIN_CACHE_TTL_MS = 60_000;
const LOGIN_CHECK_CONCURRENCY = 2;
const loginStatusCache = new Map<string, { sig: string; at: number; result: Exclude<StatusEntry, 'checking'> }>();

function accountSig(account: Account): string {
  return `${getLanguage()}|${account.cliId}|${account.configDir.trim()}|${(account.env ?? '').trim()}`;
}

interface Draft {
  id?: string;
  cliId: Account['cliId'];
  name: string;
  configDir: string;
  env: string;
}

function newAccountId(): string {
  return `acc-${(globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`).slice(0, 8)}`;
}

const label = 'mb-1.5 block text-xs font-medium text-fg-muted';

function StatusBadge({ entry }: { entry: StatusEntry | undefined }) {
  if (!entry || entry === 'checking') return <span className="text-xs text-fg-faint">{t('检查登录状态…')}</span>;
  if ('error' in entry) return <span className="truncate text-xs text-danger" title={entry.error}>{t('无法检查')}</span>;
  if (entry.loggedIn === null) return <span className="text-xs text-fg-faint">{t('状态未知')}</span>;
  return entry.loggedIn
    ? <span className="truncate text-xs text-success" title={entry.detail}>{t('已登录')}{entry.detail ? ` · ${entry.detail}` : ''}</span>
    : <span className="text-xs text-warning">{t('未登录')}</span>;
}

interface DirNotice {
  dir: string;
  isFile: boolean;
  reusesExisting: boolean;
}

/** 设置 → 账号：为支持的 CLI 维护多个账号，登录由 CLI 自己完成。 */
export const AccountsSettings: React.FC<AccountsSettingsProps> = ({ isActive, accounts, onChange, onLogin, onSwitchAgyAccount, installed = null, taskCounts = {} }) => {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState('');
  const [envOpen, setEnvOpen] = useState(false);
  const [dirNotice, setDirNotice] = useState<DirNotice | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [addedAccountId, setAddedAccountId] = useState<string | null>(null);
  // 新账号保存后等它出现在 accounts 里（App 的账号引用随渲染更新）再启动登录任务
  const [pendingLoginId, setPendingLoginId] = useState<string | null>(null);
  const [addingCli, setAddingCli] = useState<Account['cliId'] | null>(null);
  // 未安装 CLI 时在对应区域给出的提示
  const [missingCli, setMissingCli] = useState<Account['cliId'] | null>(null);
  const isCliMissing = (cliId: Account['cliId']) => installed?.[cliId] === false;
  const nameRef = useRef<HTMLInputElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const loginRef = useRef<HTMLButtonElement>(null);
  const mountedRef = useRef(true);
  const checkSeqRef = useRef<Record<string, number>>({});
  const latestSigRef = useRef<Map<string, string>>(new Map());
  const dirTouchedRef = useRef(false);
  const suggestTokenRef = useRef(0);
  const draftCli = draft && accountCli(draft.cliId);
  const envLineCount = draft ? countEnvLines(draft.env) : 0;

  // 同步当前存活账号的签名，供异步登录状态检查返回时过滤过期或已删除账号的结果
  const currentSigs = new Map<string, string>();
  for (const account of accounts) currentSigs.set(account.id, accountSig(account));
  latestSigRef.current = currentSigs;

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const [statuses, setStatuses] = useState<Record<string, StatusEntry>>(() => {
    const now = Date.now();
    const initial: Record<string, StatusEntry> = {};
    for (const account of accounts) {
      const cached = loginStatusCache.get(account.id);
      if (cached && cached.sig === accountSig(account) && now - cached.at < LOGIN_CACHE_TTL_MS) {
        initial[account.id] = cached.result;
      }
    }
    return initial;
  });

  const checkStatus = async (account: Account, force = false) => {
    const sig = accountSig(account);
    if (!force) {
      const cached = loginStatusCache.get(account.id);
      if (cached && cached.sig === sig && Date.now() - cached.at < LOGIN_CACHE_TTL_MS) {
        setStatuses((prev) => (prev[account.id] === cached.result ? prev : { ...prev, [account.id]: cached.result }));
        return;
      }
    }
    const seq = (checkSeqRef.current[account.id] ?? 0) + 1;
    checkSeqRef.current[account.id] = seq;
    setStatuses((prev) => ({ ...prev, [account.id]: 'checking' }));
    let result: Exclude<StatusEntry, 'checking'>;
    try {
      result = await window.electronAPI?.checkAccountLogin?.(toSessionAccount(account)) ?? { error: t('当前环境不支持检查') };
    } catch (err) {
      result = { error: err instanceof Error ? err.message : t('检查失败') };
    }
    if (!mountedRef.current) return;
    if (checkSeqRef.current[account.id] !== seq) return;
    if (latestSigRef.current.get(account.id) !== sig) return;
    loginStatusCache.set(account.id, { sig, at: Date.now(), result });
    setStatuses((prev) => ({ ...prev, [account.id]: result }));
  };

  // 打开本页时按需检查各账号登录状态：60 秒内已查过的直接复用缓存，未命中的限制并发数排队运行，避免切选项卡时并发拉起大量 PowerShell 子进程
  useEffect(() => {
    if (!isActive) return;
    let cancelled = false;
    const queue = [...accounts];
    const workers = Array.from({ length: Math.min(LOGIN_CHECK_CONCURRENCY, queue.length) }, async () => {
      while (!cancelled && queue.length > 0) {
        const next = queue.shift();
        if (next) await checkStatus(next, false);
      }
    });
    void Promise.all(workers);
    return () => { cancelled = true; };
    // 只在打开本页时检查；增删改账号后由对应操作单独刷新
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isActive]);

  useEffect(() => {
    if (!pendingLoginId) return;
    const account = accounts.find((item) => item.id === pendingLoginId);
    if (!account) return;
    setPendingLoginId(null);
    loginStatusCache.delete(account.id);
    onLogin(account);
  }, [accounts, pendingLoginId, onLogin]);

  useEffect(() => {
    if (!addedAccountId) return;
    const button = loginRef.current;
    button?.closest('li')?.scrollIntoView({ block: 'nearest' });
    button?.focus({ preventScroll: true });
  }, [addedAccountId]);

  useEffect(() => {
    if (error) errorRef.current?.scrollIntoView({ block: 'nearest' });
  }, [error]);

  // 探测当前输入的配置目录是否已存在文件或是普通文件，提醒用户避免误复用删号残留凭据
  const draftDirTrimmed = draft?.configDir.trim() ?? '';
  const isEditingDraft = Boolean(draft?.id);
  useEffect(() => {
    if (!draftDirTrimmed || !window.electronAPI?.inspectAccountDir) {
      setDirNotice(null);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const info = await window.electronAPI?.inspectAccountDir?.(draftDirTrimmed);
        if (cancelled || !info) return;
        if (info.isFile) {
          setDirNotice({ dir: draftDirTrimmed, isFile: true, reusesExisting: false });
        } else if (!isEditingDraft && info.exists && info.isDirectory && info.hasEntries) {
          setDirNotice({ dir: draftDirTrimmed, isFile: false, reusesExisting: true });
        } else {
          setDirNotice(null);
        }
      } catch {
        if (!cancelled) setDirNotice(null);
      }
    }, 150);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [draftDirTrimmed, isEditingDraft]);

  const openAdd = (cliId: Account['cliId']) => {
    const initialDir = suggestConfigDir(cliId, accounts);
    dirTouchedRef.current = false;
    const token = ++suggestTokenRef.current;
    setDraft({ cliId, name: '', configDir: initialDir, env: '' });
    setEnvOpen(false);
    setDirNotice(null);
    setError('');
    const usedDirs = accounts.filter((a) => a.cliId === cliId).map((a) => a.configDir);
    void window.electronAPI?.suggestAccountDir?.(cliId, usedDirs).then((suggested) => {
      if (!mountedRef.current || suggestTokenRef.current !== token || dirTouchedRef.current || !suggested) return;
      setDraft((current) => (current && !current.id && current.cliId === cliId ? { ...current, configDir: suggested } : current));
    }).catch(() => {});
  };

  /** 一键添加：自动取未使用的配置目录与默认名称，保存后立即在该账号环境下运行登录命令，由 CLI 打开浏览器授权页 */
  const quickAdd = async (cliId: Account['cliId']) => {
    if (addingCli) return;
    // 本机没有该 CLI 时登录必然失败，不新建账号
    if (isCliMissing(cliId)) {
      setMissingCli(cliId);
      return;
    }
    setMissingCli(null);
    setAddingCli(cliId);
    try {
      const usedDirs = accounts.filter((a) => a.cliId === cliId).map((a) => a.configDir);
      let configDir = suggestConfigDir(cliId, accounts);
      try {
        const suggested = await window.electronAPI?.suggestAccountDir?.(cliId, usedDirs);
        if (suggested) configDir = suggested;
      } catch {}
      if (!mountedRef.current) return;
      const candidate = { cliId, name: nextAccountName(cliId, accounts), configDir, env: '' };
      if (validateAccount(candidate, accounts)) {
        // 自动生成的目录不可用时退回表单，让用户自己指定
        openAdd(cliId);
        return;
      }
      const saved: Account = { id: newAccountId(), cliId, name: candidate.name, configDir };
      latestSigRef.current.set(saved.id, accountSig(saved));
      onChange([...accounts, saved]);
      setAddedAccountId(saved.id);
      setPendingLoginId(saved.id);
    } finally {
      if (mountedRef.current) setAddingCli(null);
    }
  };

  const openEdit = (account: Account) => {
    dirTouchedRef.current = true;
    suggestTokenRef.current += 1;
    setDraft({ id: account.id, cliId: account.cliId, name: account.name, configDir: account.configDir, env: account.env ?? '' });
    setEnvOpen(Boolean(account.env?.trim()));
    setDirNotice(null);
    setError('');
  };

  const closeEditor = () => {
    suggestTokenRef.current += 1;
    setDraft(null);
    setEnvOpen(false);
    setDirNotice(null);
    setError('');
  };

  const updateDraft = (patch: Partial<Pick<Draft, 'name' | 'configDir' | 'env'>>) => {
    if ('configDir' in patch) dirTouchedRef.current = true;
    setDraft((current) => current && { ...current, ...patch });
    setError('');
  };

  const chooseDirectory = async () => {
    if (!draft) return;
    try {
      const selected = await window.electronAPI?.selectWorkspaceDirectory?.(draft.configDir || undefined, t('选择账号配置目录'));
      if (selected) updateDraft({ configDir: selected });
    } catch {}
  };

  const save = () => {
    if (!draft) return;
    const problem = validateAccount(draft, accounts.filter((a) => a.id !== draft.id));
    if (problem) {
      if (parseEnvLines(draft.env).error) setEnvOpen(true);
      setError(problem);
      return;
    }
    const trimmedDir = draft.configDir.trim();
    if (dirNotice && dirNotice.dir === trimmedDir && dirNotice.isFile) {
      setError(t('所选路径是已存在的文件，请改用文件夹路径。'));
      return;
    }
    const saved: Account = {
      id: draft.id ?? newAccountId(),
      cliId: draft.cliId,
      name: draft.name.trim(),
      configDir: trimmedDir,
      env: draft.env.trim() || undefined,
    };
    latestSigRef.current.set(saved.id, accountSig(saved));
    onChange(draft.id ? accounts.map((a) => (a.id === saved.id ? saved : a)) : [...accounts, saved]);
    closeEditor();
    if (!draft.id) {
      setAddedAccountId(saved.id);
      // CLI 未安装时只保存账号，装好后再点「登录」
      if (isCliMissing(saved.cliId)) setMissingCli(saved.cliId);
      else setPendingLoginId(saved.id);
    }
    void checkStatus(saved, true);
  };

  const remove = (account: Account) => {
    checkSeqRef.current[account.id] = (checkSeqRef.current[account.id] ?? 0) + 1;
    latestSigRef.current.delete(account.id);
    loginStatusCache.delete(account.id);
    onChange(accounts.filter((a) => a.id !== account.id));
    if (addedAccountId === account.id) setAddedAccountId(null);
    setConfirmDeleteId(null);
    setStatuses((prev) => {
      const next = { ...prev };
      delete next[account.id];
      return next;
    });
  };

  return (
    <>
      <details className="rounded-md border border-line bg-muted px-3 py-2" data-account-guide>
        <summary className="cursor-pointer text-ui text-fg-muted hover:text-fg">{t('添加账号步骤')}</summary>
        <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-xs leading-relaxed text-fg-muted">
          <li>{t('在对应 CLI 下点「添加账号」，OneAI 会自动创建独立的配置目录，并新开一个终端任务运行登录命令。')}</li>
          <li>{t('CLI 会打开浏览器授权页面，在浏览器中登录要添加的账号并授权；没有自动打开时按终端里的提示操作。')}</li>
          <li>{t('登录完成后回到这里，点账号右侧的刷新图标，状态变为「已登录」即可使用。')}</li>
          <li>{t('打开侧栏文件夹的「+」菜单，在对应 CLI 下用该账号新建任务。也可在新建任务弹窗中选择账号。')}</li>
        </ol>
        <p className="mt-2 text-xs leading-relaxed text-fg-faint">
          {t('默认账号（原来就登录的那个）不用添加。每个账号的凭据和会话记录只保存在自己的配置目录里；OneAI 只在启动任务时设置环境变量，不复制、不读取凭据。')}
        </p>
        <p className="mt-1.5 text-xs leading-relaxed text-fg-faint">
          {t('需要自定义配置目录或附加环境变量时，点「添加账号」旁边的文件夹图标。')}
        </p>
      </details>

      {ACCOUNT_CLIS.map((cli) => {
        const list = accounts.filter((account) => account.cliId === cli.id);
        return (
          <section key={cli.id} className="space-y-2.5" aria-label={t('{name} 账号', { name: cli.name })}>
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-ui font-semibold text-fg">
                {cli.name}
                <span className="ml-2 text-xs font-normal text-fg-faint">{t('环境变量 {name}', { name: cli.envVar })}</span>
              </h3>
              <span className="flex shrink-0 items-center gap-1">
                <button type="button" onClick={() => void quickAdd(cli.id)} disabled={addingCli !== null} data-account-quick-add
                  className="btn-secondary shrink-0 px-2.5 py-1 text-xs"
                  title={t('自动创建独立配置目录，并新开终端运行 {command} 打开授权页面', { command: cli.loginCommand })}>
                  <Plus size={12} />{t('添加账号')}
                </button>
                <button type="button" onClick={() => openAdd(cli.id)} className="icon-btn" data-account-custom-add
                  title={t('自定义目录添加')} aria-label={t('自定义目录添加 {name} 账号', { name: cli.name })}>
                  <FolderCog size={13} />
                </button>
              </span>
            </div>
            {missingCli === cli.id && (
              <p role="status" data-account-cli-missing className="rounded-md border border-warning/35 bg-warning/10 px-3 py-2 text-xs leading-relaxed text-warning">
                {t('本机未检测到 {name} 命令，无法登录。请先在「设置 → CLI 更新」安装后再添加或登录账号。', { name: cli.name })}
              </p>
            )}

            <ul className="divide-y divide-line overflow-hidden rounded-md border border-line">
              <li className="flex items-center justify-between gap-3 bg-muted px-3 py-2 text-ui text-fg-muted">
                <span className="min-w-0">
                  <span className="block">{t('默认账号')}</span>
                  <span className="block truncate font-mono text-xs text-fg-faint">{defaultConfigDir(cli.id)}</span>
                </span>
                <span className="shrink-0 text-xs text-fg-faint">{t('不设置环境变量')}</span>
              </li>
              {list.map((account) => {
                const confirmingDelete = confirmDeleteId === account.id;
                return (
                  <li key={account.id} data-account-id={account.id} className={`bg-muted px-3 py-2 text-ui text-fg-muted ${confirmingDelete ? 'space-y-2' : 'flex items-center justify-between gap-3'}`}>
                    <span className="block min-w-0">
                      <span className="flex items-center gap-2">
                        <span className="truncate font-medium text-fg">{account.name}</span>
                        <StatusBadge entry={statuses[account.id]} />
                      </span>
                      <span className="block truncate font-mono text-xs text-fg-faint" title={account.configDir}>{account.configDir}</span>
                    </span>
                    {confirmingDelete ? (
                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line/70 pt-2">
                        <span className="min-w-0 flex-1 text-xs leading-relaxed text-danger">{taskCounts[account.id] ? t('只删除此配置，目录与凭据保留；使用此账号的 {n} 个任务将无法再启动', { n: taskCounts[account.id] }) : t('只删除此配置，目录与凭据保留')}</span>
                        <span className="flex shrink-0 items-center gap-1.5">
                          <button type="button" onClick={() => remove(account)} className="btn-danger px-2.5 py-1 text-xs">{t('确认删除')}</button>
                          <button type="button" onClick={() => setConfirmDeleteId(null)} className="btn-secondary px-2.5 py-1 text-xs">{t('取消')}</button>
                        </span>
                      </div>
                    ) : (
                      <span className="flex shrink-0 items-center gap-1">
                        <button type="button" ref={addedAccountId === account.id ? loginRef : undefined}
                          onClick={() => { setAddedAccountId(null); loginStatusCache.delete(account.id); onLogin(account); }}
                          className={`${addedAccountId === account.id ? 'btn-primary' : 'btn-secondary'} px-2.5 py-1 text-xs`}
                          title={t('在该账号环境下新开终端运行 {command}', { command: cli.loginCommand })}>
                          <LogIn size={12} />{t('登录')}
                        </button>
                        <button type="button" onClick={() => void checkStatus(account, true)} className="icon-btn" title={t('刷新登录状态')} aria-label={t('刷新 {name} 的登录状态', { name: account.name })}>
                          <RotateCw size={13} />
                        </button>
                        <button type="button" onClick={() => openEdit(account)} className="icon-btn" title={t('编辑')} aria-label={t('编辑 {name}', { name: account.name })}>
                          <Pencil size={13} />
                        </button>
                        <button type="button" onClick={() => setConfirmDeleteId(account.id)} className="icon-btn enabled:hover:text-danger" title={t('删除')} aria-label={t('删除 {name}', { name: account.name })}>
                          <Trash2 size={13} />
                        </button>
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
      {onSwitchAgyAccount && (
        <section className="space-y-2.5" aria-label={t('{name} 账号', { name: 'Antigravity' })} data-agy-account>
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-ui font-semibold text-fg">
              Antigravity
              <span className="ml-2 text-xs font-normal text-fg-faint">{t('同一时间只能登录一个账号')}</span>
            </h3>
            <button type="button" onClick={onSwitchAgyAccount} className="btn-secondary shrink-0 px-2.5 py-1 text-xs" data-agy-switch
              title={t('新开终端退出当前登录，再在浏览器中登录要使用的账号')}>
              <ArrowLeftRight size={12} />{t('切换账号')}
            </button>
          </div>
          <p className="rounded-md border border-line bg-muted px-3 py-2 text-xs leading-relaxed text-fg-muted">
            {t('Antigravity 的登录保存在系统凭据管理器中，不随配置目录变化，因此不能多个账号同时登录，只能切换。切换前需关闭正在运行的 Antigravity 任务；Antigravity IDE 使用同一个登录，会一起切换。')}
          </p>
        </section>
      )}
      {draft && draftCli && createPortal(
        <div className="workbench-ui">
          <Modal
            isOpen
            onClose={closeEditor}
            titleId="account-editor-title"
            title={draft.id ? t('编辑 {name} 账号', { name: draftCli.name }) : t('添加 {name} 账号', { name: draftCli.name })}
            widthClass="max-w-lg"
            initialFocusRef={nameRef}
            footer={(
              <>
                <button type="button" onClick={closeEditor} className="btn-secondary">{t('取消')}</button>
                <button type="submit" form="account-editor-form" className="btn-primary">{t('保存')}</button>
              </>
            )}
          >
            <form id="account-editor-form" aria-labelledby="account-editor-title" className="space-y-4"
              onSubmit={(e) => { e.preventDefault(); save(); }}>
              {error && <div ref={errorRef} role="alert" className="rounded-md border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger">{error}</div>}
              <div>
                <label htmlFor="account-name" className={label}>{t('账号名称')}</label>
                <input id="account-name" ref={nameRef} className="input select-text" value={draft.name} placeholder={t('例如：alt、工作、个人')}
                  onChange={(e) => updateDraft({ name: e.target.value })} />
              </div>
              <div>
                <label htmlFor="account-dir" className={label}>{t('配置目录（{name}）', { name: draftCli.envVar })}</label>
                <div className="flex gap-2">
                  <input id="account-dir" className="input min-w-0 flex-1 select-text font-mono" value={draft.configDir}
                    aria-describedby="account-dir-help" onChange={(e) => updateDraft({ configDir: e.target.value })} />
                  <button type="button" onClick={() => void chooseDirectory()} className="btn-secondary shrink-0"><FolderOpen size={14} />{t('选择文件夹')}</button>
                </div>
                <p id="account-dir-help" className="mt-2 text-xs leading-relaxed text-fg-faint">
                  {draft.id ? t('目录不存在时启动任务会自动创建；请为每个账号使用不同的目录。') : t('可直接使用建议目录，也可改用已有配置。目录不存在时会自动创建。')}
                </p>
                <p className="mt-1.5 text-xs leading-relaxed text-fg-faint" data-account-credential-note>{credentialStorageNote(draft.cliId)}</p>
                {dirNotice && dirNotice.dir === draftDirTrimmed && dirNotice.isFile && (
                  <p className="mt-1.5 text-xs leading-relaxed text-danger" data-account-dir-notice="file">
                    {t('所选路径是已存在的文件，请改用文件夹路径。')}
                  </p>
                )}
                {dirNotice && dirNotice.dir === draftDirTrimmed && dirNotice.reusesExisting && (
                  <p className="mt-1.5 text-xs leading-relaxed text-warning" data-account-dir-notice="existing">
                    {t('该目录已存在文件，保存后将直接复用其中的配置与登录信息。')}
                  </p>
                )}
              </div>
              <details open={envOpen} className="rounded-md border border-line bg-muted px-3 py-2">
                <summary
                  onClick={(e) => { e.preventDefault(); setEnvOpen((open) => !open); }}
                  className="cursor-pointer text-xs text-fg-muted hover:text-fg"
                >
                  {t('附加环境变量（可选）')}
                  {envLineCount > 0 && <span className="ml-2 text-fg-faint">{t('已配置 {n} 项', { n: envLineCount })}</span>}
                </summary>
                <textarea id="account-env" aria-label={t('附加环境变量（可选）')} aria-describedby="account-env-help" rows={3}
                  className="input mt-2 select-text font-mono" value={draft.env} placeholder={t('每行一个：KEY=VALUE\n例如代理：HTTPS_PROXY=http://127.0.0.1:7890')}
                  onChange={(e) => updateDraft({ env: e.target.value })} />
                <p id="account-env-help" className="mt-2 text-xs leading-relaxed text-fg-faint">
                  {t('以明文保存在本机应用设置中，不要填写密钥；{name} 由上面的配置目录决定，不会被覆盖。', { name: draftCli.envVar })}
                </p>
              </details>
            </form>
          </Modal>
        </div>,
        document.body,
      )}
    </>
  );
};

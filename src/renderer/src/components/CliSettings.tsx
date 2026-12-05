import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpCircle, Download, Pencil, Plus, RotateCw, Trash2 } from 'lucide-react';
import { CliUpdateInfo, CustomCli, SessionFormat } from '../types';
import { isFeaturedCli, sortClisAlphabetically } from '../clis';
import { SESSION_FORMATS, newCustomCliId, validateCustomCli } from '../customClis';
import { useCliUpdateCheck } from '../hooks/useCliUpdateCheck';
import { t } from '../i18n';
import { BrandIcon } from './BrandIcon';
import { CliUpdatesSection } from './settings/CliUpdatesSection';

interface KnownCli {
  id: string;
  name: string;
  command: string;
  aliases?: string[];
}

interface CliSettingsProps {
  /** 主进程里已知 CLI 清单的备用值（读取失败或非 Electron 预览时使用） */
  fallbackKnownClis: KnownCli[];
  customClis: CustomCli[];
  /** 已检测到的 CLI；null 表示检测尚未完成 */
  installed: Record<string, boolean> | null;
  onChange: (customClis: CustomCli[]) => void;
  onRedetect: () => void | Promise<void>;
  /** 打开常用 CLI 多选一键安装页 */
  onOpenInstaller?: () => void;
  onRunUpdate?: (update: CliUpdateInfo) => void;
}

interface Draft {
  id?: string;
  name: string;
  command: string;
  sessionFormat?: SessionFormat;
}

const SESSION_FORMAT_LABELS: Record<SessionFormat, string> = {
  claude: 'Claude Code',
  codex: 'Codex',
  kimi: 'Kimi Code',
};

const label = 'mb-1.5 block text-xs font-medium text-fg-muted';

function InstalledBadge({ installed, id }: { installed: Record<string, boolean> | null; id: string }) {
  if (!installed) return <span className="shrink-0 text-xs text-fg-faint">{t('检测中…')}</span>;
  return installed[id]
    ? <span className="shrink-0 text-xs text-success">{t('已安装')}</span>
    : <span className="shrink-0 text-xs text-warning">{t('未检测到')}</span>;
}

/** 设置 → CLI 更新：检测、安装、更新和管理自定义 CLI */
export const CliSettings: React.FC<CliSettingsProps> = ({ fallbackKnownClis, customClis, installed, onChange, onRedetect, onOpenInstaller, onRunUpdate }) => {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  // 已知 CLI 清单来自主进程（known-clis.json），不在界面里写死
  const [knownClis, setKnownClis] = useState<KnownCli[]>(fallbackKnownClis);
  useEffect(() => {
    let active = true;
    window.electronAPI?.listKnownClis?.().then((list) => { if (active && Array.isArray(list) && list.length > 0) setKnownClis(list); }).catch(() => {});
    return () => { active = false; };
  }, []);
  // 检测完成前先显示常用 CLI，完成后显示本机检出的已知 CLI。
  const sortedKnownClis = useMemo(
    () => sortClisAlphabetically(knownClis.filter((cli) => cli.id !== 'terminal' && (installed ? installed[cli.id] : isFeaturedCli(cli.id)))),
    [knownClis, installed],
  );
  const sortedCustomClis = useMemo(() => sortClisAlphabetically(customClis), [customClis]);
  const { updates, versions, status, error: updateError, available, check, readInstalledVersions } = useCliUpdateCheck(onRunUpdate ? 'installed' : false);
  const updateCount = sortedKnownClis.filter((cli) => installed?.[cli.id] && updates[cli.id]).length;

  // 检测本身是瞬间完成的同步查找，结果没变时界面毫无变化；用旋转图标和完成提示让点击有反馈
  const [checking, setChecking] = useState(false);
  const [refreshingUpdates, setRefreshingUpdates] = useState(false);
  const checkingUpdates = refreshingUpdates || status === 'checking';
  const [checkedDone, setCheckedDone] = useState(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const refreshUpdates = async () => {
    setRefreshingUpdates(true);
    await Promise.resolve().then(onRedetect).catch(() => {});
    if (!mounted.current) return;
    setRefreshingUpdates(false);
    check();
  };
  const redetect = async () => {
    if (checking || checkingUpdates) return;
    setChecking(true);
    setCheckedDone(false);
    try {
      await Promise.all([Promise.resolve(onRedetect()), new Promise((resolve) => setTimeout(resolve, 600))]);
    } finally {
      if (mounted.current) {
        if (onRunUpdate) readInstalledVersions();
        setChecking(false);
        setCheckedDone(true);
        setTimeout(() => { if (mounted.current) setCheckedDone(false); }, 3000);
      }
    }
  };

  const save = () => {
    if (!draft) return;
    const problem = validateCustomCli(draft, customClis.filter((cli) => cli.id !== draft.id), knownClis.map((cli) => cli.name));
    if (problem) {
      setError(problem);
      return;
    }
    const saved: CustomCli = { id: draft.id ?? newCustomCliId(), name: draft.name.trim(), command: draft.command.trim(), ...(draft.sessionFormat ? { sessionFormat: draft.sessionFormat } : {}) };
    onChange(draft.id ? customClis.map((cli) => (cli.id === saved.id ? saved : cli)) : [...customClis, saved]);
    setDraft(null);
    setError('');
  };

  return (
    <>
      <section className="space-y-2.5" aria-label={t('自动检测的 CLI')}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-ui font-semibold text-fg">
            {t('自动检测')}
            <span className="ml-2 text-xs font-normal text-fg-faint">{t('按 PATH 查找命令，启动时检测一次')}</span>
          </h3>
          <div className="flex shrink-0 items-center gap-2">
            <span className="text-xs text-success" role="status" aria-live="polite">{checkedDone ? t('已重新检测') : ''}</span>
            {onOpenInstaller && (
              <button type="button" onClick={onOpenInstaller} className="btn-secondary px-2.5 py-1 text-xs" data-settings-open-cli-installer>
                <Download size={12} />{t('安装常用 CLI')}
              </button>
            )}
            <button type="button" onClick={() => void redetect()} disabled={checking || checkingUpdates} className="btn-secondary px-2.5 py-1 text-xs" title={t('重新检测已安装的 CLI，新装 CLI 后点这里即可，不必重启')}>
              <RotateCw size={12} className={checking ? 'animate-spin' : ''} />{checking ? t('检测中…') : t('重新检测')}
            </button>
          </div>
        </div>
        {onRunUpdate && <CliUpdatesSection status={status} error={updateError} updateCount={updateCount}
          checking={checkingUpdates} disabled={!available || checking || checkingUpdates} onCheck={() => void refreshUpdates()} />}
        {sortedKnownClis.length === 0 && (
          <p data-cli-list-empty className="rounded-md border border-dashed border-line-strong px-3 py-3 text-xs text-fg-faint">
            {t('还没有检测到已安装的 CLI，可以点上方「安装常用 CLI」一键安装。')}
          </p>
        )}
        {sortedKnownClis.length > 0 && <ul aria-label={t('已安装的 CLI')} className="divide-y divide-line overflow-hidden rounded-md border border-line">
          {sortedKnownClis.map((cli) => {
            const update = installed?.[cli.id] ? updates[cli.id] : undefined;
            const version = update ? `${update.currentVersion} → ${update.latestVersion}` : versions[cli.id];
            return (
              <li key={cli.id} data-cli-id={cli.id} className="flex items-center justify-between gap-3 bg-muted px-3 py-2 text-ui text-fg-muted">
                <span className="flex min-w-0 items-center gap-2.5">
                  <BrandIcon icon={cli.id} size={16} />
                  <span className="min-w-0">
                    <span className="block truncate text-fg">{cli.name}</span>
                    <span className="block truncate font-mono text-xs text-fg-faint">
                      {cli.aliases?.length ? `${cli.command} / ${cli.aliases.join(' / ')}` : cli.command}
                    </span>
                    {version && <span data-cli-version className="block truncate font-mono text-xs text-fg-muted">{version}</span>}
                  </span>
                </span>
                {update && onRunUpdate ? (
                  <button type="button" disabled={checking || checkingUpdates} className="btn-secondary shrink-0 px-2.5 py-1 text-xs" onClick={() => onRunUpdate(update)}
                    aria-label={t('更新 {name}', { name: cli.name })}
                    title={t('{current} → {latest}，点击在新终端运行 {command}', { current: update.currentVersion, latest: update.latestVersion, command: update.command })}>
                    <ArrowUpCircle size={12} aria-hidden="true" />{t('可更新')}
                  </button>
                ) : <InstalledBadge installed={installed} id={cli.id} />}
              </li>
            );
          })}
        </ul>}
        <p className="text-xs leading-relaxed text-fg-faint">
          {t('这里只列出本机已安装的 CLI，新装的 CLI 重新检测后会自动出现。OneAI 不认识的 CLI，请在下方添加。')}
        </p>
      </section>

      <section className="space-y-2.5" aria-label={t('自定义 CLI')}>
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-ui font-semibold text-fg">
            {t('自定义 CLI')}
            <span className="ml-2 text-xs font-normal text-fg-faint">{t('名称 + 启动命令')}</span>
          </h3>
          <button type="button" onClick={() => { setDraft({ name: '', command: '' }); setError(''); }} disabled={Boolean(draft && !draft.id)} className="btn-secondary px-2.5 py-1 text-xs">
            <Plus size={12} />{t('添加 CLI')}
          </button>
        </div>

        {customClis.length === 0 && !draft && (
          <p className="rounded-md border border-dashed border-line px-3 py-3 text-xs leading-relaxed text-fg-faint">
            {t('还没有自定义 CLI。添加后它会和内置 CLI 一样出现在文件夹「+」菜单里，使用通用终端图标；历史会话、用量统计与多账号只对内置的 CLI 提供；如果它是 Claude Code、Codex 或 Kimi Code 的包装命令，可选择会话格式来显示任务摘要与状态栏额度。')}
          </p>
        )}

        {sortedCustomClis.length > 0 && (
          <ul className="divide-y divide-line overflow-hidden rounded-md border border-line">
            {sortedCustomClis.map((cli) => (
              <li key={cli.id} data-custom-cli-id={cli.id} className="flex items-center justify-between gap-3 bg-muted px-3 py-2 text-ui text-fg-muted">
                <span className="min-w-0">
                  <span className="flex items-center gap-2">
                    <span className="truncate font-medium text-fg">{cli.name}</span>
                    <InstalledBadge installed={installed} id={cli.id} />
                  </span>
                  <span className="block truncate font-mono text-xs text-fg-faint" title={cli.command}>{cli.command}</span>
                  {cli.sessionFormat && <span className="block truncate text-xs text-fg-faint">{t('会话格式：{name}', { name: SESSION_FORMAT_LABELS[cli.sessionFormat] })}</span>}
                </span>
                {confirmDeleteId === cli.id ? (
                  <span className="flex shrink-0 items-center gap-1.5">
                    <span className="text-xs text-danger">{t('会关闭并移除它的所有任务')}</span>
                    <button type="button" onClick={() => { onChange(customClis.filter((item) => item.id !== cli.id)); setConfirmDeleteId(null); }} className="btn-danger px-2.5 py-1 text-xs">{t('确认删除')}</button>
                    <button type="button" onClick={() => setConfirmDeleteId(null)} className="btn-secondary px-2.5 py-1 text-xs">{t('取消')}</button>
                  </span>
                ) : (
                  <span className="flex shrink-0 items-center gap-1">
                    <button type="button" onClick={() => { setDraft({ id: cli.id, name: cli.name, command: cli.command, sessionFormat: cli.sessionFormat }); setError(''); }} className="icon-btn" title={t('编辑')} aria-label={t('编辑 {name}', { name: cli.name })}>
                      <Pencil size={13} />
                    </button>
                    <button type="button" onClick={() => setConfirmDeleteId(cli.id)} className="icon-btn enabled:hover:text-danger" title={t('删除')} aria-label={t('删除 {name}', { name: cli.name })}>
                      <Trash2 size={13} />
                    </button>
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}

        {draft && (
          <form
            aria-label={draft.id ? t('编辑自定义 CLI') : t('添加自定义 CLI')}
            onSubmit={(e) => { e.preventDefault(); save(); }}
            className="space-y-3 rounded-md border border-accent/40 bg-canvas p-3"
          >
            {error && <div role="alert" className="rounded-md border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger">{error}</div>}
            <div>
              <label htmlFor="custom-cli-name" className={label}>{t('CLI 名称')}</label>
              <input id="custom-cli-name" autoFocus className="input select-text" value={draft.name} placeholder={t('例如：我的 Agent')}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
            </div>
            <div>
              <label htmlFor="custom-cli-command" className={label}>{t('启动命令')}</label>
              <input id="custom-cli-command" className="input select-text font-mono" value={draft.command} placeholder="mycli --model fast"
                onChange={(e) => setDraft({ ...draft, command: e.target.value })} />
              <p className="mt-1.5 text-xs text-fg-faint">
                {t('可带参数，在新任务的终端（PowerShell）里原样执行，需要这个命令已在 PATH 中；也可以写完整路径，路径有空格时加引号。未找到命令时它不会出现在新建菜单里。')}
              </p>
            </div>
            <div>
              <label htmlFor="custom-cli-session-format" className={label}>{t('会话格式')}</label>
              <select id="custom-cli-session-format" className="input" value={draft.sessionFormat ?? ''}
                onChange={(e) => setDraft({ ...draft, sessionFormat: (e.target.value || undefined) as SessionFormat | undefined })}>
                <option value="">{t('不读取会话')}</option>
                {SESSION_FORMATS.map((format) => <option key={format} value={format}>{SESSION_FORMAT_LABELS[format]}</option>)}
              </select>
              <p className="mt-1.5 text-xs text-fg-faint">
                {t('如果这个命令是 Claude Code、Codex 或 Kimi Code 的包装（会话仍写入它们默认的本机目录），选择对应格式后，任务行会显示最近一条用户消息，状态栏会显示该 CLI 默认账号的额度与会话用量。')}
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => { setDraft(null); setError(''); }} className="btn-secondary">{t('取消')}</button>
              <button type="submit" className="btn-primary">{t('保存')}</button>
            </div>
          </form>
        )}
      </section>
    </>
  );
};

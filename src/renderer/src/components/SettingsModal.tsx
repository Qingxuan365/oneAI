import React, { useEffect, useState } from 'react';
import { BookOpen, Clock, Info, Keyboard, LucideIcon, Palette, RotateCcw, Settings, SlidersHorizontal, SquareTerminal, TerminalSquare, Users } from 'lucide-react';
import { Account, AppSettings, CliUpdateInfo, CustomCli, UpdateState } from '../types';
import { stopRestReminderVoice } from '../restReminderVoice';
import { Modal } from './Modal';
import { T, t } from '../i18n';
import { AccountsSettings } from './AccountsSettings';
import { CliSettings } from './CliSettings';
import { useAppearanceControls } from '../hooks/useAppearanceControls';
import { AppearanceTab } from './settings/AppearanceTab';
import { TerminalTab } from './settings/TerminalTab';
import { GeneralTab } from './settings/GeneralTab';
import { TimeTab } from './settings/TimeTab';
import { ShortcutsTab } from './settings/ShortcutsTab';
import { GuideTab } from './settings/GuideTab';
import { AboutTab, hasPendingUpdate } from './settings/AboutTab';
import { CliUpdatesSection } from './settings/CliUpdatesSection';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: AppSettings;
  onUpdateSettings: (newSettings: AppSettings) => void;
  onResetDefault: () => void;
  /** 设置 → 账号 → 登录：由 App 在该账号环境下新开终端任务运行登录命令 */
  onLoginAccount: (account: Account) => void;
  /** 打开时直接定位到的分页（如额度用尽接力时没有可用账号，打开「账号」） */
  initialTab?: 'accounts';
  /** 切换 Antigravity 账号（全局唯一登录，只能切换不能并存） */
  onSwitchAgyAccount?: () => void;
  /** 设置 → CLI：内置与自动检测到的 CLI、检测结果（null 为尚未检测完成）、自定义 CLI 的增删改与重新检测 */
  fallbackKnownClis: Array<{ id: string; name: string; command: string }>;
  installed: Record<string, boolean> | null;
  onCustomClisChange: (customClis: CustomCli[]) => void;
  onRedetectClis: () => void | Promise<void>;
  onOpenCliInstaller?: () => void;
  onRunCliUpdate?: (update: CliUpdateInfo) => void;
  /** 各账号当前的任务数（键为账号 id） */
  accountTaskCounts?: Record<string, number>;
  /** 软件更新状态与操作 */
  updateState?: UpdateState | null;
  onCheckForUpdates?: () => void;
  onOpenUpdate?: () => void;
  onOpenUpdateRelease?: () => void;
}

type TabId = 'appearance' | 'terminal' | 'general' | 'accounts' | 'clis' | 'time' | 'shortcuts' | 'guide' | 'about';

const TABS: { id: TabId; label: string; icon: LucideIcon }[] = [
  { id: 'appearance', label: T('外观'), icon: Palette },
  { id: 'time', label: T('时间'), icon: Clock },
  { id: 'terminal', label: T('终端'), icon: TerminalSquare },
  { id: 'accounts', label: T('账号'), icon: Users },
  { id: 'clis', label: 'CLI', icon: SquareTerminal },
  { id: 'general', label: T('提醒'), icon: SlidersHorizontal },
  { id: 'shortcuts', label: T('快捷键'), icon: Keyboard },
  { id: 'guide', label: T('说明'), icon: BookOpen },
  { id: 'about', label: T('关于'), icon: Info },
];


/** 分页设置弹窗：左侧竖向选项卡，右侧各分页在 ./settings/ */
export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  settings,
  onUpdateSettings,
  onResetDefault,
  onLoginAccount,
  initialTab,
  onSwitchAgyAccount,
  fallbackKnownClis,
  installed,
  onCustomClisChange,
  onRedetectClis,
  onOpenCliInstaller,
  onRunCliUpdate,
  accountTaskCounts,
  updateState = null,
  onCheckForUpdates,
  onOpenUpdate,
  onOpenUpdateRelease,
}) => {
  const [tab, setTab] = useState<TabId>(initialTab ?? 'appearance');
  useEffect(() => {
    if (isOpen && initialTab) setTab(initialTab);
  }, [isOpen, initialTab]);
  const update = (patch: Partial<AppSettings>) => onUpdateSettings({ ...settings, ...patch });
  const appearance = useAppearanceControls(settings, update);
  const hasUpdateDot = hasPendingUpdate(updateState);
  useEffect(() => {
    if (!isOpen) stopRestReminderVoice();
    return () => stopRestReminderVoice();
  }, [isOpen]);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      titleId="settings-modal-title"
      title={t('设置')}
      icon={<Settings size={16} className="text-accent" />}
      widthClass="max-w-4xl"
      panelClassName="hud-surface"
      bare
      footer={(
        <>
          <button
            type="button"
            onClick={onResetDefault}
            className="mr-auto flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs text-fg-subtle transition-colors hover:bg-hover hover:text-fg"
            title={t('还原外观、终端、时间、提醒与音乐播放器的设置；账号、自定义 CLI、在线音乐和界面语言保留')}
          >
            <RotateCcw size={12} />
            <span>{t('恢复默认设置')}</span>
          </button>
          <button type="button" onClick={onClose} className="btn-primary px-5">{t('完成')}</button>
        </>
      )}
    >
      <div className="settings-shell flex h-[68vh] min-h-0 select-none">
        <div className="settings-backdrop" aria-hidden="true" />
        {/* 竖向选项卡：只有当前页可 Tab 聚焦，上下方向键与 Home / End 切换（WAI-ARIA tabs 模式） */}
        <div role="tablist" aria-label={t('设置分类')} aria-orientation="vertical" className="settings-nav w-48 shrink-0 space-y-1 overflow-y-auto border-r border-line/70 p-3"
          onKeyDown={(e) => {
            const index = TABS.findIndex((item) => item.id === tab);
            const next = e.key === 'ArrowDown' ? (index + 1) % TABS.length
              : e.key === 'ArrowUp' ? (index - 1 + TABS.length) % TABS.length
                : e.key === 'Home' ? 0 : e.key === 'End' ? TABS.length - 1 : -1;
            if (next < 0) return;
            e.preventDefault();
            setTab(TABS[next].id);
            document.getElementById(`settings-tab-${TABS[next].id}`)?.focus();
          }}>
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              id={`settings-tab-${id}`}
              type="button"
              role="tab"
              aria-selected={tab === id}
              aria-controls="settings-tabpanel"
              tabIndex={tab === id ? 0 : -1}
              onClick={() => setTab(id)}
              className="settings-tab flex h-9 w-full items-center gap-2.5 px-3 text-ui"
            >
              <Icon size={14} />
              <span className="truncate">{t(label)}</span>
              {id === 'about' && hasUpdateDot && (
                <span className={`ml-auto h-1.5 w-1.5 shrink-0 rounded-full ${updateState?.phase === 'downloaded' ? 'bg-success' : 'bg-accent'}`} aria-hidden="true" />
              )}
            </button>
          ))}
        </div>

        <div role="tabpanel" id="settings-tabpanel" aria-labelledby={`settings-tab-${tab}`} className="min-w-0 flex-1 space-y-7 overflow-y-auto px-7 py-6">
          {tab === 'appearance' && <AppearanceTab settings={settings} update={update} appearance={appearance} />}

          {tab === 'terminal' && <TerminalTab settings={settings} update={update} />}

          {tab === 'general' && <GeneralTab settings={settings} update={update} />}


          {tab === 'accounts' && (
            <AccountsSettings
              isActive={isOpen && tab === 'accounts'}
              accounts={settings.accounts}
              onChange={(accounts) => update({ accounts })}
              onLogin={onLoginAccount}
              onSwitchAgyAccount={onSwitchAgyAccount}
              installed={installed}
              taskCounts={accountTaskCounts}
            />
          )}

          {tab === 'clis' && (
            <CliSettings
              fallbackKnownClis={fallbackKnownClis}
              customClis={settings.customClis}
              installed={installed}
              onChange={onCustomClisChange}
              onRedetect={onRedetectClis}
              onOpenInstaller={onOpenCliInstaller}
            />
          )}

          {tab === 'time' && <TimeTab settings={settings} update={update} />}

          {tab === 'shortcuts' && <ShortcutsTab />}
          {tab === 'guide' && <GuideTab />}

          {tab === 'about' && <>
            <AboutTab
              settings={settings}
              update={update}
              updateState={updateState}
              onCheckForUpdates={onCheckForUpdates}
              onOpenUpdate={onOpenUpdate}
              onOpenUpdateRelease={onOpenUpdateRelease}
            />
            {onRunCliUpdate && <CliUpdatesSection clis={[...fallbackKnownClis, ...settings.customClis]} installed={installed}
              onRedetect={onRedetectClis} onRunUpdate={onRunCliUpdate} />}
          </>}
        </div>
      </div>
    </Modal>
  );
};

import { Minus, Plus, Volume2 } from 'lucide-react';
import { playTaskDoneSound } from '../../taskDoneSound';
import { playRestReminderVoice, stopRestReminderVoice } from '../../restReminderVoice';
import { T, t } from '../../i18n';
import { MusicStreamsSettings } from '../MusicStreamsSettings';
import { WhiteNoiseKind, clampWhiteNoiseVolume, isWhiteNoiseKind } from '../../whiteNoise';
import { Section, Switch, IntField, optionClass, SETTINGS_ROW_CLASS } from './controls';
import type { SettingsTabProps } from './types';

const row = SETTINGS_ROW_CLASS;

const WHITE_NOISE_OPTIONS: { value: WhiteNoiseKind; label: string }[] = [
  { value: 'off', label: T('已关闭') },
  { value: 'follow', label: T('跟随雨雪') },
  { value: 'rain', label: T('雨声') },
  { value: 'wind', label: T('风声') },
  { value: 'brown', label: T('棕噪音') },
];


/** 设置 → 提醒：工作时长提醒、完成提示音、白噪音与音乐播放器 */
export function GeneralTab({ settings, update }: SettingsTabProps) {
  const whiteNoiseKind = isWhiteNoiseKind(settings.whiteNoiseKind) ? settings.whiteNoiseKind : 'off';
  const whiteNoiseVolume = clampWhiteNoiseVolume(settings.whiteNoiseVolume, 40);
  const reminderHours = Number.isFinite(settings.workReminderHours) ? settings.workReminderHours : 1;
  const setReminderHours = (hours: number) => update({ workReminderHours: Number.isFinite(hours) ? Math.max(1, Math.min(12, Math.trunc(hours))) : 1 });
  return (
    <>
      <Section title={t('工作时长提醒')}>
        <div className={row}>
          <span>
            <span className="block">{t('提醒时长')}</span>
            <span className="block text-xs text-fg-faint">{t('从打开应用起算，每隔设定的小时数提醒一次，默认 1 小时；可填 1 到 12 的整数')}</span>
          </span>
          <span className="flex shrink-0 items-center gap-1.5">
            <button type="button" onClick={() => setReminderHours(reminderHours - 1)} disabled={reminderHours <= 1} className="icon-btn border border-line-strong bg-canvas" title={t('减少 1 小时')} aria-label={t('提醒时长减少 1 小时')}>
              <Minus size={13} />
            </button>
            <IntField label={t('工作时长提醒的小时数')} value={reminderHours} min={1} max={12} onCommit={setReminderHours} />
            <button type="button" onClick={() => setReminderHours(reminderHours + 1)} disabled={reminderHours >= 12} className="icon-btn border border-line-strong bg-canvas" title={t('增加 1 小时')} aria-label={t('提醒时长增加 1 小时')}>
              <Plus size={13} />
            </button>
            <span className="text-xs text-fg-faint">{t('小时')}</span>
          </span>
        </div>
        <div className={row}>
          <span>
            <span className="block">{t('到时语音播报')}</span>
            <span className="block text-xs text-fg-faint">{t('温柔女声离线播报；关闭后仍会显示提醒弹框')}</span>
          </span>
          <span className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => void playRestReminderVoice(reminderHours)}
              className="btn-ghost h-7 px-2 text-xs"
              aria-label={t('试听休息提醒语音')}
            >
              <Volume2 size={13} aria-hidden="true" />
              <span>{t('试听')}</span>
            </button>
            <Switch label={t('到时语音播报')} checked={settings.voiceReminderEnabled} onChange={(checked) => { update({ voiceReminderEnabled: checked }); if (!checked) stopRestReminderVoice(); }} />
          </span>
        </div>
      </Section>

      <Section title={t('任务完成提示音')}>
        <div className={row}>
          <span>
            <span className="block">{t('任务停止输出时播放提示音')}</span>
            <span className="block text-xs text-fg-faint">{t('任务由「运行中」转为「等待输入」或进程退出时响一声；无法区分已完成与等待确认')}</span>
          </span>
          <Switch
            label={t('任务停止输出时播放提示音')}
            checked={settings.taskDoneSoundEnabled !== false}
            onChange={(checked) => { update({ taskDoneSoundEnabled: checked }); if (checked) playTaskDoneSound(settings.taskDoneSoundVolume); }}
          />
        </div>
        {settings.taskDoneSoundEnabled !== false && (
          <>
            <div className={row}>
              <span>
                <span className="block">{t('仅在后台任务时响')}</span>
                <span className="block text-xs text-fg-faint">{t('正在查看的任务不响；窗口失焦时所有任务都会响')}</span>
              </span>
              <Switch label={t('仅在后台任务时响')} checked={settings.taskDoneSoundBackgroundOnly === true} onChange={(checked) => update({ taskDoneSoundBackgroundOnly: checked })} />
            </div>
            <div className={row}>
              <span className="block">{t('音量')}</span>
              <span className="flex shrink-0 items-center gap-2">
                <input
                  type="range"
                  min="0"
                  max="100"
                  step="5"
                  aria-label={t('提示音音量')}
                  value={settings.taskDoneSoundVolume}
                  onChange={(e) => update({ taskDoneSoundVolume: parseInt(e.target.value, 10) })}
                  onPointerUp={() => playTaskDoneSound(settings.taskDoneSoundVolume)}
                  className="slim w-36"
                />
                <span className="w-9 text-right font-mono text-xs text-fg-faint">{settings.taskDoneSoundVolume}%</span>
              </span>
            </div>
          </>
        )}
      </Section>

      <Section title={t('白噪音')} hint={t('实时合成的环境声，不占安装包体积；关闭后不占用音频资源')}>
        <div className="grid grid-cols-5 gap-1.5" role="group" aria-label={t('白噪音')}>
          {WHITE_NOISE_OPTIONS.map((option) => {
            const active = whiteNoiseKind === option.value;
            return (
              <button
                key={option.value}
                type="button"
                data-white-noise={option.value}
                aria-pressed={active}
                onClick={() => update({ whiteNoiseKind: option.value })}
                className={`py-1.5 text-center ${optionClass(active)}`}
              >
                {t(option.label)}
              </button>
            );
          })}
        </div>
        {whiteNoiseKind === 'follow' && (
          <div className="text-xs text-fg-faint">{t('下雨时播放雨声，下雪时播放风声；音量随雨雪强度变化')}</div>
        )}
        {whiteNoiseKind !== 'off' && (
          <div className={row}>
            <span className="block">{t('音量')}</span>
            <span className="flex shrink-0 items-center gap-2">
              <input
                type="range"
                min="0"
                max="100"
                step="5"
                aria-label={t('白噪音音量')}
                data-white-noise-slider
                value={whiteNoiseVolume}
                onChange={(e) => update({ whiteNoiseVolume: clampWhiteNoiseVolume(Number(e.target.value), 40) })}
                className="slim w-36"
              />
              <span className="w-9 text-right font-mono text-xs text-fg-faint">{whiteNoiseVolume}%</span>
            </span>
          </div>
        )}
      </Section>

      <Section title={t('音乐播放器')}>
        <div className={row}>
          <span>
            <span className="block">{t('显示音乐播放器')}</span>
            <span className="block text-xs text-fg-faint">{t('关闭后侧栏底部不再显示播放器，正在播放的音乐会停止')}</span>
          </span>
          <Switch label={t('显示音乐播放器')} checked={settings.musicPlayerVisible} onChange={(checked) => update({ musicPlayerVisible: checked })} />
        </div>
        <div className={row}>
          <span className="min-w-0 flex-1 truncate font-mono text-xs" title={settings.musicDirectory || t('系统「音乐」目录')}>
            {settings.musicDirectory || t('系统「音乐」目录（默认）')}
          </span>
          <button
            type="button"
            onClick={async () => {
              const dir = await window.electronAPI?.selectMusicDirectory?.(settings.musicDirectory);
              if (dir) update({ musicDirectory: dir });
            }}
            className="btn-secondary px-2.5 py-1 text-xs"
          >
            {t('选择目录')}
          </button>
          {settings.musicDirectory && (
            <button type="button" onClick={() => update({ musicDirectory: '' })} className="btn-secondary px-2.5 py-1 text-xs">
              {t('恢复默认')}
            </button>
          )}
        </div>
        <p className="text-xs text-fg-faint">{t('扫描所选目录下的 mp3 / wav / ogg / m4a / flac / aac / opus 文件，不含子目录；找到音乐后播放器显示在侧栏底部。')}</p>
        <MusicStreamsSettings streams={settings.musicStreams} onChange={(musicStreams) => update({ musicStreams })} />
      </Section>
    </>
  );
}

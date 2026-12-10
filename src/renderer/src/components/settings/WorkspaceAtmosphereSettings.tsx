import React from 'react';
import { CloudRain, Leaf, Snowflake, Sparkles } from 'lucide-react';
import { t } from '../../i18n';
import { ATMOSPHERE_EFFECTS } from '../../workspaceAtmosphere';
import { ATMOSPHERE_SOUNDS, type WhiteNoiseSound } from '../../whiteNoise';
import type { SettingsTabProps } from './types';
import { Section, Switch, optionClass } from './controls';

const EFFECTS = {
  rain: { icon: CloudRain, label: () => t('春雨') },
  fireflies: { icon: Sparkles, label: () => t('夏萤') },
  leaves: { icon: Leaf, label: () => t('秋枫') },
  snow: { icon: Snowflake, label: () => t('冬雪') },
};

const SOUND_LABELS: Record<WhiteNoiseSound, () => string> = {
  rain: () => t('雨声'),
  insects: () => t('夜虫鸣'),
  leaves: () => t('落叶沙沙声'),
  winterWind: () => t('低沉冬风'),
};

export function WorkspaceAtmosphereSettings({ settings, update }: SettingsTabProps) {
  const { workspaceAtmosphere: atmosphere, whiteNoiseMuted, whiteNoiseVolume } = settings;
  const id = React.useId();
  const { effect, enabled, strengths } = atmosphere;
  const strength = strengths[effect];
  const setStrength = (value: number) => update({ workspaceAtmosphere: {
    ...atmosphere, strengths: { ...strengths, [effect]: value },
  } });
  const presets = [
    { value: 25, label: t('低') },
    { value: 50, label: t('中') },
    { value: 100, label: t('高') },
  ];

  return (
    <Section title={t('工作区氛围')} aside={(
      <Switch label={t('开启工作区氛围')} checked={enabled}
        onChange={(checked) => update({ workspaceAtmosphere: { ...atmosphere, enabled: checked } })} />
    )}>
      <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label={t('工作区氛围')}>
        {ATMOSPHERE_EFFECTS.map((idValue) => {
          const { icon: Icon, label } = EFFECTS[idValue];
          return (
            <label key={idValue} className="relative min-w-0">
              <input type="radio" name={id} checked={effect === idValue} data-atmosphere-effect={idValue}
                onChange={() => update({ workspaceAtmosphere: { ...atmosphere, effect: idValue } })}
                className="peer sr-only" />
              <span className={`flex cursor-pointer flex-col items-center gap-1.5 px-1 py-2.5 text-center peer-focus-visible:ring-2 peer-focus-visible:ring-accent ${optionClass(effect === idValue)}`}>
                <Icon size={17} aria-hidden="true" />
                {label()}
              </span>
            </label>
          );
        })}
      </div>
      <div className="space-y-2.5 rounded-xl border border-line/80 bg-muted/65 p-3">
        <div className="flex items-center gap-3">
          <label htmlFor={id + '-strength'} className="shrink-0 text-xs text-fg-subtle">{t('氛围强度')}</label>
          <input id={id + '-strength'} type="range" min={1} max={100}
            value={strength} onChange={(event) => setStrength(event.currentTarget.valueAsNumber)}
            className="slim min-w-0 flex-1" />
          <span className="w-10 shrink-0 text-right font-mono text-xs tabular-nums text-fg-muted">{strength}%</span>
        </div>
        <div className="grid grid-cols-3 gap-1.5" role="group" aria-label={t('氛围强度')}>
          {presets.map(({ value, label }) => (
            <button key={value} type="button" data-atmosphere-preset={value} aria-pressed={strength === value}
              onClick={() => setStrength(value)} className={`py-1.5 text-center ${optionClass(strength === value)}`}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="space-y-2.5 rounded-xl border border-line/80 bg-muted/65 p-3">
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs text-fg-subtle">{t('白噪音')}</span>
          <span className="mr-auto text-sm text-fg" data-atmosphere-sound={ATMOSPHERE_SOUNDS[effect]}>
            {SOUND_LABELS[ATMOSPHERE_SOUNDS[effect]]()}
          </span>
          <label className="flex items-center gap-2 text-xs text-fg-subtle">
            {t('静音')}
            <Switch label={t('静音')} checked={whiteNoiseMuted}
              onChange={(checked) => update({ whiteNoiseMuted: checked })} />
          </label>
        </div>
        <div className="flex items-center gap-3">
          <label htmlFor={id + '-volume'} className="shrink-0 text-xs text-fg-subtle">{t('音量')}</label>
          <input id={id + '-volume'} type="range" min={0} max={100}
            aria-label={t('白噪音音量')} value={whiteNoiseVolume} disabled={whiteNoiseMuted}
            onChange={(event) => update({ whiteNoiseVolume: event.currentTarget.valueAsNumber })}
            className="slim min-w-0 flex-1 disabled:opacity-50" />
          <span className="w-10 shrink-0 text-right font-mono text-xs tabular-nums text-fg-muted">{whiteNoiseVolume}%</span>
        </div>
      </div>
    </Section>
  );
}

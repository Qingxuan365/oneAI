import React from 'react';
import { CloudRain, Image as ImageIcon, Monitor, Moon, Snowflake, Sun, Trash2 } from 'lucide-react';
import { AppSettings } from '../../types';
import { THEME_OPTIONS } from '../../themes';
import { LANGUAGES, T, t } from '../../i18n';
import { BUILTIN_MACOS_WALLPAPERS, clampBackgroundBlur, clampBackgroundOpacity } from '../../workspaceBackgrounds';
import type { AppearanceControls } from '../../hooks/useAppearanceControls';
import { Section, Switch, optionClass, SETTINGS_ROW_CLASS } from './controls';
import type { SettingsTabProps } from './types';

const row = SETTINGS_ROW_CLASS;

const UI_SCALES: { id: AppSettings['uiScale']; name: string; desc: string; pct: string }[] = [
  { id: 'compact', name: T('紧凑'), desc: T('信息密集'), pct: '90%' },
  { id: 'standard', name: T('标准'), desc: T('经典尺寸'), pct: '100%' },
  { id: 'comfortable', name: T('舒适（推荐）'), desc: T('清晰护眼'), pct: '110%' },
  { id: 'large', name: T('大号'), desc: T('适合 2K/4K'), pct: '125%' },
];

const GLASS_MATERIALS: { id: AppSettings['glassMaterial']; name: string; desc: string }[] = [
  { id: 'clear', name: T('清透玻璃'), desc: T('高通透磨砂与镜面高光') },
  { id: 'tinted', name: T('柔和磨砂'), desc: T('均衡半透明，兼顾质感与清晰度') },
  { id: 'solid', name: T('纯实色'), desc: T('关闭模糊与透明，高对比省资源') },
];

const PREVIEW_BACKGROUNDS = [
  { color: '', name: T('跟随主题') },
  { color: '#ffffff', name: T('纸白') },
  { color: '#f5f5f0', name: T('暖米白') },
  { color: '#e8ebef', name: T('浅灰') },
  { color: '#e7f0fa', name: T('雾蓝') },
  { color: '#e7f2e7', name: T('浅绿') },
  { color: '#24262b', name: T('炭灰') },
  { color: '#18263b', name: T('深蓝') },
];

const RAIN_PRESETS: { value: number; label: string }[] = [
  { value: 0, label: T('已关闭') },
  { value: 25, label: T('细雨') },
  { value: 55, label: T('中雨') },
  { value: 80, label: T('大雨') },
  { value: 100, label: T('暴雨') },
];

const SNOW_PRESETS: { value: number; label: string }[] = [
  { value: 0, label: T('已关闭') },
  { value: 25, label: T('小雪') },
  { value: 55, label: T('中雪') },
  { value: 80, label: T('大雪') },
  { value: 100, label: T('暴雪') },
];


/** 设置 → 外观：语言、主题、界面缩放、玻璃材质、背景与天气氛围 */
export function AppearanceTab({ settings, update, appearance }: SettingsTabProps & { appearance: AppearanceControls }) {
  const { lastRainIntensity, lastSnowIntensity, bgError, setBgError, bgSelecting, rainIntensity, snowIntensity, bgPreset, bgOpacity, bgBlur, setRainIntensity, setSnowIntensity, handleSelectBackgroundImage } = appearance;
  const previewColor = (settings.previewBackgroundColor ?? '').toLowerCase();
  const previewBackgrounds = PREVIEW_BACKGROUNDS.some(({ color }) => color === previewColor)
    ? PREVIEW_BACKGROUNDS
    : [...PREVIEW_BACKGROUNDS, { color: previewColor, name: t('已保存的颜色') }];
  return (
    <>
      <Section title={t('语言')} hint="Language">
        <div className="grid grid-cols-3 gap-2" role="group" aria-label={t('界面语言')}>
          {LANGUAGES.map(({ id, label: name }) => (
            <button key={id} type="button" lang={id} aria-pressed={settings.language === id}
              onClick={() => update({ language: id })}
              className={`flex items-center justify-center gap-1.5 py-2 ${optionClass(settings.language === id)}`}>
              {name}
            </button>
          ))}
        </div>
      </Section>

      <Section title={t('主题')}>
        <div className="grid grid-cols-3 gap-2" role="group" aria-label={t('主题色')}>
          {([
            { id: 'system', label: t('随系统'), icon: Monitor },
            { id: 'light', label: t('浅色'), icon: Sun },
            { id: 'dark', label: t('深色'), icon: Moon },
          ] as const).map(({ id, label, icon: Icon }) => (
            <button key={id} type="button" aria-pressed={settings.theme === id}
              onClick={() => update({ theme: id })}
              className={`flex items-center justify-center gap-1.5 py-2 ${optionClass(settings.theme === id)}`}>
              <Icon size={14} />{label}
            </button>
          ))}
        </div>
        {([
          { group: 'eyecare', title: t('护眼配色'), label: t('护眼主题色'), cols: 'grid-cols-4' },
          { group: 'editor', title: t('编辑器配色（Sublime Text、JetBrains 等风格）'), label: t('编辑器配色主题'), cols: 'grid-cols-3' },
        ] as const).map(({ group, title, label, cols }) => (
          <React.Fragment key={group}>
            <div className="pt-1 text-xs text-fg-faint">{title}</div>
            <div className={`grid ${cols} gap-2`} role="group" aria-label={label}>
              {THEME_OPTIONS.filter((option) => option.group === group).map(({ id, label: name, swatch }) => (
                <button key={id} type="button" aria-pressed={settings.theme === id}
                  onClick={() => update({ theme: id })}
                  className={`flex items-center justify-center gap-1.5 py-2 ${optionClass(settings.theme === id)}`}>
                  <span className="inline-block h-3.5 w-3.5 shrink-0 rounded-full border border-line-strong"
                    style={{ background: `linear-gradient(135deg, ${swatch[0]} 50%, ${swatch[1]} 50%)` }} />
                  <span className="min-w-0 truncate">{name}</span>
                </button>
              ))}
            </div>
          </React.Fragment>
        ))}
      </Section>

      <Section title={t('文件预览背景色')}>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="group" aria-label={t('文件预览背景色')}>
          {previewBackgrounds.map(({ color, name }) => {
            const active = previewColor === color;
            return (
              <button
                key={color}
                type="button"
                aria-pressed={active}
                onClick={() => update({ previewBackgroundColor: color })}
                className={`flex items-center justify-center gap-2 px-2 py-2 ${optionClass(active)}`}
              >
                <span
                  aria-hidden="true"
                  className="h-3.5 w-3.5 shrink-0 rounded-full border border-line-strong bg-canvas"
                  style={color ? { backgroundColor: color } : undefined}
                />
                <span className="min-w-0 leading-tight">{t(name)}</span>
              </button>
            );
          })}
        </div>
      </Section>

      <Section title={t('玻璃材质')} hint={t('调节导航栏、弹窗与卡片的液态玻璃通透度')}>
        <div className="grid grid-cols-3 gap-2" role="group" aria-label={t('界面玻璃材质')}>
          {GLASS_MATERIALS.map((item) => {
            const currentGlass = settings.glassMaterial ?? 'tinted';
            const active = currentGlass === item.id;
            return (
              <button
                key={item.id}
                type="button"
                data-glass-option={item.id}
                aria-pressed={active}
                onClick={() => update({ glassMaterial: item.id })}
                className={`flex flex-col items-start gap-0.5 p-2.5 text-left ${optionClass(active)}`}
              >
                <span className="text-ui font-medium text-fg">{t(item.name)}</span>
                <span className="text-2xs font-normal leading-snug text-fg-faint">{t(item.desc)}</span>
              </button>
            );
          })}
        </div>
      </Section>

      <Section title={t('工作区背景')} hint={t('内置多套 macOS 风格壁纸，也支持自定义本地图片，配合液态玻璃呈现通透层次')}>
        <div className="grid grid-cols-4 gap-2" role="group" aria-label={t('工作区壁纸预设')}>
          <button
            type="button"
            data-bg-preset="none"
            aria-pressed={bgPreset === 'none'}
            onClick={() => { setBgError(''); update({ workspaceBackgroundPreset: 'none' }); }}
            className={`flex flex-col overflow-hidden p-1.5 text-left ${optionClass(bgPreset === 'none')}`}
          >
            <span className="mb-1.5 flex h-11 w-full items-center justify-center rounded-lg border border-dashed border-line-strong/80 bg-canvas text-2xs text-fg-faint">
              {t('纯色主题')}
            </span>
            <span className="truncate px-0.5 text-xs font-medium text-fg">{t('无背景')}</span>
          </button>
          {BUILTIN_MACOS_WALLPAPERS.map((wp) => {
            const active = bgPreset === wp.id;
            return (
              <button
                key={wp.id}
                type="button"
                data-bg-preset={wp.id}
                aria-pressed={active}
                onClick={() => { setBgError(''); update({ workspaceBackgroundPreset: wp.id }); }}
                className={`flex flex-col overflow-hidden p-1.5 text-left ${optionClass(active)}`}
              >
                <span
                  className="mb-1.5 block h-11 w-full overflow-hidden rounded-lg border border-white/15"
                  style={{ background: wp.previewGradient }}
                >
                  <img src={wp.dataUrl} alt="" className="h-full w-full object-cover" />
                </span>
                <span className="truncate px-0.5 text-xs font-medium text-fg">{t(wp.name)}</span>
              </button>
            );
          })}
          <button
            type="button"
            data-bg-preset="custom"
            aria-pressed={bgPreset === 'custom'}
            disabled={bgSelecting}
            onClick={() => void handleSelectBackgroundImage()}
            className={`flex flex-col overflow-hidden p-1.5 text-left ${optionClass(bgPreset === 'custom')}`}
          >
            <span className="mb-1.5 flex h-11 w-full items-center justify-center gap-1 rounded-lg border border-dashed border-accent/45 bg-accent/10 text-accent">
              <ImageIcon size={15} aria-hidden="true" />
            </span>
            <span className="truncate px-0.5 text-xs font-medium text-fg">{t('自定义图片')}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-bg-choose-image
            disabled={bgSelecting}
            onClick={() => void handleSelectBackgroundImage()}
            className="btn-secondary py-1 text-xs"
          >
            <ImageIcon size={13} />
            <span>{settings.workspaceBackgroundImage ? t('更换图片') : t('选择本地图片')}</span>
          </button>
          {bgPreset !== 'none' && (
            <button
              type="button"
              data-bg-clear
              onClick={() => { setBgError(''); update({ workspaceBackgroundPreset: 'none' }); }}
              className="btn-secondary py-1 text-xs"
            >
              <Trash2 size={13} />
              <span>{t('清除背景')}</span>
            </button>
          )}
          {bgPreset === 'custom' && settings.workspaceBackgroundImage && (
            <span className="min-w-0 flex-1 truncate font-mono text-2xs text-fg-faint" title={settings.workspaceBackgroundImage}>
              {settings.workspaceBackgroundImage.split(/[\\/]/).pop()}
            </span>
          )}
        </div>

        {bgError && (
          <p role="alert" className="text-xs text-danger">{bgError}</p>
        )}

        {bgPreset !== 'none' && (
          <div className="space-y-2.5 rounded-xl border border-line/80 bg-muted/65 p-3">
            <div className="flex items-center gap-3">
              <span className="w-20 shrink-0 text-xs text-fg-subtle">{t('背景可见度')}</span>
              <input
                type="range"
                min={5}
                max={85}
                step={1}
                aria-label={t('背景可见度')}
                data-bg-opacity-slider
                value={bgOpacity}
                onChange={(e) => update({ workspaceBackgroundOpacity: clampBackgroundOpacity(Number(e.target.value), 32) })}
                className="slim flex-1"
              />
              <span className="w-10 shrink-0 text-right font-mono text-xs tabular-nums text-fg-muted">{bgOpacity}%</span>
            </div>
            <div className="flex items-center gap-3">
              <span className="w-20 shrink-0 text-xs text-fg-subtle">{t('背景模糊度')}</span>
              <input
                type="range"
                min={0}
                max={24}
                step={1}
                aria-label={t('背景模糊度')}
                data-bg-blur-slider
                value={bgBlur}
                onChange={(e) => update({ workspaceBackgroundBlur: clampBackgroundBlur(Number(e.target.value), 0) })}
                className="slim flex-1"
              />
              <span className="w-10 shrink-0 text-right font-mono text-xs tabular-nums text-fg-muted">{bgBlur}px</span>
            </div>
          </div>
        )}
      </Section>

      <Section
        title={t('工作区雨景')}
        hint={t('在全工作区叠加氛围雨滴，可连续调节雨势大小')}
        aside={(
          <span className="inline-flex items-center gap-1 rounded-full border border-line bg-muted px-2 py-0.5 font-mono text-2xs text-fg-subtle">
            <CloudRain size={11} className={rainIntensity > 0 ? 'text-accent' : 'text-fg-faint'} aria-hidden="true" />
            <span>{rainIntensity > 0 ? `${rainIntensity}%` : t('已关闭')}</span>
          </span>
        )}
      >
        <div className={row}>
          <span>
            <span className="block">{t('开启下雨效果')}</span>
            <span className="block text-xs text-fg-faint">{t('关闭后不再绘制雨滴动画，零后台开销')}</span>
          </span>
          <Switch
            label={t('开启下雨效果')}
            checked={rainIntensity > 0}
            onChange={(checked) => setRainIntensity(checked ? lastRainIntensity : 0)}
          />
        </div>
        <div className="space-y-2.5 rounded-xl border border-line/80 bg-muted/65 p-3">
          <div className="flex items-center gap-3">
            <span className="w-16 shrink-0 text-xs text-fg-subtle">{t('雨势大小')}</span>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              aria-label={t('工作区下雨强度')}
              data-rain-slider
              value={rainIntensity}
              onChange={(e) => setRainIntensity(Number(e.target.value))}
              className="slim flex-1"
            />
            <span className="w-10 shrink-0 text-right font-mono text-xs tabular-nums text-fg-muted">{rainIntensity}%</span>
          </div>
          <div className="grid grid-cols-5 gap-1.5" role="group" aria-label={t('工作区下雨强度')}>
            {RAIN_PRESETS.map((preset) => {
              const active = rainIntensity === preset.value;
              return (
                <button
                  key={preset.value}
                  type="button"
                  data-rain-preset={preset.value}
                  aria-pressed={active}
                  onClick={() => setRainIntensity(preset.value)}
                  className={`py-1.5 text-center ${optionClass(active)}`}
                >
                  {t(preset.label)}
                </button>
              );
            })}
          </div>
        </div>
      </Section>

      <Section
        title={t('工作区雪景')}
        hint={t('在全工作区叠加氛围雪花，可连续调节雪势大小')}
        aside={(
          <span className="inline-flex items-center gap-1 rounded-full border border-line bg-muted px-2 py-0.5 font-mono text-2xs text-fg-subtle">
            <Snowflake size={11} className={snowIntensity > 0 ? 'text-accent' : 'text-fg-faint'} aria-hidden="true" />
            <span>{snowIntensity > 0 ? `${snowIntensity}%` : t('已关闭')}</span>
          </span>
        )}
      >
        <div className={row}>
          <span>
            <span className="block">{t('开启下雪效果')}</span>
            <span className="block text-xs text-fg-faint">{t('关闭后不再绘制雪花动画，零后台开销')}</span>
          </span>
          <Switch
            label={t('开启下雪效果')}
            checked={snowIntensity > 0}
            onChange={(checked) => setSnowIntensity(checked ? lastSnowIntensity : 0)}
          />
        </div>
        <div className="space-y-2.5 rounded-xl border border-line/80 bg-muted/65 p-3">
          <div className="flex items-center gap-3">
            <span className="w-16 shrink-0 text-xs text-fg-subtle">{t('雪势大小')}</span>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              aria-label={t('工作区下雪强度')}
              data-snow-slider
              value={snowIntensity}
              onChange={(e) => setSnowIntensity(Number(e.target.value))}
              className="slim flex-1"
            />
            <span className="w-10 shrink-0 text-right font-mono text-xs tabular-nums text-fg-muted">{snowIntensity}%</span>
          </div>
          <div className="grid grid-cols-5 gap-1.5" role="group" aria-label={t('工作区下雪强度')}>
            {SNOW_PRESETS.map((preset) => {
              const active = snowIntensity === preset.value;
              return (
                <button
                  key={preset.value}
                  type="button"
                  data-snow-preset={preset.value}
                  aria-pressed={active}
                  onClick={() => setSnowIntensity(preset.value)}
                  className={`py-1.5 text-center ${optionClass(active)}`}
                >
                  {t(preset.label)}
                </button>
              );
            })}
          </div>
        </div>
      </Section>

      <Section title={t('窗口行为')}>
        <div className={row}>
          <span>
            <span className="block">{t('关闭时隐藏到系统托盘')}</span>
            <span className="block text-xs text-fg-faint">{t('终端继续在后台运行，双击托盘图标恢复窗口。')}</span>
          </span>
          <Switch label={t('关闭时隐藏到系统托盘')} checked={settings.closeToTray === true} onChange={(checked) => update({ closeToTray: checked })} />
        </div>
      </Section>

      <Section title={t('界面缩放')} hint={t('侧栏、顶栏、状态栏与弹窗的文字和元素大小')}>
        <div className="grid grid-cols-2 gap-2" role="group" aria-label={t('界面全局字体与元素缩放')}>
          {UI_SCALES.map((scale) => (
            <button
              key={scale.id}
              type="button"
              aria-pressed={settings.uiScale === scale.id}
              onClick={() => update({ uiScale: scale.id })}
              className={`flex items-center justify-between p-2.5 text-left ${optionClass(settings.uiScale === scale.id)}`}
            >
              <span>
                <span className="block text-ui font-medium text-fg">{t(scale.name)}</span>
                <span className="block text-2xs font-normal text-fg-faint">{t(scale.desc)}</span>
              </span>
              <span className="font-mono text-xs font-bold">{scale.pct}</span>
            </button>
          ))}
        </div>
      </Section>
    </>
  );
}

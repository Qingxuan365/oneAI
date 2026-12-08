import { Minus, Plus } from 'lucide-react';
import { AppSettings } from '../../types';
import { T, t } from '../../i18n';
import { TERMINAL_FONT_FAMILY } from '../TerminalViewport';
import { Section, Switch, optionClass, SETTINGS_ROW_CLASS } from './controls';
import type { SettingsTabProps } from './types';

const row = SETTINGS_ROW_CLASS;

const FONT_PRESETS = [13, 14, 15, 16, 18, 20];
const LINE_HEIGHTS = [
  { label: T('紧凑'), val: 1.2 },
  { label: T('标准'), val: 1.3 },
  { label: T('宽松'), val: 1.45 },
  { label: T('大行高'), val: 1.6 },
];

const CURSOR_STYLES: { id: AppSettings['terminalCursorStyle']; name: string; desc: string; icon: string }[] = [
  { id: 'bar', name: T('竖线（推荐）'), desc: T('不遮挡字符'), icon: '│' },
  { id: 'block', name: T('方块'), desc: T('经典实心方块'), icon: '█' },
  { id: 'underline', name: T('下划线'), desc: T('底部横线'), icon: '▁' },
];


/** 设置 → 终端：字体、行高、光标与终端行为 */
export function TerminalTab({ settings, update }: SettingsTabProps) {
  const setFontSize = (size: number) => update({ terminalFontSize: Math.max(12, Math.min(24, size)) });
  return (
    <>
      <Section
        title={t('字体大小')}
        hint={t('同时作用于文件预览，Ctrl + / - 亦可缩放')}
        aside={<span className="rounded-md border border-accent/30 bg-accent/10 px-2 py-0.5 font-mono text-xs font-bold text-accent">{settings.terminalFontSize}px</span>}
      >
        <div className="flex items-center gap-3">
          <button type="button" onClick={() => setFontSize(settings.terminalFontSize - 1)} className="icon-btn border border-line-strong bg-muted" title={t('缩小字体')} aria-label={t('缩小字体')}>
            <Minus size={13} />
          </button>
          <input
            type="range"
            min="12"
            max="24"
            step="1"
            aria-label={t('终端字体大小')}
            value={settings.terminalFontSize}
            onChange={(e) => setFontSize(parseInt(e.target.value, 10))}
            className="slim flex-1"
          />
          <button type="button" onClick={() => setFontSize(settings.terminalFontSize + 1)} className="icon-btn border border-line-strong bg-muted" title={t('放大字体')} aria-label={t('放大字体')}>
            <Plus size={13} />
          </button>
        </div>
        <div className="flex items-center gap-1.5">
          {FONT_PRESETS.map((size) => (
            <button key={size} type="button" onClick={() => setFontSize(size)}
              className={`flex-1 py-1 font-mono ${optionClass(settings.terminalFontSize === size)}`}>
              {size}px
            </button>
          ))}
        </div>
        <div className="overflow-hidden rounded-md border border-line bg-canvas p-3">
          <div className="mb-1 text-2xs text-fg-faint">{t('效果预览')}</div>
          <div
            style={{
              fontSize: `${settings.terminalFontSize}px`,
              lineHeight: settings.terminalLineHeight,
              fontFamily: TERMINAL_FONT_FAMILY,
            }}
            className="select-text text-fg-muted"
          >
            <span className="text-accent">&gt;</span> const ai = new CLI(&apos;Kimi&apos;);
            <br />
            <span className="text-fg-faint">&gt;</span> <span className="text-warning">await</span> ai.complete(&apos;Hello OneAI&apos;);
          </div>
        </div>
      </Section>

      <Section title={t('行高')}>
        <div className="grid grid-cols-4 gap-2" role="group" aria-label={t('终端行高')}>
          {LINE_HEIGHTS.map((item) => {
            const active = Math.abs(settings.terminalLineHeight - item.val) < 0.05;
            return (
              <button key={item.val} type="button" aria-pressed={active} onClick={() => update({ terminalLineHeight: item.val })}
                className={`px-2 py-1.5 text-center ${optionClass(active)}`}>
                {t(item.label)} <span className="font-mono opacity-70">{item.val}</span>
              </button>
            );
          })}
        </div>
      </Section>

      <Section title={t('光标')}>
        <div className="grid grid-cols-3 gap-2" role="group" aria-label={t('终端光标样式')}>
          {CURSOR_STYLES.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={settings.terminalCursorStyle === item.id}
              onClick={() => update({ terminalCursorStyle: item.id })}
              className={`flex items-center gap-2.5 p-2 text-left ${optionClass(settings.terminalCursorStyle === item.id)}`}
            >
              <span className="w-4 text-center font-mono text-base text-accent" aria-hidden="true">{item.icon}</span>
              <span>
                <span className="block text-xs font-medium text-fg">{t(item.name)}</span>
                <span className="block text-2xs font-normal text-fg-faint">{t(item.desc)}</span>
              </span>
            </button>
          ))}
        </div>
        <div className={row}>
          <span>{t('光标闪烁')}</span>
          <Switch label={t('光标闪烁')} checked={settings.terminalCursorBlink} onChange={(checked) => update({ terminalCursorBlink: checked })} />
        </div>
        <div className={row}>
          <span>
            <span className="block">{t('平滑滚动')}</span>
            <span className="block text-xs text-fg-faint">{t('鼠标滚轮和翻页键滚动终端时带缓动动画，CLI 输出刷新不受影响')}</span>
          </span>
          <Switch label={t('平滑滚动')} checked={settings.terminalSmoothScroll === true} onChange={(checked) => update({ terminalSmoothScroll: checked })} />
        </div>
        <div className={row}>
          <span>
            <span className="block">{t('单击打开链接')}</span>
            <span className="block text-xs text-fg-faint">{t('开启后无需按住 Ctrl，直接单击终端里的网址或文件路径即可打开；划选文字时可能误触')}</span>
          </span>
          <Switch label={t('单击打开链接')} checked={settings.terminalLinkClick === true} onChange={(checked) => update({ terminalLinkClick: checked })} />
        </div>
      </Section>

      <Section title={t('文件预览')} hint={t('Ctrl + 单击终端里的文件路径打开')}>
        <div className={row}>
          <span>
            <span className="block">{t('显示代码缩略图（minimap）')}</span>
            <span className="block text-xs text-fg-faint">{t('预览文本文件时，在右侧显示类似 VS Code 的缩略图，点击或拖动即可快速滚动')}</span>
          </span>
          <Switch label={t('显示文件预览小地图')} checked={settings.previewMinimap !== false} onChange={(checked) => update({ previewMinimap: checked })} />
        </div>
        <div className={row}>
          <span>
            <span className="block">{t('查看目录树时默认收起右侧 CLI')}</span>
            <span className="block text-xs text-fg-faint">{t('进入目录树与文件预览三栏视图时先将右侧 CLI 面板收成侧边窄条，点击可随时展开')}</span>
          </span>
          <Switch label={t('查看目录树时默认收起右侧 CLI')} checked={settings.treeCliDefaultCollapsed !== false} onChange={(checked) => update({ treeCliDefaultCollapsed: checked })} />
        </div>
        <div className={row}>
          <span>
            <span className="block">{t('向 CLI 提交时自动附带当前打开文件')}</span>
            <span className="block text-xs text-fg-faint">{t('在 AI CLI 输入框按回车发送提示词时自动附带当前预览文件路径，无需手动输入文件名')}</span>
          </span>
          <Switch label={t('向 CLI 提交时自动附带当前打开文件')} checked={settings.cliAutoAttachActiveFile !== false} onChange={(checked) => update({ cliAutoAttachActiveFile: checked })} />
        </div>
      </Section>
    </>
  );
}

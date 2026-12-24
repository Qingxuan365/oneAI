import { useEffect, useMemo, useState } from 'react';
import { Modal } from './Modal';
import { CircleAlert, ClipboardCopy, FileDown } from 'lucide-react';
import {
  countUnverifiedSources,
  articleStyle,
  type ArticleStyle,
  isRichMarkdownTheme,
  MAX_RICH_MARKDOWN_BYTES,
  RICH_MARKDOWN_THEMES,
  type RichMarkdownTheme,
} from '../../../shared/richCopy';
import { t, T } from '../i18n';

const THEME_STORAGE_KEY = 'oneai_writing_rich_theme';
const STYLE_KEY = 'oneai-article-style-v1';
const defaults: ArticleStyle = { size: 16, leading: 1.8, spacing: 0, gap: 16, accent: '#205e85', font: 'sans-serif' };
const THEME_LABELS: Record<RichMarkdownTheme, string> = {
  default: T('默认极简'),
  column: T('技术专栏'),
  serif: T('人文衬线'),
};

function loadSavedTheme(): RichMarkdownTheme {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    return isRichMarkdownTheme(saved) ? saved : 'default';
  } catch {
    return 'default';
  }
}

export function WritingExportActions({
  content,
  name,
  cwd,
  filePath,
}: {
  content: string;
  name: string;
  cwd?: string;
  filePath?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [theme, setTheme] = useState<RichMarkdownTheme>(loadSavedTheme);
  const [style, setStyle] = useState<ArticleStyle | undefined>(() => {
    try { return articleStyle(JSON.parse(localStorage.getItem(STYLE_KEY) ?? 'null')); } catch { return undefined; }
  });
  const [phone, setPhone] = useState(false);
  const [html, setHtml] = useState<string | null>();
  const [phoneWidth, setPhoneWidth] = useState(390);
  const options = useMemo(() => ({ theme, ...(style ? { style } : {}), ...(cwd ? { cwd } : {}), ...(filePath ? { filePath } : {}) }), [theme, style, cwd, filePath]);
  const updateStyle = (next?: ArticleStyle) => {
    setStyle(next);
    try { localStorage.setItem(STYLE_KEY, JSON.stringify(next ?? null)); } catch { setNotice(t('保存失败')); }
  };
  useEffect(() => {
    if (!phone) return;
    let active = true;
    const timer = window.setTimeout(async () => {
      const doc = await window.electronAPI?.previewArticle?.(content, options).catch(() => null);
      if (active) setHtml(doc ?? null);
    }, 160);
    return () => { active = false; window.clearTimeout(timer); };
  }, [phone, content, options]);
  const unverifiedCount = useMemo(() => countUnverifiedSources(content), [content]);

  const handleThemeChange = (next: string) => {
    if (!isRichMarkdownTheme(next)) return;
    setTheme(next);
    try { localStorage.setItem(THEME_STORAGE_KEY, next); } catch { /* ignore */ }
  };

  const run = async (exportFile: boolean) => {
    if (busy) return;
    if (new TextEncoder().encode(content).length > MAX_RICH_MARKDOWN_BYTES) {
      setNotice(t('富文本导出最多支持 512 KB 的 Markdown。'));
      return;
    }
    setBusy(true);
    setNotice('');
    const exportOpts = options;
    try {
      if (exportFile) {
        const result = await window.electronAPI?.exportMarkdownHtml?.(content, name, exportOpts);
        if (!result?.canceled) setNotice(result?.ok ? t('HTML 文件已导出') : t('导出 HTML 失败'));
      } else {
        setNotice(await window.electronAPI?.copyRichMarkdown?.(content, exportOpts) ? t('富文本已复制') : t('复制富文本失败'));
      }
    } catch {
      setNotice(exportFile ? t('导出 HTML 失败') : t('复制富文本失败'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button className="btn-ghost px-2 py-1" data-phone-open disabled={!content.trim()} onClick={() => { setHtml(undefined); setPhone(true); }}>{t('公众号排版与手机预览')}</button>
      {phone && <Modal isOpen title={t('公众号排版与手机预览')} titleId="article-preview" widthClass="max-w-3xl" onClose={() => setPhone(false)}>
        <div className="flex flex-wrap justify-center gap-6 text-ui">
          <div className="min-w-0 flex-1 basis-52 space-y-3">
            <label className="block">{t('手机宽度')}
              <select className="input" value={phoneWidth} onChange={e => setPhoneWidth(Number(e.target.value))}>
                {[320, 375, 390, 430].map(w => <option key={w} value={w}>{w} px</option>)}
              </select>
            </label>
            <label className="block">{t('正文字体')}
              <select data-article-font className="input" value={style?.font ?? ''} onChange={e => updateStyle({ ...(style ?? defaults), font: e.target.value === 'serif' ? 'serif' : 'sans-serif' })}>
                <option disabled value="">{t('跟随排版主题')}</option><option value="sans-serif">{t('无衬线')}</option><option value="serif">{t('衬线')}</option>
              </select>
            </label>
            {([
              ['size', t('正文字号'), 12, 24, 1], ['leading', t('正文行高'), 1.2, 2.5, 0.1],
              ['spacing', t('字距'), 0, 4, 0.5], ['gap', t('段后间距'), 0, 40, 1],
            ] as const).map(([key, label, min, max, step]) => <label key={key} className="block">
              {label} · {style ? style[key] : t('跟随排版主题')}
              <input type="range" className="block w-full" data-article-range={key} min={min} max={max} step={step}
                value={(style ?? defaults)[key]} onChange={e => updateStyle({ ...(style ?? defaults), [key]: Number(e.target.value) })} />
            </label>)}
            <label className="flex items-center justify-between">{t('标题与引用色')}
              <input type="color" value={(style ?? defaults).accent} onChange={e => updateStyle({ ...(style ?? defaults), accent: e.target.value })} />
            </label>
            <button className="btn-secondary" onClick={() => updateStyle()}>{t('恢复主题排版')}</button>
            <p className="text-xs text-fg-muted">{t('预览使用本地图片，远程图片不加载。实际效果以公众号编辑器为准。')}</p>
          </div>
          <div className="max-w-full overflow-hidden rounded-2xl border-4 border-line-strong bg-white" style={{ width: phoneWidth + 8 }}>
            {html ? <iframe data-phone-preview title={t('手机预览')} sandbox="" className="block h-[62vh] w-full border-0"
              srcDoc={html.replace('<head>', '<head><meta http-equiv="Content-Security-Policy" content="default-src &#39;none&#39;; style-src &#39;unsafe-inline&#39;; img-src data:"><style>body{pointer-events:none}img{max-width:100%}</style>')} />
              : <p className="p-6 text-gray-700">{html === null ? t('无法预览，请检查稿件大小与内容') : t('读取中…')}</p>}
          </div>
        </div>
      </Modal>}
      <select
        aria-label={t('富文本排版样式')}
        title={t('富文本排版样式')}
        data-writing-rich-theme
        value={theme}
        disabled={busy}
        onChange={(event) => handleThemeChange(event.target.value)}
        className="input h-6 w-auto px-1.5 py-0 text-2xs"
      >
        {RICH_MARKDOWN_THEMES.map((id) => (
          <option key={id} value={id}>{t(THEME_LABELS[id])}</option>
        ))}
      </select>
      <button
        type="button"
        className="btn-ghost inline-flex items-center gap-1.5 px-2 py-1"
        data-writing-rich-copy
        disabled={busy || !content.trim()}
        onClick={() => void run(false)}
      >
        <ClipboardCopy size={13} aria-hidden="true" />
        {t('复制为富文本')}
      </button>
      <button
        type="button"
        className="btn-ghost inline-flex items-center gap-1.5 px-2 py-1"
        data-writing-export-html
        disabled={busy || !content.trim()}
        onClick={() => void run(true)}
      >
        <FileDown size={13} aria-hidden="true" />
        {t('导出 HTML 文件')}
      </button>
      {unverifiedCount > 0 && (
        <span
          data-writing-unverified-sources={unverifiedCount}
          className="inline-flex items-center gap-1 rounded-full bg-warning/15 px-2 py-0.5 text-2xs text-warning"
          title={t('稿件中还有 {n} 处 [source?] 信源待核实', { n: unverifiedCount })}
        >
          <CircleAlert size={11} aria-hidden="true" />
          <span>{t('待核实信源 ({n})', { n: unverifiedCount })}</span>
        </span>
      )}
      {notice && (
        <span role="status" className="px-2 text-fg-muted">
          {notice}
        </span>
      )}
    </>
  );
}

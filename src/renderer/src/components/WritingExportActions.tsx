import { useMemo, useState } from 'react';
import { CircleAlert, ClipboardCopy, FileDown } from 'lucide-react';
import {
  countUnverifiedSources,
  isRichMarkdownTheme,
  MAX_RICH_MARKDOWN_BYTES,
  RICH_MARKDOWN_THEMES,
  type RichMarkdownTheme,
} from '../../../shared/richCopy';
import { t, T } from '../i18n';

const THEME_STORAGE_KEY = 'oneai_writing_rich_theme';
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
    const exportOpts = { theme, ...(cwd ? { cwd } : {}), ...(filePath ? { filePath } : {}) };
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

import { useState } from 'react';
import { ClipboardCopy, FileDown } from 'lucide-react';
import { MAX_RICH_MARKDOWN_BYTES } from '../../../shared/richCopy';
import { t } from '../i18n';

export function WritingExportActions({ content, name }: { content: string; name: string }) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const run = async (exportFile: boolean) => {
    if (busy) return;
    if (new TextEncoder().encode(content).length > MAX_RICH_MARKDOWN_BYTES) { setNotice(t('富文本导出最多支持 512 KB 的 Markdown。')); return; }
    setBusy(true); setNotice('');
    try {
      if (exportFile) {
        const result = await window.electronAPI?.exportMarkdownHtml?.(content, name);
        if (!result?.canceled) setNotice(result?.ok ? t('HTML 文件已导出') : t('导出 HTML 失败'));
      } else {
        setNotice(await window.electronAPI?.copyRichMarkdown?.(content) ? t('富文本已复制') : t('复制富文本失败'));
      }
    } catch { setNotice(exportFile ? t('导出 HTML 失败') : t('复制富文本失败')); }
    finally { setBusy(false); }
  };
  return <>
    <button type="button" className="btn-ghost inline-flex items-center gap-1.5 px-2 py-1" data-writing-rich-copy
      disabled={busy || !content.trim()} onClick={() => void run(false)}><ClipboardCopy size={13} aria-hidden="true" />{t('复制为富文本')}</button>
    <button type="button" className="btn-ghost inline-flex items-center gap-1.5 px-2 py-1" data-writing-export-html
      disabled={busy || !content.trim()} onClick={() => void run(true)}><FileDown size={13} aria-hidden="true" />{t('导出 HTML 文件')}</button>
    {notice && <span role="status" className="px-2 text-fg-muted">
      {notice}
    </span>}
  </>;
}

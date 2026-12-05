import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Marked } from 'marked';
import hljs from 'highlight.js/lib/common';
import { t } from '../i18n';
import { useMarkdownOutlineSpy } from '../hooks/useMarkdownOutlineSpy';
import type { getPreviewColors } from '../previewColors';

const MAX_HIGHLIGHT_BLOCK_CHARS = 100_000;

const marked = new Marked({ gfm: true, breaks: false });

const escapeHtml = (text: string) => text.replace(/[&<>"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[char]!));

marked.use({
  renderer: {
    code({ text, lang }) {
      const language = (lang || '').trim().split(/\s+/)[0].toLowerCase();
      let html = escapeHtml(text);
      if (text.length <= MAX_HIGHLIGHT_BLOCK_CHARS) {
        try {
          html = language && hljs.getLanguage(language)
            ? hljs.highlight(text, { language, ignoreIllegals: true }).value
            : html;
        } catch { /* 高亮失败时保留纯文本 */ }
      }
      return `<pre><code class="hljs">${html}</code></pre>\n`;
    },
  },
});

function slugify(text: string, used: Map<string, number>): string {
  const base = text.trim().toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, '').replace(/\s+/g, '-') || 'section';
  const count = used.get(base) ?? 0;
  used.set(base, count + 1);
  return count ? `${base}-${count}` : base;
}

/**
 * 右侧大纲：取 h1--h4，至少两个标题才生成；每项是页内锚点，沙箱里不用脚本也能跳转。
 * 当前章节的高亮由外层 useMarkdownOutlineSpy 读取滚动位置后设置 data-active。
 * 缩进按文档里出现的最高一级标题为第一级计算。
 */
function buildOutline(doc: Document): string {
  const headings = Array.from(doc.querySelectorAll<HTMLElement>('h1, h2, h3, h4'))
    .map((el) => ({ id: el.id, text: (el.textContent || '').trim(), level: Number(el.tagName[1]) }))
    .filter((h) => h.id && h.text);
  if (headings.length < 2) return '';
  const top = Math.min(...headings.map((h) => h.level));
  const links = headings.map((h) => {
    const level = h.level - top + 1;
    return `<a href="#${escapeHtml(h.id)}" data-level="${level}" title="${escapeHtml(h.text)}" style="padding-left:${6 + (level - 1) * 12}px">${escapeHtml(h.text)}</a>`;
  }).join('');
  return `<nav class="md-outline" aria-label="${escapeHtml(t('大纲'))}" data-markdown-outline><div class="md-outline-title">${escapeHtml(t('大纲'))}</div>${links}</nav>`;
}

/**
 * Markdown 转 HTML 后再做一遍整理：
 * - 相对路径的图片与链接按文件所在位置换成 oneai-html:// 地址，项目里的图片能正常显示
 * - 外链在新窗口打开（主进程交给系统浏览器），页内锚点保持跳转
 * - 标题自动生成 id，目录里的 #锚点 可以用
 * 页面放在不允许脚本的沙箱 iframe 里，Markdown 里夹带的 <script>、事件属性都不会执行。
 */
export function renderMarkdownDocument(source: string, baseUrl: string | undefined, theme: string, previewColors?: ReturnType<typeof getPreviewColors>): string {
  const raw = marked.parse(source, { async: false }) as string;
  const doc = new DOMParser().parseFromString(`<!doctype html><html><head></head><body>${raw}</body></html>`, 'text/html');
  const resolve = (value: string | null): string | null => {
    if (!value || value.startsWith('#') || /^(https?:|data:|mailto:)/i.test(value)) return value;
    if (/^[a-z][a-z0-9+.-]*:/i.test(value) || !baseUrl) return null;
    try { return new URL(value, baseUrl).href; } catch { return null; }
  };
  for (const node of Array.from(doc.querySelectorAll('img[src], video[src], audio[src], source[src]'))) {
    const next = resolve(node.getAttribute('src'));
    if (next) node.setAttribute('src', next); else node.removeAttribute('src');
  }
  for (const link of Array.from(doc.querySelectorAll('a[href]'))) {
    const href = link.getAttribute('href') || '';
    if (href.startsWith('#')) continue;
    if (/^https?:/i.test(href)) {
      link.setAttribute('target', '_blank');
      link.setAttribute('rel', 'noopener noreferrer');
      continue;
    }
    // 项目内其他文件、file:、javascript: 等链接不跳转，避免把预览框导航走
    link.removeAttribute('href');
    link.setAttribute('title', href);
  }
  const used = new Map<string, number>();
  for (const heading of Array.from(doc.querySelectorAll('h1, h2, h3, h4, h5, h6'))) {
    if (!heading.id) heading.id = slugify(heading.textContent || '', used);
  }
  const outline = buildOutline(doc);
  const style = getComputedStyle(document.documentElement);
  const color = (name: keyof NonNullable<typeof previewColors>['tokens']) =>
    `rgb(${previewColors?.tokens[name] ?? (style.getPropertyValue(name).trim() || '128 128 128')})`;
  const css = `
    :root { color-scheme: ${previewColors?.scheme ?? theme}; }
    html, body { margin: 0; background: transparent; }
    body { padding: 20px 28px 48px; color: ${color('--color-fg')}; font: 14px/1.7 system-ui, -apple-system, "Segoe UI", "Microsoft YaHei", sans-serif; word-wrap: break-word; }
    h1, h2, h3, h4, h5, h6 { scroll-margin-top: 16px; }
    .md-layout { display: grid; grid-template-columns: minmax(0, 1fr) 220px; gap: 28px; align-items: start; }
    .md-body { min-width: 0; }
    .md-outline { position: sticky; top: 16px; max-height: calc(100vh - 32px); overflow-y: auto; padding: 2px 0 2px 12px; border-left: 1px solid ${color('--color-line')}; font-size: 12.5px; line-height: 1.5; }
    .md-outline-title { margin: 0 0 6px; color: ${color('--color-fg-subtle')}; font-size: 11.5px; font-weight: 600; letter-spacing: .04em; }
    .md-outline a { display: block; padding: 3px 6px; border-radius: 5px; color: ${color('--color-fg-subtle')}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .md-outline a:hover { color: ${color('--color-fg')}; background: ${color('--color-muted')}; text-decoration: none; }
    .md-outline a[data-level="1"] { color: ${color('--color-fg')}; font-weight: 600; }
    .md-outline a[data-active] { color: ${color('--color-fg')}; background: ${color('--color-selected')}; }
    @media (max-width: 760px) { .md-layout { display: block; } .md-outline { display: none; } }
    h1, h2, h3, h4, h5, h6 { line-height: 1.3; margin: 1.4em 0 .6em; font-weight: 650; }
    h1 { font-size: 1.9em; } h2 { font-size: 1.5em; } h3 { font-size: 1.25em; }
    h1, h2 { padding-bottom: .3em; border-bottom: 1px solid ${color('--color-line')}; }
    a { color: ${color('--color-accent')}; text-decoration: none; } a:hover { text-decoration: underline; }
    a:not([href]) { color: inherit; text-decoration: underline dotted; }
    p, ul, ol, blockquote, pre, table { margin: 0 0 1em; }
    blockquote { margin-left: 0; padding: .2em 1em; color: ${color('--color-fg-subtle')}; border-left: 3px solid ${color('--color-line-strong')}; }
    code { font-family: "Cascadia Code", Consolas, monospace; font-size: .9em; padding: .15em .35em; border-radius: 4px; background: ${color('--color-muted')}; }
    pre { padding: 12px 14px; border-radius: 8px; overflow: auto; background: ${color('--color-panel')}; border: 1px solid ${color('--color-line')}; }
    pre code { padding: 0; background: none; font-size: 12.5px; line-height: 1.6; }
    /* 代码块自动换行，长行不必横向滚动 */
    pre, pre code { white-space: pre-wrap; overflow-wrap: anywhere; }
    table { border-collapse: collapse; display: block; overflow: auto; }
    th, td { border: 1px solid ${color('--color-line')}; padding: 5px 10px; }
    th { background: ${color('--color-muted')}; font-weight: 600; }
    img, video { max-width: 100%; border-radius: 6px; }
    hr { border: 0; border-top: 1px solid ${color('--color-line')}; margin: 1.6em 0; }
    input[type=checkbox] { margin: 0 .45em 0 0; vertical-align: -1px; }
    li:has(> input[type=checkbox]) { list-style: none; margin-left: -1.25em; }
    .hljs-keyword, .hljs-selector-tag { color: ${color('--color-violet')}; }
    .hljs-string, .hljs-regexp, .hljs-addition { color: ${color('--color-success')}; }
    .hljs-number, .hljs-literal, .hljs-attr, .hljs-attribute, .hljs-variable { color: ${color('--color-warning')}; }
    .hljs-title, .hljs-built_in, .hljs-type, .hljs-name, .hljs-section { color: ${color('--color-accent')}; }
    .hljs-comment, .hljs-quote { color: ${color('--color-fg-subtle')}; font-style: italic; }
    .hljs-meta, .hljs-deletion { color: ${color('--color-danger')}; }
  `;
  const csp = "default-src 'none'; img-src oneai-html: https: http: data:; media-src oneai-html: https: http: data:; style-src 'unsafe-inline'";
  // srcdoc 页面默认以父页面地址为基准，#锚点会被当成跳到别的页面而失效；基准设为 about:srcdoc 后大纲与目录锚点在页内跳转。
  // 图片和链接在上面已转成绝对地址，不受影响。
  return `<!doctype html><html><head><meta charset="utf-8"><base href="about:srcdoc"><meta http-equiv="Content-Security-Policy" content="${csp}"><style>${css}</style></head><body>${outline ? `<div class="md-layout"><article class="md-body">${doc.body.innerHTML}</article>${outline}</div>` : doc.body.innerHTML}</body></html>`;
}

interface MarkdownPreviewProps {
  source: string;
  baseUrl?: string;
  name: string;
  previewColors?: ReturnType<typeof getPreviewColors>;
  onFrameLoad?: (frame: HTMLIFrameElement) => void;
}

/** 当前主题（data-theme）变化时返回新值，用来重新生成页面配色 */
export function useThemeKey(): string {
  const read = () => `${document.documentElement.dataset.theme ?? ''}|${document.documentElement.dataset.themeMode ?? 'dark'}`;
  const [key, setKey] = useState(read);
  useEffect(() => {
    const observer = new MutationObserver(() => setKey(read()));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-theme-mode'] });
    return () => observer.disconnect();
  }, []);
  return key;
}

export const MarkdownPreview: React.FC<MarkdownPreviewProps> = ({ source, baseUrl, name, previewColors, onFrameLoad }) => {
  const themeKey = useThemeKey();
  const frameRef = useRef<HTMLIFrameElement>(null);
  const html = useMemo(() => {
    try { return renderMarkdownDocument(source, baseUrl, themeKey.endsWith('|light') ? 'light' : 'dark', previewColors); } catch { return null; }
  }, [source, baseUrl, themeKey, previewColors]);
  useMarkdownOutlineSpy(frameRef, html);
  if (html === null) return <p role="alert" className="p-4 text-ui text-fg-subtle">{t('这个文件无法预览：渲染时出错。')}</p>;
  return (
    <iframe
      ref={frameRef}
      onLoad={onFrameLoad ? (event) => onFrameLoad(event.currentTarget) : undefined}
      srcDoc={html}
      title={t('Markdown 预览：{name}', { name })}
      // 不允许脚本，页面里的 <script> 与事件属性都不执行；同源只为让外层读取滚动位置、高亮大纲当前章节。
      // 外链通过新窗口交给系统浏览器，弹出的窗口不继承沙箱
      sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
      referrerPolicy="no-referrer"
      className="markdown-preview-frame"
      data-markdown-preview
    />
  );
};

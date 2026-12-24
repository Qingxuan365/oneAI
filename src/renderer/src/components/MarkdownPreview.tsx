import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Marked } from 'marked';
import hljs from 'highlight.js/lib/common';
import { getLanguage, t } from '../i18n';
import { useMarkdownCodeTools } from '../hooks/useMarkdownCodeTools';
import { useMarkdownOutlineSpy } from '../hooks/useMarkdownOutlineSpy';
import type { getPreviewColors } from '../previewColors';

const MAX_HIGHLIGHT_BLOCK_CHARS = 100_000;
const MAX_NUMBERED_LINES = 5000;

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
      const lines = 1 + (text.match(/\n/g)?.length ?? 0);
      const multi = lines > 1;
      // 空标记只负责定位行号。保留原有换行和跨行高亮，软换行不产生新行号。
      const numbered = multi && lines <= MAX_NUMBERED_LINES;
      if (numbered) {
        let line = 0;
        const marker = () => `<span aria-hidden="true" data-md-line="${++line}"></span>`;
        html = marker() + html.replace(/\n/g, () => '\n' + marker());
      }
      const header = multi
        ? `<div class="md-code-head"><span class="md-code-lang">${escapeHtml(language || t('纯文本'))}</span><span>${escapeHtml(t('{n} 行', { n: lines }))}</span></div>`
        : '';
      return `<div class="md-code${multi ? '' : ' md-code-single'}">${header}<pre><code class="hljs${numbered ? ' md-numbered' : ''}">${html}</code></pre></div>\n`;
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
  const uiFont = style.getPropertyValue('--font-ui').trim() || '"Microsoft YaHei", sans-serif';
  const codeFont = style.getPropertyValue('--font-code').trim() || 'Consolas, "Microsoft YaHei", monospace';
  const color = (name: keyof NonNullable<typeof previewColors>['tokens']) =>
    `rgb(${previewColors?.tokens[name] ?? (style.getPropertyValue(name).trim() || '128 128 128')})`;
  const css = `
    :root { color-scheme: ${previewColors?.scheme ?? theme}; }
    html, body { margin: 0; background: transparent; }
    body { padding: 20px 28px 48px; color: ${color('--color-fg')}; font: 14px/1.7 ${uiFont}; word-wrap: break-word; }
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
    pre, code, kbd, samp { font-family: ${codeFont}; }
    code { font-size: .9em; padding: .15em .35em; border-radius: 4px; background: ${color('--color-muted')}; }
    pre { padding: 12px 14px; border-radius: 8px; overflow: auto; background: ${color('--color-panel')}; border: 1px solid ${color('--color-line')}; }
    pre code { padding: 0; background: none; font-size: 12.5px; line-height: 1.6; }
    /* 代码块自动换行，长行不必横向滚动 */
    pre, pre code { white-space: pre-wrap; overflow-wrap: anywhere; }
    .md-code { container: md-code / inline-size; margin-bottom: 1em; border: 1px solid ${color('--color-line')}; border-radius: 9px; overflow: hidden; background: ${color('--color-panel')}; }
    .md-code pre { margin: 0; border: none; background: none; border-radius: 0; min-width: 0; }
    .md-code code { display: block; tab-size: 4; font-size: 13px; line-height: 22px; }
    .md-code.nowrap pre, .md-code.nowrap code { white-space: pre; }
    .md-numbered { position: relative; margin-left: 4ch; padding-left: 12px; border-left: 1px solid ${color('--color-line')}; }
    [data-md-line] { position: absolute; right: calc(100% + 10px); color: ${color('--color-fg-subtle')}; font: normal 11px/22px ${codeFont}; user-select: none; }
    [data-md-line]::before { content: attr(data-md-line); }
    .md-code-single, .md-code-head { display: flex; align-items: center; gap: 6px; padding-right: 8px; }
    .md-code-single pre { flex: 1; padding: 10px 0 10px 14px; }
    .md-code-head { padding: 5px 8px 5px 14px; border-bottom: 1px solid ${color('--color-line')}; background: ${color('--color-muted')}; color: ${color('--color-fg-subtle')}; font-size: 12px; white-space: nowrap; user-select: none; }
    .md-code-lang { overflow: hidden; text-overflow: ellipsis; color: ${color('--color-fg')}; }
    .md-code-lang::before { content: ''; display: inline-block; width: 6px; height: 6px; margin: 0 8px 2px 0; border-radius: 50%; background: ${color('--color-accent')}; }
    .md-code button { display: inline-flex; align-items: center; justify-content: center; gap: 5px; flex: none; min-height: 30px; padding: 0 10px; background: ${color('--color-control')}; color: ${color('--color-fg')}; border: 0; border-radius: 6px; font: 500 12px ${uiFont}; cursor: pointer; white-space: nowrap; }
    .md-code button[aria-pressed=true] { background: ${color('--color-selected')}; color: ${color('--color-accent')}; }
    .md-code button:hover { background: ${color('--color-control-hover')}; }
    .md-code button:focus-visible { outline: 2px solid ${color('--color-accent')}; }
    .md-code button:disabled { opacity: .5; cursor: default; }
    .md-code button[data-copy-status=success] { color: ${color('--color-success')}; }
    .md-code button[data-copy-status=error] { color: ${color('--color-danger')}; }
    .md-code-head button:first-of-type { margin-left: auto; }
    @media (max-width: 400px) { body { padding-inline: 12px; } }
    @container md-code (max-width: 290px) {
      .md-code-head { padding-inline: 8px; gap: 4px; }
      .md-code button { padding-inline: 8px; }
      .md-code button svg { display: none; }
      .md-code-lang::before { display: none; }
    }
    @container md-code (max-width: 210px) {
      .md-code-head { flex-wrap: wrap; }
      .md-code-lang { max-width: 40%; }
    }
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
  const language = getLanguage();
  const connectCodeTools = useMarkdownCodeTools();
  const frameRef = useRef<HTMLIFrameElement>(null);
  const html = useMemo(() => {
    try { return renderMarkdownDocument(source, baseUrl, themeKey.endsWith('|light') ? 'light' : 'dark', previewColors); } catch { return null; }
  }, [source, baseUrl, themeKey, previewColors, language]);
  useMarkdownOutlineSpy(frameRef, html);
  if (html === null) return <p role="alert" className="p-4 text-ui text-fg-subtle">{t('这个文件无法预览：渲染时出错。')}</p>;
  return (
    <iframe
      ref={frameRef}
      onLoad={({ currentTarget }) => {
        connectCodeTools(currentTarget);
        onFrameLoad?.(currentTarget);
      }}
      srcDoc={html}
      title={t('Markdown 预览：{name}', { name })}
      // 页面内禁止脚本。外层通过同源 DOM 处理大纲、滚动和代码块操作。
      // 外链通过新窗口交给系统浏览器，弹出的窗口不继承沙箱
      sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
      referrerPolicy="no-referrer"
      className="markdown-preview-frame"
      data-markdown-preview
    />
  );
};

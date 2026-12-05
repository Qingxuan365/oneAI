import { Marked, Renderer } from 'marked';

export const MAX_RICH_MARKDOWN_BYTES = 512 * 1024;
const wrapper = 'color:#222;font:16px/1.8 system-ui,sans-serif;overflow-wrap:anywhere';
const escape = (value: string) => value.replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]!));

function safeLink(href: string, media = false): string | null {
  if (/[\u0000-\u0020\u007f]/.test(href) || !/^(https?:\/\/|mailto:)/i.test(href)) return null;
  try {
    const url = new URL(href);
    if (url.protocol === 'mailto:') return media ? null : url.href;
    return url.hostname && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}

const renderer = new Renderer();
renderer.html = ({ text }) => escape(text);
renderer.heading = function ({ depth, tokens }) {
  const sizes = [26, 22, 19, 17, 16, 16];
  return `<h${depth} style="font-size:${sizes[depth - 1]}px;line-height:1.4;margin:1em 0 .5em;font-weight:700">${this.parser.parseInline(tokens)}</h${depth}>\n`;
};
renderer.paragraph = function ({ tokens }) {
  return `<p style="margin:0 0 1em;line-height:1.8">${this.parser.parseInline(tokens)}</p>\n`;
};
renderer.blockquote = function ({ tokens }) {
  return `<blockquote style="margin:1em 0;padding:.7em 1em;border-left:3px solid #476f9d;background-color:#f3f6fa;color:#4d5662">${this.parser.parse(tokens)}</blockquote>\n`;
};
renderer.list = function ({ ordered, start, items }) {
  const tag = ordered ? 'ol' : 'ul';
  return `<${tag}${ordered && start !== 1 ? ` start="${Number(start)}"` : ''} style="margin:0 0 1em;padding-left:1.7em">${items.map((item) => this.listitem(item)).join('')}</${tag}>\n`;
};
renderer.code = ({ text }) => `<pre style="margin:1em 0;padding:12px;background-color:#f3f6fa;border-radius:6px;white-space:pre-wrap"><code style="font:14px/1.55 Consolas,monospace">${escape(text)}</code></pre>\n`;
renderer.codespan = ({ text }) => `<code style="padding:2px 4px;background-color:#f3f6fa;font-family:Consolas,monospace">${escape(text)}</code>`;
renderer.link = function ({ href, tokens }) {
  const text = this.parser.parseInline(tokens);
  const url = safeLink(href);
  return url ? `<a style="color:#285d91;text-decoration:underline" href="${escape(url)}">${text}</a>` : text;
};
renderer.image = ({ href, text }) => {
  const label = text || href;
  const url = safeLink(href, true);
  return url ? `<img src="${escape(url)}" alt="${escape(label)}" style="display:block;max-width:100%;height:auto;margin:12px auto">`
    : `<span style="color:#606a76;font-size:14px">[${escape(label)}]</span>`;
};
const marked = new Marked({ renderer, gfm: true, async: false });

export function renderRichMarkdown(markdown: string): { html: string; document: string } {
  const content = marked.parse(markdown, { async: false });
  const html = `<section style="${wrapper}">${content}</section>`;
  return { html, document: `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body style="max-width:780px;margin:24px auto;padding:0 16px">${html}</body></html>` };
}

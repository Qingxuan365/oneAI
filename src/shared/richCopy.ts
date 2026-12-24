import { Marked, Renderer } from 'marked';

export const MAX_RICH_MARKDOWN_BYTES = 512 * 1024;
export type RichMarkdownTheme = 'default' | 'column' | 'serif';
export const RICH_MARKDOWN_THEMES: readonly RichMarkdownTheme[] = ['default', 'column', 'serif'];

export function isRichMarkdownTheme(value: unknown): value is RichMarkdownTheme {
  return typeof value === 'string' && (RICH_MARKDOWN_THEMES as readonly string[]).includes(value);
}

export interface ArticleStyle {
  size: number;
  leading: number;
  gap: number;
  spacing: number;
  accent: string;
  font: 'sans-serif' | 'serif';
}

export function articleStyle(value: unknown): ArticleStyle | undefined {
  if (!value || typeof value !== 'object') return;
  const { size, leading, gap, spacing, accent, font } = value as ArticleStyle;
  if (![size, leading, gap, spacing].every(Number.isFinite) || size < 12 || size > 24 ||
      leading < 1.2 || leading > 2.5 || gap < 0 || gap > 40 || spacing < 0 || spacing > 4 ||
      typeof accent !== 'string' || !/^#[0-9a-f]{6}$/i.test(accent) || (font !== 'serif' && font !== 'sans-serif')) return;
  return { size, leading, gap, spacing, accent, font };
}

export interface RichMarkdownOptions {
  style?: ArticleStyle;
  theme?: RichMarkdownTheme;
  /** 将非 http(s) 的相对图片地址解析为安全内联 Data URL（仅接受 data:image/(png|jpeg|gif|webp);base64,...） */
  resolveImage?: (href: string) => string | null;
}

export interface RichExportOptions {
  style?: ArticleStyle;
  theme?: RichMarkdownTheme;
  cwd?: string;
  filePath?: string;
}

interface ThemePalette {
  wrapper: string;
  headingColor: string;
  h2Extra: string;
  paragraph: string;
  quote: string;
  codeBlock: string;
  codeText: string;
  inlineCode: string;
  link: string;
  placeholder: string;
}

const THEME_PALETTES: Record<RichMarkdownTheme, ThemePalette> = {
  default: {
    wrapper: 'color:#222;font:16px/1.8 system-ui,-apple-system,sans-serif;overflow-wrap:anywhere',
    headingColor: '#111827',
    h2Extra: '',
    paragraph: 'margin:0 0 1em;line-height:1.8',
    quote: 'margin:1em 0;padding:.7em 1em;border-left:3px solid #476f9d;background-color:#f3f6fa;color:#4d5662',
    codeBlock: 'margin:1em 0;padding:12px;background-color:#f3f6fa;border-radius:6px;white-space:pre-wrap',
    codeText: 'font:14px/1.55 Consolas,Menlo,monospace;color:#1f2937',
    inlineCode: 'padding:2px 4px;background-color:#f3f6fa;border-radius:4px;font-family:Consolas,Menlo,monospace',
    link: 'color:#285d91;text-decoration:underline',
    placeholder: 'color:#606a76;font-size:14px',
  },
  column: {
    wrapper: 'color:#1e293b;font:15.5px/1.85 system-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;letter-spacing:.01em;overflow-wrap:anywhere',
    headingColor: '#0f172a',
    h2Extra: ';padding-left:10px;border-left:4px solid #2563eb',
    paragraph: 'margin:0 0 1.05em;line-height:1.85',
    quote: 'margin:1.1em 0;padding:.75em 1.05em;border-left:3px solid #2563eb;background-color:#eff6ff;color:#334155;border-radius:0 6px 6px 0',
    codeBlock: 'margin:1.1em 0;padding:14px;background-color:#0f172a;color:#e2e8f0;border-radius:8px;white-space:pre-wrap',
    codeText: 'font:13.5px/1.6 Consolas,Menlo,monospace;color:#e2e8f0',
    inlineCode: 'padding:2px 5px;background-color:#e2e8f0;color:#0f172a;border-radius:4px;font-family:Consolas,Menlo,monospace',
    link: 'color:#1d4ed8;text-decoration:underline',
    placeholder: 'color:#64748b;font-size:14px',
  },
  serif: {
    wrapper: 'color:#292524;font:16.5px/1.9 Georgia,"Noto Serif SC","Source Han Serif SC","Songti SC",serif;letter-spacing:.015em;overflow-wrap:anywhere',
    headingColor: '#1c1917',
    h2Extra: ';padding-bottom:6px;border-bottom:1px solid #e7e5e4',
    paragraph: 'margin:0 0 1.15em;line-height:1.9',
    quote: 'margin:1.15em 0;padding:.8em 1.1em;border-left:3px solid #a8a29e;background-color:#fafaf9;color:#57534e',
    codeBlock: 'margin:1.1em 0;padding:12px;background-color:#f5f5f4;border-radius:6px;white-space:pre-wrap',
    codeText: 'font:14px/1.55 Consolas,Menlo,monospace;color:#292524',
    inlineCode: 'padding:2px 5px;background-color:#f5f5f4;color:#7c2d12;border-radius:4px;font-family:Consolas,Menlo,monospace',
    link: 'color:#9a3412;text-decoration:underline',
    placeholder: 'color:#78716c;font-size:14px',
  },
};

const SAFE_DATA_IMAGE_RE = /^data:image\/(?:png|jpeg|gif|webp);base64,[A-Za-z0-9+/=]+$/;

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

function safeImageUrl(href: string, resolveImage?: (href: string) => string | null): string | null {
  const remote = safeLink(href, true);
  if (remote) return remote;
  if (!resolveImage || /[\u0000-\u001f\u007f]/.test(href)) return null;
  const inlined = resolveImage(href);
  return typeof inlined === 'string' && SAFE_DATA_IMAGE_RE.test(inlined) ? inlined : null;
}

/** 统计正文中尚未核实出处的 `[source?]` 占位标记数（跳过代码块、行内代码与 HTML 注释） */
export function countUnverifiedSources(markdown: string): number {
  if (!markdown) return 0;
  const stripped = markdown
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/~~~[\s\S]*?~~~/g, ' ')
    .replace(/`[^`\r\n]+`/g, ' ');
  const matches = stripped.match(/\[source\?\]/gi);
  return matches ? matches.length : 0;
}

export function renderRichMarkdown(markdown: string, options?: RichMarkdownOptions): { html: string; document: string } {
  const theme = isRichMarkdownTheme(options?.theme) ? options.theme : 'default';
  const base = THEME_PALETTES[theme];
  const style = articleStyle(options?.style);
  const palette = style ? {
    ...base,
    wrapper: base.wrapper + `;font:${style.size}px/${style.leading} ${style.font};letter-spacing:${style.spacing}px`,
    paragraph: `margin:0 0 ${style.gap}px;line-height:${style.leading};font-size:${style.size}px;letter-spacing:${style.spacing}px`,
    headingColor: style.accent,
    quote: base.quote + ';border-left:3px solid ' + style.accent,
  } : base;
  const renderer = new Renderer();
  renderer.html = ({ text }) => escape(text);
  renderer.heading = function ({ depth, tokens }) {
    const sizes = [26, 22, 19, 17, 16, 16];
    const extra = depth === 2 ? palette.h2Extra : '';
    return `<h${depth} style="font-size:${sizes[depth - 1]}px;line-height:1.4;margin:1em 0 .5em;font-weight:700;color:${palette.headingColor}${extra}">${this.parser.parseInline(tokens)}</h${depth}>\n`;
  };
  renderer.paragraph = function ({ tokens }) {
    return `<p style="${palette.paragraph}">${this.parser.parseInline(tokens)}</p>\n`;
  };
  renderer.blockquote = function ({ tokens }) {
    return `<blockquote style="${palette.quote}">${this.parser.parse(tokens)}</blockquote>\n`;
  };
  renderer.list = function ({ ordered, start, items }) {
    const tag = ordered ? 'ol' : 'ul';
    return `<${tag}${ordered && start !== 1 ? ` start="${Number(start)}"` : ''} style="margin:0 0 1em;padding-left:1.7em">${items.map((item) => this.listitem(item)).join('')}</${tag}>\n`;
  };
  renderer.code = ({ text }) => `<pre style="${palette.codeBlock}"><code style="${palette.codeText}">${escape(text)}</code></pre>\n`;
  renderer.codespan = ({ text }) => `<code style="${palette.inlineCode}">${escape(text)}</code>`;
  renderer.link = function ({ href, tokens }) {
    const text = this.parser.parseInline(tokens);
    const url = safeLink(href);
    return url ? `<a style="${palette.link}" href="${escape(url)}">${text}</a>` : text;
  };
  renderer.image = ({ href, text }) => {
    const label = text || href;
    const url = safeImageUrl(href, options?.resolveImage);
    return url ? `<img src="${escape(url)}" alt="${escape(label)}" style="display:block;max-width:100%;height:auto;margin:12px auto;border-radius:6px">`
      : `<span style="${palette.placeholder}">[${escape(label)}]</span>`;
  };
  const marked = new Marked({ renderer, gfm: true, async: false });
  const content = marked.parse(markdown, { async: false });
  const html = `<section style="${palette.wrapper}">${content}</section>`;
  return { html, document: `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body style="max-width:780px;margin:24px auto;padding:0 16px">${html}</body></html>` };
}

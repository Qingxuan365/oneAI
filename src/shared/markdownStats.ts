/** Markdown 草稿字数与预计阅读时间统计（纯函数，主进程目录树与渲染进程预览共用） */

export interface MarkdownStats {
  words: number;
  minutes: number;
}

const MARKDOWN_EXT_RE = /\.(?:md|markdown|mdx)$/i;
const FRONTMATTER_RE = /^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/;
const HTML_COMMENT_RE = /<!--[\s\S]*?-->/g;
const HTML_TAG_RE = /<[^>]+>/g;
const IMAGE_MD_RE = /!\[([^\]]*)\]\([^)]*\)/g;
const LINK_MD_RE = /\[([^\]]+)\]\([^)]*\)/g;
const URL_RE = /https?:\/\/[^\s)]+/gi;
const CJK_RE = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/g;
const LATIN_WORD_RE = /[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g;

const WORDS_PER_MINUTE = 400;

export function isMarkdownFile(filePath: string): boolean {
  return MARKDOWN_EXT_RE.test(filePath.trim());
}

/**
 * 统计 Markdown 正文的字词数与预计阅读分钟数：
 * 剥离 YAML frontmatter、HTML 注释/标签、图片语法与 URL，保留链接文字；
 * 中文按单字计，英文/数字按词计，按 400 字/分钟向上取整。
 */
export function computeMarkdownStats(source: string): MarkdownStats {
  if (!source) return { words: 0, minutes: 0 };
  const stripped = source
    .replace(FRONTMATTER_RE, ' ')
    .replace(HTML_COMMENT_RE, ' ')
    .replace(IMAGE_MD_RE, ' ')
    .replace(LINK_MD_RE, '$1')
    .replace(URL_RE, ' ')
    .replace(HTML_TAG_RE, ' ');

  const cjkMatches = stripped.match(CJK_RE);
  const cjkCount = cjkMatches ? cjkMatches.length : 0;
  const withoutCjk = stripped.replace(CJK_RE, ' ');
  const latinMatches = withoutCjk.match(LATIN_WORD_RE);
  const latinCount = latinMatches ? latinMatches.length : 0;
  const words = cjkCount + latinCount;
  const minutes = words === 0 ? 0 : Math.max(1, Math.ceil(words / WORDS_PER_MINUTE));
  return { words, minutes };
}

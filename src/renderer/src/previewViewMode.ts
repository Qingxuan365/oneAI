import type { FilePreviewResult } from './types';
import { T, t } from './i18n';

/** Markdown 渲染上限：超过的只显示源码，避免一次性生成过大的页面 */
export const MAX_MARKDOWN_RENDER_BYTES = 2 * 1024 * 1024;

/** 文本文件除了源码外还能以哪种方式呈现：HTML 页面、Markdown 排版、CSV / TSV 表格 */
export type RenderKind = 'html' | 'markdown' | 'table';

export function renderKindOf(result: FilePreviewResult | null, filePath: string): RenderKind | null {
  if (result?.kind !== 'text') return null;
  const name = result.path || filePath;
  if (result.pageUrl && /\.html?$/i.test(name)) return 'html';
  if (/\.(md|markdown)$/i.test(name) && result.size <= MAX_MARKDOWN_RENDER_BYTES) return 'markdown';
  if (/\.(csv|tsv)$/i.test(name)) return 'table';
  return null;
}

const RENDERED_LABEL: Record<RenderKind, string> = { html: T('页面'), markdown: T('预览'), table: T('表格') };

/** 头部切换按钮的两个选项：[渲染后, 源码] */
export function renderModeLabels(kind: RenderKind): [string, string] {
  return [t(RENDERED_LABEL[kind]), t('源码')];
}

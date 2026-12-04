import React, { useMemo } from 'react';
import type { DocumentPreview as DocumentPreviewData, DocxParagraph, DocxRun, DocxTable } from '../../../shared/types';
import { docxListLabels } from '../docxModel';
import { ExternalOpenNotice } from './ExternalOpenNotice';
import { SlideImage } from './OfficePreview';
import { t } from '../i18n';

interface Props {
  cwd: string;
  filePath: string;
  document: DocumentPreviewData;
}

const HEADING_TAG = { title: 'h1', subtitle: 'h2', h1: 'h1', h2: 'h2', h3: 'h3', h4: 'h4', h5: 'h5', h6: 'h6' } as const;

const Run: React.FC<{ run: DocxRun; cwd: string; filePath: string }> = ({ run, cwd, filePath }) => {
  if ('image' in run) return <SlideImage cwd={cwd} filePath={filePath} entry={run.image} className="docx-image" />;
  const classes = [run.bold && 'font-semibold', run.italic && 'italic', (run.underline || run.link) && 'underline', run.strike && 'line-through', run.link && 'docx-link']
    .filter(Boolean).join(' ');
  return classes ? <span className={classes}>{run.text}</span> : <>{run.text}</>;
};

const Paragraph: React.FC<{ block: DocxParagraph; label: string | null; cwd: string; filePath: string }> = ({ block, label, cwd, filePath }) => {
  const runs = block.runs.map((run, index) => <Run key={index} run={run} cwd={cwd} filePath={filePath} />);
  const style: React.CSSProperties = block.align ? { textAlign: block.align } : {};
  if (block.list) {
    return (
      <p className="docx-block docx-list-item" style={{ ...style, '--docx-indent': `${1.6 + block.list.level * 1.4}em` } as React.CSSProperties} data-docx-list={block.list.ordered ? 'ordered' : 'bullet'}>
        <span className="docx-marker" aria-hidden="true">{label}</span>{runs}
      </p>
    );
  }
  if (block.style === 'quote') return <blockquote className="docx-block docx-quote" style={style}>{runs}</blockquote>;
  if (block.style) {
    const Tag = HEADING_TAG[block.style];
    return <Tag className={`docx-block docx-${block.style}`} style={style}>{runs}</Tag>;
  }
  return <p className="docx-block" style={style}>{runs}</p>;
};

const Table: React.FC<{ block: DocxTable }> = ({ block }) => (
  <div className="docx-block docx-table-wrap">
    <table className="docx-table">
      <tbody>
        {block.rows.map((row, r) => (
          <tr key={r}>{row.map((cell, c) => <td key={c}>{cell}</td>)}</tr>
        ))}
      </tbody>
    </table>
    {block.truncated && <p className="docx-table-note">{t('表格较大，只显示前 300 行、50 列。')}</p>}
  </div>
);

/** Word 预览：按顺序显示标题、段落、列表、表格与图片，不还原分页、页眉页脚与精确版式 */
export const DocumentPreview: React.FC<Props> = ({ cwd, filePath, document }) => {
  const labels = useMemo(() => docxListLabels(document.blocks), [document.blocks]);
  if (document.error) return <ExternalOpenNotice cwd={cwd} filePath={filePath} message={document.error} />;
  const message = document.truncated
    ? t('文档较长，只显示前 {shown} 段的文字、表格和图片，不含分页、页眉页脚与精确版式。', { shown: document.blocks.length })
    : t('只显示文字、表格和图片，不含分页、页眉页脚与精确版式。');
  return (
    <div className="flex min-h-full flex-col" data-document-preview>
      <ExternalOpenNotice inline cwd={cwd} filePath={filePath} message={message} />
      {document.blocks.length === 0
        ? <p className="p-4 text-ui text-fg-subtle">{t('这个文档没有正文内容。')}</p>
        : (
          <article className="docx-page select-text">
            {document.blocks.map((block, index) => block.type === 'table'
              ? <Table key={index} block={block} />
              : <Paragraph key={index} block={block} label={labels[index]} cwd={cwd} filePath={filePath} />)}
          </article>
        )}
    </div>
  );
};

import { useDeferredValue, useMemo } from 'react';
import { WandSparkles, X } from 'lucide-react';
import { findTypographyIssues, type TypographyIssue, type TypographyRule } from '../../../shared/cjkTypography';
import { t } from '../i18n';

/** 列表最多显示的问题条数；修复不受这个限制 */
export const TYPOGRAPHY_LIST_LIMIT = 200;

const RULE_LABELS: Record<TypographyRule, () => string> = {
  'cjk-latin-space': () => t('中英文间距'),
  'fullwidth-punct': () => t('全角标点'),
  dash: () => t('破折号'),
  'space-around-fullwidth': () => t('标点旁空格'),
};

const CONTEXT_CHARS = 6;

/** 问题所在位置前后各取几个字，给出「原文片段 → 修改后片段」，让改动一眼看得出 */
function issueSnippet(lines: string[], issue: TypographyIssue): { before: string; after: string } {
  const text = (lines[issue.line - 1] ?? '').replace(/\r$/, '');
  const head = text.slice(Math.max(0, issue.column - CONTEXT_CHARS), issue.column);
  const tail = text.slice(issue.column + issue.length, issue.column + issue.length + CONTEXT_CHARS);
  return { before: head + issue.original + tail, after: head + issue.replacement + tail };
}

interface Props {
  content: string;
  /** 一键修复全部（由预览面板写入草稿并进入编辑状态，不直接保存） */
  onFixAll: () => void;
  /** 在编辑框里选中这处问题 */
  onJump: (issue: TypographyIssue) => void;
  onClose: () => void;
  disabled?: boolean;
}

/** 文件预览里的中文排版检查：列出中英文间距、全角标点、破折号与多余空格的问题，可逐条定位或一键修复 */
export function TypographyPanel({ content, onFixAll, onJump, onClose, disabled }: Props) {
  // 编辑时每次按键都会传入新内容；检查放到低优先级渲染里，打字先更新编辑框，连续输入时中间版本直接跳过
  const checked = useDeferredValue(content);
  const issues = useMemo(() => findTypographyIssues(checked, TYPOGRAPHY_LIST_LIMIT), [checked]);
  const lines = useMemo(() => (issues.length > 0 ? checked.split('\n') : []), [checked, issues.length]);
  const summary = issues.length === 0
    ? t('没有发现排版问题')
    : issues.length >= TYPOGRAPHY_LIST_LIMIT
      ? t('发现超过 {count} 处排版问题', { count: TYPOGRAPHY_LIST_LIMIT })
      : t('发现 {count} 处排版问题', { count: issues.length });

  return (
    <section className="typography-panel" aria-label={t('中文排版检查')} data-typography-panel>
      <div className="typography-panel-head">
        <span role="status" className="min-w-0 flex-1 truncate" data-typography-summary>{summary}</span>
        {issues.length > 0 && (
          <button type="button" className="btn-primary h-6 px-2 text-2xs" disabled={disabled} onClick={onFixAll}
            title={t('修复后进入编辑状态，确认无误再保存')} data-typography-fix-all>
            <WandSparkles size={12} aria-hidden="true" />
            {t('全部修复')}
          </button>
        )}
        <button type="button" className="icon-btn h-6 w-6" onClick={onClose} aria-label={t('关闭排版检查')} title={t('关闭排版检查')}>
          <X size={13} />
        </button>
      </div>
      {issues.length > 0 && (
        <div className="typography-panel-list" role="list">
          {issues.map((issue, index) => {
            const snippet = issueSnippet(lines, issue);
            return (
            <button key={index} type="button" role="listitem" className="typography-issue" disabled={disabled}
              onClick={() => onJump(issue)} data-typography-issue={issue.rule}>
              <span className="typography-issue-line">{t('第 {line} 行', { line: issue.line })}</span>
              <span className="typography-issue-rule">{RULE_LABELS[issue.rule]()}</span>
              <span className="typography-issue-change">
                <code>{snippet.before}</code> → <code>{snippet.after}</code>
              </span>
            </button>
            );
          })}
        </div>
      )}
    </section>
  );
}

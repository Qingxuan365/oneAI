import { useMemo, useState } from 'react';
import { MAX_COMPARISON_BYTES } from '../../../shared/writingCompare';
import { useWritingBaseline } from '../hooks/useWritingBaseline';
import { dateLocale, t } from '../i18n';
import { diffWriting } from '../textDiff';

interface Props {
  cwd: string;
  filePath: string;
  content: string;
  size: number;
  revision: number;
}

export function WritingCompare({ cwd, filePath, content, size, revision }: Props) {
  const [gitOnly, setGitOnly] = useState(false);
  const baseline = useWritingBaseline(cwd, filePath, revision, gitOnly);
  const oversized = size > MAX_COMPARISON_BYTES || content.includes('\ufffd');
  const changes = useMemo(() => baseline && !oversized ? diffWriting(baseline.text, content) : [], [baseline, oversized, content]);
  return <section data-writing-compare data-writing-source={baseline?.source} className="min-w-0 p-3 text-ui">
    <div className="mb-3 flex flex-wrap items-center gap-3 border-b border-line/70 pb-2 text-2xs">
      <label className="flex items-center gap-2 text-fg-muted">
        {t('对比基准')}
        <select className="input w-auto px-2 py-1" value={gitOnly ? 'git' : 'auto'} onChange={(event) => setGitOnly(event.target.value === 'git')}>
          <option value="auto">{t('优先使用批注快照')}</option>
          <option value="git">Git HEAD</option>
        </select>
      </label>
      {baseline?.source === 'snapshot' && baseline.savedAt !== undefined && <time dateTime={new Date(baseline.savedAt).toISOString()} className="text-fg-muted">
        {t('改前快照')} · {new Intl.DateTimeFormat(dateLocale(), { dateStyle: 'short', timeStyle: 'short' }).format(baseline.savedAt)}
      </time>}
      {baseline?.source === 'git' && <span className="text-fg-muted">Git HEAD</span>}
      {changes.some((change) => change.kind !== 'equal') && <span className="flex gap-2">
        <span className="rounded bg-success/15 px-1 text-success">{t('新增文字')}</span>
        <span className="rounded bg-danger/15 px-1 text-danger line-through">{t('删除文字')}</span>
      </span>}
    </div>
    {oversized ? <p role="status" className="text-fg-muted">{t('逐字对比仅支持不超过 256 KB 的 UTF-8 Markdown。')}</p>
      : baseline === undefined ? <p role="status">{t('读取中…')}</p>
      : baseline === null ? <p role="status" className="text-fg-muted">{gitOnly ? t('Git HEAD 中没有可对比的版本。') : t('没有可用的对比基准。发送批注后会生成改前快照。')}</p>
      : <>
        {!changes.some((change) => change.kind !== 'equal') && <p role="status" className="mb-3 text-fg-muted">{t('稿件内容没有变化。')}</p>}
        <div className="whitespace-pre-wrap break-words leading-relaxed text-fg">
          {changes.map(({ kind, text }, index) => kind === 'added'
            ? <ins key={index} data-writing-diff="added" className="rounded-sm bg-success/15 text-success no-underline">{text}</ins>
            : kind === 'removed'
              ? <del key={index} data-writing-diff="removed" className="rounded-sm bg-danger/15 text-danger">{text}</del>
              : <span key={index}>{text}</span>)}
        </div>
      </>}
  </section>;
}

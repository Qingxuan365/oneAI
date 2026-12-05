import { useEffect, useMemo, useRef, type MouseEvent } from 'react';
import { Captions } from 'lucide-react';
import type { SubtitleCue } from '../subtitles';
import { formatMediaTime } from '../previewSelection';
import { t } from '../i18n';

interface Props {
  name: string;
  cues: SubtitleCue[];
  activeIndex: number;
  onSeek: (seconds: number) => void;
  onEdit?: () => void;
}

/**
 * 视频下方的字幕列表：当前字幕高亮并保持在列表可见范围内，点击跳到该句开始时间。
 * 长字幕（电影可达数千条）播放时每句都会切换高亮：行只在 cues 变化时渲染一次，
 * 切换时直接改前后两行的 aria-current，不让 React 重新协调整张列表；屏幕外的行用 content-visibility 跳过布局。
 */
export function SubtitleCueList({ name, cues, activeIndex, onSeek, onEdit }: Props) {
  const listRef = useRef<HTMLDivElement>(null);
  const onSeekRef = useRef(onSeek);
  onSeekRef.current = onSeek;
  const activeRowRef = useRef<HTMLElement | null>(null);

  // aria-current 不由 React 管理，切换时只动两个节点
  const rows = useMemo(() => cues.map((cue, index) => (
    <button key={index} type="button" role="listitem" data-cue-index={index} className="subtitle-cue">
      <span className="subtitle-cue-time">{formatMediaTime(cue.start)}</span>
      <span className="subtitle-cue-text">{cue.text}</span>
    </button>
  )), [cues]);

  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    activeRowRef.current?.removeAttribute('aria-current');
    const row = list.children[activeIndex] as HTMLElement | undefined;
    activeRowRef.current = row ?? null;
    if (!row) return;
    row.setAttribute('aria-current', 'true');
    // 只滚动列表自身，不用 scrollIntoView，避免带动外层预览面板跳动
    const top = row.offsetTop - list.offsetTop;
    if (top < list.scrollTop || top + row.offsetHeight > list.scrollTop + list.clientHeight) {
      list.scrollTop = Math.max(0, top - list.clientHeight / 3);
    }
  }, [activeIndex, rows]);

  const onClick = (event: MouseEvent<HTMLDivElement>) => {
    const row = (event.target as HTMLElement).closest<HTMLElement>('[data-cue-index]');
    const cue = row ? cues[Number(row.dataset.cueIndex)] : undefined;
    if (cue) onSeekRef.current(cue.start);
  };

  return (
    <section className="subtitle-cues" aria-label={t('字幕')} data-subtitle-cues>
      <div className="subtitle-cues-head">
        <Captions size={13} aria-hidden="true" />
        <span className="min-w-0 truncate" title={name}>{name}</span>
        <span className="shrink-0 tabular-nums">{t('{count} 条', { count: cues.length })}</span>
        {onEdit && <button type="button" className="btn-ghost ml-auto shrink-0 px-2 py-1" data-subtitle-edit onClick={onEdit}>{t('编辑字幕')}</button>}
      </div>
      <div ref={listRef} className="subtitle-cues-list" role="list" onClick={onClick}>
        {rows}
      </div>
    </section>
  );
}

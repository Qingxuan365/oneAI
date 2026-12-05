import { useDeferredValue, useMemo, useRef, useState } from 'react';
import { MapPin, Search, X } from 'lucide-react';
import { t } from '../../i18n';
import { filterGuide, GUIDE_CHAPTERS } from '../../guideContent';

/** 设置 → 说明：按章节介绍全部功能，可搜索、点章节标签跳转；只显示当前界面语言 */
export function GuideTab() {
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const rootRef = useRef<HTMLDivElement>(null);
  const chapters = useMemo(() => filterGuide(GUIDE_CHAPTERS, deferredQuery, t), [deferredQuery]);
  const total = useMemo(() => chapters.reduce((sum, chapter) => sum + chapter.items.length, 0), [chapters]);

  const jumpTo = (id: string) => {
    rootRef.current?.querySelector<HTMLElement>(`[data-guide-chapter="${id}"]`)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  };

  return (
    <div ref={rootRef} data-guide className="space-y-4">
      <div className="space-y-2.5">
        <p className="text-2xs leading-relaxed text-fg-subtle">{t('这里按模块介绍 OneAI 的全部功能，以及每项功能在哪里打开。')}</p>
        <label className="relative block">
          <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-fg-faint" aria-hidden="true" />
          <input
            data-guide-search
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('搜索功能，例如：账号、截图、字幕')}
            aria-label={t('搜索功能')}
            className="input w-full pl-8 pr-8"
          />
          {query && (
            <button type="button" onClick={() => setQuery('')} className="icon-btn absolute right-1 top-1/2 h-6 w-6 -translate-y-1/2" aria-label={t('清除搜索')}>
              <X size={13} />
            </button>
          )}
        </label>
        {!deferredQuery.trim() && (
          <div data-guide-chips className="flex flex-wrap gap-1.5">
            {chapters.map(({ id, title, icon: Icon }) => (
              <button key={id} type="button" onClick={() => jumpTo(id)} className="guide-chip">
                <Icon size={12} className="shrink-0 text-accent" aria-hidden="true" />
                {t(title)}
              </button>
            ))}
          </div>
        )}
        {deferredQuery.trim() && <p data-guide-count className="text-2xs text-fg-faint">{t('找到 {n} 项功能', { n: total })}</p>}
      </div>

      {chapters.length === 0 && <p className="py-8 text-center text-ui text-fg-faint">{t('没有找到相关功能，换个关键词试试')}</p>}

      {chapters.map(({ id, title, icon: Icon, items }) => (
        <section key={id} data-guide-chapter={id} className="scroll-mt-2">
          <h3 className="mb-2 flex items-center gap-2 text-ui font-semibold text-fg">
            <span className="folder-card-icon !h-6 !w-6" aria-hidden="true"><Icon size={13} /></span>
            {t(title)}
          </h3>
          <ul className="space-y-1.5">
            {items.map((item) => (
              <li key={item.title} data-guide-item className="guide-item">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <span className="text-ui font-medium text-fg">{t(item.title)}</span>
                  {item.where && (
                    <span className="flex min-w-0 items-center gap-1 rounded-full bg-muted px-2 py-px text-footnote text-fg-subtle">
                      <MapPin size={10} className="shrink-0" aria-hidden="true" />
                      {t(item.where)}
                    </span>
                  )}
                </div>
                <p className="mt-1 text-2xs leading-relaxed text-fg-muted">{t(item.desc)}</p>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

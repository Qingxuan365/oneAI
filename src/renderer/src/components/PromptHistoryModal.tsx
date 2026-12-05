import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, CornerDownLeft, MessageSquareText, RotateCw, Search } from 'lucide-react';
import { BrandIcon } from './BrandIcon';
import { Modal } from './Modal';
import type { TaskPrompt, TaskPromptsResult } from '../types';
import { formatAgo } from '../taskSummary';
import { dayGroup, formatTime, highlight } from './historyText';
import { t } from '../i18n';

interface PromptHistoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  taskTitle: string;
  icon: string;
  /** Kimi Code 本机只保存最后一条提示词 */
  lastOnly: boolean;
  loading: boolean;
  result: TaskPromptsResult | null;
  onReload: () => void;
  /** 终端存活时提供：把提示词填入该任务的输入框（不回车）；否则点击改为复制 */
  onInsert?: (text: string) => void;
}

/** 任务右键「提示词历史」：与历史会话同款的弹窗，按时间倒序列出任务会话里发过的提示词 */
export const PromptHistoryModal: React.FC<PromptHistoryModalProps> = ({ isOpen, onClose, taskTitle, icon, lastOnly, loading, result, onReload, onInsert }) => {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(-1);
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const [copyError, setCopyError] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => { if (isOpen) { setQuery(''); setCopyError(false); } }, [isOpen]);

  // 最新的排在最前；保留原序号用于复制反馈
  const prompts = useMemo(() => (result?.prompts ?? []).map((prompt, index) => ({ prompt, index })).reverse(), [result]);
  const keywords = useMemo(() => query.trim().toLowerCase().split(/\s+/).filter(Boolean), [query]);
  const visible = useMemo(
    () => (keywords.length === 0 ? prompts : prompts.filter(({ prompt }) => keywords.every((word) => prompt.text.toLowerCase().includes(word)))),
    [prompts, keywords],
  );
  useEffect(() => { setActiveIndex(-1); }, [query, result]);
  useEffect(() => {
    if (activeIndex < 0) return;
    listRef.current?.querySelector(`[data-prompt-index="${activeIndex}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex]);

  const copy = async (prompt: TaskPrompt, index: number) => {
    try {
      await navigator.clipboard.writeText(prompt.text);
      setCopyError(false);
      setCopiedIndex(index);
      window.setTimeout(() => setCopiedIndex((current) => (current === index ? null : current)), 1500);
    } catch {
      setCopyError(true);
    }
  };
  const choose = (prompt: TaskPrompt, index: number) => {
    if (onInsert) onInsert(prompt.text);
    else void copy(prompt, index);
  };

  const onSearchKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (visible.length === 0) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActiveIndex((index) => (index < 0 ? (step > 0 ? 0 : visible.length - 1) : (index + step + visible.length) % visible.length));
    } else if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
      event.preventDefault();
      const item = visible[activeIndex >= 0 ? activeIndex : 0];
      choose(item.prompt, item.index);
    }
  };

  const errorText = result?.error === 'read-failed' ? t('读取提示词失败') : copyError ? t('复制失败') : '';
  const emptyText = result?.error === 'no-session'
    ? t('还没有找到这个任务的会话记录')
    : prompts.length === 0 ? t('这个任务还没有发过提示词') : t('没有符合条件的提示词');

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      titleId="prompt-history-title"
      title={t('提示词历史 · {title}', { title: taskTitle })}
      icon={<MessageSquareText size={16} className="text-accent" />}
      widthClass="max-w-3xl"
      panelClassName="hud-surface h-[min(800px,85vh)]"
      bare
    >
      <div className="history-head space-y-2.5 border-b border-line/70 px-4 py-3">
        <label className="history-search flex min-w-0 items-center gap-2 rounded-lg border border-line-strong bg-canvas/80 py-1.5 pl-3 pr-1.5 text-fg-subtle">
          <Search size={14} className="shrink-0" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onSearchKeyDown}
            placeholder={t('搜索提示词')}
            aria-controls="prompt-history-list"
            className="min-w-0 flex-1 bg-transparent text-ui text-fg !outline-none placeholder:text-fg-faint select-text"
          />
          {!loading && <span className="shrink-0 font-mono text-2xs tabular-nums text-fg-faint">{t('{n} 条', { n: visible.length })}</span>}
          <button type="button" onClick={onReload} disabled={loading} aria-label={t('刷新')} title={t('刷新')} className="icon-btn h-6 w-6">
            <RotateCw size={12} className={loading ? 'animate-spin' : undefined} />
          </button>
        </label>
        <div className="flex items-center justify-between gap-2 text-2xs text-fg-faint">
          {visible.length > 0 ? (
            <span className="hidden items-center gap-1 sm:inline-flex">
              <kbd className="home-kbd">↑</kbd><kbd className="home-kbd">↓</kbd>{t('选择')}
              <kbd className="home-kbd ml-1.5"><CornerDownLeft size={10} /></kbd>{onInsert ? t('填入终端') : t('复制')}
            </span>
          ) : <span />}
          <span className="truncate">
            {lastOnly
              ? t('Kimi Code 本机只保存最后一条提示词')
              : result?.truncated ? t('会话较长，只显示最近的部分') : onInsert ? t('点击填入终端输入框，不会自动发送') : t('终端未运行，点击复制提示词')}
          </span>
        </div>
        {errorText && <p role="alert" className="rounded-md border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger">{errorText}</p>}
      </div>

      <div ref={listRef} id="prompt-history-list" className="min-h-[12rem] flex-1 overflow-y-auto px-2 pb-3 pt-1">
        {loading && !result && <p className="p-8 text-center text-sm text-fg-subtle">{t('正在读取…')}</p>}
        {result && result.error !== 'read-failed' && visible.length === 0 && (
          <p className="p-8 text-center text-sm text-fg-subtle">{emptyText}</p>
        )}
        {visible.map(({ prompt, index }, position) => {
          const group = prompt.at ? dayGroup(prompt.at) : null;
          const prevAt = position > 0 ? visible[position - 1].prompt.at : undefined;
          const showGroup = group !== null && (position === 0 || !prevAt || dayGroup(prevAt) !== group);
          const isActive = position === activeIndex;
          return (
            <React.Fragment key={index}>
              {showGroup && (
                <div className="home-section-head px-2 pb-1.5 pt-3.5">
                  <span className="home-section-label">{t(group!)}</span>
                  <span className="home-rule" aria-hidden="true" />
                </div>
              )}
              <div
                className={`hud-item history-row group/row flex items-start gap-1 rounded-lg ${isActive ? 'history-row-active' : ''}`}
                data-prompt-index={position}
                data-hud-active={isActive ? 'true' : undefined}
                onMouseEnter={() => setActiveIndex(-1)}
              >
                <button
                  type="button"
                  onClick={() => choose(prompt, index)}
                  title={onInsert ? t('填入终端') : t('复制')}
                  className="flex min-w-0 flex-1 items-start gap-3 rounded-lg px-2.5 py-2 text-left"
                >
                  <span className="home-icon-tile mt-0.5"><BrandIcon icon={icon} size={16} /></span>
                  <span className="line-clamp-3 min-w-0 flex-1 whitespace-pre-wrap break-words text-ui text-fg">{highlight(prompt.text, keywords)}</span>
                  {prompt.at && (
                    <span className="shrink-0 pt-0.5 font-mono text-2xs tabular-nums text-fg-faint" title={formatTime(prompt.at)}>{formatAgo(prompt.at)}</span>
                  )}
                </button>
                <span className="mr-1.5 mt-1.5 flex shrink-0 items-center opacity-0 transition-opacity focus-within:opacity-100 group-hover/row:opacity-100">
                  <button
                    type="button"
                    onClick={() => void copy(prompt, index)}
                    aria-label={t('复制提示词')}
                    title={copiedIndex === index ? t('已复制') : t('复制提示词')}
                    className="icon-btn"
                  >
                    {copiedIndex === index ? <Check size={14} className="text-success" /> : <Copy size={14} />}
                  </button>
                </span>
              </div>
            </React.Fragment>
          );
        })}
      </div>
    </Modal>
  );
};

import React, { useEffect, useRef, useState } from 'react';
import { t } from '../i18n';
import type { TerminalInstance } from '../terminalSession';

const SEARCH_DECORATIONS = {
  matchBackground: '#b58900',
  matchOverviewRuler: '#b58900',
  activeMatchBackground: '#e8590c',
  activeMatchColorOverviewRuler: '#e8590c',
};

/**
 * 终端关键字搜索：搜索栏跨任务共用，切换任务时清掉旧终端的高亮并在新终端重新搜索；
 * 带高亮与匹配计数，正则输入到一半不合法时只提示不抛错。
 */
export function useTerminalSearch(instancesRef: React.MutableRefObject<Map<string, TerminalInstance>>, activeTaskId: string | null) {
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [matchCase, setMatchCase] = useState(false);
  const [useRegex, setUseRegex] = useState(false);
  const [searchResult, setSearchResult] = useState<{ index: number; count: number } | null>(null);
  const [searchInvalid, setSearchInvalid] = useState(false);

  // 搜索栏跨任务共用：切换任务时清掉旧终端的高亮，并在新终端重新搜索当前关键字
  const prevSearchTaskRef = useRef<string | null>(activeTaskId);
  useEffect(() => {
    const prev = prevSearchTaskRef.current;
    prevSearchTaskRef.current = activeTaskId;
    if (prev === activeTaskId) return;
    if (prev) instancesRef.current.get(prev)?.searchAddon.clearDecorations();
    setSearchResult(null);
    setSearchInvalid(false);
    if (isSearchOpen && searchQuery.trim() && activeTaskId) {
      runSearch('next', searchQuery, matchCase, useRegex, false, activeTaskId);
    }
  }, [activeTaskId]);

  const getActiveSearchAddon = () => {
    if (!activeTaskId) return null;
    return instancesRef.current.get(activeTaskId)?.searchAddon || null;
  };

  // 统一执行搜索：带高亮与匹配计数；正则输入到一半不合法时不抛错，只提示。
  const runSearch = (
    direction: 'next' | 'previous',
    query: string,
    caseSensitive: boolean,
    regex: boolean,
    incremental: boolean,
    taskId: string | null = activeTaskId,
  ) => {
    const searchAddon = taskId ? instancesRef.current.get(taskId)?.searchAddon : null;
    if (!searchAddon) return;
    if (!query.trim()) {
      searchAddon.clearDecorations();
      setSearchResult(null);
      setSearchInvalid(false);
      return;
    }
    try {
      const options = { caseSensitive, regex, incremental, decorations: SEARCH_DECORATIONS };
      const found = direction === 'next' ? searchAddon.findNext(query, options) : searchAddon.findPrevious(query, options);
      setSearchInvalid(false);
      if (!found) setSearchResult({ index: -1, count: 0 });
    } catch {
      searchAddon.clearDecorations();
      setSearchInvalid(true);
      setSearchResult(null);
    }
  };

  const searchResultText = searchInvalid
    ? t('正则无效')
    : searchResult
      ? searchResult.count === 0 ? t('无结果') : searchResult.index >= 0 ? `${searchResult.index + 1}/${searchResult.count}` : `${searchResult.count}+`
      : '';

  const handleSearchChange = (query: string) => {
    setSearchQuery(query);
    runSearch('next', query, matchCase, useRegex, true);
  };

  const handleToggleMatchCase = () => {
    const next = !matchCase;
    setMatchCase(next);
    runSearch('next', searchQuery, next, useRegex, true);
  };

  const handleToggleRegex = () => {
    const next = !useRegex;
    setUseRegex(next);
    runSearch('next', searchQuery, matchCase, next, true);
  };

  const handleFindNext = () => runSearch('next', searchQuery, matchCase, useRegex, false);

  const handleFindPrevious = () => runSearch('previous', searchQuery, matchCase, useRegex, false);

  const handleCloseSearch = () => {
    const searchAddon = getActiveSearchAddon();
    searchAddon?.clearDecorations();
    setIsSearchOpen(false);
    setSearchResult(null);
    setSearchInvalid(false);
    if (activeTaskId) {
      const term = instancesRef.current.get(activeTaskId)?.term;
      // 搜索用选区标记当前匹配；不清掉的话，之后第一次 Ctrl+C 会被当成复制而吞掉中断信号
      term?.clearSelection();
      term?.focus();
    }
  };

  return {
    isSearchOpen, setIsSearchOpen, searchQuery, matchCase, useRegex, setSearchResult, searchResultText,
    handleSearchChange, handleToggleMatchCase, handleToggleRegex, handleFindNext, handleFindPrevious, handleCloseSearch,
  };
}

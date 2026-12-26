import { createPortal } from 'react-dom';
import { SelectionRewrite } from './SelectionRewrite';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Captions, CaseSensitive, ChevronDown, ChevronUp, Columns2, FolderTree, GitCompareArrows, Pencil, RefreshCw, Save, Search, SendHorizontal, SpellCheck, X } from 'lucide-react';
import { FilePreviewChangeHunk, FilePreviewResult } from '../types';
import { MAX_PREVIEW_EDIT_BYTES } from '../../../shared/types';
import { ConfirmDialog } from './ConfirmDialog';
import { PreviewMinimap } from './PreviewMinimap';
import { MediaPreview } from './MediaPreview';
import { ArchivePreview } from './ArchivePreview';
import { PreviewErrorBoundary } from './PreviewErrorBoundary';
import { MarkdownPreview } from './MarkdownPreview';
import { getPreviewColors } from '../previewColors';
import { DataTable } from './DataTable';
import { DeckPreview, SheetPreview } from './OfficePreview';
import { DocumentPreview } from './DocumentPreview';
import { ExternalOpenNotice } from './ExternalOpenNotice';
import { renderKindOf, renderModeLabels } from '../previewViewMode';
import { delimiterOf, parseDelimited, MAX_TABLE_COLS, MAX_TABLE_ROWS } from '../delimitedText';
import { t } from '../i18n';
import { highlightPreview } from '../previewHighlight';
import { supportsDefinitionJump } from '../../../shared/definition';
import { computeMarkdownStats } from '../../../shared/markdownStats';
import { usePreviewDefinitionJump } from '../hooks/usePreviewDefinitionJump';
import { usePreviewSelectionSend } from '../hooks/usePreviewSelectionSend';
import { relativeToCwd, type TerminalPrompt } from '../previewSelection';
import { fixTypography, type TypographyIssue } from '../../../shared/cjkTypography';
import { TypographyPanel } from './TypographyPanel';
import { AnnotationPanel, type ReviewTargets } from './AnnotationPanel';
import { WritingCompare } from './WritingCompare';
import { MAX_ANNOTATION_QUOTE } from '../../../shared/annotations';
import type { ProjectWorkflow } from '../../../shared/workflows';
import { isEditableSubtitle, MAX_SUBTITLE_EDIT_BYTES } from '../../../shared/subtitleEdits';
import { SideBySideEditor } from './SideBySideEditor';
import { PreviewSourceEditor } from './PreviewSourceEditor';
import { applyEditorText } from '../previewEditorText';
import { Modal } from './Modal';
import { SubtitleEditor } from './SubtitleEditor';
import { WritingExportActions } from './WritingExportActions';

interface PreviewToken {
  text: string;
  className?: string;
}

export interface PreviewGitGuard {
  cwd: string;
  dirty: boolean;
  prepare: (deleting?: boolean) => Promise<boolean>;
  close: () => void;
}

interface FilePreviewPanelProps {
  gitGuardRef?: React.Ref<PreviewGitGuard>;
  embedded?: boolean;
  onDirtyChange?: (dirty: boolean) => void;
  onFileSaved?: () => void;
  cwd: string;
  filePath: string;
  /** 从终端点击 `文件:行号` 时定位并高亮的行（从 1 开始） */
  line?: number;
  /** Ctrl+单击跳到别的文件里的定义时打开该文件（行号从 1 开始）；不提供时只在当前文件内跳转 */
  onNavigate?: (path: string, line?: number) => void;
  /** 每次从终端点击都会变化，用来重新读取同一个文件 */
  openedAt?: number;
  /** 是否在右侧显示代码缩略图，由「设置 → 终端 → 文件预览」控制，默认显示 */
  minimap?: boolean;
  previewBackgroundColor?: string;
  width: number;
  onResize: (width: number) => void;
  onResetWidth?: () => void;
  onClose: () => void;
  /** 把选中内容或视频时间点发给任务终端，返回是否已发送；不提供时不显示发送按钮 */
  onSendPrompt?: (prompt: TerminalPrompt) => boolean | Promise<boolean>;
  /** 点击预览标题文件名时在项目目录树中定位到该文件 */
  onRevealInTree?: (cwd: string, filePath: string, line?: number) => void;
  /** 同步当前预览文件的未保存草稿状态给外层上下文 */
  onActiveContentChange?: (info: { cwd: string; path: string; dirty: boolean; unsavedContent?: string }) => void;
  workflow?: ProjectWorkflow;
  reviewTargets?: ReviewTargets;
  /** 传入当前语言，使 React.memo 在切换语言时同步重绘 */
  language?: string;
}

export interface PreviewSearchMatch {
  /** 0-based 行索引 */
  line: number;
  start: number;
  end: number;
  /** 0-based 全局匹配序号 */
  index: number;
}

const MIN_WIDTH = 280;
const MIN_TERMINAL_WIDTH = 320;
const LARGE_PREVIEW_LINES = 400;
const MAX_SEARCH_MATCHES = 5000;
/** 行数超过这个值且没有语法高亮时按块渲染，每块 PREVIEW_CHUNK_LINES 行 */
const PREVIEW_CHUNK_MIN_LINES = 5000;
const PREVIEW_CHUNK_LINES = 1000;
const LARGE_LINE_STYLE: React.CSSProperties = { contentVisibility: 'auto', containIntrinsicSize: 'auto 20px' };

/** 在按行拆分的文本中查找所有非重叠关键词匹配，返回平铺列表与按行索引。 */
export function findPreviewMatches(
  lines: string[],
  query: string,
  matchCase: boolean,
): { matches: PreviewSearchMatch[]; byLine: Map<number, PreviewSearchMatch[]> } {
  const matches: PreviewSearchMatch[] = [];
  const byLine = new Map<number, PreviewSearchMatch[]>();
  if (!query) return { matches, byLine };
  const needle = matchCase ? query : query.toLowerCase();
  const needleLen = needle.length;
  if (needleLen === 0) return { matches, byLine };

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    const raw = lines[lineIdx];
    const haystack = matchCase ? raw : raw.toLowerCase();
    let from = 0;
    while (from <= haystack.length - needleLen) {
      const pos = haystack.indexOf(needle, from);
      if (pos === -1) break;
      const item: PreviewSearchMatch = { line: lineIdx, start: pos, end: pos + needleLen, index: matches.length };
      matches.push(item);
      const list = byLine.get(lineIdx);
      if (list) list.push(item);
      else byLine.set(lineIdx, [item]);
      if (matches.length >= MAX_SEARCH_MATCHES) return { matches, byLine };
      from = pos + needleLen;
    }
  }
  return { matches, byLine };
}

function renderTextSegments(
  text: string,
  baseOffset: number,
  lineMatches: PreviewSearchMatch[],
  activeMatchIndex: number,
  tokenClassName?: string,
  keyPrefix = 't',
): React.ReactNode {
  const endOffset = baseOffset + text.length;
  const parts: React.ReactNode[] = [];
  let cursor = baseOffset;
  let segIndex = 0;

  for (const m of lineMatches) {
    if (m.end <= cursor) continue;
    if (m.start >= endOffset) break;
    const overlapStart = Math.max(cursor, m.start);
    const overlapEnd = Math.min(endOffset, m.end);
    if (overlapStart > cursor) {
      const slice = text.slice(cursor - baseOffset, overlapStart - baseOffset);
      parts.push(tokenClassName ? <span key={`${keyPrefix}-${segIndex++}`} className={tokenClassName}>{slice}</span> : slice);
    }
    const hitSlice = text.slice(overlapStart - baseOffset, overlapEnd - baseOffset);
    const isActive = m.index === activeMatchIndex;
    parts.push(
      <mark
        key={`${keyPrefix}-m-${segIndex++}`}
        data-preview-search-match
        data-preview-search-active={isActive ? 'true' : undefined}
        className={`rounded-sm ${isActive ? 'bg-warning/65 text-fg ring-1 ring-warning' : 'bg-warning/25 text-fg'} ${tokenClassName ?? ''}`.trim()}
      >
        {hitSlice}
      </mark>,
    );
    cursor = overlapEnd;
  }

  if (cursor < endOffset) {
    const tail = text.slice(cursor - baseOffset);
    parts.push(tokenClassName ? <span key={`${keyPrefix}-${segIndex++}`} className={tokenClassName}>{tail}</span> : tail);
  }
  return parts;
}

function renderPreviewLine(
  text: string,
  tokens: PreviewToken[] | undefined,
  lineMatches: PreviewSearchMatch[] | undefined,
  activeMatchIndex: number,
): React.ReactNode {
  if (!lineMatches || lineMatches.length === 0) {
    return tokens?.length
      ? tokens.map((token, i) => (token.className ? <span key={i} className={token.className}>{token.text}</span> : token.text))
      : text || ' ';
  }
  if (tokens?.length) {
    let offset = 0;
    return tokens.map((token, i) => {
      const node = renderTextSegments(token.text, offset, lineMatches, activeMatchIndex, token.className, `tk${i}`);
      offset += token.text.length;
      return <React.Fragment key={i}>{node}</React.Fragment>;
    });
  }
  return renderTextSegments(text, 0, lineMatches, activeMatchIndex, undefined, 'p');
}

function formatSize(size?: number): string {
  if (size === undefined) return '';
  return size < 1024 ? `${size} B` : size < 1024 * 1024 ? `${(size / 1024).toFixed(1)} KB` : `${(size / 1024 / 1024).toFixed(1)} MB`;
}

/** 文件预览与文本源码编辑；保存校验由主进程执行。 */
export const FilePreviewPanel: React.FC<FilePreviewPanelProps> = React.memo(({ gitGuardRef, cwd, filePath, line: requestedLine, onNavigate, openedAt, minimap = true, previewBackgroundColor = '', width, onResize, onResetWidth, onClose, embedded = false, onDirtyChange, onFileSaved, onSendPrompt, onRevealInTree, onActiveContentChange, workflow, reviewTargets }) => {
  const previewColors = useMemo(() => getPreviewColors(previewBackgroundColor), [previewBackgroundColor]);
  const [editing, setEditing] = useState(false);
  const [focusWriting, setFocusWriting] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, { content: string; original: string }>>({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [saveConflict, setSaveConflict] = useState(false);
  const [conflictReview, setConflictReview] = useState<{ disk: string; merged: string } | null>(null);
  const [readingConflict, setReadingConflict] = useState(false);
  const [pending, setPending] = useState<(() => void) | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  // HTML / Markdown / CSV 默认显示渲染效果，可切回源码；切到源码时页面 iframe 整个销毁，不在后台跑脚本
  const [viewMode, setViewMode] = useState<'rendered' | 'source'>('rendered');
  const [searchQuery, setSearchQuery] = useState('');
  const [matchCase, setMatchCase] = useState(false);
  const [activeMatchIndex, setActiveMatchIndex] = useState(0);
  const [activeChangeIndex, setActiveChangeIndex] = useState(0);
  const [changeJumpSeq, setChangeJumpSeq] = useState(0);
  const [searchJumpSeq, setSearchJumpSeq] = useState(0);
  const [typographyOpen, setTypographyOpen] = useState(false);
  const [pendingIssue, setPendingIssue] = useState<TypographyIssue | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const draftKey = JSON.stringify([cwd, filePath]);
  const [comparedKey, setComparedKey] = useState<string | null>(null);
  const [splitKey, setSplitKey] = useState<string | null>(null);
  const [subtitleKey, setSubtitleKey] = useState<string | null>(null);
  const [reviewJump, setReviewJump] = useState<{ key: string; line: number; openedAt?: number }>();
  const line = reviewJump?.key === draftKey && reviewJump.openedAt === openedAt ? reviewJump.line : requestedLine;
  const draft = drafts[draftKey];
  const dirty = Object.values(drafts).some((item) => item.content !== item.original);
  useLayoutEffect(() => { onDirtyChange?.(dirty || saving); }, [dirty, saving, onDirtyChange]);
  const guarded = (action: () => void) => { if (saving) return; if (dirty) setPending(() => action); else action(); };
  const discard = () => {
    setDrafts({}); setEditing(false); setSaveError(''); setSaveConflict(false); setConflictReview(null);
  };
  const save = async () => {
    if (!draft || saving || conflictReview || readingConflict || draft.content === draft.original) return;
    setSaving(true); setSaveError(''); setSaveConflict(false);
    try {
      const value = await window.electronAPI?.savePreviewFile?.(cwd, filePath, draft.content, draft.original);
      if (!value?.ok) {
        setSaveError(value?.message || t('保存失败'));
        setSaveConflict(Boolean(value?.conflict));
        return;
      }
      setDrafts((old) => ({ ...old, [draftKey]: { content: draft.content, original: draft.content } }));
      setResult((current) => current?.kind === 'text'
        ? { ...current, size: new TextEncoder().encode(draft.content).length, content: draft.content, changes: undefined }
        : current);
      onFileSaved?.();
      return true;
    } catch (error) { setSaveError(String(error)); } finally { setSaving(false); }
  };
  const [gitRequest, setGitRequest] = useState<{ deleting: boolean; resolve: (ok: boolean) => void } | null>(null);
  const waiting = useRef<((ok: boolean) => void) | null>(null);
  useLayoutEffect(() => () => { waiting.current?.(false); waiting.current = null; }, []);
  React.useImperativeHandle(gitGuardRef, () => ({
    cwd, dirty: dirty || saving,
    close: onClose,
    prepare: async (deleting = false) => {
      if (saving || pending || readingConflict || conflictReview || waiting.current) return false;
      if (!dirty) return true;
      return new Promise<boolean>(resolve => {
        waiting.current = resolve;
        setGitRequest({ deleting, resolve });
      });
    },
  }));
  const finishGit = (ok: boolean) => {
    if (!gitRequest || waiting.current !== gitRequest.resolve) return;
    waiting.current = null;
    setGitRequest(null);
    if (ok) { discard(); onClose(); }
    gitRequest.resolve(ok);
  };
  const asideRef = useRef<HTMLElement | null>(null);
  const [result, setResult] = useState<FilePreviewResult | null>(null);
  const [reloadCount, setReloadCount] = useState(0);
  const compareDisk = async () => {
    if (!draft || readingConflict) return;
    setReadingConflict(true);
    try {
      const disk = await window.electronAPI?.readPreviewFile?.(cwd, filePath, { gitChanges: false });
      if (disk?.kind !== 'text' || disk.readOnly || disk.size > MAX_PREVIEW_EDIT_BYTES) {
        setSaveError(t('无法读取可编辑的磁盘版本，当前草稿已保留。'));
        return;
      }
      setConflictReview({ disk: disk.content, merged: draft.content });
    } catch {
      setSaveError(t('无法读取可编辑的磁盘版本，当前草稿已保留。'));
    } finally { setReadingConflict(false); }
  };
  const targetLineRef = useRef<HTMLDivElement | null>(null);
  const activeChangeRef = useRef<HTMLDivElement | null>(null);
  const activeMatchLineRef = useRef<HTMLDivElement | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const textContent = useMemo(() => (result?.kind === 'text' ? result.content.replace(/\r\n?/g, '\n') : ''), [result]);
  const lines = useMemo(() => (result?.kind === 'text' ? textContent.split('\n') : []), [result, textContent]);
  const renderKind = renderKindOf(result, filePath);
  const showRendered = Boolean(renderKind) && viewMode === 'rendered' && !editing;
  const canCompare = workflow === 'writing' && result?.kind === 'text' && renderKind === 'markdown' && !editing;
  const comparing = canCompare && comparedKey === draftKey;
  const markdownStats = useMemo(
    () => (renderKind === 'markdown' && result?.kind === 'text' ? computeMarkdownStats(draft?.content ?? result.content) : null),
    [renderKind, result, draft?.content],
  );
  // 渲染视图下不需要源码高亮，省掉大文件的分词开销
  const highlightedLines = useMemo(() => (result?.kind === 'text' && !showRendered && !editing ? highlightPreview(textContent, result.path || filePath) : null), [result, textContent, filePath, showRendered, editing]);
  // Ctrl+单击跳转到定义：只在逐行渲染的代码文件里提供
  const definitionJump = usePreviewDefinitionJump(
    scrollRef, lines, result?.path || filePath,
    result?.kind === 'text' && !showRendered && !editing && Boolean(highlightedLines) && supportsDefinitionJump(result.path || filePath),
    { cwd, onNavigate },
  );
  const selectionSend = usePreviewSelectionSend({
    scrollRef, textareaRef, cwd, filePath: result?.path || filePath, onSendPrompt,
    editingContent: editing && draft ? draft.content.replace(/\r\n?/g, '\n') : undefined,
    source: renderKind === 'markdown' && result?.kind === 'text' ? draft?.content ?? result.content : undefined,
  });
  const table = useMemo(
    () => (showRendered && renderKind === 'table' ? parseDelimited(textContent, delimiterOf(filePath, textContent)) : null),
    [showRendered, renderKind, textContent, filePath],
  );
  const changes = useMemo<FilePreviewChangeHunk[]>(() => (result?.kind === 'text' && result.changes ? result.changes : []), [result]);

  const { addedLines, deletedBeforeLine } = useMemo(() => {
    const added = new Set<number>();
    const deleted = new Map<number, Array<{ hunkIndex: number; lines: string[] }>>();
    changes.forEach((hunk, hunkIndex) => {
      if (hunk.kind === 'change') {
        for (let ln = hunk.startLine; ln <= hunk.endLine; ln++) added.add(ln);
      }
      if (hunk.deletedLines && hunk.deletedLines.length > 0) {
        const beforeLine = hunk.insertBeforeLine ?? hunk.startLine;
        const list = deleted.get(beforeLine);
        if (list) list.push({ hunkIndex, lines: hunk.deletedLines });
        else deleted.set(beforeLine, [{ hunkIndex, lines: hunk.deletedLines }]);
      }
    });
    return { addedLines: added, deletedBeforeLine: deleted };
  }, [changes]);

  const editable = result?.kind === 'text' && result.size <= MAX_PREVIEW_EDIT_BYTES && !result.readOnly;
  const typographyAvailable = editable && /\.(md|markdown|txt)$/i.test(filePath);
  const writingMarkdown = workflow === 'writing' && renderKind === 'markdown' && result?.kind === 'text';
  const canSplit = writingMarkdown && editable;
  const splitEditing = canSplit && editing && splitKey === draftKey;
  const subtitleEditable = workflow === 'video' && result?.kind === 'text' && result.size <= MAX_SUBTITLE_EDIT_BYTES
    && isEditableSubtitle(filePath) && !result.content.includes('\ufffd');
  const searchableLines = useMemo(
    () => (editable && editing && draft ? draft.content.replace(/\r\n?/g, '\n').split('\n') : lines),
    [editable, editing, draft, lines],
  );
  const { matches: searchMatches, byLine: searchByLine } = useMemo(
    () => (searchOpen && result?.kind === 'text' ? findPreviewMatches(searchableLines, searchQuery, matchCase) : { matches: [], byLine: new Map<number, PreviewSearchMatch[]>() }),
    [searchOpen, result?.kind, searchableLines, searchQuery, matchCase],
  );
  const searchMatchLineSet = useMemo(() => new Set(searchByLine.keys()), [searchByLine]);
  const clampedMatchIndex = searchMatches.length > 0 ? Math.min(activeMatchIndex, searchMatches.length - 1) : 0;
  const activeMatch = searchMatches[clampedMatchIndex];
  const clampedChangeIndex = changes.length > 0 ? Math.min(activeChangeIndex, changes.length - 1) : 0;
  const activeChange = changes[clampedChangeIndex];
  const effectiveTargetLine = line ?? (changes.length > 0 ? changes[clampedChangeIndex]?.startLine : undefined);

  // 搜索词或大小写开关变化时回到第一个匹配
  useEffect(() => {
    setActiveMatchIndex(0);
    if (searchQuery) setSearchJumpSeq((seq) => seq + 1);
  }, [searchQuery, matchCase]);

  // 初始加载完成或目标行变化后，优先滚动到显式行号，否则自动锚定到第一处 Git 修改位置
  useEffect(() => {
    if (result?.kind !== 'text' || editing) return;
    if (line !== undefined) {
      targetLineRef.current?.scrollIntoView({ block: 'center' });
    } else if (changes.length > 0) {
      activeChangeRef.current?.scrollIntoView({ block: 'center' });
    }
  }, [result, line, editing, changes.length, showRendered, reviewJump]);

  // 点击「上一处 / 下一处修改」时主动滚动到对应修改块
  useEffect(() => {
    if (changeJumpSeq === 0 || result?.kind !== 'text' || editing) return;
    activeChangeRef.current?.scrollIntoView({ block: 'center' });
  }, [changeJumpSeq, clampedChangeIndex, result?.kind, editing]);

  // 搜索命中变化时滚动到当前匹配（编辑模式定位并选中 textarea 文本）
  useEffect(() => {
    if (!searchOpen || !activeMatch || result?.kind !== 'text') return;
    if (editable && editing && textareaRef.current) {
      let charOffset = 0;
      for (let i = 0; i < activeMatch.line; i++) charOffset += searchableLines[i].length + 1;
      const start = charOffset + activeMatch.start;
      const end = charOffset + activeMatch.end;
      textareaRef.current.setSelectionRange(start, end);
      return;
    }
    activeMatchLineRef.current?.scrollIntoView({ block: 'center' });
  }, [searchOpen, activeMatch, searchJumpSeq, editable, editing, result?.kind, searchableLines]);

  // 排版检查：始终针对当前草稿（没有草稿时是文件原文），修复与定位都在编辑框里完成，由用户确认后保存
  const typographyContent = result?.kind === 'text' ? draft?.content ?? result.content : '';
  const startDraft = () => {
    if (result?.kind !== 'text') return;
    if (!draft || draft.content === draft.original) setDrafts((old) => ({ ...old, [draftKey]: { content: result.content, original: result.content } }));
    setEditing(true);
  };
  const changeDraft = (value: string) => {
    setDrafts((old) => {
      const current = old[draftKey];
      if (!current) return old;
      const content = value === current.original.replace(/\r\n?/g, '\n') ? current.original : applyEditorText(current.content, value);
      return { ...old, [draftKey]: { ...current, content } };
    });
  };
  const applyTypographyFix = () => {
    if (result?.kind !== 'text' || saving) return;
    const fixed = fixTypography(typographyContent);
    if (fixed === typographyContent) return;
    setDrafts((old) => ({ ...old, [draftKey]: { content: fixed, original: draft?.original ?? result.content } }));
    setEditing(true);
  };
  const jumpToIssue = (issue: TypographyIssue) => { startDraft(); setPendingIssue(issue); };
  useEffect(() => {
    const ta = textareaRef.current;
    if (!pendingIssue || !editing || !ta) return;
    const textLines = ta.value.split('\n');
    let offset = pendingIssue.column;
    for (let i = 0; i < pendingIssue.line - 1 && i < textLines.length; i++) offset += textLines[i].length + 1;
    ta.setSelectionRange(offset, offset + Math.max(1, pendingIssue.length));
    // 先失焦再聚焦，浏览器会把编辑框滚动到选区位置
    ta.blur(); ta.focus();
    setPendingIssue(null);
  }, [pendingIssue, editing]);

  const openSearch = useCallback(() => {
    if (result?.kind !== 'text') return;
    setSearchOpen(true);
    window.setTimeout(() => {
      searchInputRef.current?.focus();
      searchInputRef.current?.select();
    }, 30);
  }, [result?.kind]);

  const closeSearch = useCallback(() => {
    setSearchOpen(false);
    asideRef.current?.focus();
  }, []);

  const stepSearch = useCallback((delta: number) => {
    if (searchMatches.length === 0) return;
    setActiveMatchIndex((prev) => (prev + delta + searchMatches.length) % searchMatches.length);
    setSearchJumpSeq((seq) => seq + 1);
  }, [searchMatches.length]);

  const stepChange = useCallback((delta: number) => {
    if (changes.length === 0) return;
    setActiveChangeIndex((prev) => (prev + delta + changes.length) % changes.length);
    setChangeJumpSeq((seq) => seq + 1);
  }, [changes.length]);

  // 换文件时先清空；同一文件再次点击或手动刷新时保留旧内容直到新内容到达，避免闪烁
  useEffect(() => {
    setResult(null); setEditing(false); setFocusWriting(false); setSaveError(''); setSaveConflict(false); setConflictReview(null); setTypographyOpen(false);
    setActiveChangeIndex(0); setActiveMatchIndex(0);
    setDrafts((old) => Object.fromEntries(Object.entries(old).filter(([, item]) => item.content !== item.original)));
  }, [cwd, filePath]);
  useEffect(() => {
    let cancelled = false;
    window.electronAPI?.readPreviewFile?.(cwd, filePath).then((value) => {
      if (!cancelled) setResult(value);
    });
    return () => { cancelled = true; };
  }, [cwd, filePath, openedAt, reloadCount]);

  const startDrag = (event: React.MouseEvent) => {
    event.preventDefault();
    const prevCursor = document.body.style.cursor;
    document.body.style.cursor = 'col-resize';
    let latestWidth: number | null = null;
    const onMove = (e: MouseEvent) => {
      const parentRect = asideRef.current?.parentElement?.getBoundingClientRect();
      const rightEdge = parentRect ? parentRect.right : window.innerWidth;
      const maxAllowed = parentRect
        ? Math.max(MIN_WIDTH, Math.min(parentRect.width - MIN_TERMINAL_WIDTH, window.innerWidth * 0.6))
        : window.innerWidth * 0.6;
      const next = Math.round(Math.max(MIN_WIDTH, Math.min(maxAllowed, rightEdge - e.clientX)));
      latestWidth = next;
      if (asideRef.current) asideRef.current.style.width = `${next}px`;
    };
    const onUp = () => {
      document.body.style.cursor = prevCursor;
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      if (asideRef.current) asideRef.current.style.width = `${width}px`;
      if (latestWidth !== null) onResize(latestWidth);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const name = filePath.split(/[\\/]/).pop() || filePath;
  const resolvedPath = result?.path || filePath;
  const relToCwd = relativeToCwd(resolvedPath, cwd);
  const canRevealInTree = Boolean(onRevealInTree) && Boolean(cwd) && !/^([a-z]:[\\/]|\/|\.\.(?:[\\/]|$))/i.test(relToCwd);
  const activeDraftDirty = Boolean(draft && draft.content !== draft.original);
  const activeDraftContent = activeDraftDirty ? draft?.content : undefined;
  useEffect(() => {
    if (!onActiveContentChange) return;
    const timer = window.setTimeout(() => {
      onActiveContentChange({ cwd, path: resolvedPath, dirty: activeDraftDirty, unsavedContent: activeDraftContent });
    }, activeDraftDirty ? 250 : 0);
    return () => window.clearTimeout(timer);
  }, [cwd, resolvedPath, activeDraftDirty, activeDraftContent, onActiveContentChange]);
  const notice = (text: string) => <p className="p-4 text-ui text-fg-subtle">{text}</p>;
  const isLargeFile = lines.length > LARGE_PREVIEW_LINES;
  const trailingDeletedBlocks = useMemo(() => {
    const tail: Array<{ hunkIndex: number; lines: string[] }> = [];
    for (const [beforeLine, blocks] of deletedBeforeLine.entries()) {
      if (beforeLine > lines.length) tail.push(...blocks);
    }
    return tail;
  }, [deletedBeforeLine, lines.length]);

  const pageUrl = result?.kind === 'text' ? result.pageUrl : undefined;
  const externalNotice = (message: string) => <ExternalOpenNotice cwd={cwd} filePath={result?.path || filePath} message={message} />;

  let body: React.ReactNode = notice(t('读取中…'));
  if (comparing && result?.kind === 'text') {
    body = <WritingCompare key={draftKey} cwd={cwd} filePath={result.path || filePath} content={result.content} size={result.size} revision={reloadCount} />;
  } else if (showRendered && renderKind === 'markdown' && result?.kind === 'text') {
    body = <MarkdownPreview key={reloadCount} source={draft?.content ?? result.content} baseUrl={pageUrl} name={name} previewColors={previewColors} />;
  } else if (showRendered && table) {
    const limits = [
      table.truncatedRows ? t('只显示前 {shown} 行。', { shown: MAX_TABLE_ROWS }) : '',
      table.truncatedCols ? t('只显示前 {shown} 列。', { shown: MAX_TABLE_COLS }) : '',
    ].filter(Boolean).join(' ');
    body = (
      <div className="flex h-full min-h-0 flex-col" data-csv-preview>
        {limits && <ExternalOpenNotice inline cwd={cwd} filePath={result?.path || filePath} message={limits} />}
        <div className="min-h-0 flex-1">{table.rows.length > 0 ? <DataTable rows={table.rows} /> : notice(t('这个表格是空的。'))}</div>
      </div>
    );
  } else if (showRendered && renderKind === 'html' && pageUrl) {
    body = (
      <iframe
        key={`${pageUrl}|${reloadCount}`}
        src={pageUrl}
        title={t('页面预览：{name}', { name })}
        // 不含 allow-same-origin / allow-top-navigation / allow-popups：页面拿不到 OneAI 接口，也不能跳走主窗口或弹窗
        sandbox="allow-scripts allow-forms"
        referrerPolicy="no-referrer"
        className="html-preview-frame"
        data-html-preview
      />
    );
  } else if (splitEditing && draft) {
    body = <SideBySideEditor key={draftKey} textareaRef={textareaRef} disabled={saving || readingConflict} name={name} baseUrl={pageUrl} previewColors={previewColors}
      content={draft.content.replace(/\r\n?/g, '\n')} onChange={changeDraft} />;
  } else if (editable && editing && draft) {
    body = <PreviewSourceEditor key={draftKey} file={resolvedPath} textareaRef={textareaRef} content={draft.content.replace(/\r\n?/g, '\n')}
      disabled={saving || readingConflict} onChange={changeDraft} />;
  } else if (result?.kind === 'text') {
    const activeChangeUsesDeletedAnchor = Boolean(
      activeChange?.kind === 'delete' && activeChange.deletedLines && activeChange.deletedLines.length > 0,
    );
    const renderDeletedBlocks = (blocks: Array<{ hunkIndex: number; lines: string[] }> | undefined, keyPrefix: string) => (
      blocks?.map((block) => (
        <React.Fragment key={`${keyPrefix}-h${block.hunkIndex}`}>
          {block.lines.map((delText, dIdx) => {
            const isActiveDeletedAnchor = activeChangeUsesDeletedAnchor && block.hunkIndex === clampedChangeIndex && dIdx === 0;
            return (
              <div
                key={`${keyPrefix}-h${block.hunkIndex}-d${dIdx}`}
                ref={isActiveDeletedAnchor ? activeChangeRef : undefined}
                data-preview-deleted-line
                className="-mx-3 select-none border-l-2 border-danger bg-danger/15 pl-2.5 pr-3 text-fg-muted"
              >
                <span className="mr-1.5 inline-block text-danger/85" aria-hidden="true">-</span>
                {delText || ' '}
              </div>
            );
          })}
        </React.Fragment>
      ))
    );

    const renderLine = (text: string, index: number) => {
      const lineNo = index + 1;
      const isTarget = lineNo === line;
      const isAdded = addedLines.has(lineNo);
      const isActiveChangeAnchor = !activeChangeUsesDeletedAnchor && activeChange?.startLine === lineNo;
      const isActiveSearchLine = activeMatch?.line === index;
      const lineMatches = searchByLine.get(index);
      const keepRendered = isTarget || isActiveChangeAnchor || isActiveSearchLine || Boolean(lineMatches?.length);
      const lineClass = [
        isAdded ? '-mx-3 border-l-2 border-success bg-success/15 pl-2.5 pr-3' : '',
        isTarget ? (isAdded ? 'ring-1 ring-inset ring-accent/70' : 'bg-accent/20') : '',
      ].filter(Boolean).join(' ') || undefined;
      const setLineRef = (node: HTMLDivElement | null) => {
        if (isTarget) targetLineRef.current = node;
        if (isActiveChangeAnchor) activeChangeRef.current = node;
        if (isActiveSearchLine) activeMatchLineRef.current = node;
      };
      const deletedBefore = deletedBeforeLine.get(lineNo);
      return (
        <React.Fragment key={index}>
          {renderDeletedBlocks(deletedBefore, `b${lineNo}`)}
          <div
            ref={isTarget || isActiveChangeAnchor || isActiveSearchLine ? setLineRef : undefined}
            data-preview-line={lineNo}
            data-preview-added-line={isAdded ? 'true' : undefined}
            style={isLargeFile && !keepRendered ? LARGE_LINE_STYLE : undefined}
            className={lineClass}
          >
            {renderPreviewLine(text, highlightedLines?.[index], lineMatches, clampedMatchIndex)}
          </div>
        </React.Fragment>
      );
    };

    // 超大的无高亮文件（如 1 MB 以上的日志、数据、打包产物）按块渲染：普通的块只是一个文本节点并由 content-visibility 跳过屏外布局，
    // 含目标行、新增 / 删除标记、搜索命中或当前变更的块仍逐行渲染，保证跳转、搜索与差异标记照常工作
    const renderChunks = () => {
      const nodes: React.ReactNode[] = [];
      for (let start = 0; start < lines.length; start += PREVIEW_CHUNK_LINES) {
        const end = Math.min(lines.length, start + PREVIEW_CHUNK_LINES);
        let special = false;
        for (let index = start; index < end && !special; index++) {
          const lineNo = index + 1;
          special = lineNo === line || addedLines.has(lineNo) || deletedBeforeLine.has(lineNo) || searchByLine.has(index) || activeChange?.startLine === lineNo;
        }
        if (special) {
          for (let index = start; index < end; index++) nodes.push(renderLine(lines[index], index));
        } else {
          nodes.push(
            <div key={`chunk-${start}`} data-preview-chunk={start + 1} style={{ contentVisibility: 'auto', containIntrinsicSize: `auto ${(end - start) * 20}px` }}>
              {lines.slice(start, end).join('\n')}
              {/* 块末尾是空行时，pre-wrap 不会为结尾换行留出一行，补一个 <br> 保持行数一致（不影响 textContent） */}
              {lines[end - 1] === '' && <br />}
            </div>,
          );
        }
      }
      return nodes;
    };

    body = (
      <pre className="preview-code preview-code-size m-0 min-h-full select-text whitespace-pre-wrap break-all p-3 font-mono leading-relaxed text-fg">
        {!highlightedLines && lines.length > PREVIEW_CHUNK_MIN_LINES ? renderChunks() : lines.map(renderLine)}
        {renderDeletedBlocks(trailingDeletedBlocks, 'tail')}
      </pre>
    );
  } else if (result?.kind === 'image') {
    body = <div className="flex justify-center p-3"><img src={result.dataUrl} alt={name} className="max-w-full" /></div>;
  } else if (result?.kind === 'video' || result?.kind === 'audio') {
    body = <MediaPreview key={JSON.stringify([cwd, filePath, result.url])} kind={result.kind} url={result.url} name={name} size={formatSize(result.size)} cwd={cwd} filePath={result.path || filePath} onSendPrompt={onSendPrompt} failedNotice={externalNotice} reviewEnabled={workflow === 'video'} reviewTargets={reviewTargets} />;
  } else if (result?.kind === 'pdf') {
    // Chromium 内置 PDF 查看器：自带翻页、缩放、搜索与打印，按需读取文件
    body = <iframe key={result.url + "|" + reloadCount} src={result.url} title={t('PDF 预览：{name}', { name })} className="pdf-preview-frame" data-pdf-preview />;
  } else if (result?.kind === 'sheet') {
    body = <SheetPreview key={result.path + "|" + reloadCount} cwd={cwd} filePath={result.path} workbook={result.workbook} />;
  } else if (result?.kind === 'slides') {
    body = <DeckPreview key={result.path + "|" + reloadCount} cwd={cwd} filePath={result.path} deck={result.deck} />;
  } else if (result?.kind === 'document') {
    body = <DocumentPreview key={result.path + "|" + reloadCount} cwd={cwd} filePath={result.path} document={result.document} />;
  } else if (result?.kind === 'archive') {
    body = <ArchivePreview key={result.path + ':' + result.size} archive={result.archive} formatSize={formatSize} />;
  } else if (result?.kind === 'binary') {
    body = externalNotice(result.message || t('二进制文件，不支持预览。'));
  } else if (result?.kind === 'too-large') {
    body = externalNotice(t('文件过大（{size}），超过预览上限 {limit}。', { size: formatSize(result.size), limit: formatSize(result.limit) }));
  } else if (result?.kind === 'error') {
    body = notice(result.message || t('读取失败'));
  }

  const markdownHeader = renderKind === 'markdown' && !editing;
  const modeToggle = renderKind && !editing && (
    <span role="radiogroup" aria-label={t('显示方式')} className="tree-scope" data-view-mode-toggle={renderKind}>
      {(['rendered', 'source'] as const).map((mode, index) => (
        <button key={mode} type="button" role="radio" aria-checked={viewMode === mode} className="tree-scope-option" data-view-mode={mode}
          onClick={() => { setComparedKey(null); setViewMode(mode); if (mode === 'rendered') setSearchOpen(false); }}>
          {renderModeLabels(renderKind)[index]}
        </button>
      ))}
    </span>
  );

  return (
    <aside
      ref={asideRef}
      tabIndex={-1}
      onKeyDown={(event) => {
        if (definitionJump.goBack(event)) { event.stopPropagation(); return; }
        if (editable && editing && (event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 's') {
          event.preventDefault();
          event.stopPropagation();
          void save();
          return;
        }
        if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && (event.key === 'f' || event.key === 'F')) {
          if (result?.kind === 'text' && !showRendered && !comparing) {
            event.preventDefault();
            event.stopPropagation();
            openSearch();
          }
        }
      }}
      className={`${embedded ? 'bg-transparent' : 'hud-surface border-l border-line/70'} ${!embedded && !previewColors ? 'glass-surface' : ''} relative flex h-full shrink-0 flex-col outline-none`}
      style={{
        ...(embedded ? { width: '100%', minWidth: 0, flex: 1 } : { width, maxWidth: `calc(100% - ${MIN_TERMINAL_WIDTH}px)` }),
        ...(previewColors && {
          ...previewColors.tokens,
          backgroundColor: previewBackgroundColor,
          colorScheme: previewColors.scheme,
        }),
      }}
      aria-label={t('文件预览')}
    >
      {!embedded && <div
        role="separator"
        aria-orientation="vertical"
        aria-label={t('调整预览面板宽度')}
        title={t('拖动调整预览宽度，双击恢复默认')}
        onMouseDown={startDrag}
        onDoubleClick={() => onResetWidth?.()}
        className="absolute -left-1 top-0 z-10 h-full w-2 cursor-col-resize hover:bg-accent/30"
      />}
      <header className={`${embedded ? 'bg-transparent' : 'glass-panel'} ${markdownHeader ? 'md-preview-header' : 'flex'} min-h-10 shrink-0 flex-wrap items-center gap-x-1.5 gap-y-1 border-b border-line/70 px-3 py-1`}>
        {canRevealInTree ? (
          <button
            type="button"
            data-preview-reveal-in-tree
            onClick={() => onRevealInTree?.(cwd, resolvedPath, line)}
            title={t('在项目文件树中定位：{path}', { path: resolvedPath })}
            className="group flex min-w-[6rem] flex-1 items-center gap-1.5 truncate text-left text-ui font-medium text-fg transition-colors hover:text-accent focus-visible:outline focus-visible:outline-1 focus-visible:outline-accent"
          >
            <span className="truncate">{name}</span>
            <FolderTree size={12} className="shrink-0 opacity-0 transition-opacity group-hover:opacity-75 group-focus-visible:opacity-75" aria-hidden="true" />
          </button>
        ) : (
          <span className="min-w-[6rem] flex-1 truncate text-ui font-medium text-fg" title={filePath}>{name}</span>
        )}
        {markdownHeader && modeToggle}
        <div className="md-preview-actions">
          {!editing && changes.length > 0 && (
            <div data-preview-change-nav className="flex shrink-0 items-center gap-0.5 rounded-md border border-line/70 bg-muted/50 px-1 py-0.5 text-2xs tabular-nums text-fg-subtle">
              <button
                type="button"
                onClick={() => stepChange(0)}
                title={t('定位到当前修改位置')}
                className="px-0.5 hover:text-fg"
              >
                {t('{current}/{total} 处修改', { current: clampedChangeIndex + 1, total: changes.length })}
              </button>
              <button type="button" onClick={() => stepChange(-1)} aria-label={t('上一处修改')} title={t('上一处修改')} className="icon-btn h-4 w-4">
                <ChevronUp size={12} />
              </button>
              <button type="button" onClick={() => stepChange(1)} aria-label={t('下一处修改')} title={t('下一处修改')} className="icon-btn h-4 w-4">
                <ChevronDown size={12} />
              </button>
            </div>
          )}
          {markdownStats && (
            <span
              data-preview-md-stats
              className="shrink-0 text-xs tabular-nums text-fg-faint"
              title={t('约按每分钟 400 字估算阅读时长')}
            >
              {t('{words} 字 · 约 {minutes} 分钟', { words: markdownStats.words.toLocaleString(), minutes: markdownStats.minutes })}
            </span>
          )}
          {result && 'size' in result && <span className="preview-file-size shrink-0 text-xs text-fg-faint">{formatSize(result.size)}</span>}
          {!markdownHeader && modeToggle}
          {subtitleEditable && <button type="button" className="icon-btn" aria-label={t('编辑字幕')} title={t('编辑字幕')}
            onClick={() => setSubtitleKey(draftKey)}><Captions size={14} aria-hidden="true" /></button>}
          {canCompare && <button type="button" data-writing-compare-toggle className={`icon-btn ${comparing ? 'bg-selected text-fg' : ''}`}
            aria-label={t('稿件改动对比')} title={t('稿件改动对比')} aria-pressed={comparing}
            onClick={() => {
              setComparedKey(comparing ? null : draftKey);
              if (!comparing) { setSearchOpen(false); setTypographyOpen(false); setReloadCount((count) => count + 1); }
            }}><GitCompareArrows size={14} aria-hidden="true" /></button>}
          {onSendPrompt && !comparing && result?.kind === 'text' && (!showRendered || renderKind === 'markdown') && (
            <button
              type="button"
              className="icon-btn"
              data-preview-send-selection
              aria-label={t('发送选中内容到任务')}
              title={t('把选中的内容连同文件路径和行号发送到任务终端')}
              // 不抢焦点，保留源码与编辑框里的选区
              onMouseDown={(event) => event.preventDefault()}
              onClick={selectionSend.send}
            >
              <SendHorizontal size={13} />
            </button>
          )}
          {result?.kind === 'text' && !showRendered && !comparing && (
            <button
              type="button"
              className={`icon-btn ${searchOpen ? 'bg-hover text-fg' : ''}`}
              aria-label={t('在文件中搜索')}
              aria-expanded={searchOpen}
              title={t('在文件中搜索 (Ctrl+F)')}
              onClick={() => (searchOpen ? closeSearch() : openSearch())}
            >
              <Search size={13} />
            </button>
          )}
          {typographyAvailable && (
            <button type="button" className={`icon-btn ${typographyOpen ? 'bg-hover text-fg' : ''}`} aria-label={t('中文排版检查')} aria-expanded={typographyOpen}
              title={t('检查中英文间距、全角标点与破折号')} data-typography-toggle onClick={() => setTypographyOpen((open) => !open)}>
              <SpellCheck size={13} />
            </button>
          )}
          {editable && <button type="button" className={`icon-btn ${editing ? 'bg-hover text-fg' : ''}`} aria-label={t('编辑文件')} title={t('编辑文件')}
            aria-pressed={editing} disabled={saving} onClick={() => {
            if (editing) setEditing(false);
            else startDraft();
          }}><Pencil size={13} /></button>}
          {draft && <button type="button" className="icon-btn" disabled={saving || readingConflict || draft.content === draft.original} aria-label={t('保存文件')} title={t('保存文件')} onClick={() => void save()}><Save size={13} /></button>}
          <button type="button" disabled={saving} onClick={() => guarded(() => { discard(); setReloadCount((count) => count + 1); })} className="icon-btn" aria-label={t('重新读取文件')} title={t('重新读取文件')}>
            <RefreshCw size={13} />
          </button>
          <button type="button" onClick={() => guarded(onClose)} disabled={saving} className="icon-btn" aria-label={t('关闭预览')} title={t('关闭预览')}>
            <X size={14} />
          </button>
        </div>
      </header>
      {writingMarkdown && <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-line/70 px-2.5 py-1 text-2xs">
        {canSplit && <button className="btn-ghost px-2 py-1" data-writing-focus disabled={saving || readingConflict}
          onClick={() => { setComparedKey(null); startDraft(); setFocusWriting(true); }}>{t('专注写作')}</button>}
        {focusWriting && draft && editing && <Modal isOpen title={name} titleId="focus-writing" widthClass="max-w-4xl"
          onClose={() => setFocusWriting(false)} footer={<div className="flex flex-wrap items-center gap-3 text-xs">
            {markdownStats && t('{words} 字 · 约 {minutes} 分钟', { words: markdownStats.words.toLocaleString(), minutes: markdownStats.minutes })}
            <span role="status" className="text-warning">{saveError || (dirty ? t('有未保存的修改') : '')}</span>
            <button className="btn-secondary ml-auto" onClick={() => setFocusWriting(false)}>{t('退出专注')}</button>
            <button data-focus-save className="btn-primary" disabled={saving || !dirty || readingConflict} onClick={() => void save()}>{t('保存文件')}</button>
          </div>}>
          <textarea autoFocus data-focus-editor aria-label={t('专注写作')} className="block h-[60vh] w-full resize-none bg-transparent px-[6%] py-3 text-lg leading-loose outline-none"
            disabled={saving || readingConflict} value={draft.content.replace(/\r\n?/g, '\n')} onChange={e => changeDraft(e.target.value)} />
        </Modal>}
        {canSplit && <button type="button" data-writing-split-toggle
          className={`btn-ghost inline-flex items-center gap-1.5 px-2 py-1 ${splitEditing ? 'bg-selected text-fg' : ''}`}
          aria-pressed={splitEditing} disabled={saving}
          onClick={() => {
            if (splitEditing) setSplitKey(null);
            else { setComparedKey(null); setSplitKey(draftKey); startDraft(); }
          }}><Columns2 size={14} aria-hidden="true" />{t('并排编辑')}</button>}
        <WritingExportActions key={draftKey} content={typographyContent} name={name} cwd={cwd} filePath={result?.path || filePath} />
      </div>}
      {searchOpen && result?.kind === 'text' && !showRendered && (
        <div role="search" data-preview-search-bar className="flex shrink-0 items-center gap-1 border-b border-line/70 bg-panel/70 px-2.5 py-1.5 text-xs text-fg">
          <label className="flex min-w-0 flex-1 items-center gap-1.5 rounded-lg border border-line-strong/75 bg-canvas/85 px-2 focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/20">
            <Search size={12} className="shrink-0 text-fg-faint" aria-hidden="true" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  stepSearch(event.shiftKey ? -1 : 1);
                } else if (event.key === 'Escape') {
                  event.preventDefault();
                  event.stopPropagation();
                  closeSearch();
                }
              }}
              placeholder={t('在文件中搜索')}
              aria-label={t('在文件中搜索')}
              className="h-6 min-w-0 flex-1 bg-transparent font-mono text-xs text-fg placeholder-fg-faint select-text !outline-none"
            />
          </label>
          {searchQuery && (
            <span
              role="status"
              data-preview-search-count
              className={`shrink-0 px-1 text-2xs tabular-nums ${searchMatches.length === 0 ? 'text-danger' : 'text-fg-subtle'}`}
            >
              {searchMatches.length === 0 ? t('无结果') : `${clampedMatchIndex + 1}/${searchMatches.length}`}
            </span>
          )}
          <button
            type="button"
            onClick={() => setMatchCase((value) => !value)}
            aria-pressed={matchCase}
            title={t('区分大小写')}
            aria-label={t('区分大小写')}
            className={`icon-btn h-6 w-6 ${matchCase ? 'bg-primary text-white enabled:hover:bg-primary-hover enabled:hover:text-white' : ''}`}
          >
            <CaseSensitive size={14} />
          </button>
          <button type="button" disabled={searchMatches.length === 0} onClick={() => stepSearch(-1)} title={t('上一个 (Shift+Enter)')} aria-label={t('上一个匹配')} className="icon-btn h-6 w-6">
            <ChevronUp size={14} />
          </button>
          <button type="button" disabled={searchMatches.length === 0} onClick={() => stepSearch(1)} title={t('下一个 (Enter)')} aria-label={t('下一个匹配')} className="icon-btn h-6 w-6">
            <ChevronDown size={14} />
          </button>
          <button type="button" onClick={closeSearch} title={t('关闭搜索 (Esc)')} aria-label={t('关闭搜索')} className="icon-btn h-6 w-6">
            <X size={14} />
          </button>
        </div>
      )}
      {writingMarkdown && editing && draft && <SelectionRewrite key={draftKey} editor={textareaRef}
        content={draft.content.replace(/\r\n?/g, '\n')} disabled={saving || readingConflict} change={changeDraft} send={onSendPrompt} />}
      {typographyOpen && typographyAvailable && (
        <TypographyPanel content={typographyContent} disabled={saving} onFixAll={applyTypographyFix} onJump={jumpToIssue} onClose={() => setTypographyOpen(false)} />
      )}
      {dirty && <div className="px-3 py-1 text-xs text-warning">{t('有未保存的修改')} <button type="button" disabled={saving} className="underline" onClick={() => guarded(discard)}>{t('放弃修改')}</button></div>}
      {canCompare && !comparing && result?.kind === 'text' && <AnnotationPanel
        key={draftKey} kind="text" cwd={cwd} filePath={result.path || filePath} targets={reviewTargets}
        saveBaseline={async () => {
          const file = result.path || filePath;
          const current = await window.electronAPI?.readPreviewFile?.(cwd, file, { gitChanges: false });
          return current?.kind === 'text' && current.content === result.content
            && (await window.electronAPI?.saveWritingSnapshot?.(cwd, file, result.content)) === true;
        }}
        createAnchor={() => {
          const selection = selectionSend.readSelection();
          if (!selection?.text.trim()) return null;
          return { kind: 'text', quote: selection.text.trim().slice(0, MAX_ANNOTATION_QUOTE), startLine: selection.startLine, endLine: selection.endLine };
        }}
        onJump={(anchor) => {
          if (anchor.kind !== 'text' || !anchor.startLine) return;
          setViewMode('source');
          setReviewJump({ key: draftKey, line: anchor.startLine, openedAt });
        }} />}
      {saveError && <div className="flex items-center gap-2 px-3 py-1 text-xs">
        <p role="alert" className="text-danger">{saveError}</p>
        {saveConflict && <button type="button" disabled={readingConflict || saving} className="btn-ghost shrink-0" onClick={() => void compareDisk()}>{t('对比磁盘版本')}</button>}
      </div>}
      {conflictReview && <Modal isOpen title={t('对比磁盘版本')} titleId="preview-conflict-title" widthClass="max-w-5xl"
        onClose={() => setConflictReview(null)} footer={<button type="button" className="btn-primary" onClick={() => {
          setResult((current) => current?.kind === 'text'
            ? { ...current, content: conflictReview.disk, size: new TextEncoder().encode(conflictReview.disk).length, changes: undefined }
            : current);
          setDrafts((old) => ({ ...old, [draftKey]: { content: conflictReview.merged, original: conflictReview.disk } }));
          setConflictReview(null); setSaveConflict(false); setSaveError(''); setEditing(true);
        }}>{t('采用合并稿')}</button>}>
        <p className="mb-3 text-xs text-fg-muted">{t('在左侧合并改动，右侧是磁盘版本。采用合并稿后仍需保存。')}</p>
        <div className="grid grid-cols-2 gap-3">
          <label className="flex min-w-0 flex-col gap-1 text-xs">{t('合并稿')}
            <textarea className="input h-[45vh] resize-none font-mono" wrap="off" spellCheck={false} value={conflictReview.merged}
              onChange={(event) => {
                const value = event.target.value;
                setConflictReview({ ...conflictReview, merged: value === conflictReview.disk.replace(/\r\n?/g, '\n')
                  ? conflictReview.disk : applyEditorText(conflictReview.merged, value) });
              }} />
          </label>
          <label className="flex min-w-0 flex-col gap-1 text-xs">{t('磁盘版本')}
            <textarea className="input h-[45vh] resize-none font-mono" wrap="off" readOnly value={conflictReview.disk} />
          </label>
        </div>
      </Modal>}
      {subtitleEditable && subtitleKey === draftKey && result?.kind === 'text' && <SubtitleEditor cwd={cwd} file={result.path || filePath} original={result.content}
        onClose={() => setSubtitleKey(null)} onSaved={() => setReloadCount((count) => count + 1)} />}
      {gitRequest && createPortal(<div className="workbench-ui">
        <Modal isOpen titleId="git-draft-title" title={t('有未保存的修改')} widthClass="max-w-md"
          closeDisabled={saving} onClose={() => finishGit(false)} footer={<>
            <button type="button" className="btn-secondary" autoFocus disabled={saving} onClick={() => finishGit(false)}>{t('取消')}</button>
            <button type="button" className="btn-danger" disabled={saving} onClick={() => finishGit(true)}>{t('放弃修改')}</button>
            <button type="button" className="btn-primary" disabled={saving || !draft || draft.content === draft.original}
              onClick={async () => { if (await save()) finishGit(!gitRequest.deleting); }}>{t('保存文件')}</button>
          </>}>
          <p className="break-all text-ui">{t('「{name}」里有未保存的修改，请先保存或放弃修改。', { name: filePath })}</p>
          {gitRequest.deleting && <p className="mt-2 text-xs text-warning">{t('保存文件会取消本次工作树删除。')}</p>}
          {saveError && <p role="alert" className="mt-2 break-words text-xs text-danger">{saveError}</p>}
        </Modal>
      </div>, document.body)}
      <ConfirmDialog options={pending ? { title: t('有未保存的修改'), message: t('放弃未保存的修改并继续？'), confirmLabel: t('放弃修改'), danger: true } : null} onResolve={(confirmed) => { const action = pending; setPending(null); if (confirmed) { discard(); action?.(); } }} />
      <div className="relative flex min-h-0 flex-1">
        {selectionSend.feedback && <div role="status" data-preview-send-feedback className="pointer-events-none absolute left-1/2 top-2 z-10 -translate-x-1/2 rounded-lg bg-panel/95 px-2.5 py-1 text-2xs text-fg-subtle shadow-sm ring-1 ring-line/70">{selectionSend.feedback === 'sent' ? t('已发送到任务终端') : selectionSend.feedback === 'empty' ? t('请先选中要发送的内容') : t('终端未接收内容，请检查任务是否正在运行。')}</div>}
        {definitionJump.notice && <div role="status" data-definition-notice className="pointer-events-none absolute left-1/2 top-2 z-10 -translate-x-1/2 rounded-lg bg-panel/95 px-2.5 py-1 text-2xs text-fg-subtle shadow-sm ring-1 ring-line/70">{definitionJump.notice}</div>}
        <div ref={scrollRef} className="min-h-0 min-w-0 flex-1 overflow-auto" onMouseMove={definitionJump.onMouseMove} onMouseDown={definitionJump.onMouseDown} onMouseLeave={definitionJump.onMouseLeave}><PreviewErrorBoundary resetKey={`${result?.path ?? ''}|${reloadCount}|${result?.kind ?? ''}`}>{body}</PreviewErrorBoundary></div>
        {minimap && !editing && result?.kind === 'text' && !showRendered && !comparing && (
          <PreviewMinimap
            lines={lines}
            scrollRef={scrollRef}
            targetLine={effectiveTargetLine}
            changes={changes}
            searchMatchLines={searchOpen && searchQuery ? searchMatchLineSet : undefined}
          />
        )}
      </div>
    </aside>
  );
});

FilePreviewPanel.displayName = 'FilePreviewPanel';

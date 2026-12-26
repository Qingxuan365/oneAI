import React, { useEffect, useRef, useState, useImperativeHandle, forwardRef } from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { WebglAddon } from '@xterm/addon-webgl';
import { SearchAddon } from '@xterm/addon-search';
import { ArrowDown, ArrowUp } from 'lucide-react';
import '@xterm/xterm/css/xterm.css';
import { RestartSessionOptions, TaskSession, ThemeId, type ActiveOpenFilePayload } from '../types';
import { buildAutoAttachPromptSuffix, type TerminalPrompt } from '../previewSelection';
import { TerminalSearchBar } from './TerminalSearchBar';
import { QueuedPromptGateBar } from './QueuedPromptGateBar';
import {
  TerminalImageHoverCard,
  TerminalImageLightbox,
  TerminalPastedImageTray,
  type HoverImageState,
  type LightboxImageItem,
} from './TerminalImagePreview';
import {
  canRemoveImageFromDraft,
  extractSingleInsertedImagePath,
  imageFileName,
  imagePathKey,
  isImagePath,
  planDraftImageRemoval,
  removePastedImage,
  upsertPastedImage,
  type PastedImageItem,
} from '../terminalImagePreview';
import { t } from '../i18n';
import { isTerminalProtocolReply, noteUserActivity, TASK_STATUS_META } from '../taskStatus';
import { extractPathMatches, extractWrappedPathMatches, parseTerminalFileUri, PathMatchItem, quoteTerminalPath } from '../../../shared/paths';
import { nextDraftState, nextDraftText, resizePty, writePty, type QueuedPromptBlockReason, type TerminalInstance } from '../terminalSession';
import { altScrollKeysFor, animateScrollToBottom, animateScrollToTop, hasContentAbove, playBottomGlide, playTopBounce } from '../terminalScrollTop';
import { appendTerminalChunk, disposeTerminalSafely, getLogicalLine, matchToLinkRange, readScreenLines, readTerminalText, sanitizeTerminalData, type LogicalLine } from '../terminalBuffer';
import { attachImeAnchor, findDrawnCursorAnchor, IME_ANCHOR_FINDERS, isTerminalCursorHidden } from '../terminalImeAnchor';
import { resolveXtermTheme } from '../terminalThemes';
import { useTerminalSearch } from '../hooks/useTerminalSearch';
import { useQueuedPrompts } from '../hooks/useQueuedPrompts';
import { canSubmitReviewPrompt, reviewComposerText, reviewScreenBlocked, reviewWaitReason, type ReviewDeliveryResult, type ReviewWaitReason } from '../reviewDelivery';

export { extractPathMatches };
export type { PathMatchItem };

export interface TerminalViewportRef {
  openSearch: () => void;
  closeSearch: () => void;
  clearActiveTerminal: () => void;
  restartActiveTerminal: (taskId?: string | null, options?: RestartSessionOptions) => Promise<{ success: boolean; error?: string } | undefined>;
  exportActiveTerminalLog: (mode: 'copy' | 'save') => Promise<{ success: boolean; filePath?: string; canceled?: boolean; error?: string }>;
  insertTextToActiveTerminal: (text: string) => Promise<boolean>;
  /** 把文字粘贴到指定任务的终端（不切换任务），返回是否写入 */
  insertTextToTerminal: (taskId: string, text: string) => Promise<boolean>;
  /** 粘贴文件预览生成的提示词：终端开启括号粘贴时用多行版本，否则用单行版本（避免普通 shell 逐行执行） */
  insertPromptToTerminal: (taskId: string, prompt: TerminalPrompt) => Promise<boolean>;
  runCommandInActiveTerminal: (taskId: string, command: string) => Promise<boolean>;
  /** 新任务就绪后自动投递提示词；gate 未完成前只等待不发送（如交接时等原会话写好交接文件） */
  queuePromptOnReady: (taskId: string, prompt: string, options?: { gate?: Promise<unknown>; raw?: boolean }) => void;
  /** 提前放行排队提示词的 gate（不再等交接文件） */
  releasePromptGate: (taskId: string) => void;
  /** 排队提示词是否还在等 gate；gate 的轮询据此在任务关闭或提前放行后停止 */
  isPromptGated: (taskId: string) => boolean;
  /** 立即把单行提示词投递到指定任务的终端并回车，返回是否写入成功 */
  sendPromptToTask: (taskId: string, prompt: string) => Promise<boolean>;
  /** 用户输入后输入框里是否可能还有未发送的内容（自动投递前的保护） */
  hasUnsentInput: (taskId: string) => boolean;
  getReviewWaitReason: (taskId: string, status: TaskSession['status']) => ReviewWaitReason | null;
  submitConfirmedReview: (taskId: string, prompt: string, sameSession: () => boolean) => Promise<ReviewDeliveryResult>;
  /** 读取指定任务终端当前屏幕的文字；终端还没创建（任务从未打开过）时返回 null，不会为此创建实例 */
  readScreenSnapshot: (taskId: string) => string[] | null;
}

export type { QueuedPromptBlockReason } from '../terminalSession';
export { attachImeAnchor, IME_ANCHOR_FINDERS } from '../terminalImeAnchor';
export { disposeTerminalSafely, getLogicalLine, matchToLinkRange, sanitizeTerminalData } from '../terminalBuffer';

interface TerminalViewportProps {
  theme: ThemeId;
  /** 启用工作区壁纸背景时让终端底色透明，透出底层壁纸与主题遮罩 */
  transparentBackground?: boolean;
  tasks: TaskSession[];
  activeTaskId: string | null;
  panes?: string[];
  stacked?: boolean;
  onFlowInput?: (id: string, sent: boolean) => void;
  onPaneSelect?: (id: string) => void;
  /** 外部整屏视图（如 Dashboard）覆盖或三栏收缩时为 true，暂停前台即时刷帧与零尺寸 fit */
  hidden?: boolean;
  /** 右侧窄栏模式时使用更紧凑的水平内边距 */
  compactPadding?: boolean;
  fontSize?: number;
  lineHeight?: number;
  cursorStyle?: 'bar' | 'block' | 'underline';
  cursorBlink?: boolean;
  /** 滚轮 / 翻页滚动带缓动动画 */
  smoothScroll?: boolean;
  /** 链接无需按住 Ctrl，单击即打开 */
  linkClick?: boolean;
  /** 没有任何任务时显示的引导内容 */
  emptyState?: React.ReactNode;
  /** 点击终端中的工作目录内文件路径时触发，参数为任务 cwd 与文件绝对路径 */
  onPreviewFile?: (cwd: string, filePath: string, line?: number) => void;
  /** 传入当前语言，使 React.memo 在切换语言时同步重绘搜索栏与悬浮按钮 */
  language?: string;
  /** 排队的提示词因 CLI 等待确认或长时间无输出而未发送时回调，由外层提示用户并保留提示词 */
  onQueuedPromptBlocked?: (taskId: string, prompt: string, reason: QueuedPromptBlockReason) => void;
  /** 当前在预览中打开的文件，用于在 AI CLI 回车提交时自动附带文件引用 */
  activeOpenFile?: ActiveOpenFilePayload | null;
  autoAttachActiveFile?: boolean;
}

/**
 * Chromium 同时只允许约 16 个 WebGL 上下文，超出时最早的会被强制丢弃（往往就是当前终端）。
 * 只给最近显示过的终端保留 WebGL，当前终端一定有；更早的隐藏终端释放后退回 DOM 渲染，切回来时再挂上。
 */
// 终端字体；设置页的字号预览也用它，保证预览与终端一致
export const TERMINAL_FONT_FAMILY = '"Cascadia Mono", Consolas, Menlo, "Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", monospace';
const MAX_WEBGL_TERMINALS = 4;
// 开启平滑滚动时的缓动时长；再长会让翻页有拖尾感
const SMOOTH_SCROLL_MS = 120;
// 隐藏终端的合并写入间隔与积压上限
const HIDDEN_FLUSH_DELAY_MS = 250;
const HIDDEN_FLUSH_MAX_LENGTH = 1024 * 1024;
// 活动终端立即写入的输出上限：超过时多半是整屏重绘，仍按帧合并
const ECHO_FLUSH_MAX_LENGTH = 4 * 1024;
// 输入法重复提交同一段文本时，两次到达的间隔通常只有几十毫秒
const DUPLICATE_INPUT_WINDOW_MS = 300;


export const TerminalViewport = React.memo(forwardRef<TerminalViewportRef, TerminalViewportProps>(({
  theme,
  transparentBackground = false,
  tasks,
  activeTaskId, panes, stacked, onPaneSelect, onFlowInput,
  fontSize = 15,
  lineHeight = 1.3,
  cursorStyle = 'bar',
  cursorBlink = true,
  smoothScroll = false,
  linkClick = false,
  hidden = false,
  compactPadding = false,
  emptyState,
  onPreviewFile,
  onQueuedPromptBlocked,
  activeOpenFile = null,
  autoAttachActiveFile = false,
}, ref) => {
  const flowInputRef = useRef(onFlowInput);
  flowInputRef.current = onFlowInput;
  const onPreviewFileRef = useRef(onPreviewFile);
  onPreviewFileRef.current = onPreviewFile;
  const onQueuedPromptBlockedRef = useRef(onQueuedPromptBlocked);
  onQueuedPromptBlockedRef.current = onQueuedPromptBlocked;
  const activeOpenFileRef = useRef(activeOpenFile);
  activeOpenFileRef.current = activeOpenFile;
  const autoAttachActiveFileRef = useRef(autoAttachActiveFile);
  autoAttachActiveFileRef.current = autoAttachActiveFile;
  const viewportRef = useRef<HTMLElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const linkClickRef = useRef(linkClick);
  linkClickRef.current = linkClick;
  const hiddenRef = useRef<boolean>(hidden);
  hiddenRef.current = hidden;
  // 单击即开时链接悬停始终显示手型光标（见 index.css 的 link-click）
  useEffect(() => { containerRef.current?.classList.toggle('link-click', linkClick); }, [linkClick]);
  const lastSizeSyncRef = useRef('');
  const instancesRef = useRef<Map<string, TerminalInstance>>(new Map());

  useEffect(() => {
    const resolved = resolveXtermTheme(theme, transparentBackground);
    instancesRef.current.forEach(({ term }) => {
      if (Boolean(term.options.allowTransparency) !== transparentBackground) term.options.allowTransparency = transparentBackground;
      term.options.theme = resolved;
      try { term.refresh(0, term.rows - 1); } catch {}
    });
  }, [theme, transparentBackground]);

  const {
    isSearchOpen, setIsSearchOpen, searchQuery, matchCase, useRegex, setSearchResult, searchResultText,
    handleSearchChange, handleToggleMatchCase, handleToggleRegex, handleFindNext, handleFindPrevious, handleCloseSearch,
  } = useTerminalSearch(instancesRef, activeTaskId);
  // 复制成功的短提示；上翻时「回到底部」按钮及是否有新输出
  const [notice, setNotice] = useState<string | null>(null);
  const noticeTimerRef = useRef<number | null>(null);
  const showNotice = (text: string) => {
    setNotice(text);
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => setNotice(null), 1200);
  };

  // 终端图片悬浮缩略图、刚粘贴图片底部预览条与居中放大灯箱
  const imageUrlCacheRef = useRef<Map<string, string>>(new Map());
  const [hoverImage, setHoverImage] = useState<HoverImageState | null>(null);
  const hoverShowTimerRef = useRef<number | null>(null);
  const hoverHideTimerRef = useRef<number | null>(null);
  const hoverSeqRef = useRef(0);
  const [pastedImagesByTask, setPastedImagesByTask] = useState<Record<string, PastedImageItem[]>>({});
  const [lightboxState, setLightboxState] = useState<{ items: LightboxImageItem[]; index: number } | null>(null);

  const resolveImageUrl = async (cwd: string, filePath: string): Promise<{ path: string; url: string } | null> => {
    const key = imagePathKey(filePath);
    const cached = imageUrlCacheRef.current.get(key);
    if (cached) {
      imageUrlCacheRef.current.delete(key);
      imageUrlCacheRef.current.set(key, cached);
      return { path: filePath, url: cached };
    }
    const granted = await window.electronAPI?.grantImagePreview?.(cwd, filePath);
    if (!granted?.url) return null;
    const finalKey = imagePathKey(granted.path);
    imageUrlCacheRef.current.delete(key);
    imageUrlCacheRef.current.delete(finalKey);
    imageUrlCacheRef.current.set(key, granted.url);
    imageUrlCacheRef.current.set(finalKey, granted.url);
    while (imageUrlCacheRef.current.size > 60) {
      const oldest = imageUrlCacheRef.current.keys().next().value;
      if (oldest === undefined) break;
      imageUrlCacheRef.current.delete(oldest);
    }
    return granted;
  };

  const clearHoverTimers = () => {
    if (hoverShowTimerRef.current) { window.clearTimeout(hoverShowTimerRef.current); hoverShowTimerRef.current = null; }
    if (hoverHideTimerRef.current) { window.clearTimeout(hoverHideTimerRef.current); hoverHideTimerRef.current = null; }
  };

  const dismissHoverImage = () => {
    clearHoverTimers();
    hoverSeqRef.current++;
    setHoverImage(null);
  };

  const scheduleHoverImage = (taskId: string, cwd: string, filePath: string, rawText: string, event: MouseEvent) => {
    const host = viewportRef.current;
    if (!host) return;
    if (hoverHideTimerRef.current) { window.clearTimeout(hoverHideTimerRef.current); hoverHideTimerRef.current = null; }
    if (hoverShowTimerRef.current) { window.clearTimeout(hoverShowTimerRef.current); hoverShowTimerRef.current = null; }
    const rect = host.getBoundingClientRect();
    const anchor = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    const container = { width: rect.width, height: rect.height };
    const seq = ++hoverSeqRef.current;
    const cached = imageUrlCacheRef.current.get(imagePathKey(filePath)) ?? null;
    const draft = instancesRef.current.get(taskId)?.draftText ?? '';
    const canDelete = canRemoveImageFromDraft(draft, [rawText, filePath]);
    hoverShowTimerRef.current = window.setTimeout(() => {
      if (hoverSeqRef.current !== seq) return;
      setHoverImage({ taskId, cwd, path: filePath, rawText, url: cached, canDelete, anchor, container });
      if (!cached) {
        void resolveImageUrl(cwd, filePath).then((granted) => {
          if (hoverSeqRef.current !== seq) return;
          if (!granted) { setHoverImage(null); return; }
          setHoverImage((prev) => prev && imagePathKey(prev.path) === imagePathKey(filePath)
            ? { ...prev, path: granted.path, url: granted.url }
            : prev);
        });
      }
    }, 100);
  };

  const scheduleHideHoverImage = (delayMs = 180) => {
    if (hoverShowTimerRef.current) { window.clearTimeout(hoverShowTimerRef.current); hoverShowTimerRef.current = null; }
    if (hoverHideTimerRef.current) window.clearTimeout(hoverHideTimerRef.current);
    hoverHideTimerRef.current = window.setTimeout(() => {
      hoverHideTimerRef.current = null;
      hoverSeqRef.current++;
      setHoverImage(null);
    }, delayMs);
  };

  const openImageLightbox = async (cwd: string, filePath: string, url?: string | null) => {
    dismissHoverImage();
    const resolvedUrl = url || (await resolveImageUrl(cwd, filePath))?.url;
    if (!resolvedUrl) {
      onPreviewFileRef.current?.(cwd, filePath);
      return;
    }
    setLightboxState({ items: [{ cwd, path: filePath, url: resolvedUrl }], index: 0 });
  };

  const rememberPastedImage = (taskId: string, cwd: string, filePath: string) => {
    if (!taskId || !filePath || !isImagePath(filePath)) return;
    void resolveImageUrl(cwd, filePath).then((granted) => {
      if (!granted) return;
      const item: PastedImageItem = {
        path: granted.path,
        name: imageFileName(granted.path),
        url: granted.url,
        addedAt: Date.now(),
      };
      setPastedImagesByTask((prev) => ({
        ...prev,
        [taskId]: upsertPastedImage(prev[taskId] ?? [], item),
      }));
    });
  };

  const clearPastedImages = (taskId: string) => {
    setPastedImagesByTask((prev) => {
      if (!prev[taskId] || prev[taskId].length === 0) return prev;
      const next = { ...prev };
      delete next[taskId];
      return next;
    });
  };

  const removeImageFromTerminalInput = (taskId: string, filePath: string, rawText?: string) => {
    dismissHoverImage();
    setPastedImagesByTask((prev) => {
      const list = prev[taskId];
      if (!list || list.length === 0) return prev;
      return { ...prev, [taskId]: removePastedImage(list, filePath) };
    });
    const instance = instancesRef.current.get(taskId);
    if (!instance) return;
    const plan = planDraftImageRemoval(instance.draftText, [rawText ?? '', filePath]);
    if (!plan) return;
    instance.inputVersion++;
    instance.draftText = plan.nextDraft;
    instance.hasDraft = plan.nextDraft.trim().length > 0;
    void writePty(taskId, plan.sequence);
    if (activeTaskIdRef.current === taskId && !hiddenRef.current) instance.term.focus();
    showNotice(t('已从输入框移除'));
  };

  const scheduleHoverImageRef = useRef(scheduleHoverImage);
  scheduleHoverImageRef.current = scheduleHoverImage;
  const scheduleHideHoverImageRef = useRef(scheduleHideHoverImage);
  scheduleHideHoverImageRef.current = scheduleHideHoverImage;
  const openImageLightboxRef = useRef(openImageLightbox);
  openImageLightboxRef.current = openImageLightbox;
  const rememberPastedImageRef = useRef(rememberPastedImage);
  rememberPastedImageRef.current = rememberPastedImage;
  const clearPastedImagesRef = useRef(clearPastedImages);
  clearPastedImagesRef.current = clearPastedImages;
  const [scrollState, setScrollState] = useState<{ up: boolean; fresh: boolean; canTop: boolean; altTop: boolean; altBottom: boolean }>({ up: false, fresh: false, canTop: false, altTop: false, altBottom: false });
  // 只关心当前显示的终端；回到底部时重置新输出标记
  const syncScrollState = (id: string) => {
    if (id !== activeTaskIdRef.current) return;
    const instance = instancesRef.current.get(id);
    if (!instance) return;
    const buf = instance.term.buffer.active;
    const up = buf.type === 'normal' && buf.viewportY < buf.baseY;
    if (!up) instance.bottomMark = buf.baseY;
    if (buf.type !== 'alternate') {
      instance.cancelAltTopScroll?.();
      if (instance.altScrollPos !== 'bottom') instance.altScrollPos = 'bottom';
    }
    // 视口上方确实有内容（不只是清屏留下的空行）时才可一键回到顶部；内容不足一屏不显示
    const canTop = buf.type === 'normal' && buf.baseY > 0 && buf.viewportY > 0 && hasContentAbove(buf, buf.viewportY);
    // 全屏备用屏 CLI 自己管理滚动、xterm 没有回滚区；已登记按键映射的 CLI（Claude Code / OpenCode）改为发送对应跳顶 / 跳底按键
    const altKeys = buf.type === 'alternate' ? altScrollKeysFor(tasksRef.current.find((task) => task.id === id)?.groupId) : null;
    const altTop = Boolean(altKeys) && instance.altScrollPos !== 'top';
    const altBottom = Boolean(altKeys) && instance.altScrollPos !== 'bottom';
    const next = { up, fresh: up && buf.baseY > instance.bottomMark, canTop, altTop, altBottom };
    setScrollState((prev) => (prev.up === next.up && prev.fresh === next.fresh && prev.canTop === next.canTop && prev.altTop === next.altTop && prev.altBottom === next.altBottom ? prev : next));
  };
  const readAltTopSignature = (term: Terminal) => {
    const buf = term.buffer.active;
    const rows = Math.min(8, term.rows);
    let out = '';
    for (let i = 0; i < rows; i++) {
      out += (buf.getLine(buf.viewportY + i)?.translateToString(true) ?? '') + '\n';
    }
    return out;
  };
  const scrollToTopInCli = () => {
    if (!activeTaskId) return;
    const taskId = activeTaskId;
    const keys = altScrollKeysFor(tasksRef.current.find((task) => task.id === taskId)?.groupId);
    if (!keys) return;
    const instance = instancesRef.current.get(taskId);
    if (!instance) {
      void writePty(taskId, keys.top);
      return;
    }
    instance.cancelAltTopScroll?.();
    instance.altScrollPos = 'top';
    syncScrollState(taskId);
    instance.term.focus();

    // Claude Code 等虚拟滚动 TUI 按需分批加载更早历史：单次 Ctrl+Home 只会跳到当前已加载块的顶部。
    // 每次发送后等待 160ms 比对屏幕顶部内容，只要仍在变化就自动补发下一次，直到画面稳定（真正到顶）再回弹。
    const MAX_STEPS = 16;
    const STEP_MS = 160;
    let step = 0;
    let timer: number | null = null;
    let cancelled = false;
    const cancel = () => {
      cancelled = true;
      if (timer !== null) {
        window.clearTimeout(timer);
        timer = null;
      }
      if (instance.cancelAltTopScroll === cancel) instance.cancelAltTopScroll = undefined;
    };
    instance.cancelAltTopScroll = cancel;

    const sendNext = () => {
      if (cancelled || instance.term.buffer.active.type !== 'alternate') {
        cancel();
        return;
      }
      const before = readAltTopSignature(instance.term);
      step++;
      void writePty(taskId, keys.top);
      timer = window.setTimeout(() => {
        timer = null;
        if (cancelled || instance.term.buffer.active.type !== 'alternate') {
          cancel();
          return;
        }
        const after = readAltTopSignature(instance.term);
        if (after !== before && step < MAX_STEPS) {
          sendNext();
          return;
        }
        cancel();
        // 跑满上限仍在变化说明超长会话尚未触顶，恢复双按钮方便用户继续点击冲顶
        if (after !== before && step >= MAX_STEPS) {
          instance.altScrollPos = 'middle';
          syncScrollState(taskId);
        }
        playTopBounce(instance.container);
      }, STEP_MS);
    };
    sendNext();
  };
  const scrollToBottomInCli = () => {
    if (!activeTaskId) return;
    const keys = altScrollKeysFor(tasksRef.current.find((task) => task.id === activeTaskId)?.groupId);
    if (!keys) return;
    const instance = instancesRef.current.get(activeTaskId);
    instance?.cancelAltTopScroll?.();
    if (instance) {
      // 备用屏 CLI 收到 Ctrl+End 会直接切到底部：同步在首帧重绘时（兜底 70ms）启动缓动滑入 + 触底回弹，避免先硬切再抖动
      let settled = false;
      let timer: number | null = null;
      let writeSub: { dispose(): void } | null = null;
      const cleanup = () => {
        if (timer !== null) {
          window.clearTimeout(timer);
          timer = null;
        }
        writeSub?.dispose();
        writeSub = null;
        if (instance.cancelAltTopScroll === cancel) instance.cancelAltTopScroll = undefined;
      };
      const cancel = () => {
        settled = true;
        cleanup();
      };
      const fire = () => {
        if (settled) return;
        settled = true;
        cleanup();
        playBottomGlide(instance.container);
      };
      instance.cancelAltTopScroll = cancel;
      writeSub = instance.term.onWriteParsed(() => fire());
      timer = window.setTimeout(fire, 70);
    }
    void writePty(activeTaskId, keys.bottom);
    if (instance) {
      instance.altScrollPos = 'bottom';
      syncScrollState(activeTaskId);
      instance.term.focus();
    }
  };
  const scrollToTop = () => {
    const instance = activeTaskId ? instancesRef.current.get(activeTaskId) : null;
    if (!instance) return;
    animateScrollToTop(instance.term, instance.container);
    instance.term.focus();
  };
  const scrollToBottom = () => {
    const instance = activeTaskId ? instancesRef.current.get(activeTaskId) : null;
    if (!instance) return;
    animateScrollToBottom(instance.term, instance.container);
    instance.term.focus();
  };
  useEffect(() => () => { if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current); }, []);
  const tasksRef = useRef(tasks);
  tasksRef.current = tasks;
  const paneKey = JSON.stringify(activeTaskId && panes?.includes(activeTaskId) ? panes : activeTaskId ? [activeTaskId] : []);
  const visibleIds = React.useMemo<string[]>(() => JSON.parse(paneKey), [paneKey]);
  const split = visibleIds.length > 1;
  const activeTaskIdRef = useRef(activeTaskId);
  activeTaskIdRef.current = activeTaskId;
  const { pendingPromptsRef, gatedTaskIds, cancelQueuedPrompt, noteQueuedPromptOutput, queuePromptOnReady, releaseQueuedPromptGate, isPromptGated, sendPromptToTask, hasUnsentInput } = useQueuedPrompts({
    instancesRef, tasksRef, activeTaskIdRef, hiddenRef, onQueuedPromptBlockedRef,
  });

  // 点过顶栏、侧栏按钮后焦点留在按钮上，直接打字进不了终端：此时按下可输入字符就把焦点交还当前终端。
  // 空格和回车留给按钮本身；有弹窗或菜单打开、焦点在输入框时不干预。
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (hiddenRef.current) return;
      if (e.ctrlKey || e.altKey || e.metaKey || e.defaultPrevented) return;
      if (!(e.key === 'Process' || (e.key.length === 1 && e.key !== ' '))) return;
      const active = document.activeElement;
      if (active && active !== document.body && active.tagName !== 'BUTTON') return;
      if (document.querySelector('[role="dialog"], [role="menu"]')) return;
      const taskId = activeTaskIdRef.current;
      if (taskId) instancesRef.current.get(taskId)?.term.focus();
    };
    // 上面的兜底在 keydown 时才转移焦点，输入法的组字可能已在按钮上开始，首个字会丢。
    // 因此鼠标点完按钮（非键盘聚焦）后就把焦点交还终端；打开了弹窗或菜单、焦点去了输入框时不干预。
    const onClick = (e: MouseEvent) => {
      if (e.detail === 0) return; // 键盘触发的 click（回车 / 空格），保留按钮焦点以便键盘操作
      window.setTimeout(() => {
        if (hiddenRef.current) return;
        const active = document.activeElement;
        if (!active) return;
        const isMusicRange = active.tagName === 'INPUT' && (active as HTMLInputElement).type === 'range' && Boolean(active.closest('[data-music-player]'));
        if (active.tagName !== 'BUTTON' && !isMusicRange) return;
        // 带 data-keep-focus 的按钮点完后还有键盘操作（如侧栏任务行的 F2 重命名、Alt+方向键排序），保留焦点
        if (active.closest('[data-keep-focus]')) return;
        if (document.querySelector('[role="dialog"], [role="menu"]')) return;
        const taskId = activeTaskIdRef.current;
        if (taskId) instancesRef.current.get(taskId)?.term.focus();
      }, 0);
    };
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('click', onClick, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('click', onClick, true);
    };
  }, []);

  // 链接需按住 Ctrl 才能点开：按住时容器加 ctrl-held，悬停链接才显示手型光标（见 index.css）
  useEffect(() => {
    const host = containerRef.current;
    const set = (held: boolean) => host?.classList.toggle('ctrl-held', held);
    const onKey = (e: KeyboardEvent) => set(e.ctrlKey);
    const onBlur = () => set(false);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('keyup', onKey, true);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('keyup', onKey, true);
      window.removeEventListener('blur', onBlur);
    };
  }, []);


  // 清理指定终端屏幕与主进程缓冲区，避免快捷键使用过期的活动任务 ID。
  const clearTerminal = (taskId: string) => {
    const instance = instancesRef.current.get(taskId);
    if (instance) {
      // 不在终端里追加提示文字：Claude / Codex 等 CLI 自己重绘界面，多出的行会让光标位置错位。
      instance.term.clear();
      window.electronAPI?.clearSessionBuffer?.(taskId);
      instance.term.focus();
    }
  };

  const clearActiveTerminal = () => {
    if (activeTaskId) clearTerminal(activeTaskId);
  };

  // 重启指定任务的 CLI 进程，未指定时为当前活动任务
  const restartActiveTerminal = async (taskId: string | null = activeTaskId, options?: RestartSessionOptions) => {
    if (!taskId) return undefined;
    cancelQueuedPrompt(taskId);
    const instance = instancesRef.current.get(taskId);
    if (instance) {
      // reset 而不是 clear：旧进程退出时可能停在备用屏、鼠标上报、隐藏光标或 bracketed paste 状态，
      // 这些模式不重置会带进新进程；同时丢弃旧进程尚未写入的积压输出
      if (instance.flushTimer) { clearTimeout(instance.flushTimer); instance.flushTimer = null; }
      instance.pendingData = '';
      instance.earlyChunks.length = 0;
      instance.snapshotLoaded = true;
      instance.pendingExitCode = undefined;
      instance.hasDraft = false;
      instance.draftText = '';
      instance.resetStoppedHint();
      instance.term.reset();
      instance.term.write(`\r\n\x1b[33m[OneAI] ${t('正在重启 CLI 会话进程...')}\x1b[0m\r\n`);
    }
    // 终端实例只在任务首次被选中时创建；没有实例时仍要重启底层进程，不能因此失败
    const result = options !== undefined
      ? await window.electronAPI?.restartSession?.(taskId, options)
      : await window.electronAPI?.restartSession?.(taskId);
    if (instance && taskId === activeTaskIdRef.current) instance.term.focus();
    return result || { success: false, error: t('重启接口不可用') };
  };

  // 导出或复制当前会话最近约 2 MiB 的文本
  const exportActiveTerminalLog = async (mode: 'copy' | 'save') => {
    if (!activeTaskId) return { success: false, error: t('无活动会话') };
    // 导出终端里实际渲染的文字。原始输出流里有 CLI 反复重绘的每一帧，直接去控制码会得到重复、错乱的文本；
    // 只有终端实例不存在时才回退到原始流。
    const instance = instancesRef.current.get(activeTaskId);
    let plainText: string;
    if (instance) {
      instance.flush();
      await new Promise<void>((resolve) => instance.term.write('', resolve));
      plainText = readTerminalText(instance.term);
    } else {
      const raw = (await window.electronAPI?.getSessionBuffer(activeTaskId)) || '';
      plainText = raw.replace(/\x1b(?:[@-Z\\-_]|\[[0-?]*[ -/]*[@-~])/g, '');
    }

    if (mode === 'copy') {
      try {
        if (window.electronAPI?.writeClipboardText) {
          const copied = await window.electronAPI.writeClipboardText(plainText);
          if (!copied) return { success: false, error: t('系统剪贴板拒绝写入') };
        } else {
          await navigator.clipboard.writeText(plainText);
        }
        return { success: true };
      } catch (err: any) {
        return { success: false, error: err?.message || String(err) };
      }
    } else {
      const activeTask = tasks.find((t) => t.id === activeTaskId);
      const safeTitle = (activeTask?.title || 'session').replace(/[^a-zA-Z0-9_\u4e00-\u9fa5-]/g, '_');
      const defaultName = `${safeTitle}-log-${Date.now()}.md`;
      const res = await window.electronAPI?.saveLogFile?.(defaultName, plainText);
      return res || { success: false, error: t('保存失败') };
    }
  };

  const insertTextToTerminal = async (taskId: string, text: string): Promise<boolean> => {
    if (!taskId || !text) return false;
    const instance = instancesRef.current.get(taskId);
    try {
      if (!instance) return await writePty(taskId, text) === true;
      const receipt: NonNullable<TerminalInstance['pasteReceipt']> = {};
      instance.pasteReceipt = receipt;
      try { instance.term.paste(text); } finally { instance.pasteReceipt = undefined; }
      const ok = await receipt.write === true;
      if (ok) {
        const insertedImg = extractSingleInsertedImagePath(text);
        const targetTask = insertedImg ? tasksRef.current.find((item) => item.id === taskId) : null;
        if (insertedImg && targetTask) rememberPastedImageRef.current(taskId, targetTask.cwd, insertedImg);
      }
      if (ok && activeTaskIdRef.current === taskId && !hiddenRef.current && instancesRef.current.get(taskId) === instance) instance.term.focus();
      return ok;
    } catch {
      return false;
    }
  };

  const insertPromptToTerminal = (taskId: string, prompt: TerminalPrompt): Promise<boolean> => {
    const multiline = instancesRef.current.get(taskId)?.term.modes.bracketedPasteMode === true;
    const task = tasksRef.current.find((item) => item.id === taskId);
    const formatted = task && prompt.forTerminalCwd ? prompt.forTerminalCwd(task.cwd) : prompt;
    return insertTextToTerminal(taskId, multiline ? formatted.multiline : formatted.singleLine);
  };

  const insertTextToActiveTerminal = (text: string): Promise<boolean> => {
    const id = activeTaskIdRef.current;
    return id ? insertTextToTerminal(id, text) : Promise.resolve(false);
  };

  const runCommandInActiveTerminal = async (taskId: string, command: string): Promise<boolean> => {
    const instance = instancesRef.current.get(taskId);
    if (!instance || activeTaskIdRef.current !== taskId || hiddenRef.current) return false;
    const inputVersion = ++instance.inputVersion;
    const input = instance.term.modes.bracketedPasteMode ? `\x1b[200~${command}\x1b[201~` : command;
    if (await writePty(taskId, input) !== true) return false;
    // Some CLI composers absorb Enter into a rapidly typed paste.
    await new Promise<void>((resolve) => window.setTimeout(resolve, 200));
    if (activeTaskIdRef.current !== taskId || hiddenRef.current || instancesRef.current.get(taskId) !== instance
      || instance.inputVersion !== inputVersion) return false;
    const submitted = await writePty(taskId, '\r');
    if (activeTaskIdRef.current === taskId && !hiddenRef.current) instance.term.focus();
    return submitted === true;
  };

  const readComposer = (instance: TerminalInstance) => {
    const buffer = instance.term.buffer.active;
    const cursor = buffer.baseY + buffer.cursorY + 1;
    return getLogicalLine(instance.term, cursor)?.text ?? '';
  };
  const getReviewWaitReason = (taskId: string, status: TaskSession['status']) => {
    const task = tasksRef.current.find((item) => item.id === taskId);
    const instance = instancesRef.current.get(taskId);
    if (!task || !instance || !instance.snapshotLoaded || instance.pendingData || pendingPromptsRef.current.has(taskId)) return 'unknown';
    return reviewWaitReason({
      cli: task.groupId, status, screen: readScreenLines(instance.term),
      cursorLine: readComposer(instance), bracketedPaste: instance.term.modes.bracketedPasteMode, hasDraft: instance.hasDraft,
    });
  };
  const submitConfirmedReview = async (taskId: string, prompt: string, sameSession: () => boolean): Promise<ReviewDeliveryResult> => {
    const instance = instancesRef.current.get(taskId);
    const task = tasksRef.current.find((item) => item.id === taskId);
    const write = window.electronAPI?.writeReviewInput;
    if (!instance || !task || !write || !canSubmitReviewPrompt(prompt) || !sameSession()) return 'retry';
    const syncScreen = async () => {
      const seq = instance.lastSeq;
      instance.flush();
      const flushed = await new Promise<boolean>((resolve) => {
        const timer = window.setTimeout(() => resolve(false), 500);
        instance.term.write('', () => { window.clearTimeout(timer); resolve(true); });
      });
      return flushed && seq === instance.lastSeq ? seq : null;
    };
    const readySeq = await syncScreen();
    if (readySeq === null || !sameSession() || instancesRef.current.get(taskId) !== instance
      || getReviewWaitReason(taskId, tasksRef.current.find((item) => item.id === taskId)?.status ?? 'stopped') !== null) return 'retry';
    const inputVersion = ++instance.inputVersion;
    instance.hasDraft = true;
    try {
      noteUserActivity(taskId);
      if (!await write(taskId, '\x1b[200~' + prompt + '\x1b[201~', readySeq)) {
        if (instance.inputVersion !== inputVersion) return 'interrupted';
        instance.hasDraft = false;
        return 'retry';
      }
      await new Promise<void>((resolve) => window.setTimeout(resolve, 300));
      if (!sameSession() || instancesRef.current.get(taskId) !== instance || instance.inputVersion !== inputVersion) return 'interrupted';
      const echoSeq = await syncScreen();
      const current = tasksRef.current.find((item) => item.id === taskId);
      const echo = reviewComposerText(task.groupId, readComposer(instance));
      if (echoSeq === null || !sameSession() || instancesRef.current.get(taskId) !== instance || instance.inputVersion !== inputVersion
        || pendingPromptsRef.current.has(taskId) || instance.pendingData || !instance.term.modes.bracketedPasteMode
        || (current?.status !== 'idle' && current?.status !== 'waiting') || reviewScreenBlocked(readScreenLines(instance.term))
        || echo?.replace(/\s+/g, ' ') !== prompt.trim().replace(/\s+/g, ' ')) return 'interrupted';
      if (!await write(taskId, '\r', echoSeq)) return 'interrupted';
      if (instance.inputVersion === inputVersion) {
        instance.hasDraft = false;
        instance.draftText = '';
      }
      return 'submitted';
    } catch { return 'interrupted'; }
  };


  // 暴露给外层 Topbar 控制
  useImperativeHandle(ref, () => ({
    openSearch: () => setIsSearchOpen(true),
    closeSearch: handleCloseSearch,
    clearActiveTerminal,
    restartActiveTerminal,
    exportActiveTerminalLog,
    insertTextToActiveTerminal,
    insertTextToTerminal,
    insertPromptToTerminal,
    runCommandInActiveTerminal,
    queuePromptOnReady,
    releasePromptGate: releaseQueuedPromptGate,
    isPromptGated,
    sendPromptToTask,
    hasUnsentInput,
    getReviewWaitReason,
    submitConfirmedReview,
    readScreenSnapshot: (taskId: string) => {
      const instance = instancesRef.current.get(taskId);
      return instance ? readScreenLines(instance.term) : null;
    },
  }));

  // 动态更新所有已有终端的字体大小、行高与光标样式，实时触发自适应排版
  useEffect(() => {
    instancesRef.current.forEach((instance) => {
      let changed = false;
      if (fontSize && instance.term.options.fontSize !== fontSize) {
        instance.term.options.fontSize = fontSize;
        changed = true;
      }
      if (lineHeight && instance.term.options.lineHeight !== lineHeight) {
        instance.term.options.lineHeight = lineHeight;
        changed = true;
      }
      if (cursorStyle && instance.term.options.cursorStyle !== cursorStyle) {
        instance.term.options.cursorStyle = cursorStyle;
      }
      if (cursorBlink !== undefined && instance.term.options.cursorBlink !== cursorBlink) {
        instance.term.options.cursorBlink = cursorBlink;
      }
      if (changed && !hiddenRef.current) {
        try {
          instance.fitAddon.fit();
        } catch {}
      }
    });
  }, [fontSize, lineHeight, cursorStyle, cursorBlink]);

  useEffect(() => {
    instancesRef.current.forEach(({ term }) => {
      term.options.smoothScrollDuration = smoothScroll ? SMOOTH_SCROLL_MS : 0;
    });
  }, [smoothScroll]);

  // 为每个任务维护一个独立的 xterm 实例，切换时仅更改 display: none / block
  useEffect(() => {
    if (!containerRef.current) return;

    const currentTaskIds = new Set(tasks.map((t) => t.id));

    // 1. 清理已被关闭的任务终端
    instancesRef.current.forEach((instance, id) => {
      if (!currentTaskIds.has(id)) {
        try {
          if (instance.flushTimer) clearTimeout(instance.flushTimer);
          instance.cancelAltTopScroll?.();
          instance.disposeImeAnchor?.();
          instance.disposeScrollListeners?.();
          instance.searchAddon?.dispose();
          instance.webglAddon?.dispose();
          disposeTerminalSafely(instance.term);
          instance.container.remove();
        } catch {
          // ignore
        }
        instancesRef.current.delete(id);
        cancelQueuedPrompt(id);
      }
    });
    for (const [id, pending] of [...pendingPromptsRef.current.entries()]) {
      if (currentTaskIds.has(id)) {
        pending.seenInTasks = true;
      } else if (pending.seenInTasks || Date.now() - pending.queuedAt > 5_000) {
        cancelQueuedPrompt(id);
      }
    }

    // 2. 按需创建：任务第一次被选中时才创建 xterm 实例（之后隐藏保活，不销毁）。
    //    启动时不为所有任务一次性创建，避免实例和 WebGL 上下文随任务数量线性增长；
    //    未创建实例期间的输出由主进程缓冲，创建时回放。
    const terminalHost = containerRef.current;
    tasks.forEach((task) => {
      if (visibleIds.includes(task.id) && !instancesRef.current.has(task.id)) {
        const termContainer = document.createElement('div');
        termContainer.id = `terminal-${task.id}`;
        termContainer.className = 'w-full h-full overflow-hidden flex-col justify-center';
        termContainer.dataset.pane = task.id;
        termContainer.style.display = 'flex';
        terminalHost.appendChild(termContainer);

        const openResolvedFileUri = (uri: string) => {
          const parsed = parseTerminalFileUri(uri);
          const resolve = window.electronAPI?.resolvePreviewPaths;
          if (!parsed || !resolve || !task.cwd) return;
          const roots = task.worktree?.folder && task.worktree.folder !== task.cwd
            ? [task.cwd, task.worktree.folder]
            : [task.cwd];
          void (async () => {
            for (const root of roots) {
              const hit = (await resolve(root, [parsed.file]).catch(() => []))?.[0];
              if (hit) {
                onPreviewFileRef.current?.(root, hit, parsed.line);
                return;
              }
            }
          })();
        };

        const term = new Terminal({
          theme: resolveXtermTheme(theme, transparentBackground),
          fontFamily: TERMINAL_FONT_FAMILY,
          fontSize,
          lineHeight,
          cursorBlink,
          cursorStyle,
          smoothScrollDuration: smoothScroll ? SMOOTH_SCROLL_MS : 0,
          cursorInactiveStyle: 'none',
          convertEol: false,
          allowTransparency: transparentBackground,
          scrollback: 5000,
          // Alt+单击默认会向 CLI 发一串方向键来「移动光标」，在自绘界面的 CLI 里会造成乱跳
          altClickMovesCursor: false,
          // 搜索高亮用到 registerDecoration，属于 xterm 的 proposed API，不开启会直接抛错
          allowProposedApi: true,
          linkHandler: {
            allowNonHttpProtocols: true,
            hover: (_e, uri) => {
              termContainer.title = parseTerminalFileUri(uri)
                ? t('单击打开并定位到文件树')
                : (linkClickRef.current ? t('单击打开') : t('按住 Ctrl 单击打开'));
            },
            leave: () => { termContainer.title = ''; },
            activate: (e, uri) => {
              if (parseTerminalFileUri(uri)) {
                if (e.ctrlKey || linkClickRef.current || (e.button === 0 && !term.hasSelection())) {
                  openResolvedFileUri(uri);
                }
                return;
              }
              if (!e.ctrlKey && !linkClickRef.current) return;
              if (!/^https?:\/\//i.test(uri)) return;
              if (window.electronAPI?.openExternal) {
                window.electronAPI.openExternal(uri);
              } else {
                window.open(uri, '_blank');
              }
            },
          },
          windowsPty: {
            backend: 'conpty',
            buildNumber: 26200,
          },
        });

        const fitAddon = new FitAddon();
        term.loadAddon(fitAddon);

        // 挂载官方搜索插件
        const searchAddon = new SearchAddon();
        term.loadAddon(searchAddon);
        searchAddon.onDidChangeResults(({ resultIndex, resultCount }) => {
          if (activeTaskIdRef.current === task.id) setSearchResult({ index: resultIndex, count: resultCount });
        });

        term.open(termContainer);

        // WebGL 渲染在终端显示时由下方的切换逻辑按需挂载，见 MAX_WEBGL_TERMINALS
        fitAddon.fit();

        const disposeImeAnchor = attachImeAnchor(term, termContainer, IME_ANCHOR_FINDERS[task.groupId] ?? findDrawnCursorAnchor);

        // 同一批次输出内两个 LinkProvider 共享同一行的逻辑行合并结果；路径存在性结果做 5 秒短时缓存，避免鼠标扫过时重复触发跨进程文件解析
        let parseEpoch = 0;
        let cachedLogical: { epoch: number; line: number; value: LogicalLine | null } | null = null;
        const getCachedLogicalLine = (bufferLineNumber: number): LogicalLine | null => {
          if (cachedLogical && cachedLogical.epoch === parseEpoch && cachedLogical.line === bufferLineNumber) {
            return cachedLogical.value;
          }
          const value = getLogicalLine(term, bufferLineNumber);
          cachedLogical = { epoch: parseEpoch, line: bufferLineNumber, value };
          return value;
        };
        const resolvedPathCache = new Map<string, { at: number; epoch: number; target: string | null }>();
        const PATH_CACHE_TTL_MS = 5_000;
        const NEGATIVE_CACHE_TTL_MS = 800;

        // 链接需按住 Ctrl 单击才打开，避免点终端聚焦或划选时误触；悬停时给出提示
        const linkHover = {
          hover: () => { termContainer.title = linkClickRef.current ? t('单击打开') : t('按住 Ctrl 单击打开'); },
          leave: () => { termContainer.title = ''; },
        };
        const fileLinkHover = {
          hover: () => { termContainer.title = t('单击打开并定位到文件树'); },
          leave: () => { termContainer.title = ''; },
        };

        // 注册超链接识别（支持 http://、https:// 等网页地址，Ctrl+单击拉起系统默认浏览器）
        term.registerLinkProvider({
          provideLinks(bufferLineNumber, callback) {
            try {
              const logical = getCachedLogicalLine(bufferLineNumber);
              if (!logical) {
                callback(undefined);
                return;
              }
              const urlRegex = /(https?:\/\/[^\s<>"'`]+)/g;
              const links: any[] = [];
              let match: RegExpExecArray | null;
              while ((match = urlRegex.exec(logical.text)) !== null) {
                const url = match[0];
                const range = matchToLinkRange(logical, match.index, url.length, bufferLineNumber);
                if (!range) continue;
                links.push({
                  text: url,
                  range,
                  ...linkHover,
                  activate: (e: MouseEvent, text: string) => {
                    if (!e.ctrlKey && !linkClickRef.current) return;
                    if (window.electronAPI?.openExternal) {
                      window.electronAPI.openExternal(text);
                    } else {
                      window.open(text, '_blank');
                    }
                  },
                });
              }
              callback(links.length > 0 ? links : undefined);
            } catch {
              callback(undefined);
            }
          },
        });

        // 识别任务工作目录内真实存在的文件路径（绝对或相对，可带 :行号[:列号] 或 (行号,列号)），点击在右侧预览面板打开
        term.registerLinkProvider({
          provideLinks(bufferLineNumber, callback) {
            const logical = getCachedLogicalLine(bufferLineNumber);
            const resolve = window.electronAPI?.resolvePreviewPaths;
            if (!logical || !resolve || !task.cwd) {
              callback(undefined);
              return;
            }
            const directCandidates = extractPathMatches(logical.text);
            const prevLogical = logical.startLine > 1 ? getCachedLogicalLine(logical.startLine - 1) : null;
            const nextLogical = logical.endLine < term.buffer.active.length ? getCachedLogicalLine(logical.endLine + 1) : null;
            const wrappedCandidates = extractWrappedPathMatches(
              prevLogical?.text ?? null,
              logical.text,
              nextLogical?.text ?? null,
              term.cols,
              directCandidates,
            );
            const candidates = [...directCandidates, ...wrappedCandidates];
            const found: Array<{ raw: string; file: string; line?: number; range: NonNullable<ReturnType<typeof matchToLinkRange>> }> = [];
            for (const item of candidates) {
              const range = matchToLinkRange(logical, item.start, item.length, bufferLineNumber);
              if (range) found.push({ raw: item.raw, file: item.file, line: item.line, range });
            }
            if (found.length === 0) {
              callback(undefined);
              return;
            }
            const now = performance.now();
            const reqEpoch = parseEpoch;
            const uncachedFiles: string[] = [];
            const seenUncached = new Set<string>();
            for (const item of found) {
              const hit = resolvedPathCache.get(item.file);
              const fresh = hit && (hit.target !== null
                ? now - hit.at <= PATH_CACHE_TTL_MS
                : hit.epoch === reqEpoch && now - hit.at <= NEGATIVE_CACHE_TTL_MS);
              if (fresh && hit) {
                resolvedPathCache.delete(item.file);
                resolvedPathCache.set(item.file, hit);
              } else if (!seenUncached.has(item.file)) {
                seenUncached.add(item.file);
                uncachedFiles.push(item.file);
              }
            }
            const buildLinks = () => found.flatMap((item) => {
              const target = resolvedPathCache.get(item.file)?.target;
              if (!target) return [];
              if (isImagePath(target)) {
                return [{
                  text: item.raw,
                  range: item.range,
                  hover: (e: MouseEvent) => {
                    termContainer.title = '';
                    scheduleHoverImageRef.current(task.id, task.cwd, target, item.raw, e);
                  },
                  leave: () => {
                    scheduleHideHoverImageRef.current();
                  },
                  activate: (e: MouseEvent) => {
                    if (e.ctrlKey || linkClickRef.current || (e.button === 0 && !term.hasSelection())) {
                      void openImageLightboxRef.current(task.cwd, target);
                    }
                  },
                }];
              }
              return [{
                text: item.raw,
                range: item.range,
                ...fileLinkHover,
                activate: (e: MouseEvent) => {
                  if (e.ctrlKey || linkClickRef.current || (e.button === 0 && !term.hasSelection())) {
                    onPreviewFileRef.current?.(task.cwd, target, item.line);
                  }
                },
              }];
            });
            if (uncachedFiles.length === 0) {
              const links = buildLinks();
              callback(links.length > 0 ? links : undefined);
              return;
            }
            resolve(task.cwd, uncachedFiles)
              .then((resolved) => {
                const stamp = performance.now();
                uncachedFiles.forEach((file, index) => {
                  resolvedPathCache.delete(file);
                  while (resolvedPathCache.size >= 256) {
                    const oldest = resolvedPathCache.keys().next().value;
                    if (oldest === undefined) break;
                    resolvedPathCache.delete(oldest);
                  }
                  resolvedPathCache.set(file, { at: stamp, epoch: reqEpoch, target: resolved[index] ?? null });
                });
                const links = buildLinks();
                callback(links.length > 0 ? links : undefined);
              })
              .catch(() => callback(undefined));
          },
        });

        // 绑定键盘输入并发送到 Electron 主进程
        // 进程已停止时输入会被丢弃：提示一次如何重启，之后再打字不重复提示，直到重新写入成功
        let stoppedHintShown = false;
        // 微信等输入法在右键粘贴、快捷键语音上屏时，同一段文本会经两条路径（compositionend 与 insertText、
        // term.paste 与原生 paste 事件）各进入 xterm 一次（issue #4）。短时间内完全相同的多字符文本只发送一次；
        // 方向键等转义序列可能合法地快速重复，不参与去重（括号粘贴除外）。
        let lastText = '';
        let lastTextAt = 0;
        term.onData((data) => {
          const receipt = instance.pasteReceipt;
          if (!receipt && data.length > 1 && (!data.startsWith('\x1b') || data.startsWith('\x1b[200~'))) {
            const now = performance.now();
            if (data === lastText && now - lastTextAt < DUPLICATE_INPUT_WINDOW_MS) return;
            lastText = data;
            lastTextAt = now;
          }
          // 焦点报告与设备/颜色/光标查询应答由 xterm 自动发送，不应算作用户手动输入而中断交接、审核或模型切换。
          const prevHasDraft = instance.hasDraft;
          const prevDraftText = instance.draftText;
          const submitting = !receipt && data === '\r' && prevHasDraft && !!prevDraftText.trim();
          const reportSubmit = (ok: boolean) => {
            if (submitting && instancesRef.current.get(task.id) === instance) flowInputRef.current?.(task.id, ok);
          };
          if (!isTerminalProtocolReply(data)) {
            instance.inputVersion++;
            instance.hasDraft = nextDraftState(instance.hasDraft, data);
            instance.draftText = nextDraftText(instance.draftText, data);
            if (term.buffer.active.type === 'alternate') {
              const altKeys = altScrollKeysFor(task.groupId);
              if (altKeys && data === altKeys.top && instance.altScrollPos !== 'top') {
                instance.altScrollPos = 'top';
                syncScrollState(task.id);
              } else if (altKeys && (data === '\x1b[5~' || data === '\x1b[5;2~') && instance.altScrollPos === 'bottom') {
                instance.cancelAltTopScroll?.();
                instance.altScrollPos = 'middle';
                syncScrollState(task.id);
              } else if (altKeys && (data === '\x1b[6~' || data === '\x1b[6;2~') && instance.altScrollPos === 'top') {
                instance.cancelAltTopScroll?.();
                instance.altScrollPos = 'middle';
                syncScrollState(task.id);
              } else if (instance.altScrollPos !== 'bottom' && ((altKeys && data === altKeys.bottom) || !data.startsWith('\x1b'))) {
                instance.cancelAltTopScroll?.();
                instance.altScrollPos = 'bottom';
                syncScrollState(task.id);
              }
            }
          }
          if (data === '\r' && !receipt) {
            clearPastedImagesRef.current(task.id);
            const cursorHidden = isTerminalCursorHidden(term);
            const cursorLine = cursorHidden
              ? ''
              : (getLogicalLine(term, term.buffer.active.baseY + term.buffer.active.cursorY + 1)?.text ?? '');
            const suffix = buildAutoAttachPromptSuffix({
              enabled: autoAttachActiveFileRef.current,
              cliGroupId: task.groupId,
              taskCwd: task.cwd,
              taskRootCwd: task.worktree?.folder,
              activeFile: activeOpenFileRef.current,
              hasDraft: prevHasDraft,
              bracketedPaste: term.modes.bracketedPasteMode === true,
              screenBlocked: reviewScreenBlocked(readScreenLines(term)),
              cursorLine,
              draftText: prevDraftText,
            });
            if (suffix) {
              const inputVersion = instance.inputVersion;
              void writePty(task.id, `\x1b[200~${suffix}\x1b[201~`)?.then((written) => {
                if (written === false) {
                  reportSubmit(false);
                  const status = tasksRef.current.find((item) => item.id === task.id)?.status;
                  if (!stoppedHintShown && (status === 'stopped' || status === 'error')) {
                    stoppedHintShown = true;
                    term.write(`\r\n\x1b[90m[OneAI] ${t('进程已停止，输入未发送。请点击顶栏的重启按钮重新启动。')}\x1b[0m\r\n`);
                  }
                  return;
                }
                stoppedHintShown = false;
                window.setTimeout(() => {
                  if (instancesRef.current.get(task.id) !== instance || instance.inputVersion !== inputVersion) {
                    reportSubmit(false);
                    return;
                  }
                  void writePty(task.id, '\r')?.then(ok => reportSubmit(ok === true)).catch(() => reportSubmit(false));
                }, 50);
              }).catch(() => reportSubmit(false));
              return;
            }
          }
          const write = writePty(task.id, data);
          if (receipt) {
            const version = instance.inputVersion;
            receipt.write = Promise.resolve(write).catch(() => false).then((written) => {
              if (written !== true && instance.inputVersion === version) {
                instance.hasDraft = prevHasDraft;
                instance.draftText = prevDraftText;
              }
              return written === true;
            });
          }
          void write?.then((written) => {
            reportSubmit(written === true);
            if (written === true && !receipt && instancesRef.current.get(task.id) === instance) {
              if (['\x03', '\x15', '\x04'].includes(data) || (prevDraftText && !instance.draftText && data === '\x7f')) {
                flowInputRef.current?.(task.id, false);
              }
            }
            if (written !== false) { stoppedHintShown = false; return; }
            const status = tasksRef.current.find((item) => item.id === task.id)?.status;
            if (stoppedHintShown || (status !== 'stopped' && status !== 'error')) return;
            stoppedHintShown = true;
            term.write(`\r\n\x1b[90m[OneAI] ${t('进程已停止，输入未发送。请点击顶栏的重启按钮重新启动。')}\x1b[0m\r\n`);
          }).catch(() => reportSubmit(false));
        });

        // 上翻查看历史时显示「回到底部」，并提示期间是否有新输出。
        // 注意：@xterm/xterm 的 Viewport 处理鼠标滚轮和拖动滚动条时会传 suppressScrollEvent: true，不会触发 term.onScroll，
        // 必须同时监听 .xterm-viewport 的原生 scroll 事件；监听注册在 term.open() 之后，会在 xterm 同步更新 viewportY 后立即执行。
        // 备用屏下则通过 wheel 方向感知上翻 / 下翻进入 middle 状态，同时提供回到顶部与回到底部。
        term.onScroll(() => syncScrollState(task.id));
        term.onWriteParsed(() => {
          parseEpoch++;
          syncScrollState(task.id);
        });
        const onViewportScroll = () => syncScrollState(task.id);
        const viewportEl = term.element?.querySelector<HTMLElement>('.xterm-viewport') ?? null;
        viewportEl?.addEventListener('scroll', onViewportScroll, { passive: true });
        const onAltWheel = (e: WheelEvent) => {
          if (e.deltaY === 0 || term.buffer.active.type !== 'alternate') return;
          if (!altScrollKeysFor(task.groupId)) return;
          instance.cancelAltTopScroll?.();
          const nextPos = e.deltaY < 0
            ? (instance.altScrollPos === 'bottom' ? 'middle' : instance.altScrollPos)
            : (instance.altScrollPos === 'top' ? 'middle' : instance.altScrollPos);
          if (nextPos !== instance.altScrollPos) {
            instance.altScrollPos = nextPos;
            syncScrollState(task.id);
          }
        };
        // 必须挂在捕获阶段（capture: true）：Claude Code 等备用屏 CLI 开启鼠标追踪时，xterm.js 会拦截子元素 .xterm 上的 wheel 并调用 e.stopPropagation()，冒泡阶段收不到事件
        termContainer.addEventListener('wheel', onAltWheel, { capture: true, passive: true });
        const disposeScrollListeners = () => {
          viewportEl?.removeEventListener('scroll', onViewportScroll);
          termContainer.removeEventListener('wheel', onAltWheel, { capture: true });
        };

        // 监听终端尺寸变更并同步 PTY
        term.onResize(({ cols, rows }) => {
          resizePty(task.id, cols, rows);
        });

        // 点击视窗任意位置自动聚焦
        termContainer.addEventListener('click', () => {
          term.focus();
        });

        // 复制划选文本到系统剪贴板
        const handleCopy = async (): Promise<boolean> => {
          if (term.hasSelection()) {
            const selectedText = term.getSelection();
            if (selectedText) {
              try {
                if (window.electronAPI?.writeClipboardText) {
                  await window.electronAPI.writeClipboardText(selectedText);
                } else {
                  await navigator.clipboard.writeText(selectedText);
                }
              } catch {
                try {
                  await navigator.clipboard.writeText(selectedText);
                } catch {}
              }
              term.clearSelection();
              showNotice(t('已复制'));
              return true;
            }
          }
          return false;
        };

        // 右键 / 快捷键粘贴是异步的：上一次还没写完时忽略新的请求，避免快速连点粘贴两次
        let pasting = false;
        const handlePaste = async () => {
          if (pasting) return;
          pasting = true;
          try {
            await pasteFromClipboard();
          } finally {
            pasting = false;
          }
        };

        const pasteFromClipboard = async () => {
          let failed = false;
          let readOk = false;
          try {
            if (window.electronAPI?.readPasteContent) {
              const res = await window.electronAPI.readPasteContent();
              readOk = true;
              if (res && res.content) {
                // term.paste 会按 CLI 是否启用 bracketed paste 包裹，并把换行归一，避免多行内容被逐行提交
                term.paste(res.content);
                if (res.isImage && res.filePath) {
                  resolvedPathCache.clear();
                  rememberPastedImageRef.current(task.id, task.cwd, res.filePath);
                }
                showNotice(res.type === 'image-path' ? t('已粘贴图片路径') : t('已粘贴'));
                return;
              }
            }
          } catch { failed = true; }
          // 主进程已正常读取但没有内容：剪贴板为空，不再回退（浏览器接口可能一直等待权限）
          if (readOk) { showNotice(t('剪贴板为空')); return; }

          // 回退到浏览器原生剪贴板 API
          try {
            const text = await navigator.clipboard.readText();
            if (text) {
              term.paste(text);
              showNotice(t('已粘贴'));
              return;
            }
          } catch { failed = true; }
          showNotice(failed ? t('粘贴失败') : t('剪贴板为空'));
        };

        // 右键交互（对齐 Windows Terminal 黄金标准）：
        // 1. 若当前有划选文本：右键执行复制并清除划选
        // 2. 若当前无划选文本：右键从剪贴板读取内容并粘贴进终端
        termContainer.addEventListener('contextmenu', async (e) => {
          e.preventDefault();
          if (term.hasSelection()) {
            await handleCopy();
          } else {
            await handlePaste();
          }
        });

        // 终端键盘事件拦截与快捷键增强
        term.attachCustomKeyEventHandler((e) => {
          if (e.type !== 'keydown') {
            return true;
          }

          // 0. Shift+Enter 换行：xterm 对 Enter 只区分 Alt，Shift+Enter 会和 Enter 一样直接提交。
          // 改发 ESC+CR（等同 Alt+Enter），多数 CLI 把它当作输入框内换行。
          // 纯系统终端（PowerShell / cmd）和自定义 CLI（可能是 REPL 或普通脚本）不一定认这个序列，保持原样；
          // 输入法组字时回车交给输入法上屏。
          if (task.groupId !== 'terminal' && !task.groupId.startsWith('custom-') && !e.isComposing
            && e.key === 'Enter' && e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey) {
            e.preventDefault();
            instance.inputVersion++;
            instance.hasDraft = true;
            instance.draftText = nextDraftText(instance.draftText, '\x1b\r');
            writePty(task.id, '\x1b\r');
            return false;
          }

          // 1. 搜索快捷键 Ctrl+Shift+F（Ctrl+F 留给 CLI）
          if (e.ctrlKey && e.shiftKey && !e.altKey && (e.key === 'f' || e.key === 'F')) {
            e.preventDefault();
            setIsSearchOpen(true);
            return false;
          }

          // 2. 清屏快捷键 Ctrl+Shift+K（Ctrl+K 是 readline「删到行尾」）
          if (e.ctrlKey && e.shiftKey && !e.altKey && (e.key === 'k' || e.key === 'K')) {
            e.preventDefault();
            clearTerminal(task.id);
            return false;
          }

          // 3. 复制快捷键支持：
          // - Ctrl+C（无 Shift）：若有划选文本，执行复制并阻止向 PTY 发送 SIGINT 中断信号；若无划选，放行发送中断信号
          // - Ctrl+Shift+C 或 Ctrl+Insert：终端标准复制
          if (e.ctrlKey && !e.shiftKey && !e.altKey && (e.key === 'c' || e.key === 'C')) {
            if (term.hasSelection()) {
              handleCopy();
              return false;
            }
            return true;
          }

          if (
            (e.ctrlKey && e.shiftKey && (e.key === 'c' || e.key === 'C')) ||
            (e.ctrlKey && e.key === 'Insert')
          ) {
            handleCopy();
            return false;
          }

          // 4. 粘贴快捷键支持：
          // - Ctrl+V / Ctrl+Shift+V
          // - Shift+Insert（传统终端粘贴）
          if (
            // 排除 Alt：部分键盘布局的 AltGr 等同 Ctrl+Alt，AltGr+V 不应当作粘贴
            (e.ctrlKey && !e.altKey && (e.key === 'v' || e.key === 'V')) ||
            (e.shiftKey && e.key === 'Insert')
          ) {
            // xterm 返回 false 时不会阻止默认行为，浏览器仍会触发原生 paste 事件，
            // xterm 的粘贴监听再写入一次 PTY，导致文本重复，因此这里必须 preventDefault。
            e.preventDefault();
            handlePaste();
            return false;
          }

          return true;
        });

        // 拖拽文件/图片到终端自动转换为文件路径
        termContainer.addEventListener('dragenter', (e) => {
          e.preventDefault();
          e.stopPropagation();
        });
        termContainer.addEventListener('dragover', (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (e.dataTransfer) {
            e.dataTransfer.dropEffect = 'copy';
          }
        });
        termContainer.addEventListener('drop', (e) => {
          e.preventDefault();
          e.stopPropagation();
          const files = e.dataTransfer?.files;
          if (files && files.length > 0) {
            const rawPaths: string[] = [];
            for (let i = 0; i < files.length; i++) {
              const file = files[i];
              let p = '';
              try {
                p = window.electronAPI?.getPathForFile ? window.electronAPI.getPathForFile(file) : ((file as any).path || '');
              } catch {
                p = (file as any).path || '';
              }
              if (p) rawPaths.push(p);
            }
            if (rawPaths.length > 0) {
              const quoted = rawPaths.map((p) => quoteTerminalPath(p, true));
              // 拖入的图片允许在预览面板打开，即使不在工作目录内；异步登记前后均清掉路径解析缓存以便立即识别为可点击链接
              resolvedPathCache.clear();
              const droppedImages = rawPaths.filter(isImagePath);
              void window.electronAPI?.allowDroppedPreview?.(rawPaths)
                ?.finally(() => {
                  resolvedPathCache.clear();
                  droppedImages.forEach((imgPath) => rememberPastedImageRef.current(task.id, task.cwd, imgPath));
                });
              // 走 paste 以遵循 CLI 的 bracketed paste；末尾补空格，接着打字不会粘在路径上
              term.paste(quoted.join(' ') + ' ');
              term.focus();
            }
          }
        });

        const instance: TerminalInstance = {
          inputVersion: 0,
          hasDraft: false,
          draftText: '',
          term,
          fitAddon,
          searchAddon,
          webglAddon: undefined,
          disposeImeAnchor,
          disposeScrollListeners,
          container: termContainer,
          pendingData: '',
          flushTimer: null,
          lastFlushAt: 0,
          bottomMark: 0,
          altScrollPos: 'bottom',
          snapshotLoaded: false,
          lastSeq: 0,
          earlyChunks: [],
          pendingExitCode: undefined,
          resetStoppedHint: () => { stoppedHintShown = false; },
          flush: () => {
            if (instance.flushTimer) {
              clearTimeout(instance.flushTimer);
              instance.flushTimer = null;
            }
            instance.lastFlushAt = performance.now();
            if (instance.pendingData) {
              const sanitized = sanitizeTerminalData(instance.pendingData);
              instance.pendingData = '';
              const consumedSeq = instance.lastSeq;
              instance.term.write(sanitized, () => window.electronAPI?.acknowledgeSession?.(task.id, consumedSeq));
            }
          },
        };

        instancesRef.current.set(task.id, instance);

        const replayEarlyChunks = () => {
          for (const { data, seq } of instance.earlyChunks.splice(0)) {
            const fresh = appendTerminalChunk(instance, data, seq);
            if (fresh) noteQueuedPromptOutput(task.id, fresh);
          }
          if (instance.pendingData) instance.flush();
        };
        // 拉取主进程快照（含序列号与存活状态），对加载窗口内到达的实时流按 seq 去重，并为秒退进程补打退出横幅
        const loadInitial = window.electronAPI?.getSessionSnapshot
          ? window.electronAPI.getSessionSnapshot(task.id)
          : window.electronAPI?.getSessionBuffer
            ? window.electronAPI.getSessionBuffer(task.id).then((buffer) => ({ buffer: buffer || '', seq: 0, alive: true, exitCode: undefined as number | undefined }))
            : null;
        if (!loadInitial) {
          instance.snapshotLoaded = true;
        } else {
          loadInitial.then((snap) => {
            if (instancesRef.current.get(task.id) !== instance) return;
            instance.snapshotLoaded = true;
            if (snap) {
              instance.lastSeq = snap.seq;
              if (snap.buffer) {
                term.write(sanitizeTerminalData(snap.buffer), () => window.electronAPI?.acknowledgeSession?.(task.id, snap.seq));
                noteQueuedPromptOutput(task.id, snap.buffer);
              }
            }
            replayEarlyChunks();
            const earlyExitCode = snap && !snap.alive && snap.exitCode !== undefined ? snap.exitCode : instance.pendingExitCode;
            instance.pendingExitCode = undefined;
            if (earlyExitCode !== undefined) {
              term.write(
                `\r\n\x1b[90m[OneAI] ${t('终端进程已退出 (退出码: {code})。可点击顶栏的重启按钮重新启动。', { code: earlyExitCode })}\x1b[0m\r\n`
              );
            }
          }).catch(() => {
            if (instancesRef.current.get(task.id) !== instance) return;
            instance.snapshotLoaded = true;
            replayEarlyChunks();
            if (instance.pendingExitCode !== undefined) {
              const code = instance.pendingExitCode;
              instance.pendingExitCode = undefined;
              term.write(
                `\r\n\x1b[90m[OneAI] ${t('终端进程已退出 (退出码: {code})。可点击顶栏的重启按钮重新启动。', { code })}\x1b[0m\r\n`
              );
            }
          });
        }
      }
    });

    // PTY 可能晚于 xterm 实例创建。任务状态变化（尤其 starting -> running）后
    // 再同步一次真实行列，避免 Kimi 重绘输入框时按默认 120 列发生横向回卷；
    // 后台其他任务或 running / idle / waiting 瞬态切换时不重复触发 fit 布局测量。
    if (activeTaskId && !hiddenRef.current) {
      const activeInstance = instancesRef.current.get(activeTaskId);
      if (activeInstance) {
        const rawStatus = tasks.find((task) => task.id === activeTaskId)?.status;
        const syncBucket = rawStatus === 'idle' || rawStatus === 'waiting' ? 'running' : rawStatus;
        const preKey = `${activeTaskId}:${syncBucket}`;
        if (!lastSizeSyncRef.current.startsWith(`${preKey}:`)) {
          requestAnimationFrame(() => {
            if (hiddenRef.current || instancesRef.current.get(activeTaskId) !== activeInstance) return;
            try {
              activeInstance.fitAddon.fit();
              const { cols, rows } = activeInstance.term;
              const key = `${preKey}:${cols}x${rows}`;
              if (lastSizeSyncRef.current === key) return;
              lastSizeSyncRef.current = key;
              resizePty(activeTaskId, cols, rows);
            } catch {
              // ignore
            }
          });
        }
      }
    }
    // 清理已关闭任务的粘贴图片预览条，防止残留
    setPastedImagesByTask((prev) => {
      const alive = new Set(tasks.map((item) => item.id));
      let changed = false;
      const next: Record<string, PastedImageItem[]> = {};
      for (const [id, list] of Object.entries(prev)) {
        if (alive.has(id)) next[id] = list;
        else changed = true;
      }
      return changed ? next : prev;
    });
  }, [tasks, activeTaskId, visibleIds]);

  // 启动失败时把原因写进终端区，避免只剩空白；同一条错误只打印一次
  const printedErrorsRef = useRef<Map<string, string>>(new Map());
  useEffect(() => {
    tasks.forEach((task) => {
      const instance = instancesRef.current.get(task.id);
      if (!instance) return;
      if (task.status === 'error' && task.errorMessage) {
        if (printedErrorsRef.current.get(task.id) === task.errorMessage) return;
        printedErrorsRef.current.set(task.id, task.errorMessage);
        instance.term.write(`\r\n\x1b[31m[OneAI] ${t('启动失败：{reason}', { reason: task.errorMessage ?? '' })}\x1b[0m\r\n`);
      } else if (task.status !== 'error') {
        printedErrorsRef.current.delete(task.id);
      }
    });
  }, [tasks, activeTaskId]);

  // 最近显示过的终端，越靠前越新；用来决定哪些隐藏终端保留 WebGL
  const recentShownRef = useRef<string[]>([]);
  const attachWebgl = (instance: TerminalInstance) => {
    if (instance.webglAddon) return;
    try {
      const addon = new WebglAddon();
      addon.onContextLoss(() => {
        addon.dispose();
        if (instance.webglAddon === addon) instance.webglAddon = undefined;
      });
      instance.term.loadAddon(addon);
      instance.webglAddon = addon;
    } catch (e) {
      console.warn('[OneAI] WebglAddon failed to load, fallback to DOM renderer:', e);
    }
  };

  // 当活动激活任务变化时，显示对应终端，隐藏其他终端，并自动 fit 和 focus
  useEffect(() => {
    dismissHoverImage();
    if (activeTaskId && instancesRef.current.has(activeTaskId)) {
      recentShownRef.current = [activeTaskId, ...recentShownRef.current.filter((id) => id !== activeTaskId && instancesRef.current.has(id))];
      attachWebgl(instancesRef.current.get(activeTaskId)!);
      for (const id of recentShownRef.current.slice(MAX_WEBGL_TERMINALS)) {
        const stale = instancesRef.current.get(id);
        if (stale?.webglAddon) {
          stale.webglAddon.dispose();
          stale.webglAddon = undefined;
        }
      }
    }
    if (activeTaskId) syncScrollState(activeTaskId);
    else setScrollState({ up: false, fresh: false, canTop: false, altTop: false, altBottom: false });
    instancesRef.current.forEach((instance, id) => {
      const isCurrent = id === activeTaskId;
      const index = visibleIds.indexOf(id);
      instance.container.style.display = index >= 0 ? 'flex' : 'none';
      instance.container.style.order = String(index);
      instance.container.style.padding = split ? '26px 8px 4px' : '';

      if (isCurrent && !hiddenRef.current) {
        // 先按当前容器尺寸 fit，再写入隐藏期间攒下的输出，避免按旧宽度排版后再回卷
        try { instance.fitAddon.fit(); } catch { /* ignore */ }
        instance.flush();
        setTimeout(() => {
          if (hiddenRef.current || activeTaskIdRef.current !== id || instancesRef.current.get(id) !== instance) return;
          try {
            instance.fitAddon.fit();
            // 鼠标刚点中目标任务行时保留其焦点以便 F2 重命名 / Alt+方向键排序；通过快捷键从别处切来时聚焦终端
            const keepOnTarget = document.activeElement?.closest(`[data-task-id="${CSS.escape(id)}"]`)?.querySelector('[data-keep-focus]') === document.activeElement;
            if (!keepOnTarget) instance.term.focus();
            instance.term.refresh(0, instance.term.rows - 1);
            const { cols, rows } = instance.term;
            resizePty(id, cols, rows);
          } catch {
            // ignore
          }
        }, 50);
      }
    });
  }, [activeTaskId, visibleIds, stacked]);

  // 从整屏视图（如 Dashboard）切回终端时，容器由 display:none 恢复可见，重新 fit 并同步行列
  const prevHiddenRef = useRef(hidden);
  useEffect(() => {
    const wasHidden = prevHiddenRef.current;
    prevHiddenRef.current = hidden;
    if (!wasHidden || hidden || !activeTaskId) return;
    const instance = instancesRef.current.get(activeTaskId);
    if (!instance) return;
    try { instance.fitAddon.fit(); } catch { /* ignore */ }
    // 先把新行列同步给 PTY 再写入隐藏期间攒下的输出：CLI 尽早按新宽度重绘，减少窄栏展开时的错位
    let syncedSize = '';
    try {
      const { cols, rows } = instance.term;
      syncedSize = `${cols}x${rows}`;
      resizePty(activeTaskId, cols, rows);
    } catch { /* ignore */ }
    instance.flush();
    const timer = setTimeout(() => {
      if (hiddenRef.current || instancesRef.current.get(activeTaskId) !== instance) return;
      try {
        instance.fitAddon.fit();
        const keepOnTarget = document.activeElement?.closest(`[data-task-id="${CSS.escape(activeTaskId)}"]`)?.querySelector('[data-keep-focus]') === document.activeElement;
        if (!keepOnTarget) instance.term.focus();
        instance.term.refresh(0, instance.term.rows - 1);
        const { cols, rows } = instance.term;
        // 布局在 50ms 内又变化时才再次同步，避免与上面的同步重复触发 CLI 重绘
        if (`${cols}x${rows}` !== syncedSize) resizePty(activeTaskId, cols, rows);
      } catch { /* ignore */ }
    }, 50);
    return () => clearTimeout(timer);
  }, [hidden, activeTaskId]);

  // 水平内边距切换（全宽 <-> 三栏右侧窄栏）时重新计算列数并同步 PTY
  const prevCompactPaddingRef = useRef(compactPadding);
  const paddingPrevHiddenRef = useRef(hidden);
  useEffect(() => {
    const paddingChanged = prevCompactPaddingRef.current !== compactPadding;
    const shownNow = paddingPrevHiddenRef.current && !hidden;
    prevCompactPaddingRef.current = compactPadding;
    paddingPrevHiddenRef.current = hidden;
    // 与 hidden 同一次提交变化（右侧 CLI 面板由收起变展开）时，已由上面的 effect 按新内边距 fit 并同步 PTY
    if (!paddingChanged || shownNow) return;
    if (hiddenRef.current || !activeTaskId) return;
    const instance = instancesRef.current.get(activeTaskId);
    if (!instance) return;
    const timer = setTimeout(() => {
      if (hiddenRef.current || instancesRef.current.get(activeTaskId) !== instance) return;
      try {
        instance.fitAddon.fit();
        const { cols, rows } = instance.term;
        resizePty(activeTaskId, cols, rows);
      } catch { /* ignore */ }
    }, 50);
    return () => clearTimeout(timer);
  }, [compactPadding, activeTaskId, hidden]);

  // 监听来自 Electron 主进程的 PTY stdout 数据流，通过微帧缓冲合并写入对应终端
  useEffect(() => {
    const unsubData = window.electronAPI?.onSessionData(({ id, data, seq }) => {
      const instance = instancesRef.current.get(id);
      if (!instance) noteQueuedPromptOutput(id, data);
      else {
        if (!instance.snapshotLoaded) {
          instance.earlyChunks.push({ data, seq });
          return;
        }
        const fresh = appendTerminalChunk(instance, data, seq);
        if (!fresh) return;
        noteQueuedPromptOutput(id, fresh);

        // 隐藏的终端（含被 Dashboard 覆盖时）不需要逐帧呈现：攒 250ms 再写入，减少后台高输出任务的写入与解析调度；
        // 积压超过 1 MiB 时立即写入，避免字符串无限增长。切换显示时会立即写入剩余数据。
        if (hiddenRef.current || instance.container.style.display === 'none') {
          if (instance.pendingData.length > HIDDEN_FLUSH_MAX_LENGTH) instance.flush();
          else if (!instance.flushTimer) instance.flushTimer = setTimeout(() => instance.flush(), HIDDEN_FLUSH_DELAY_MS);
          return;
        }

        const lastSyncStart = instance.pendingData.lastIndexOf('\x1b[?2026h');
        const inSync = lastSyncStart >= 0 && lastSyncStart > instance.pendingData.lastIndexOf('\x1b[?2026l');
        const delay = inSync ? 25 : 16;

        // 先写一次再合并：距上次写入已超过一帧的小块输出（典型是打字回显）立即写入，不额外等 16ms；
        // 一帧内连续到达的输出和同步输出（?2026h 未闭合）仍按原来的延时合并，避免半帧重绘
        if (!instance.flushTimer && !inSync && instance.pendingData.length <= ECHO_FLUSH_MAX_LENGTH
          && performance.now() - instance.lastFlushAt >= delay) {
          instance.flush();
          return;
        }

        if (!instance.flushTimer) {
          instance.flushTimer = setTimeout(() => {
            instance.flush();
          }, delay);
        }
      }
    });

    const unsubExit = window.electronAPI?.onSessionExit(({ id, exitCode }) => {
      cancelQueuedPrompt(id);
      const instance = instancesRef.current.get(id);
      if (!instance) return;
      if (!instance.snapshotLoaded) {
        instance.pendingExitCode = exitCode;
        return;
      }
      if (instance.pendingData) instance.flush();
      instance.term.write(
        `\r\n\x1b[90m[OneAI] ${t('终端进程已退出 (退出码: {code})。可点击顶栏的重启按钮重新启动。', { code: exitCode })}\x1b[0m\r\n`
      );
    });

    return () => {
      clearHoverTimers();
      unsubData?.();
      unsubExit?.();
      for (const taskId of [...pendingPromptsRef.current.keys()]) cancelQueuedPrompt(taskId);
      instancesRef.current.forEach((instance) => {
        try {
          if (instance.flushTimer) {
            clearTimeout(instance.flushTimer);
            instance.flushTimer = null;
          }
          instance.cancelAltTopScroll?.();
          instance.disposeImeAnchor?.();
          instance.disposeScrollListeners?.();
          instance.searchAddon?.dispose();
          instance.webglAddon?.dispose();
          disposeTerminalSafely(instance.term);
          instance.container.remove();
        } catch {
          // ignore
        }
      });
      instancesRef.current.clear();
    };
  }, []);

  // 监听视窗容器尺寸变化，自适应重算当前活动终端
  useEffect(() => {
    if (!containerRef.current) return;

    let resizeTimer: NodeJS.Timeout | null = null;
    const sizes = new Map<string, string>();

    const resizeObserver = new ResizeObserver(() => {
      if (resizeTimer) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (hiddenRef.current || !containerRef.current || containerRef.current.clientWidth === 0) return;
        for (const id of visibleIds) {
          const instance = instancesRef.current.get(id);
          if (instance) {
            try {
              instance.fitAddon.fit();
              const { cols, rows } = instance.term;
              if (sizes.get(id) !== `${cols}x${rows}`) {
                sizes.set(id, `${cols}x${rows}`);
                instance.flush();
                resizePty(id, cols, rows);
              }
            } catch {
              // ignore
            }
          }
        }
      }, 100);
    });

    resizeObserver.observe(containerRef.current);
    return () => {
      if (resizeTimer) clearTimeout(resizeTimer);
      resizeObserver.disconnect();
    };
  }, [visibleIds, stacked, hidden, compactPadding]);

  const activeTask = activeTaskId ? tasks.find((task) => task.id === activeTaskId) : null;
  const activePastedImages = activeTaskId && !hidden ? (pastedImagesByTask[activeTaskId] ?? []) : [];

  return (
    <main ref={viewportRef} className="flex-1 min-w-0 h-full w-full bg-canvas relative overflow-hidden">
      {/* 终端内悬浮关键字搜索栏 */}
      <TerminalSearchBar
        isOpen={Boolean(activeTaskId) && isSearchOpen}
        searchQuery={searchQuery}
        onSearchChange={handleSearchChange}
        onFindNext={handleFindNext}
        onFindPrevious={handleFindPrevious}
        onClose={handleCloseSearch}
        matchCase={matchCase}
        onToggleMatchCase={handleToggleMatchCase}
        useRegex={useRegex}
        onToggleRegex={handleToggleRegex}
        resultText={searchResultText}
      />

      {activeTaskId && !hidden && gatedTaskIds.has(activeTaskId) && (
        <QueuedPromptGateBar onSendNow={() => releaseQueuedPromptGate(activeTaskId)} />
      )}

      {/* 留白加在外层容器上，不能加在 .xterm 上 */}
      <div ref={containerRef} className={`term-host w-full h-full overflow-hidden ${split ? 'gap-px bg-line/70 [&>div]:bg-canvas' : compactPadding ? 'py-2 px-3' : 'py-2 px-6'}`}
        onPointerDownCapture={event => {
          const id = (event.target as HTMLElement).closest<HTMLElement>('[data-pane]')?.dataset.pane;
          if (id && id !== activeTaskId) onPaneSelect?.(id);
        }}
        style={{ display: !tasks.length ? 'none' : split ? 'grid' : 'block',
          gridTemplateColumns: stacked ? '1fr' : 'repeat(2,minmax(0,1fr))',
          gridTemplateRows: stacked || visibleIds.length > 2 ? 'repeat(2,minmax(0,1fr))' : 'minmax(0,1fr)' }} />
      {split && visibleIds.map((id, i) => {
        const paneTask = tasks.find(task => task.id === id);
        const isFocused = activeTaskId === id;
        const dotClass = paneTask ? TASK_STATUS_META[paneTask.status].dot : 'bg-fg-faint';
        return (
          <button
            key={id}
            type="button"
            data-active={isFocused ? 'true' : undefined}
            title={paneTask ? `${paneTask.title} · ${paneTask.groupId} · ${paneTask.cwd}` : id}
            onClick={() => onPaneSelect?.(id)}
            className="split-pane-bar text-left text-2xs"
            style={{ left: stacked || i % 2 === 0 ? 0 : '50%', width: stacked ? '100%' : '50%', top: (stacked ? i : Math.floor(i / 2)) * 50 + '%' }}
          >
            <span className="split-pane-index" aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>
            <span className={`split-pane-dot ${dotClass}`} aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate font-medium">{paneTask?.title}</span>
            {paneTask && <span className="shrink-0 font-mono text-[10px] uppercase tracking-wider text-fg-subtle">{paneTask.groupId}</span>}
          </button>
        );
      })}
      {/* 回到顶部 / 回到底部：右下角的圆形图标，右边缘与状态栏的日期文字对齐；两者同时出现时回到顶部叠在上方 */}
      {(scrollState.canTop || scrollState.altTop) && (
        <button
          type="button"
          data-terminal-scroll-top
          onMouseDown={(e) => e.preventDefault()}
          onClick={scrollState.canTop ? scrollToTop : scrollToTopInCli}
          title={t('回到顶部')}
          aria-label={t('回到顶部')}
          className={`terminal-gutter-btn ${scrollState.up || scrollState.altBottom ? 'bottom-11' : 'bottom-2'}`}
        >
          <ArrowUp size={16} />
        </button>
      )}
      {(scrollState.up || scrollState.altBottom) && (
        <button
          type="button"
          data-terminal-scroll-bottom
          onMouseDown={(e) => e.preventDefault()}
          onClick={scrollState.up ? scrollToBottom : scrollToBottomInCli}
          title={scrollState.fresh ? t('有新输出，回到底部') : t('回到底部')}
          aria-label={scrollState.fresh ? t('有新输出，回到底部') : t('回到底部')}
          className={`terminal-gutter-btn bottom-2 ${scrollState.fresh ? 'border-accent/60 text-accent' : ''}`}
        >
          <ArrowDown size={16} />
          {scrollState.fresh && <span className="absolute -right-0.5 -top-0.5 h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />}
        </button>
      )}
      {activeTaskId && !hidden && hoverImage && (
        <TerminalImageHoverCard
          hover={hoverImage}
          onMouseEnter={() => {
            if (hoverHideTimerRef.current) { window.clearTimeout(hoverHideTimerRef.current); hoverHideTimerRef.current = null; }
          }}
          onMouseLeave={() => scheduleHideHoverImage(120)}
          onOpenLightbox={() => { void openImageLightbox(hoverImage.cwd, hoverImage.path, hoverImage.url); }}
          onDelete={() => removeImageFromTerminalInput(hoverImage.taskId, hoverImage.path, hoverImage.rawText)}
        />
      )}
      {activeTask && activePastedImages.length > 0 && (
        <TerminalPastedImageTray
          items={activePastedImages}
          onPreview={(idx) => {
            dismissHoverImage();
            setLightboxState({
              items: activePastedImages.map((item) => ({ cwd: activeTask.cwd, path: item.path, url: item.url })),
              index: idx,
            });
          }}
          onRemove={(targetPath) => removeImageFromTerminalInput(activeTask.id, targetPath)}
          onDismiss={() => clearPastedImages(activeTask.id)}
        />
      )}
      {lightboxState && (
        <TerminalImageLightbox
          items={lightboxState.items}
          index={lightboxState.index}
          onIndexChange={(nextIndex) => setLightboxState((prev) => prev ? { ...prev, index: nextIndex } : null)}
          onClose={() => setLightboxState(null)}
          onOpenInSidePanel={onPreviewFile}
        />
      )}
      {activeTaskId && notice && (
        <div role="status" className={`pointer-events-none absolute left-1/2 z-20 -translate-x-1/2 rounded-full border border-line-strong bg-elevated/95 px-3 py-1 text-xs text-fg shadow-lg backdrop-blur ${activePastedImages.length > 0 ? 'bottom-16' : 'bottom-4'}`}>
          {notice}
        </div>
      )}
      {/* 没有可显示的活动任务时（含任务都在隐藏分组、或未选中任何任务）显示启动引导，避免中间空白 */}
      {!tasks.some((task) => task.id === activeTaskId) && (
        <div className="home-viewport absolute inset-0 flex flex-col items-center justify-center overflow-y-auto overflow-x-hidden p-6 select-none">
          {emptyState || <p className="text-sm text-fg-faint">{t('暂无运行中的 CLI 任务')}</p>}
        </div>
      )}
    </main>
  );
}));

TerminalViewport.displayName = 'TerminalViewport';

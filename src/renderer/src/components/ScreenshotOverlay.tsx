import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Check, ChevronDown, Copy, Download, ScrollText, SendHorizontal, X } from 'lucide-react';
import type { ScreenshotRect } from '../types';
import type { ScreenshotSendGroup } from '../screenshotTargets';
import { ScreenshotTaskMenu } from './ScreenshotTaskMenu';
import { LongShotWheelGate, wheelDeltaPx } from '../longScreenshot';
import { t } from '../i18n';

/**
 * OneAI 窗口内的区域截图与长截图。
 * 遮罩只画在选区外面（选区边框也画在外侧），所以截取选区时不会把遮罩截进去；
 * 工具条放不到选区外时，截取期间临时隐藏。长截图时遮罩不拦鼠标，滚轮直接滚动下面的内容，
 * 每次滚动后连续请求主进程截取同一选区并拼接；两帧之间放行的滚动量有上限（LongShotWheelGate），滚得再快也能接上。
 */

type Phase = 'select' | 'selected' | 'long' | 'busy' | 'done';
type Action = 'copy' | 'save' | 'task';
interface LongCaptureResult { ok: boolean; status?: 'appended' | 'same' | 'lost' | 'full'; height?: number; error?: string }

interface Props {
  canSendToTask: boolean;
  /** 其他仍在运行、可以接收截图的任务（按文件夹分组） */
  sendTargets: ScreenshotSendGroup[];
  /** taskId 为空时发送到当前任务 */
  onSendToTask: (filePath: string, taskId?: string) => void;
  onClose: () => void;
}

const MIN_SIZE = 8;
const TOOLBAR_GAP = 8;
/** 最后一次滚轮之后继续截取的时长，覆盖平滑滚动的收尾 */
const SCROLL_IDLE_MS = 450;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const nextFrames = () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));

function normalize(a: { x: number; y: number }, b: { x: number; y: number }): ScreenshotRect {
  const clampX = (v: number) => Math.max(0, Math.min(window.innerWidth, v));
  const clampY = (v: number) => Math.max(0, Math.min(window.innerHeight, v));
  const x1 = clampX(Math.min(a.x, b.x));
  const y1 = clampY(Math.min(a.y, b.y));
  return { x: x1, y: y1, width: clampX(Math.max(a.x, b.x)) - x1, height: clampY(Math.max(a.y, b.y)) - y1 };
}

function ToolButton({ icon, label, onClick, disabled, accent }: { icon: ReactNode; label: string; onClick: () => void; disabled?: boolean; accent?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={label}
      className={`inline-flex h-7 shrink-0 items-center gap-1.5 rounded-lg px-2 text-2xs transition-colors duration-150 enabled:hover:bg-hover/85 enabled:hover:text-fg disabled:cursor-not-allowed disabled:opacity-40 ${accent ? 'text-fg' : 'text-fg-muted'}`}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}

export function ScreenshotOverlay({ canSendToTask, sendTargets, onSendToTask, onClose }: Props) {
  const api = window.electronAPI;
  const [phase, setPhase] = useState<Phase>('select');
  const [rect, setRect] = useState<ScreenshotRect | null>(null);
  const [hideToolbar, setHideToolbar] = useState(false);
  const [longHeight, setLongHeight] = useState(0);
  const [hint, setHint] = useState('');
  const [doneText, setDoneText] = useState('');
  const [toolbarSize, setToolbarSize] = useState({ width: 420, height: 36 });
  const toolbarRef = useRef<HTMLDivElement>(null);
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const lastWheelRef = useRef(0);
  const loopingRef = useRef(false);
  const wheelGateRef = useRef<LongShotWheelGate | null>(null);
  const disposedRef = useRef(false);
  const toolbarInsideRef = useRef(false);
  const [menuOpen, setMenuOpenState] = useState(false);
  const [menuIndex, setMenuIndexState] = useState(0);
  const targetList = sendTargets.flatMap((group) => group.tasks);
  // 键盘处理读 ref：连续按键时不必等重新渲染
  const menuRef = useRef({ open: false, index: 0, ids: [] as string[] });
  menuRef.current.ids = targetList.map((task) => task.id);
  const setMenuOpen = useCallback((open: boolean) => {
    menuRef.current.open = open;
    setMenuOpenState(open);
  }, []);
  const setMenuIndex = useCallback((index: number) => {
    menuRef.current.index = index;
    setMenuIndexState(index);
  }, []);

  useEffect(() => () => {
    disposedRef.current = true;
    delete document.documentElement.dataset.screenshotLong;
  }, []);

  const cancel = useCallback(() => {
    void api?.screenshotCancel?.();
    onClose();
  }, [api, onClose]);

  // 截图期间键盘只用于截图：Esc 取消，Enter 复制，其余按键不传给终端
  const finishRef = useRef<(action: Action, targetId?: string) => void>(() => {});
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.type !== 'keydown') return;
      // 菜单打开时：方向键选择、Enter 发送、Esc 只关菜单
      const menu = menuRef.current;
      if (menu.open && menu.ids.length > 0) {
        if (e.key === 'ArrowDown') setMenuIndex((menu.index + 1) % menu.ids.length);
        else if (e.key === 'ArrowUp') setMenuIndex((menu.index - 1 + menu.ids.length) % menu.ids.length);
        else if (e.key === 'Enter') finishRef.current('task', menu.ids[menu.index]);
        else if (e.key === 'Escape') setMenuOpen(false);
        return;
      }
      if (e.key === 'Escape') cancel();
      else if (e.key === 'Enter' && (phaseRef.current === 'selected' || phaseRef.current === 'long')) finishRef.current('copy');
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('keyup', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('keyup', onKey, true);
    };
  }, [cancel]);

  // 框选：按下开始，移动与松开在 window 上监听，拖出窗口也能收尾
  const onMouseDown = (e: React.MouseEvent) => {
    if (phase !== 'select' && phase !== 'selected') return;
    if (e.button === 2) {
      if (rect) { setRect(null); setPhase('select'); } else cancel();
      return;
    }
    if (e.button !== 0) return;
    dragStartRef.current = { x: e.clientX, y: e.clientY };
    setRect({ x: e.clientX, y: e.clientY, width: 0, height: 0 });
    setPhase('select');
    setHint('');
  };
  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      const start = dragStartRef.current;
      if (start) setRect(normalize(start, { x: e.clientX, y: e.clientY }));
    };
    const onUp = (e: MouseEvent) => {
      const start = dragStartRef.current;
      if (!start) return;
      dragStartRef.current = null;
      const next = normalize(start, { x: e.clientX, y: e.clientY });
      if (next.width < MIN_SIZE || next.height < MIN_SIZE) {
        setRect(null);
        return;
      }
      setRect(next);
      setPhase('selected');
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, []);

  useLayoutEffect(() => {
    const el = toolbarRef.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    if (Math.abs(width - toolbarSize.width) > 1 || Math.abs(height - toolbarSize.height) > 1) setToolbarSize({ width, height });
  });

  // 工具条优先放在选区下方，其次上方；都放不下时放在选区内右下角，截取时临时隐藏
  let toolbarStyle: React.CSSProperties | undefined;
  if (rect) {
    const below = rect.y + rect.height + TOOLBAR_GAP;
    const above = rect.y - TOOLBAR_GAP - toolbarSize.height;
    let top: number;
    let inside = false;
    if (below + toolbarSize.height <= window.innerHeight - 4) top = below;
    else if (above >= 4) top = above;
    else { top = rect.y + rect.height - toolbarSize.height - TOOLBAR_GAP; inside = true; }
    toolbarInsideRef.current = inside;
    const left = Math.max(4, Math.min(window.innerWidth - toolbarSize.width - 4, rect.x + rect.width - toolbarSize.width));
    toolbarStyle = { left, top: Math.max(4, top) };
  }

  const withCleanSelection = useCallback(async <T,>(fn: () => Promise<T>): Promise<T> => {
    if (!toolbarInsideRef.current) return fn();
    setHideToolbar(true);
    await nextFrames();
    try { return await fn(); } finally { setHideToolbar(false); }
  }, []);

  const finish = useCallback(async (action: Action, targetId?: string) => {
    if (!api?.screenshotFinish || !rect) return;
    const previous = phaseRef.current;
    if (previous !== 'selected' && previous !== 'long') return;
    const wasMenuOpen = menuRef.current.open;
    setMenuOpen(false);
    setPhase('busy');
    setHint('');
    // 菜单可能盖在选区上，先等它从画面上消失再截取
    if (wasMenuOpen) await nextFrames();
    // 长截图已在滚动时拼好，直接按去向输出
    if (previous === 'selected') {
      const captured = await withCleanSelection(() => api.screenshotCapture!(rect));
      if (!captured.ok) { setHint(captured.error || t('截图失败')); setPhase(previous); return; }
    }
    const result = await api.screenshotFinish(action);
    if (disposedRef.current) return;
    if (!result.ok) {
      if (!result.canceled) setHint(result.error || t('截图失败'));
      setPhase(previous);
      return;
    }
    if (action === 'task' && result.path) onSendToTask(result.path, targetId);
    const target = targetId ? targetList.find((task) => task.id === targetId) : undefined;
    setDoneText(action === 'copy' ? t('已复制到剪贴板') : action === 'save' ? t('截图已保存')
      : target ? t('已发送到 {name}', { name: target.title }) : t('已发送到当前任务'));
    setPhase('done');
    setTimeout(onClose, 900);
  }, [api, rect, withCleanSelection, onSendToTask, onClose, targetList]);
  finishRef.current = (action, targetId) => { void finish(action, targetId); };

  const handleLongResult = useCallback((result: LongCaptureResult | undefined) => {
    if (!result || disposedRef.current) return;
    if (!result.ok) { setHint(result.error || t('截图失败')); return; }
    if (typeof result.height === 'number') setLongHeight(result.height);
    if (result.status === 'lost') setHint(t('滚动太快没接上，请往回滚一点再慢慢滚动'));
    else if (result.status === 'full') setHint(t('已达到长截图的长度上限，请完成截图'));
    else if (result.status === 'appended') setHint('');
  }, []);

  // 滚动期间：等画面更新后截一帧、拼接，再给滚轮闸门开闸，直到滚轮停下一段时间
  const runCaptureLoop = useCallback(async () => {
    if (loopingRef.current || !api?.screenshotLongCapture) return;
    loopingRef.current = true;
    if (toolbarInsideRef.current) setHideToolbar(true);
    try {
      while (!disposedRef.current && phaseRef.current === 'long' && Date.now() - lastWheelRef.current < SCROLL_IDLE_MS) {
        await nextFrames();
        handleLongResult(await api.screenshotLongCapture());
        wheelGateRef.current?.reset();
      }
      if (!disposedRef.current && phaseRef.current === 'long') {
        await sleep(150);
        handleLongResult(await api.screenshotLongCapture());
        wheelGateRef.current?.reset();
      }
    } finally {
      loopingRef.current = false;
      if (!disposedRef.current) setHideToolbar(false);
    }
    if (!disposedRef.current && phaseRef.current === 'long' && Date.now() - lastWheelRef.current < SCROLL_IDLE_MS) void runCaptureLoop();
  }, [api, handleLongResult]);

  useEffect(() => {
    if (phase !== 'long') return;
    const onWheel = (e: WheelEvent) => {
      // 本帧放行的滚动量已用完：拦下这次滚轮（也不交给终端自己的滚轮处理），等截完这一帧再放行
      if (!wheelGateRef.current?.allow(wheelDeltaPx(e.deltaY, e.deltaMode, window.innerHeight))) {
        e.preventDefault();
        e.stopPropagation();
      }
      // 菜单可能盖在选区上，滚动拼接时收起（截帧前会等两帧，菜单已从画面消失）
      if (menuRef.current.open) setMenuOpen(false);
      lastWheelRef.current = Date.now();
      void runCaptureLoop();
    };
    window.addEventListener('wheel', onWheel, { capture: true, passive: false });
    return () => window.removeEventListener('wheel', onWheel, { capture: true });
  }, [phase, runCaptureLoop, setMenuOpen]);

  const startLong = useCallback(async () => {
    if (!api?.screenshotLongStart || !rect) return;
    setMenuOpen(false);
    setPhase('busy');
    // 先隐藏雨雪等动态氛围层（index.css），等它从画面消失后再截首帧；浮层关闭时恢复
    document.documentElement.dataset.screenshotLong = '';
    await nextFrames();
    const result = await withCleanSelection(() => api.screenshotLongStart!(rect));
    if (disposedRef.current) return;
    if (!result.ok) {
      delete document.documentElement.dataset.screenshotLong;
      setHint(result.error || t('截图失败'));
      setPhase('selected');
      return;
    }
    wheelGateRef.current = new LongShotWheelGate(rect.height);
    setLongHeight(result.height ?? 0);
    setHint('');
    setPhase('long');
  }, [api, rect, withCleanSelection, setMenuOpen]);

  const passThrough = phase === 'long' || phase === 'done';

  const busy = phase === 'busy';
  const mask = 'absolute bg-black/40';

  return (
    <div
      data-screenshot-overlay
      className={`fixed inset-0 z-[1000] select-none ${passThrough ? 'pointer-events-none' : 'cursor-crosshair'}`}
      onMouseDown={onMouseDown}
      onContextMenu={(e) => e.preventDefault()}
    >
      {!rect && <div className={`${mask} inset-0`} />}
      {rect && (
        <>
          <div className={mask} style={{ left: 0, top: 0, right: 0, height: rect.y }} />
          <div className={mask} style={{ left: 0, top: rect.y + rect.height, right: 0, bottom: 0 }} />
          <div className={mask} style={{ left: 0, top: rect.y, width: rect.x, height: rect.height }} />
          <div className={mask} style={{ left: rect.x + rect.width, top: rect.y, right: 0, height: rect.height }} />
          {/* 边框画在选区外侧 2 像素，不会被截进图里 */}
          <div
            data-screenshot-selection
            className="pointer-events-none absolute border-2 border-accent"
            style={{ left: rect.x - 2, top: rect.y - 2, width: rect.width + 4, height: rect.height + 4 }}
          />
          {phase !== 'done' && rect.y >= 24 && (
            <div className="pointer-events-none absolute rounded-md bg-black/60 px-1.5 py-0.5 text-footnote tabular-nums text-white" style={{ left: rect.x - 2, top: rect.y - 24 }}>
              {phase === 'long' ? t('长截图 · 已拼接 {height} px', { height: longHeight }) : `${Math.round(rect.width)} × ${Math.round(rect.height)}`}
            </div>
          )}
        </>
      )}

      {!rect && (
        <div className="pointer-events-none absolute left-1/2 top-16 -translate-x-1/2 rounded-popover bg-black/65 px-3 py-1.5 text-2xs text-white">
          {t('拖动选择截图区域，右键或 Esc 取消')}
        </div>
      )}

      {rect && phase !== 'select' && phase !== 'done' && (
        <div
          ref={toolbarRef}
          data-screenshot-toolbar
          onMouseDown={(e) => e.stopPropagation()}
          className={`glass-popover pointer-events-auto absolute flex max-w-[calc(100vw-8px)] cursor-default flex-col gap-0.5 rounded-popover border border-line-strong/80 p-1 ${hideToolbar ? 'invisible' : ''}`}
          style={toolbarStyle}
        >
          <div className="flex items-center gap-0.5">
            {phase === 'long' ? (
              <span className="px-2 text-2xs text-fg-subtle">{t('滚动鼠标滚轮继续拼接')}</span>
            ) : (
              <ToolButton icon={<ScrollText size={14} className="text-accent" />} label={t('长截图')} onClick={() => void startLong()} disabled={busy} />
            )}
            <ToolButton icon={<Copy size={14} className="text-accent" />} label={t('复制')} onClick={() => void finish('copy')} disabled={busy} accent />
            <ToolButton icon={<Download size={14} />} label={t('保存')} onClick={() => void finish('save')} disabled={busy} />
            <ToolButton icon={<SendHorizontal size={14} />} label={t('发送到当前任务')} onClick={() => void finish('task')} disabled={busy || !canSendToTask} />
            {targetList.length > 0 && (
              <button
                type="button"
                data-screenshot-send-other
                onClick={() => { setMenuIndex(0); setMenuOpen(!menuRef.current.open); }}
                disabled={busy}
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                title={t('发送到其他任务')}
                aria-label={t('发送到其他任务')}
                className={`inline-flex h-7 shrink-0 items-center gap-1 rounded-lg px-2 text-2xs transition-colors duration-150 enabled:hover:bg-hover/85 enabled:hover:text-fg disabled:cursor-not-allowed disabled:opacity-40 ${menuOpen ? 'bg-hover text-fg' : 'text-fg-muted'}`}
              >
                {/* 带文字的入口：只有箭头图标时不容易发现 */}
                <span>{t('其他任务')}</span>
                <ChevronDown size={13} className={`transition-transform ${menuOpen ? 'rotate-180' : ''}`} />
              </button>
            )}
            <button type="button" onClick={cancel} className="icon-btn" title={t('取消 (Esc)')} aria-label={t('取消')}>
              <X size={14} />
            </button>
          </div>
          {hint && <div className="px-2 pb-1 text-footnote text-warning">{hint}</div>}
          {menuOpen && targetList.length > 0 && (
            <ScreenshotTaskMenu
              groups={sendTargets}
              activeIndex={Math.min(menuIndex, targetList.length - 1)}
              placement={(toolbarStyle?.top as number ?? 0) > window.innerHeight / 2 ? 'above' : 'below'}
              onHover={setMenuIndex}
              onPick={(taskId) => void finish('task', taskId)}
            />
          )}
        </div>
      )}

      {phase === 'done' && (
        <div className="glass-popover pointer-events-none absolute bottom-10 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-popover border border-line-strong/80 px-3 py-1.5 text-2xs text-fg">
          <Check size={14} className="text-success" />
          {doneText}
        </div>
      )}
    </div>
  );
}

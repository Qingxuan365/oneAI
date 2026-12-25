import { readScreenLines } from '../terminalBuffer';
import { reviewScreenBlocked } from '../reviewDelivery';
import React, { useRef, useState } from 'react';
import { TaskSession } from '../types';
import { hasVisibleOutput, isCliBlockingPrompt, terminalPlainText } from '../taskStatus';
import { writePty, type QueuedPromptBlockReason, type TerminalInstance } from '../terminalSession';

interface QueuedPromptRefs {
  instancesRef: React.MutableRefObject<Map<string, TerminalInstance>>;
  tasksRef: React.MutableRefObject<TaskSession[]>;
  activeTaskIdRef: React.MutableRefObject<string | null>;
  hiddenRef: React.MutableRefObject<boolean>;
  onQueuedPromptBlockedRef: React.MutableRefObject<((taskId: string, prompt: string, reason: QueuedPromptBlockReason) => void) | undefined>;
}

/**
 * 新任务就绪后自动投递提示词：CLI 有可见输出并安静 1.8 秒后发送，15 秒仍无输出或遇到信任目录 / 登录确认时
 * 不发送并交给外层提示；gate 未完成前只记录就绪（gatedTaskIds 供终端区显示等待提示，可手动提前放行）。
 * 用户在此期间自己输入过则不发送，同样交给外层提示（提示词复制到剪贴板）。
 */
export function useQueuedPrompts({ instancesRef, tasksRef, activeTaskIdRef, hiddenRef, onQueuedPromptBlockedRef }: QueuedPromptRefs) {
  const pendingPromptsRef = useRef<Map<string, {
    prompt: string;
    sawOutput: boolean;
    seenInTasks: boolean;
    queuedAt: number;
    baselineInputVersion: number | null;
    quietTimer: number | null;
    maxTimer: number | null;
    /** 最近输出的纯文本尾部，用于识别信任目录 / 登录确认 */
    tail: string;
    /** gate 尚未完成：只记录就绪，不发送 */
    gated: boolean;
    readyWhileGated: boolean;
    /** 按键入方式直接写入，不包 bracketed paste（用于斜杠命令） */
    raw: boolean;
  }>>(new Map());
  // gate 尚未完成的任务（交接时等原会话写交接文件），终端区据此显示等待提示
  const [gatedTaskIds, setGatedTaskIds] = useState<ReadonlySet<string>>(() => new Set());
  const setGated = (taskId: string, gated: boolean) => {
    setGatedTaskIds((prev) => {
      if (prev.has(taskId) === gated) return prev;
      const next = new Set(prev);
      if (gated) next.add(taskId);
      else next.delete(taskId);
      return next;
    });
  };

  const cancelQueuedPrompt = (taskId: string) => {
    const pending = pendingPromptsRef.current.get(taskId);
    if (!pending) return;
    if (pending.quietTimer !== null) window.clearTimeout(pending.quietTimer);
    if (pending.maxTimer !== null) window.clearTimeout(pending.maxTimer);
    pendingPromptsRef.current.delete(taskId);
    if (pending.gated) setGated(taskId, false);
  };

  // 不发送并交给外层：提示用户原因，提示词由外层保留（复制到剪贴板）
  const blockQueuedPrompt = (taskId: string, reason: QueuedPromptBlockReason) => {
    const pending = pendingPromptsRef.current.get(taskId);
    if (!pending) return;
    cancelQueuedPrompt(taskId);
    onQueuedPromptBlockedRef.current?.(taskId, pending.prompt, reason);
  };

  const flushQueuedPrompt = async (taskId: string) => {
    const pending = pendingPromptsRef.current.get(taskId);
    if (!pending) return;
    const instance = instancesRef.current.get(taskId);
    // 用户已在终端里自己输入过：不覆盖，交给外层提示并把提示词复制到剪贴板
    if (instance && pending.baselineInputVersion !== null && instance.inputVersion !== pending.baselineInputVersion) {
      blockQueuedPrompt(taskId, 'input');
      return;
    }
    cancelQueuedPrompt(taskId);
    const failed = () => onQueuedPromptBlockedRef.current?.(taskId, pending.prompt, 'write');
    if (!instance) { failed(); return; }
    const inputVersion = ++instance.inputVersion;
    const input = !pending.raw && instance.term.modes.bracketedPasteMode ? `\x1b[200~${pending.prompt}\x1b[201~` : pending.prompt;
    try {
      if (await writePty(taskId, input) !== true) { failed(); return; }
    } catch { failed(); return; }
    instance.hasDraft = true;
    await new Promise<void>((resolve) => window.setTimeout(resolve, 250));
    if (instancesRef.current.get(taskId) !== instance || instance.inputVersion !== inputVersion) return;
    try {
      if (await writePty(taskId, '\r') !== true) { failed(); return; }
    } catch { failed(); return; }
    instance.hasDraft = false;
    if (activeTaskIdRef.current === taskId && !hiddenRef.current) instance.term.focus();
  };

  const startQueuedPromptMaxTimer = (taskId: string) => {
    const pending = pendingPromptsRef.current.get(taskId);
    if (!pending || pending.maxTimer !== null) return;
    pending.maxTimer = window.setTimeout(() => {
      const current = pendingPromptsRef.current.get(taskId);
      if (!current) return;
      current.maxTimer = null;
      if (current.sawOutput) void flushQueuedPrompt(taskId);
      else blockQueuedPrompt(taskId, 'timeout');
    }, 15_000);
  };

  const noteQueuedPromptOutput = (taskId: string, data: string) => {
    if (pendingPromptsRef.current.size === 0) return;
    const pending = pendingPromptsRef.current.get(taskId);
    if (!pending) return;
    // 信任目录 / 登录确认：暂停自动发送，否则回车会替用户选中默认选项
    const scan = data.length > 8192 ? `${data.slice(0, 4096)} ${data.slice(-4096)}` : data;
    pending.tail = `${pending.tail} ${terminalPlainText(scan)}`.slice(-2000);
    // 只检查本轮排队后的输出，避免上一轮已处理的登录提示仍留在屏幕上。
    if (pending.raw ? isCliBlockingPrompt(pending.tail) : reviewScreenBlocked([pending.tail])) {
      blockQueuedPrompt(taskId, 'auth');
      return;
    }
    // 只采样前 512 字符判断是否含可见输出，避免对 64 KB 大块 PTY 输出做全量正则替换
    const sample = data.length > 512 ? data.slice(0, 512) : data;
    if (!hasVisibleOutput(sample)) return;
    const instance = instancesRef.current.get(taskId);
    if (pending.baselineInputVersion === null && instance) {
      pending.baselineInputVersion = instance.inputVersion;
    }
    pending.sawOutput = true;
    if (pending.quietTimer !== null) window.clearTimeout(pending.quietTimer);
    pending.quietTimer = window.setTimeout(() => {
      const current = pendingPromptsRef.current.get(taskId);
      if (!current) return;
      current.quietTimer = null;
      // gate 未完成：记下终端已就绪，等 gate 完成后再发送
      if (current.gated) current.readyWhileGated = true;
      else void flushQueuedPrompt(taskId);
    }, 1800);
  };

  const queuePromptOnReady = (taskId: string, prompt: string, options?: { gate?: Promise<unknown>; raw?: boolean }) => {
    const trimmed = prompt.trim();
    if (!taskId || !trimmed) return;
    cancelQueuedPrompt(taskId);
    const instance = instancesRef.current.get(taskId);
    const gate = options?.gate;
    const entry = {
      prompt: trimmed,
      sawOutput: false,
      seenInTasks: tasksRef.current.some((item) => item.id === taskId),
      queuedAt: Date.now(),
      baselineInputVersion: instance ? instance.inputVersion : null,
      quietTimer: null as number | null,
      maxTimer: null as number | null,
      tail: '',
      gated: Boolean(gate),
      readyWhileGated: false,
      raw: Boolean(options?.raw),
    };
    pendingPromptsRef.current.set(taskId, entry);
    if (!gate) {
      startQueuedPromptMaxTimer(taskId);
      return;
    }
    setGated(taskId, true);
    // gate 完成（无论成功与否）后才开始计时；期间终端已就绪则稍后直接发送
    void gate.catch(() => undefined).then(() => releaseQueuedPromptGate(taskId));
  };

  /** 放行 gate：gate 完成时自动调用，也供用户在等待提示里点「立即发送」提前放行 */
  const releaseQueuedPromptGate = (taskId: string) => {
    const entry = pendingPromptsRef.current.get(taskId);
    if (!entry || !entry.gated) return;
    entry.gated = false;
    setGated(taskId, false);
    startQueuedPromptMaxTimer(taskId);
    if (entry.readyWhileGated) window.setTimeout(() => {
      if (pendingPromptsRef.current.get(taskId) === entry && entry.quietTimer === null) void flushQueuedPrompt(taskId);
    }, 300);
  };

  const isPromptGated = (taskId: string) => pendingPromptsRef.current.get(taskId)?.gated === true;

  const sendPromptToTask = async (taskId: string, prompt: string): Promise<boolean> => {
    const trimmed = prompt.trim();
    if (!taskId || !trimmed) return false;
    const instance = instancesRef.current.get(taskId);
    const task = tasksRef.current.find(item => item.id === taskId);
    if (!instance || !task || !['idle', 'waiting'].includes(task.status) || !instance.snapshotLoaded
      || instance.hasDraft || pendingPromptsRef.current.has(taskId) || reviewScreenBlocked(readScreenLines(instance.term))) return false;
    const input = instance.term.modes.bracketedPasteMode ? `\x1b[200~${trimmed}\x1b[201~` : trimmed;
    const version = ++instance.inputVersion;
    try {
      if (await writePty(taskId, input) !== true) return false;
      instance.hasDraft = true;
      await new Promise<void>(resolve => window.setTimeout(resolve, 250));
      if (instancesRef.current.get(taskId) !== instance || instance.inputVersion !== version
        || reviewScreenBlocked(readScreenLines(instance.term))) return false;
      const submitted = await writePty(taskId, '\r') === true;
      if (submitted && instance.inputVersion === version) instance.hasDraft = false;
      return submitted;
    } catch { return false; }
  };

  /** 用户输入后输入框里可能留有未发送的内容；终端实例还没创建（本次启动后没打开过）时用户不可能输入过 */
  const hasUnsentInput = (taskId: string) => instancesRef.current.get(taskId)?.hasDraft === true;

  return { pendingPromptsRef, gatedTaskIds, cancelQueuedPrompt, noteQueuedPromptOutput, queuePromptOnReady, releaseQueuedPromptGate, isPromptGated, sendPromptToTask, hasUnsentInput };
}

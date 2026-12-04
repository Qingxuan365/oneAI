import React, { useRef } from 'react';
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
 * 不发送并交给外层提示；gate 未完成前只记录就绪。用户在此期间自己输入过则放弃投递。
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

  const cancelQueuedPrompt = (taskId: string) => {
    const pending = pendingPromptsRef.current.get(taskId);
    if (!pending) return;
    if (pending.quietTimer !== null) window.clearTimeout(pending.quietTimer);
    if (pending.maxTimer !== null) window.clearTimeout(pending.maxTimer);
    pendingPromptsRef.current.delete(taskId);
  };

  const flushQueuedPrompt = async (taskId: string) => {
    const pending = pendingPromptsRef.current.get(taskId);
    if (!pending) return;
    cancelQueuedPrompt(taskId);
    const instance = instancesRef.current.get(taskId);
    if (!instance) return;
    if (pending.baselineInputVersion !== null && instance.inputVersion !== pending.baselineInputVersion) return;
    const inputVersion = ++instance.inputVersion;
    const input = !pending.raw && instance.term.modes.bracketedPasteMode ? `\x1b[200~${pending.prompt}\x1b[201~` : pending.prompt;
    if (await writePty(taskId, input) !== true) return;
    await new Promise<void>((resolve) => window.setTimeout(resolve, 250));
    if (instancesRef.current.get(taskId) !== instance || instance.inputVersion !== inputVersion) return;
    await writePty(taskId, '\r');
    if (activeTaskIdRef.current === taskId && !hiddenRef.current) instance.term.focus();
  };

  // 不发送并交给外层：提示用户原因，提示词由外层保留（复制到剪贴板）
  const blockQueuedPrompt = (taskId: string, reason: QueuedPromptBlockReason) => {
    const pending = pendingPromptsRef.current.get(taskId);
    if (!pending) return;
    cancelQueuedPrompt(taskId);
    onQueuedPromptBlockedRef.current?.(taskId, pending.prompt, reason);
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
    if (isCliBlockingPrompt(pending.tail)) {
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
    // gate 完成（无论成功与否）后才开始计时；期间终端已就绪则稍后直接发送
    void gate.catch(() => undefined).then(() => {
      if (pendingPromptsRef.current.get(taskId) !== entry) return;
      entry.gated = false;
      startQueuedPromptMaxTimer(taskId);
      if (entry.readyWhileGated) window.setTimeout(() => {
        if (pendingPromptsRef.current.get(taskId) === entry && entry.quietTimer === null) void flushQueuedPrompt(taskId);
      }, 300);
    });
  };

  const sendPromptToTask = async (taskId: string, prompt: string): Promise<boolean> => {
    const trimmed = prompt.trim();
    if (!taskId || !trimmed) return false;
    const instance = instancesRef.current.get(taskId);
    // 尚未创建 xterm 实例时无法得知是否开启 bracketed paste，单行提示词直接写入
    const input = instance?.term.modes.bracketedPasteMode ? `\x1b[200~${trimmed}\x1b[201~` : trimmed;
    if (instance) instance.inputVersion++;
    if (await writePty(taskId, input) !== true) return false;
    await new Promise<void>((resolve) => window.setTimeout(resolve, 250));
    return await writePty(taskId, '\r') === true;
  };

  return { pendingPromptsRef, cancelQueuedPrompt, noteQueuedPromptOutput, queuePromptOnReady, sendPromptToTask };
}

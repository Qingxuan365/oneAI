import { useCallback, useEffect, useRef, useState, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import type { Account, AppSettings, CliDef, TaskSession } from '../types';
import { toSessionAccount } from '../accounts';
import { forgetUserActivity, getLastUserActivityAt, hasVisibleOutput, isQuotaExhaustedOutput, isTaskAlive, isUserEcho, terminalPlainText } from '../taskStatus';
import { isRelayCli } from '../quotaRelay';
import { t } from '../i18n';

// 状态点较快回到「空闲」；未读标记与提示音用更长的静默时间确认，避免长推理、工具调用间隙误报
const IDLE_AFTER_MS = 4_000;
const DONE_NOTIFY_AFTER_MS = 10_000;
const SHELL_POLL_INTERVAL_MS = 2_000;
const HIDDEN_MUTED_SHELL_POLL_INTERVAL_MS = 15_000;
const QUIET_SHELL_POLL_GRACE_MS = 12_000;
const SHELL_ACTIVITY_TTL_MS = 6_000;
const SHELL_ACTIVITY_CLIS = new Set(['claude', 'codex', 'agy', 'kimi', 'pi']);
const STARTUP_GRACE_MS = 5_000;

interface UseSessionsOptions {
  tasks: TaskSession[];
  tasksRef: MutableRefObject<TaskSession[]>;
  setTasks: Dispatch<SetStateAction<TaskSession[]>>;
  accounts: Account[];
  settingsRef: MutableRefObject<AppSettings>;
  /** 后台任务输出停下或进程退出：在侧栏标记待查看 */
  markUnread: (ids: string[]) => void;
  /** 任务完成提示音 */
  notifyDoneSound: (ids: string[]) => void;
}

/**
 * 终端会话调度：按任务账号解析启动参数、监听进程退出，
 * 并根据终端输出与命令 Shell 活动维护运行中 / 等待输入状态、未读标记、完成提示音与额度用尽识别。
 */
export function useSessions({ tasks, tasksRef, setTasks, accounts, settingsRef, markUnread, notifyDoneSound }: UseSessionsOptions) {
  // 任务启动：按任务绑定的账号注入配置目录；账号配置已被删除时拒绝启动，避免悄悄回落到默认账号
  const accountsRef = useRef(accounts);
  accountsRef.current = accounts;
  const earlyExitedIdsRef = useRef<Map<string, number>>(new Map());
  const lastOutputRef = useRef<Map<string, number>>(new Map());
  const startedAtRef = useRef<Map<string, number>>(new Map());
  const resolveTaskLaunch = useCallback((task: TaskSession, cli?: Pick<CliDef, 'defaultCommand' | 'custom'> | null) => {
    const account = task.accountId ? accountsRef.current.find((item) => item.id === task.accountId) : undefined;
    if (task.accountId && !account) {
      return {
        ok: false as const,
        error: t('该任务使用的账号配置已被删除。请关闭任务后重新新建，或在「设置 → 账号」中重新添加该账号。'),
      };
    }
    return {
      ok: true as const,
      options: {
        command: task.command || cli?.defaultCommand,
        cwd: task.cwd,
        shell: cli?.custom,
        account: account && toSessionAccount(account),
      },
    };
  }, []);
  const startSession = useCallback((task: TaskSession, cli: Pick<CliDef, 'defaultCommand' | 'custom'>) => {
    const resolved = resolveTaskLaunch(task, cli);
    if (!resolved.ok) {
      return Promise.resolve({ success: false, error: resolved.error });
    }
    return window.electronAPI.createSession({
      id: task.id,
      ...resolved.options,
    });
  }, [resolveTaskLaunch]);
  // 额度用尽一键接力：终端输出里识别到额度用尽的任务
  const quotaExhaustedRef = useRef<ReadonlySet<string>>(new Set());
  const [quotaExhaustedTaskIds, setQuotaExhaustedTaskIds] = useState<ReadonlySet<string>>(() => new Set());

  useEffect(() => {
    if (!window.electronAPI) return;
    // 监听终端进程退出事件，将对应任务状态翻转为 'stopped'
    const unsub = window.electronAPI.onSessionExit(({ id, exitCode }) => {
      const exited = tasksRef.current.find((t) => t.id === id);
      startedAtRef.current.delete(id);
      if (!exited) {
        if (earlyExitedIdsRef.current.size >= 64) {
          const oldest = earlyExitedIdsRef.current.keys().next().value;
          if (oldest !== undefined) earlyExitedIdsRef.current.delete(oldest);
        }
        earlyExitedIdsRef.current.set(id, exitCode);
      }
      if (exited && isTaskAlive(exited.status)) markUnread([id]);
      // 启动中的退出（重启时旧进程退出、启动即失败）不响
      if (exited && (exited.status === 'running' || exited.status === 'idle' || exited.status === 'waiting')) notifyDoneSound([id]);
      setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, status: 'stopped' } : t)));
    });
    return () => unsub();
  }, []);

  // 任务有可见输出或检测到命令 Shell 时显示运行中。两种活动都结束后开始计时，
  // 转为等待输入时响提示音，静默满 DONE_NOTIFY_AFTER_MS 才标记未读。
  useEffect(() => {
    if (!window.electronAPI?.onSessionData) return;
    const lastOutput = lastOutputRef.current;
    const pendingDone = new Map<string, number>();
    const activeShells = new Map<string, { startedAt: number; checkedAt: number }>();
    const readShellActivity = window.electronAPI.getSessionShellActivity;
    let lastShellPoll = 0;
    let pollingStarts: Map<string, number | undefined> | null = null;
    let hadShellCandidates = false;
    let disposed = false;
    const setRunning = (ids: string[], starts: ReadonlyMap<string, number | undefined>) => {
      if (ids.length === 0) return;
      setTasks((prev) => prev.map((t) => ids.includes(t.id) &&
        starts.get(t.id) === startedAtRef.current.get(t.id) &&
        (t.status === 'idle' || t.status === 'waiting') ? { ...t, status: 'running' } : t));
    };
    const unsub = window.electronAPI.onSessionData(({ id, data }) => {
      if (!hasVisibleOutput(data)) return;
      const now = Date.now();
      lastOutput.set(id, now);
      const startedAt = startedAtRef.current.get(id);
      // 启动阶段（欢迎横幅、会话恢复等）的输出、键盘输入的回显与改尺寸后的整屏重绘都不算运行中
      if (startedAt === undefined || now - startedAt < STARTUP_GRACE_MS || isUserEcho(id, now)) return;
      const task = tasksRef.current.find((t) => t.id === id);
      // CLI 提示账号额度用尽：记下任务，状态栏给出一键接力（只在输出含关键词时才做全文匹配）
      if (task && isRelayCli(task.groupId) && !quotaExhaustedRef.current.has(id) && /limit|credits/i.test(data)
        && isQuotaExhaustedOutput(terminalPlainText(data.length > 8192 ? data.slice(-8192) : data))) {
        quotaExhaustedRef.current = new Set(quotaExhaustedRef.current).add(id);
        setQuotaExhaustedTaskIds(quotaExhaustedRef.current);
      }
      if (task?.status === 'idle' || task?.status === 'waiting') setRunning([id], new Map([[id, startedAt]]));
      if (task && (task.status === 'idle' || task.status === 'waiting' || task.status === 'running')) pendingDone.set(id, startedAt);
    });
    const pollShells = async (now: number) => {
      if (!readShellActivity || pollingStarts) return;
      const candidates = tasksRef.current.filter((task) => SHELL_ACTIVITY_CLIS.has(task.groupId) && task.status !== 'starting' && isTaskAlive(task.status));
      if (!hadShellCandidates && candidates.length === 0) return;
      // 所有候选任务均已稳定静默（无运行态、无已知活跃子 Shell，且距最近输入/输出/启动均超过 12s）时，跳过全机 Win32_Process 枚举；
      // 若候选刚从非空变为 0，仍放行一次空调用让主进程关闭常驻 PowerShell。
      const hasActiveOrRecent = candidates.length === 0 || activeShells.size > 0 || candidates.some((task) => {
        if (task.status === 'running') return true;
        const lastAct = Math.max(
          lastOutput.get(task.id) ?? -Infinity,
          getLastUserActivityAt(task.id),
          startedAtRef.current.get(task.id) ?? -Infinity,
        );
        return now - lastAct <= QUIET_SHELL_POLL_GRACE_MS;
      });
      if (!hasActiveOrRecent) return;
      const interval = document.hidden && candidates.length > 0 && settingsRef.current.taskDoneSoundEnabled === false
        ? HIDDEN_MUTED_SHELL_POLL_INTERVAL_MS
        : SHELL_POLL_INTERVAL_MS;
      if (now - lastShellPoll < interval) return;
      hadShellCandidates = candidates.length > 0;
      const starts = new Map(candidates.map(({ id }) => [id, startedAtRef.current.get(id)]));
      pollingStarts = starts;
      try {
        const ids = await readShellActivity([...starts.keys()]).catch(() => null);
        if (disposed) return;
        const checkedAt = Date.now();
        if (ids === null) {
          // On a missed sample, keep a recent positive result. After a longer
          // loss of the sampler, let terminal output determine the status.
          for (const [id, info] of activeShells) {
            if (checkedAt - info.checkedAt > SHELL_ACTIVITY_TTL_MS) activeShells.delete(id);
          }
          return;
        }
        const active = new Set(ids);
        const runningIds: string[] = [];
        for (const task of tasksRef.current) {
          const { id, status } = task;
          const startedAt = startedAtRef.current.get(id);
          if (startedAt === undefined || startedAt !== starts.get(id) || status === 'starting' || !isTaskAlive(status)) continue;
          if (active.has(id)) {
            activeShells.set(id, { startedAt, checkedAt });
            lastOutput.set(id, checkedAt);
            pendingDone.set(id, startedAt);
            if (status === 'idle' || status === 'waiting') runningIds.push(id);
          } else if (activeShells.get(id)?.startedAt === startedAt) {
            activeShells.delete(id);
            lastOutput.set(id, checkedAt);
          }
        }
        setRunning(runningIds, starts);
      } finally {
        lastShellPoll = Date.now();
        pollingStarts = null;
        if (!disposed) settleQuietTasks(lastShellPoll);
      }
    };
    const quietFor = (id: string, now: number) => {
      const startedAt = startedAtRef.current.get(id);
      // A completion decision must wait for an in-flight sample of this PTY.
      if (startedAt === undefined || activeShells.get(id)?.startedAt === startedAt || pollingStarts?.get(id) === startedAt) return 0;
      return now - (lastOutput.get(id) ?? now);
    };
    const settleQuietTasks = (now: number) => {
      const waiting = new Map(tasksRef.current
        .filter((t) => t.status === 'running' && quietFor(t.id, now) > IDLE_AFTER_MS)
        .map(({ id }) => [id, startedAtRef.current.get(id)]));
      if (waiting.size > 0) {
        setTasks((prev) => prev.map((t) => t.status === 'running' && waiting.has(t.id) &&
          waiting.get(t.id) === startedAtRef.current.get(t.id) &&
          quietFor(t.id, now) > IDLE_AFTER_MS ? { ...t, status: 'waiting' } : t));
      }
      const doneIds = [...pendingDone].filter(([id, startedAt]) =>
        startedAt === startedAtRef.current.get(id) && quietFor(id, now) > DONE_NOTIFY_AFTER_MS).map(([id]) => id);
      doneIds.forEach((id) => pendingDone.delete(id));
      markUnread(doneIds);
    };
    const timer = window.setInterval(() => {
      const now = Date.now();
      const current = new Map(tasksRef.current.map((t) => [t.id, t]));
      for (const id of [...lastOutput.keys()]) {
        if (!current.has(id)) { lastOutput.delete(id); startedAtRef.current.delete(id); forgetUserActivity(id); }
      }
      for (const [id, startedAt] of pendingDone) {
        const task = current.get(id);
        if (!task || task.status === 'starting' || !isTaskAlive(task.status) || startedAt !== startedAtRef.current.get(id)) pendingDone.delete(id);
      }
      for (const [id, info] of activeShells) {
        const task = current.get(id);
        if (!task || task.status === 'starting' || !isTaskAlive(task.status) ||
            info.startedAt !== startedAtRef.current.get(id)) {
          activeShells.delete(id);
        }
      }
      // 尚无输出记录的任务从现在开始计时
      tasksRef.current.forEach((t) => { if (!lastOutput.has(t.id)) lastOutput.set(t.id, now); });
      void pollShells(now);
      settleQuietTasks(now);
    }, 1000);
    return () => { disposed = true; unsub?.(); window.clearInterval(timer); };
  }, [markUnread]);

  const previousTasksForChime = useRef(tasks);
  useEffect(() => {
    const previous = previousTasksForChime.current;
    previousTasksForChime.current = tasks;
    if (!tasks.some((task) => task.status === 'waiting')) return;
    const wasRunning = new Set(previous.filter((task) => task.status === 'running').map((task) => task.id));
    // 只为实际提交的运行中 → 等待输入转换响铃，终端退出由退出事件处理。
    notifyDoneSound(tasks.filter((task) => task.status === 'waiting' && wasRunning.has(task.id) &&
      startedAtRef.current.has(task.id)).map((task) => task.id));
  }, [tasks, notifyDoneSound]);

  return { earlyExitedIdsRef, lastOutputRef, startedAtRef, resolveTaskLaunch, startSession, quotaExhaustedTaskIds };
}

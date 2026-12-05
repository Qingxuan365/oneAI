import { useCallback, useEffect, useRef, useState } from 'react';
import type { Account, CliDef, TaskPromptsResult, TaskSession } from '../types';
import { buildPromptHistoryRequest } from '../taskSummary';

/** 任务右键「提示词历史」：记录要查看的任务，打开时读取一次该任务会话里发过的提示词 */
export function usePromptHistory(tasks: TaskSession[], accounts: Account[], allClis: CliDef[]) {
  const [taskId, setTaskId] = useState<string | null>(null);
  const [result, setResult] = useState<TaskPromptsResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const inputsRef = useRef({ tasks, accounts, allClis });
  inputsRef.current = { tasks, accounts, allClis };

  const canOpen = useCallback(
    (task: TaskSession) => buildPromptHistoryRequest(task.id, [task], accounts, allClis) !== null,
    [accounts, allClis],
  );
  const open = useCallback((id: string) => { setResult(null); setTaskId(id); setReloadKey((key) => key + 1); }, []);
  const close = useCallback(() => setTaskId(null), []);
  const reload = useCallback(() => setReloadKey((key) => key + 1), []);

  useEffect(() => {
    if (!taskId) return;
    const { tasks: currentTasks, accounts: currentAccounts, allClis: currentClis } = inputsRef.current;
    const request = buildPromptHistoryRequest(taskId, currentTasks, currentAccounts, currentClis);
    const read = window.electronAPI?.getTaskPrompts;
    if (!request || !read) {
      setResult({ ok: false, prompts: [], error: 'unsupported' });
      return;
    }
    let active = true;
    setLoading(true);
    read(request)
      .then((value) => { if (active) setResult(value); })
      .catch(() => { if (active) setResult({ ok: false, prompts: [], error: 'read-failed' }); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [taskId, reloadKey]);

  // 任务被关闭时一并关掉弹窗
  const task = taskId ? tasks.find((item) => item.id === taskId) : undefined;
  useEffect(() => {
    if (taskId && !task) setTaskId(null);
  }, [taskId, task]);

  return { promptHistoryTask: task, promptHistory: result, promptHistoryLoading: loading, canOpenPromptHistory: canOpen, openPromptHistory: open, closePromptHistory: close, reloadPromptHistory: reload };
}

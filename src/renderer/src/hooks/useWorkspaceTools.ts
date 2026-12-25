import { useEffect, useState, type RefObject } from 'react';
import type { TaskSession } from '../types';
import type { TerminalViewportRef } from '../components/TerminalViewport';
import type { PaneLayout } from '../components/WorkspaceTools';
import { sameDirectory, syncStep, type AgentStep } from '../agentFlow';
import { reviewScreenBlocked } from '../reviewDelivery';

export function useWorkspaceTools(tasksRef: RefObject<TaskSession[]>, terminalViewportRef: RefObject<TerminalViewportRef>,
  handleSelectTask: (id: string, start: boolean) => void, tasks: TaskSession[]) {
  const [flow, setFlow] = useState(false);
  const [steps, setSteps] = useState<AgentStep[]>([]);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [layout, setLayout] = useState<PaneLayout>({ ids: [], stacked: false });
  useEffect(() => {
    if (!steps.length) return;
    const next = steps.map(step => syncStep(step, tasks));
    if (next.some((step, i) => step !== steps[i])) setSteps(current => current === steps ? next : current);
  }, [tasks, steps]);

  const onFlowInput = (id: string, sent: boolean) => {
    setSteps(current => current.some(step => step.target === id && step.status === 'filled')
      ? current.map(step => step.target === id && step.status === 'filled'
        ? { ...step, status: sent ? 'sent' : 'failed' } : step)
      : current);
  };
  const deliver = async (id: string, message: string, cwd: string) => {
    const task = tasksRef.current?.find(item => item.id === id);
    const view = terminalViewportRef.current;
    const screen = view?.readScreenSnapshot(id);
    if (!task || !sameDirectory(task.cwd, cwd) || task.groupId === 'terminal' || !view || !screen || reviewScreenBlocked(screen)
      || !['idle', 'waiting'].includes(task.status) || view.hasUnsentInput(id) || view.isPromptGated(id)) return false;
    const multiline = message.replace(/\r\n?/g, '\n').replace(/[\x00-\x09\x0b-\x1f\x7f-\x9f]/g, ' ');
    const ok = await view.insertPromptToTerminal(id, { multiline, singleLine: multiline.replace(/\n/g, ' ') });
    if (ok) {
      setToolsOpen(false);
      handleSelectTask(id, false);
    }
    return ok;
  };
  return { onFlowInput, toolsOpen, setToolsOpen, props: { flow, onFlow: setFlow, steps, update: setSteps, deliver, onLayout: setLayout }, layout };
}

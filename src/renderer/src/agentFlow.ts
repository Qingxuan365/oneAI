import { folderKey } from '../../shared/paths';
import type { TaskSession } from './types';

export const sameDirectory = (a: string, b: string) => !!a && !!b && folderKey(a) === folderKey(b);

export interface AgentStep {
  cwd: string;
  id: number;
  name: string;
  target: string;
  prompt: string;
  dependencies: number[];
  result: string;
  status: 'draft' | 'filled' | 'sent' | 'running' | 'pending' | 'failed' | 'done';
}

export function newStep(id: number, target: string, dependencies: number[], cwd: string): AgentStep {
  return { id, cwd, target, name: '', prompt: '', dependencies, result: '', status: 'draft' };
}

// Dependencies can only point backwards. Reject stale references instead of silently dropping a gate.
export function readyStep(steps: AgentStep[], step: AgentStep) {
  const index = steps.findIndex(item => item.id === step.id);
  return index >= 0 && (step.status === 'draft' || step.status === 'failed')
    && !!step.target && !!step.name.trim() && !!step.prompt.trim()
    && !steps.some(item => inFlight(item) && item.target === step.target)
    && step.dependencies.every(id => steps.slice(0, index).some(item =>
      item.id === id && sameDirectory(step.cwd, item.cwd) && item.status === 'done' && item.result.trim()));
}

export function stepMessage(steps: AgentStep[], step: AgentStep) {
  const inputs = steps.filter(item => sameDirectory(step.cwd, item.cwd) && item.status === 'done' && step.dependencies.includes(item.id))
    .map(item => '[' + item.name.trim() + ']\n' + item.result.trim());
  return [step.name.trim(), step.prompt.trim(), ...inputs].join('\n\n');
}

export const inFlight = (step: AgentStep) => ['filled', 'sent', 'running', 'pending'].includes(step.status);

export function syncStep(step: AgentStep, tasks: TaskSession[]): AgentStep {
  if (!inFlight(step)) return step;
  const task = tasks.find(item => item.id === step.target && sameDirectory(step.cwd, item.cwd));
  if (!task || ['starting', 'error', 'stopped'].includes(task.status)) return { ...step, status: 'failed' };
  if ((step.status === 'sent' || step.status === 'pending') && task.status === 'running') return { ...step, status: 'running' };
  if (step.status === 'running' && task.status === 'waiting') return { ...step, status: 'pending' };
  return step;
}

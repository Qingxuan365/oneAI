import { useState, type Dispatch, type SetStateAction } from 'react';
import { AlertTriangle, CheckCircle2, Monitor, Plus, RotateCcw, Send, Terminal, Trash2 } from 'lucide-react';
import { t } from '../i18n';
import { inFlight, sameDirectory, newStep, readyStep, stepMessage, type AgentStep } from '../agentFlow';
import type { TaskSession } from '../types';

export interface FlowProps {
  steps: AgentStep[];
  update: Dispatch<SetStateAction<AgentStep[]>>;
  deliver: (target: string, text: string, cwd: string) => Promise<boolean>;
  snapshot: (target: string) => string[] | null;
}

export function AgentFlow({ steps, update, deliver, snapshot, tasks, active, initialStep }: FlowProps & { initialStep?: number; tasks: TaskSession[]; active: string }) {
  const activeCwd = tasks.find(task => task.id === active)?.cwd ?? '';
  const localSteps = steps.filter(item => sameDirectory(item.cwd, activeCwd));
  const [selected, select] = useState(initialStep ?? localSteps.at(-1)?.id);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const step = steps.find(item => item.id === selected) ?? localSteps.at(-1);
  const candidates = (cwd: string) => tasks.filter(task => task.groupId !== 'terminal' && sameDirectory(task.cwd, cwd));
  const available = candidates(step?.cwd ?? activeCwd);
  const preceding = step ? steps.slice(0, steps.indexOf(step)).filter(item => sameDirectory(item.cwd, step.cwd)) : [];
  const add = () => {
    const id = (steps.at(-1)?.id ?? 0) + 1;
    const previous = localSteps.at(-1);
    const localTasks = candidates(activeCwd);
    const target = localTasks.find(task => previous ? task.id !== previous.target : task.id === active) ?? localTasks[0];
    update(current => [...current, newStep(id, target?.id ?? '', previous ? [previous.id] : [], activeCwd)]);
    select(id);
    setError('');
  };
  const patch = (change: Partial<AgentStep>) => {
    // 等待终端写入时其他步骤仍会推进。只修改这次操作对应的原步骤，已移除或替换的步骤不再回写。
    update(current => current.map(item => item === step ? { ...item, ...change } : item));
    setError('');
  };
  const states = { filled: t('待发送'), sent: t('已发送'), running: t('运行中'), draft: t('待填入'), pending: t('待确认结果'), failed: t('待重试'), done: t('已完成') };
  const target = available.find(task => task.id === step?.target);
  const locked = step && (inFlight(step) || step.status === 'done');
  return <div className="space-y-3 text-ui">
    <p className="text-2xs text-fg-muted">{t('勾选前置步骤可传递确认后的结果。无依赖的步骤可在不同任务中并行。')}</p>
    <div className="flex items-start gap-3.5">
      <div className="hud-panel-card flex w-44 shrink-0 flex-col gap-2 p-2">
        <div className={steps.length > 1 ? 'hud-flow-rail space-y-1' : 'space-y-1'}>
          {steps.map(item => <button key={item.id} type="button" title={item.cwd} disabled={sending} data-active={step === item ? 'true' : undefined}
            onClick={() => { select(item.id); setError(''); }} className="hud-flow-node">
            <span className="hud-flow-dot" data-state={item.status} aria-hidden="true" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-xs font-medium text-fg">{String(item.id).padStart(2, '0')} · {item.name || t('步骤名称')}</span>
              <span className="mt-1 inline-flex hud-flow-badge" data-state={item.status}>{states[item.status]}</span>
            </span>
          </button>)}
        </div>
        <button type="button" className="btn-secondary w-full text-xs" disabled={sending || !activeCwd} onClick={add}>
          <Plus size={13} aria-hidden="true" />{t('添加步骤')}
        </button>
      </div>
      {step && <fieldset disabled={sending} className="hud-panel-card min-w-0 flex-1 space-y-3 p-3.5">
        <div className="flex items-center justify-between gap-2 border-b border-line/65 pb-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <span className="hud-pane-badge" aria-hidden="true">{String(step.id).padStart(2, '0')}</span>
            <span className="truncate font-medium text-fg">{step.name.trim() || t('步骤名称')}</span>
          </div>
          <span className="hud-flow-badge shrink-0" data-state={step.status}>{states[step.status]}</span>
        </div>
        <div className="grid gap-2.5 sm:grid-cols-2">
          <input className="input w-full" aria-label={t('步骤名称')} placeholder={t('步骤名称')} value={step.name} disabled={locked} onChange={e => patch({ name: e.target.value })} />
          <select className="input w-full" aria-label={t('接收任务')} value={step.target} disabled={locked} onChange={e => patch({ target: e.target.value })}>
            {!target && <option value={step.target} disabled>{t('请选择 AI 任务')}</option>}
            {available.map(task => <option key={task.id} value={task.id}>{task.title} · {task.groupId} · {task.cwd}</option>)}
          </select>
        </div>
        <textarea className="input w-full resize-y" rows={3} aria-label={t('步骤提示词')} placeholder={t('步骤提示词')} disabled={locked} value={step.prompt} onChange={e => patch({ prompt: e.target.value })} />
        {preceding.length > 0 && <div className="flex flex-wrap items-center gap-2 text-2xs">
          <span className="font-medium text-fg-subtle">{t('前置步骤')}</span>
          {preceding.map(item => <label key={item.id} className="hud-dep-chip cursor-pointer">
            <input type="checkbox" disabled={locked} checked={step.dependencies.includes(item.id)}
              onChange={e => patch({ dependencies: e.target.checked ? [...step.dependencies, item.id] : step.dependencies.filter(id => id !== item.id) })} />
            <span>{item.id} · {item.name} ({states[item.status]})</span>
          </label>)}
        </div>}
        <details className="text-2xs text-fg-muted">
          <summary className="inline-flex cursor-pointer select-none items-center gap-1.5 font-medium text-fg-subtle hover:text-fg">
            <Terminal size={12} aria-hidden="true" />{t('预览交接内容')}
          </summary>
          <pre className="hud-code-well max-h-44 overflow-auto whitespace-pre-wrap break-words">{stepMessage(steps, step)}</pre>
        </details>
        {(step.status === 'pending' || step.status === 'done') && <textarea className="input w-full resize-y font-mono text-xs" rows={5} aria-label={t('交接结果')} placeholder={t('交接结果')} value={step.result}
          readOnly={step.status === 'done'} onChange={e => patch({ result: e.target.value })} />}
        {error && <p role="alert" className="flex items-center gap-1.5 rounded-lg border border-danger/35 bg-danger/10 px-2.5 py-1.5 text-2xs text-danger">
          <AlertTriangle size={12} className="shrink-0" aria-hidden="true" /><span>{error}</span>
        </p>}
        <div className="flex flex-wrap justify-end gap-2 border-t border-line/65 pt-2.5">
          {inFlight(step) && <button type="button" className="btn-secondary" onClick={() => patch({ status: 'failed' })}>
            <AlertTriangle size={13} aria-hidden="true" />{t('标记失败')}
          </button>}
          {step.status === 'pending' && <>
            <button type="button" className="btn-secondary" disabled={!!step.result} onClick={() => {
              const lines = snapshot(step.target);
              if (lines?.join('').trim()) patch({ result: lines.join('\n').trim() });
              else setError(t('没有可用的终端画面，请手动填写结果。'));
            }}><Monitor size={13} aria-hidden="true" />{t('读取当前屏幕')}</button>
            <button type="button" className="btn-primary" disabled={!step.result.trim()} onClick={() => patch({ status: 'done' })}>
              <CheckCircle2 size={13} aria-hidden="true" />{t('确认结果')}
            </button>
          </>}
          {!locked && <button type="button" className="btn-primary" disabled={!target || !readyStep(steps, step)} onClick={async () => {
            setSending(true);
            try {
              if (await deliver(step.target, stepMessage(steps, step), step.cwd)) patch({ status: 'filled', result: '' });
              else setError(t('请检查目标任务是否空闲、输入框是否为空，再重试。'));
            } catch {
              setError(t('请检查目标任务是否空闲、输入框是否为空，再重试。'));
            } finally { setSending(false); }
          }}>
            {step.status === 'failed' ? <RotateCcw size={13} aria-hidden="true" /> : <Send size={13} aria-hidden="true" />}
            {step.status === 'failed' ? t('重新填入') : t('填入任务，不发送')}
          </button>}
          {!locked && !steps.some(item => item.dependencies.includes(step.id)) &&
            <button type="button" className="btn-secondary" onClick={() => update(current => current.filter(item => item !== step))}>
              <Trash2 size={13} aria-hidden="true" />{t('移除步骤')}
            </button>}
        </div>
      </fieldset>}
    </div>
  </div>;
}

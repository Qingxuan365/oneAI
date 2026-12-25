import { useState } from 'react';
import { t } from '../i18n';
import { inFlight, sameDirectory, newStep, readyStep, stepMessage, type AgentStep } from '../agentFlow';
import type { TaskSession } from '../types';

export interface FlowProps {
  steps: AgentStep[];
  update: (steps: AgentStep[]) => void;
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
    update([...steps, newStep(id, target?.id ?? '', previous ? [previous.id] : [], activeCwd)]);
    select(id);
    setError('');
  };
  const patch = (change: Partial<AgentStep>) => {
    update(steps.map(item => item === step ? { ...step, ...change } : item));
    setError('');
  };
  const states = { filled: t('待发送'), sent: t('已发送'), running: t('运行中'), draft: t('待填入'), pending: t('待确认结果'), failed: t('待重试'), done: t('已完成') };
  const target = available.find(task => task.id === step?.target);
  const locked = step && (inFlight(step) || step.status === 'done');
  return <div className="text-ui">
    <p className="mb-4 text-2xs text-fg-muted">{t('勾选前置步骤可传递确认后的结果。无依赖的步骤可在不同任务中并行。')}</p>
    <div className="flex gap-4">
      <div className="w-40 shrink-0 space-y-1">
        {steps.map(item => <button key={item.id} title={item.cwd} disabled={sending} onClick={() => { select(item.id); setError(''); }}
          className={`block w-full rounded-lg px-3 py-2 text-left ${step === item ? 'bg-selected' : 'hover:bg-hover'}`}>
          <span className="block truncate">{item.id} · {item.name || t('步骤名称')}</span>
          <span className="text-2xs text-fg-muted">{states[item.status]}</span>
        </button>)}
        <button className="btn-secondary w-full" disabled={sending || !activeCwd} onClick={add}>{t('添加步骤')}</button>
      </div>
      {step && <fieldset disabled={sending} className="min-w-0 flex-1 space-y-3">
        <input className="input w-full" aria-label={t('步骤名称')} placeholder={t('步骤名称')} value={step.name} disabled={locked} onChange={e => patch({ name: e.target.value })} />
        <select className="input w-full" aria-label={t('接收任务')} value={step.target} disabled={locked} onChange={e => patch({ target: e.target.value })}>
          {!target && <option value={step.target} disabled>{t('请选择 AI 任务')}</option>}
          {available.map(task => <option key={task.id} value={task.id}>{task.title} · {task.groupId} · {task.cwd}</option>)}
        </select>
        <textarea className="input w-full resize-y" rows={3} aria-label={t('步骤提示词')} placeholder={t('步骤提示词')} disabled={locked} value={step.prompt} onChange={e => patch({ prompt: e.target.value })} />
        {preceding.length > 0 && <div className="flex flex-wrap gap-2 text-2xs">
          {t('前置步骤')}
          {preceding.map(item => <label key={item.id} className="flex items-center gap-1">
            <input type="checkbox" disabled={locked} checked={step.dependencies.includes(item.id)}
              onChange={e => patch({ dependencies: e.target.checked ? [...step.dependencies, item.id] : step.dependencies.filter(id => id !== item.id) })} />
            {item.id} · {item.name} ({states[item.status]})
          </label>)}
        </div>}
        <details className="text-2xs text-fg-muted"><summary className="cursor-pointer">{t('预览交接内容')}</summary>
          <pre className="max-h-44 overflow-auto whitespace-pre-wrap break-words">{stepMessage(steps, step)}</pre>
        </details>
        {(step.status === 'pending' || step.status === 'done') && <textarea className="input w-full resize-y" rows={5} aria-label={t('交接结果')} placeholder={t('交接结果')} value={step.result}
          readOnly={step.status === 'done'} onChange={e => patch({ result: e.target.value })} />}
        {error && <p role="alert" className="text-2xs text-danger">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          {inFlight(step) && <button className="btn-secondary" onClick={() => patch({ status: 'failed' })}>{t('标记失败')}</button>}
          {step.status === 'pending' && <>
            <button className="btn-secondary" disabled={!!step.result} onClick={() => {
              const lines = snapshot(step.target);
              if (lines?.join('').trim()) patch({ result: lines.join('\n').trim() });
              else setError(t('没有可用的终端画面，请手动填写结果。'));
            }}>{t('读取当前屏幕')}</button>
            <button className="btn-primary" disabled={!step.result.trim()} onClick={() => patch({ status: 'done' })}>{t('确认结果')}</button>
          </>}
          {!locked && <button className="btn-primary" disabled={!target || !readyStep(steps, step)} onClick={async () => {
            setSending(true);
            try {
              if (await deliver(step.target, stepMessage(steps, step), step.cwd)) patch({ status: 'filled', result: '' });
              else setError(t('请检查目标任务是否空闲、输入框是否为空，再重试。'));
            } catch {
              setError(t('请检查目标任务是否空闲、输入框是否为空，再重试。'));
            } finally { setSending(false); }
          }}>{step.status === 'failed' ? t('重新填入') : t('填入任务，不发送')}</button>}
          {!locked && !steps.some(item => item.dependencies.includes(step.id)) &&
            <button className="btn-secondary" onClick={() => update(steps.filter(item => item !== step))}>{t('移除步骤')}</button>}
        </div>
      </fieldset>}
    </div>
  </div>;
}

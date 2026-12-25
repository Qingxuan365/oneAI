import { useState } from 'react';
import { Columns2, Rows2, Grid2X2, Square } from 'lucide-react';
import type { TaskSession } from '../types';
import { t } from '../i18n';
import { WorkspaceGit, type GitTools } from './WorkspaceGit';
import { AgentFlow, type FlowProps } from './AgentFlow';
import { Modal } from './Modal';

export interface PaneLayout { ids: string[]; stacked: boolean }

interface Props extends FlowProps {
  git: GitTools;
  flow: boolean;
  onFlow: (value: boolean) => void;
  tasks: TaskSession[];
  active: string;
  layout: PaneLayout;
  onLayout: (layout: PaneLayout) => void;
  onClose: () => void;
}

export function WorkspaceTools({ tasks, active, layout, onLayout, onClose, flow, onFlow, git, ...props }: Props) {
  const [ids, setIds] = useState(() => Array.from(new Set([active, ...layout.ids, ...tasks.map(task => task.id)])).slice(0, 4));
  const [gitStep, setGitStep] = useState<number>();
  const [showGit, setGit] = useState(false);
  const [mode, setMode] = useState(layout.ids.length > 2 ? 3 : layout.ids.length < 2 ? 0 : layout.stacked ? 2 : 1);
  const count = [1, 2, 2, 4][mode];
  const chosen = ids.slice(0, count);
  const valid = chosen.length === count && chosen.every(id => tasks.some(task => task.id === id));
  const labels = [t('单窗格'), t('左右分屏'), t('上下分屏'), t('四宫格')];
  return <Modal isOpen title={t('分屏与协作')} titleId="workspace-tools" onClose={onClose} widthClass={showGit ? 'max-w-6xl' : 'max-w-2xl'}>
    <div className="mb-4 flex gap-2 text-ui">
      {[t('终端布局'), t('协作流程'), t('Git 管理')].map((label, i) => <button key={i} className={`rounded-lg px-3 py-1.5 ${(showGit ? 2 : Number(flow)) === i ? 'bg-selected' : 'text-fg-muted'}`}
        aria-pressed={(showGit ? 2 : Number(flow)) === i} onClick={() => { setGit(i === 2); onFlow(i === 1); }}>{label}</button>)}
    </div>
    {showGit ? <WorkspaceGit {...git} tasks={tasks} active={active} close={() => setGit(false)}
      add={step => {
        const id = (props.steps.at(-1)?.id ?? 0) + 1;
        props.update([...props.steps, { ...step, id }]);
        setGitStep(id);
        setGit(false);
        onFlow(true);
      }} /> : flow ? <AgentFlow initialStep={gitStep} tasks={tasks} active={active} {...props} /> : <>
    <div className="flex gap-2">
      {[Square, Columns2, Rows2, Grid2X2].map((Icon, index) =>
        <button key={index} aria-pressed={mode === index} disabled={tasks.length < [1, 2, 2, 4][index]}
          className={`flex flex-1 flex-col items-center gap-2 rounded-lg py-3 text-2xs disabled:opacity-40 ${mode === index ? 'bg-selected' : 'hover:bg-hover'}`}
          onClick={() => setMode(index)}><Icon size={20} />{labels[index]}</button>)}
    </div>
    <p className="my-3 text-2xs text-fg-muted">{t('每个窗格需要一个独立任务。点击窗格切换输入目标。')}</p>
    {chosen.map((id, i) => <label key={i} className="mb-2 flex items-center gap-3 text-ui">
      {i + 1}
      <select className="input min-w-0 flex-1" disabled={!i} value={id} onChange={event => {
        const next = [...ids];
        const other = ids.indexOf(event.target.value);
        if (other >= 0) next[other] = id;
        next[i] = event.target.value;
        setIds(next);
      }}>
        {tasks.map(task => <option key={task.id} disabled={i > 0 && task.id === active} value={task.id}>{task.title} · {task.groupId} · {task.cwd}</option>)}
      </select>
    </label>)}
    <div className="mt-4 flex justify-end"><button className="btn-primary" disabled={!valid} onClick={() => {
      onLayout({ ids: count === 1 ? [] : chosen, stacked: mode === 2 });
      onClose();
    }}>{t('应用布局')}</button></div>
    </>}
  </Modal>;
}

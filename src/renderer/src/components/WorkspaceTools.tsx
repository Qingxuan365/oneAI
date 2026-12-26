import { useState } from 'react';
import { GitBranch, LayoutGrid, PanelsTopLeft, Workflow } from 'lucide-react';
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

const LAYOUT_GRIDS = [
  { cells: 1, cls: 'grid-cols-1 grid-rows-1' },
  { cells: 2, cls: 'grid-cols-2 grid-rows-1' },
  { cells: 2, cls: 'grid-cols-1 grid-rows-2' },
  { cells: 4, cls: 'grid-cols-2 grid-rows-2' },
];

export function WorkspaceTools({ tasks, active, layout, onLayout, onClose, flow, onFlow, git, ...props }: Props) {
  const [ids, setIds] = useState(() => Array.from(new Set([active, ...layout.ids, ...tasks.map(task => task.id)])).slice(0, 4));
  const [gitStep, setGitStep] = useState<number>();
  const [showGit, setGit] = useState(false);
  const [mode, setMode] = useState(layout.ids.length > 2 ? 3 : layout.ids.length < 2 ? 0 : layout.stacked ? 2 : 1);
  const count = [1, 2, 2, 4][mode];
  const chosen = ids.slice(0, count);
  const valid = chosen.length === count && chosen.every(id => tasks.some(task => task.id === id));
  const labels = [t('单窗格'), t('左右分屏'), t('上下分屏'), t('四宫格')];
  const tabs = [
    { label: t('终端布局'), Icon: LayoutGrid },
    { label: t('协作流程'), Icon: Workflow },
    { label: t('Git 管理'), Icon: GitBranch },
  ];
  const activeTab = showGit ? 2 : Number(flow);
  return <Modal isOpen title={t('分屏与协作')} titleId="workspace-tools" icon={<PanelsTopLeft size={14} />} onClose={onClose} widthClass={showGit ? 'max-w-6xl' : 'max-w-2xl'}>
    <div className="mb-4 flex items-center justify-between gap-2">
      <div className="hud-segmented" role="group">
        {tabs.map(({ label, Icon }, i) => <button key={i} type="button" className="hud-segmented-btn"
          aria-pressed={activeTab === i} onClick={() => { setGit(i === 2); onFlow(i === 1); }}>
          <Icon size={13} aria-hidden="true" />{label}
        </button>)}
      </div>
    </div>
    {showGit ? <WorkspaceGit {...git} tasks={tasks} active={active} close={() => setGit(false)}
      add={step => {
        const id = (props.steps.at(-1)?.id ?? 0) + 1;
        props.update(current => [...current, { ...step, id }]);
        setGitStep(id);
        setGit(false);
        onFlow(true);
      }} /> : flow ? <AgentFlow initialStep={gitStep} tasks={tasks} active={active} {...props} /> : <div className="space-y-4">
    <div className="grid grid-cols-4 gap-2.5">
      {LAYOUT_GRIDS.map((grid, index) =>
        <button key={index} type="button" aria-pressed={mode === index} disabled={tasks.length < [1, 2, 2, 4][index]}
          className="hud-layout-card text-2xs font-medium disabled:opacity-40"
          onClick={() => setMode(index)}>
          <span className={`hud-layout-wireframe ${grid.cls}`} aria-hidden="true">
            {Array.from({ length: grid.cells }).map((_, cell) => <span key={cell} className="hud-layout-cell" />)}
          </span>
          <span>{labels[index]}</span>
        </button>)}
    </div>
    <p className="text-2xs text-fg-muted">{t('每个窗格需要一个独立任务。点击窗格切换输入目标。')}</p>
    <div className="hud-panel-card space-y-2.5 p-3.5">
      {chosen.map((id, i) => <label key={i} className="flex items-center gap-3 text-ui">
        <span className="hud-pane-badge" aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>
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
    </div>
    <div className="flex justify-end"><button type="button" className="btn-primary" disabled={!valid} onClick={() => {
      onLayout({ ids: count === 1 ? [] : chosen, stacked: mode === 2 });
      onClose();
    }}>{t('应用布局')}</button></div>
    </div>}
  </Modal>;
}

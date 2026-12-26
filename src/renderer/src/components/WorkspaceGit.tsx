import { useState } from 'react';
import { AlertTriangle, ArrowRightLeft, GitBranch, RefreshCw, ShieldCheck } from 'lucide-react';
import { GitBrowser } from './GitBrowser';
import { useWorkspaceGit } from '../hooks/useWorkspaceGit';
import { t } from '../i18n';
import { newStep, sameDirectory, type AgentStep } from '../agentFlow';
import type { Account, CliDef, TaskSession } from '../types';

export interface GitTools {
  clis: CliDef[];
  pinned: string[];
  accounts: Account[];
  run: (action: 'review' | 'handoff', source: string, cli: string, account: string | undefined, reference: string, revision?: string) => void;
}

interface Props extends GitTools {
  tasks: TaskSession[];
  active: string;
  close: () => void;
  add: (step: AgentStep) => void;
}

export function WorkspaceGit({ tasks, active, clis, accounts, pinned, run, close, add }: Props) {
  const [sourceId, setSource] = useState(active);
  const source = tasks.find(task => task.id === sourceId);
  const [targetId, setTarget] = useState('');
  const { info, refresh } = useWorkspaceGit(source?.cwd);
  const targets = clis.filter(cli => cli.id !== 'terminal')
    .sort((a, b) => Number(pinned.includes(b.id)) - Number(pinned.includes(a.id)))
    .flatMap(cli => [undefined, ...accounts.filter(account => account.cliId === cli.id)].map(account => ({
      key: JSON.stringify([cli.id, account?.id]), cli: cli.id, account: account?.id,
      name: cli.name + ' · ' + (account?.name ?? t('默认账号')),
    })));
  const target = targets.find(item => item.key === targetId);
  const status = info?.status;
  const branches = info?.branches;
  const branch = status?.ok ? status.branch : branches?.ok ? branches.currentBranch : null;
  return <div className="flex h-[62vh] min-h-0 flex-col gap-2.5 text-2xs">
    <div className="flex gap-2">
      <select className="input min-w-0 flex-1" aria-label={t('任务与工作树')} value={sourceId}
        onChange={e => { setSource(e.target.value); setTarget(''); }}>
        {!source && <option disabled value={sourceId}>{t('任务已关闭')}</option>}
        {tasks.map(task => <option key={task.id} value={task.id}>{task.title} · {task.worktree?.branch ?? task.groupId} · {task.cwd}</option>)}
      </select>
      <select className="input max-w-[40%]" aria-label={t('选择接收 Agent')} value={targetId} onChange={e => setTarget(e.target.value)}>
        <option value="">{t('选择接收 Agent')}</option>
        {targets.map(item => <option key={item.key} value={item.key}>{item.name}</option>)}
      </select>
    </div>
    <p className="text-fg-muted">{t('审核与交接会在所选任务目录新建会话。加入流程只生成草稿，可另选接收任务。')}</p>
    {source && <>
      <div className="hud-telemetry-bar text-fg-muted">
        <span className="hud-telemetry-pill max-w-[40%] truncate border-violet/35 bg-violet/10 text-violet">
          <GitBranch size={11} className="shrink-0" aria-hidden="true" />
          <span className="truncate">{branch ?? 'HEAD'}</span>
        </span>
        {source.worktree && <span className="hud-telemetry-pill truncate text-fg-subtle">{source.worktree.base} → {source.worktree.branch}</span>}
        {status?.ok && <>
          <span className="hud-telemetry-pill text-fg-muted">{t('{n} 个改动', { n: status.totalCount ?? status.entries.length })}</span>
          <span className="hud-telemetry-pill border-success/35 bg-success/10 text-success">+{status.insertions ?? '–'}</span>
          <span className="hud-telemetry-pill border-danger/35 bg-danger/10 text-danger">−{status.deletions ?? '–'}</span>
          {status.hasConflicts && <span className="hud-telemetry-pill border-danger/50 bg-danger/15 font-medium text-danger">
            <AlertTriangle size={11} className="shrink-0" aria-hidden="true" />{t('存在冲突')}
          </span>}
        </>}
        {branches && !branches.ok && <span className="truncate text-danger">{branches.error}</span>}
      </div>
      {status && !status.ok ? <div className="hud-panel-card flex items-center justify-between gap-3 p-3">
        <span className="text-fg-muted">{status.error}</span>
        <button type="button" className="btn-secondary" onClick={refresh}><RefreshCw size={12} aria-hidden="true" />{t('刷新')}</button>
      </div>
        : <GitBrowser key={source.id} dir={source.cwd} branches={branches?.ok ? branches.branches : []}
          close={close} refresh={refresh}
          actions={(file, hash) => {
            const reference = t('请核对 Git 差异（{revision}）中的文件 {file}，不要切换分支。', {
              revision: hash ?? t('未提交变更'), file: JSON.stringify(file),
            });
            const disabled = !target || !status?.ok || source.groupId === 'terminal';
            return <>
              <button type="button" className="btn-secondary" disabled={disabled} onClick={() => target && run('review', source.id, target.cli, target.account, reference, hash)}>
                <ShieldCheck size={12} aria-hidden="true" />{t('一键审核')}
              </button>
              <button type="button" className="btn-secondary" disabled={disabled} onClick={() => target && run('handoff', source.id, target.cli, target.account, reference)}>
                <ArrowRightLeft size={12} aria-hidden="true" />{t('一键交接')}
              </button>
            </>;
          }}
          send={prompt => {
            const match = target && tasks.find(task => task.groupId === target.cli && task.accountId === target.account && sameDirectory(task.cwd, source.cwd));
            const step = newStep(0, match?.id ?? (!target && source.groupId !== 'terminal' ? source.id : ''), [], source.cwd);
            add({ ...step, name: t('核对 Git 差异'), prompt: [source.cwd, branch, prompt.multiline].filter(Boolean).join('\n') });
            return true;
          }} />}
    </>}
  </div>;
}

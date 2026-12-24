import { useState } from 'react';
import { Play, SquareTerminal } from 'lucide-react';
import { remotionCommand } from '../../../shared/projectActions';
import { useProjectActions } from '../hooks/useProjectActions';
import { t } from '../i18n';
import { Modal } from './Modal';
import { RenderCenter } from './RenderCenter';

interface Props {
  cwd: string;
  onClose: () => void;
  onRun: (label: string, command: string) => Promise<boolean>;
}

export function ScriptActions({ cwd, onClose, onRun }: Props) {
  const { result, compositions, listing, list } = useProjectActions(cwd);
  const [composition, setComposition] = useState('');
  const [frame, setFrame] = useState('0');
  const [running, setRunning] = useState(false);
  const render = remotionCommand('render', composition.trim(), frame);
  const still = remotionCommand('still', composition.trim(), frame);
  const selected = compositions?.find((item) => item.id === composition.trim());

  const run = async (label: string, command: string | null) => {
    if (!command || running) return;
    setRunning(true);
    try { if (await onRun(label, command)) onClose(); }
    finally { setRunning(false); }
  };

  const action = (label: string, command: string | null) => (
    <button type="button" className="btn-ghost inline-flex items-center gap-1.5 px-2.5 py-1.5" disabled={!command || running}
      title={command ?? undefined} onClick={() => void run(label, command)}><Play size={12} aria-hidden="true" />{label}</button>
  );
  return <Modal isOpen onClose={onClose} title={t('项目脚本')} titleId="project-scripts-title" icon={<SquareTerminal size={16} />} widthClass="max-w-lg" closeDisabled={running}>
    <div data-script-actions className="space-y-3 text-ui">
      <p className="truncate text-2xs text-fg-muted" title={cwd}>{cwd}</p>
      {result === undefined && <p role="status">{t('读取中…')}</p>}
      {result === null && <p role="alert" className="text-danger">{t('无法读取项目脚本。')}</p>}
      {result?.invalidManifest && <p role="status" className="text-warning">{t('部分项目脚本配置无效，已略过。')}</p>}
      {result && !result.actions.length && !result.remotion && <p className="text-fg-muted">{t('此项目没有可用脚本。')}</p>}
      {result && result.actions.length > 0 && <ul className="divide-y divide-line/70" aria-label={t('项目脚本')}>
        {result.actions.map(({ label, command }, index) => <li key={index}>
          <button type="button" data-project-action className="btn-ghost flex w-full min-w-0 items-center gap-2 px-2 py-2 text-left" disabled={running}
            title={command} onClick={() => void run(label, command)}>
            <Play size={13} className="shrink-0" aria-hidden="true" />
            <span className="shrink-0 max-w-[45%] truncate">{label}</span><code className="min-w-0 truncate text-2xs text-fg-muted">{command}</code>
          </button>
        </li>)}
      </ul>}
      {result?.remotion && <section className="space-y-2 border-t border-line/70 pt-3" aria-label="Remotion">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-semibold">Remotion</h3>
          {action(t('打开 Studio'), remotionCommand('studio', '', ''))}
          <button type="button" className="btn-ghost px-2 py-1" disabled={listing || running} onClick={() => void list()}>
            {listing ? t('读取中…') : t('读取合成列表')}
          </button>
        </div>
        {compositions !== undefined && !compositions?.length && <p role="status" className="text-fg-muted">{t('未读取到合成，请输入合成 ID。')}</p>}
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex min-w-28 flex-1 flex-col gap-1">
            {t('合成 ID')}<input className="input px-2 py-1" list="project-compositions" value={composition} maxLength={128} onChange={(event) => setComposition(event.target.value)} />
          </label>
          <datalist id="project-compositions">
            {compositions?.map((item) => <option key={item.id} value={item.id}>{item.fps && `${item.fps} fps · `}{t('{n} 帧', { n: item.frames })}</option>)}
          </datalist>
          <label className="flex w-24 flex-col gap-1">
            {t('帧号')}<input type="number" min={0} max={selected ? selected.frames - 1 : undefined} className="input px-2 py-1" value={frame} onChange={(event) => setFrame(event.target.value)} />
          </label>
        </div>
        <div className="flex flex-wrap gap-2">
          {action(t('渲染合成'), render)}
          {action(t('导出静帧'), selected && Number(frame) >= selected.frames ? null : still)}
        </div>
        {window.electronAPI?.renderQueue && <RenderCenter cwd={cwd} composition={composition.trim()} frames={selected?.frames} />}
      </section>}
    </div>
  </Modal>;
}

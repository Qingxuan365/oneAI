import { useEffect, useRef, useState } from 'react';
import { validRenderSpec, type RenderAction, type RenderJob } from '../../../shared/projectActions';
import { t } from '../i18n';

export function RenderCenter({ cwd, composition, frames }: { cwd: string; composition: string; frames?: number }) {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [jobs, setJobs] = useState<RenderJob[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const seq = useRef(0);
  const acting = useRef(false);
  const spec = { composition, from: from ? Number(from) : undefined, to: to ? Number(to) : undefined };
  const valid = validRenderSpec(spec) && (frames === undefined || spec.to === undefined || spec.to < frames);
  const status = { queued: t('排队中'), running: t('渲染中'), done: t('已完成'), failed: t('渲染失败'), cancelled: t('已取消') };
  const request = async (action?: RenderAction) => {
    const id = ++seq.current;
    if (action) { acting.current = true; setBusy(true); }
    try {
      const next = await window.electronAPI?.renderQueue?.(cwd, action);
      if (id !== seq.current) return;
      if (next) setJobs(next);
      if (action || !next) setError(!next);
    } catch { setError(true); }
    finally { if (action) { acting.current = false; setBusy(false); } }
  };
  useEffect(() => {
    void request();
    const timer = window.setInterval(() => { if (!acting.current) void request(); }, 1000);
    return () => { window.clearInterval(timer); seq.current++; };
  }, [cwd]);
  return <section data-render-center className="space-y-2 border-t border-line pt-3 text-xs">
    <h3 className="font-semibold">{t('渲染任务中心')}</h3>
    <p className="text-fg-muted">{t('使用上方合成 ID，帧范围留空渲染全片。关闭面板后继续，退出应用时停止。')}</p>
    <div className="flex flex-wrap items-end gap-2">
      <label>{t('起始帧')}<input type="number" min={0} data-render-from className="input block w-24" value={from} onChange={e => setFrom(e.target.value)} /></label>
      <label>{t('结束帧')}<input type="number" min={0} data-render-to className="input block w-24" value={to} onChange={e => setTo(e.target.value)} /></label>
      <button data-render-add className="btn-primary" disabled={!valid || busy} onClick={() => void request({ type: 'add', spec })}>{t('加入渲染队列')}</button>
    </div>
    {error && <p role="alert" className="text-warning">{t('队列操作失败，请检查项目与队列容量。')}</p>}
    {[...jobs].reverse().map(job => <article key={job.id} data-job-state={job.state} className="space-y-1 border-t border-line py-2">
      <div className="flex flex-wrap items-center gap-2">
        <strong className="min-w-0 truncate">{job.composition}</strong>
        {job.from !== undefined && <span>{job.from} -- {job.to}</span>}
        <span className="text-accent">{job.state === 'running' && job.phase === 'encode' ? t('编码中') : status[job.state]}</span>
        {job.total && job.state === 'running' && <><progress max={job.total} value={job.frames} className="w-24" />{job.frames}/{job.total}</>}
        {job.state !== 'done' && <button data-render-action className="btn-secondary ml-auto" disabled={busy}
          onClick={() => void request({ type: job.state === 'failed' || job.state === 'cancelled' ? 'retry' : 'cancel', id: job.id })}>
          {job.state === 'failed' || job.state === 'cancelled' ? t('重试') : t('取消')}</button>}
      </div>
      {job.error && <p className="text-warning">{job.error === 'cli' ? t('未找到项目内的 Remotion CLI 或本机浏览器。')
        : job.error === 'output' ? t('没有生成有效的成片文件。') : t('请检查合成、帧范围和输出目录，或在终端直接渲染查看详情。')}</p>}
      <p className="break-all font-mono text-fg-muted">{job.output}</p>
    </article>)}
  </section>;
}

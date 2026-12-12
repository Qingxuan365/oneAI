import { useEffect, useMemo, useState } from 'react';
import { learningDate, learningTrend } from '../learningStats';
import { useLearningStats } from '../hooks/useLearningStats';
import { t } from '../i18n';

export function LearningStats() {
  const { data, error, blocked, saveRecord, saveGoal } = useLearningStats();
  const [days, setDays] = useState(7);
  const [date, setDate] = useState(learningDate());
  const [content, setContent] = useState('');
  const [minutes, setMinutes] = useState('30');
  const [goal, setGoal] = useState(String(data.goal));
  const [editing, setEditing] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [today, setToday] = useState(learningDate);
  useEffect(() => {
    const timer = setInterval(() => setToday(learningDate()), 30000);
    return () => clearInterval(timer);
  }, []);
  const trend = useMemo(() => learningTrend(data.records, days, new Date(`${today}T12:00:00`)), [data.records, days, today]);
  const total = trend.reduce((n, day) => n + day.minutes, 0);
  const todayMinutes = trend[trend.length - 1].minutes;
  const peak = Math.max(data.goal, ...trend.map((d) => d.minutes));
  const records = [...data.records].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  const [page, setPage] = useState(0);
  const card = 'rounded-xl border border-line bg-surface/60 p-4';
  return <section className="space-y-5" aria-label={t('学习统计')}>
    <p className="text-sm text-fg-subtle">{t('手动记录学习投入，数据仅保存在本机。')}</p>
    {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    <div className="grid gap-3 sm:grid-cols-3">
      {[[t('今日学习'), t('{n} 分钟', { n: todayMinutes })], [t('所选周期累计'), t('{n} 分钟', { n: total })], [t('达标天数'), `${trend.filter((d) => d.minutes >= data.goal).length} / ${days}`]].map(([label, value]) => <div className={card} key={label}><p className="text-xs text-fg-subtle">{label}</p><p className="mt-2 text-2xl font-semibold">{value}</p></div>)}
    </div>
    <form className={`${card} flex flex-wrap items-end gap-3`} onSubmit={(e) => { e.preventDefault(); if (saveGoal(Number(goal))) setSaved(true); }}>
      <label className="text-sm">{t('每日学习目标（分钟）')}<input className="input mt-2 block w-36" type="number" min="1" max="1440" step="1" required value={goal} onChange={(e) => { setGoal(e.target.value); setSaved(false); }} /></label>
      <button disabled={blocked} className="btn-secondary" type="submit">{t('保存目标')}</button>
      <span className="text-xs text-fg-subtle">{t('今日目标完成 {n}%', { n: Math.min(100, Math.floor(todayMinutes / data.goal * 100)) })}</span>
    </form>
    <form className={`${card} space-y-3`} onSubmit={(e) => {
      e.preventDefault();
      if (saveRecord({ id: editing ?? crypto.randomUUID(), date, content: content.trim(), minutes: Number(minutes) })) { setContent(''); setEditing(null); setSaved(true); setPage(0); }
    }}>
      <h2 className="font-semibold">{editing ? t('编辑学习记录') : t('记录学习')}</h2>
      <div className="flex flex-wrap gap-3">
        <label className="text-sm">{t('学习日期')}<input className="input mt-2 block" type="date" required max={today} value={date} onChange={(e) => { setDate(e.target.value); setSaved(false); }} /></label>
        <label className="text-sm">{t('学习时长（分钟）')}<input className="input mt-2 block w-36" type="number" required min="1" max="1440" step="1" value={minutes} onChange={(e) => { setMinutes(e.target.value); setSaved(false); }} /></label>
      </div>
      <label className="block text-sm">{t('学习内容')}<textarea className="input mt-2 block w-full resize-y" rows={2} maxLength={500} required value={content} onChange={(e) => { setContent(e.target.value); setSaved(false); }} /></label>
      <div className="flex items-center gap-3"><button type="submit" className="btn-primary" disabled={blocked}>{t('保存记录')}</button>
        {editing && <button type="button" className="btn-secondary" onClick={() => { setEditing(null); setContent(''); }}>{t('取消')}</button>}
        {saved && <span role="status" className="text-xs text-fg-subtle">{t('已保存到本机')}</span>}
      </div>
    </form>
    <div className={card}>
      <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-semibold">{t('学习趋势')}</h2><select aria-label={t('统计周期')} className="input" value={days} onChange={(e) => setDays(Number(e.target.value))}><option value={7}>{t('近 7 天')}</option><option value={30}>{t('近 30 天')}</option></select></div>
      <p className="mt-2 text-xs text-fg-subtle">{t('每日目标：{n} 分钟', { n: data.goal })}</p>
      <div className="relative mt-5 flex h-40 items-end gap-1 border-b border-line" role="img" aria-label={t('学习时长趋势图')}>
        <div className="pointer-events-none absolute inset-x-0 border-t border-dashed border-accent/50" style={{ bottom: `${data.goal / peak * 100}%` }} />
        {trend.map((day) => <div key={day.date} className="flex h-full min-w-0 flex-1 items-end" title={`${day.date} · ${t('{n} 分钟', { n: day.minutes })}`}><div className="w-full rounded-t bg-accent/70" style={{ height: `${day.minutes / peak * 100}%`, minHeight: day.minutes ? 2 : 0 }} /></div>)}
      </div>
      <div className="mt-2 flex justify-between text-xs text-fg-subtle"><span>{trend[0].date}</span><span>{today}</span></div>
      <details className="mt-3 text-xs text-fg-subtle"><summary className="cursor-pointer">{t('查看每日明细')}</summary><div className="mt-2 grid gap-2 sm:grid-cols-3">{trend.map((day) => <p key={day.date}>{day.date} · {t('{n} 分钟', { n: day.minutes })}</p>)}</div></details>
    </div>
    <div className={`${card} space-y-3`}><h2 className="font-semibold">{t('学习记录')}</h2>
      {!records.length && <p className="text-sm text-fg-subtle">{t('还没有学习记录，添加第一条吧。')}</p>}
      {records.slice(page * 20, (page + 1) * 20).map((r) => <article key={r.id} className="flex items-start justify-between gap-3 border-t border-line pt-3"><div className="min-w-0"><p className="text-xs text-fg-subtle">{r.date} · {t('{n} 分钟', { n: r.minutes })}</p><p className="mt-1 whitespace-pre-wrap break-words text-sm">{r.content}</p></div><button className="btn-secondary shrink-0" onClick={() => { setEditing(r.id); setDate(r.date); setContent(r.content); setMinutes(String(r.minutes)); setSaved(false); }} disabled={blocked}>{t('编辑')}</button></article>)}
      {records.length > 20 && <div className="flex items-center gap-3"><button className="btn-secondary" disabled={!page} onClick={() => setPage(page - 1)}>{t('上一页')}</button><span className="text-xs">{page + 1} / {Math.ceil(records.length / 20)}</span><button className="btn-secondary" disabled={(page + 1) * 20 >= records.length} onClick={() => setPage(page + 1)}>{t('下一页')}</button></div>}
    </div>
  </section>;
}

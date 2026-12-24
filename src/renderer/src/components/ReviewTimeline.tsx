import { memo, useEffect, useRef, useState, type RefObject } from 'react';
import type { ReviewAnnotation } from '../../../shared/annotations';
import type { SubtitleCue } from '../subtitles';
import { videoFrameAt } from '../annotations';
import { t } from '../i18n';

export interface ReviewRange { start: number; end?: number }
interface Props {
  video: RefObject<HTMLVideoElement>;
  url: string;
  duration: number;
  fps?: number;
  cues?: SubtitleCue[];
  notes: ReviewAnnotation[];
  range?: ReviewRange;
  change: (range?: ReviewRange) => void;
}

function Filmstrip({ url, duration }: Pick<Props, 'url' | 'duration'>) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return;
    const clip = document.createElement('video');
    clip.muted = true;
    clip.preload = 'metadata';
    let i = 0;
    const next = () => { clip.currentTime = (i + 0.5) * duration / 10; };
    const dispose = () => {
      clip.onloadedmetadata = clip.onseeked = null;
      clip.removeAttribute('src');
      clip.load();
    };
    clip.onloadedmetadata = next;
    clip.onseeked = () => {
      const scale = Math.max(112 / clip.videoWidth, 64 / clip.videoHeight);
      const w = 112 / scale, h = 64 / scale;
      ctx.drawImage(clip, (clip.videoWidth - w) / 2, (clip.videoHeight - h) / 2, w, h, i * 112, 0, 111, 64);
      if (++i < 10) next(); else dispose();
    };
    clip.src = url;
    return dispose;
  }, [url, duration]);
  return <canvas data-filmstrip ref={canvas} width={1120} height={64} className="block h-10 w-full" />;
}

function Waveform({ url, duration }: Pick<Props, 'url' | 'duration'>) {
  const [points, setPoints] = useState<string>();
  const [loading, setLoading] = useState(false);
  const analyze = async () => {
    setLoading(true);
    try {
      const bytes = await window.electronAPI?.waveformSource?.(url);
      if (!bytes?.length) throw new Error();
      const audio = await new OfflineAudioContext(1, 1, 8000).decodeAudioData(new Uint8Array(bytes).buffer);
      const samples = audio.getChannelData(0);
      const stride = duration * audio.sampleRate / 480;
      const bars = Array.from({ length: 480 }, (_, i) => {
        let peak = 0;
        for (let j = Math.floor(i * stride); j < Math.min(samples.length, (i + 1) * stride); j++) peak = Math.max(peak, Math.abs(samples[j]));
        const height = Math.max(0.5, Math.min(14, peak * 14));
        return 'M' + i + ' ' + (15 - height) + 'v' + 2 * height;
      });
      setPoints(bars.join(''));
    } catch { setPoints(''); } finally { setLoading(false); }
  };
  if (points) return <svg data-waveform className="h-7 w-full text-accent" viewBox="0 0 480 30" preserveAspectRatio="none"><path d={points} stroke="currentColor" strokeWidth=".8" /></svg>;
  return <button data-waveform-load className="btn-ghost text-fg-muted" disabled={loading || duration > 180} onClick={analyze}>
    {loading ? t('读取中…') : points === '' ? t('波形不可用，可重试') : t('读取音频波形（最多 3 分钟、32 MB）')}
  </button>;
}

const CueTrack = memo(function CueTrack({ cues, duration }: Pick<Props, 'cues' | 'duration'>) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, 1600, 8);
    ctx.fillStyle = '#429ace';
    for (const cue of cues ?? []) ctx.fillRect(cue.start * 1600 / duration, 0, Math.max(1, (cue.end - cue.start) * 1600 / duration - 2), 8);
  }, [cues, duration]);
  return <canvas ref={ref} width={1600} height={8} className="block h-2 w-full bg-muted" />;
});

export function ReviewTimeline({ video, url, duration, fps, cues, notes, range, change }: Props) {
  const [time, setTime] = useState(0);
  const [loop, setLoop] = useState(false);
  const [error, setError] = useState('');
  const [expanded, setExpanded] = useState(false);
  const end = range?.end;
  const frameAt = (seconds: number) => videoFrameAt(Math.min(seconds, Math.max(0, duration - 0.0001)), fps);
  const frame = frameAt(time);
  useEffect(() => {
    const el = video.current;
    if (!el) return;
    let raf = 0;
    const tick = () => {
      cancelAnimationFrame(raf);
      if (loop && range && end && !el.seeking && (el.currentTime >= end || el.currentTime < range.start - 0.001)) {
        el.currentTime = range.start;
      }
      setTime(el.currentTime);
      if (!el.paused && !el.ended) raf = requestAnimationFrame(tick);
    };
    const restart = () => {
      if (loop && range && end) { el.currentTime = range.start; void el.play().catch(() => setLoop(false)); }
    };
    const events = ['play', 'pause', 'seeked', 'timeupdate'];
    events.forEach(name => el.addEventListener(name, tick));
    el.addEventListener('ended', restart);
    tick();
    return () => {
      cancelAnimationFrame(raf);
      events.forEach(name => el.removeEventListener(name, tick));
      el.removeEventListener('ended', restart);
    };
  }, [video, loop, range, end]);
  const seek = (seconds: number) => {
    const el = video.current;
    if (!el) return;
    setLoop(false); el.pause();
    el.currentTime = Math.max(0, Math.min(seconds, duration));
    setTime(el.currentTime);
  };
  const step = (direction: number) => {
    const el = video.current;
    if (!el || !fps || frame === undefined) return;
    const target = Math.max(0, Math.min(frameAt(duration) ?? 0, (frameAt(el.currentTime) ?? 0) + direction));
    seek(Math.min((target + 0.25) / fps, Math.max(0, duration - 0.0001)));
  };
  const percent = (s: number) => Math.min(100, Math.max(0, s / duration * 100)) + '%';
  const reset = (next?: ReviewRange) => { setLoop(false); setError(''); change(next); };
  return <div data-review-timeline className="space-y-1 border-b border-line px-2 py-2">
    <div className="flex flex-wrap items-center gap-2">
      <button data-timeline-toggle className="btn-secondary" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{t('审片时间轴')}</button>
      <button className="btn-ghost" data-frame-prev disabled={!frame} onClick={() => step(-1)}>{t('上一帧')}</button>
      <button className="btn-ghost" data-frame-next disabled={frame === undefined || frame === frameAt(duration)} onClick={() => step(1)}>{t('下一帧')}</button>
      <span className="font-mono tabular-nums" data-frame-position>{time.toFixed(3)} s · {frame === undefined ? t('请填写帧率') : t('第 {n} 帧', { n: frame })}</span>
    </div>
    {expanded && <>
      <div className="relative overflow-hidden rounded bg-canvas">
        <Filmstrip url={url} duration={duration} />
        <CueTrack cues={cues} duration={duration} />
        <div className="relative h-3">
          {notes.map(({ id, anchor, note }) => anchor.kind === 'video' &&
            <button key={id} title={note} aria-label={note} data-note-marker onClick={() => { seek(anchor.seconds); reset(anchor.endSeconds ? { start: anchor.seconds, end: anchor.endSeconds } : undefined); }}
              className="absolute top-0 h-3 min-w-1 bg-warning" style={{ left: percent(Math.min(anchor.seconds, duration * 0.99)), width: percent((anchor.endSeconds ?? anchor.seconds) - anchor.seconds) }} />)}
        </div>
        <input type="range" data-review-seek min={0} max={duration} step="any" value={time} aria-label={t('审片时间轴')}
          onChange={e => seek(Number(e.target.value))} className="absolute inset-x-0 top-0 h-12 w-full cursor-pointer opacity-0" />
        {range && <div className="pointer-events-none absolute inset-y-0 border-x-2 border-accent bg-accent/20" style={{ left: percent(range.start), right: end ? percent(duration - end) : 'auto' }} />}
        <div className="pointer-events-none absolute inset-y-0 w-0.5 bg-white shadow" style={{ left: percent(time) }} />
      </div>
      <Waveform url={url} duration={duration} />
    </>}
    {(expanded || range) && <div className="flex flex-wrap items-center gap-2">
      <button data-in-point className="btn-secondary" onClick={() => { video.current?.pause(); reset({ start: video.current?.currentTime ?? time }); }}>{t('设入点')}</button>
      <button data-out-point className="btn-secondary" disabled={!range} onClick={() => {
        const stop = video.current?.currentTime ?? time;
        video.current?.pause();
        if (range && stop > range.start) reset({ ...range, end: stop }); else setError(t('出点须晚于入点'));
      }}>{t('设出点')}</button>
      {range && <span>{range.start.toFixed(3)} -- {end?.toFixed(3) ?? '…'} s</span>}
      {end && range && <button className="btn-secondary" data-review-loop aria-pressed={loop} onClick={() => {
        const el = video.current;
        if (!el) return;
        if (loop) el.pause();
        else { el.currentTime = range.start; void el.play().catch(() => setLoop(false)); }
        setLoop(!loop);
      }}>{loop ? t('停止循环') : t('循环播放选区')}</button>}
      {range && <button className="btn-ghost" onClick={() => reset()}>{t('清除区间')}</button>}
      {end && <span className="text-accent">{t('新增批注将使用此区间')}</span>}
      {error && <span role="alert" className="text-warning">{error}</span>}
    </div>}
  </div>;
}

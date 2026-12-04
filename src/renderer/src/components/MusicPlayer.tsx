import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Music, Pause, Play, SkipBack, SkipForward, Volume2, VolumeX } from 'lucide-react';
import { t } from '../i18n';
import { MusicStream } from '../types';
import { defaultStreamName } from '../musicStreams';

interface Track {
  name: string;
  path?: string; // 本地文件
  url?: string;  // 在线音乐
}

interface MusicPlayerProps {
  directory: string;
  streams: MusicStream[];
  /** 侧栏折叠时隐藏但不卸载，播放不中断 */
  hidden?: boolean;
}

// 声波：BAR_COUNT 根竖条以中间为轴左右对称，高度从中心向两侧衰减；BAR_HEIGHT 为竖条最大高度（px）
const BAR_COUNT = 11;
const BAR_HEIGHT = 16;
const BAR_MIN = 2.5;
const BAR_MID = (BAR_COUNT - 1) / 2;

export const MusicPlayer: React.FC<MusicPlayerProps> = ({ directory, streams, hidden = false }) => {
  const [tracks, setTracks] = useState<Track[]>([]);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState('');
  // 本地文件与在线音乐各用一个 audio 元素：跨域在线音频接入分析器会被静音，所以只有本地那个接频谱分析器
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const localAudioRef = useRef<HTMLAudioElement | null>(null);
  const streamAudioRef = useRef<HTMLAudioElement | null>(null);
  const urlRef = useRef('');
  const ctxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const barsRef = useRef<Array<HTMLSpanElement | null>>([]);
  const rafRef = useRef(0);
  const titleBoxRef = useRef<HTMLSpanElement | null>(null);
  const titleTextRef = useRef<HTMLSpanElement | null>(null);
  const [overflow, setOverflow] = useState(0);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const seekingRef = useRef(false);
  const [volume, setVolume] = useState(() => {
    try {
      const saved = Number(localStorage.getItem('oneai_music_volume'));
      return Number.isFinite(saved) ? Math.max(0, Math.min(1, saved)) : 1;
    } catch { return 1; }
  });
  const volumeRef = useRef(volume);
  volumeRef.current = volume;
  const lastVolumeRef = useRef(volume > 0 ? volume : 1);
  if (volume > 0) lastVolumeRef.current = volume;
  const playingRef = useRef(false);
  const hiddenRef = useRef(hidden);
  hiddenRef.current = hidden;
  const tracksRef = useRef<Track[]>([]);
  const indexRef = useRef(0);
  tracksRef.current = tracks;
  indexRef.current = index;
  const streamsRef = useRef<MusicStream[]>(streams);
  streamsRef.current = streams;
  const streamsKey = JSON.stringify(streams.map((item) => [item.id, item.name, item.url]));
  const streamCacheRef = useRef<Map<string, Array<{ name: string; url: string }>>>(new Map());
  const initialScanDoneRef = useRef(false);
  const scanEpochRef = useRef(0);

  const resetAudio = useCallback(() => {
    [localAudioRef.current, streamAudioRef.current].forEach((audio) => {
      if (!audio) return;
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    });
    setPlaying(false);
    playingRef.current = false;
    setTime(0);
    setDuration(0);
  }, []);

  // 目录或在线音乐变化时重新读取曲目（本地在前、在线在后）；首次挂载让出首帧绘制，当前正在播放的曲目仍在新列表中时不中断播放
  useEffect(() => {
    let active = true;
    let cancelIdle: (() => void) | null = null;
    const epoch = ++scanEpochRef.current;
    setError('');
    const runScan = () => {
      if (!active || scanEpochRef.current !== epoch) return;
      const currentStreams = streamsRef.current;
      const validUrls = new Set(currentStreams.map((item) => item.url));
      for (const cachedUrl of [...streamCacheRef.current.keys()]) {
        if (!validUrls.has(cachedUrl)) streamCacheRef.current.delete(cachedUrl);
      }
      const local = window.electronAPI?.listMusic?.(directory || undefined)
        .then((result): Track[] => result.tracks)
        .catch((): Track[] => []) ?? Promise.resolve<Track[]>([]);
      const online = Promise.all(currentStreams.map(async (stream): Promise<Track[]> => {
        const base = stream.name.trim() || defaultStreamName(stream.url);
        const fallback = [{ name: '', url: stream.url }];
        const isPlaylist = /\.(m3u|pls)(\?|#|$)/i.test(stream.url);
        let entries = streamCacheRef.current.get(stream.url);
        if (!entries) {
          const resolved = await (window.electronAPI?.resolveMusicStream?.(stream.url) ?? Promise.resolve(fallback)).catch(() => null);
          if (resolved && resolved.length > 0) {
            const expandedOk = !isPlaylist || resolved.length > 1 || resolved[0].url !== stream.url;
            if (expandedOk) streamCacheRef.current.set(stream.url, resolved);
            entries = resolved;
          } else {
            entries = fallback;
          }
        }
        return entries.map((entry) => ({ name: entries!.length > 1 ? `${base} - ${entry.name || entry.url}` : base, url: entry.url }));
      })).then((lists) => lists.flat());
      void Promise.all([local, online]).then(([localTracks, onlineTracks]) => {
        if (!active || scanEpochRef.current !== epoch) return;
        const nextTracks = [...localTracks, ...onlineTracks];
        const prevTrack = tracksRef.current[indexRef.current];
        const prevKey = prevTrack ? (prevTrack.url ? `u:${prevTrack.url}` : `p:${prevTrack.path ?? ''}`) : '';
        const hasLoadedSrc = Boolean(audioRef.current?.getAttribute('src'));
        const keptIndex = prevKey && hasLoadedSrc
          ? nextTracks.findIndex((item) => (item.url ? `u:${item.url}` : `p:${item.path ?? ''}`) === prevKey)
          : -1;
        if (keptIndex >= 0) {
          setTracks(nextTracks);
          setIndex(keptIndex);
          indexRef.current = keptIndex;
        } else {
          resetAudio();
          setTracks(nextTracks);
          setIndex(0);
          indexRef.current = 0;
        }
      });
    };
    if (!initialScanDoneRef.current) {
      initialScanDoneRef.current = true;
      const ric = (window as Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void }).requestIdleCallback;
      const cic = (window as Window & { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback;
      if (typeof ric === 'function') {
        const id = ric(runScan, { timeout: 100 });
        cancelIdle = () => cic?.(id);
      } else {
        const timer = window.setTimeout(runScan, 50);
        cancelIdle = () => window.clearTimeout(timer);
      }
    } else {
      runScan();
    }
    return () => {
      active = false;
      cancelIdle?.();
    };
  }, [directory, streamsKey, resetAudio]);

  const stopBars = useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    barsRef.current.forEach((bar) => { if (bar) bar.style.height = `${BAR_MIN}px`; });
  }, []);

  const drawBars = useCallback(() => {
    // 切歌时 play 可能连续触发而中间没有 pause：先停掉上一轮，保证同一时间只有一个动画循环；隐藏或窗口不可见时不空跑 rAF
    cancelAnimationFrame(rafRef.current);
    if (hiddenRef.current || document.hidden || !playingRef.current) return;
    const analyser = audioRef.current === localAudioRef.current ? analyserRef.current : null;
    const data = new Uint8Array(analyser ? analyser.frequencyBinCount : 0);
    const step = () => {
      if (hiddenRef.current || document.hidden || !playingRef.current) return;
      if (analyser) analyser.getByteFrequencyData(data);
      const bucket = Math.max(1, Math.floor(data.length * 0.6 / (BAR_MID + 1)));
      barsRef.current.forEach((bar, i) => {
        if (!bar) return;
        const dist = Math.abs(i - BAR_MID); // 距中心的格数：低频在中间，高频在两侧
        let level: number;
        if (analyser) {
          let sum = 0;
          for (let j = 0; j < bucket; j++) sum += data[dist * bucket + j];
          level = Math.min(1, sum / bucket / 200);
        } else {
          // 在线音乐没有频谱数据，用平缓的装饰动画表示正在播放
          level = 0.3 + 0.4 * Math.abs(Math.sin(performance.now() / 280 + i * 0.9));
        }
        const envelope = 1 - 0.55 * (dist / BAR_MID);
        bar.style.height = `${Math.max(BAR_MIN, BAR_HEIGHT * level * envelope)}px`;
      });
      rafRef.current = requestAnimationFrame(step);
    };
    step();
  }, []);

  // 侧栏展开或窗口恢复可见时：同步一次当前播放进度，并按需恢复声波动画；折叠或隐藏时立即停掉 rAF
  useEffect(() => {
    const syncVisibility = () => {
      if (hiddenRef.current || document.hidden) {
        cancelAnimationFrame(rafRef.current);
        return;
      }
      if (audioRef.current && !seekingRef.current) setTime(audioRef.current.currentTime);
      if (playingRef.current) drawBars();
    };
    syncVisibility();
    document.addEventListener('visibilitychange', syncVisibility);
    return () => document.removeEventListener('visibilitychange', syncVisibility);
  }, [hidden, drawBars]);

  const createAudio = useCallback((withAnalyser: boolean) => {
    const audio = new Audio();
    if (withAnalyser) audio.crossOrigin = 'anonymous';
    audio.volume = volumeRef.current;
    const isCurrent = () => audioRef.current === audio;
    audio.addEventListener('play', () => { if (!isCurrent()) return; setPlaying(true); playingRef.current = true; ctxRef.current?.resume(); drawBars(); });
    audio.addEventListener('pause', () => { if (!isCurrent()) return; setPlaying(false); playingRef.current = false; stopBars(); });
    audio.addEventListener('ended', () => {
      if (!isCurrent()) return;
      const count = tracksRef.current.length;
      if (count > 0) loadTrack((indexRef.current + 1) % count, true);
    });
    audio.addEventListener('error', () => { if (isCurrent() && audio.getAttribute('src')) setError(t('无法播放该文件')); });
    audio.addEventListener('timeupdate', () => { if (isCurrent() && !seekingRef.current && !hiddenRef.current && !document.hidden) setTime(audio.currentTime); });
    const syncDuration = () => { if (isCurrent()) setDuration(Number.isFinite(audio.duration) ? audio.duration : 0); };
    audio.addEventListener('loadedmetadata', syncDuration);
    audio.addEventListener('durationchange', syncDuration);
    if (withAnalyser) {
      const ctx = new AudioContext();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      ctx.createMediaElementSource(audio).connect(analyser);
      analyser.connect(ctx.destination);
      ctxRef.current = ctx;
      analyserRef.current = analyser;
    }
    return audio;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawBars, stopBars]);

  // 取得对应类型的 audio 元素并设为当前；切换类型时先停掉另一个并断开它的连接
  const ensureAudio = useCallback((online: boolean) => {
    const ref = online ? streamAudioRef : localAudioRef;
    if (!ref.current) ref.current = createAudio(!online);
    const audio = ref.current;
    const previous = audioRef.current;
    if (previous && previous !== audio) {
      previous.pause();
      previous.removeAttribute('src');
      previous.load();
    }
    audioRef.current = audio;
    return audio;
  }, [createAudio]);

  const loadTrack = useCallback(async (next: number, autoPlay: boolean) => {
    const track = tracksRef.current[next];
    if (!track) return;
    const audio = ensureAudio(Boolean(track.url));
    setIndex(next);
    indexRef.current = next;
    setError('');
    if (urlRef.current) { URL.revokeObjectURL(urlRef.current); urlRef.current = ''; }
    setTime(0);
    setDuration(0);
    if (track.url) {
      audio.src = track.url;
      if (autoPlay) audio.play().catch((e) => { if (e?.name !== 'AbortError') setError(t('无法播放该文件')); });
      return;
    }
    const streamUrl = track.path ? window.electronAPI?.getMusicTrackUrl?.(track.path) : undefined;
    if (streamUrl) {
      audio.src = streamUrl;
      if (autoPlay) audio.play().catch((e) => { if (e?.name !== 'AbortError') setError(t('无法播放该文件')); });
      return;
    }
    const startEpoch = scanEpochRef.current;
    const bytes = await window.electronAPI?.readMusic?.(track.path ?? '');
    if (!bytes) { setError(t('读取音频失败')); return; }
    if (indexRef.current !== next || scanEpochRef.current !== startEpoch) return; // 期间已切换到其他曲目或刷新了列表
    urlRef.current = URL.createObjectURL(new Blob([bytes as BlobPart]));
    audio.src = urlRef.current;
    if (autoPlay) audio.play().catch(() => setError(t('无法播放该文件')));
  }, [ensureAudio]);

  const toggle = () => {
    const audio = ensureAudio(Boolean(tracks[index]?.url));
    if (!audio.getAttribute('src')) { loadTrack(index, true); return; }
    if (audio.paused) audio.play().catch(() => setError(t('无法播放该文件')));
    else audio.pause();
  };

  const step = (delta: number) => {
    const count = tracks.length;
    if (count === 0) return;
    loadTrack((index + delta + count) % count, playingRef.current || !audioRef.current?.getAttribute('src'));
  };

  useEffect(() => () => {
    cancelAnimationFrame(rafRef.current);
    localAudioRef.current?.pause();
    streamAudioRef.current?.pause();
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    ctxRef.current?.close();
  }, []);

  const changeVolume = (value: number) => {
    setVolume(value);
    try { localStorage.setItem('oneai_music_volume', String(value)); } catch {}
    [localAudioRef.current, streamAudioRef.current].forEach((audio) => { if (audio) audio.volume = value; });
  };

  const commitSeek = () => {
    seekingRef.current = false;
    if (audioRef.current) audioRef.current.currentTime = time;
  };

  const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

  const title = error || tracks[index]?.name || '';
  const isLiveStream = duration === 0 && playing && Boolean(tracks[index]?.url);
  const percent = duration > 0 ? Math.min(100, (time / duration) * 100) : 0;

  // 曲名比可用宽度长时，记下溢出距离，交给 CSS 来回滚动；侧栏宽度变化时重新计算
  useLayoutEffect(() => {
    const box = titleBoxRef.current;
    const text = titleTextRef.current;
    if (!box || !text) { setOverflow(0); return; }
    const measure = () => setOverflow(Math.max(0, Math.ceil(text.scrollWidth - box.clientWidth)));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, [title, tracks.length]);

  // 没有本地音乐也没有在线音乐时不占用侧栏空间；播放目录和在线音乐在设置中配置
  if (tracks.length === 0) return null;

  return (
    <div role="group" data-music-player data-playing={playing && !error ? 'true' : undefined} aria-label={t('音乐播放器')} hidden={hidden} className="music-hud space-y-1.5 px-3 py-2 text-xs text-fg-muted">
      {/* 第一行：频谱核心、曲名与播放控制 */}
      <div className="flex items-center gap-2">
        <span className="music-hud-core" aria-hidden="true">
        {playing ? (
          <span className="flex h-4 w-[26px] shrink-0 items-center justify-center gap-[1px]" aria-hidden="true">
            {Array.from({ length: BAR_COUNT }, (_, i) => (
              <span
                key={i}
                ref={(el) => { barsRef.current[i] = el; }}
                className="w-[2px] rounded-full bg-accent"
                style={{ height: BAR_MIN, opacity: 1 - 0.5 * (Math.abs(i - BAR_MID) / BAR_MID) }}
              />
            ))}
          </span>
        ) : (
          <Music size={14} className="shrink-0 text-fg-subtle" aria-hidden="true" />
        )}
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span ref={titleBoxRef} className={`marquee-title-box min-w-0 overflow-hidden whitespace-nowrap text-fg ${error ? 'text-danger' : ''}`} title={title}>
            <span
              ref={titleTextRef}
              className={`marquee-text inline-block ${overflow > 0 ? 'is-overflow' : ''} ${playing && !error ? 'is-playing' : ''}`}
              style={{ '--marquee-dist': `${overflow}px`, '--marquee-duration': `${Math.max(4, overflow / 20 + 3)}s` } as React.CSSProperties}
            >{title}</span>
          </span>
          <span className="music-hud-meta" data-music-meta>
            <span className={`music-hud-led ${playing && !error ? 'is-on' : ''}`} aria-hidden="true" />
            {isLiveStream ? 'LIVE' : `${String(index + 1).padStart(2, '0')} / ${String(tracks.length).padStart(2, '0')}`}
          </span>
        </span>
        <button type="button" className="icon-btn" onClick={() => step(-1)} title={t('上一首')} aria-label={t('上一首')}><SkipBack size={14} /></button>
        <button type="button" className="music-hud-play" onClick={toggle} title={playing ? t('暂停') : t('播放')} aria-label={playing ? t('暂停') : t('播放')}>
          {playing ? <Pause size={15} /> : <Play size={15} />}
        </button>
        <button type="button" className="icon-btn" onClick={() => step(1)} title={t('下一首')} aria-label={t('下一首')}><SkipForward size={14} /></button>
      </div>
      {/* 第二行：进度与音量 */}
      <div className="flex items-center gap-1.5">
        <span className="w-8 shrink-0 text-2xs tabular-nums text-fg-subtle">{fmt(time)}</span>
        <div className={`seekbar min-w-0 flex-1 ${duration === 0 ? 'is-disabled' : ''} ${playing ? 'is-playing' : ''}`}>
          {duration > 0 && <div className="seekbar-fill" style={{ width: `${percent}%` }} />}
          {duration > 0 && <span className="seekbar-text" aria-hidden="true">{Math.floor(percent)}%</span>}
          <input
            type="range"
            aria-label={t('播放进度')}
            className="seek-input"
            min={0}
            max={duration || 0}
            step={0.1}
            value={Math.min(time, duration || 0)}
            disabled={duration === 0}
            onPointerDown={() => { seekingRef.current = true; }}
            onChange={(e) => setTime(Number(e.target.value))}
            onPointerUp={(e) => { commitSeek(); e.currentTarget.blur(); }}
            onKeyUp={commitSeek}
          />
        </div>
        {isLiveStream
          ? <span className="w-8 shrink-0 text-right text-2xs font-medium text-accent">{t('直播')}</span>
          : <span className="w-8 shrink-0 text-right text-2xs tabular-nums text-fg-subtle">{fmt(duration)}</span>}
        <button type="button" className="icon-btn" onClick={() => changeVolume(volume === 0 ? lastVolumeRef.current : 0)} title={volume === 0 ? t('取消静音') : t('静音')} aria-label={volume === 0 ? t('取消静音') : t('静音')}>
          {volume === 0 ? <VolumeX size={14} /> : <Volume2 size={14} />}
        </button>
        <input
          type="range"
          aria-label={t('音量')}
          title={`${Math.round(volume * 100)}%`}
          className="slim w-12 shrink-0"
          min={0}
          max={1}
          step={0.01}
          value={volume}
          onChange={(e) => changeVolume(Number(e.target.value))}
          onPointerUp={(e) => e.currentTarget.blur()}
        />
      </div>
    </div>
  );
};

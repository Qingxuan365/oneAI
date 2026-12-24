import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Music2, SendHorizontal } from 'lucide-react';
import { t } from '../i18n';
import { useSubtitleTrack } from '../hooks/useSubtitleTrack';
import { findCueIndex } from '../subtitles';
import { buildTimestampPrompt, type TerminalPrompt } from '../previewSelection';
import { SubtitleCueList } from './SubtitleCueList';
import { SubtitleEditor } from './SubtitleEditor';
import { MAX_SUBTITLE_EDIT_BYTES } from '../../../shared/subtitleEdits';
import { AnnotationPanel, type ReviewTargets } from './AnnotationPanel';
import { MAX_ANNOTATION_QUOTE, type AnnotationAnchor } from '../../../shared/annotations';
import { videoFrameAt } from '../annotations';
import { ReviewTimeline, type ReviewRange } from './ReviewTimeline';

interface MediaPreviewProps {
  kind: 'video' | 'audio';
  url: string;
  name: string;
  size: string;
  /** 任务目录与文件路径：用来查找同名字幕、生成发送给任务的时间点 */
  cwd?: string;
  filePath?: string;
  /** 把当前时间点发给任务终端；返回是否已发送。不提供时不显示发送按钮 */
  onSendPrompt?: (prompt: TerminalPrompt) => boolean | Promise<boolean>;
  /** 播放失败时显示的打开方式提示（用默认程序打开等） */
  failedNotice?: (message: string) => React.ReactNode;
  reviewEnabled?: boolean;
  reviewTargets?: ReviewTargets;
  /** 外部容器（如成片库双视频同步对照）获取底层媒体元素的钩子 */
  onMediaMount?: (element: (HTMLVideoElement & HTMLAudioElement) | null) => void;
}

interface MediaMeta {
  duration?: number;
  width?: number;
  height?: number;
}

function formatDuration(seconds?: number): string {
  if (seconds === undefined || !Number.isFinite(seconds)) return '';
  const total = Math.round(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

/**
 * 文件预览里的视频与音频：原生播放控件（可拖动、调速、全屏），下方显示时长、分辨率与大小。
 * 同目录有同名字幕时，视频上叠加当前字幕，下方列出全部字幕，点击跳转。
 */
export const MediaPreview: React.FC<MediaPreviewProps> = ({ kind, url, name, size, cwd, filePath, onSendPrompt, failedNotice, reviewEnabled, reviewTargets, onMediaMount }) => {
  const [meta, setMeta] = useState<MediaMeta>({});
  const [failed, setFailed] = useState(false);
  const [activeCue, setActiveCue] = useState(-1);
  const [sent, setSent] = useState<boolean | null>(null);
  const [detectedFps, setDetectedFps] = useState<number | null>(null);
  const [manualFps, setManualFps] = useState('');
  const [range, setRange] = useState<ReviewRange>();
  const rate = manualFps ? Number(manualFps) : detectedFps ?? undefined;
  const mediaRef = useRef<HTMLVideoElement & HTMLAudioElement>(null);
  const onMediaMountRef = useRef(onMediaMount);
  onMediaMountRef.current = onMediaMount;
  const bindMediaRef = (el: (HTMLVideoElement & HTMLAudioElement) | null) => {
    (mediaRef as React.MutableRefObject<(HTMLVideoElement & HTMLAudioElement) | null>).current = el;
    onMediaMountRef.current?.(el);
  };
  const [subtitleRevision, setSubtitleRevision] = useState(0);
  const [subtitleOpen, setSubtitleOpen] = useState(false);
  const track = useSubtitleTrack(cwd, filePath, subtitleRevision);
  const cues = track?.cues;
  const canEditSubtitles = useMemo(() => Boolean(reviewEnabled && cwd && track && !track.original.includes('\ufffd')
    && new TextEncoder().encode(track.original).length <= MAX_SUBTITLE_EDIT_BYTES), [reviewEnabled, cwd, track]);
  useEffect(() => {
    if (!reviewEnabled || kind !== 'video' || !cwd || !filePath) return;
    let current = true;
    void window.electronAPI?.probeAnnotationFps?.(cwd, filePath).then((fps) => { if (current) setDetectedFps(fps); }).catch(() => {});
    return () => { current = false; };
  }, [reviewEnabled, kind, cwd, filePath, url]);

  // 字幕异步读到后按当前播放位置定位一次，暂停在开头时也能看到第一句
  useEffect(() => {
    if (cues && mediaRef.current) setActiveCue(findCueIndex(cues, mediaRef.current.currentTime));
  }, [cues]);

  const onLoadedMetadata = (event: React.SyntheticEvent<HTMLVideoElement | HTMLAudioElement>) => {
    const el = event.currentTarget;
    if (cues) setActiveCue(findCueIndex(cues, el.currentTime));
    setMeta({
      duration: el.duration,
      ...(el instanceof HTMLVideoElement && el.videoWidth ? { width: el.videoWidth, height: el.videoHeight } : {}),
    });
  };
  // timeupdate 每秒约 4 次，只在字幕切换时才更新状态
  const onTimeUpdate = (event: React.SyntheticEvent<HTMLVideoElement | HTMLAudioElement>) => {
    if (!cues) return;
    const next = findCueIndex(cues, event.currentTarget.currentTime);
    setActiveCue((prev) => (prev === next ? prev : next));
  };
  const seek = (seconds: number) => {
    const el = mediaRef.current;
    if (!el) return;
    el.currentTime = seconds;
    if (cues) setActiveCue(findCueIndex(cues, seconds));
  };
  const sendTime = async () => {
    const el = mediaRef.current;
    if (!el || !onSendPrompt || !filePath) return;
    const cueText = cues ? cues[findCueIndex(cues, el.currentTime)]?.text : undefined;
    el.pause();
    const prompt = buildTimestampPrompt(filePath, cwd ?? '', el.currentTime, cueText);
    setSent(await Promise.resolve().then(() => onSendPrompt(prompt)).catch(() => false));
    window.setTimeout(() => setSent(null), 1800);
  };

  const reviewAnchor = (): AnnotationAnchor | null => {
    const video = mediaRef.current;
    if (!video || video.readyState < 2 || video.seeking) return null;
    video.pause();
    const seconds = range?.end ? range.start : video.currentTime;
    const end = Number.isFinite(video.duration) ? Math.max(0, video.duration - 0.0001) : seconds;
    return { kind: 'video', seconds, frame: videoFrameAt(Math.min(seconds, end), rate),
      ...(range?.end ? { endSeconds: range.end } : {}),
      cue: cues?.[findCueIndex(cues, seconds)]?.text.slice(0, MAX_ANNOTATION_QUOTE) };
  };
  const capture = async () => {
    const el = mediaRef.current;
    if (!el || !cwd || !el.videoWidth || !el.videoHeight) return null;
    const rect = el.getBoundingClientRect();
    const pane = el.closest('.overflow-auto')?.getBoundingClientRect();
    const scale = Math.min(rect.width / el.videoWidth, rect.height / el.videoHeight);
    const width = el.videoWidth * scale;
    const height = el.videoHeight * scale;
    const left = rect.left + (rect.width - width) / 2;
    const top = rect.top + (rect.height - height) / 2;
    if (left < 0 || top < 0 || left + width > window.innerWidth || top + height > window.innerHeight
      || (pane && (top < pane.top || top + height > pane.bottom))) return null;
    const hadControls = el.controls;
    el.controls = false;
    try {
      // Let Chromium paint the decoded frame without native playback controls.
      await new Promise<void>((resolve) => {
        const fallback = window.setTimeout(resolve, 120);
        requestAnimationFrame(() => requestAnimationFrame(() => {
          window.clearTimeout(fallback);
          resolve();
        }));
      });
      if (!el.isConnected || el.seeking) return null;
      return await window.electronAPI?.captureAnnotationImage?.(cwd, {
        x: Math.ceil(left), y: Math.ceil(top), width: Math.floor(width - 1), height: Math.floor(height - 1),
      }) ?? null;
    } finally {
      el.controls = hadControls;
    }
  };

  const facts = [
    formatDuration(meta.duration),
    meta.width && meta.height ? `${meta.width} × ${meta.height}` : '',
    size,
  ].filter(Boolean);

  if (failed) {
    const message = t('无法播放此文件：编码格式可能不受支持（例如 ProRes、部分 HEVC 视频）。');
    if (failedNotice) return <div className="media-preview" data-media-preview={kind} data-media-failed>{failedNotice(message)}</div>;
    return (
      <div className="media-preview" data-media-preview={kind} data-media-failed>
        <div className="media-preview-error" role="alert">
          <AlertTriangle size={16} className="shrink-0 text-warning" aria-hidden="true" />
          <span>{t('无法播放此文件：可能是编码格式不受支持，可在资源管理器中用系统播放器打开。')}</span>
        </div>
      </div>
    );
  }

  const cueText = cues && activeCue >= 0 ? cues[activeCue]?.text : '';
  const mediaEvents = { onLoadedMetadata, onTimeUpdate, onSeeked: onTimeUpdate, onError: () => setFailed(true) };

  return (
    <div className="media-preview" data-media-preview={kind}>
      {kind === 'video' ? (
        <div className="media-preview-stage">
          <video
            key={url}
            ref={bindMediaRef}
            // 媒体片段 #t 让播放器预先解码首帧，未播放时不再是黑屏
            src={`${url}#t=0.001`}
            controls
            preload="metadata"
            playsInline
            className="media-preview-video"
            {...mediaEvents}
            aria-label={name}
          />
          {cueText && <div className="media-preview-caption" data-subtitle-overlay aria-hidden="true"><span>{cueText}</span></div>}
        </div>
      ) : (
        <div className="media-preview-audio">
          <div className="media-preview-audio-icon" aria-hidden="true"><Music2 size={22} /></div>
          <div className="min-w-0 truncate text-sm text-fg" title={name}>{name}</div>
          <audio
            key={url}
            ref={bindMediaRef}
            src={url}
            controls
            preload="metadata"
            className="w-full"
            {...mediaEvents}
            aria-label={name}
          />
        </div>
      )}
      {reviewEnabled && kind === 'video' && cwd && filePath && <AnnotationPanel kind="video" cwd={cwd} filePath={filePath} targets={reviewTargets}
        timeline={notes => meta.duration && Number.isFinite(meta.duration) && meta.duration > 0 ?
          <ReviewTimeline key={url} video={mediaRef} url={url} duration={meta.duration} fps={rate}
            cues={cues} notes={notes} range={range} change={setRange} /> : null}
        createAnchor={reviewAnchor} onJump={(anchor) => { if (anchor.kind === 'video') {
          setRange(anchor.endSeconds ? { start: anchor.seconds, end: anchor.endSeconds } : undefined);
          mediaRef.current?.pause(); seek(anchor.seconds);
        } }}
        capture={capture} shortcutTarget={mediaRef}
        controls={<label className="ml-auto flex items-center gap-1 text-fg-muted">
          <span>FPS</span><input type="number" min={1} max={1000} step="any" className="input w-20 px-1.5 py-1"
            aria-label={t('视频帧率')} placeholder={detectedFps ? Number(detectedFps.toFixed(3)).toString() : '—'}
            value={manualFps} onChange={(event) => setManualFps(event.target.value)} />
        </label>} />}
      <div className="media-preview-facts" data-media-facts>
        {facts.map((fact) => <span key={fact}>{fact}</span>)}
        {onSendPrompt && filePath && (
          <button type="button" className="media-preview-send" data-media-send-time onClick={sendTime}
            title={t('暂停并把当前时间点（含当前字幕）发送到任务终端')}>
            <SendHorizontal size={11} aria-hidden="true" />
            {sent === true ? t('已发送') : sent === false ? t('终端未接收内容，请检查任务是否正在运行。') : t('发送时间点')}
          </button>
        )}
      </div>
      {track && <SubtitleCueList name={track.path.split(/[\\/]/).pop() || track.path} cues={track.cues} activeIndex={activeCue} onSeek={seek}
        onEdit={canEditSubtitles
          ? () => { mediaRef.current?.pause(); setSubtitleOpen(true); } : undefined} />}
      {subtitleOpen && track && cwd && <SubtitleEditor cwd={cwd} file={track.path} original={track.original} startAt={cues?.[activeCue]?.start}
        onClose={() => setSubtitleOpen(false)} onSaved={() => setSubtitleRevision((value) => value + 1)} />}
    </div>
  );
};

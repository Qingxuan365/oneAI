import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Music2, SendHorizontal } from 'lucide-react';
import { t } from '../i18n';
import { useSubtitleTrack } from '../hooks/useSubtitleTrack';
import { findCueIndex } from '../subtitles';
import { buildTimestampPrompt, type TerminalPrompt } from '../previewSelection';
import { SubtitleCueList } from './SubtitleCueList';

interface MediaPreviewProps {
  kind: 'video' | 'audio';
  url: string;
  name: string;
  size: string;
  /** 任务目录与文件路径：用来查找同名字幕、生成发送给任务的时间点 */
  cwd?: string;
  filePath?: string;
  /** 把当前时间点发给任务终端；返回是否已发送。不提供时不显示发送按钮 */
  onSendPrompt?: (prompt: TerminalPrompt) => boolean;
  /** 播放失败时显示的打开方式提示（用默认程序打开等） */
  failedNotice?: (message: string) => React.ReactNode;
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
export const MediaPreview: React.FC<MediaPreviewProps> = ({ kind, url, name, size, cwd, filePath, onSendPrompt, failedNotice }) => {
  const [meta, setMeta] = useState<MediaMeta>({});
  const [failed, setFailed] = useState(false);
  const [activeCue, setActiveCue] = useState(-1);
  const [sent, setSent] = useState<boolean | null>(null);
  const mediaRef = useRef<HTMLVideoElement & HTMLAudioElement>(null);
  const track = useSubtitleTrack(cwd, filePath);
  const cues = track?.cues;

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
  const sendTime = () => {
    const el = mediaRef.current;
    if (!el || !onSendPrompt || !filePath) return;
    const cueText = cues ? cues[findCueIndex(cues, el.currentTime)]?.text : undefined;
    el.pause();
    setSent(onSendPrompt(buildTimestampPrompt(filePath, cwd ?? '', el.currentTime, cueText)));
    window.setTimeout(() => setSent(null), 1800);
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
            ref={mediaRef}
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
            ref={mediaRef}
            src={url}
            controls
            preload="metadata"
            className="w-full"
            {...mediaEvents}
            aria-label={name}
          />
        </div>
      )}
      <div className="media-preview-facts" data-media-facts>
        {facts.map((fact) => <span key={fact}>{fact}</span>)}
        {onSendPrompt && filePath && (
          <button type="button" className="media-preview-send" data-media-send-time onClick={sendTime}
            title={t('暂停并把当前时间点（含当前字幕）发送到任务终端')}>
            <SendHorizontal size={11} aria-hidden="true" />
            {sent === true ? t('已发送') : sent === false ? t('没有可发送的任务') : t('发送时间点')}
          </button>
        )}
      </div>
      {track && <SubtitleCueList name={track.path.split(/[\/]/).pop() || track.path} cues={track.cues} activeIndex={activeCue} onSeek={seek} />}
    </div>
  );
};

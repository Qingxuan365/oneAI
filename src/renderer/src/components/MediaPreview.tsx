import React, { useState } from 'react';
import { AlertTriangle, Music2 } from 'lucide-react';
import { t } from '../i18n';

interface MediaPreviewProps {
  kind: 'video' | 'audio';
  url: string;
  name: string;
  size: string;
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

/** 文件预览里的视频与音频：原生播放控件（可拖动、调速、全屏），下方显示时长、分辨率与大小 */
export const MediaPreview: React.FC<MediaPreviewProps> = ({ kind, url, name, size, failedNotice }) => {
  const [meta, setMeta] = useState<MediaMeta>({});
  const [failed, setFailed] = useState(false);

  const onLoadedMetadata = (event: React.SyntheticEvent<HTMLVideoElement | HTMLAudioElement>) => {
    const el = event.currentTarget;
    setMeta({
      duration: el.duration,
      ...(el instanceof HTMLVideoElement && el.videoWidth ? { width: el.videoWidth, height: el.videoHeight } : {}),
    });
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

  return (
    <div className="media-preview" data-media-preview={kind}>
      {kind === 'video' ? (
        <div className="media-preview-stage">
          <video
            key={url}
            // 媒体片段 #t 让播放器预先解码首帧，未播放时不再是黑屏
            src={`${url}#t=0.001`}
            controls
            preload="metadata"
            playsInline
            className="media-preview-video"
            onLoadedMetadata={onLoadedMetadata}
            onError={() => setFailed(true)}
            aria-label={name}
          />
        </div>
      ) : (
        <div className="media-preview-audio">
          <div className="media-preview-audio-icon" aria-hidden="true"><Music2 size={22} /></div>
          <div className="min-w-0 truncate text-sm text-fg" title={name}>{name}</div>
          <audio
            key={url}
            src={url}
            controls
            preload="metadata"
            className="w-full"
            onLoadedMetadata={onLoadedMetadata}
            onError={() => setFailed(true)}
            aria-label={name}
          />
        </div>
      )}
      <div className="media-preview-facts" data-media-facts>
        {facts.map((fact) => <span key={fact}>{fact}</span>)}
      </div>
    </div>
  );
};

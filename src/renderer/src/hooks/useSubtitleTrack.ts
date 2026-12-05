import { useEffect, useState } from 'react';
import { parseSubtitles, subtitleCandidates, type SubtitleCue } from '../subtitles';

export interface SubtitleTrack {
  path: string;
  cues: SubtitleCue[];
  original: string;
}

/**
 * 查找视频同目录、同名的字幕文件（.srt / .vtt / .ass / .ssa，按顺序取第一个存在的）并解析。
 * 读取走文件预览同一个接口，受任务目录边界与大小上限约束；找不到或解析为空时返回 null。
 */
export function useSubtitleTrack(cwd: string | undefined, mediaPath: string | undefined, revision = 0): SubtitleTrack | null {
  const [track, setTrack] = useState<SubtitleTrack | null>(null);
  useEffect(() => {
    setTrack(null);
    const read = window.electronAPI?.readPreviewFile;
    if (!cwd || !mediaPath || !read) return;
    let cancelled = false;
    void (async () => {
      for (const candidate of subtitleCandidates(mediaPath)) {
        try {
          // 字幕只取内容，不需要 Git 修改标记
          const result = await read(cwd, candidate, { gitChanges: false });
          if (cancelled) return;
          if (result?.kind !== 'text') continue;
          const cues = parseSubtitles(result.content, candidate);
          if (cues.length > 0) { setTrack({ path: result.path || candidate, cues, original: result.content }); return; }
        } catch { /* 读取失败时尝试下一个候选 */ }
      }
    })();
    return () => { cancelled = true; };
  }, [cwd, mediaPath, revision]);
  return track;
}

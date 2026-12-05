/**
 * 字幕文件解析（SRT / WebVTT / ASS·SSA），只取时间轴与文字，不渲染样式（纯函数）。
 * 供文件预览里的视频字幕叠加与字幕列表使用。
 */
export interface SubtitleCue {
  /** 秒 */
  start: number;
  end: number;
  text: string;
}

export const SUBTITLE_EXTENSIONS = ['.srt', '.vtt', '.ass', '.ssa'] as const;
export const MAX_SUBTITLE_CUES = 20000;

/** `01:02:03,456`、`02:03.4`、`1:02:03.45`（ASS 百分秒）转秒数，无法解析时返回 NaN */
export function parseSubtitleTime(raw: string): number {
  const match = /^\s*(?:(\d+):)?(\d{1,2}):(\d{1,2})(?:[.,](\d{1,3}))?\s*$/.exec(raw);
  if (!match) return NaN;
  const [, h, m, s, frac] = match;
  const fraction = frac ? Number(frac) / 10 ** frac.length : 0;
  return Number(h || 0) * 3600 + Number(m) * 60 + Number(s) + fraction;
}

const stripTags = (text: string) => text.replace(/<[^>]*>/g, '').replace(/\{[^}]*\}/g, '');

function finish(cues: SubtitleCue[]): SubtitleCue[] {
  const valid = cues.filter((cue) => Number.isFinite(cue.start) && Number.isFinite(cue.end) && cue.end >= cue.start && cue.text);
  valid.sort((a, b) => a.start - b.start || a.end - b.end);
  return valid.slice(0, MAX_SUBTITLE_CUES);
}

/** SRT 与 WebVTT：以空行分块，含 `-->` 的行为时间轴，之后的行是文字（NOTE / STYLE 块没有时间轴，自然跳过） */
function parseBlocks(content: string): SubtitleCue[] {
  const cues: SubtitleCue[] = [];
  for (const block of content.split(/\n\s*\n/)) {
    const lines = block.split('\n');
    const timing = lines.findIndex((line) => line.includes('-->'));
    if (timing < 0) continue;
    const [left, right] = lines[timing].split('-->');
    // VTT 时间后可能跟 position:10% 等设置，只取第一个词
    const start = parseSubtitleTime(left);
    const end = parseSubtitleTime((right || '').trim().split(/\s+/)[0] || '');
    const text = stripTags(lines.slice(timing + 1).join('\n')).trim();
    cues.push({ start, end, text });
    if (cues.length > MAX_SUBTITLE_CUES) break;
  }
  return cues;
}

/** ASS / SSA：按 [Events] 段的 Format 行确定 Start / End / Text 列，Text 是最后一列、可以含逗号 */
function parseAss(content: string): SubtitleCue[] {
  const cues: SubtitleCue[] = [];
  let inEvents = false;
  let fields: string[] = ['layer', 'start', 'end', 'style', 'name', 'marginl', 'marginr', 'marginv', 'effect', 'text'];
  for (const line of content.split('\n')) {
    const trimmed = line.trim();
    if (/^\[.*\]$/.test(trimmed)) { inEvents = trimmed.toLowerCase() === '[events]'; continue; }
    if (!inEvents) continue;
    if (/^format\s*:/i.test(trimmed)) {
      fields = trimmed.slice(trimmed.indexOf(':') + 1).split(',').map((field) => field.trim().toLowerCase());
      continue;
    }
    if (!/^dialogue\s*:/i.test(trimmed)) continue;
    const values = trimmed.slice(trimmed.indexOf(':') + 1).split(',');
    const textIndex = fields.indexOf('text');
    if (textIndex < 0 || values.length < fields.length) continue;
    const text = values.slice(textIndex).join(',')
      .replace(/\{[^}]*\}/g, '')
      .replace(/\\[Nn]/g, '\n')
      .replace(/\\h/g, ' ')
      .trim();
    cues.push({ start: parseSubtitleTime(values[fields.indexOf('start')] ?? ''), end: parseSubtitleTime(values[fields.indexOf('end')] ?? ''), text });
    if (cues.length > MAX_SUBTITLE_CUES) break;
  }
  return cues;
}

export function parseSubtitles(content: string, fileName: string): SubtitleCue[] {
  const text = content.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  return finish(/\.(ass|ssa)$/i.test(fileName) ? parseAss(text) : parseBlocks(text));
}

/** 当前时间对应的字幕序号（cues 已按开始时间排序）；没有正在显示的字幕时返回 -1 */
export function findCueIndex(cues: SubtitleCue[], time: number): number {
  let lo = 0;
  let hi = cues.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (cues[mid].start <= time) { found = mid; lo = mid + 1; } else hi = mid - 1;
  }
  // 开始时间不晚于当前时间的最后一条可能已结束，往前找仍在显示的（字幕重叠时）
  for (let i = found; i >= 0 && i > found - 8; i--) if (time < cues[i].end) return i;
  return -1;
}

/** 视频同目录、同名的字幕文件候选（`clip.mp4` → `clip.srt`、`clip.vtt`…），按优先级排列 */
export function subtitleCandidates(mediaPath: string): string[] {
  const dot = mediaPath.lastIndexOf('.');
  const slash = Math.max(mediaPath.lastIndexOf('/'), mediaPath.lastIndexOf('\\'));
  const base = dot > slash ? mediaPath.slice(0, dot) : mediaPath;
  return SUBTITLE_EXTENSIONS.map((ext) => `${base}${ext}`);
}

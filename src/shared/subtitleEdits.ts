export const MAX_SUBTITLE_EDIT_BYTES = 1024 * 1024;
export const MAX_EDITABLE_CUES = 20_000;
const TIME = /^(?:(\d+):)?(\d{1,2}):(\d{1,2})[.,](\d{1,3})$/;

export interface EditableSubtitleCue {
  offset: number;
  start: number;
  text: string;
}

export interface SubtitleTextEdit { offset: number; text: string }

function seconds(value: string): number {
  const match = TIME.exec(value.trim());
  return match ? Number(match[1] || 0) * 3600 + Number(match[2]) * 60 + Number(match[3]) + Number(`0.${match[4]}`) : NaN;
}

const protectedText = (ass: boolean) => ass ? /\{[^{}\r\n]*\}|\\[Nnh]/g : /<[^<>\r\n]*>|&(?:#\d+|#x[\da-f]+|[a-z][a-z\d]+);/gi;
const isAss = (file: string) => /\.(ass|ssa)$/i.test(file);
export const isEditableSubtitle = (file: string) => /\.(srt|vtt|ass|ssa)$/i.test(file);

export function mapSubtitleText(file: string, text: string, map: (value: string) => string): string {
  let index = 0;
  let output = '';
  for (const mark of text.matchAll(protectedText(isAss(file)))) {
    output += map(text.slice(index, mark.index)) + mark[0];
    index = mark.index + mark[0].length;
  }
  return output + map(text.slice(index));
}

/** Extract exact source ranges, leaving all timestamps, separators and metadata outside the ranges. */
export function extractEditableSubtitles(source: string, file: string): EditableSubtitleCue[] {
  if (!isEditableSubtitle(file)) return [];
  const lines = Array.from(source.matchAll(/[^\r\n]*(?:\r\n|\r|\n|$)/g), (match) => ({
    text: match[0].replace(/[\r\n]+$/, ''),
    offset: match.index,
  }));
  const cues: EditableSubtitleCue[] = [];
  if (isAss(file)) {
    let events = false;
    let fieldCount = 10;
    let timeIndex = 1;
    let textIsLast = true;
    for (const line of lines) {
      const value = line.text.trim();
      if (/^\[.*\]$/.test(value)) { events = /^\[events\]$/i.test(value); continue; }
      if (!events) continue;
      if (/^format\s*:/i.test(value)) {
        const fields = value.slice(value.indexOf(':') + 1).toLowerCase().split(',').map((field) => field.trim());
        fieldCount = fields.length;
        timeIndex = fields.indexOf('start');
        textIsLast = fields.at(-1) === 'text';
        continue;
      }
      if (!textIsLast || timeIndex < 0 || !/^dialogue\s*:/i.test(value)) continue;
      let cursor = line.text.indexOf(':') + 1;
      let start = NaN;
      for (let field = 0; field < fieldCount - 1 && cursor > 0; field++) {
        const comma = line.text.indexOf(',', cursor);
        if (comma >= 0 && field === timeIndex) start = seconds(line.text.slice(cursor, comma));
        cursor = comma + 1;
      }
      if (cursor && Number.isFinite(start)) cues.push({ offset: line.offset + cursor, start, text: line.text.slice(cursor) });
      if (cues.length >= MAX_EDITABLE_CUES) break;
    }
  } else {
    let block: typeof lines = [];
    const finish = () => {
      if (!block.length || /^(?:WEBVTT|NOTE|STYLE|REGION)(?:\s|$)/.test(block[0].text.trim())) return;
      const timing = block.slice(0, 2).findIndex((line) => /^\s*\S+\s+-->\s+\S+/.test(line.text));
      if (timing < 0 || timing >= block.length - 1) return;
      const [left, right] = block[timing].text.trim().split(/\s+-->\s+/);
      const start = seconds(left);
      const end = seconds(right.split(/\s+/)[0]);
      if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return;
      const offset = block[timing + 1].offset;
      const last = block.at(-1)!;
      cues.push({ offset, start, text: source.slice(offset, last.offset + last.text.length) });
    };
    for (const line of lines) {
      if (!line.text.trim()) { finish(); block = []; }
      else block.push(line);
      if (cues.length >= MAX_EDITABLE_CUES) break;
    }
    if (cues.length < MAX_EDITABLE_CUES) finish();
  }
  return cues;
}

export function applySubtitleTextEdits(source: string, file: string, edits: unknown): string | null {
  if (!Array.isArray(edits) || !edits.length || edits.length > MAX_EDITABLE_CUES) return null;
  const cues = new Map(extractEditableSubtitles(source, file).map((cue) => [cue.offset, cue]));
  const seen = new Set<number>();
  const changes: { cue: EditableSubtitleCue; text: string }[] = [];
  const ass = isAss(file);
  for (const edit of edits as SubtitleTextEdit[]) {
    const cue = edit && cues.get(edit.offset);
    if (!cue || seen.has(cue.offset) || typeof edit.text !== 'string' || edit.text.length > 16_384 || !edit.text.trim() || /[\0\uFEFF]/.test(edit.text)) return null;
    if (ass ? /[\r\n]/.test(edit.text) : /(?:^|\r\n|\r|\n)[ \t]*(?:\r\n|\r|\n|$)/.test(edit.text)) return null;
    if (JSON.stringify(cue.text.match(protectedText(ass))) !== JSON.stringify(edit.text.match(protectedText(ass)))) return null;
    seen.add(cue.offset);
    changes.push({ cue, text: edit.text });
  }
  let next = '';
  let offset = 0;
  for (const { cue, text } of changes.sort((a, b) => a.cue.offset - b.cue.offset)) {
    next += source.slice(offset, cue.offset) + text;
    offset = cue.offset + cue.text.length;
  }
  return next + source.slice(offset);
}

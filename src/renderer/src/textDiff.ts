export type DiffKind = 'equal' | 'removed' | 'added';
export interface TextChange { kind: DiffKind; text: string }

const MAX_EDIT_DISTANCE = 160;
const MAX_DIFF_TOKENS = 30_000;
const sentencePattern = /[^。！？.!?\n]+[。！？.!?]*|[。！？.!?]+|\n/g;
const wordPattern = /\p{Script=Han}|(?:(?!\p{Script=Han})[\p{L}\p{M}\p{N}_])+|[^\S\n]+|[\s\S]/gu;

function append(parts: TextChange[], kind: DiffKind, text: string): void {
  if (!text) return;
  const last = parts.at(-1);
  if (last?.kind === kind) last.text += text;
  else parts.push({ kind, text });
}

/** Bounded Myers shortest edit script. Distances above the cap use the caller's common edges. */
function shortestEdits(before: string[], after: string[]): TextChange[] | null {
  const max = Math.min(MAX_EDIT_DISTANCE, before.length + after.length);
  if (before.length + after.length > MAX_DIFF_TOKENS || Math.abs(before.length - after.length) > max) return null;
  const offset = max + 1;
  const furthest = new Int32Array(max * 2 + 3);
  const trace: Int32Array[] = [];
  for (let distance = 0; distance <= max; distance++) {
    trace.push(furthest.slice());
    for (let diagonal = -distance; diagonal <= distance; diagonal += 2) {
      const index = offset + diagonal;
      const down = diagonal === -distance || (diagonal !== distance && furthest[index - 1] < furthest[index + 1]);
      let x = down ? furthest[index + 1] : furthest[index - 1] + 1;
      let y = x - diagonal;
      while (x < before.length && y < after.length && before[x] === after[y]) { x++; y++; }
      furthest[index] = x;
      if (x < before.length || y < after.length) continue;
      const edits: TextChange[] = [];
      for (let step = distance; step >= 0; step--) {
        const values = trace[step];
        const track = x - y;
        const pivot = offset + track;
        const inserted = track === -step || (track !== step && values[pivot - 1] < values[pivot + 1]);
        const previousTrack = inserted ? track + 1 : track - 1;
        const previousX = values[offset + previousTrack];
        const previousY = previousX - previousTrack;
        while (x > previousX && y > previousY) { edits.push({ kind: 'equal', text: before[--x] }); y--; }
        if (step > 0) edits.push(inserted ? { kind: 'added', text: after[--y] } : { kind: 'removed', text: before[--x] });
      }
      return edits.reverse();
    }
  }
  return null;
}

function compareTokens(before: string[], after: string[]): TextChange[] {
  const parts: TextChange[] = [];
  let start = 0;
  let endBefore = before.length;
  let endAfter = after.length;
  while (start < endBefore && start < endAfter && before[start] === after[start]) start++;
  while (endBefore > start && endAfter > start && before[endBefore - 1] === after[endAfter - 1]) { endBefore--; endAfter--; }
  append(parts, 'equal', before.slice(0, start).join(''));
  const left = before.slice(start, endBefore);
  const right = after.slice(start, endAfter);
  const edits = left.length && right.length ? shortestEdits(left, right) : null;
  if (edits) {
    for (const edit of edits) append(parts, edit.kind, edit.text);
  } else {
    append(parts, 'removed', left.join(''));
    append(parts, 'added', right.join(''));
  }
  append(parts, 'equal', before.slice(endBefore).join(''));
  return parts;
}

export function diffWriting(baseline: string, current: string): TextChange[] {
  const tokenize = (text: string, pattern: RegExp) => text.match(pattern) ?? [];
  const before = baseline.replace(/\r\n?/g, '\n');
  const after = current.replace(/\r\n?/g, '\n');
  const sentences = compareTokens(tokenize(before, sentencePattern), tokenize(after, sentencePattern));
  const parts: TextChange[] = [];
  let removed = '';
  let added = '';
  const flush = () => {
    if (!removed && !added) return;
    for (const edit of compareTokens(tokenize(removed, wordPattern), tokenize(added, wordPattern))) append(parts, edit.kind, edit.text);
    removed = ''; added = '';
  };
  for (const sentence of sentences) {
    if (sentence.kind === 'removed') removed += sentence.text;
    else if (sentence.kind === 'added') added += sentence.text;
    else { flush(); append(parts, 'equal', sentence.text); }
  }
  flush();
  return parts;
}

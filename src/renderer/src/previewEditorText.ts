/** Textareas expose LF. Carry the file's original separators through each edit. */
export function applyEditorText(previous: string, value: string): string {
  const endings = previous.match(/\r\n?|\n/g) ?? [];
  const preferred = endings[0] ?? '\n';
  if (endings.every((ending) => ending === preferred)) return value.replace(/\n/g, preferred);

  const normalized = previous.replace(/\r\n?/g, '\n');
  let start = 0;
  let oldEnd = normalized.length;
  let newEnd = value.length;
  while (start < oldEnd && start < newEnd && normalized[start] === value[start]) start++;
  while (oldEnd > start && newEnd > start && normalized[oldEnd - 1] === value[newEnd - 1]) {
    oldEnd--;
    newEnd--;
  }
  const before = normalized.slice(0, start).split('\n').length - 1;
  const removed = normalized.slice(start, oldEnd).split('\n').length - 1;
  const inserted = value.slice(start, newEnd).split('\n').length - 1;
  let index = 0;
  return value.replace(/\n/g, (ending, offset: number) => {
    const line = index++;
    if (offset < start) return endings[line];
    if (offset >= newEnd) return endings[line + removed - inserted];
    return line - before < removed ? endings[line] : endings[before - 1] ?? endings[before] ?? ending;
  });
}

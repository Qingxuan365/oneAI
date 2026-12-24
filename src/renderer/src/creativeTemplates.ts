export const MAX_BATCH_TEMPLATE_ROWS = 50;

export function extractTemplateVariables(text: string): string[] {
  return [...new Set(Array.from(text.matchAll(/\{\{([^{}\n]+)\}\}/g), m => m[1]))];
}

export function renderTemplate(text: string, values: Record<string, string>): string {
  return text.replace(/\{\{([^{}\n]+)\}\}/g, (_, key) => (Object.hasOwn(values, key) ? values[key] : ''));
}

export type BatchTemplateParseResult =
  | { ok: true; entries: Record<string, string>[] }
  | { ok: false; entries: []; errorKind: 'empty' }
  | { ok: false; entries: []; errorKind: 'limit'; count: number; max: number }
  | { ok: false; entries: []; errorKind: 'invalidRow'; line: number; expected: number };

export function parseBatchTemplateRows(raw: string, variables: string[]): BatchTemplateParseResult {
  if (!variables.length) return { ok: false, entries: [], errorKind: 'empty' };
  const rows: { line: number; text: string }[] = [];
  raw.split(/\r?\n/).forEach((lineText, index) => {
    const trimmed = lineText.trim();
    if (trimmed) rows.push({ line: index + 1, text: trimmed });
  });
  if (!rows.length) return { ok: false, entries: [], errorKind: 'empty' };
  if (rows.length > MAX_BATCH_TEMPLATE_ROWS) {
    return { ok: false, entries: [], errorKind: 'limit', count: rows.length, max: MAX_BATCH_TEMPLATE_ROWS };
  }
  const entries: Record<string, string>[] = [];
  for (const row of rows) {
    const parts = variables.length === 1
      ? [row.text]
      : (row.text.includes('\t') ? row.text.split('\t') : row.text.split('|')).map(part => part.trim());
    if (parts.length !== variables.length || parts.some(part => !part)) {
      return { ok: false, entries: [], errorKind: 'invalidRow', line: row.line, expected: variables.length };
    }
    const record: Record<string, string> = {};
    variables.forEach((key, index) => { record[key] = parts[index]; });
    entries.push(record);
  }
  return { ok: true, entries };
}

export function renderBatchTemplates(text: string, entries: Record<string, string>[]): string {
  if (!entries.length) return '';
  if (entries.length === 1) return renderTemplate(text, entries[0]);
  return entries.map((values, index) => `[${index + 1}/${entries.length}]\n${renderTemplate(text, values)}`).join('\n\n---\n\n');
}

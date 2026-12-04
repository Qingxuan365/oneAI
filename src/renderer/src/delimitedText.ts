/** CSV / TSV 解析（RFC 4180：双引号包裹、"" 转义、引号内可换行），带行列上限 */
export const MAX_TABLE_ROWS = 100_000;
export const MAX_TABLE_COLS = 200;
const MAX_CELL_CHARS = 2000;

export interface DelimitedTable {
  rows: string[][];
  truncatedRows: boolean;
  truncatedCols: boolean;
}

export function delimiterOf(filePath: string, sample: string): string {
  if (/\.tsv$/i.test(filePath)) return '\t';
  // 欧洲地区导出的 CSV 常用分号分隔：首行里分号明显多于逗号时按分号解析
  const firstLine = sample.slice(0, sample.indexOf('\n') >= 0 ? sample.indexOf('\n') : 4096);
  const count = (char: string) => firstLine.split(char).length - 1;
  return count(';') > count(',') ? ';' : ',';
}

export function parseDelimited(text: string, delimiter: string, maxRows = MAX_TABLE_ROWS, maxCols = MAX_TABLE_COLS): DelimitedTable {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  let truncatedCols = false;
  const source = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const pushCell = () => {
    if (row.length < maxCols) row.push(cell.length > MAX_CELL_CHARS ? `${cell.slice(0, MAX_CELL_CHARS)}…` : cell);
    else truncatedCols = true;
    cell = '';
  };
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (quoted) {
      if (char === '"') {
        if (source[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
      } else cell += char;
      continue;
    }
    if (char === '"' && cell === '') { quoted = true; continue; }
    if (char === delimiter) { pushCell(); continue; }
    if (char === '\r' || char === '\n') {
      if (char === '\r' && source[i + 1] === '\n') i++;
      pushCell();
      rows.push(row);
      row = [];
      if (rows.length >= maxRows) {
        return { rows, truncatedRows: i + 1 < source.length, truncatedCols };
      }
      continue;
    }
    cell += char;
  }
  if (cell !== '' || row.length > 0) { pushCell(); rows.push(row); }
  return { rows, truncatedRows: false, truncatedCols };
}

/** 0-based 列序号转 Excel 列名：0 → A，26 → AA */
export function columnName(index: number): string {
  let name = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  return name;
}

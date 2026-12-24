import { highlightPreview, type PreviewToken } from '../previewHighlight';
import { t } from '../i18n';

interface DiffCell {
  number: number;
  text: string;
  tokens?: PreviewToken[];
  changed?: boolean;
}

type DiffRow = string | [DiffCell | undefined, DiffCell | undefined];

function splitRows(lines: string[]): DiffRow[] {
  const rows: DiffRow[] = [];
  let oldLine = 0;
  let newLine = 0;
  let inHunk = false;
  let removed: DiffCell[] = [];
  let added: DiffCell[] = [];
  let previousCells: DiffCell[] = [];

  function flushChanges() {
    for (let i = 0; i < Math.max(removed.length, added.length); i++) {
      rows.push([removed[i], added[i]]);
    }
    removed = [];
    added = [];
  }

  for (const line of lines) {
    const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
    if (hunk) {
      flushChanges();
      oldLine = Number(hunk[1]);
      newLine = Number(hunk[2]);
      inHunk = true;
      rows.push(line);
    } else if (inHunk && line.startsWith('-')) {
      const cell = { number: oldLine++, text: line.slice(1), changed: true };
      removed.push(cell);
      previousCells = [cell];
    } else if (inHunk && line.startsWith('+')) {
      const cell = { number: newLine++, text: line.slice(1), changed: true };
      added.push(cell);
      previousCells = [cell];
    } else if (inHunk && line.startsWith(' ')) {
      flushChanges();
      const before = { number: oldLine++, text: line.slice(1) };
      const after = { number: newLine++, text: line.slice(1) };
      previousCells = [before, after];
      rows.push([before, after]);
    } else if (inHunk && line.startsWith('\\ ')) {
      for (const cell of previousCells) cell.text += '\n' + line;
    } else {
      flushChanges();
      inHunk = false;
      rows.push(line);
    }
  }
  flushChanges();
  return rows;
}

function SplitCell({ cell, before }: { cell?: DiffCell; before?: boolean }) {
  const color = cell?.changed
    ? before ? 'bg-danger/10 text-danger' : 'bg-success/10 text-success'
    : cell ? 'text-fg-muted' : 'bg-surface';
  return (
    <div className={`flex min-w-0 items-start gap-2 px-2 ${color} ${before ? 'border-r border-line' : ''}`}>
      <span className="min-w-[4ch] shrink-0 select-none text-right tabular-nums text-fg-subtle">{cell?.number}</span>
      <span className="min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere]">{cell?.tokens?.length ? cell.tokens.map((token,i) => <span key={i} className={token.className}>{token.text}</span>) : cell?.text || ' '}</span>
    </div>
  );
}

export function GitSplitDiff({ lines, file }: { lines: string[]; file?: string }) {
  const rows = splitRows(lines);
  if (file) {
    for (const side of [0, 1]) {
      const cells = rows.flatMap(row => typeof row === 'string' || !row[side] ? [] : [row[side]!]);
      const tokens = highlightPreview(cells.map(cell => cell.text.replace(/\n/g, ' ')).join('\n'), file);
      cells.forEach((cell,i) => { if (!cell.text.includes('\n')) cell.tokens = tokens?.[i]; });
    }
  }
  return (
    <div className="grid grid-cols-2 font-mono text-xs leading-5" data-git-change-diff>
      <div className="sticky top-0 border-b border-r border-line bg-surface px-3 py-1 font-sans text-fg">{t('修改前')}</div>
      <div className="sticky top-0 border-b border-line bg-surface px-3 py-1 font-sans text-fg">{t('修改后')}</div>
      {rows.map((row, index) => (
        typeof row === 'string' ? (
          <div key={index} className={`col-span-2 whitespace-pre-wrap px-3 [overflow-wrap:anywhere] ${row.startsWith('@@') ? 'bg-accent/10 text-accent' : 'text-fg-subtle'}`}>
            {row || ' '}
          </div>
        ) : (
          <div key={index} className="col-span-2 grid grid-cols-2" data-quote={file ? row.map((cell,side) =>
            cell ? (side ? '+' : '-') + cell.number + ' ' + cell.text : '').filter(Boolean).join('\n') : undefined}>
            <SplitCell cell={row[0]} before />
            <SplitCell cell={row[1]} />
          </div>
        )
      ))}
    </div>
  );
}

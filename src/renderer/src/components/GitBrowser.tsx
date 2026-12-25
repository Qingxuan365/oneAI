import { gitGraph } from '../gitGraph';
import { useMemo, useRef, useState } from 'react';
import { RefreshCw, X } from 'lucide-react';
import { useGitBrowse } from '../hooks/useGitBrowse';
import { buildSelectionPrompt, type TerminalPrompt } from '../previewSelection';
import { t } from '../i18n';
import { GitSplitDiff } from './GitSplitDiff';

interface Props {
  dir: string;
  branches: string[];
  actions?: (path: string, hash?: string) => React.ReactNode;
  send?: (prompt: TerminalPrompt) => boolean | Promise<boolean>;
  refresh: () => void;
  close: () => void;
}

export function GitBrowser({ dir, branches, send, refresh, close, actions }: Props) {
  const [revision, update] = useState(0);
  const [branch, filter] = useState('');
  const [skip, page] = useState(0);
  const [hash, select] = useState<string>();
  const [query, search] = useState('');
  const [path, open] = useState('');
  const [top, scroll] = useState(0);
  const [mode, view] = useState(0);
  const history = useGitBrowse(dir, { kind: 'log', branch, skip }, revision);
  const [pages, remember] = useState<string[][]>([[]]);
  const graph = useMemo(() => gitGraph(history?.commits?.slice(0,50) ?? [], pages[skip / 50]), [history, pages, skip]);
  const listing = useGitBrowse(dir, { kind: 'files', hash }, revision);
  const files = useMemo(() => listing?.files?.filter(f => f.path.toLowerCase().includes(query.toLowerCase())) ?? [], [listing, query]);
  const file = files.find(f => f.path === path) ?? files[0];
  const detail = useGitBrowse(dir, file ? { kind: 'diff', hash, file: file.path, full: mode === 2 } : null, revision);
  const start = Math.max(0, Math.floor(top / 28) - 4);
  function choose(value?: string) {
    select(value); open(''); scroll(0); search('');
  }
  const label = hash?.slice(0, 8) ?? t('未提交变更');
  return <div className="flex min-h-0 flex-1 text-xs" data-git-browser>
    <aside className="flex w-[32%] min-w-[185px] max-w-[440px] flex-col border-r border-line bg-surface">
      <div className="flex items-center gap-1 p-2">
        <select className="input min-w-0 flex-1" value={branch} onChange={e => { filter(e.target.value); page(0); choose(); }}>
          <option value="">{t('全部分支')}</option>
          {branches.map(b => <option key={b}>{b}</option>)}
        </select>
        <button className="icon-btn" title={t('刷新')} onClick={() => { page(0); update(revision + 1); scroll(0); refresh(); }}><RefreshCw size={14}/></button>
      </div>
      <button className={'px-3 py-2 text-left font-medium ' + (!hash ? 'bg-warning/10 text-warning' : 'text-fg')} onClick={() => choose()}>●　{t('未提交变更')}</button>
      <div className="flex min-h-0 flex-[3] flex-col border-y border-line bg-canvas">
        <div className="flex items-center gap-2 p-2"><span className="font-mono text-accent">{hash?.slice(0,8)}</span>
          <input className="input min-w-0 flex-1" value={query} placeholder={t('筛选文件')} onChange={e => { search(e.target.value); scroll(0); }}/>
          <span className="text-fg-subtle">{files.length}</span></div>
        <div className="min-h-0 flex-1 overflow-auto" key={JSON.stringify([hash,query,revision])} onScroll={e => scroll(e.currentTarget.scrollTop)}>
          {listing?.error || (!listing ? '…' : !files.length && <p className="p-3 text-fg-subtle">{t('没有匹配的变更')}</p>)}
          <div style={{ height: files.length * 28, paddingTop: start * 28 }}>
            {files.slice(start,start + 100).map(f => <button key={f.path} title={f.path} onClick={() => open(f.path)}
              className={'flex h-7 w-full items-center gap-2 px-3 hover:bg-accent/10 ' + (f === file ? 'bg-accent/15 text-accent' : '')}>
              <b className={f.code === 'D' ? 'text-danger' : 'A?'.includes(f.code) ? 'text-success' : 'text-warning'}>{f.code}</b>
              <span className="flex-1 truncate text-left" dir="rtl"><bdi>{f.path}</bdi></span>
              {f.plus && <span className="font-mono text-success">+{f.plus} <span className="text-danger">−{f.minus}</span></span>}
            </button>)}
          </div>
        </div>
      </div>
      <div className="flex items-center gap-2 px-3 py-1 text-fg-subtle"><span className="flex-1">{t('提交历史')}</span>
        <button className="icon-btn" disabled={!skip} onClick={() => page(skip - 50)}>‹</button>
        {skip / 50 + 1}
        <button className="icon-btn" disabled={(history?.commits?.length ?? 0) <= 50} onClick={() => { remember([...pages.slice(0, skip / 50 + 1), graph.lanes]); page(skip + 50); }}>›</button>
      </div>
      <div key={branch + skip} className="min-h-0 flex-[2] overflow-auto">
        {history?.error}
        {graph.rows.map(({ commit: c, node, through, connected, parents, width }) => <button key={c.hash} title={c.title + ' ' + c.refs}
          className={'block w-full px-3 text-left hover:bg-accent/10 ' + (hash === c.hash ? 'bg-accent/15' : '')} onClick={() => choose(c.hash)}>
          <div className="flex h-12 items-center gap-2">
            <svg className="shrink-0" width={width * 14} height="48" aria-hidden="true" data-git-parents={parents.length}>
              {through.map(({from,to}) => <path key={from} d={edge(from,to,0)} fill="none" stroke={color(from)} strokeWidth="1.6"/>)}
              {connected && <path d={'M'+x(node)+' 0v24'} stroke={color(node)} strokeWidth="1.6"/>}
              {parents.map(to => <path key={to} d={edge(node,to,24)} fill="none" stroke={color(to)} strokeWidth="1.6"/>)}
              <circle cx={x(node)} cy="24" r={parents.length > 1 ? 4.5 : 3} fill={color(node)}/>
              {(parents.length > 1 || hash === c.hash) && <circle cx={x(node)} cy="24" r="2" className="fill-current text-surface"/>}
            </svg>
            <div className="min-w-0 flex-1">
              <div className="truncate">{c.title || c.hash}</div>
              <div className="truncate font-mono text-2xs text-fg-subtle">{c.date}　<span className="text-accent">{c.hash.slice(0,7)} {c.refs}</span></div>
            </div>
          </div>
        </button>)}
      </div>
    </aside>
    <section className="flex min-w-0 flex-1 flex-col">
      <header className="flex flex-wrap items-center gap-1 border-b border-line px-3 py-2">
        <span className="min-w-0 flex-1 truncate font-medium" title={file?.path}>{file?.path}</span>
        {[t('并排'),t('统一'),t('全文')].map((name,i) => <button className={mode === i ? 'btn-primary' : 'btn-secondary'} key={i} onClick={() => view(i)}>{name}</button>)}
        {actions && file && actions(file.path, hash)}
        <button className="icon-btn" title={t('文件')} onClick={close}><X size={14}/></button>
      </header>
      {file && listing?.root && (detail?.error ? <p className="p-4 break-all text-danger">{detail.error}</p> : detail ?
        <Change key={JSON.stringify([hash,file.path,mode,revision])} diff={detail.diff ?? ''} dir={listing.root} file={file.path} label={label} unified={mode === 1} send={send} toFlow={!!actions}/> : '…')}
    </section>
  </div>;
}

function Change({ diff, dir, file, label, unified, send, toFlow }: Pick<Props,'dir'|'send'> & {diff:string;file:string;label:string;unified:boolean;toFlow:boolean}) {
  const ref = useRef<HTMLDivElement>(null);
  const [feedback, report] = useState('');
  const lines = useMemo(() => diff.trimEnd().split(/\r?\n/), [diff]);
  const split = !unified && lines.some(l => l.startsWith('@@ '));
  async function quote() {
    const selection = window.getSelection();
    const range = selection?.rangeCount && !selection.isCollapsed ? selection.getRangeAt(0) : null;
    const rows = [...(ref.current?.querySelectorAll<HTMLElement>('[data-quote]') ?? [])];
    const selected = range && ref.current?.contains(range.commonAncestorContainer) ? rows.filter(row => range.intersectsNode(row)) : [];
    const text = selected.length ? selected.map(row => row.dataset.quote).join('\n') : diff;
    const prompt = buildSelectionPrompt({ text: label + '\n' + text }, file, dir);
    const ok = prompt && await send?.(prompt);
    report(ok ? (toFlow ? t('已添加步骤') : t('已发送到任务终端')) : t('终端未接收内容，请检查任务是否正在运行。'));
  }
  return <>
    <div className="flex items-center gap-2 border-b border-line bg-surface px-3 py-1 text-fg-subtle">
      <span className="flex-1">{label}　{feedback}</span>
      <button className="btn-secondary text-accent" disabled={!send || !diff} onMouseDown={e => e.preventDefault()} onClick={quote}>{toFlow ? t('差异加入流程') : t('引用给 Agent')}</button>
    </div>
    <div ref={ref} className="preview-code min-h-0 flex-1 overflow-auto">
      {!diff ? <p className="p-4">{t('没有可显示的文本差异')}</p> : lines.length > 12000 ? <pre className="p-2">{diff}</pre> :
        split ? <GitSplitDiff lines={lines} file={file}/> : <pre className="font-mono text-xs leading-5">{lines.map((line,i) =>
          <div key={i} data-quote={line} className={line.startsWith('+') ? 'bg-success/10 text-success' : line.startsWith('-') ? 'bg-danger/10 text-danger' : line.startsWith('@@') ? 'bg-accent/10 text-accent' : ''}>{line || ' '}</div>)}</pre>}
    </div>
  </>;
}

const x = (lane: number) => 7 + 14 * lane;
const color = (lane: number) => ['#5599ef','#20b798','#dc9542','#aa78e0'][lane % 4];
function edge(from: number, to: number, start: number) {
  return 'M' + x(from) + ' ' + start + ' V24 C' + x(from) + ' 38 ' + x(to) + ' 34 ' + x(to) + ' 48';
}

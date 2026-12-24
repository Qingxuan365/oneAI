import { useState } from 'react';
import { t } from '../i18n';
import { folderKey } from '../workspaceState';
import type { TerminalPrompt } from '../previewSelection';
import {
  extractTemplateVariables,
  parseBatchTemplateRows,
  renderBatchTemplates,
  renderTemplate,
} from '../creativeTemplates';
import { Modal } from './Modal';

type Tool = 'shots' | 'ideas' | 'tasks' | 'templates';
type Send = (prompt: TerminalPrompt) => boolean | Promise<boolean>;
type Item = { id: string; title: string; notes: string; path: string; seconds: string; voice: string; stage: number };
const empty: Item = { id: '', title: '', notes: '', path: '', seconds: '5', voice: '', stage: 0 };

export function InsertCreativePrompt({ text, send }: { text: string; send?: Send }) {
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const insert = async () => {
    setBusy(true);
    let ok = false;
    try {
      const multiline = text.trim().replace(/[\x00-\x09\x0b-\x1f\x7f-\x9f]/g, ' ');
      ok = Boolean(await send?.({ multiline, singleLine: multiline.replace(/\s+/g, ' ') }));
    } catch { /* Report failure below. */ }
    setBusy(false);
    setStatus(ok ? t('已填入，请在终端确认') : t('填入失败，请检查当前任务'));
  };
  return <span className="inline-flex flex-wrap items-center gap-2">
    <button type="button" data-creative-insert className="btn-secondary" disabled={!text.trim() || busy} onClick={insert}>{t('填入当前终端')}</button>
    <span role="status" className="text-xs">{status}</span>
  </span>;
}

export function CreativeTools({ cwd, video, send }: { cwd: string; video: boolean; send?: Send }) {
  const [tool, setTool] = useState<Tool>();
  const labels = { shots: t('分镜管理'), ideas: t('选题看板'), tasks: t('创作任务'), templates: t('提示词模板库') };
  const tools: Tool[] = [video ? 'shots' : 'ideas', 'tasks', 'templates'];
  return <>
    {tools.map(key => <button key={key} data-creative-tool={key} className="btn-secondary" onClick={() => setTool(key)}>{labels[key]}</button>)}
    {tool && <Modal isOpen title={labels[tool]} titleId="creative-tools" widthClass="max-w-5xl" onClose={() => setTool(undefined)}>
      <Planner tool={tool} send={send} storageKey={'oneai-creative-v1:' + tool + (tool === 'templates' ? '' : ':' + folderKey(cwd))} />
    </Modal>}
  </>;
}

function readItems(key: string, stages: number) {
  try {
    const raw = localStorage.getItem(key);
    const items: Item[] = JSON.parse(raw ?? '[]');
    if (Array.isArray(items) && items.every(row => row && Object.keys(empty).every(k =>
      typeof row[k as keyof Item] === typeof empty[k as keyof Item]) && row.id && Number.isInteger(row.stage)
      && row.stage >= 0 && row.stage < stages)) return { items, raw };
  } catch { /* Never overwrite unreadable data. */ }
  return null;
}

function Planner({ tool, storageKey, send }: { tool: Tool; storageKey: string; send?: Send }) {
  const shots = tool === 'shots';
  const template = tool === 'templates';
  const ideas = tool === 'ideas';
  const stages = ideas ? [t('灵感收集'), t('待调研'), t('写作中'), t('待审核'), t('已定稿'), t('已发布')]
    : template ? [t('提示词模板库')] : [t('待处理'), t('进行中'), t('待复核'), t('已完成')];
  const [data, setData] = useState(() => readItems(storageKey, stages.length));
  const [draft, setDraft] = useState(empty);
  const [error, setError] = useState('');
  const [values, setValues] = useState<Record<string, string>>({});
  const [batchMode, setBatchMode] = useState(false);
  const [batchText, setBatchText] = useState('');
  const [removing, setRemoving] = useState('');
  const [dragged, setDragged] = useState('');
  if (!data) return <p role="alert">{t('读取失败')}</p>;
  const { items, raw } = data;
  const select = (row: Item) => { setDraft(row); setValues({}); setBatchMode(false); setBatchText(''); setRemoving(''); };
  const save = (rows: Item[]) => {
    try {
      if (localStorage.getItem(storageKey) !== raw) throw new Error();
      const next = JSON.stringify(rows);
      localStorage.setItem(storageKey, next);
      setData({ items: rows, raw: next });
      setError('');
      return true;
    } catch { setError(t('保存失败，请检查存储空间或重新打开面板')); return false; }
  };
  const move = (index: number, step: number) => {
    const rows = items.slice();
    rows.splice(index + step, 0, ...rows.splice(index, 1));
    save(rows);
  };
  const complete = items.filter(row => row.stage === stages.length - 1).length;
  const valid = draft.title.trim() && (!shots || (Number.isFinite(+draft.seconds) && +draft.seconds > 0)) && (!template || draft.notes.trim());
  const variables = extractTemplateVariables(draft.notes);
  const useBatch = template && batchMode && variables.length > 0;
  const batchResult = useBatch ? parseBatchTemplateRows(batchText, variables) : null;
  const batchError = batchResult && !batchResult.ok
    ? batchResult.errorKind === 'limit'
      ? t('单次批量最多填入 {max} 条，当前共 {count} 条', { max: batchResult.max, count: batchResult.count })
      : batchResult.errorKind === 'invalidRow'
        ? t('第 {line} 行需填写 {count} 个变量，用 | 或 Tab 分隔', { line: batchResult.line, count: batchResult.expected })
        : ''
    : '';
  const prompt = template
    ? useBatch
      ? (batchResult?.ok ? renderBatchTemplates(draft.notes, batchResult.entries) : '')
      : renderTemplate(draft.notes, values)
    : [shots ? t('请只修改以下镜头') : t('请处理以下创作内容'), draft.title, draft.notes,
      shots && draft.seconds + ' s', draft.voice, draft.path].filter(Boolean).join('\n');
  const canInsert = Boolean(valid) && (
    !template || (useBatch
      ? Boolean(batchResult?.ok)
      : variables.every(key => Object.hasOwn(values, key) && values[key].trim()))
  );
  const field = (key: 'title' | 'path' | 'seconds' | 'voice', label: string) => (
    <label className="block">{label}<input data-creative-field={key} className="input w-full" value={draft[key]}
      type={key === 'seconds' ? 'number' : 'text'} onChange={e => setDraft({ ...draft, [key]: e.target.value })} /></label>
  );
  return <div data-planner={tool} className="space-y-4 text-ui">
    <div className="flex flex-wrap items-center gap-3 text-xs text-fg-muted">
      <button data-planner-new className="btn-secondary" onClick={() => select(empty)}>{t('新增条目')}</button>
      {template ? t('本机所有项目共用') : <>{t('本机当前项目')} · {stages.at(-1)} {complete}/{items.length}</>}
      {shots && <strong>{Number(items.reduce((sum, row) => sum + Number(row.seconds), 0).toFixed(2))} s</strong>}
      {error && <span role="alert" className="text-warning">{error}</span>}
    </div>
    <div className="flex flex-wrap gap-5">
      <div className="min-w-0 flex-1 basis-96 overflow-auto">
        <div className={ideas || tool === 'tasks' ? 'grid grid-cols-2 gap-3' : 'space-y-2'}>
          {(shots || template ? [0] : stages.map((_, i) => i)).map(stage => (
            <section key={stage} className="min-w-0 border-t border-line pt-2">
              {!shots && !template && <h3 className="mb-2 font-semibold text-accent">{stages[stage]} · {items.filter(row => row.stage === stage).length}</h3>}
              {items.map((row, index) => !shots && !template && row.stage !== stage ? null :
                <div key={row.id} className="flex items-center gap-1 border-b border-line/50 py-1"
                  draggable={shots}
                  onDragStart={event => {
                    if (!shots) return;
                    event.dataTransfer.effectAllowed = 'move';
                    event.dataTransfer.setData('application/x-oneai-shot', row.id);
                    setDragged(row.id);
                  }}
                  onDragEnd={() => setDragged('')}
                  onDragOver={event => { if (shots && dragged) event.preventDefault(); }}
                  onDrop={event => {
                    if (!shots || !dragged) return;
                    event.preventDefault();
                    const from = items.findIndex(item => item.id === dragged);
                    if (from >= 0 && from !== index) move(from, index - from);
                    setDragged('');
                  }}>
                  <button data-planner-row className="min-w-0 flex-1 rounded px-2 py-2 text-left hover:bg-hover aria-pressed:bg-selected"
                    aria-pressed={draft.id === row.id} onClick={() => select(row)}>
                    <strong className="block truncate">{shots && String(index + 1).padStart(2, '0') + ' · '}{row.title}</strong>
                    {shots && <span className="text-xs text-accent">{row.seconds} s · {stages[row.stage]}</span>}
                    <span className="block truncate text-xs text-fg-muted">{row.notes || row.path}</span>
                  </button>
                  {shots && <>
                    <button className="icon-btn" aria-label={t('上移镜头')} disabled={!index} onClick={() => move(index, -1)}>↑</button>
                    <button className="icon-btn" aria-label={t('下移镜头')} disabled={index === items.length - 1} onClick={() => move(index, 1)}>↓</button>
                  </>}
                </div>)}
            </section>
          ))}
        </div>
      </div>
      <div className="min-w-0 flex-1 basis-72 space-y-2 text-xs">
        {field('title', t('条目名称'))}
        {!template && <select data-creative-stage className="input w-full" aria-label={t('创作进度')} value={draft.stage} onChange={e => setDraft({ ...draft, stage: Number(e.target.value) })}>
          {stages.map((s, i) => <option key={s} value={i}>{s}</option>)}
        </select>}
        {shots && field('seconds', t('镜头时长（秒）'))}
        <label className="block">{template ? t('模板正文，用双花括号标记变量') : shots ? t('画面描述') : t('创作要求')}
          <textarea data-creative-field="notes" className="input min-h-20 w-full" placeholder={template ? '{{topic}}' : ''} value={draft.notes} onChange={e => setDraft({ ...draft, notes: e.target.value })} /></label>
        {shots && field('voice', t('镜头旁白'))}
        {!template && field('path', shots ? t('素材路径') : t('关联稿件或文件路径'))}
        <div className="flex flex-wrap gap-2">
          <button data-planner-save className="btn-primary" disabled={!valid} onClick={() => {
            const next = { ...draft, title: draft.title.trim(), id: draft.id || crypto.randomUUID() };
            if (save(draft.id ? items.map(row => row.id === draft.id ? next : row) : [...items, next])) setDraft(next);
          }}>{t('保存条目')}</button>
          {draft.id && <button className="btn-secondary" onClick={() => {
            if (removing !== draft.id) setRemoving(draft.id);
            else if (save(items.filter(row => row.id !== draft.id))) select(empty);
          }}>{removing === draft.id ? t('确认移除条目') : t('移除条目')}</button>}
        </div>
        {template && variables.length > 0 && <div className="flex flex-wrap items-center gap-2 pt-1">
          <button type="button" data-template-mode="single" className="btn-secondary aria-pressed:border-accent aria-pressed:bg-selected aria-pressed:text-accent" aria-pressed={!useBatch} onClick={() => setBatchMode(false)}>{t('单条填入')}</button>
          <button type="button" data-template-mode="batch" className="btn-secondary aria-pressed:border-accent aria-pressed:bg-selected aria-pressed:text-accent" aria-pressed={useBatch} onClick={() => setBatchMode(true)}>{t('批量填入')}</button>
          {useBatch && batchResult?.ok && <span className="text-fg-muted">{t('已解析 {count} 条', { count: batchResult.entries.length })}</span>}
        </div>}
        {template && !useBatch && variables.map(key => <label key={key} className="block break-all">{key}
          <input data-template-variable className="input w-full" value={Object.hasOwn(values, key) ? values[key] : ''} onChange={e => setValues({ ...values, [key]: e.target.value })} /></label>)}
        {useBatch && <label className="block">{variables.length > 1 ? t('每行一条，用 | 或 Tab 按顺序分隔变量') : t('每行一条变量值')}
          <textarea data-template-batch className="input min-h-24 w-full" placeholder={variables.join(' | ')} value={batchText} onChange={e => setBatchText(e.target.value)} />
        </label>}
        {batchError && <p role="alert" className="text-warning">{batchError}</p>}
        {canInsert && <>
          <pre className="max-h-32 overflow-auto whitespace-pre-wrap break-words bg-canvas p-2">{prompt}</pre>
          <InsertCreativePrompt key={prompt} text={prompt} send={send} />
        </>}
      </div>
    </div>
  </div>;
}

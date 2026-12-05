import { useState } from 'react';
import { Film, FolderOpen, Images, Music2 } from 'lucide-react';
import type { ArtifactScan, ArtifactVersion, ProjectArtifact } from '../../../shared/projectArtifacts';
import { useArtifactPreview } from '../hooks/useArtifactPreview';
import { dateLocale, t } from '../i18n';
import { Modal } from './Modal';
import { MediaPreview } from './MediaPreview';

interface Props {
  cwd: string;
  output: string;
  scan?: ArtifactScan;
  onChangeOutput: (input: string) => boolean;
  onClose: () => void;
  onOpenFile: (file: string) => void;
}

function versionDate(version: ArtifactVersion): string {
  return new Intl.DateTimeFormat(dateLocale(), { dateStyle: 'short', timeStyle: 'medium' }).format(version.observedAt);
}

function ArtifactPreview({ cwd, version, name }: { cwd: string; version: ArtifactVersion; name: string }) {
  const preview = useArtifactPreview(cwd, version);
  if (preview === undefined) return <p role="status" className="p-3">{t('读取中…')}</p>;
  if (preview?.kind === 'image') return <div className="flex min-h-20 justify-center bg-canvas/80">
    <img src={preview.dataUrl} alt={name} className="max-h-[55vh] max-w-full object-contain" />
  </div>;
  if (preview?.kind === 'video' || preview?.kind === 'audio') return <MediaPreview
    key={version.id} url={preview.url} kind={preview.kind} name={name}
    size={`${Math.round(version.size / 1024)} KB`} />;
  return <p role="status" className="p-3 text-fg-muted">{t('无法预览该版本。')}</p>;
}

function Versions({ cwd, artifact, onOpenFile }: { cwd: string; artifact: ProjectArtifact; onOpenFile: (file: string) => void }) {
  const [selectedId, setSelectedId] = useState('');
  const [compareId, setCompareId] = useState('');
  const [showPair, setShowPair] = useState(false);
  const versions = artifact.versions;
  const current = versions.find((version) => version.id === selectedId) ?? versions[0];
  const alternatives = versions.filter((version) => version.id !== current.id);
  const alternate = alternatives.find((version) => version.id === compareId) ?? alternatives[0];
  const pair = showPair && artifact.kind === 'image' && Boolean(alternate);
  const name = artifact.path.split('/').at(-1) || artifact.path;
  const versionLabel = (version: ArtifactVersion) => `${t('版本 {n}', { n: versions.length - versions.indexOf(version) })} · ${versionDate(version)}`;
  return <div data-artifact-versions className="min-w-0 space-y-2">
    <div className="flex flex-wrap items-center gap-2">
      <label className="flex flex-wrap items-center gap-1 text-fg-muted">
        {t('查看版本')}
        <select className="input w-auto max-w-full px-2 py-1" value={current.id} onChange={(event) => setSelectedId(event.target.value)}>
          {versions.map((version) => <option key={version.id} value={version.id}>
            {versionLabel(version)}
          </option>)}
        </select>
      </label>
      {artifact.kind === 'image' && versions.length > 1 && <button type="button" data-artifact-compare className="btn-secondary" aria-pressed={pair}
        onClick={() => setShowPair(!showPair)}>{t('左右对照')}</button>}
      {current.previewPath === artifact.path && <button type="button" className="btn-ghost inline-flex items-center gap-1 px-2 py-1.5"
        onClick={() => onOpenFile(artifact.path)}><FolderOpen size={13} aria-hidden="true" />{t('打开文件预览')}</button>}
    </div>
    {pair && alternate && <label className="flex flex-wrap items-center gap-1 text-fg-muted">
      {t('对照版本')}
      <select className="input w-auto px-2 py-1" value={alternate.id} onChange={(event) => setCompareId(event.target.value)}>
        {alternatives.map((version) => <option key={version.id} value={version.id}>{versionLabel(version)}</option>)}
      </select>
    </label>}
    <div className={pair ? 'grid grid-cols-2 gap-2' : ''}>
      {pair && alternate && <figure className="min-w-0 overflow-hidden rounded-lg border border-line/70">
        <figcaption className="truncate p-2 text-2xs text-fg-muted">{versionLabel(alternate)}</figcaption>
        <ArtifactPreview key={alternate.id} cwd={cwd} version={alternate} name={name} />
      </figure>}
      <figure className="min-w-0 overflow-hidden rounded-lg border border-line/70">
        {pair && <figcaption className="truncate p-2 text-2xs text-fg-muted">{versionLabel(current)}</figcaption>}
        <ArtifactPreview key={current.id} cwd={cwd} version={current} name={name} />
      </figure>
    </div>
  </div>;
}

export function ArtifactShelf({ cwd, output, scan, onChangeOutput, onClose, onOpenFile }: Props) {
  const [folder, setFolder] = useState(output);
  const [invalid, setInvalid] = useState(false);
  const [selected, setSelected] = useState('');
  const current = scan?.items.find((item) => item.path === selected) ?? scan?.items[0];
  return <Modal isOpen onClose={onClose} title={t('成片库')} titleId="artifact-shelf-title" icon={<Film size={16} />} widthClass="max-w-5xl">
    <section data-artifact-shelf className="space-y-3 text-ui">
      <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => {
        event.preventDefault();
        setInvalid(!onChangeOutput(folder));
      }}>
        <label className="flex min-w-36 flex-1 flex-col gap-1">
          {t('产物目录')}<input className="input px-2 py-1.5" maxLength={240} value={folder} onChange={(event) => { setFolder(event.target.value); setInvalid(false); }} />
        </label>
        <button type="submit" className="btn-secondary">{t('应用')}</button>
      </form>
      {(invalid || scan?.state === 'invalid') && <p role="alert" className="text-danger">{t('请选择项目内有效的相对目录。')}</p>}
      {scan === undefined && <p role="status">{t('读取中…')}</p>}
      {scan?.state === 'error' && <p role="status" className="text-danger">{t('无法读取成片库。')}</p>}
      {scan?.state === 'missing' && <p role="status" className="text-fg-muted">{t('产物目录尚未创建。')}</p>}
      {scan?.state === 'ready' && !scan.items.length && <p role="status" className="text-fg-muted">{t('尚无可预览的成片、音频或静帧。')}</p>}
      {scan?.limited && <p role="status" className="text-warning">{t('部分产物尚未归档或超出扫描与存储上限。')}</p>}
      {current && <div className="grid min-w-0 gap-3 md:grid-cols-[minmax(160px,1fr)_minmax(0,3fr)]">
        <div className="max-h-[45vh] min-w-0 overflow-auto" aria-label={t('成片列表')}>
          {scan?.items.map((item) => {
            const Icon = item.kind === 'image' ? Images : item.kind === 'audio' ? Music2 : Film;
            return <button type="button" key={item.path} data-artifact-item={item.path} aria-pressed={current.path === item.path}
              className={`mb-1 flex w-full min-w-0 items-center gap-2 rounded-lg px-2 py-2 text-left ${current.path === item.path ? 'bg-selected text-fg' : 'text-fg-muted hover:bg-hover'}`}
              title={item.path} onClick={() => setSelected(item.path)}>
              <Icon size={15} className="shrink-0 text-accent" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate">{item.path}</span>
              <span className="shrink-0 text-2xs text-fg-muted">{item.versions.length}</span>
            </button>;
          })}
        </div>
        <Versions key={current.path} cwd={cwd} artifact={current} onOpenFile={onOpenFile} />
      </div>}
    </section>
  </Modal>;
}

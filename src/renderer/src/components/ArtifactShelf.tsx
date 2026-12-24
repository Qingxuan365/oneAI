import { useCallback, useEffect, useRef, useState } from 'react';
import { Film, FolderOpen, Images, Music2 } from 'lucide-react';
import type { ArtifactScan, ArtifactVersion, ProjectArtifact } from '../../../shared/projectArtifacts';
import { useArtifactPreview } from '../hooks/useArtifactPreview';
import { dateLocale, t } from '../i18n';
import type { TerminalPrompt } from '../previewSelection';
import type { ReviewTargets } from './AnnotationPanel';
import { Modal } from './Modal';
import { MediaPreview } from './MediaPreview';

interface Props {
  cwd: string;
  output: string;
  scan?: ArtifactScan;
  reviewTargets?: ReviewTargets;
  onSendPrompt?: (prompt: TerminalPrompt) => boolean | Promise<boolean>;
  onChangeOutput: (input: string) => boolean;
  onClose: () => void;
  onOpenFile: (file: string) => void;
}

function versionDate(version: ArtifactVersion): string {
  return new Intl.DateTimeFormat(dateLocale(), { dateStyle: 'short', timeStyle: 'medium' }).format(version.observedAt);
}

function clampMediaTime(target: HTMLMediaElement, time: number): number {
  if (!Number.isFinite(time) || time < 0) return 0;
  return Number.isFinite(target.duration) && target.duration > 0 ? Math.min(time, target.duration) : time;
}

function ArtifactPreview({
  cwd,
  artifactPath,
  version,
  name,
  reviewTargets,
  onSendPrompt,
  onMediaMount,
}: {
  cwd: string;
  artifactPath: string;
  version: ArtifactVersion;
  name: string;
  reviewTargets?: ReviewTargets;
  onSendPrompt?: (prompt: TerminalPrompt) => boolean | Promise<boolean>;
  onMediaMount?: (element: (HTMLVideoElement & HTMLAudioElement) | null) => void;
}) {
  const preview = useArtifactPreview(cwd, version);
  const isCurrentFile = version.previewPath === artifactPath;
  if (preview === undefined) return <p role="status" className="p-3">{t('读取中…')}</p>;
  if (preview?.kind === 'image') {
    return (
      <div className="flex min-h-20 justify-center bg-canvas/80">
        <img src={preview.dataUrl} alt={name} className="max-h-[55vh] max-w-full object-contain" />
      </div>
    );
  }
  if (preview?.kind === 'video' || preview?.kind === 'audio') {
    return (
      <MediaPreview
        key={version.id}
        url={preview.url}
        kind={preview.kind}
        name={name}
        size={`${Math.round(version.size / 1024)} KB`}
        cwd={isCurrentFile ? cwd : undefined}
        filePath={isCurrentFile ? artifactPath : undefined}
        reviewEnabled={isCurrentFile && preview.kind === 'video'}
        reviewTargets={isCurrentFile ? reviewTargets : undefined}
        onSendPrompt={isCurrentFile ? onSendPrompt : undefined}
        onMediaMount={onMediaMount}
      />
    );
  }
  return <p role="status" className="p-3 text-fg-muted">{t('无法预览该版本。')}</p>;
}

function Versions({
  cwd,
  artifact,
  reviewTargets,
  onSendPrompt,
  onOpenFile,
}: {
  cwd: string;
  artifact: ProjectArtifact;
  reviewTargets?: ReviewTargets;
  onSendPrompt?: (prompt: TerminalPrompt) => boolean | Promise<boolean>;
  onOpenFile: (file: string) => void;
}) {
  const [selectedId, setSelectedId] = useState('');
  const [compareId, setCompareId] = useState('');
  const [showPair, setShowPair] = useState(false);
  const [syncPlayback, setSyncPlayback] = useState(true);
  const [leftEl, setLeftEl] = useState<HTMLMediaElement | null>(null);
  const [rightEl, setRightEl] = useState<HTMLMediaElement | null>(null);
  const syncingRef = useRef(false);

  const versions = artifact.versions;
  const current = versions.find((version) => version.id === selectedId) ?? versions[0];
  const alternatives = versions.filter((version) => version.id !== current.id);
  const alternate = alternatives.find((version) => version.id === compareId) ?? alternatives[0];
  const canCompare = artifact.kind === 'image' || artifact.kind === 'video';
  const pair = showPair && canCompare && Boolean(alternate);
  const videoPair = pair && artifact.kind === 'video';
  const name = artifact.path.split('/').at(-1) || artifact.path;
  const versionLabel = (version: ArtifactVersion) => `${t('版本 {n}', { n: versions.length - versions.indexOf(version) })} · ${versionDate(version)}`;

  const mountLeft = useCallback((el: (HTMLVideoElement & HTMLAudioElement) | null) => setLeftEl(el), []);
  const mountRight = useCallback((el: (HTMLVideoElement & HTMLAudioElement) | null) => setRightEl(el), []);

  useEffect(() => {
    if (!videoPair || !syncPlayback || !leftEl || !rightEl) return;
    const mirror = (source: HTMLMediaElement, peer: HTMLMediaElement, action: 'play' | 'pause' | 'seek' | 'rate') => {
      if (syncingRef.current) return;
      syncingRef.current = true;
      try {
        if (action === 'rate' && Number.isFinite(source.playbackRate) && peer.playbackRate !== source.playbackRate) {
          peer.playbackRate = source.playbackRate;
        }
        if (action === 'seek' || action === 'play' || action === 'pause') {
          const targetTime = clampMediaTime(peer, source.currentTime);
          if (Math.abs(peer.currentTime - targetTime) > (action === 'seek' || source.paused ? 0.0005 : 0.04)) {
            peer.currentTime = targetTime;
          }
        }
        if (action === 'play' && peer.paused) {
          void peer.play().catch(() => {});
        } else if (action === 'pause' && !peer.paused) {
          peer.pause();
        }
      } finally {
        window.setTimeout(() => { syncingRef.current = false; }, 0);
      }
    };
    const onLeftPlay = () => mirror(leftEl, rightEl, 'play');
    const onRightPlay = () => mirror(rightEl, leftEl, 'play');
    const onLeftPause = () => mirror(leftEl, rightEl, 'pause');
    const onRightPause = () => mirror(rightEl, leftEl, 'pause');
    const onLeftSeek = () => mirror(leftEl, rightEl, 'seek');
    const onRightSeek = () => mirror(rightEl, leftEl, 'seek');
    const onLeftRate = () => mirror(leftEl, rightEl, 'rate');
    const onRightRate = () => mirror(rightEl, leftEl, 'rate');

    leftEl.addEventListener('play', onLeftPlay);
    rightEl.addEventListener('play', onRightPlay);
    leftEl.addEventListener('pause', onLeftPause);
    rightEl.addEventListener('pause', onRightPause);
    leftEl.addEventListener('seeked', onLeftSeek);
    rightEl.addEventListener('seeked', onRightSeek);
    leftEl.addEventListener('ratechange', onLeftRate);
    rightEl.addEventListener('ratechange', onRightRate);
    return () => {
      leftEl.removeEventListener('play', onLeftPlay);
      rightEl.removeEventListener('play', onRightPlay);
      leftEl.removeEventListener('pause', onLeftPause);
      rightEl.removeEventListener('pause', onRightPause);
      leftEl.removeEventListener('seeked', onLeftSeek);
      rightEl.removeEventListener('seeked', onRightSeek);
      leftEl.removeEventListener('ratechange', onLeftRate);
      rightEl.removeEventListener('ratechange', onRightRate);
    };
  }, [videoPair, syncPlayback, leftEl, rightEl]);

  const alignFrames = () => {
    if (!leftEl || !rightEl) return;
    syncingRef.current = true;
    try {
      rightEl.pause();
      leftEl.pause();
      leftEl.currentTime = clampMediaTime(leftEl, rightEl.currentTime);
    } finally {
      window.setTimeout(() => { syncingRef.current = false; }, 0);
    }
  };

  return (
    <div data-artifact-versions className="min-w-0 space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex flex-wrap items-center gap-1 text-fg-muted">
          {t('查看版本')}
          <select className="input w-auto max-w-full px-2 py-1" value={current.id} onChange={(event) => setSelectedId(event.target.value)}>
            {versions.map((version) => (
              <option key={version.id} value={version.id}>
                {versionLabel(version)}
              </option>
            ))}
          </select>
        </label>
        {canCompare && versions.length > 1 && (
          <button
            type="button"
            data-artifact-compare
            className="btn-secondary"
            aria-pressed={pair}
            onClick={() => setShowPair(!showPair)}
          >
            {t('左右对照')}
          </button>
        )}
        {videoPair && (
          <>
            <label className="inline-flex items-center gap-1.5 text-2xs text-fg-muted">
              <input
                type="checkbox"
                data-artifact-sync
                checked={syncPlayback}
                onChange={(event) => setSyncPlayback(event.target.checked)}
              />
              {t('同步播放')}
            </label>
            <button
              type="button"
              data-artifact-align-time
              className="btn-ghost px-2 py-1 text-2xs"
              onClick={alignFrames}
            >
              {t('对齐当前帧')}
            </button>
          </>
        )}
        {current.previewPath === artifact.path && (
          <button
            type="button"
            className="btn-ghost inline-flex items-center gap-1 px-2 py-1.5"
            onClick={() => onOpenFile(artifact.path)}
          >
            <FolderOpen size={13} aria-hidden="true" />
            {t('打开文件预览')}
          </button>
        )}
      </div>
      {pair && alternate && (
        <label className="flex flex-wrap items-center gap-1 text-fg-muted">
          {t('对照版本')}
          <select className="input w-auto px-2 py-1" value={alternate.id} onChange={(event) => setCompareId(event.target.value)}>
            {alternatives.map((version) => (
              <option key={version.id} value={version.id}>{versionLabel(version)}</option>
            ))}
          </select>
        </label>
      )}
      <div className={pair ? 'grid grid-cols-2 gap-2' : ''}>
        {pair && alternate && (
          <figure className="min-w-0 overflow-hidden rounded-lg border border-line/70">
            <figcaption className="truncate p-2 text-2xs text-fg-muted">{versionLabel(alternate)}</figcaption>
            <ArtifactPreview
              key={alternate.id}
              cwd={cwd}
              artifactPath={artifact.path}
              version={alternate}
              name={name}
              reviewTargets={reviewTargets}
              onSendPrompt={onSendPrompt}
              onMediaMount={mountLeft}
            />
          </figure>
        )}
        <figure className="min-w-0 overflow-hidden rounded-lg border border-line/70">
          {pair && <figcaption className="truncate p-2 text-2xs text-fg-muted">{versionLabel(current)}</figcaption>}
          <ArtifactPreview
            key={current.id}
            cwd={cwd}
            artifactPath={artifact.path}
            version={current}
            name={name}
            reviewTargets={reviewTargets}
            onSendPrompt={onSendPrompt}
            onMediaMount={mountRight}
          />
        </figure>
      </div>
    </div>
  );
}

export function ArtifactShelf({ cwd, output, scan, reviewTargets, onSendPrompt, onChangeOutput, onClose, onOpenFile }: Props) {
  const [folder, setFolder] = useState(output);
  const [invalid, setInvalid] = useState(false);
  const [selected, setSelected] = useState('');
  const current = scan?.items.find((item) => item.path === selected) ?? scan?.items[0];
  return (
    <Modal isOpen onClose={onClose} title={t('成片库')} titleId="artifact-shelf-title" icon={<Film size={16} />} widthClass="max-w-5xl">
      <section data-artifact-shelf className="space-y-3 text-ui">
        <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => {
          event.preventDefault();
          setInvalid(!onChangeOutput(folder));
        }}>
          <label className="flex min-w-36 flex-1 flex-col gap-1">
            {t('产物目录')}
            <input
              className="input px-2 py-1.5"
              maxLength={240}
              value={folder}
              onChange={(event) => { setFolder(event.target.value); setInvalid(false); }}
            />
          </label>
          <button type="submit" className="btn-secondary">{t('应用')}</button>
        </form>
        {(invalid || scan?.state === 'invalid') && <p role="alert" className="text-danger">{t('请选择项目内有效的相对目录。')}</p>}
        {scan === undefined && <p role="status">{t('读取中…')}</p>}
        {scan?.state === 'error' && <p role="status" className="text-danger">{t('无法读取成片库。')}</p>}
        {scan?.state === 'missing' && <p role="status" className="text-fg-muted">{t('产物目录尚未创建。')}</p>}
        {scan?.state === 'ready' && !scan.items.length && <p role="status" className="text-fg-muted">{t('尚无可预览的成片、音频或静帧。')}</p>}
        {scan?.limited && <p role="status" className="text-warning">{t('部分产物尚未归档或超出扫描与存储上限。')}</p>}
        {current && (
          <div className="grid min-w-0 gap-3 md:grid-cols-[minmax(160px,1fr)_minmax(0,3fr)]">
            <div className="max-h-[45vh] min-w-0 overflow-auto" aria-label={t('成片列表')}>
              {scan?.items.map((item) => {
                const Icon = item.kind === 'image' ? Images : item.kind === 'audio' ? Music2 : Film;
                return (
                  <button
                    type="button"
                    key={item.path}
                    data-artifact-item={item.path}
                    aria-pressed={current.path === item.path}
                    className={`mb-1 flex w-full min-w-0 items-center gap-2 rounded-lg px-2 py-2 text-left ${current.path === item.path ? 'bg-selected text-fg' : 'text-fg-muted hover:bg-hover'}`}
                    title={item.path}
                    onClick={() => setSelected(item.path)}
                  >
                    <Icon size={15} className="shrink-0 text-accent" aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate">{item.path}</span>
                    <span className="shrink-0 text-2xs text-fg-muted">{item.versions.length}</span>
                  </button>
                );
              })}
            </div>
            <Versions
              key={current.path}
              cwd={cwd}
              artifact={current}
              reviewTargets={reviewTargets}
              onSendPrompt={onSendPrompt}
              onOpenFile={onOpenFile}
            />
          </div>
        )}
      </section>
    </Modal>
  );
}

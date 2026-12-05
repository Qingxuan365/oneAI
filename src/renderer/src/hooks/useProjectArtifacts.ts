import { useEffect, useRef, useState } from 'react';
import { normalizeOutputDirectory, type ArtifactScan } from '../../../shared/projectArtifacts';
import { folderKey } from '../workspaceState';
import { usePersistentState } from './usePersistentState';

const POLL_MS = 2600;
const EMPTY_ERROR: ArtifactScan = { state: 'error', items: [], limited: false };

function parseDirectories(raw: string | null): Record<string, string> {
  if (!raw) return {};
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    return Object.fromEntries(Object.entries(value).slice(0, 100).filter(([, dir]) => normalizeOutputDirectory(dir) !== null));
  } catch { return {}; }
}

export function useProjectArtifacts(cwd: string | null) {
  const [directories, setDirectories] = usePersistentState('oneai_artifact_directories', parseDirectories, JSON.stringify);
  const project = cwd ? folderKey(cwd) : '';
  const output = directories[project] || 'out';
  const key = project + '\0' + output;
  const [shown, setShown] = useState<string | null>(null);
  const [data, setData] = useState<{ key: string; scan: ArtifactScan }>();
  const [unseen, setUnseen] = useState<{ key: string; count: number }>();
  const open = shown === project && Boolean(cwd);
  const openRef = useRef(open);
  openRef.current = open;

  useEffect(() => {
    const scanArtifacts = window.electronAPI?.scanProjectArtifacts;
    if (!cwd || !scanArtifacts) return;
    let active = true;
    let timer = 0;
    const started = Date.now();
    let heads = new Map<string, string>();
    const poll = async () => {
      if (!active) return;
      try {
        if (document.visibilityState === 'visible') {
          const result = await scanArtifacts(cwd, output);
          if (!active) return;
          if (!result.scanning) {
            setData({ key, scan: result });
            if (result.state !== 'error' && result.state !== 'invalid') {
              const next = new Map(result.items.map((item) => [item.path, item.versions[0].id]));
              const added = result.items.filter((item) => heads.get(item.path) !== item.versions[0].id
                && (heads.has(item.path) || item.versions[0].modifiedAt >= started || Date.now() > started + 2 * POLL_MS));
              if (added.length && !openRef.current) setUnseen((previous) => ({
                key, count: Math.min(100, (previous?.key === key ? previous.count : 0) + added.length),
              }));
              heads = next;
            }
          }
        }
      } catch {
        if (active) setData({ key, scan: EMPTY_ERROR });
      } finally {
        if (active) timer = window.setTimeout(poll, POLL_MS);
      }
    };
    void poll();
    return () => { active = false; window.clearTimeout(timer); };
  }, [cwd, output, key]);

  const changeOutput = (input: string) => {
    const normalized = normalizeOutputDirectory(input);
    if (!normalized || !project) return false;
    setDirectories((saved) => Object.fromEntries([[project, normalized], ...Object.entries(saved).filter(([id]) => id !== project)].slice(0, 100)));
    return true;
  };

  return {
    output, changeOutput, open,
    scan: data?.key === key ? data.scan : undefined,
    count: unseen?.key === key ? unseen.count : 0,
    show: () => { setShown(project); setUnseen(undefined); },
    close: () => setShown(null),
  };
}

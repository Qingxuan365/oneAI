import { useEffect, useRef, useState } from 'react';
import { folderKey } from '../workspaceState';
import { usePersistentState } from './usePersistentState';
import { canSubmitReviewPrompt, type ReviewDeliveryResult, type ReviewWaitReason } from '../reviewDelivery';

const WAIT_LIMIT_MS = 10 * 60_000;
const MAX_BATCHES = 24;
const STORAGE_KEY = 'oneai_review_batches_v1';

export interface ReviewRequest {
  targetId: string;
  targetName: string;
  generation: string;
  cwd: string;
  file: string;
  kind: 'text' | 'video';
  prompt: string;
  sourceStamp: string;
  prepare?: () => Promise<boolean>;
}

export type ReviewState = 'queued' | 'sending' | 'verify' | 'approved' | 'changed' | 'interrupted' | 'expired' | 'snapshot' | 'manual';
export interface ReviewBatch extends ReviewRequest {
  id: string;
  state: ReviewState;
  reason?: ReviewWaitReason;
  expiresAt: number;
}

interface DeliveryDependencies {
  generation: (id: string) => string | null;
  readiness: (id: string) => ReviewWaitReason | null;
  submit: (id: string, prompt: string, stillApproved: () => boolean) => Promise<ReviewDeliveryResult>;
}

function parseDefaults(raw: string | null): Record<string, string> {
  try {
    const data: unknown = JSON.parse(raw || '{}');
    if (!data || typeof data !== 'object' || Array.isArray(data)) return {};
    return Object.fromEntries(Object.entries(data).slice(0, 50).filter(([, id]) => typeof id === 'string' && id.length < 160));
  } catch { return {}; }
}

export function restoreBatches(raw: string | null): ReviewBatch[] {
  const rows = JSON.parse(raw ?? '[]');
  if (!Array.isArray(rows) || rows.length > MAX_BATCHES) throw new Error('Invalid queue');
  return rows.map(row => {
    if (!row || ![row.id, row.cwd, row.file, row.targetId, row.targetName, row.prompt].every(s => typeof s === 'string' && s)
      || !['video', 'text'].includes(row.kind) || !canSubmitReviewPrompt(row.prompt)) throw new Error('Invalid batch');
    const state = row.state === 'queued' ? 'expired' : row.state === 'sending' ? 'interrupted'
      : ['verify', 'approved', 'changed', 'interrupted', 'expired', 'snapshot', 'manual'].includes(row.state) ? row.state : 'changed';
    return { id: row.id, cwd: row.cwd, file: row.file, targetId: row.targetId, targetName: row.targetName, prompt: row.prompt,
      kind: row.kind, state, generation: '', sourceStamp: '', expiresAt: 0 };
  });
}

export function useReviewDelivery(deps: DeliveryDependencies) {
  const [defaults, setDefaults] = usePersistentState('oneai_review_targets', parseDefaults, JSON.stringify);
  const [initial] = useState(() => {
    try { return restoreBatches(localStorage.getItem(STORAGE_KEY)); } catch { return null; }
  });
  const [storageError, setStorageError] = useState(initial === null);
  const [batches, setBatches] = useState<ReviewBatch[]>(initial ?? []);
  const current = useRef(batches);
  const latest = useRef(deps);
  latest.current = deps;
  const mounted = useRef(true);

  const update = (next: ReviewBatch[]) => {
    current.current = next;
    if (!mounted.current) return;
    setBatches(next);
    if (initial === null) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next.map(({ id, cwd, file, targetId, targetName, kind, prompt, state }) =>
        ({ id, cwd, file, targetId, targetName, kind, prompt, state }))));
      setStorageError(false);
    } catch { setStorageError(true); }
  };
  const patch = (id: string, changes: Partial<ReviewBatch>) => {
    update(current.current.map((item) => item.id === id ? { ...item, ...changes } : item));
  };

  const enqueue = (request: ReviewRequest): boolean => {
    if (!canSubmitReviewPrompt(request.prompt) || latest.current.generation(request.targetId) !== request.generation
      || current.current.length >= MAX_BATCHES
      || current.current.some((item) => (item.state === 'queued' || item.state === 'sending')
        && (item.targetId === request.targetId || (item.cwd === request.cwd && item.file === request.file)))) return false;
    const key = folderKey(request.cwd);
    setDefaults((old) => Object.fromEntries([[key, request.targetId], ...Object.entries(old).filter(([dir]) => dir !== key)].slice(0, 50)));
    update([{ ...request, id: crypto.randomUUID(), state: 'queued', expiresAt: Date.now() + WAIT_LIMIT_MS }, ...current.current]);
    return true;
  };

  useEffect(() => {
    mounted.current = true;
    let ticking = false;
    const tick = async () => {
      if (ticking || !current.current.some((batch) => batch.state === 'queued')) return;
      ticking = true;
      try {
        for (const batch of current.current.filter((item) => item.state === 'queued')) {
          const sameTarget = () => mounted.current && latest.current.generation(batch.targetId) === batch.generation;
          const pending = () => current.current.find((item) => item.id === batch.id)?.state;
          if (pending() !== 'queued') continue;
          if (!sameTarget()) { patch(batch.id, { state: 'changed', prepare: undefined }); continue; }
          if (Date.now() >= batch.expiresAt) { patch(batch.id, { state: 'expired', prepare: undefined }); continue; }
          const reason = latest.current.readiness(batch.targetId);
          if (reason) {
            if (batch.reason !== reason) patch(batch.id, { reason });
            continue;
          }
          patch(batch.id, { state: 'sending', reason: undefined });
          const stillApproved = () => sameTarget() && pending() === 'sending' && Date.now() < batch.expiresAt;
          let result: ReviewDeliveryResult;
          try {
            const readStamp = () => window.electronAPI?.readReviewSourceStamp?.(batch.cwd, batch.file);
            if (await readStamp() !== batch.sourceStamp || !stillApproved()) {
              patch(batch.id, { state: 'changed', prepare: undefined }); continue;
            }
            if (batch.prepare && !await batch.prepare()) {
              patch(batch.id, { state: 'snapshot', prepare: undefined }); continue;
            }
            if (await readStamp() !== batch.sourceStamp || !stillApproved()) {
              patch(batch.id, { state: 'changed', prepare: undefined }); continue;
            }
            result = await latest.current.submit(batch.targetId, batch.prompt, stillApproved);
          } catch { result = 'interrupted'; }
          if (result === 'retry' && stillApproved()) patch(batch.id, { state: 'queued', reason: 'unknown' });
          else patch(batch.id, { state: result === 'submitted' ? 'verify' : 'interrupted', prepare: undefined });
        }
      } finally { ticking = false; }
    };
    const timer = window.setInterval(() => void tick(), 850);
    return () => { mounted.current = false; window.clearInterval(timer); };
  }, []);

  return {
    batches, defaults, enqueue, storageError,
    takeManual: (id: string) => {
      if (!current.current.some((item) => item.id === id && item.state === 'queued')) return false;
      patch(id, { state: 'manual', reason: undefined, prepare: undefined });
      return true;
    },
    approve: (id: string) => { if (current.current.some((item) => item.id === id && item.state === 'verify')) patch(id, { state: 'approved' }); },
    remove: (id: string) => update(current.current.filter((item) => item.id !== id || item.state === 'sending')),
  };
}

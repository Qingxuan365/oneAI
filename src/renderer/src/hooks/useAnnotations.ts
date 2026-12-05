import { useEffect, useState } from 'react';
import type { ReviewAnnotation } from '../../../shared/annotations';

/** The panel is keyed by cwd and file, so pending changes always use their original target. */
export function useAnnotations(cwd: string, filePath: string) {
  const [items, setItems] = useState<ReviewAnnotation[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    const read = async () => {
      try {
        const result = await window.electronAPI?.loadAnnotations?.(cwd, filePath);
        if (current) setItems(result ?? null);
      } catch {
        if (current) setItems(null);
      } finally {
        if (current) setLoading(false);
      }
    };
    void read();
    return () => { current = false; };
  }, [cwd, filePath, loadAttempt]);

  const save = async (next: ReviewAnnotation[]) => {
    if (saving || !items) return false;
    setSaving(true);
    try {
      const ok = await window.electronAPI?.saveAnnotations?.(cwd, filePath, next, items);
      if (ok) setItems(next);
      return Boolean(ok);
    } catch {
      return false;
    } finally {
      setSaving(false);
    }
  };
  return { items, loading, saving, save, reload: () => { setLoading(true); setLoadAttempt((n) => n + 1); } };
}

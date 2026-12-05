import { useEffect, useState } from 'react';
import type { WritingBaseline } from '../../../shared/writingCompare';

export function useWritingBaseline(cwd: string, filePath: string, revision: number, gitOnly: boolean) {
  const [value, setValue] = useState<WritingBaseline | null>();
  useEffect(() => {
    let current = true;
    setValue(undefined);
    const load = async () => {
      try {
        const result = await window.electronAPI?.readWritingBaseline?.(cwd, filePath, gitOnly);
        if (current) setValue(result ?? null);
      } catch {
        if (current) setValue(null);
      }
    };
    void load();
    return () => { current = false; };
  }, [cwd, filePath, revision, gitOnly]);
  return value;
}

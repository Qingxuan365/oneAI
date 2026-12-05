import { useCallback, useEffect, useRef, useState } from 'react';
import type { FolderEntry } from '../types';
import { folderKey } from '../workspaceState';
import { effectiveWorkflow, type ProjectWorkflow } from '../../../shared/workflows';

/** 窗口重新获得焦点时最多每分钟重新识别一次（例如脚手架在终端里装好了 Remotion） */
const REDETECT_INTERVAL_MS = 60_000;

/**
 * 侧栏文件夹的项目类型：手动设置的优先，其余由主进程只读 package.json 自动识别（目前识别 Remotion 视频项目）。
 * 识别结果按文件夹缓存；返回按路径查询实际类型的函数。
 */
export function useProjectWorkflows(folders: FolderEntry[]) {
  const [detected, setDetected] = useState<Record<string, ProjectWorkflow | null>>({});
  const pendingRef = useRef(new Set<string>());
  const lastRunRef = useRef(0);

  const detect = useCallback((paths: string[]) => {
    const api = window.electronAPI?.detectProjectWorkflow;
    if (!api) return;
    for (const dir of paths) {
      const key = folderKey(dir);
      if (pendingRef.current.has(key)) continue;
      pendingRef.current.add(key);
      void api(dir)
        .then((result) => setDetected((prev) => (prev[key] === result ? prev : { ...prev, [key]: result })))
        .catch(() => {})
        .finally(() => pendingRef.current.delete(key));
    }
  }, []);

  // 只识别没有手动设置类型、且还没识别过的文件夹
  const undetected = folders.filter((folder) => !folder.workflow && !(folderKey(folder.path) in detected)).map((folder) => folder.path);
  const undetectedKey = undetected.join('\0');
  useEffect(() => {
    if (undetected.length === 0) return;
    lastRunRef.current = Date.now();
    detect(undetected);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [undetectedKey, detect]);

  const foldersRef = useRef(folders);
  foldersRef.current = folders;
  useEffect(() => {
    const onFocus = () => {
      if (Date.now() - lastRunRef.current < REDETECT_INTERVAL_MS) return;
      lastRunRef.current = Date.now();
      detect(foldersRef.current.filter((folder) => !folder.workflow).map((folder) => folder.path));
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [detect]);

  const workflowOf = useCallback((folderPath: string): ProjectWorkflow => {
    const key = folderKey(folderPath);
    const folder = folders.find((item) => folderKey(item.path) === key);
    return effectiveWorkflow(folder?.workflow, detected[key]);
  }, [folders, detected]);

  return { workflowOf };
}

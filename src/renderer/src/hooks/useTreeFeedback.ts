import { useCallback, useEffect, useRef, useState } from 'react';
import type { DirectoryTreeEntry } from '../types';
import type { FeedbackState } from '../projectTreeModel';
import { t } from '../i18n';

/** 目录树行内操作（插入路径、复制路径或文件）的即时反馈：1.5 秒后自动消失；onInsertPath 返回 false 时提示插入失败 */
export function useTreeFeedback(rootPath: string, onInsertPath?: (relPath: string) => boolean | void | Promise<boolean | void>) {
  const mountedRef = useRef(true);
  const feedbackTimerRef = useRef(0);
  const [feedback, setFeedback] = useState<FeedbackState | null>(null);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      window.clearTimeout(feedbackTimerRef.current);
    };
  }, []);

  const showFeedback = useCallback((key: string, kind: FeedbackState['kind']) => {
    if (!mountedRef.current) return;
    setFeedback({ key, kind });
    window.clearTimeout(feedbackTimerRef.current);
    feedbackTimerRef.current = window.setTimeout(() => {
      if (mountedRef.current) setFeedback(null);
    }, 1500);
  }, []);

  const copyText = useCallback(async (text: string, key: string, kind: 'copied-rel' | 'copied-full') => {
    try {
      if (window.electronAPI?.writeClipboardText) {
        const ok = await window.electronAPI.writeClipboardText(text);
        if (!ok) throw new Error('Clipboard write rejected');
      } else {
        await navigator.clipboard.writeText(text);
      }
      showFeedback(key, kind);
    } catch {
      try {
        await navigator.clipboard.writeText(text);
        showFeedback(key, kind);
      } catch {
        showFeedback(key, 'copy-failed');
      }
    }
  }, [showFeedback]);

  const copyFile = useCallback(async (entry: DirectoryTreeEntry) => {
    try {
      const ok = await window.electronAPI?.copyProjectFile?.(rootPath, entry.relPath);
      showFeedback(entry.relPath, ok ? 'copied-file' : 'copy-failed');
    } catch {
      showFeedback(entry.relPath, 'copy-failed');
    }
  }, [rootPath, showFeedback]);

  const handleInsert = useCallback(async (entry: DirectoryTreeEntry) => {
    try {
      const ok = onInsertPath && (await onInsertPath(entry.relPath)) !== false;
      showFeedback(entry.relPath, ok ? 'inserted' : 'insert-failed');
    } catch {
      showFeedback(entry.relPath, 'insert-failed');
    }
  }, [onInsertPath, showFeedback]);

  let statusText = t('单击文件预览，右键更多操作');
  let statusOk = false;
  let statusErr = false;
  if (feedback) {
    if (feedback.kind === 'inserted') { statusText = t('已插入路径到终端'); statusOk = true; }
    else if (feedback.kind === 'insert-failed') { statusText = t('终端未接收内容，请检查任务是否正在运行。'); statusErr = true; }
    else if (feedback.kind === 'copied-rel') { statusText = t('已复制相对路径'); statusOk = true; }
    else if (feedback.kind === 'copied-full') { statusText = t('已复制完整路径'); statusOk = true; }
    else if (feedback.kind === 'copied-file') { statusText = t('已复制文件'); statusOk = true; }
    else { statusText = t('复制失败'); statusErr = true; }
  }

  return { feedback, copyText, copyFile, handleInsert, statusText, statusOk, statusErr };
}

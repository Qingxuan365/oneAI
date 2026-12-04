import { useEffect, useState, type RefObject } from 'react';

/**
 * Office 包内图片（pptx / docx）：元素滚动到附近时才通过 IPC 读取，长文档不会一次读入所有图片。
 * 返回 undefined 表示尚未读取，null 表示读取失败，字符串为 data URL。
 */
export function usePackageImage(ref: RefObject<HTMLElement>, cwd: string, filePath: string, entry: string): string | null | undefined {
  const [src, setSrc] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    let cancelled = false;
    setSrc(undefined);
    const observer = new IntersectionObserver((records) => {
      if (!records.some((record) => record.isIntersecting)) return;
      observer.disconnect();
      void window.electronAPI?.readPreviewDeckImage?.(cwd, filePath, entry)
        .then((value) => { if (!cancelled) setSrc(value ?? null); })
        .catch(() => { if (!cancelled) setSrc(null); });
    }, { rootMargin: '300px' });
    observer.observe(node);
    return () => { cancelled = true; observer.disconnect(); };
  }, [ref, cwd, filePath, entry]);
  return src;
}

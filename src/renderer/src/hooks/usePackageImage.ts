import { useEffect, useState, type RefObject } from 'react';

const MAX_CACHED_IMAGES = 120;
const imageCache = new Map<string, string>();

function cacheKey(cwd: string, filePath: string, entry: string): string {
  return `${cwd}\0${filePath}\0${entry}`;
}

function getCached(key: string): string | undefined {
  const hit = imageCache.get(key);
  if (hit === undefined) return undefined;
  imageCache.delete(key);
  imageCache.set(key, hit);
  return hit;
}

function setCached(key: string, value: string): void {
  if (imageCache.has(key)) imageCache.delete(key);
  imageCache.set(key, value);
  if (imageCache.size > MAX_CACHED_IMAGES) {
    const oldest = imageCache.keys().next().value;
    if (oldest !== undefined) imageCache.delete(oldest);
  }
}

/** 直接按需读取包内图片（带轻量 LRU 缓存），供灯箱等无需 IntersectionObserver 的场景使用 */
export async function readPackageImage(cwd: string, filePath: string, entry: string): Promise<string | null> {
  const key = cacheKey(cwd, filePath, entry);
  const cached = getCached(key);
  if (cached !== undefined) return cached;
  const value = await window.electronAPI?.readPreviewDeckImage?.(cwd, filePath, entry);
  if (value) {
    setCached(key, value);
    return value;
  }
  return null;
}

/**
 * Office 包内图片（pptx / docx / xlsx）：元素滚动到附近时才通过 IPC 读取，长文档不会一次读入所有图片。
 * 返回 undefined 表示尚未读取，null 表示读取失败，字符串为 data URL。
 */
export function usePackageImage(ref: RefObject<HTMLElement>, cwd: string, filePath: string, entry: string): string | null | undefined {
  const key = cacheKey(cwd, filePath, entry);
  const [src, setSrc] = useState<string | null | undefined>(() => getCached(key));
  useEffect(() => {
    const cached = getCached(key);
    if (cached !== undefined) {
      setSrc(cached);
      return;
    }
    const node = ref.current;
    if (!node) return;
    let cancelled = false;
    setSrc(undefined);
    const observer = new IntersectionObserver((records) => {
      if (!records.some((record) => record.isIntersecting)) return;
      observer.disconnect();
      void readPackageImage(cwd, filePath, entry)
        .then((value) => { if (!cancelled) setSrc(value); })
        .catch(() => { if (!cancelled) setSrc(null); });
    }, { rootMargin: '300px' });
    observer.observe(node);
    return () => { cancelled = true; observer.disconnect(); };
  }, [ref, cwd, filePath, entry, key]);
  return src;
}

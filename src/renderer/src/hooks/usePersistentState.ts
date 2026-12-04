import { useEffect, useState } from 'react';

/**
 * 存在 localStorage 里的界面偏好（侧栏折叠、宽度、预览宽度等）：
 * 首次渲染同步读取并校验，之后每次变化写回；值为 null 时删除该键。
 */
export function usePersistentState<T>(
  key: string,
  parse: (raw: string | null) => T,
  serialize: (value: T) => string | null = (value) => String(value),
) {
  const [value, setValue] = useState<T>(() => {
    try { return parse(localStorage.getItem(key)); } catch { return parse(null); }
  });
  useEffect(() => {
    try {
      const raw = serialize(value);
      if (raw === null) localStorage.removeItem(key);
      else localStorage.setItem(key, raw);
    } catch {}
    // key 与序列化方式在组件生命周期内固定
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return [value, setValue] as const;
}

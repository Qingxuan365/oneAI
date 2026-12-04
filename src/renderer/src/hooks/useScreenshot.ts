import { useCallback, useState } from 'react';

/** 区域截图遮罩的开关：侧栏底栏按钮打开，截图完成或取消后关闭 */
export function useScreenshot() {
  const [screenshotOpen, setScreenshotOpen] = useState(false);
  const openScreenshot = useCallback(() => setScreenshotOpen(true), []);
  const closeScreenshot = useCallback(() => setScreenshotOpen(false), []);
  return { screenshotOpen, openScreenshot, closeScreenshot };
}

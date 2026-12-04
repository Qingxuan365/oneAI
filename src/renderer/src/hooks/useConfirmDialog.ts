import { useCallback, useRef, useState } from 'react';
import type { ConfirmOptions } from '../components/ConfirmDialog';
import { t } from '../i18n';

/** 应用内确认 / 通知弹窗：askConfirm 返回用户的选择；再次询问时上一个未答的问题按「取消」结束 */
export function useConfirmDialog() {
  const [confirmOptions, setConfirmOptions] = useState<ConfirmOptions | null>(null);
  const resolveRef = useRef<((confirmed: boolean) => void) | null>(null);

  const askConfirm = useCallback((options: ConfirmOptions) => new Promise<boolean>((resolve) => {
    resolveRef.current?.(false);
    resolveRef.current = resolve;
    setConfirmOptions(options);
  }), []);

  const resolveConfirm = useCallback((confirmed: boolean) => {
    resolveRef.current?.(confirmed);
    resolveRef.current = null;
    setConfirmOptions(null);
  }, []);

  const notify = useCallback(
    (title: string, message: string) => askConfirm({ title, message, notice: true, confirmLabel: t('知道了') }),
    [askConfirm],
  );

  return { confirmOptions, askConfirm, resolveConfirm, notify };
}

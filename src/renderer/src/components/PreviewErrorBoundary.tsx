import React from 'react';
import { t } from '../i18n';

interface PreviewErrorBoundaryProps {
  /** 换文件或重新读取时变化，让出错后的预览自动恢复 */
  resetKey: string;
  children: React.ReactNode;
}

interface PreviewErrorBoundaryState {
  failedKey: string | null;
}

/** 预览内容的错误边界：单个文件渲染出错只在预览区提示，不让整个窗口白屏 */
export class PreviewErrorBoundary extends React.Component<PreviewErrorBoundaryProps, PreviewErrorBoundaryState> {
  state: PreviewErrorBoundaryState = { failedKey: null };

  static getDerivedStateFromError(): Partial<PreviewErrorBoundaryState> {
    return { failedKey: '__pending__' };
  }

  componentDidCatch(error: unknown) {
    this.setState({ failedKey: this.props.resetKey });
    console.error('[preview] render failed', error);
  }

  render() {
    const { failedKey } = this.state;
    if (failedKey !== null && (failedKey === '__pending__' || failedKey === this.props.resetKey)) {
      return <p role="alert" className="p-4 text-ui text-fg-subtle" data-preview-render-error>{t('这个文件无法预览：渲染时出错。')}</p>;
    }
    return this.props.children;
  }
}

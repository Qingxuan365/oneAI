import React, { useState } from 'react';
import { ExternalLink, FolderOpen } from 'lucide-react';
import { externalAppKindOf, type ExternalAppKind } from '../../../shared/external-apps';
import { T, t } from '../i18n';

const APP_HINT: Record<ExternalAppKind, string> = {
  pdf: T('PDF 阅读器或浏览器'),
  sheet: T('Excel 或 WPS 表格'),
  slides: T('PowerPoint 或 WPS 演示'),
  document: T('Word 或 WPS 文字'),
  text: T('VS Code 等文本编辑器'),
  image: T('图片查看器或 Photoshop 等修图软件'),
  video: T('视频播放器或剪辑软件'),
  audio: T('音频播放器或剪辑软件'),
  archive: T('7-Zip、Bandizip 等解压软件'),
  web: T('浏览器'),
  design: T('对应的设计或剪辑软件'),
};

/** 推荐打开方式的提示文案；不在清单里的类型返回 null */
export function externalAppHint(filePath: string): string | null {
  const kind = externalAppKindOf(filePath);
  return kind ? t(APP_HINT[kind]) : null;
}

interface ExternalOpenNoticeProps {
  cwd: string;
  filePath: string;
  message: string;
  /** 行内样式：放在预览内容上方的一行提示，而不是整块空状态 */
  inline?: boolean;
}

/** 预览不了或只能部分预览时：说明原因、推荐软件，并提供用默认程序打开与在资源管理器中显示 */
export const ExternalOpenNotice: React.FC<ExternalOpenNoticeProps> = ({ cwd, filePath, message, inline = false }) => {
  const [failed, setFailed] = useState(false);
  const hint = externalAppHint(filePath);
  const open = async () => {
    setFailed(false);
    const ok = await window.electronAPI?.openPreviewExternally?.(cwd, filePath).catch(() => false);
    if (!ok) setFailed(true);
  };
  const buttons = (
    <span className="flex shrink-0 items-center gap-1">
      {hint && (
        <button type="button" className="btn-secondary h-6 gap-1 px-2 text-2xs" onClick={() => void open()} data-open-external>
          <ExternalLink size={11} />{t('用默认程序打开')}
        </button>
      )}
      <button type="button" className="btn-secondary h-6 gap-1 px-2 text-2xs" onClick={() => void window.electronAPI?.revealInExplorer?.(filePath)}>
        <FolderOpen size={11} />{t('在资源管理器中显示')}
      </button>
    </span>
  );
  if (inline) {
    return (
      <div className="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1 border-b border-line/70 bg-panel/60 px-3 py-1.5 text-2xs text-fg-subtle" data-external-notice>
        <span className="min-w-0 flex-1">{message}{hint && <span className="ml-1">{t('完整内容可用其他软件查看，推荐：{app}。', { app: hint })}</span>}</span>
        {buttons}
        {failed && <span role="alert" className="w-full text-danger">{t('没有找到能打开这个文件的程序')}</span>}
      </div>
    );
  }
  return (
    <div className="flex flex-col items-start gap-2 p-4 text-ui text-fg-subtle" data-external-notice>
      <p>{message}</p>
      {hint && <p className="text-xs">{t('推荐打开方式：{app}。', { app: hint })}</p>}
      {buttons}
      {failed && <p role="alert" className="text-xs text-danger">{t('没有找到能打开这个文件的程序')}</p>}
    </div>
  );
};

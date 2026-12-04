import { Menu, type ContextMenuParams, type MenuItemConstructorOptions, type WebContents } from 'electron';
import { t } from './i18n';

/**
 * 文本右键菜单：Electron 默认没有。选中文字时提供「复制」，输入框里提供剪切 / 复制 / 粘贴 / 全选。
 * 页面自己处理右键（终端、侧栏、目录树等调用了 preventDefault）时不会触发，不影响它们的菜单。
 */
export function buildEditMenuTemplate(params: Pick<ContextMenuParams, 'isEditable' | 'selectionText' | 'editFlags'>): MenuItemConstructorOptions[] {
  const hasSelection = params.selectionText.trim().length > 0;
  if (params.isEditable) {
    return [
      { role: 'cut', label: t('剪切'), enabled: params.editFlags.canCut && hasSelection },
      { role: 'copy', label: t('复制'), enabled: params.editFlags.canCopy && hasSelection },
      { role: 'paste', label: t('粘贴'), enabled: params.editFlags.canPaste },
      { type: 'separator' },
      { role: 'selectAll', label: t('全选'), enabled: params.editFlags.canSelectAll },
    ];
  }
  return hasSelection ? [{ role: 'copy', label: t('复制') }] : [];
}

export function attachEditContextMenu(contents: WebContents): void {
  contents.on('context-menu', (_event, params) => {
    const template = buildEditMenuTemplate(params);
    if (template.length > 0) Menu.buildFromTemplate(template).popup();
  });
}

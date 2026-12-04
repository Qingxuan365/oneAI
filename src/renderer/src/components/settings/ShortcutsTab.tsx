import { T, t } from '../../i18n';
import { Section } from './controls';

const SHORTCUTS: { title: string; items: [string, string][] }[] = [
  {
    title: T('任务与界面'),
    items: [
      ['Ctrl + Tab / Ctrl + Shift + Tab', T('切换到下一个 / 上一个任务')],
      ['Ctrl + 1 … 9', T('切换到第 N 个任务')],
      ['Ctrl + Shift + T', T('沿用当前任务的 CLI，在当前文件夹一键新建任务')],
      ['Ctrl + Shift + N', T('新建任务并自定义名称、命令与目录')],
      ['Ctrl + Shift + W', T('关闭当前任务')],
      ['Alt + ↑ / ↓', T('焦点在侧栏任务或文件夹手柄上时调整顺序')],
      [T('鼠标中键'), T('关闭侧栏中的任务')],
      ['Ctrl + Shift + B', T('折叠或展开左侧导航栏')],
      ['Ctrl + Shift + H', T('打开历史会话')],
      ['Ctrl + Shift + U', T('打开本周用量')],
      ['Ctrl + Shift + D', T('打开或关闭数据面板')],
      ['Ctrl + Shift + E', T('打开或关闭项目目录树')],
      ['Ctrl + ,', T('打开设置')],
      [T('F2 / 双击任务'), T('重命名任务')],
    ],
  },
  {
    title: T('终端'),
    items: [
      ['Ctrl + Shift + F', T('搜索终端内容')],
      ['Ctrl + Shift + K', T('清空屏幕与历史缓存')],
      ['Shift + Enter', T('在 AI CLI 输入框内换行（系统终端与自定义 CLI 不改写）')],
      [T('Ctrl + 单击'), T('打开终端里的网址或文件路径')],
      ['Ctrl + + / - / 0', T('放大 / 缩小 / 还原终端字号')],
      ['Ctrl + C', T('有选中文本时复制，否则中断命令')],
      ['Ctrl + Shift + C / Ctrl + Insert', T('复制选中文本')],
      ['Ctrl + V / Shift + Insert', T('粘贴文本或图片路径')],
      [T('右键'), T('有选中文本时复制，否则粘贴')],
    ],
  },
];

/** 设置 → 快捷键：只读的快捷键列表 */
export function ShortcutsTab() {
  return (
    <>
      {SHORTCUTS.map((group) => (
        <Section key={group.title} title={t(group.title)}>
          <dl className="divide-y divide-line overflow-hidden rounded-md border border-line">
            {group.items.map(([keys, desc]) => (
              <div key={keys} className="flex items-center justify-between gap-4 bg-muted px-3 py-2">
                <dt className="text-ui text-fg-muted">{t(desc)}</dt>
                <dd className="shrink-0 rounded border border-line-strong bg-canvas px-1.5 py-0.5 font-mono text-xs text-fg-subtle">{t(keys)}</dd>
              </div>
            ))}
          </dl>
        </Section>
      ))}
    </>
  );
}

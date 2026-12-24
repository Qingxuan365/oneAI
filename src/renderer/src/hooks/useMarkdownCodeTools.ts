import { useCallback, useEffect, useRef } from 'react';
import { t } from '../i18n';

const icons = {
  wrap: '<path d="M3 5h18M3 12h14a4 4 0 0 1 0 8h-6m3-3-3 3 3 3M3 19h3"/>',
  copy: '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M15 5V3H3v12h2"/>',
};

function addButton(parent: HTMLElement, icon: keyof typeof icons, label: string) {
  const button = parent.ownerDocument.createElement('button');
  button.type = 'button';
  button.innerHTML = `<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${icons[icon]}</svg>`;
  const caption = parent.ownerDocument.createElement('span');
  caption.textContent = label;
  button.append(caption);
  parent.append(button);
  return { button, caption };
}

/** 由外层创建并绑定按钮，文档自带的按钮不接入剪贴板。沙箱禁止脚本，计时器也必须在外层运行。 */
export function useMarkdownCodeTools() {
  const timers = useRef(new Set<number>());
  const clearTimers = useCallback(() => {
    timers.current.forEach(id => window.clearTimeout(id));
    timers.current.clear();
  }, []);
  useEffect(() => clearTimers, [clearTimers]);
  return useCallback((frame: HTMLIFrameElement) => {
    clearTimers();
    const doc = frame.contentDocument;
    if (!doc) return;
    for (const block of doc.querySelectorAll<HTMLElement>('.md-code')) {
      const code = block.querySelector<HTMLElement>(':scope > pre > code.hljs');
      if (!code) continue;
      const header = block.querySelector<HTMLElement>(':scope > .md-code-head');
      if (header) {
        const { button } = addButton(header, 'wrap', t('换行'));
        button.setAttribute('aria-pressed', 'true');
        button.addEventListener('click', () => {
          const nowrap = block.classList.toggle('nowrap');
          button.setAttribute('aria-pressed', String(!nowrap));
        });
      }
      const { button, caption } = addButton(header ?? block, 'copy', t('复制'));
      caption.setAttribute('aria-live', 'polite');
      button.disabled = !code.textContent;
      let timer = 0;
      button.addEventListener('click', async () => {
        const text = code.textContent;
        if (!text || button.hasAttribute('aria-busy')) return;
        button.setAttribute('aria-busy', 'true');
        window.clearTimeout(timer);
        timers.current.delete(timer);
        let copied = false;
        try { copied = await window.electronAPI?.writeClipboardText?.(text) ?? false; }
        catch { /* 剪贴板不可用时在当前按钮提示 */ }
        if (frame.contentDocument !== doc) return;
        button.removeAttribute('aria-busy');
        button.dataset.copyStatus = copied ? 'success' : 'error';
        caption.textContent = copied ? t('已复制') : t('复制失败');
        timer = window.setTimeout(() => {
          timers.current.delete(timer);
          delete button.dataset.copyStatus;
          caption.textContent = t('复制');
        }, 1600);
        timers.current.add(timer);
      });
    }
  }, [clearTimers]);
}

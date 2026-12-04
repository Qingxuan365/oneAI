import { RefObject, useEffect } from 'react';
import { activeOutlineIndex, outlineScrollTopFor } from '../markdownOutline';

/**
 * Markdown 预览大纲跟随滚动：iframe 里不允许脚本，由外层读取同源 iframe 的滚动位置，
 * 给当前章节的大纲项加 data-active / aria-current，并把它滚进大纲的可视区域。
 * html 变化（换文件、换主题）后 iframe 重新加载，在 load 时重新绑定。
 */
export function useMarkdownOutlineSpy(frameRef: RefObject<HTMLIFrameElement>, html: string | null): void {
  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    let detach = () => {};
    const attach = () => {
      detach();
      const doc = frame.contentDocument;
      const win = frame.contentWindow;
      const nav = doc?.querySelector<HTMLElement>('[data-markdown-outline]');
      if (!doc || !win || !nav) return;
      const links = Array.from(nav.querySelectorAll<HTMLAnchorElement>('a[href^="#"]'));
      const headings = links.map((link) => doc.getElementById((link.getAttribute('href') || '').slice(1)));
      let current = -1;
      let clicked = -1;
      let clickTimer = 0;
      // 浏览器每帧最多派发一次 scroll 事件，直接在事件里计算，不再另外节流
      const update = () => {
        const root = doc.documentElement;
        const next = activeOutlineIndex({
          tops: headings.map((heading) => heading ? heading.getBoundingClientRect().top : Infinity),
          viewportHeight: win.innerHeight,
          atBottom: root.scrollHeight > win.innerHeight && win.scrollY + win.innerHeight >= root.scrollHeight - 2,
          clicked,
        });
        if (next === current) return;
        links[current]?.removeAttribute('data-active');
        links[current]?.removeAttribute('aria-current');
        current = next;
        const link = links[current];
        if (!link) return;
        link.setAttribute('data-active', 'true');
        link.setAttribute('aria-current', 'location');
        // 不用 scrollIntoView：它会连带滚动正文
        nav.scrollTop = outlineScrollTopFor(link.offsetTop, link.offsetHeight, nav.scrollTop, nav.clientHeight);
      };
      // 用户自己滚动后不再优先保留点击项
      const release = () => { clicked = -1; };
      const onClick = (event: MouseEvent) => {
        const index = links.indexOf((event.target as Element | null)?.closest('a') as HTMLAnchorElement);
        // 等锚点跳转完成后再算；已在目标位置、不会再滚动时也能更新高亮
        if (index >= 0) { clicked = index; window.clearTimeout(clickTimer); clickTimer = window.setTimeout(update); }
      };
      win.addEventListener('scroll', update, { passive: true });
      win.addEventListener('resize', update);
      win.addEventListener('wheel', release, { passive: true });
      win.addEventListener('keydown', release);
      win.addEventListener('pointerdown', release);
      nav.addEventListener('click', onClick);
      update();
      detach = () => {
        window.clearTimeout(clickTimer);
        win.removeEventListener('scroll', update);
        win.removeEventListener('resize', update);
        win.removeEventListener('wheel', release);
        win.removeEventListener('keydown', release);
        win.removeEventListener('pointerdown', release);
        nav.removeEventListener('click', onClick);
      };
    };
    frame.addEventListener('load', attach);
    attach();
    return () => {
      frame.removeEventListener('load', attach);
      detach();
    };
  }, [frameRef, html]);
}

/**
 * 弹出层「残影退场」：浮层被 React 移除前克隆一份到 body，播放收起动画后删除。
 * 浮层的关闭入口很多（点外部、Esc、选中、失焦），用 ref 回调在卸载瞬间接管，
 * 不需要改动各处关闭逻辑，也不会延迟真实节点的移除与焦点归还。
 *
 * React 在移除宿主节点前先以 null 调用 ref 回调，此时节点仍在文档中，可以读取最终位置。
 */
const EXIT_MS = 140;
// 残影只保留纯样式用的状态属性；其余 data-* 是查询标识（判断菜单是否打开、定位菜单项），必须去掉，
// 否则收起动画期间按标识查询仍会命中残影
const STYLE_DATA_ATTRS = new Set(['data-active', 'data-pinned', 'data-hud-active']);

function stripIdentity(element: Element): void {
  for (const name of element.getAttributeNames()) {
    if (name === 'id' || name === 'role' || name === 'tabindex' || (name.startsWith('data-') && !STYLE_DATA_ATTRS.has(name))) {
      element.removeAttribute(name);
    }
  }
}

export function createExitGhostRef<T extends HTMLElement>(
  exitClass: string,
  /** 残影上要去掉的进场动画类，避免克隆后重放进场 */
  enterClasses: readonly string[] = [],
  onNode?: (node: T | null) => void,
): (node: T | null) => void {
  let current: T | null = null;
  return (node) => {
    onNode?.(node);
    if (node) {
      current = node;
      return;
    }
    const previous = current;
    current = null;
    if (!previous || !previous.isConnected) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (previous.offsetWidth === 0 || previous.offsetHeight === 0) return;

    // 浮层本身是 fixed 定位、left/top 写在内联样式里，克隆后原样保留；
    // 不读 getBoundingClientRect，避免进场缩放尚未结束时位置被缩放值带偏
    const ghost = previous.cloneNode(true) as T;
    stripIdentity(ghost);
    ghost.querySelectorAll('*').forEach(stripIdentity);
    ghost.setAttribute('aria-hidden', 'true');
    ghost.setAttribute('data-exit-ghost', '');
    ghost.inert = true;
    enterClasses.forEach((name) => ghost.classList.remove(name));
    ghost.classList.add(exitClass);
    ghost.style.pointerEvents = 'none';
    // 保持当前滚动位置，避免长菜单收起时跳回顶部
    const scrollTop = previous.scrollTop;
    document.body.appendChild(ghost);
    if (scrollTop) ghost.scrollTop = scrollTop;
    const remove = () => ghost.remove();
    ghost.addEventListener('animationend', (event) => { if (event.target === ghost) remove(); });
    window.setTimeout(remove, EXIT_MS + 120);
  };
}

/**
 * 把容器里的当前项(`[aria-current="page"]`)横向滚到可视范围内。
 * 已在视野内时不动;用于顶栏导航与二级页签条。
 */
export function revealActive(
  container: HTMLElement,
  { margin = 12 }: { margin?: number } = {},
) {
  const active = container.querySelector<HTMLElement>('[aria-current="page"]');
  if (!active) return;
  const containerRect = container.getBoundingClientRect();
  const activeRect = active.getBoundingClientRect();
  if (activeRect.left < containerRect.left) {
    container.scrollLeft += activeRect.left - containerRect.left - margin;
  } else if (activeRect.right > containerRect.right) {
    container.scrollLeft += activeRect.right - containerRect.right + margin;
  }
}

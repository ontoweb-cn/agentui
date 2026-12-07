import type { NavigateFunction } from 'react-router';

const matchesAihubPath = (pathname: string) =>
  pathname === '/aihub' || pathname.startsWith('/aihub/');

/**
 * aihub.html 的路由树只注册 /aihub/*。门户顶栏或卡片跳到知识、团队等
 * 主 SPA 页面时必须整页导航，否则会被门户的 * 兜底重定向回开发中心。
 */
export function shouldReloadDocument(target: string): boolean {
  if (
    typeof window === 'undefined' ||
    !matchesAihubPath(window.location.pathname)
  ) {
    return false;
  }
  return !matchesAihubPath(target);
}

export function navigatePortalTarget(
  navigate: NavigateFunction,
  target: string,
): void {
  if (shouldReloadDocument(target)) {
    window.location.assign(target);
    return;
  }
  navigate(target);
}

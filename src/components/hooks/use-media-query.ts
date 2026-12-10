import * as React from 'react';

/** 同步读取查询是否命中;无 matchMedia(SSR/测试)按未命中处理 */
function readMatch(query: string): boolean {
  if (
    typeof window === 'undefined' ||
    typeof window.matchMedia !== 'function'
  ) {
    return false;
  }
  return window.matchMedia(query).matches;
}

/**
 * 订阅一条媒体查询。与 useIsMobile 同口径:首帧同步求值,避免先渲染一帧
 * 另一种形态再切换。无 matchMedia 的环境(jsdom/SSR)恒为 false,即按宽屏处理。
 */
export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = React.useState<boolean>(() => readMatch(query));

  React.useEffect(() => {
    if (
      typeof window === 'undefined' ||
      typeof window.matchMedia !== 'function'
    ) {
      return;
    }
    const mql = window.matchMedia(query);
    const onChange = () => {
      setMatches(mql.matches);
    };
    onChange();
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, [query]);

  return matches;
}

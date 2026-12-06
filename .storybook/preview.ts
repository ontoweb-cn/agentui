import '@/locales/config';
import type { Preview } from '@storybook/react-webpack5';
import { createElement, Fragment, useEffect, type ReactNode } from 'react';
import '../public/iconfont.js';
import { TooltipProvider } from '../src/components/ui/tooltip';

import '../src/less/variable.less';
import '../tailwind.css';

/** 外观相关 storage:皮肤/明暗偏好都由 ThemeProvider 写入 */
const THEME_STORAGE_KEYS = [
  'vite-ui-theme',
  'vite-ui-theme-skin',
  'storybook-skin-menu',
  'storybook-skin-menu-skin',
];

/**
 * 每个 story 卸载时复位外观副作用。
 * ThemeProvider 会把 data-skin 与 light/dark 写在 documentElement 上、
 * 把偏好写进 localStorage;Chromatic 在同一浏览器上下文逐 story 快照,
 * 不复位会让后一个 story 继承前一个的配色,造成虚假 diff。
 */
function ThemeSandbox({ children }: { children: ReactNode }) {
  useEffect(
    () => () => {
      const root = document.documentElement;
      root.removeAttribute('data-skin');
      root.classList.remove('light', 'dark');
      THEME_STORAGE_KEYS.forEach((key) => localStorage.removeItem(key));
    },
    [],
  );

  return createElement(Fragment, null, children);
}

const preview: Preview = {
  parameters: {
    controls: {
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/i,
      },
    },
    // Storybook 9 的 viewport 已并入核心:这里补皮肤模块验收用的两种视口,
    // 与 e2e 实拍口径保持一致(移动端 390×844 / 平板 834×1112)。
    viewport: {
      options: {
        mobile390: {
          name: 'Mobile 390×844',
          type: 'mobile',
          styles: { width: '390px', height: '844px' },
        },
        tablet834: {
          name: 'Tablet 834×1112',
          type: 'tablet',
          styles: { width: '834px', height: '1112px' },
        },
      },
    },
    // 抽屉/浮层有进出场动画,快照时停在动画末态避免半透明中间帧
    chromatic: { pauseAnimationAtEnd: true },
  },
  decorators: [
    (Story) =>
      createElement(
        TooltipProvider,
        null,
        createElement(ThemeSandbox, null, createElement(Story)),
      ),
  ],
};

export default preview;

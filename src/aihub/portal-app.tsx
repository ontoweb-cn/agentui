// tgc-aihub 门户 App:Provider 栈与主入口 app.tsx 保持一致
// (Tooltip/QueryClient/Theme/Toast),仅路由树换成门户子集。

import { Toaster as Sonner } from '@/components/ui/sonner';
import { Toaster } from '@/components/ui/toaster';
import { changeLanguageAsync } from '@/locales/config';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { configResponsive } from 'ahooks';
import dayjs from 'dayjs';
import 'dayjs/locale/ar';
import 'dayjs/locale/tr';
import 'dayjs/locale/zh-cn';
import advancedFormat from 'dayjs/plugin/advancedFormat';
import customParseFormat from 'dayjs/plugin/customParseFormat';
import localeData from 'dayjs/plugin/localeData';
import weekOfYear from 'dayjs/plugin/weekOfYear';
import weekYear from 'dayjs/plugin/weekYear';
import weekday from 'dayjs/plugin/weekday';
import React, { useEffect } from 'react';
import { RouterProvider } from 'react-router';
import { ThemeProvider } from '@/components/theme-provider';
import { TooltipProvider } from '@/components/ui/tooltip';
import { ThemeEnum } from '@/constants/common';
import storage from '@/utils/authorization-util';
import {
  BRAND,
  brandAppName,
  brandUniversity,
  isBranded,
} from '@/utils/brand';

import { portalRouters } from './router';

configResponsive({
  sm: 640,
  md: 768,
  lg: 1024,
  xl: 1280,
  '2xl': 1536,
  '3xl': 1780,
  '4xl': 1980,
});

dayjs.extend(customParseFormat);
dayjs.extend(advancedFormat);
dayjs.extend(weekday);
dayjs.extend(localeData);
dayjs.extend(weekOfYear);
dayjs.extend(weekYear);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 2,
    },
  },
});

const RootProvider = ({ children }: React.PropsWithChildren) => {
  useEffect(() => {
    const lng = storage.getLanguage();
    if (lng) {
      void changeLanguageAsync(lng);
    }
    // sanzhi 家族风格(决策 D1=方案 A+B,详见 tgc-aihub-web 仓
    // docs/ui-sanzhi-style-alignment.md):仅在 tgc 品牌构建(VITE_BRAND=tgc)
    // 挂品牌令牌作用域——theme.css 全部样式收在 html[data-brand='tgc'] 下,
    // 缺省品牌构建不挂属性,渲染与改动前完全一致(呼应 2eaae00 的品牌/部署
    // 形态强绑定纪律)。变量挂 html 而非根 div:Radix/Sonner portal 挂在
    // document.body 下,挂根 div 会漏掉弹层/toast。
    if (isBranded) {
      document.documentElement.setAttribute('data-brand', BRAND);
      const title = [brandAppName(), brandUniversity()]
        .filter(Boolean)
        .join(' · ');
      if (title) document.title = title;
    }
    // deps=[] 为刻意为之:brandAppName/brandUniversity 均为构建期 env 常量,
    // 标签标题与语言无关(与登录页大标题同源),无需随 i18n 重算。
  }, []);

  return (
    <TooltipProvider>
      <QueryClientProvider client={queryClient}>
        <ThemeProvider
          // sanzhi 家族为纯 light:tgc 品牌固定 light 并用独立 storageKey,
          // 避免同域下主 SPA 的暗色选择串扰进门户;缺省品牌保持原行为。
          defaultTheme={isBranded ? ThemeEnum.Light : ThemeEnum.Dark}
          storageKey={isBranded ? 'aihub-ui-theme' : 'intellect-ui-theme'}
        >
          <>
            <Sonner position="top-right" expand richColors closeButton />
            <Toaster />
            {children}
          </>
        </ThemeProvider>
      </QueryClientProvider>
    </TooltipProvider>
  );
};

const PortalApp = () => (
  <RootProvider>
    <RouterProvider router={portalRouters} />
  </RootProvider>
);

export default PortalApp;

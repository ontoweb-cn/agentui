// tgc-aihub 门户壳层(sanzhi 家族风格,决策 D1=方案 B):
// 质感层(纸感径向渐变+网格纹理) + san 顶栏 + 内容区。
//
// 仅 portal router(src/aihub/router.tsx)使用;主 SPA RootLayout
// (Header/GlobalNavbar)不在此入口渲染,双入口互不影响。
// 品牌分流:isBranded(VITE_BRAND=tgc)→ san 壳;缺省品牌 → 原
// RootLayoutContainer(主 Header),渲染与改动前完全一致——与 portal-app
// 的 html[data-brand] 作用域同守「品牌/部署形态强绑定」纪律(2eaae00)。
// 质感层是 fixed 负 z-index 层,置于布局根内而非 body 伪元素,
// 避免与主 SPA 共享的 body::before/::after 及弹层纠缠。

import { RootLayoutContainer } from '@/layouts/root-layout';
import { isBranded } from '@/utils/brand';
import { Outlet } from 'react-router';

import AihubTopbar from './aihub-topbar';

export default function AihubRootLayout() {
  if (!isBranded) {
    return (
      <RootLayoutContainer>
        <Outlet />
      </RootLayoutContainer>
    );
  }

  return (
    <div className="grid size-full grid-flow-col grid-cols-1 grid-rows-[auto_1fr]">
      <div className="tgc-texture" aria-hidden />
      <AihubTopbar />
      <main className="size-full overflow-hidden">
        <Outlet />
      </main>
    </div>
  );
}

// tgc-aihub 独立入口(aihub.html):AI 中台门户子项目。
//
// 与主入口(src/main.tsx)的差异:
// - 不引入 react-dev-inspector / 运行时插件 bootstrap(initRuntimePlugins);
// - 路由树仅含门户子集(src/aihub/router.tsx),页面组件与主 SPA 复用
//   src/ee/features/tgc-aihub/pages,同一 vite 构建下共享 chunk;
// - i18n 仍走 initLanguage(内部会合并 feature 词条,与主入口一致)。
// - 额外加载 theme.css(sanzhi 家族风格令牌,决策 D1=方案 A+B)——主 SPA
//   不导入本文件,且令牌全部挂在 html[data-brand='tgc'](portal-app 仅在
//   VITE_BRAND=tgc 时设置)下,缺省品牌构建零变化,双保险隔离。
// 生产部署:nginx /aihub* → /aihub.html(SPA 回退),见 nginx/default.conf。

import React from 'react';
import ReactDOM from 'react-dom/client';
import '../../tailwind.css';
import '../global.less';
import './theme.css';
import { initLanguage } from '@/locales/config';

initLanguage().then(async () => {
  const { default: PortalApp } = await import('./portal-app');
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <PortalApp />
    </React.StrictMode>,
  );
});

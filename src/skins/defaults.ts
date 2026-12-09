/**
 * 皮肤的外观默认值与存储键(纯数据,无副作用)。
 *
 * 单独成模块的原因:既要被应用代码(skins/index.ts、app.tsx)引用,也要被 vite.config.ts
 * 引用——后者把它们注入 index.html 的首屏启动脚本。不能放进 index.ts:那里静态 import 了
 * 皮肤 CSS,配置文件引用它会把样式拉进构建配置。
 */

import manifest from './manifest.json';

/** 内置默认皮肤 id:该值不写 data-skin,直接使用 tailwind.css 的内置取值 */
export const DEFAULT_SKIN_ID: string = manifest.defaultSkinId;

/** 品牌专属皮肤 id(tgc 品牌实例的默认皮肤) */
export const TGC_SKIN_ID = 'tgc';

/**
 * 实例默认皮肤:品牌实例启用专属皮肤,其余用内置默认值。
 *
 * 只影响"本浏览器没有历史选择"的首次访问——用户已选皮肤仍优先
 * (ThemeProvider 先读 localStorage)。不要把该值写回 manifest.defaultSkinId:
 * 那是所有部署共用的内置默认值,会连带改掉非品牌实例。
 */
export function resolveDefaultSkin(isBranded: boolean): string {
  return isBranded && manifest.skins.some((skin) => skin.id === TGC_SKIN_ID)
    ? TGC_SKIN_ID
    : DEFAULT_SKIN_ID;
}

/**
 * 明暗偏好与皮肤的本地存储键。
 * 应用与 index.html 的首屏启动脚本共用:启动脚本经构建注入这两个键,改动这里两处同步。
 */
export const THEME_STORAGE_KEY = 'intellect-ui-theme';
export const SKIN_STORAGE_KEY = `${THEME_STORAGE_KEY}-skin`;

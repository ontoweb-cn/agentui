/**
 * 皮肤清单(P0:内置多套配色,编译期静态注入)。
 *
 * 机制:皮肤只改 CSS 变量,不改明暗模式语义。
 * `ThemeProvider` 把当前皮肤写到 documentElement 的 data-skin,
 * 皮肤样式用 `:root[data-skin='x']:not(.dark)` / `:root[data-skin='x'].dark` 两段覆盖。
 * light 段必须带 :not(.dark):若深色下仍命中,其特异性(0,3,0)高于 tailwind.css
 * 的 .dark(0,1,0),会压掉默认值。
 *
 * 新增皮肤三步:
 * 1. 在 manifest.json 注册(含默认皮肤 default);
 * 2. 新增 `<id>.css`,同时提供 light 段与 .dark 段;
 * 3. 在下方静态 import 该 CSS —— 漏加会被 scripts/check-skins.mjs 拦下。
 */

import { ThemeEnum } from '@/constants/common';
import './graphite.css';
import manifest from './manifest.json';
import './ocean.css';
import './tgc.css';

/** 缩略图四色:用于在切换 UI 里画出"该皮肤下的小界面" */
export interface SkinPalette {
  /** 页面底色 */
  base: string;
  /** 导航条 / 内容块色 */
  surface: string;
  /** 主按钮 / 强调块色 */
  accent: string;
  /** 文字线色 */
  text: string;
}

export interface SkinDefinition {
  /** 皮肤 id,写入 documentElement 的 data-skin */
  id: string;
  /** 展示名(品牌名,不随语言变化;需本地化时再加 nameKey) */
  name: string;
  /** [浅色预览色, 深色预览色],供入口色点等极简场景使用 */
  preview: string[];
  /** 缩略图色板(按明暗分两套);缺省时回退 preview */
  palette?: {
    light: SkinPalette;
    dark: SkinPalette;
  };
  /** 仅允许的明暗模式;缺省表示 light/dark 均已适配 */
  modes?: ThemeEnum[];
}

/** 默认皮肤 id:该值不写 data-skin,直接使用 tailwind.css 的内置取值 */
export const DEFAULT_SKIN_ID: string = manifest.defaultSkinId;

/** 品牌专属皮肤 id(tgc 品牌实例的默认皮肤) */
export const TGC_SKIN_ID = 'tgc';

export const SKINS = manifest.skins as unknown as readonly SkinDefinition[];

const skinIndex = new Map(SKINS.map((skin) => [skin.id, skin]));

/**
 * 实例默认皮肤:品牌实例启用专属皮肤,其余用内置默认值。
 *
 * 只影响"本浏览器没有历史选择"的首次访问——用户已选皮肤仍优先
 * (ThemeProvider 先读 localStorage)。不要把该值写回 manifest.defaultSkinId:
 * 那是所有部署共用的内置默认值,会连带改掉非品牌实例。
 */
export function resolveDefaultSkin(isBranded: boolean): string {
  return isBranded && skinIndex.has(TGC_SKIN_ID)
    ? TGC_SKIN_ID
    : DEFAULT_SKIN_ID;
}

/** 按 id 取皮肤定义;未知 id 返回 undefined(调用方回落到默认皮肤) */
export function getSkin(
  id: string | null | undefined,
): SkinDefinition | undefined {
  return id ? skinIndex.get(id) : undefined;
}

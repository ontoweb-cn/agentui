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
 * 1. 在 scripts/gen-skin-css.mjs 的种子表登记一套种子色,执行脚本生成 `<id>.css`
 *    (light 段与 .dark 段由脚本成对产出,不要手写);
 * 2. 在 manifest.json 注册:色板四色 + 可选 nav 取生成物里的对应 token,色点取主色;
 * 3. 在下方静态 import 该 CSS —— 漏加、或与生成器输出不一致,都会被 check-skins 拦下。
 */

import { ThemeEnum } from '@/constants/common';
import './graphite.css';
import manifest from './manifest.json';
import './ocean.css';
import './tgc.css';

export {
  DEFAULT_SKIN_ID,
  resolveDefaultSkin,
  SKIN_STORAGE_KEY,
  TGC_SKIN_ID,
  THEME_STORAGE_KEY,
} from './defaults';

/** 缩略图四色:用于在切换 UI 里画出"该皮肤下的小界面" */
export interface SkinPalette {
  /** 页面底色 */
  base: string;
  /** 导航条 / 内容块色 */
  surface: string;
  /** 侧栏面色;缺省时缩略图的导航条退回 surface(默认皮肤与页面底同色,画出来看不见) */
  nav?: string;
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
  /** [浅色主色, 深色主色]:入口色点等极简场景用,必须等于对应明暗的 palette.accent */
  preview: string[];
  /** 缩略图色板(按明暗分两套);缺省时回退 preview */
  palette?: {
    light: SkinPalette;
    dark: SkinPalette;
  };
  /** 仅允许的明暗模式;缺省表示 light/dark 均已适配 */
  modes?: ThemeEnum[];
}

export const SKINS = manifest.skins as unknown as readonly SkinDefinition[];

const skinIndex = new Map(SKINS.map((skin) => [skin.id, skin]));

/** 按 id 取皮肤定义;未知 id 返回 undefined(调用方回落到默认皮肤) */
export function getSkin(
  id: string | null | undefined,
): SkinDefinition | undefined {
  return id ? skinIndex.get(id) : undefined;
}

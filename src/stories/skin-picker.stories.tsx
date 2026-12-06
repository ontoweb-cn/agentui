import type { Meta, StoryObj } from '@storybook/react-webpack5';
import { fn } from 'storybook/test';

import { SkinGrid } from '@/components/skin-picker';
import { ThemeEnum } from '@/constants/common';
import { SKINS, type SkinDefinition } from '@/skins';

/**
 * 默认/选中两态直接使用真实皮肤清单:缩略图色板来自 manifest.palette,
 * 故事里看到的即为线上观感。
 */
const realSkins = SKINS;

/**
 * 受限/长名称是 manifest 里不存在的皮肤,用夹具模拟。
 * 夹具色值只能引用 CSS 变量:scripts/check-color-tokens.mjs 禁止在 .tsx 内
 * 出现 hex/rgb()/hsl() 字面量;这里只挑"完整色值"类 token
 * (--bg-base / --border-accent / --border-default / --text-disabled),
 * 避免拿到 --text-primary 这类 RGB 三元组导致无效色值。
 */
const darkThumb = {
  base: 'var(--border-accent)',
  surface: 'var(--border-default)',
  accent: 'var(--text-disabled)',
  text: 'var(--bg-base)',
};

const lightThumb = {
  base: 'var(--bg-base)',
  surface: 'var(--bg-card)',
  accent: 'var(--border-default)',
  text: 'var(--text-disabled)',
};

/** 深色专属:用于验证"受限"角标与模式收敛,浅色下应显示角标 */
const restrictedSkins: SkinDefinition[] = [
  ...realSkins,
  {
    id: 'midnight',
    name: 'Midnight',
    preview: ['var(--border-accent)', 'var(--text-disabled)'],
    palette: { light: darkThumb, dark: darkThumb },
    modes: [ThemeEnum.Dark],
  },
];

/** 超长名称:验证名称单行截断不撑破两列网格 */
const longNameSkins: SkinDefinition[] = [
  {
    id: 'default',
    name: 'Default',
    preview: ['var(--bg-base)', 'var(--border-default)'],
    palette: { light: lightThumb, dark: lightThumb },
  },
  {
    id: 'ocean-deep-gradient',
    name: 'Ocean Deep Blue Gradient (Beta)',
    preview: ['var(--bg-base)', 'var(--border-default)'],
    palette: { light: lightThumb, dark: lightThumb },
  },
  {
    id: 'graphite-contrast',
    name: 'Graphite Charcoal High Contrast Edition',
    preview: ['var(--bg-base)', 'var(--border-default)'],
    palette: { light: lightThumb, dark: lightThumb },
  },
  {
    id: 'midnight',
    name: 'Midnight',
    preview: ['var(--border-accent)', 'var(--text-disabled)'],
    palette: { light: darkThumb, dark: darkThumb },
    modes: [ThemeEnum.Dark],
  },
];

const meta = {
  title: 'Components/SkinPicker/SkinGrid',
  component: SkinGrid,
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component: `
## 皮肤选择网格

两列 radiogroup:方向键只移焦点不切换皮肤(避免整页配色随焦点闪变),
悬停卡片实时预览配色、移出还原。视觉验收看四个 story:

| Story | 关注点 |
| --- | --- |
| Default | 默认皮肤选中态、无角标 |
| Selected | 非默认皮肤选中态(品牌环 + 圆形对勾) |
| DarkMode | 深色模式缩略图(取 manifest.palette.dark) |
| Restricted | 深色专属皮肤在浅色下的角标与可点性 |
| LongName | 超长皮肤名的单行截断 |

缩略图为四层迷你界面(底/导航条/内容块/强调块),色板取自 manifest.palette。
        `,
      },
    },
  },
  tags: ['autodocs'],
  args: {
    skins: realSkins,
    value: 'default',
    currentMode: ThemeEnum.Light,
    ariaLabel: '皮肤',
    onChange: fn(),
    onPreviewChange: fn(),
  },
  decorators: [
    (Story) => (
      <div className="w-[320px] rounded-lg bg-bg-base p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof SkinGrid>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 默认皮肤选中:品牌环 + 圆形对勾,无角标 */
export const Default: Story = {};

/** 非默认皮肤选中:选中标记唯一,其余卡片 hover 可预览 */
export const Selected: Story = {
  args: {
    value: 'ocean',
  },
};

/** 深色缩略图:与浅色 story 对照,验收 palette.dark 的四层层次与对比度 */
export const DarkMode: Story = {
  args: {
    currentMode: ThemeEnum.Dark,
    value: 'ocean',
  },
};

/** 受限皮肤:浅色模式下"深色专属"角标,仍可点击(点击后模式自动收敛) */
export const Restricted: Story = {
  args: {
    skins: restrictedSkins,
    value: 'ocean',
  },
};

/** 超长名称:名称单行截断,不撑破网格 */
export const LongName: Story = {
  args: {
    skins: longNameSkins,
    value: 'default',
  },
};

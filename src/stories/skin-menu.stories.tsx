import type { Meta, StoryObj } from '@storybook/react-webpack5';

import { ThemeProvider } from '@/components/theme-provider';
import SkinMenu from '@/layouts/components/skin-menu';

/**
 * 外观入口的交互验收 story。
 *
 * 这里用真实 ThemeProvider + 真实皮肤 CSS(见 src/skins):
 * 打开浮层后悬停卡片会临时改写 html[data-skin],整块画布随之换色,
 * 移出即还原——这是 hover 实时预览的可见证据。
 * 视口宽度 <768px 时组件自动切换为底部 Sheet。
 */
const meta = {
  title: 'Components/SkinPicker/SkinMenu',
  component: SkinMenu,
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component: `
## 外观入口

- 桌面:Popover 浮层(定宽 320px),两列皮肤网格;明暗为浅色/深色/跟随系统三档
- 移动端(视口 <768px):底部 Sheet 抽屉
- 悬停卡片:实时预览该皮肤配色,不写 localStorage、不触发 themechange
- 受限皮肤(仅深色):悬停不预览,卡片右上角显示角标
        `,
      },
    },
  },
  tags: ['autodocs'],
  args: {
    variant: 'icon',
    align: 'end',
  },
  decorators: [
    (Story) => (
      <ThemeProvider storageKey="storybook-skin-menu">
        <div className="flex min-h-48 w-[420px] items-center justify-center rounded-lg bg-bg-base">
          <Story />
        </div>
      </ThemeProvider>
    ),
  ],
} satisfies Meta<typeof SkinMenu>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 顶栏图标入口:点击展开浮层,悬停皮肤卡片可实时预览 */
export const IconTrigger: Story = {};

/** 侧栏文字入口:当前皮肤名 + 下拉箭头 */
export const CompactTrigger: Story = {
  args: {
    variant: 'compact',
  },
};

// AssistantGroupButton：聊天消息操作条。锁「触屏上常显」——此前它只认悬停，
// 手机上复制/朗读/点赞这些操作永远看不见；顺带锁「每个按钮都有可读名称」。

import { render, screen, within } from '@testing-library/react';

// hook 都在组件同目录的 hooks 里;行为与本测试无关,给确定性的桩。
// jest.mock 会被提升到文件顶部,桩只能在工厂里构造,不能引用外部变量。
// prompt-dialog 的引用链会拖进未转换的 ESM(remark-*);本测试不渲染它
jest.mock('@/components/prompt-dialog', () => ({
  PromptDialog: () => null,
}));

jest.mock('../hooks', () => ({
  useSendFeedback: () => ({
    visible: false,
    hideModal: jest.fn(),
    showModal: jest.fn(),
    onFeedbackOk: jest.fn(),
    loading: false,
  }),
  useSpeech: () => ({
    handleRead: jest.fn(),
    ref: { current: null },
    isPlaying: false,
  }),
  useRemoveMessage: () => ({
    visible: false,
    hideModal: jest.fn(),
    showModal: jest.fn(),
    removeMessage: jest.fn(),
  }),
}));

import { TooltipProvider } from '@/components/ui/tooltip';

import { AssistantGroupButton } from '../group-button';

// 复制/朗读按钮的 Tooltip 要 Provider 包着
const tree = (props: Parameters<typeof AssistantGroupButton>[0]) => (
  <TooltipProvider>
    <AssistantGroupButton {...props} />
  </TooltipProvider>
);

describe('AssistantGroupButton', () => {
  it('操作条带 toolbar 语义且触屏常显（pointer-coarse 兜底）', () => {
    render(
      tree({ messageId: 'm-1', content: '消息内容', showLikeButton: true }),
    );

    expect(screen.getByRole('toolbar')).toHaveClass(
      'pointer-coarse:opacity-100',
    );
  });

  it('工具条上的每个按钮都有可读名称（含点赞/点踩）', () => {
    render(
      tree({ messageId: 'm-1', content: '消息内容', showLikeButton: true }),
    );

    const buttons = within(screen.getByRole('toolbar')).getAllByRole('button');
    expect(buttons.length).toBeGreaterThanOrEqual(3);
    for (const button of buttons) {
      expect(button).toHaveAccessibleName();
    }
  });
});

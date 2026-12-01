/**
 * G12 关联对话流 —— 用例（TC-G12-01…06）。
 *
 * 隔离：候选/选中值均为 e2e- 前缀（R5）；不触真实后端。
 */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import {
  decodeRelatedFlow,
  encodeRelatedFlow,
  RELATED_FLOW_EXT_KEY,
  RelatedFlowSelector,
  toFlowCandidates,
  type FlowCandidate,
} from '@/pages/next-chats/chat/app-settings/related-flow-selector';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (k: string, opts?: { defaultValue?: string }) => opts?.defaultValue ?? k,
  }),
}));

const candidates: FlowCandidate[] = [
  { id: 'e2e-flow-1', title: '客服对话流', description: '售前咨询' },
  { id: 'e2e-flow-2', title: '售后对话流', description: '工单处理' },
];

describe('TC-G12 关联对话流', () => {
  it('TC-G12-01 展开后无候选显示空态', async () => {
    render(
      <RelatedFlowSelector value="" candidates={[]} onSelect={jest.fn()} onClear={jest.fn()} />,
    );
    await userEvent.click(screen.getByTestId('related-flow-toggle'));
    expect(screen.getByTestId('related-flow-empty')).toHaveTextContent(
      '暂无可用对话流，请先创建一个对话型应用',
    );
  });

  it('TC-G12-02 选择单个对话流', async () => {
    const onSelect = jest.fn();
    render(
      <RelatedFlowSelector
        value=""
        candidates={candidates}
        onSelect={onSelect}
        onClear={jest.fn()}
      />,
    );
    expect(screen.getByTestId('related-flow-none')).toBeInTheDocument();
    await userEvent.click(screen.getByTestId('related-flow-toggle'));
    await userEvent.click(screen.getByTestId('related-flow-card-e2e-flow-1'));
    expect(onSelect).toHaveBeenCalledWith('e2e-flow-1');
  });

  it('TC-G12-03 已选后再选其他项触发替换确认', async () => {
    const onSelect = jest.fn();
    render(
      <RelatedFlowSelector
        value="e2e-flow-1"
        candidates={candidates}
        onSelect={onSelect}
        onClear={jest.fn()}
      />,
    );
    await userEvent.click(screen.getByTestId('related-flow-toggle'));
    await userEvent.click(screen.getByTestId('related-flow-card-e2e-flow-2'));
    // 不立即替换，先出现确认
    expect(onSelect).not.toHaveBeenCalled();
    expect(screen.getByTestId('related-flow-confirm')).toBeInTheDocument();
    await userEvent.click(screen.getByTestId('related-flow-confirm-ok'));
    expect(onSelect).toHaveBeenCalledWith('e2e-flow-2');
  });

  it('TC-G12-03b 取消替换不改变选择', async () => {
    const onSelect = jest.fn();
    render(
      <RelatedFlowSelector
        value="e2e-flow-1"
        candidates={candidates}
        onSelect={onSelect}
        onClear={jest.fn()}
      />,
    );
    await userEvent.click(screen.getByTestId('related-flow-toggle'));
    await userEvent.click(screen.getByTestId('related-flow-card-e2e-flow-2'));
    await userEvent.click(screen.getByTestId('related-flow-confirm-cancel'));
    expect(onSelect).not.toHaveBeenCalled();
    expect(screen.queryByTestId('related-flow-confirm')).not.toBeInTheDocument();
  });

  it('TC-G12-04 清除关联', async () => {
    const onClear = jest.fn();
    render(
      <RelatedFlowSelector
        value="e2e-flow-1"
        candidates={candidates}
        onSelect={jest.fn()}
        onClear={onClear}
      />,
    );
    expect(screen.getByTestId('related-flow-current')).toHaveTextContent('客服对话流');
    await userEvent.click(screen.getByTestId('related-flow-clear'));
    expect(onClear).toHaveBeenCalled();
  });

  it('TC-G12-05 列表加载失败展示错误且不影响选择器', async () => {
    render(
      <RelatedFlowSelector
        value=""
        candidates={[]}
        error="加载失败"
        onSelect={jest.fn()}
        onClear={jest.fn()}
      />,
    );
    await userEvent.click(screen.getByTestId('related-flow-toggle'));
    expect(screen.getByTestId('related-flow-error')).toHaveTextContent('加载失败');
    expect(screen.queryByTestId('related-flow-empty')).not.toBeInTheDocument();
  });

  it('TC-G12-06 ext 编解码往返一致，且不破坏其他字段', () => {
    // 空 ext 写入
    const e1 = encodeRelatedFlow('', 'e2e-flow-1');
    expect(JSON.parse(e1)[RELATED_FLOW_EXT_KEY]).toBe('e2e-flow-1');
    expect(decodeRelatedFlow(e1)).toBe('e2e-flow-1');

    // 保留既有字段
    const e2 = encodeRelatedFlow('{"theme":"dark"}', 'e2e-flow-2');
    const parsed = JSON.parse(e2);
    expect(parsed.theme).toBe('dark');
    expect(parsed[RELATED_FLOW_EXT_KEY]).toBe('e2e-flow-2');

    // 清除：保留其他字段，只删关联键
    const e3 = encodeRelatedFlow(e2, '');
    expect(JSON.parse(e3).theme).toBe('dark');
    expect(decodeRelatedFlow(e3)).toBe('');

    // 非法 JSON 不阻塞
    expect(decodeRelatedFlow('not-json')).toBe('');
    expect(JSON.parse(encodeRelatedFlow('not-json', 'e2e-flow-1'))[RELATED_FLOW_EXT_KEY]).toBe(
      'e2e-flow-1',
    );
  });

  it('TC-G12-07 toFlowCandidates 过滤无效行', () => {
    const rows = [
      { id: 'e2e-flow-1', title: '有效' },
      { id: '', title: '无 id' },
      { id: 'e2e-flow-3', title: '' },
    ];
    expect(toFlowCandidates(rows).map((r) => r.id)).toEqual(['e2e-flow-1']);
  });
});

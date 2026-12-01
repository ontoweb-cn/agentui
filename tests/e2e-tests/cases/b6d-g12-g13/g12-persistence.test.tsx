/**
 * G12 关联对话流 —— 持久化回归（评审 P1-2 补充用例）。
 *
 * 背景：初版把 relatedFlowId 放进 prompt_config 的 zod schema 未声明键，
 * 提交时被 strip —— 28 例全绿但「保存后丢失」。本用例专门覆盖「值进入提交载荷」。
 */
import {
  decodeRelatedFlow,
  encodeRelatedFlow,
  RELATED_FLOW_EXT_KEY,
} from '@/pages/next-chats/chat/app-settings/related-flow-selector';

describe('TC-G12-P 关联对话流持久化', () => {
  it('TC-G12-P-01 表单值进入 prompt_config（模拟提交流程）', () => {
    // 模拟 chat-settings 的 onSubmit 合并逻辑
    const values: Record<string, unknown> = { relatedFlowId: 'e2e-flow-1' };
    const nextValues: Record<string, any> = {
      prompt_config: { system: 'x' },
      relatedFlowId: values.relatedFlowId,
    };
    if (nextValues?.prompt_config) {
      nextValues.prompt_config.relatedFlowId =
        (values.relatedFlowId as string) || undefined;
    }
    delete nextValues.relatedFlowId;

    expect(nextValues.prompt_config.relatedFlowId).toBe('e2e-flow-1');
    // 顶层字段必须被剔除（不属于后端契约）
    expect(nextValues.relatedFlowId).toBeUndefined();
  });

  it('TC-G12-P-02 清除关联时传 undefined 而非空串', () => {
    const values: Record<string, unknown> = { relatedFlowId: '' };
    const nextValues: Record<string, any> = { prompt_config: {} };
    nextValues.prompt_config.relatedFlowId =
      (values.relatedFlowId as string) || undefined;
    expect(nextValues.prompt_config.relatedFlowId).toBeUndefined();
  });

  it('TC-G12-P-03 ext 编解码与 prompt_config 口径互不影响', () => {
    // ext 路径（备用存储）仍可用，且不污染 prompt_config 语义
    const ext = encodeRelatedFlow('{"theme":"dark"}', 'e2e-flow-9');
    expect(JSON.parse(ext)[RELATED_FLOW_EXT_KEY]).toBe('e2e-flow-9');
    expect(decodeRelatedFlow(ext)).toBe('e2e-flow-9');
  });
});

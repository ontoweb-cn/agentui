/**
 * G13 加入项目 —— 用例（TC-G13-01…06）。
 *
 * 隔离：成员与资源 id 均为 e2e- 前缀（R5）；不触真实后端（onJoin 由用例注入）。
 */
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import {
  JoinProjectDialog,
  RESOURCE_KINDS,
  SUPPORTED_KINDS,
  splitSelected,
  type ResourceMap,
} from '@/pages/user-setting/setting-team/join-project-dialog';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (k: string, opts?: { defaultValue?: string }) => opts?.defaultValue ?? k,
  }),
}));

const resources: ResourceMap = {
  dataset: [
    { id: 'e2e-ds-1', name: '产品知识库' },
    { id: 'e2e-ds-2', name: '售后知识库', joined: true },
    { id: 'e2e-ds-3', name: '销售数据' },
  ],
};

function renderDialog(overrides: Partial<Parameters<typeof JoinProjectDialog>[0]> = {}) {
  const onJoin = jest.fn().mockResolvedValue({ ok: [], failed: [] });
  const onOpenChange = jest.fn();
  render(
    <JoinProjectDialog
      open
      memberName="e2e-member-1"
      resources={resources}
      onJoin={onJoin}
      onOpenChange={onOpenChange}
      {...overrides}
    />,
  );
  return { onJoin, onOpenChange };
}

describe('TC-G13 加入项目', () => {
  it('TC-G13-01 无数据集时显示空态', () => {
    renderDialog({ resources: {} });
    expect(screen.getByTestId('join-project-empty')).toHaveTextContent('没有可加入的资源');
  });

  it('TC-G13-02 多选后提交，按选中项调用一次', async () => {
    const { onJoin } = renderDialog();
    await userEvent.click(screen.getByTestId('join-project-check-e2e-ds-1'));
    await userEvent.click(screen.getByTestId('join-project-check-e2e-ds-3'));
    await userEvent.click(screen.getByTestId('join-project-submit'));
    await waitFor(() =>
      expect(onJoin).toHaveBeenCalledWith([
        { type: 'dataset', id: 'e2e-ds-1' },
        { type: 'dataset', id: 'e2e-ds-3' },
      ]),
    );
  });

  it('TC-G13-03 已加入的数据集展示「已加入」且不可选', () => {
    renderDialog();
    expect(screen.getByTestId('join-project-joined-e2e-ds-2')).toHaveTextContent('已加入');
    expect(screen.getByTestId('join-project-check-e2e-ds-2')).toBeDisabled();
  });

  it('TC-G13-04 全不选时确定按钮禁用', () => {
    renderDialog();
    expect(screen.getByTestId('join-project-submit')).toBeDisabled();
  });

  it('TC-G13-05 部分失败逐项列出', async () => {
    const onJoin = jest.fn().mockResolvedValue({
      ok: ['e2e-ds-1'],
      failed: [{ id: 'e2e-ds-3', name: '销售数据', error: '无权限' }],
    });
    const onOpenChange = jest.fn();
    render(
      <JoinProjectDialog
        open
        memberName="e2e-member-1"
        resources={resources}
        onJoin={onJoin}
        onOpenChange={onOpenChange}
      />,
    );
    await userEvent.click(screen.getByTestId('join-project-check-e2e-ds-1'));
    await userEvent.click(screen.getByTestId('join-project-check-e2e-ds-3'));
    await userEvent.click(screen.getByTestId('join-project-submit'));
    expect(await screen.findByTestId('join-project-partial')).toHaveTextContent('销售数据: 无权限');
    // 有失败时不关闭弹窗，便于重试
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });

  it('TC-G13-06 不可用资源类型明确标注「暂不支持」', () => {
    renderDialog();
    const unsupported = RESOURCE_KINDS.filter((k) => !SUPPORTED_KINDS.includes(k));
    // D34-A：application 已支持；system/knowledge 仍为不可用
    expect(unsupported).toEqual(['system', 'knowledge']);
    for (const k of unsupported) {
      expect(screen.getByTestId(`join-project-kind-${k}-disabled`)).toHaveTextContent('暂不支持');
    }
    expect(SUPPORTED_KINDS).toEqual(['application', 'dataset']);
  });

  it('TC-G13-07 splitSelected 按类型拆分且过滤未知项', () => {
    const out = splitSelected(
      [
        { type: 'dataset', id: 'e2e-ds-1' },
        { type: 'dataset', id: 'e2e-not-a-resource' },
        { type: 'application', id: 'e2e-app-1' },
      ],
      { ...resources, application: [{ id: 'e2e-app-1', name: '客服应用' }] },
    );
    expect(out.dataset).toEqual(['e2e-ds-1']);
    expect(out.application).toEqual(['e2e-app-1']);
  });

  it('TC-G13-09 应用候选项可勾选并进入提交', async () => {
    const onJoin = jest.fn().mockResolvedValue({ ok: [], failed: [] });
    const onOpenChange = jest.fn();
    render(
      <JoinProjectDialog
        open
        memberName="e2e-member-1"
        resources={{ ...resources, application: [{ id: 'e2e-app-1', name: '客服应用' }] }}
        onJoin={onJoin}
        onOpenChange={onOpenChange}
      />,
    );
    expect(screen.getByTestId('join-project-group-application')).toBeInTheDocument();
    await userEvent.click(screen.getByTestId('join-project-check-e2e-app-1'));
    await userEvent.click(screen.getByTestId('join-project-submit'));
    await waitFor(() =>
      expect(onJoin).toHaveBeenCalledWith([{ type: 'application', id: 'e2e-app-1' }]),
    );
  });

  it('TC-G13-08 提交抛错展示错误且不关闭', async () => {
    const onJoin = jest.fn().mockRejectedValue(new Error('网络错误'));
    const onOpenChange = jest.fn();
    render(
      <JoinProjectDialog
        open
        memberName="e2e-member-1"
        resources={resources}
        onJoin={onJoin}
        onOpenChange={onOpenChange}
      />,
    );
    await userEvent.click(screen.getByTestId('join-project-check-e2e-ds-1'));
    await userEvent.click(screen.getByTestId('join-project-submit'));
    expect(await screen.findByTestId('join-project-error')).toHaveTextContent('网络错误');
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });
});

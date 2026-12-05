import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

import { EditModelDialog } from '../components/edit-model-dialog';
import type { ModelRecord } from '../types';

const model: ModelRecord = {
  id: '7',
  name: 'Qwen Deploy',
  description: 'Original description',
  status: 'online',
  source: 'huggingface',
  sourceRef: 'Qwen/Qwen2.5',
  version: 'v1',
  contextLength: 32768,
  replicas: 1,
  modelType: 'llm',
  tags: ['llm', 'chat'],
  meta: { backend: 'vllm' },
};

describe('模型编辑弹窗', () => {
  it('可编辑名称并提交符合更新契约的表单', async () => {
    const onSubmit = jest.fn().mockResolvedValue(undefined);
    render(
      <EditModelDialog
        model={model}
        open
        onOpenChange={jest.fn()}
        onSubmit={onSubmit}
      />,
    );

    const name = screen.getByTestId('edit-model-name');
    await userEvent.clear(name);
    await userEvent.type(name, 'Qwen Updated');
    await userEvent.click(
      screen.getByText('tgcAihub.modelCenter.edit.submit'),
    );

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Qwen Updated',
        source: 'huggingface',
        sourceRef: 'Qwen/Qwen2.5',
        version: 'v1',
        contextLength: 32768,
        replicas: 1,
        meta: { backend: 'vllm' },
      }),
    );
  });
});

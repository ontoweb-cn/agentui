import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

jest.mock('@/utils/authorization-util', () => ({
  getAuthorization: () => 'Bearer test-token',
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

import { ModelPlaygroundSheet } from '../components/model-playground-sheet';

// Playground 会话按 modelId 持久化到 localStorage；不清空会让上一个用例的
// 历史消息串到下一个用例（复用同一 model id）。
beforeEach(() => {
  localStorage.clear();
});

function responseWithJson(payload: unknown): Response {
  return {
    ok: true,
    status: 200,
    headers: { get: () => 'application/json' },
    json: async () => payload,
    body: null,
  } as unknown as Response;
}

function responseWithChunks(chunks: string[]): Response {
  let index = 0;
  const encoder = new TextEncoder();
  return {
    ok: true,
    status: 200,
    headers: { get: () => 'text/event-stream' },
    body: {
      getReader: () => ({
        read: async () =>
          index < chunks.length
            ? { done: false, value: encoder.encode(chunks[index++]) }
            : { done: true, value: undefined },
      }),
    },
  } as unknown as Response;
}

describe('模型 Playground', () => {
  it('打开时展示模型、参数面板和空会话状态', () => {
    render(
      <ModelPlaygroundSheet
        model={{
          id: 'm1',
          name: 'Qwen Test',
          status: 'online',
        }}
        open
        onOpenChange={jest.fn()}
      />,
    );

    expect(screen.getByText('tgcAihub.modelCenter.playground.title')).toBeInTheDocument();
    expect(screen.getByText(/Qwen Test/)).toBeInTheDocument();
    expect(screen.getByText('tgcAihub.modelCenter.playground.parameters')).toBeInTheDocument();
    expect(screen.getByText('tgcAihub.modelCenter.playground.empty')).toBeInTheDocument();
  });

  it('解析非流式 JSON 响应并显示助手消息', async () => {
    const fetchMock = jest.fn().mockResolvedValue(
      responseWithJson({
        choices: [{ message: { content: 'Hello from model' } }],
      }),
    );
    global.fetch = fetchMock;

    render(
      <ModelPlaygroundSheet
        model={{ id: 'm1', name: 'Qwen Test', status: 'online' }}
        open
        onOpenChange={jest.fn()}
      />,
    );

    await userEvent.type(
      screen.getByPlaceholderText(
        'tgcAihub.modelCenter.playground.inputPlaceholder',
      ),
      'hello',
    );
    await userEvent.click(
      screen.getByText('tgcAihub.modelCenter.playground.send'),
    );

    expect(await screen.findByText('Hello from model')).toBeInTheDocument();
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect((init.headers as Record<string, string>).Authorization).toBe(
      'Bearer test-token',
    );
  });

  it('解析 SSE delta 并拼接回复', async () => {
    global.fetch = jest.fn().mockResolvedValue(
      responseWithChunks([
        'data: {"choices":[{"delta":{"content":"Hello "}}]}\n\n',
        'data: {"choices":[{"delta":{"content":"stream"}}]}\n\n',
      ]),
    );

    render(
      <ModelPlaygroundSheet
        model={{ id: 'm1', name: 'Qwen Test', status: 'online' }}
        open
        onOpenChange={jest.fn()}
      />,
    );

    await userEvent.type(
      screen.getByPlaceholderText(
        'tgcAihub.modelCenter.playground.inputPlaceholder',
      ),
      'hello',
    );
    await userEvent.click(
      screen.getByText('tgcAihub.modelCenter.playground.send'),
    );

    await waitFor(() =>
      expect(screen.getByText('Hello stream')).toBeInTheDocument(),
    );
  });

  it('支持 reasoning 字段并在流结束后移除生成占位', async () => {
    global.fetch = jest.fn().mockResolvedValue(
      responseWithChunks([
        'data: {"choices":[{"delta":{"reasoning":"Thinking "}}]}\n\n',
        'data: {"choices":[{"delta":{"reasoning":"Process"}}]}\n\n',
        'data: {"choices":[{"delta":{},"finish_reason":"length"}]}\n\n',
      ]),
    );

    render(
      <ModelPlaygroundSheet
        model={{ id: 'm1', name: 'Qwen Test', status: 'online' }}
        open
        onOpenChange={jest.fn()}
      />,
    );

    await userEvent.type(
      screen.getByPlaceholderText(
        'tgcAihub.modelCenter.playground.inputPlaceholder',
      ),
      'hello',
    );
    await userEvent.click(
      screen.getByText('tgcAihub.modelCenter.playground.send'),
    );

    expect(await screen.findByText('Thinking Process')).toBeInTheDocument();
    expect(
      screen.getByText('tgcAihub.modelCenter.playground.reasoningOnly'),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(
        screen.queryByText('tgcAihub.modelCenter.playground.thinking'),
      ).not.toBeInTheDocument(),
    );
  });

  it('同时展示 reasoning 和最终回答', async () => {
    global.fetch = jest.fn().mockResolvedValue(
      responseWithChunks([
        'data: {"choices":[{"delta":{"reasoning":"Thinking"}}]}\n\n',
        'data: {"choices":[{"delta":{"content":"Final answer"}}]}\n\n',
      ]),
    );

    render(
      <ModelPlaygroundSheet
        model={{ id: 'm1', name: 'Qwen Test', status: 'online' }}
        open
        onOpenChange={jest.fn()}
      />,
    );

    await userEvent.type(
      screen.getByPlaceholderText(
        'tgcAihub.modelCenter.playground.inputPlaceholder',
      ),
      'hello',
    );
    await userEvent.click(
      screen.getByText('tgcAihub.modelCenter.playground.send'),
    );

    expect(await screen.findByText('Thinking')).toBeInTheDocument();
    expect(screen.getByText('Final answer')).toBeInTheDocument();
    expect(
      screen.queryByText('tgcAihub.modelCenter.playground.reasoningOnly'),
    ).not.toBeInTheDocument();
  });
});

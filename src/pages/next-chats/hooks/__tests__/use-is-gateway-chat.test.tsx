/**
 * F-CSI-01 回归:Gateway 判定统一为路由 :id,旧 RAG 临时会话 URL(temp conversationId
 * + isNew=true)不再让 isGatewayChat 翻 false;首条消息不再走 RAG createSession。
 */
import { render, screen, waitFor } from '@testing-library/react';
import * as React from 'react';
import { MemoryRouter, Route, Routes, useSearchParams } from 'react-router';
import { useCreateConversationBeforeSendMessage } from '../use-chat-url';
import { useIsGatewayChat } from '../use-is-gateway-chat';

const mockSetConversation = jest.fn();

jest.mock('../use-set-conversation', () => ({
  useSetConversation: () => ({ setConversation: mockSetConversation }),
}));

function Probe() {
  const isGateway = useIsGatewayChat();
  const { createConversationBeforeSendMessage } =
    useCreateConversationBeforeSendMessage();
  const [searchParams] = useSearchParams();
  React.useEffect(() => {
    void createConversationBeforeSendMessage('hello').then((result) => {
      (window as unknown as { __csiResult?: unknown }).__csiResult = result;
    });
  }, [createConversationBeforeSendMessage]);
  return (
    <div>
      <span data-testid="is-gateway">{String(isGateway)}</span>
      <span data-testid="search">{searchParams.toString()}</span>
    </div>
  );
}

describe('useIsGatewayChat / Gateway 首条发送', () => {
  beforeEach(() => {
    mockSetConversation.mockReset();
    (window as unknown as { __csiResult?: unknown }).__csiResult = undefined;
  });

  it('URL 残留旧 RAG 临时会话(temp conversationId + isNew=true)仍判为 Gateway', async () => {
    render(
      <MemoryRouter
        initialEntries={[
          '/chat/chat-real-1?conversationId=temp-abc&isNew=true',
        ]}
      >
        <Routes>
          <Route path="/chat/:id" element={<Probe />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByTestId('is-gateway').textContent).toBe('true');
    await waitFor(() => {
      expect(
        (window as unknown as { __csiResult?: unknown }).__csiResult,
      ).toEqual({
        targetConversationId: 'chat-real-1',
        currentMessages: [],
      });
    });
    expect(mockSetConversation).not.toHaveBeenCalled();
    // URL 被规整回 conversationId=chat-real-1&isNew=
    await waitFor(() => {
      const search = screen.getByTestId('search').textContent ?? '';
      expect(search).toContain('conversationId=chat-real-1');
      expect(search).not.toContain('isNew=true');
    });
  });

  it('干净 URL(/chat/:id)同样判为 Gateway 并直接返回 chatId', async () => {
    render(
      <MemoryRouter initialEntries={['/chat/chat-real-2']}>
        <Routes>
          <Route path="/chat/:id" element={<Probe />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByTestId('is-gateway').textContent).toBe('true');
    await waitFor(() => {
      expect(
        (window as unknown as { __csiResult?: unknown }).__csiResult,
      ).toEqual({
        targetConversationId: 'chat-real-2',
        currentMessages: [],
      });
    });
    expect(mockSetConversation).not.toHaveBeenCalled();
  });

  it('非聊天路由无 :id → 判 false(兼容分支)', () => {
    render(
      <MemoryRouter initialEntries={['/tasks/chat']}>
        <Routes>
          <Route path="/tasks/chat" element={<Probe />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByTestId('is-gateway').textContent).toBe('false');
  });
});

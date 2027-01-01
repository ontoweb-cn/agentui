/**
 * QA-CSI-01: 会话历史加载竞态 —— 快速 A→B 切换时,A 的迟到响应不得覆盖 B。
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import * as React from 'react';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router';

import { TooltipProvider } from '@/components/ui/tooltip';

import Chat from '../index';

type Deferred = { resolve: (value: unknown) => void };
const deferreds: Record<string, Deferred> = {};
const mockFetchSessionManually = jest.fn((sessionId: string) => {
  return new Promise((resolve) => {
    deferreds[sessionId] = { resolve };
  });
});

jest.mock('@/components/hooks/use-mobile', () => ({
  useIsMobile: () => false,
}));

jest.mock('@/hooks/use-chat-request', () => ({
  useFetchChat: () => ({ data: { name: '测试会话', icon: '' } }),
  useFetchSessionManually: () => ({
    fetchSessionManually: mockFetchSessionManually,
    loading: false,
  }),
  useGetChatSearchParams: () => ({ conversationId: '', isNew: '' }),
}));

jest.mock('@/hooks/logic-hooks/navigate-hooks', () => ({
  useNavigatePage: () => ({ navigateToChatList: jest.fn() }),
}));

jest.mock('@/layouts/root-layout', () => ({
  RootLayoutContainer: ({ children }: React.PropsWithChildren) => (
    <div>{children}</div>
  ),
}));

jest.mock('../use-add-box', () => ({
  useAddChatBox: () => ({
    removeChatBox: jest.fn(),
    addChatBox: jest.fn(),
    chatBoxIds: ['box-1'],
    hasSingleChatBox: true,
  }),
}));

jest.mock('../use-switch-debug-mode', () => ({
  useSwitchDebugMode: () => ({
    isDebugMode: false,
    switchDebugMode: jest.fn(),
  }),
}));

jest.mock('../../hooks/use-click-card', () => ({
  useHandleClickConversationCard: () => ({
    handleConversationCardClick: jest.fn(),
    controller: new AbortController(),
    stopOutputMessage: jest.fn(),
  }),
}));

jest.mock('../sessions', () => ({
  Sessions: () => null,
}));

jest.mock('../app-settings/chat-settings', () => ({
  ChatSettings: () => null,
}));

jest.mock('../workspace/workspace-panel', () => ({
  WorkspacePanel: () => null,
}));

jest.mock('../chat-box/next-multiple-chat-box', () => ({
  MultipleChatBox: () => null,
}));

jest.mock('../chat-box/single-chat-box', () => ({
  SingleChatBox: ({
    conversation,
  }: {
    conversation: { messages?: Array<{ content?: string }> };
  }) => (
    <div data-testid="single-chat-box">
      {(conversation.messages ?? []).map((m) => m.content ?? '').join('|')}
    </div>
  ),
}));

function NavProbe() {
  const navigate = useNavigate();
  return (
    <button type="button" onClick={() => navigate('/chat/B')}>
      切到 B
    </button>
  );
}

describe('Chat 页面历史加载竞态(QA-CSI-01)', () => {
  beforeAll(() => {
    class ResizeObserverStub {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    (window as unknown as { ResizeObserver: unknown }).ResizeObserver =
      ResizeObserverStub;
  });

  beforeEach(() => {
    mockFetchSessionManually.mockClear();
    for (const key of Object.keys(deferreds)) delete deferreds[key];
  });

  it('A→B 快速切换:B 先返回、A 后返回 → B 内容保持不被 A 覆盖', async () => {
    render(
      <MemoryRouter initialEntries={['/chat/A']}>
        <TooltipProvider delayDuration={0}>
          <Routes>
            <Route
              path="/chat/:id"
              element={
                <>
                  <Chat />
                  <NavProbe />
                </>
              }
            />
          </Routes>
        </TooltipProvider>
      </MemoryRouter>,
    );

    await waitFor(() => expect(deferreds.A).toBeDefined());
    // 快速切到 B
    fireEvent.click(screen.getByText('切到 B'));
    await waitFor(() => expect(deferreds.B).toBeDefined());

    // B 先返回
    deferreds.B.resolve({
      id: 'B',
      messages: [{ id: 'b1', role: 'user', content: 'B-message' }],
    });
    await waitFor(() =>
      expect(screen.getByTestId('single-chat-box').textContent).toBe(
        'B-message',
      ),
    );

    // A 的迟到响应不得覆盖当前会话
    deferreds.A.resolve({
      id: 'A',
      messages: [{ id: 'a1', role: 'user', content: 'A-message' }],
    });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.getByTestId('single-chat-box').textContent).toBe('B-message');
    expect(screen.queryByText(/A-message/)).not.toBeInTheDocument();
  });
});

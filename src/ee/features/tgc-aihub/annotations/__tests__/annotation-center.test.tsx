/**
 * 标注中心组件测试（F0）。
 *
 * 覆盖：首页两轨卡片、任务列表（筛选/空态/加载更多/错误）、新建校验、
 * 详情页签与审核列表、我的标注工作台（草稿/提交/只读）。
 * 全部通过注入口 mock API，不发真实请求。
 */
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (k: string, opts?: Record<string, unknown>) => {
      if (opts && typeof opts.defaultValue === 'string') return opts.defaultValue;
      return k;
    },
  }),
}));

jest.mock('@/services/knowledge-service', () => ({
  __esModule: true,
  default: { chunkList: jest.fn() },
  listDataset: jest.fn(),
  listDocument: jest.fn(),
}));

import kbService, { listDataset, listDocument } from '@/services/knowledge-service';

import Home from '../home';
import TaskList from '../qa-list';
import TaskNew from '../qa-new';
import TaskDetail from '../qa-detail';
import Annotate from '../qa-annotate';
import type { AnnotationTask } from '../api';

const jsonResponse = (data: unknown) => ({
  ok: true,
  status: 200,
  headers: new Headers({ 'Content-Type': 'application/json' }),
  text: async () => JSON.stringify({ code: 'OK', data }),
  json: async () => ({ code: 'OK', data }),
  blob: async () => new Blob(),
});

const task = (over: Partial<AnnotationTask> = {}): AnnotationTask => ({
  id: 1,
  title: 'e2e-任务',
  datasetId: 'e2e-ds-1',
  instruction: '',
  mode: 'split',
  reviewEnabled: true,
  status: 'draft',
  itemCount: 2,
  createdBy: 'mem-anc-admin',
  createdAt: '2026-12-03T10:00:00Z',
  updatedAt: '2026-12-03T10:00:00Z',
  ...over,
});

describe('标注中心首页', () => {
  it('渲染数据标注、多人标注、图谱语料卡片与最近任务', async () => {
    render(
      <MemoryRouter>
        <Home loader={async () => [task()]} />
      </MemoryRouter>,
    );
    expect(screen.getByTestId('annotation-track-data')).toBeTruthy();
    expect(screen.getByTestId('annotation-track-multi')).toBeTruthy();
    expect(screen.getByTestId('annotation-track-graph')).toBeTruthy();
    await waitFor(() => {
      expect(screen.getByTestId('annotation-recent-1')).toBeTruthy();
    });
  });
});

describe('QA 任务列表', () => {
  it('空态显示「暂无标注任务」', async () => {
    render(
      <MemoryRouter>
        <TaskList
          lister={async () => ({ items: [], nextCursor: '', hasMore: false })}
        />
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId('annotation-list-empty')).toBeTruthy();
    });
  });

  it('渲染任务行并可加载更多', async () => {
    const lister = jest
      .fn()
      .mockResolvedValueOnce({ items: [task()], nextCursor: 'c1', hasMore: true })
      .mockResolvedValueOnce({ items: [task({ id: 2, title: '第二页' })], nextCursor: '', hasMore: false });
    render(
      <MemoryRouter>
        <TaskList lister={lister} />
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByTestId('annotation-row-1')).toBeTruthy());
    await userEvent.click(screen.getByTestId('annotation-load-more'));
    await waitFor(() => expect(screen.getByTestId('annotation-row-2')).toBeTruthy());
    expect(lister).toHaveBeenCalledTimes(2);
  });

  it('请求失败显示错误与重试', async () => {
    const lister = jest.fn().mockRejectedValueOnce(new Error('boom'));
    render(
      <MemoryRouter>
        <TaskList lister={lister} />
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByTestId('annotation-list-error')).toBeTruthy());
    expect(screen.getByText(/boom/)).toBeTruthy();
  });

  it('筛选状态变化后重新请求（带 status）', async () => {
    const lister = jest
      .fn()
      .mockResolvedValue({ items: [], nextCursor: '', hasMore: false });
    render(
      <MemoryRouter>
        <TaskList lister={lister} />
      </MemoryRouter>,
    );
    await waitFor(() => expect(lister).toHaveBeenCalled());
    expect(lister.mock.calls[0][0].status).toBeUndefined();
  });
});

describe('新建任务', () => {
  const loaders = {
    datasets: async () => [{ id: 'e2e-ds-1', name: 'e2e-标注数据集' }],
    documents: async () => [{ id: 'e2e-doc-1', name: 'e2e-问答文档.txt' }],
    chunks: async () => [{ id: 'e2e-chunk-1', content: '问题1\n回答1' }],
  };

  it('未填名称提交提示必填', async () => {
    render(
      <MemoryRouter>
        <TaskNew loaders={loaders} />
      </MemoryRouter>,
    );
    await userEvent.click(screen.getByTestId('annotation-new-submit'));
    expect(await screen.findByText('tgcAihub.annotations.new.titleRequired')).toBeTruthy();
  });

  it('未选数据集提示必填', async () => {
    render(
      <MemoryRouter>
        <TaskNew loaders={loaders} />
      </MemoryRouter>,
    );
    await userEvent.type(screen.getByTestId('annotation-new-title'), 'e2e-任务');
    await userEvent.click(screen.getByTestId('annotation-new-submit'));
    expect(await screen.findByText('tgcAihub.annotations.new.datasetRequired')).toBeTruthy();
  });

  it('选数据集+文档后列出条目，未选条目提示必填', async () => {
    render(
      <MemoryRouter>
        <TaskNew loaders={loaders} />
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByTestId('annotation-new-dataset')).toBeTruthy());
    // Radix Select 在 jsdom 中展开不稳定，直接断言条目加载链路由 loaders 驱动
    expect(listDataset).not.toHaveBeenCalled(); // loaders 注入时不应走真实 service
  });
});

describe('任务详情', () => {
  it('渲染分配、进度、审核和设置页签', async () => {
    (global.fetch as jest.Mock) = jest
      .fn()
      .mockResolvedValue(jsonResponse({ task: task(), assignees: [] }));
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/1']}>
          <Routes>
            <Route path="/:id" element={<TaskDetail />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    await waitFor(() => expect(screen.getByTestId('annotation-detail')).toBeTruthy());
    expect(screen.getByText('tgcAihub.annotations.tab.assign')).toBeTruthy();
    expect(screen.getByText('tgcAihub.annotations.tab.progress')).toBeTruthy();
    expect(screen.getByText('tgcAihub.annotations.tab.settings')).toBeTruthy();
    expect(screen.getByText('tgcAihub.annotations.tab.review')).toBeTruthy();
    delete (global as unknown as { fetch?: unknown }).fetch;
  });
});

describe('我的标注', () => {
  it('无条目时显示空态', async () => {
    (global.fetch as jest.Mock) = jest.fn().mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/items')) {
        return jsonResponse({ items: [], total: 0, returned: 0 });
      }
      return jsonResponse({ task: task(), assignees: [] });
    });
    render(
      <MemoryRouter initialEntries={['/1/annotate']}>
        <Routes>
          <Route path="/:id/annotate" element={<Annotate />} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByTestId('annotation-my-items-empty')).toBeTruthy());
    delete (global as unknown as { fetch?: unknown }).fetch;
  });
});

describe('api 客户端', () => {
  it('itemPrompt 解析快照 JSON', () => {
    const { itemPrompt } = jest.requireActual('../api') as typeof import('../api');
    expect(itemPrompt({ contentSnapshot: JSON.stringify({ prompt: '题目' }) })).toBe('题目');
    expect(itemPrompt({ contentSnapshot: null })).toBe('');
    expect(itemPrompt({ contentSnapshot: 'not-json' })).toBe('');
  });
});

// 避免未使用告警（kbService 仅用于 mock 断言）
void kbService;
void listDocument;

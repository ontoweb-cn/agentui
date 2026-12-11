// DatasetActionCell：文件行内操作。锁「详情」按钮触屏可开——它此前是纯 HoverCard，
// 手机上点不开（D-02）。组件按 (pointer: coarse) 分流：触屏走受控点按，桌面保持纯悬停，
// 所以测试里把媒体查询桩成触屏，才走到被锁的那条分支。

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { IDocumentInfo } from '@/interfaces/database/document';

jest.mock('@/hooks/use-document-request', () => ({
  useRemoveDocument: () => ({
    removeDocument: jest.fn(),
  }),
}));

// 窄屏判定用 use-media-query:这里给 matchMedia 一个恒为触屏的桩
let mockMqlMatches = true;
jest.mock('@/components/hooks/use-media-query', () => ({
  useMediaQuery: (query: string) => {
    void query;
    return mockMqlMatches;
  },
}));

import { DatasetActionCell } from '../dataset-action-cell';

const record = {
  id: 'doc-1',
  name: 'E2E 文档.pdf',
  size: 1024,
  type: 'doc',
  create_time: '2026-12-11',
  update_time: '2026-12-11',
  run: 'UNSTART',
  dataset_id: 'kb-1',
} as unknown as IDocumentInfo;

const renderCell = ({ coarse }: { coarse: boolean }) => {
  mockMqlMatches = coarse;
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <DatasetActionCell record={record} showRenameModal={jest.fn()} />
    </QueryClientProvider>,
  );
};

describe('DatasetActionCell 触屏「详情」', () => {
  it('点按「详情」展开文档信息，再点一次收起', async () => {
    const user = userEvent.setup();
    renderCell({ coarse: true });

    const eye = screen.getByRole('button', { name: '查看文档详情' });
    expect(eye).toHaveAttribute('aria-expanded', 'false');
    expect(
      document.querySelector('[data-radix-popper-content-wrapper]'),
    ).toBeNull();

    await user.click(eye);
    expect(eye).toHaveAttribute('aria-expanded', 'true');
    expect(
      document.querySelector('[data-radix-popper-content-wrapper]'),
    ).not.toBeNull();
    expect(screen.getByText('E2E 文档.pdf')).toBeInTheDocument();

    await user.click(eye);
    expect(eye).toHaveAttribute('aria-expanded', 'false');
  });

  it('桌面（指针精细）保持纯悬停：不注入受控属性，点击不展开', async () => {
    const user = userEvent.setup();
    renderCell({ coarse: false });

    const eye = screen.getByRole('button', { name: '查看文档详情' });
    // 桌面分支不注入受控属性,交给 Radix 的悬停行为
    expect(eye).not.toHaveAttribute('aria-expanded');
    await user.click(eye);
    expect(
      document.querySelector('[data-radix-popper-content-wrapper]'),
    ).toBeNull();
  });

  it('行内按钮都有可读名称（重命名、下载、删除）', () => {
    renderCell({ coarse: true });

    for (const name of ['重命名', '下载', '删除']) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument();
    }
  });
});

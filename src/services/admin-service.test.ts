// admin 审计面（切片 4）：listFileShares 的 URL/参数/返回约定。
//
// admin-service 自建 axios 实例并在模块顶层注册拦截器、引入整棵路由树，
// 因此这里把 axios/routes/history/i18n 全部 mock 掉，只测服务函数本身。

import { listFileShares } from './admin-service';

const mockGet = jest.fn();

jest.mock('axios', () => ({
  __esModule: true,
  default: {
    create: jest.fn(() => ({
      get: (...args: unknown[]) => mockGet(...(args as any[])),
      interceptors: {
        request: { use: jest.fn() },
        response: { use: jest.fn() },
      },
    })),
  },
}));

jest.mock('@/utils/simple-history-util', () => ({
  __esModule: true,
  history: { push: jest.fn() },
}));

jest.mock('@/routes', () => ({
  __esModule: true,
  Routes: { Admin: '/admin' },
}));

jest.mock('@/locales/config', () => ({
  __esModule: true,
  default: { t: (key: string) => key, language: 'en' },
}));

jest.mock('@/utils/authorization-util', () => ({
  __esModule: true,
  Authorization: 'Authorization',
  getAuthorization: jest.fn(() => 'token'),
  authorizationUtil: { removeAll: jest.fn() },
}));

jest.mock('@/utils/request', () => ({
  __esModule: true,
  ResultCode: {},
  RetcodeMessage: {},
}));

jest.mock('@/components/ui/message', () => ({
  __esModule: true,
  default: { error: jest.fn(), success: jest.fn() },
}));

beforeEach(() => {
  mockGet.mockReset();
});

describe('listFileShares', () => {
  it('GET /admin/files/shares 并解出 items/total', async () => {
    mockGet.mockResolvedValueOnce({
      status: 200,
      data: {
        code: 0,
        data: {
          items: [
            {
              file_id: 'f1',
              tenant_id: 't1',
              name: '设计.md',
              owner_id: 'mem_1',
              visibility: 'members',
              team_id: '',
              create_time: 1,
              members: ['mem_2'],
            },
          ],
          total: 1,
        },
      },
    });

    const ret = await listFileShares({
      tenant_id: 't1',
      page: 2,
      page_size: 50,
    });

    expect(mockGet).toHaveBeenCalledWith('/api/v1/admin/files/shares', {
      params: { tenant_id: 't1', page: 2, page_size: 50 },
    });
    expect(ret.total).toBe(1);
    expect(ret.items[0].members).toEqual(['mem_2']);
  });

  it('data 缺失时回空集', async () => {
    mockGet.mockResolvedValueOnce({ status: 200, data: { code: 0 } });
    const ret = await listFileShares();
    expect(ret.items).toEqual([]);
    expect(ret.total).toBe(0);
  });
});

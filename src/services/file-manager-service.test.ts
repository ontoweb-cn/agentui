// 知识「文件」共享范围（切片 2/3）：updateFileShare 的 URL/方法/载荷约定。

import request from '@/utils/request';
import { listShareMembers, updateFileShare } from './file-manager-service';

jest.mock('@/utils/request', () => ({
  __esModule: true,
  default: {
    get: jest.fn(),
    post: jest.fn(),
    put: jest.fn(),
    delete: jest.fn(),
  },
}));

jest.mock('@/utils/api', () => ({
  __esModule: true,
  default: {
    setFileShare: (fileId: string) => `/api/v1/files/${fileId}/share`,
    listShareMembers: '/api/v1/files/share-members',
  },
}));

const mockedRequest = request as unknown as {
  put: jest.Mock;
  get: jest.Mock;
};

beforeEach(() => {
  jest.clearAllMocks();
});

describe('updateFileShare', () => {
  it('PUT 到 /files/{id}/share，载荷携带 visibility 与 members', async () => {
    mockedRequest.put.mockResolvedValueOnce({
      data: { code: 0, message: 'success', data: { visibility: 'members' } },
    });

    const ret = await updateFileShare({
      fileId: 'f-1',
      visibility: 'members',
      members: ['mem_a', 'mem_b'],
    });

    expect(mockedRequest.put).toHaveBeenCalledWith('/api/v1/files/f-1/share', {
      visibility: 'members',
      members: ['mem_a', 'mem_b'],
    });
    expect(ret?.data?.code).toBe(0);
  });

  it('收回共享时 members 为 undefined，不带空数组', async () => {
    mockedRequest.put.mockResolvedValueOnce({
      data: { code: 0, message: 'success', data: { visibility: 'private' } },
    });

    await updateFileShare({ fileId: 'f-2', visibility: 'private' });

    expect(mockedRequest.put).toHaveBeenCalledWith('/api/v1/files/f-2/share', {
      visibility: 'private',
      members: undefined,
    });
  });

  it('非 0 code 原样返回，交由全局错误提示处理', async () => {
    mockedRequest.put.mockResolvedValueOnce({
      data: { code: 102, message: 'No authorization.' },
    });

    const ret = await updateFileShare({
      fileId: 'f-3',
      visibility: 'team',
    });

    expect(ret?.data?.code).toBe(102);
    expect(ret?.data?.message).toBe('No authorization.');
  });

  it('listShareMembers GET /files/share-members，透传 keywords（切片 4）', async () => {
    mockedRequest.get.mockResolvedValueOnce({
      data: {
        code: 0,
        data: [{ member_id: 'mem_1', nickname: 'A', is_active: '1' }],
      },
    });

    const res = await listShareMembers({ keywords: 'A' });

    expect(mockedRequest.get).toHaveBeenCalledWith(
      '/api/v1/files/share-members',
      {
        params: { keywords: 'A' },
      },
    );
    expect(res?.data?.data[0].member_id).toBe('mem_1');
  });
});

import {
  API_BASE,
  TaskCenterApiError,
  getTask,
  getTaskEvents,
  listTasks,
  operateTask,
} from '../api';

function mockResponse(body: unknown, status = 200, statusText = 'OK') {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText,
    text: async () => (body === undefined ? '' : JSON.stringify(body)),
  } as unknown as Response;
}

function envelope(data: unknown) {
  return { success: true, code: 'OK', message: 'ok', data };
}

describe('task-center api', () => {
  beforeEach(() => {
    localStorage.clear();
    (globalThis as { fetch?: unknown }).fetch = jest.fn();
  });

  it('基址固定为宿主 kg 代理', () => {
    expect(API_BASE).toBe('/api/bff/kg');
  });

  it('listTasks 拼装筛选参数并解包 data', async () => {
    const payload = { items: [], nextCursor: null, hasMore: false, warnings: [] };
    (globalThis.fetch as jest.Mock).mockResolvedValue(mockResponse(envelope(payload)));

    await expect(
      listTasks({ status: 'running', source: 'mcp', bizType: 'extract', keyword: 'abc', limit: 20 }),
    ).resolves.toEqual(payload);

    const [url] = (globalThis.fetch as jest.Mock).mock.calls[0];
    expect(String(url)).toBe(
      `${API_BASE}/api/taskcenter/tasks?status=running&biz_type=extract&source=mcp&keyword=abc&limit=20`,
    );
  });

  it('列表为空参时不附加查询串，并支持游标追加', async () => {
    (globalThis.fetch as jest.Mock).mockResolvedValue(
      mockResponse(envelope({ items: [], nextCursor: null, hasMore: false, warnings: [] })),
    );

    await listTasks({}, 'cursor-1');
    const [url] = (globalThis.fetch as jest.Mock).mock.calls[0];
    expect(String(url)).toBe(`${API_BASE}/api/taskcenter/tasks?cursor=cursor-1`);
  });

  it('附带 localStorage Authorization 并携带 cookie', async () => {
    localStorage.setItem('Authorization', 'header.payload.signature');
    (globalThis.fetch as jest.Mock).mockResolvedValue(mockResponse(envelope({})));

    await getTask('kg:ontoweb:extract:1');

    const [url, init] = (globalThis.fetch as jest.Mock).mock.calls[0];
    expect(String(url)).toBe(
      `${API_BASE}/api/taskcenter/tasks/${encodeURIComponent('kg:ontoweb:extract:1')}`,
    );
    expect((init.headers as Headers).get('Authorization')).toBe(
      'Bearer header.payload.signature',
    );
    expect(init.credentials).toBe('include');
  });

  it('非 JWT 形态的 Authorization 原样透传', async () => {
    localStorage.setItem('Authorization', 'legacy-token');
    (globalThis.fetch as jest.Mock).mockResolvedValue(mockResponse(envelope({})));

    await getTask('u1');

    const [, init] = (globalThis.fetch as jest.Mock).mock.calls[0];
    expect((init.headers as Headers).get('Authorization')).toBe('legacy-token');
  });

  it('业务失败抛 TaskCenterApiError 并保留 code/status/message', async () => {
    (globalThis.fetch as jest.Mock).mockResolvedValue(
      mockResponse(
        { success: false, code: 'TASK_NOT_FOUND', message: '任务不存在' },
        404,
        'Not Found',
      ),
    );

    await expect(getTask('missing')).rejects.toMatchObject({
      name: 'TaskCenterApiError',
      code: 'TASK_NOT_FOUND',
      status: 404,
      message: '任务不存在',
    });
  });

  it('401 自动重试一次（cookie 时钟漂移兜底）', async () => {
    (globalThis.fetch as jest.Mock)
      .mockResolvedValueOnce(mockResponse(undefined, 401, 'Unauthorized'))
      .mockResolvedValueOnce(mockResponse(envelope({ items: [] })));

    await expect(listTasks()).resolves.toEqual({ items: [] });
    expect((globalThis.fetch as jest.Mock).mock.calls).toHaveLength(2);
  });

  it('操作使用 POST 且返回写结果', async () => {
    const payload = {
      taskUid: 'kg:ontoweb:extract:1',
      status: 'cancelled',
      displayStatus: 'cancelled',
      paused: false,
      changed: true,
    };
    (globalThis.fetch as jest.Mock).mockResolvedValue(mockResponse(envelope(payload)));

    await expect(operateTask('kg:ontoweb:extract:1', 'cancel')).resolves.toEqual(payload);

    const [url, init] = (globalThis.fetch as jest.Mock).mock.calls[0];
    expect(String(url)).toBe(
      `${API_BASE}/api/taskcenter/tasks/${encodeURIComponent('kg:ontoweb:extract:1')}/cancel`,
    );
    expect(init.method).toBe('POST');
  });

  it('事件接口带 after_id/limit', async () => {
    (globalThis.fetch as jest.Mock).mockResolvedValue(
      mockResponse(envelope({ items: [], nextAfterId: 0 })),
    );

    await getTaskEvents('u1', 7, 50);
    const [url] = (globalThis.fetch as jest.Mock).mock.calls[0];
    expect(String(url)).toBe(`${API_BASE}/api/taskcenter/tasks/u1/events?after_id=7&limit=50`);
  });

  it('超时抛 TIMEOUT 业务码', async () => {
    (globalThis.fetch as jest.Mock).mockRejectedValue(
      Object.assign(new Error('aborted'), { name: 'AbortError' }),
    );

    await expect(listTasks()).rejects.toBeInstanceOf(TaskCenterApiError);
  });
});

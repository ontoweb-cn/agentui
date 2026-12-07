import { listMetadata } from '../api';

function jsonResponse(body: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(body),
  } as Response;
}

describe('data metadata API', () => {
  afterEach(() => {
    delete (global as unknown as { fetch?: unknown }).fetch;
  });

  it('reads FAB metadata rows and total', async () => {
    const fetchMock = jest.fn().mockResolvedValue(
      jsonResponse({
        status: 0,
        message: 'success',
        result: {
          data: [{ id: 1, app: 'cube-studio', table: 'dataset' }],
          count: 1,
        },
      }),
    );
    (global.fetch as jest.Mock) = fetchMock;

    const page = await listMetadata('tables');

    expect(page.total).toBe(1);
    expect(page.items[0]).toMatchObject({ table: 'dataset' });
    expect(String(fetchMock.mock.calls[0][0])).toContain(
      '/api/bff/aidevops/metadata_table_modelview/api/',
    );
  });

  it('surfaces the upstream error message', async () => {
    (global.fetch as jest.Mock) = jest
      .fn()
      .mockResolvedValue(
        jsonResponse({ status: 1, message: 'forbidden' }, 403),
      );

    await expect(listMetadata('metrics')).rejects.toThrow('forbidden');
  });
});

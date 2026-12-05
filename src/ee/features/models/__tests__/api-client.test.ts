import {
  ModelsApiError,
  listResource,
  normalizePage,
} from '../api/client';

const fetchMock = jest.fn();

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? 'OK' : 'Error',
    text: async () => JSON.stringify(body),
  } as Response;
}

describe('models API client', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    global.fetch = fetchMock;
  });

  it('normalizes paginated collection envelopes', () => {
    expect(
      normalizePage(
        {
          data: {
            items: [{ id: 1 }, { id: 2 }],
          },
          pagination: { page: 3, perPage: 10, total: 24 },
        },
        1,
        20,
      ),
    ).toEqual({
      items: [{ id: 1 }, { id: 2 }],
      page: 3,
      pageSize: 10,
      total: 24,
      totalPages: 3,
    });
  });

  it('sends paging and search parameters through the BFF proxy', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ items: [{ id: 1 }], total: 1 }),
    );

    await listResource('/v2/models', {
      page: 2,
      pageSize: 20,
      search: ' qwen ',
      sortBy: 'name',
      order: 'asc',
    });

    const url = String(fetchMock.mock.calls[0][0]);
    expect(url).toContain('/api/bff/aistack/v2/models?');
    expect(url).toContain('page=2');
    expect(url).toContain('perPage=20');
    expect(url).toContain('search=qwen');
    expect(url).toContain('sort_by=name');
    expect(url).toContain('order=asc');
    expect(fetchMock.mock.calls[0][1]).toEqual(
      expect.objectContaining({ credentials: 'include' }),
    );
  });

  it('surfaces structured proxy errors', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(
        {
          error: 'AISTACK_WRITE_DISABLED',
          message: 'Aistack write operations are disabled',
        },
        403,
      ),
    );

    await expect(listResource('/v2/models', { page: 1, pageSize: 20 }))
      .rejects.toMatchObject<Partial<ModelsApiError>>({
        status: 403,
        code: 'AISTACK_WRITE_DISABLED',
      });
  });
});

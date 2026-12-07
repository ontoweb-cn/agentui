import { listDatasetMembersCompat } from '../members-api';

describe('dataset member compatibility API', () => {
  afterEach(() => {
    delete (global as unknown as { fetch?: unknown }).fetch;
  });

  it('reads the tenant-visible dataset member endpoint', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () =>
        JSON.stringify({
          code: 'OK',
          data: {
            items: [
              {
                id: 1,
                datasetId: 'aidevops:9',
                memberId: 'member-1',
                role: 'viewer',
                grantedBy: 'admin',
                createdAt: '2026-12-06T10:00:00Z',
              },
            ],
          },
        }),
    } as Response);
    (global.fetch as jest.Mock) = fetchMock;

    await expect(listDatasetMembersCompat('aidevops:9')).resolves.toEqual([
      {
        id: 1,
        resourceType: 'dataset',
        resourceId: 'aidevops:9',
        memberId: 'member-1',
        role: 'viewer',
        grantedBy: 'admin',
        createdAt: '2026-12-06T10:00:00Z',
      },
    ]);
    expect(String(fetchMock.mock.calls[0][0])).toContain(
      '/api/v1/datasets/aidevops%3A9/members',
    );
  });
});

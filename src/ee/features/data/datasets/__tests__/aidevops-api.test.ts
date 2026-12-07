import {
  getDatasetCapabilities,
  listAidevopsTeams,
  listDatasetItems,
  listDatasets,
  updateDataset,
} from '../aidevops-api';

function jsonResponse(body: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(body),
  } as Response;
}

describe('Aidevops dataset API adapter', () => {
  afterEach(() => {
    delete (global as unknown as { fetch?: unknown }).fetch;
  });

  it('normalizes dataset fields and filters', async () => {
    const fetchMock = jest.fn().mockResolvedValue(
      jsonResponse({
        result: {
          count: 1,
          data: [
            {
              id: 7,
              name: 'qa-dataset',
              label: '问答数据集',
              describe: '训练问答',
              version: 'v2',
              dataset_type: 'qa',
              publication_status: 'published',
              entries_num: '12',
              owner: 'alice',
              created_on: '2026-12-05T10:00:00Z',
            },
          ],
        },
      }),
    );
    (global.fetch as jest.Mock) = fetchMock;

    const page = await listDatasets({ name: 'qa', label: '问答' });

    expect(page.total).toBe(1);
    expect(page.items[0]).toMatchObject({
      id: '7',
      name: 'qa-dataset',
      label: '问答数据集',
      kind: 'qa',
      publicationStatus: 'published',
      itemCount: 12,
    });
    const requestUrl = String(fetchMock.mock.calls[0][0]);
    expect(requestUrl).toMatch(
      /^\/api\/bff\/aidevops\/dataset_modelview\/api\//,
    );
    expect(requestUrl.match(/\/api\/bff\/aidevops/g)).toHaveLength(1);
    expect(requestUrl).toContain('form_data=');
    expect(requestUrl).toContain('%22columns%22');
    expect(requestUrl).toContain('%22features%22');
  });

  it('returns an explicit unsupported state when item API is absent', async () => {
    (global.fetch as jest.Mock) = jest
      .fn()
      .mockResolvedValue(jsonResponse({ message: 'not found' }, 404));

    const page = await listDatasetItems({
      datasetId: '7',
      version: 'v2',
    });

    expect(page.supported).toBe(false);
    expect(page.items).toEqual([]);
    expect(page.reason).toContain('条目接口未就绪');
  });

  it('normalizes nested version records and AgentUI metadata', async () => {
    (global.fetch as jest.Mock) = jest.fn().mockResolvedValue(
      jsonResponse({
        result: {
          count: 2,
          data: [
            {
              id: 9,
              name: 'qa-dataset',
              version: '0.2',
              features: JSON.stringify({
                _agentui: {
                  datasetType: 'ranking',
                  publicationStatus: 'published',
                },
              }),
              children: [
                {
                  id: 8,
                  name: 'qa-dataset',
                  label: '旧版本',
                  version: '0.1',
                },
              ],
            },
          ],
        },
      }),
    );

    const page = await listDatasets({ name: 'qa-dataset' });

    expect(page.items[0]).toMatchObject({
      id: '9',
      kind: 'ranking',
      publicationStatus: 'published',
      children: [
        {
          id: '8',
          label: '旧版本',
          version: '0.1',
        },
      ],
    });
  });

  it('persists UI metadata in the supported features field', async () => {
    const fetchMock = jest.fn().mockResolvedValue(
      jsonResponse({
        result: {
          id: 9,
          name: 'qa-dataset',
          label: '问答数据',
          version: '0.3',
        },
      }),
    );
    (global.fetch as jest.Mock) = fetchMock;

    await updateDataset('9', {
      name: 'qa-dataset',
      label: '问答数据',
      description: '说明',
      version: '0.3',
      kind: 'ranking',
      publicationStatus: 'draft',
      owner: 'alice',
      features: {
        prompt: { _type: 'Value', dtype: 'string' },
      },
    });

    const body = JSON.parse(String(fetchMock.mock.calls[0][1].body));
    expect(body).not.toHaveProperty('dataset_type');
    expect(body).not.toHaveProperty('publication_status');
    expect(JSON.parse(body.features)).toMatchObject({
      prompt: { _type: 'Value', dtype: 'string' },
      _agentui: {
        datasetType: 'ranking',
        publicationStatus: 'draft',
      },
    });
  });

  it('reads dataset capabilities from the info endpoint', async () => {
    (global.fetch as jest.Mock) = jest.fn().mockResolvedValue(
      jsonResponse({
        permissions: ['can_list', 'can_show', 'can_add', 'can_edit'],
      }),
    );

    await expect(getDatasetCapabilities()).resolves.toEqual({
      canAdd: true,
      canEdit: true,
      canDelete: false,
      permissions: ['can_list', 'can_show', 'can_add', 'can_edit'],
    });
  });

  it('maps the BFF 501 envelope to the same unsupported state', async () => {
    (global.fetch as jest.Mock) = jest.fn().mockResolvedValue(
      jsonResponse(
        {
          code: 'UPSTREAM_NOT_IMPLEMENTED',
          message: 'Aidevops 数据集条目接口未就绪',
        },
        501,
      ),
    );

    const page = await listDatasetItems({
      datasetId: '7',
      version: 'v2',
    });

    expect(page.supported).toBe(false);
    expect(page.items).toEqual([]);
  });

  it('sorts Aidevops teams by a field accepted by the backend', async () => {
    const fetchMock = jest.fn().mockResolvedValue(
      jsonResponse({
        result: {
          count: 1,
          data: [{ id: 1, name: '标注团队', describe: '团队说明' }],
        },
      }),
    );
    (global.fetch as jest.Mock) = fetchMock;

    const teams = await listAidevopsTeams();

    expect(teams).toEqual([
      { id: 1, name: '标注团队', description: '团队说明', enabled: undefined },
    ]);
    const requestUrl = decodeURIComponent(String(fetchMock.mock.calls[0][0]));
    expect(requestUrl).toContain('"order_column":"name"');
    expect(requestUrl).not.toContain('"order_column":"id"');
  });
});

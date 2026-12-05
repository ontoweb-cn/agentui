import { toTgcTaskQueryString } from '../api';

describe('tgc task query contract', () => {
  it('maps camelCase bizType to backend biz_type', () => {
    expect(
      toTgcTaskQueryString({
        domain: 'training',
        bizType: 'evaluation',
        status: 'running',
        limit: 50,
      }),
    ).toBe(
      '?domain=training&biz_type=evaluation&status=running&limit=50',
    );
  });
});

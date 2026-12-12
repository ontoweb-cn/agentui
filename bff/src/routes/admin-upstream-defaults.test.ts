// F-ER-04a/04b (e2erecheck 2026-12-12): 上游默认值回归钉子。
// - teams/projects 网关 admin client 兜底默认：9381(kb-platform Go,名不副实)→8642(网关)；
//   teams/projects 双胞胎实现收敛到 resolveEnterpriseAdminBase 单一真源。
// - 未认领 admin 回落("Flask")默认：9381→9380(kb-app Python)；INTELLECT_RAG_URL 可覆盖。
import { afterEach, describe, expect, it } from 'vitest';
import { resolveEnterpriseAdminBase } from '../services/intellect-team-admin-client';
import { getFlaskAdminBaseUrl } from './admin-users';

describe('resolveEnterpriseAdminBase (F-ER-04a)', () => {
  afterEach(() => {
    delete process.env.INTELLECT_ENTERPRISE_BASE_URL;
    delete process.env.HARNESS_INTELLECT_ENTERPRISE_API_SERVER_KEY;
  });

  it('env 与 store 均缺时兜底 8642（网关），不再是 9381（kb-platform Go）', () => {
    const { baseUrl } = resolveEnterpriseAdminBase(undefined);
    expect(baseUrl).toBe('http://127.0.0.1:8642');
  });

  it('harness store 的 enterprise endpoint 优先于兜底', () => {
    const { baseUrl } = resolveEnterpriseAdminBase({
      listConfigs: () => [
        { type: 'intellect-enterprise', endpoint: 'http://gw.test:9000' },
      ],
      list: () => [
        { type: 'intellect-enterprise', endpoint: '', adminToken: 'k-1' },
      ],
    });
    expect(baseUrl).toBe('http://gw.test:9000');
  });

  it('env 显式 INTELLECT_ENTERPRISE_BASE_URL 最高优先', () => {
    process.env.INTELLECT_ENTERPRISE_BASE_URL = 'http://env-gw.test:8642';
    const { baseUrl } = resolveEnterpriseAdminBase({
      listConfigs: () => [
        { type: 'intellect-enterprise', endpoint: 'http://gw.test:9000' },
      ],
    });
    expect(baseUrl).toBe('http://env-gw.test:8642');
  });
});

describe('getFlaskAdminBaseUrl (F-ER-04b)', () => {
  afterEach(() => {
    delete process.env.INTELLECT_ADMIN_URL;
    delete process.env.INTELLECT_RAG_URL;
  });

  it('均未设置时回落 9380（kb-app Python），不再是 9381', () => {
    expect(getFlaskAdminBaseUrl()).toBe('http://127.0.0.1:9380');
  });

  it('INTELLECT_RAG_URL 作为次级缺省（同指 Python 面）', () => {
    process.env.INTELLECT_RAG_URL = 'http://127.0.0.1:9380/';
    expect(getFlaskAdminBaseUrl()).toBe('http://127.0.0.1:9380');
  });

  it('INTELLECT_ADMIN_URL 显式值最高优先且去尾斜杠', () => {
    process.env.INTELLECT_ADMIN_URL = 'http://flask.test:9380/';
    process.env.INTELLECT_RAG_URL = 'http://other.test:9380';
    expect(getFlaskAdminBaseUrl()).toBe('http://flask.test:9380');
  });
});

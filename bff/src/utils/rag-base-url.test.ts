import { afterEach, describe, expect, it } from 'vitest';
import { getRagBaseUrl, resolveRagBaseUrl } from './rag-base-url';

describe('getRagBaseUrl', () => {
  afterEach(() => {
    delete process.env.INTELLECT_RAG_URL;
  });

  it('未设置时默认 http://localhost:9380', () => {
    delete process.env.INTELLECT_RAG_URL;
    expect(getRagBaseUrl()).toBe('http://localhost:9380');
  });

  it('读取 INTELLECT_RAG_URL 并去掉尾部斜杠', () => {
    process.env.INTELLECT_RAG_URL = 'http://rag.example:9380/';
    expect(getRagBaseUrl()).toBe('http://rag.example:9380');
  });
});

// 2027-01-01：RAG_GO_RULES 逐前缀分流表退役——统一由 kb-app 门面接管路由。
// 本组钉住「单上游」契约：租户级 endpoint 优先，否则 INTELLECT_RAG_URL；
// 历史环境变量 RAG_GO_RULES（若部署残留）一律被忽略。
describe('resolveRagBaseUrl（统一单上游）', () => {
  afterEach(() => {
    delete process.env.INTELLECT_RAG_URL;
    delete process.env.RAG_GO_RULES;
    delete process.env.RAG_GO_PREFIXES;
    delete process.env.RAG_GO_UPSTREAM;
  });

  it('未传入租户 endpoint 时回落 INTELLECT_RAG_URL（默认 9380）', () => {
    delete process.env.INTELLECT_RAG_URL;
    expect(resolveRagBaseUrl('/api/v1/datasets')).toBe('http://localhost:9380');
    process.env.INTELLECT_RAG_URL = 'http://rag.example:9380/';
    expect(resolveRagBaseUrl('/api/v1/datasets')).toBe(
      'http://rag.example:9380',
    );
  });

  it('调用方传入租户级 endpoint 时优先使用（并去掉尾部斜杠）', () => {
    process.env.INTELLECT_RAG_URL = 'http://global:9380';
    expect(resolveRagBaseUrl('/api/v1/agents', 'http://tenant-a:9380/')).toBe(
      'http://tenant-a:9380',
    );
    // 空/空白 fallback 视为未传 → 回落全局
    expect(resolveRagBaseUrl('/api/v1/agents', '   ')).toBe(
      'http://global:9380',
    );
  });

  it('历史 RAG_GO_RULES 环境变量残留被忽略（不再参与分流）', () => {
    process.env.INTELLECT_RAG_URL = 'http://facade.example:9380';
    process.env.RAG_GO_RULES =
      '/api/v1/datasets=http://127.0.0.1:9382,/api/v1/agents=http://127.0.0.1:9381/intellect-kb';
    expect(resolveRagBaseUrl('/api/v1/datasets')).toBe(
      'http://facade.example:9380',
    );
    expect(resolveRagBaseUrl('/api/v1/agents')).toBe(
      'http://facade.example:9380',
    );
  });

  it('旧双变量（RAG_GO_PREFIXES/UPSTREAM）同样被忽略', () => {
    process.env.INTELLECT_RAG_URL = 'http://facade.example:9380';
    process.env.RAG_GO_PREFIXES = '/api/v1/datasets';
    process.env.RAG_GO_UPSTREAM = 'http://127.0.0.1:9382';
    expect(resolveRagBaseUrl('/api/v1/datasets')).toBe(
      'http://facade.example:9380',
    );
  });
});

import { afterEach, describe, expect, it, vi } from 'vitest';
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

// D10 路径级灰度分流(spec 2026-11-27-go-migration-w1b §5.3/§6)
describe('resolveRagBaseUrl', () => {
  afterEach(() => {
    delete process.env.INTELLECT_RAG_URL;
    delete process.env.RAG_GO_PREFIXES;
    delete process.env.RAG_GO_UPSTREAM;
    vi.restoreAllMocks();
  });

  it('默认(未设置 RAG_GO_*)全量走 Python', () => {
    delete process.env.RAG_GO_PREFIXES;
    delete process.env.RAG_GO_UPSTREAM;
    expect(resolveRagBaseUrl('/api/v1/datasets')).toBe('http://localhost:9380');
  });

  it('前缀列表为空串时全量走 Python(行为零变化)', () => {
    process.env.RAG_GO_PREFIXES = '   ';
    process.env.RAG_GO_UPSTREAM = 'http://127.0.0.1:9382';
    expect(resolveRagBaseUrl('/api/v1/datasets')).toBe('http://localhost:9380');
  });

  it('上游缺失时全量走 Python(不半切换)', () => {
    process.env.RAG_GO_PREFIXES = '/api/v1/datasets';
    delete process.env.RAG_GO_UPSTREAM;
    expect(resolveRagBaseUrl('/api/v1/datasets')).toBe('http://localhost:9380');
  });

  it('命中前缀 → Go 上游(尾斜杠被去掉)', () => {
    process.env.INTELLECT_RAG_URL = 'http://python:9380';
    process.env.RAG_GO_PREFIXES = '/api/v1/datasets';
    process.env.RAG_GO_UPSTREAM = 'http://127.0.0.1:9382/';
    expect(resolveRagBaseUrl('/api/v1/datasets')).toBe('http://127.0.0.1:9382');
    expect(resolveRagBaseUrl('/api/v1/datasets/kb-1/documents')).toBe(
      'http://127.0.0.1:9382',
    );
  });

  it('未命中前缀 → Python', () => {
    process.env.INTELLECT_RAG_URL = 'http://python:9380';
    process.env.RAG_GO_PREFIXES = '/api/v1/datasets';
    process.env.RAG_GO_UPSTREAM = 'http://127.0.0.1:9382';
    expect(resolveRagBaseUrl('/api/v1/agents')).toBe('http://python:9380');
  });

  it('逗号/空格混合分隔,取最长前缀', () => {
    process.env.INTELLECT_RAG_URL = 'http://python:9380';
    process.env.RAG_GO_PREFIXES = '/api/v1/datasets, /api/v1/datasets/kb-1';
    process.env.RAG_GO_UPSTREAM = 'http://127.0.0.1:9382';
    // 两者都命中,结果同为 Go 上游;用仅命中短前缀的路径验证长前缀不误伤
    expect(resolveRagBaseUrl('/api/v1/datasets/kb-2')).toBe(
      'http://127.0.0.1:9382',
    );
    expect(resolveRagBaseUrl('/api/v1/datasets/kb-1/documents')).toBe(
      'http://127.0.0.1:9382',
    );
  });

  it('最长匹配:短前缀命中时仍走 Go,长前缀不命中不影响', () => {
    process.env.RAG_GO_PREFIXES = ['/api/v1/data', '/api/v1/datasets'].join(
      ' ',
    );
    process.env.RAG_GO_UPSTREAM = 'http://127.0.0.1:9382';
    expect(resolveRagBaseUrl('/api/v1/datasets')).toBe('http://127.0.0.1:9382');
  });

  it('路径段边界:/api/v1/data 不匹配 /api/v1/datasets', () => {
    process.env.INTELLECT_RAG_URL = 'http://python:9380';
    process.env.RAG_GO_PREFIXES = '/api/v1/data';
    process.env.RAG_GO_UPSTREAM = 'http://127.0.0.1:9382';
    expect(resolveRagBaseUrl('/api/v1/datasets')).toBe('http://python:9380');
    expect(resolveRagBaseUrl('/api/v1/data')).toBe('http://127.0.0.1:9382');
    expect(resolveRagBaseUrl('/api/v1/data/x')).toBe('http://127.0.0.1:9382');
  });

  it('忽略 query 与 hash', () => {
    process.env.RAG_GO_PREFIXES = '/api/v1/datasets';
    process.env.RAG_GO_UPSTREAM = 'http://127.0.0.1:9382';
    expect(resolveRagBaseUrl('/api/v1/datasets?page=1')).toBe(
      'http://127.0.0.1:9382',
    );
  });

  it('调用方传入租户级 origin 时,未分流沿用该 origin 而非全局默认', () => {
    process.env.RAG_GO_PREFIXES = '/api/v1/datasets';
    process.env.RAG_GO_UPSTREAM = 'http://127.0.0.1:9382';
    expect(resolveRagBaseUrl('/api/v1/agents', 'http://tenant-a:9380')).toBe(
      'http://tenant-a:9380',
    );
  });

  it.each([
    ['/api/v1/admin'],
    ['/api/v1/platform'],
    ['/api/bff'],
    ['/api/v1/wargame'],
    ['/api/v1/admin/users'],
    ['/api/v1/ad'],
    ['/api'],
  ])('禁用前缀 %s → 回退 Python 并报错一次', (forbidden) => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    process.env.INTELLECT_RAG_URL = 'http://python:9380';
    process.env.RAG_GO_PREFIXES = forbidden;
    process.env.RAG_GO_UPSTREAM = 'http://127.0.0.1:9382';
    expect(resolveRagBaseUrl('/api/v1/datasets')).toBe('http://python:9380');
    expect(resolveRagBaseUrl('/api/v1/datasets')).toBe('http://python:9380');
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('禁用前缀与合法前缀混排 → 整体回退 Python(不部分切换)', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    process.env.INTELLECT_RAG_URL = 'http://python:9380';
    process.env.RAG_GO_PREFIXES = '/api/v1/datasets /api/bff';
    process.env.RAG_GO_UPSTREAM = 'http://127.0.0.1:9382';
    expect(resolveRagBaseUrl('/api/v1/datasets')).toBe('http://python:9380');
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['api/v1/x'],
    ['/api/v1/../etc'],
    ['/api/v1/datasets?x=1'],
    [`/api/v1/${'a'.repeat(200)}`],
  ])('非法前缀 %s → 回退 Python', (invalid) => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    process.env.INTELLECT_RAG_URL = 'http://python:9380';
    process.env.RAG_GO_PREFIXES = invalid;
    process.env.RAG_GO_UPSTREAM = 'http://127.0.0.1:9382';
    expect(resolveRagBaseUrl('/api/v1/datasets')).toBe('http://python:9380');
    expect(spy).toHaveBeenCalled();
  });

  it('形近非禁用前缀(/api/v1/adminx)正常走 Go', () => {
    process.env.RAG_GO_PREFIXES = '/api/v1/adminx';
    process.env.RAG_GO_UPSTREAM = 'http://127.0.0.1:9382';
    expect(resolveRagBaseUrl('/api/v1/adminx')).toBe('http://127.0.0.1:9382');
  });
});

// G5 多上游规则(2026-12-02):迁移后的路由分属两个 Go 进程。
describe('resolveRagBaseUrl with RAG_GO_RULES', () => {
  afterEach(() => {
    delete process.env.INTELLECT_RAG_URL;
    delete process.env.RAG_GO_PREFIXES;
    delete process.env.RAG_GO_UPSTREAM;
    delete process.env.RAG_GO_RULES;
    vi.restoreAllMocks();
  });

  it('同一清单里两个前缀分别指向两个上游', () => {
    process.env.INTELLECT_RAG_URL = 'http://python:9380';
    process.env.RAG_GO_RULES = [
      '/api/v1/system=http://127.0.0.1:9382',
      '/api/v1/tenants=http://127.0.0.1:9381',
    ].join(',');
    expect(resolveRagBaseUrl('/api/v1/system/version')).toBe(
      'http://127.0.0.1:9382',
    );
    expect(resolveRagBaseUrl('/api/v1/tenants/abc/users')).toBe(
      'http://127.0.0.1:9381',
    );
    expect(resolveRagBaseUrl('/api/v1/agents')).toBe('http://python:9380');
  });

  it('最长前缀胜出,跨上游也一样', () => {
    process.env.RAG_GO_RULES = [
      '/api/v1/datasets=http://127.0.0.1:9382',
      '/api/v1/datasets/special=http://127.0.0.1:9381',
    ].join(' ');
    expect(resolveRagBaseUrl('/api/v1/datasets/kb-1')).toBe(
      'http://127.0.0.1:9382',
    );
    expect(resolveRagBaseUrl('/api/v1/datasets/special/x')).toBe(
      'http://127.0.0.1:9381',
    );
  });

  it('RAG_GO_RULES 优先于旧的 RAG_GO_PREFIXES', () => {
    process.env.RAG_GO_PREFIXES = '/api/v1/system';
    process.env.RAG_GO_UPSTREAM = 'http://old:9382';
    process.env.RAG_GO_RULES = '/api/v1/system=http://new:9382';
    expect(resolveRagBaseUrl('/api/v1/system/version')).toBe('http://new:9382');
  });

  it('任一条规则非法 → 整体回退 Python(不部分切换)', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    process.env.INTELLECT_RAG_URL = 'http://python:9380';
    process.env.RAG_GO_RULES =
      '/api/v1/system=http://127.0.0.1:9382,/api/bff=http://x:1';
    expect(resolveRagBaseUrl('/api/v1/system/version')).toBe(
      'http://python:9380',
    );
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['/api/v1/system'], // 没有上游
    ['/api/v1/system=ftp://x'], // 非 http(s)
    ['=http://127.0.0.1:9382'], // 空前缀
  ])('非法规则 %s → 回退 Python', (rule) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    process.env.INTELLECT_RAG_URL = 'http://python:9380';
    process.env.RAG_GO_RULES = rule;
    expect(resolveRagBaseUrl('/api/v1/system/version')).toBe(
      'http://python:9380',
    );
  });

  it('旧配置未动时行为不变(向后兼容)', () => {
    process.env.RAG_GO_PREFIXES = '/api/v1/datasets';
    process.env.RAG_GO_UPSTREAM = 'http://127.0.0.1:9382';
    delete process.env.RAG_GO_RULES;
    expect(resolveRagBaseUrl('/api/v1/datasets/x')).toBe(
      'http://127.0.0.1:9382',
    );
  });
});

// D-PYF-07（pyexit-final 2026-12-13）评审 P2：社区 auth 腿已改 resolveRagBaseUrl
// RULES 感知——本组钉住 auth/thumbnails/searchbots/tasks/mcp 五个新前缀的分流
// 契约，防兜底改回直连 Python（9380 已随交付层退役）。
describe('resolveRagBaseUrl — pyexit-final 切流前缀契约', () => {
  afterEach(() => {
    delete process.env.INTELLECT_RAG_URL;
    delete process.env.RAG_GO_RULES;
    vi.restoreAllMocks();
  });

  it('auth/searchbots/tasks/thumbnails → 9382，mcp/searches → 9381', () => {
    process.env.INTELLECT_RAG_URL = 'http://python:9380';
    process.env.RAG_GO_RULES = [
      '/api/v1/searches=http://127.0.0.1:9381',
      '/api/v1/searchbots=http://127.0.0.1:9382',
      '/api/v1/mcp=http://127.0.0.1:9381',
      '/api/v1/tasks=http://127.0.0.1:9382',
      '/api/v1/auth=http://127.0.0.1:9382',
      '/api/v1/thumbnails=http://127.0.0.1:9382',
    ].join(',');
    expect(resolveRagBaseUrl('/api/v1/auth/login')).toBe(
      'http://127.0.0.1:9382',
    );
    expect(resolveRagBaseUrl('/api/v1/auth/login/channels')).toBe(
      'http://127.0.0.1:9382',
    );
    expect(resolveRagBaseUrl('/api/v1/auth/oauth/wust-sso/callback')).toBe(
      'http://127.0.0.1:9382',
    );
    expect(resolveRagBaseUrl('/api/v1/searchbots/ask')).toBe(
      'http://127.0.0.1:9382',
    );
    expect(resolveRagBaseUrl('/api/v1/tasks/t1/cancel')).toBe(
      'http://127.0.0.1:9382',
    );
    expect(resolveRagBaseUrl('/api/v1/thumbnails')).toBe(
      'http://127.0.0.1:9382',
    );
    expect(resolveRagBaseUrl('/api/v1/mcp/servers')).toBe(
      'http://127.0.0.1:9381',
    );
    expect(resolveRagBaseUrl('/api/v1/searches/s1/completions')).toBe(
      'http://127.0.0.1:9381',
    );
  });

  it('段边界：/api/v1/authenticate 不命中 /api/v1/auth 前缀', () => {
    process.env.INTELLECT_RAG_URL = 'http://python:9380';
    process.env.RAG_GO_RULES = '/api/v1/auth=http://127.0.0.1:9382';
    expect(resolveRagBaseUrl('/api/v1/authenticate')).toBe(
      'http://python:9380',
    );
  });

  it('未配置 RULES 时回落 INTELLECT_RAG_URL（旧行为）', () => {
    process.env.INTELLECT_RAG_URL = 'http://python:9380';
    expect(resolveRagBaseUrl('/api/v1/auth/login')).toBe('http://python:9380');
  });
});

import { describe, expect, it } from 'vitest';
import { loadKgConfig } from './kg-config';

describe('loadKgConfig', () => {
  it('缺少 ONTOWEB_KG_BASE_URL 时结构化失败', () => {
    const result = loadKgConfig({});
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBe('KG_PROXY_MISCONFIGURED');
      expect(result.statusCode).toBe(503);
      expect(result.message).toContain('ONTOWEB_KG_BASE_URL');
    }
  });

  it('空白值视为缺失', () => {
    expect(loadKgConfig({ ONTOWEB_KG_BASE_URL: '   ' }).ok).toBe(false);
  });

  it('非法 URL 失败', () => {
    expect(loadKgConfig({ ONTOWEB_KG_BASE_URL: 'not-a-url' }).ok).toBe(false);
  });

  it('非 http(s) 协议失败', () => {
    const result = loadKgConfig({ ONTOWEB_KG_BASE_URL: 'ftp://ontoweb.test' });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message).toContain('http(s)');
    }
  });

  it('URL 内嵌凭据失败（防日志泄露）', () => {
    expect(
      loadKgConfig({ ONTOWEB_KG_BASE_URL: 'http://user:pass@ontoweb.test' }).ok,
    ).toBe(false);
  });

  it('含查询串或片段失败（防代理拼接污染）', () => {
    expect(
      loadKgConfig({ ONTOWEB_KG_BASE_URL: 'http://ontoweb.test?a=1' }).ok,
    ).toBe(false);
    expect(
      loadKgConfig({ ONTOWEB_KG_BASE_URL: 'http://ontoweb.test#frag' }).ok,
    ).toBe(false);
  });

  it('允许路径前缀并去除末尾斜杠', () => {
    const result = loadKgConfig({
      ONTOWEB_KG_BASE_URL: 'http://ontoweb.test/ontoweb/',
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.config.baseUrl).toBe('http://ontoweb.test/ontoweb');
    }
  });

  it('合法地址通过并去除末尾斜杠', () => {
    const result = loadKgConfig({
      ONTOWEB_KG_BASE_URL: ' http://ontoweb.test:8089/// ',
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.config.baseUrl).toBe('http://ontoweb.test:8089');
    }
  });
});

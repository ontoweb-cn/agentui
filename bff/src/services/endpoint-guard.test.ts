/**
 * endpoint-guard 单测（渗透整改 4.4.19/4.4.29/4.4.20）。
 * 覆盖：私网/回环/元数据拒绝、白名单命中/拒绝、协议校验、DNS 解析到私网拒绝。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  __clearEndpointGuardCache,
  checkEndpointAllowed,
  endpointRejectReason,
} from './endpoint-guard';

describe('endpoint-guard', () => {
  beforeEach(() => {
    delete process.env.BFF_ENDPOINT_ALLOWED_HOSTS;
    __clearEndpointGuardCache();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    delete process.env.BFF_ENDPOINT_ALLOWED_HOSTS;
    __clearEndpointGuardCache();
  });

  it('未配置白名单：拒绝私网/回环/链路本地/元数据地址', async () => {
    for (const url of [
      'http://10.255.255.1:81/',
      'http://127.0.0.1:9091',
      'http://localhost:9091',
      'http://192.168.1.10:9380',
      'http://172.16.0.5:9380',
      'http://169.254.169.254/latest/meta-data',
      'http://[::1]:9091',
    ]) {
      const r = await checkEndpointAllowed(url);
      expect(r.ok, url).toBe(false);
    }
  });

  it('IPv6 规范化/内嵌 IPv4 变体同样拒绝（::ffff:7f00:1 / fc01::1 / fe90::1 / ::）', async () => {
    for (const url of [
      'http://[::ffff:127.0.0.1]/',
      'http://[::ffff:7f00:1]/',
      'http://[::ffff:169.254.169.254]/',
      'http://[::ffff:a9fe:a9fe]/',
      'http://[fc01::1]/',
      'http://[fe90::1]/',
      'http://[::]/',
      'http://[::1]/',
    ]) {
      const r = await checkEndpointAllowed(url);
      expect(r.ok, url).toBe(false);
    }
    // 公网 IPv6 仍放行（未配置白名单时）
    expect(
      (await checkEndpointAllowed('http://[2606:4700:4700::1111]/')).ok,
    ).toBe(true);
  });

  it('永远拒绝云元数据主机名（即使配置了白名单）', async () => {
    vi.stubEnv(
      'BFF_ENDPOINT_ALLOWED_HOSTS',
      'metadata.google.internal,169.254.169.254',
    );
    const r = await checkEndpointAllowed(
      'http://metadata.google.internal/computeMetadata',
    );
    expect(r.ok).toBe(false);
  });

  it('未配置白名单：公网 IP 字面量放行、非 http(s) 拒绝、非法 URL 拒绝', async () => {
    expect((await checkEndpointAllowed('http://8.8.8.8:9380')).ok).toBe(true);
    expect((await checkEndpointAllowed('ftp://8.8.8.8/')).ok).toBe(false);
    expect((await checkEndpointAllowed('not a url')).ok).toBe(false);
  });

  it('配置白名单：命中放行（含端口形态），未命中拒绝', async () => {
    vi.stubEnv(
      'BFF_ENDPOINT_ALLOWED_HOSTS',
      'ai.wust.edu.cn,intellect-rag.intellect.svc.cluster.local,allowed.test:9443',
    );
    expect(
      (await checkEndpointAllowed('https://ai.wust.edu.cn/intellect-gateway'))
        .ok,
    ).toBe(true);
    expect(
      (
        await checkEndpointAllowed(
          'http://intellect-rag.intellect.svc.cluster.local/intellect-kb',
        )
      ).ok,
    ).toBe(true);
    expect((await checkEndpointAllowed('http://allowed.test:9443')).ok).toBe(
      true,
    );
    // 白名单设置后，公网任意主机也被拒绝（域名白名单）
    expect(
      (await checkEndpointAllowed('http://attacker.example.com/')).ok,
    ).toBe(false);
    expect(await endpointRejectReason('http://10.255.255.1:81/')).toContain(
      'BFF_ENDPOINT_ALLOWED_HOSTS',
    );
  });

  it('isPrivateIP 覆盖 IPv4/IPv6 私网与映射地址', async () => {
    const { isPrivateIP } = await import('./endpoint-guard');
    expect(isPrivateIP('127.0.0.1')).toBe(true);
    expect(isPrivateIP('10.0.0.1')).toBe(true);
    expect(isPrivateIP('172.31.255.255')).toBe(true);
    expect(isPrivateIP('192.168.0.1')).toBe(true);
    expect(isPrivateIP('169.254.169.254')).toBe(true);
    expect(isPrivateIP('::1')).toBe(true);
    expect(isPrivateIP('fe80::1')).toBe(true);
    expect(isPrivateIP('::ffff:10.0.0.1')).toBe(true);
    expect(isPrivateIP('8.8.8.8')).toBe(false);
    expect(isPrivateIP('172.32.0.1')).toBe(false);
  });
});

/**
 * SEC-CSI-02: 企业版 /agents/* 成员身份 fail-closed 守卫测试。
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthMode } from '../types/tenant';

const mockResolveMemberInfo = vi.fn();
vi.mock('../services/member-id-resolver', () => ({
  resolveMemberInfoFromContext: (...args: unknown[]) =>
    mockResolveMemberInfo(...args),
}));

import { requireEnterpriseMemberIdentity } from './require-enterprise-member';

interface MockContext {
  req: { header: (name: string) => string | undefined };
  get: (key: string) => unknown;
  json: (body: unknown, status?: number) => { body: unknown; status: number };
}

function createCtx(options: {
  session?: { token?: string; authMode?: AuthMode; backendId?: string };
  tenant?: unknown;
  backendEnterprise?: boolean;
}): MockContext {
  const session = options.session;
  const tenant = options.tenant;
  return {
    req: {
      header: (name: string) => {
        if (name === 'X-Backend-Id') return 'tenant-1';
        return undefined;
      },
    },
    get: (key: string) => {
      if (key === 'authSession') return session;
      if (key === 'backendStore') {
        return {
          getBackend: (id: string) => (id === 'tenant-1' ? tenant : undefined),
        };
      }
      if (key === 'harnessStore') {
        return {
          get: (id: string) =>
            id === 'backend-1'
              ? {
                  id,
                  type: options.backendEnterprise
                    ? 'intellect-enterprise'
                    : 'intellect-rag',
                }
              : undefined,
        };
      }
      return undefined;
    },
    json: (body, status) => ({ body, status: status ?? 200 }),
  };
}

describe('requireEnterpriseMemberIdentity', () => {
  beforeEach(() => {
    mockResolveMemberInfo.mockReset();
  });

  it('社区/非企业后端 → 直接放行,不做 member 解析', async () => {
    const ctx = createCtx({
      tenant: { id: 'tenant-1', intellectBackendId: 'backend-1' },
      backendEnterprise: false,
      session: {
        token: 't',
        authMode: 'intellect-community',
        backendId: 'tenant-1',
      },
    });
    const next = vi.fn();
    await requireEnterpriseMemberIdentity(ctx as never, next);
    expect(next).toHaveBeenCalledTimes(1);
    expect(mockResolveMemberInfo).not.toHaveBeenCalled();
  });

  it('企业版无 AuthSession(token 缺失) → 401 fail-closed', async () => {
    const ctx = createCtx({
      tenant: { id: 'tenant-1', intellectBackendId: 'backend-1' },
      backendEnterprise: true,
    });
    const next = vi.fn();
    const res = await requireEnterpriseMemberIdentity(ctx as never, next);
    expect(next).not.toHaveBeenCalled();
    expect((res as { status: number }).status).toBe(401);
  });

  it('企业版 member 解析失败/返回空 → 503 fail-closed(不降级 profile 无身份)', async () => {
    mockResolveMemberInfo.mockResolvedValueOnce(undefined);
    const ctx = createCtx({
      tenant: { id: 'tenant-1', intellectBackendId: 'backend-1' },
      backendEnterprise: true,
      session: {
        token: 'imt_valid',
        authMode: 'intellect-enterprise',
        backendId: 'tenant-1',
      },
    });
    const next = vi.fn();
    const res = await requireEnterpriseMemberIdentity(ctx as never, next);
    expect(next).not.toHaveBeenCalled();
    expect((res as { status: number }).status).toBe(503);
  });

  it('企业版解析成功 → 放行', async () => {
    mockResolveMemberInfo.mockResolvedValueOnce({
      memberId: 'mem_alice',
      role: 'member',
    });
    const ctx = createCtx({
      tenant: { id: 'tenant-1', intellectBackendId: 'backend-1' },
      backendEnterprise: true,
      session: {
        token: 'imt_valid',
        authMode: 'intellect-enterprise',
        backendId: 'tenant-1',
      },
    });
    const next = vi.fn();
    await requireEnterpriseMemberIdentity(ctx as never, next);
    expect(next).toHaveBeenCalledTimes(1);
    expect(mockResolveMemberInfo).toHaveBeenCalledTimes(1);
  });

  it('authSession 未注入但租户主后端为企业版 → 按企业版 fail-closed(401)', async () => {
    const ctx = createCtx({
      tenant: { id: 'tenant-1', intellectBackendId: 'backend-1' },
      backendEnterprise: true,
    });
    const next = vi.fn();
    const res = await requireEnterpriseMemberIdentity(ctx as never, next);
    expect(next).not.toHaveBeenCalled();
    expect((res as { status: number }).status).toBe(401);
  });
});

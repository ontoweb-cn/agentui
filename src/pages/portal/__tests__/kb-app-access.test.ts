import { describe, expect, it } from '@jest/globals';

import {
  KB_APP_OPS_READ,
  KB_APP_PLATFORM_ADMIN,
  kbAppAdminAccess,
} from '../kb-app-access';

describe('kbAppAdminAccess（U18-b 权限点判定）', () => {
  it('platform-admin（uid 前缀形式）→ 读写全量', () => {
    expect(kbAppAdminAccess([KB_APP_PLATFORM_ADMIN])).toEqual({
      admin: true,
      read: true,
    });
  });

  it('ops-read → 只读', () => {
    expect(kbAppAdminAccess([KB_APP_OPS_READ])).toEqual({
      admin: false,
      read: true,
    });
  });

  it('* → 视为 platform-admin', () => {
    expect(kbAppAdminAccess(['*'])).toEqual({ admin: true, read: true });
  });

  it('裸权限码兼容（platform-admin / ops-read）', () => {
    expect(kbAppAdminAccess(['platform-admin']).admin).toBe(true);
    expect(kbAppAdminAccess(['ops-read'])).toEqual({
      admin: false,
      read: true,
    });
  });

  it('其它权限点/空值 → 无运维权限', () => {
    for (const perms of [
      [],
      undefined,
      null,
      ['sync:write', 'role:admin'],
      ['app/ai-devops:admin'],
    ]) {
      expect(kbAppAdminAccess(perms)).toEqual({ admin: false, read: false });
    }
  });
});

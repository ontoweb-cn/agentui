import {
  buildModelCenterPermissions,
  canAccessModelCenterModule,
  resolveModelCenterRole,
} from '../permissions';

describe('模型中心前端权限矩阵', () => {
  it.each([
    ['owner', 'admin'],
    ['ADMIN', 'admin'],
    ['administrator', 'admin'],
    ['member', 'member'],
    ['user', 'member'],
    ['viewer', 'viewer'],
    ['readonly', 'viewer'],
    ['unknown-role', 'viewer'],
    [undefined, 'viewer'],
  ])('角色 %p 归一化为 %p', (role, expected) => {
    expect(resolveModelCenterRole({ role })).toBe(expected);
  });

  it('超级用户始终视为管理员', () => {
    expect(resolveModelCenterRole({ role: 'viewer', isSuperuser: true })).toBe(
      'admin',
    );
  });

  it('管理员拥有全部模型中心能力', () => {
    const permissions = buildModelCenterPermissions('admin');
    expect(permissions.canAccessManagement).toBe(true);
    expect(permissions.canManageModels).toBe(true);
    expect(permissions.canConfigureProviders).toBe(true);
    expect(permissions.canCreateJobs).toBe(true);
    expect(
      [
        'overview',
        'models',
        'myModels',
        'management',
        'service',
        'deployments',
        'routes',
        'providers',
        'inferenceBackends',
        'cacheServices',
        'evaluation',
      ].every((key) => canAccessModelCenterModule(key as never, permissions)),
    ).toBe(true);
  });

  it('普通成员继承原管理员权限并可进入模型管理', () => {
    const permissions = buildModelCenterPermissions('member');
    expect(permissions.canAccessMyModels).toBe(true);
    expect(permissions.canAccessFineTuning).toBe(true);
    expect(permissions.canAccessEvaluation).toBe(true);
    expect(permissions.canAccessManagement).toBe(true);
    expect(permissions.canManageModels).toBe(true);
    expect(permissions.canConfigureProviders).toBe(true);
    expect(permissions.canCreateJobs).toBe(true);
    expect(permissions.canOperateJobs).toBe(true);
    expect(permissions.canManageCatalog).toBe(true);
  });

  it('只读用户可查看但无模型管理与任务创建/操作权限', () => {
    const permissions = buildModelCenterPermissions('viewer');
    expect(permissions.canAccessMyModels).toBe(true);
    expect(permissions.canAccessFineTuning).toBe(true);
    expect(permissions.canAccessEvaluation).toBe(true);
    expect(permissions.canAccessManagement).toBe(false);
    expect(permissions.canManageModels).toBe(false);
    expect(permissions.canConfigureProviders).toBe(false);
    expect(permissions.canCreateJobs).toBe(false);
    expect(permissions.canOperateJobs).toBe(false);
    expect(permissions.canUsePlayground).toBe(true);
  });

  it('普通成员与管理员拥有相同的模型中心能力', () => {
    expect({ ...buildModelCenterPermissions('member'), role: 'admin' }).toEqual(
      buildModelCenterPermissions('admin'),
    );
  });
});

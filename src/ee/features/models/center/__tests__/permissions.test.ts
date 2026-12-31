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

  it('普通成员只能浏览和体验，不具备模型管理、Provider 与任务操作权限', () => {
    const permissions = buildModelCenterPermissions('member');
    expect(permissions.canAccessMyModels).toBe(true);
    expect(permissions.canAccessFineTuning).toBe(true);
    expect(permissions.canAccessEvaluation).toBe(true);
    expect(permissions.canAccessManagement).toBe(false);
    expect(permissions.canManageModels).toBe(false);
    expect(permissions.canConfigureProviders).toBe(false);
    expect(permissions.canOperateJobs).toBe(false);
    expect(permissions.canManageCatalog).toBe(false);
    expect(permissions.canUsePlayground).toBe(true);
  });

  it('只读用户可查看模型与任务，但不可使用模型体验或进入模型管理', () => {
    const permissions = buildModelCenterPermissions('viewer');
    expect(permissions.canAccessMyModels).toBe(true);
    expect(permissions.canAccessFineTuning).toBe(true);
    expect(permissions.canAccessEvaluation).toBe(true);
    expect(permissions.canAccessManagement).toBe(false);
    expect(permissions.canManageModels).toBe(false);
    expect(permissions.canConfigureProviders).toBe(false);
    expect(permissions.canOperateJobs).toBe(false);
    expect(permissions.canManageCatalog).toBe(false);
    expect(permissions.canUsePlayground).toBe(false);
  });

  it('普通成员与只读用户不能获得管理员能力', () => {
    const admin = buildModelCenterPermissions('admin');
    expect({
      ...buildModelCenterPermissions('member'),
      role: 'admin',
    }).not.toEqual(admin);
    expect({
      ...buildModelCenterPermissions('viewer'),
      role: 'admin',
    }).not.toEqual(admin);
  });
});

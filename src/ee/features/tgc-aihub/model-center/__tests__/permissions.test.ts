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
      ['myModels', 'fineTuning', 'management', 'evaluation'].every((key) =>
        canAccessModelCenterModule(key as never, permissions),
      ),
    ).toBe(true);
  });

  it('普通成员可使用与创建任务，但不能进入模型管理', () => {
    const permissions = buildModelCenterPermissions('member');
    expect(permissions.canAccessMyModels).toBe(true);
    expect(permissions.canAccessFineTuning).toBe(true);
    expect(permissions.canAccessEvaluation).toBe(true);
    expect(permissions.canAccessManagement).toBe(false);
    expect(permissions.canManageModels).toBe(false);
    expect(permissions.canCreateJobs).toBe(true);
  });

  it('只读用户只能进入我的模型且不能管理模型', () => {
    const permissions = buildModelCenterPermissions('viewer');
    expect(permissions.canAccessMyModels).toBe(true);
    expect(permissions.canAccessFineTuning).toBe(false);
    expect(permissions.canAccessEvaluation).toBe(false);
    expect(permissions.canAccessManagement).toBe(false);
    expect(permissions.canManageModels).toBe(false);
    expect(permissions.canConfigureProviders).toBe(false);
  });
});

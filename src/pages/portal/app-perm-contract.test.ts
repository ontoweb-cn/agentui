import type {
  AppContract,
  AppContractPermission,
  AppPermission,
} from '@/services/uid/api';
import {
  contractCandidates,
  formFromContract,
  pairKey,
  registeredStatuses,
  validatePermForm,
  type PermForm,
} from './app-perm-contract';

const contractRow = (
  overrides: Partial<AppContractPermission> = {},
): AppContractPermission => ({
  perm_code: 'project-dev',
  display_name: '项目开发',
  kind: 'project',
  assignable: true,
  owner_only: false,
  sort: 10,
  description: '项目内开发',
  ...overrides,
});

const registeredRow = (
  overrides: Partial<AppPermission> = {},
): AppPermission => ({
  id: 1,
  app_code: 'ai-devops-service',
  perm_code: 'project-dev',
  display_name: '项目开发',
  kind: 'project',
  assignable: true,
  owner_only: false,
  status: 'active',
  sort: 42,
  ...overrides,
});

const form = (overrides: Partial<PermForm> = {}): PermForm => ({
  perm_code: '',
  display_name: '项目开发',
  kind: 'project',
  assignable: true,
  owner_only: false,
  sort: 0,
  description: '',
  ...overrides,
});

describe('contractCandidates', () => {
  it('按 (perm_code, kind) 去重并保持契约顺序，同码跨档位各算一项', () => {
    const contract: AppContract = {
      app_code: 'ai-devops-service',
      seeds: [],
      permissions: [
        contractRow(),
        contractRow({
          perm_code: 'admin',
          kind: 'platform',
          display_name: '平台管理',
        }),
        contractRow({ display_name: '重复行' }),
        contractRow({ kind: 'team', display_name: '团队开发' }),
      ],
    };
    expect(
      contractCandidates(contract).map((row) =>
        pairKey(row.perm_code, row.kind),
      ),
    ).toEqual(['project-dev/project', 'admin/platform', 'project-dev/team']);
  });

  it('没有契约时没有候选', () => {
    expect(contractCandidates(undefined)).toEqual([]);
    expect(
      contractCandidates({ app_code: 'x', seeds: [], permissions: [] }),
    ).toEqual([]);
  });
});

describe('registeredStatuses', () => {
  it('以 perm_code/kind 为键记录目录行状态', () => {
    const statuses = registeredStatuses([
      registeredRow(),
      registeredRow({ id: 2, kind: 'team', status: 'revoked' }),
    ]);
    expect(statuses.get('project-dev/project')).toBe('active');
    expect(statuses.get('project-dev/team')).toBe('revoked');
    expect(statuses.has('admin/platform')).toBe(false);
  });
});

describe('formFromContract', () => {
  it('带出契约行的名称、档位、负责人限定与说明', () => {
    expect(formFromContract(contractRow({ owner_only: true }), [])).toEqual({
      perm_code: 'project-dev',
      display_name: '项目开发',
      kind: 'project',
      assignable: true,
      owner_only: true,
      sort: 10,
      description: '项目内开发',
    });
  });

  it('平台档恒不可直授', () => {
    const picked = formFromContract(
      contractRow({ kind: 'platform', assignable: true }),
      [],
    );
    expect(picked.kind).toBe('platform');
    expect(picked.assignable).toBe(false);
  });

  it('已登记行保留目录里的 sort，避免整行覆盖时静默重置排序', () => {
    expect(formFromContract(contractRow(), [registeredRow()]).sort).toBe(42);
    // 另一档位的同码行不算已登记
    expect(
      formFromContract(contractRow(), [registeredRow({ kind: 'team' })]).sort,
    ).toBe(10);
  });
});

describe('validatePermForm', () => {
  const candidates = [
    contractRow(),
    contractRow({ perm_code: 'admin', kind: 'platform' }),
  ];

  it('有契约候选：选中候选即通过', () => {
    expect(
      validatePermForm(form({ perm_code: 'project-dev' }), {
        candidates,
        contractFailed: false,
      }),
    ).toBe('');
  });

  it('有契约候选：选回占位项或契约外的编码被拒绝', () => {
    expect(
      validatePermForm(form(), { candidates, contractFailed: false }),
    ).toBe('portal.appDetail.perms.selectCode');
    expect(
      validatePermForm(form({ perm_code: 'not-in-contract' }), {
        candidates,
        contractFailed: false,
      }),
    ).toBe('portal.appDetail.perms.selectCode');
    // 编码对得上、档位对不上同样不算选中
    expect(
      validatePermForm(form({ perm_code: 'project-dev', kind: 'team' }), {
        candidates,
        contractFailed: false,
      }),
    ).toBe('portal.appDetail.perms.selectCode');
  });

  it('契约加载失败：不退回手填，提示刷新重试', () => {
    expect(
      validatePermForm(form({ perm_code: 'project-dev' }), {
        candidates: [],
        contractFailed: true,
      }),
    ).toBe('portal.appDetail.perms.contractLoadRetry');
  });

  it('未登记契约：按格式校验手填编码', () => {
    const manual = { candidates: [], contractFailed: false };
    expect(validatePermForm(form({ perm_code: 'project-dev' }), manual)).toBe(
      '',
    );
    expect(validatePermForm(form({ perm_code: ' Project-Dev ' }), manual)).toBe(
      'portal.apps.appCodeInvalid',
    );
    expect(validatePermForm(form({ perm_code: 'x' }), manual)).toBe(
      'portal.apps.appCodeInvalid',
    );
  });

  it('显示名称必填', () => {
    expect(
      validatePermForm(form({ perm_code: 'project-dev', display_name: '  ' }), {
        candidates,
        contractFailed: false,
      }),
    ).toBe('portal.apps.displayNameRequired');
  });
});

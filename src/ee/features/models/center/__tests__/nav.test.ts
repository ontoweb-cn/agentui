import { Routes } from '@/constants/routes';

import {
  MODEL_CENTER_NAV,
  filterModelCenterNav,
  findModelCenterActiveTrail,
  flattenModelCenterNav,
} from '../nav';
import {
  buildModelCenterPermissions,
  canAccessModelCenterModule,
} from '../permissions';

describe('模型中心三级导航', () => {
  it('概览、模型、资源是一级同级节点，模型微调不在模型中心菜单内', () => {
    expect(MODEL_CENTER_NAV.map((item) => item.key)).toEqual([
      'overview',
      'models',
      'resources',
    ]);
    expect(MODEL_CENTER_NAV[0].path).toBe(Routes.ModelsOverview);
    expect(MODEL_CENTER_NAV[1].path).toBe(Routes.ModelsMyModels);
    expect(MODEL_CENTER_NAV[2].path).toBe(Routes.ModelsResources);
    expect(
      flattenModelCenterNav(MODEL_CENTER_NAV).some(
        (item) => String(item.key) === 'fineTuning',
      ),
    ).toBe(false);
  });

  it('模型节点下包含我的模型、模型管理、模型评估与任务中心', () => {
    expect(MODEL_CENTER_NAV[1].children?.map((item) => item.key)).toEqual([
      'myModels',
      'management',
      'evaluation',
      'tasks',
    ]);
  });

  it('模型管理展开六个三级路由', () => {
    const management = MODEL_CENTER_NAV[1].children?.[1];
    expect(management?.children?.map((item) => item.key)).toEqual([
      'service',
      'deployments',
      'routes',
      'providers',
      'inferenceBackends',
      'cacheServices',
    ]);
    expect(management?.children?.map((item) => item.path)).toEqual([
      Routes.ModelsManagementService,
      Routes.ModelsManagementDeployments,
      Routes.ModelsManagementRoutes,
      Routes.ModelsManagementProviders,
      Routes.ModelsManagementInferenceBackends,
      Routes.ModelsManagementCacheServices,
    ]);
  });

  it('深层路径返回父级到当前页面的完整选中链', () => {
    const trail = findModelCenterActiveTrail(
      MODEL_CENTER_NAV,
      Routes.ModelsManagementRoutes,
    );
    expect(trail.map((item) => item.key)).toEqual([
      'models',
      'management',
      'routes',
    ]);
  });

  it('我的模型父入口与二级我的模型同时保持上下文', () => {
    const trail = findModelCenterActiveTrail(
      MODEL_CENTER_NAV,
      Routes.ModelsMyModels,
    );
    expect(trail.map((item) => item.key)).toEqual(['models', 'myModels']);
  });

  it('查看者保留概览、我的模型和评估，隐藏模型管理', () => {
    const permissions = buildModelCenterPermissions('viewer');
    const visible = filterModelCenterNav(MODEL_CENTER_NAV, (key) =>
      canAccessModelCenterModule(key, permissions),
    );
    expect(visible[1].children?.map((item) => item.key)).toEqual([
      'myModels',
      'evaluation',
      'tasks',
    ]);
  });

  it('所有可点击节点路径都位于 /models 下', () => {
    for (const item of flattenModelCenterNav(MODEL_CENTER_NAV)) {
      if (!item.path) continue;
      expect(item.path.startsWith(`${Routes.Models}/`)).toBe(true);
    }
  });
});

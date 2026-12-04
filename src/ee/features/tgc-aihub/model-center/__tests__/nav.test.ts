import { Routes } from '@/constants/routes';

import { MODEL_CENTER_NAV } from '../nav';

describe('模型中心导航', () => {
  it('固定包含四个模块且路径唯一', () => {
    expect(MODEL_CENTER_NAV.map((item) => item.key)).toEqual([
      'myModels',
      'fineTuning',
      'management',
      'evaluation',
    ]);

    const paths = MODEL_CENTER_NAV.map((item) => item.path);
    expect(paths).toEqual([
      Routes.AihubModelsMyModels,
      Routes.AihubModelsFineTuning,
      Routes.AihubModelsManagement,
      Routes.AihubModelsEvaluation,
    ]);
    expect(new Set(paths).size).toBe(paths.length);
  });

  it('四个模块都位于 /aihub/models 下', () => {
    for (const item of MODEL_CENTER_NAV) {
      expect(item.path.startsWith(`${Routes.AihubModelsCenter}/`)).toBe(true);
    }
  });
});

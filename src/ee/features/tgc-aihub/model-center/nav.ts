import { Routes } from '@/constants/routes';

export type ModelCenterNavKey =
  | 'myModels'
  | 'fineTuning'
  | 'management'
  | 'evaluation';

export interface ModelCenterNavItem {
  key: ModelCenterNavKey;
  path: string;
  labelKey: string;
  descriptionKey: string;
  testId: string;
}

export const MODEL_CENTER_NAV: ModelCenterNavItem[] = [
  {
    key: 'myModels',
    path: Routes.AihubModelsMyModels,
    labelKey: 'tgcAihub.modelCenter.nav.myModels',
    descriptionKey: 'tgcAihub.modelCenter.nav.myModelsDesc',
    testId: 'model-center-nav-my-models',
  },
  {
    key: 'fineTuning',
    path: Routes.AihubModelsFineTuning,
    labelKey: 'tgcAihub.modelCenter.nav.fineTuning',
    descriptionKey: 'tgcAihub.modelCenter.nav.fineTuningDesc',
    testId: 'model-center-nav-fine-tuning',
  },
  {
    key: 'management',
    path: Routes.AihubModelsManagement,
    labelKey: 'tgcAihub.modelCenter.nav.management',
    descriptionKey: 'tgcAihub.modelCenter.nav.managementDesc',
    testId: 'model-center-nav-management',
  },
  {
    key: 'evaluation',
    path: Routes.AihubModelsEvaluation,
    labelKey: 'tgcAihub.modelCenter.nav.evaluation',
    descriptionKey: 'tgcAihub.modelCenter.nav.evaluationDesc',
    testId: 'model-center-nav-evaluation',
  },
];

// 任务中心模块清单（i18n-only）。
//
// 页面由 data/manifest 挂载（/models 等路由下的任务中心页），本模块不注册任何
// 路由/导航——唯一职责是承载 tasks 页面的词条（models.tasks.*，2026-12-10 自
// models/locales 迁入）。经 _registry 的 i18n.lazy 深合并进 translation。
// ⚠️ routes 必须为空数组：本模块在 ee/features/ glob 下会被 _registry 自动挂载，
//    任何路由都会与 data/manifest 的挂载点重复。

import type { ModuleDefinition } from '@/features/_types';

const definition: ModuleDefinition = {
  name: 'tasks',
  order: 61,
  enabled: () => true,
  routes: [],
  i18n: {
    namespaces: ['models.tasks'],
    lazy: {
      zh: () => import('./locales/zh'),
      en: () => import('./locales/en'),
    },
  },
};

export default definition;

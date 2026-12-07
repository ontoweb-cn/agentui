import appEn from '@/ee/features/applications/locales/en';
import appZh from '@/ee/features/applications/locales/zh';
import aihubPortalEn from '@/ee/features/tgc-aihub/locales/en';
import aihubPortalZh from '@/ee/features/tgc-aihub/locales/zh';
import {
  AIHUB_CENTERS,
  visibleCenterEntries,
} from '@/ee/features/tgc-aihub/nav';
import mainEn from '@/locales/en';
import mainZh from '@/locales/zh';
import { collectApps, enabledModules } from './_registry';

// 菜单定义(2026-12-07 起顶栏恢复为 collectNav 原生导航;五中心仅保留给
// /aihub 中心页的二级菜单与入口卡片,需求《3.9软件开发(AI中台)》):
// 开发中心→应用中心→组件中心→知识中心→模型中心。
// 顶栏导航的真源是各 feature manifest 的 nav[]；本文件锁的是五中心定义
// (src/ee/features/tgc-aihub/nav.ts)的顺序与 pathMap 高亮映射——该文件目前
// 只服务 /aihub 中心页，属过渡态遗留，见其文件头注释。
//
// cognitive-wargame 已迁出为运行时插件(cognitive-wargame 仓库 web/agentui,
// 经 BFF /plugins 元数据 + src/plugins 装载,见 docs/cognitive-wargame-plugin-migration-design.md):
// 编译期不再有 wargame 模块,应用卡片与路由由运行时 registry 注入,
// 其词条/断言随插件仓库测试维护。
describe('feature registry:顶部导航与应用插件', () => {
  it('五中心定义顺序符合 AI 中台菜单需求', () => {
    expect(AIHUB_CENTERS.map((c) => c.path)).toEqual([
      '/aihub/dev',
      '/aihub/apps',
      '/aihub/components',
      '/knowledge',
      '/data',
      '/aihub/models',
    ]);
  });

  it('组件中心 pathMap 须先于知识中心匹配(/files/skills 不被 /files 抢走高亮)', () => {
    const keys = AIHUB_CENTERS.map((c) => c.key);
    expect(keys.indexOf('components')).toBeLessThan(keys.indexOf('knowledge'));
  });

  it('模型中心 pathMap 覆盖新增 /models 服务入口', () => {
    const models = AIHUB_CENTERS.find((center) => center.key === 'models');
    expect(models?.pathMap).toContain('/models');
  });

  // D30-A：门户应用纳管以 path 型入口挂应用中心，能力开关门控（非角色门控）。
  describe('应用中心「应用纳管（IdP）」入口', () => {
    const appsCenter = AIHUB_CENTERS.find((c) => c.key === 'apps');
    const idpEntry = appsCenter?.entries.find((e) => e.key === 'idpApps');

    it('入口存在且指向门户应用管理页，并按 intellect-uid 能力门控', () => {
      expect(idpEntry).toBeDefined();
      expect(idpEntry?.path).toBe('/portal/apps');
      expect(idpEntry?.route).toBeUndefined();
      expect(idpEntry?.feature).toBe('intellect-uid');
    });

    it('落点纳入应用中心 pathMap，进入后顶栏保持应用中心高亮', () => {
      expect(appsCenter?.pathMap).toContain('/portal/apps');
    });

    it('应用纳管与既有「应用管理」分列（同名不同义）', () => {
      const keys = appsCenter?.entries.map((e) => e.key) ?? [];
      expect(keys).toContain('appManagement');
      expect(keys).toContain('idpApps');
      expect(keys.indexOf('appManagement')).not.toBe(keys.indexOf('idpApps'));
    });

    it('开发中心含任务中心入口且指向门户内 /aihub/dev/tasks（D12/B6c）', () => {
      const dev = AIHUB_CENTERS.find((c) => c.key === 'dev');
      const entry = dev?.entries.find((e) => e.key === 'tasks');
      expect(entry).toBeDefined();
      expect(entry?.route).toBe('tasks');
      expect(entry?.path).toBeUndefined();
    });

    it('数据入口是独立中心，并按 aidevops feature 门控', () => {
      const data = AIHUB_CENTERS.find((c) => c.key === 'data');
      expect(data?.path).toBe('/data');
      expect(data?.feature).toBe('aidevops');
    });

    it('visibleCenterEntries：能力未开启/缺失时隐藏，开启时展示', () => {
      const entries = appsCenter?.entries ?? [];
      const shown = visibleCenterEntries(entries, { 'intellect-uid': true });
      const hidden = visibleCenterEntries(entries, { 'intellect-uid': false });
      const missing = visibleCenterEntries(entries, undefined);
      expect(shown.map((e) => e.key)).toContain('idpApps');
      expect(hidden.map((e) => e.key)).not.toContain('idpApps');
      expect(missing.map((e) => e.key)).not.toContain('idpApps');
      // 未声明 feature 的入口不受影响
      expect(hidden.map((e) => e.key)).toContain('appManagement');
    });
  });

  it('聊天/智能体/知识库/文件管理/搜索已并入 hub,不再占用顶部导航', () => {
    for (const name of ['chats', 'agents', 'datasets', 'files', 'searches']) {
      const mod = enabledModules.find((m) => m.name === name);
      expect(mod).toBeDefined();
      expect(mod?.nav ?? []).toHaveLength(0);
    }
  });

  it('cognitive-wargame 已迁出为运行时插件,编译期不再注册', () => {
    expect(
      enabledModules.find((m) => m.name === 'cognitive-wargame'),
    ).toBeUndefined();
    expect(
      enabledModules.find((m) => m.name.startsWith('plugin:')),
    ).toBeUndefined();
  });

  it('编译期应用列表为空,wargame 卡片由运行时插件注入', () => {
    // 单测环境不执行 initRuntimePlugins bootstrap,collectApps 应为空;
    // 运行时注入路径由 src/plugins/__tests__ 覆盖。
    expect(collectApps()).toEqual([]);
  });

  // 防止重命名 i18n key 导致页面显示裸 key(如 header.applications)
  describe('导航与页面引用的 i18n key 存在', () => {
    it('header.applications 在主词条 zh/en 中存在', () => {
      // 主词条默认导出包裹在 translation 命名空间下
      expect(mainZh.translation.header.applications).toBeTruthy();
      expect(mainEn.translation.header.applications).toBeTruthy();
    });

    it('header.tasks(任务导航项)在主词条 zh/en 中存在', () => {
      expect(mainZh.translation.header.tasks).toBeTruthy();
      expect(mainEn.translation.header.tasks).toBeTruthy();
    });

    it('header.knowledge(知识导航项)在主词条 zh/en 中存在', () => {
      expect(mainZh.translation.header.knowledge).toBeTruthy();
      expect(mainEn.translation.header.knowledge).toBeTruthy();
    });

    it('header.resources(AIHub「资源」导航项)在主词条 zh/en 中存在', () => {
      expect(mainZh.translation.header.resources).toBeTruthy();
      expect(mainEn.translation.header.resources).toBeTruthy();
    });

    it('header.models(新增「模型」一级菜单)在主词条 zh/en 中存在', () => {
      expect(mainZh.translation.header.models).toBe('模型');
      expect(mainEn.translation.header.models).toBe('Models');
    });

    it('中心导航标签在主词条 zh/en 中存在', () => {
      for (const key of [
        'devCenter',
        'appCenter',
        'componentCenter',
        'knowledge',
        'data',
        'modelCenter',
      ] as const) {
        expect(mainZh.translation.header[key]).toBeTruthy();
        expect(mainEn.translation.header[key]).toBeTruthy();
      }
    });

    it('tgc-aihub 门户词条 zh/en 与 nav.ts labelKey 对齐', () => {
      for (const bundle of [aihubPortalZh, aihubPortalEn]) {
        const entries = bundle.tgcAihub.entries as Record<
          string,
          { label: string; description: string }
        >;
        for (const center of AIHUB_CENTERS) {
          // subtitleKey 形如 tgcAihub.centers.<key>.subtitle
          expect(bundle.tgcAihub.centers[center.key]?.subtitle).toBeTruthy();
          for (const entry of center.entries) {
            if (entry.labelKey.startsWith('tgcAihub.entries.')) {
              // labelKey/descriptionKey 形如 tgcAihub.entries.<key>.<field>
              const match = entry.labelKey.match(
                /^tgcAihub\.entries\.([^.]+)\.label$/,
              );
              expect(match).toBeTruthy();
              const entryKey = match![1];
              expect(entries[entryKey]?.label).toBeTruthy();
              expect(entries[entryKey]?.description).toBeTruthy();
              continue;
            }

            // 模型中心使用专用侧边栏登记：tgcAihub.modelCenter.nav.<key>
            const modelNav = bundle.tgcAihub.modelCenter.nav as Record<
              string,
              string
            >;
            const match = entry.labelKey.match(
              /^tgcAihub\.modelCenter\.nav\.([^.]+)$/,
            );
            expect(match).toBeTruthy();
            const entryKey = match![1];
            expect(modelNav[entryKey]).toBeTruthy();
            expect(modelNav[`${entryKey}Desc`]).toBeTruthy();
          }
        }
      }
    });

    it('应用页文案在模块词条 zh/en 中存在', () => {
      for (const bundle of [appZh, appEn]) {
        expect(bundle.applications.title).toBeTruthy();
        expect(bundle.applications.subtitle).toBeTruthy();
        expect(bundle.applications.enter).toBeTruthy();
        expect(bundle.applications.empty).toBeTruthy();
        expect(bundle.applications.emptyDescription).toBeTruthy();
      }
    });
  });
});

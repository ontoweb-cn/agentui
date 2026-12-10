import { collectApps, enabledModules } from './_registry';
import mainEn from '@/locales/en';
import mainZh from '@/locales/zh';
import appEn from '@/ee/features/applications/locales/en';
import appZh from '@/ee/features/applications/locales/zh';
import aihubPortalEn from '@/ee/features/tgc-aihub/locales/en';
import aihubPortalZh from '@/ee/features/tgc-aihub/locales/zh';
import {
  AIHUB_CENTERS,
  centerEntriesWithLockState,
  visibleCenterEntries,
} from '@/ee/features/tgc-aihub/nav';

// 菜单需求(2026-12 起顶栏替换为 tgc-aihub 五中心,需求《3.9软件开发(AI中台)》):
// 首页(静态项)+ 开发中心→应用中心→组件中心→知识中心→模型中心。
// 顶栏不再消费 collectNav(存量 feature manifest nav[] 保留但不渲染),
// 菜单真源为 src/ee/features/tgc-aihub/nav.ts,此测试锁中心顺序与高亮映射。
//
// cognitive-wargame 已迁出为运行时插件(cognitive-wargame 仓库 web/agentui,
// 经 BFF /plugins 元数据 + src/plugins 装载,见 docs/cognitive-wargame-plugin-migration-design.md):
// 编译期不再有 wargame 模块,应用卡片与路由由运行时 registry 注入,
// 其词条/断言随插件仓库测试维护。
describe('feature registry:顶部导航与应用插件', () => {
  it('顶栏五中心顺序符合 AI 中台菜单需求', () => {
    expect(AIHUB_CENTERS.map((c) => c.path)).toEqual([
      '/aihub/dev',
      '/aihub/apps',
      '/aihub/components',
      '/knowledge',
      '/aihub/models',
    ]);
  });

  it('组件中心 pathMap 须先于知识中心匹配(/files/skills 不被 /files 抢走高亮)', () => {
    const keys = AIHUB_CENTERS.map((c) => c.key);
    expect(keys.indexOf('components')).toBeLessThan(keys.indexOf('knowledge'));
  });

  // D30-A：HIEDU 应用纳管以 path 型入口挂应用中心，能力开关门控（非角色门控）。
  describe('应用中心「应用纳管（IdP）」入口', () => {
    const appsCenter = AIHUB_CENTERS.find((c) => c.key === 'apps');
    const idpEntry = appsCenter?.entries.find((e) => e.key === 'idpApps');

    it('入口存在且指向内置应用管理页，并按 intellect-auth 能力门控', () => {
      expect(idpEntry).toBeDefined();
      expect(idpEntry?.path).toBe('/user-setting/intellect-auth/apps');
      expect(idpEntry?.route).toBeUndefined();
      expect(idpEntry?.feature).toBe('intellect-auth');
    });

    it('落点纳入应用中心 pathMap，进入后顶栏保持应用中心高亮', () => {
      expect(appsCenter?.pathMap).toContain('/user-setting/intellect-auth/apps');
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

    it('开发中心含标注中心入口且指向门户内 /aihub/dev/annotations（D39-A/F0）', () => {
      const dev = AIHUB_CENTERS.find((c) => c.key === 'dev');
      const entry = dev?.entries.find((e) => e.key === 'annotations');
      expect(entry).toBeDefined();
      expect(entry?.route).toBe('annotations');
      expect(entry?.path).toBeUndefined();
      expect(entry?.feature).toBe('tgcAihub');
    });

    it('visibleCenterEntries：能力未开启/缺失时隐藏，开启时展示', () => {
      const entries = appsCenter?.entries ?? [];
      const shown = visibleCenterEntries(entries, { 'intellect-auth': true });
      const hidden = visibleCenterEntries(entries, { 'intellect-auth': false });
      const missing = visibleCenterEntries(entries, undefined);
      expect(shown.map((e) => e.key)).toContain('idpApps');
      expect(hidden.map((e) => e.key)).not.toContain('idpApps');
      expect(missing.map((e) => e.key)).not.toContain('idpApps');
      // 未声明 feature 的入口不受影响
      expect(hidden.map((e) => e.key)).toContain('appManagement');
    });

    it('centerEntriesWithLockState：feature-off 为锁定卡（D5），加载中暂不渲染', () => {
      const entries = appsCenter?.entries ?? [];
      // 开关放行 → 正常态
      const enabled = centerEntriesWithLockState(entries, { 'intellect-auth': true });
      expect(enabled.find((s) => s.entry.key === 'idpApps')?.locked).toBe(false);
      // 开关关闭 → 锁定卡(可见不可入,盘点面语义)
      const disabled = centerEntriesWithLockState(entries, { 'intellect-auth': false });
      expect(disabled.find((s) => s.entry.key === 'idpApps')?.locked).toBe(true);
      expect(disabled.find((s) => s.entry.key === 'appManagement')?.locked).toBe(false);
      // 未声明 feature 的入口永远正常态
      expect(disabled.map((s) => s.entry.key)).toContain('appManagement');
      // 加载中(resolved=false):feature 声明项暂不渲染,避免「锁定→解锁」闪烁
      const loading = centerEntriesWithLockState(entries, undefined, false);
      expect(loading.map((s) => s.entry.key)).not.toContain('idpApps');
      expect(loading.map((s) => s.entry.key)).toContain('appManagement');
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

  it('五中心导航标签在主词条 zh/en 中存在', () => {
    for (const key of [
      'devCenter',
      'appCenter',
      'componentCenter',
      'knowledge',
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
          // labelKey/descriptionKey 形如 tgcAihub.entries.<key>.<field>
          const match = entry.labelKey.match(
            /^tgcAihub\.entries\.([^.]+)\.label$/,
          );
          expect(match).toBeTruthy();
          const entryKey = match![1];
          expect(entries[entryKey]?.label).toBeTruthy();
          expect(entries[entryKey]?.description).toBeTruthy();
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

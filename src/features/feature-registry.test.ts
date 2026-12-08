import appEn from '@/ee/features/applications/locales/en';
import appZh from '@/ee/features/applications/locales/zh';
import dataEn from '@/ee/features/data/locales/en';
import dataZh from '@/ee/features/data/locales/zh';
import mainEn from '@/locales/en';
import mainZh from '@/locales/zh';
import { collectApps, enabledModules } from './_registry';

// 菜单定义(2026-12-07 起顶栏使用各 feature manifest 的 collectNav 原生导航)：
// v0.9 起 tgc-aihub 门户壳（五中心、aihub.html 双入口、tgcAihub 前端门控）已整体
// 下线，页面拆入 models / data / applications；旧 /aihub/* 仅由 src/features/
// legacy-aihub 保留 302 兼容。详见 docs/data-menu-migration-design.md §0.1.5。
//
// cognitive-wargame 已迁出为运行时插件(cognitive-wargame 仓库 web/agentui,
// 经 BFF /plugins 元数据 + src/plugins 装载,见 docs/cognitive-wargame-plugin-migration-design.md):
// 编译期不再有 wargame 模块,应用卡片与路由由运行时 registry 注入,
// 其词条/断言随插件仓库测试维护。
describe('feature registry:顶部导航与应用插件', () => {
  it('tgc-aihub 门户壳已下线，编译期不再注册该模块', () => {
    expect(enabledModules.find((m) => m.name === 'tgc-aihub')).toBeUndefined();
  });

  it('旧 /aihub/* 由 legacy-aihub 模块统一 302', () => {
    const legacy = enabledModules.find((m) => m.name === 'legacy-aihub');
    expect(legacy).toBeDefined();
    expect(legacy?.nav).toBeUndefined();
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

    it('应用页文案在模块词条 zh/en 中存在', () => {
      for (const bundle of [appZh, appEn]) {
        expect(bundle.applications.title).toBeTruthy();
        expect(bundle.applications.subtitle).toBeTruthy();
        expect(bundle.applications.enter).toBeTruthy();
        expect(bundle.applications.empty).toBeTruthy();
        expect(bundle.applications.emptyDescription).toBeTruthy();
      }
    });

    it('系统/开发专区与模板新增文案在模块词条 zh/en 中存在', () => {
      for (const bundle of [appZh, appEn]) {
        expect(bundle.applications.zones.title).toBeTruthy();
        expect(bundle.applications.zones.switch).toBeTruthy();
        expect(bundle.applications.zones.models).toBeTruthy();
        expect(bundle.applications.zones.cluster).toBeTruthy();
        expect(bundle.applications.zones.apps).toBeTruthy();
        expect(bundle.applications.landing.title).toBeTruthy();
        expect(bundle.applications.landing.modelsDescription).toBeTruthy();
        expect(bundle.applications.cluster.title).toBeTruthy();
        expect(bundle.applications.cluster.overview).toBeTruthy();
      }
      for (const bundle of [dataZh, dataEn]) {
        expect(bundle.data.zones.title).toBeTruthy();
        expect(bundle.data.zones.switch).toBeTruthy();
        expect(bundle.data.zones.agents).toBeTruthy();
        expect(bundle.data.zones.ml).toBeTruthy();
        expect(bundle.data.zones.kg).toBeTruthy();
        expect(bundle.data.zones.data).toBeTruthy();
        expect(bundle.data.templates.title).toBeTruthy();
        expect(bundle.data.templates.searchPlaceholder).toBeTruthy();
      }
    });
  });
});

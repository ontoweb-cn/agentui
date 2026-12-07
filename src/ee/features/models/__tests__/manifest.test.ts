import manifest from '../manifest';
import modelsEn from '../locales/en';
import modelsZh from '../locales/zh';

function collectChildPaths(
  node: (typeof manifest.routes)[number],
): string[] {
  return [
    ...(typeof node.path === 'string' ? [node.path] : []),
    ...(node.children ?? []).flatMap(collectChildPaths),
  ];
}

describe('models feature manifest', () => {
  it('不再声明一级菜单（并入「系统」）', () => {
    expect(manifest.nav).toBeUndefined();
  });

  it('registers 22 routes under /models（模型中心 + 资源域）', () => {
    const paths = manifest.routes.flatMap(collectChildPaths);
    const modelPaths = paths.filter((path) => !path.startsWith('/'));
    expect(modelPaths).toHaveLength(22);
    expect(modelPaths).toEqual(
      expect.arrayContaining([
        'overview',
        'my-models',
        'fine-tuning',
        'evaluation',
        'tasks',
        'management/service',
        'management/inference-backends',
        'management/cache-services',
        'resources',
        'service/market',
        'service/benchmark',
        'service/benchmark/:id',
        'service/modelfiles',
        'gpu/instances',
        'gpu/public-keys',
      ]),
    );
    // 与模型中心服务管理重复的只读页已删除
    expect(modelPaths).not.toContain('service/deployments');
    expect(modelPaths).not.toContain('service/kv-cache');
  });

  it('ships aligned Chinese and English navigation labels', () => {
    for (const bundle of [modelsZh, modelsEn]) {
      expect(bundle.models.groups.overview).toBeTruthy();
      expect(bundle.models.groups.service).toBeTruthy();
      expect(bundle.models.groups.gpu).toBeTruthy();
      expect(bundle.models.overview.title).toBeTruthy();
      expect(bundle.models.nav.overview).toBeTruthy();
      expect(bundle.models.nav.publicKeys).toBeTruthy();
      expect(bundle.models.center.nav.overview).toBeTruthy();
      expect(bundle.models.center.nav.resources).toBeTruthy();
      expect(bundle.models.gate.unavailableTitle).toBeTruthy();
    }
  });
});

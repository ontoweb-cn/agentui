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
  it('registers the service-driven top-level menu', () => {
    expect(manifest.nav).toEqual([
      expect.objectContaining({
        path: '/models',
        labelKey: 'header.models',
        feature: 'aistack',
        service: 'aistack',
        testId: 'nav-models',
      }),
    ]);
  });

  it('registers 17 visible/detail routes under /models', () => {
    const paths = manifest.routes.flatMap(collectChildPaths);
    const modelPaths = paths.filter(
      (path) => path === 'overview' || path.startsWith('service/') || path.startsWith('gpu/'),
    );
    expect(modelPaths).toHaveLength(17);
    expect(modelPaths).toEqual(
      expect.arrayContaining([
        'overview',
        'service/deployments',
        'service/market',
        'service/benchmark',
        'service/benchmark/:id',
        'service/kv-cache',
        'service/kv-cache/:id',
        'gpu/instances',
        'gpu/public-keys',
      ]),
    );
  });

  it('ships aligned Chinese and English navigation labels', () => {
    for (const bundle of [modelsZh, modelsEn]) {
      expect(bundle.models.layout.title).toBeTruthy();
      expect(bundle.models.overview.title).toBeTruthy();
      expect(bundle.models.nav.overview).toBeTruthy();
      expect(bundle.models.nav.publicKeys).toBeTruthy();
      expect(bundle.models.gate.unavailableTitle).toBeTruthy();
    }
  });
});

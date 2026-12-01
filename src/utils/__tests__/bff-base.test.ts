import { appBasePath, appUrl, bffBase, bffPath } from '../bff-base';

/**
 * 测试环境说明：本仓 jest 的 esbuild 包装器会把 `import.meta.env` 改写成
 * `process.env`（见 jest-esbuild-transformer.cjs 开头注释），因此这里直接
 * 操作 process.env，而不是往 import.meta 上挂值。
 */
function withEnv(vars: Record<string, string | undefined>, fn: () => void) {
  const keys = ['VITE_BFF_BASE', 'VITE_APP_BASE_PATH'];
  const prev: Record<string, string | undefined> = {};
  keys.forEach((k) => {
    prev[k] = process.env[k];
    delete process.env[k];
  });
  Object.entries(vars).forEach(([k, v]) => {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  });
  try {
    fn();
  } finally {
    keys.forEach((k) => {
      if (prev[k] === undefined) delete process.env[k];
      else process.env[k] = prev[k];
    });
  }
}

describe('bffBase / bffPath', () => {
  it('缺省返回 /api/bff（现有部署行为不变）', () => {
    withEnv({}, () => {
      expect(bffBase()).toBe('/api/bff');
    });
  });

  it('VITE_BFF_BASE=/tgc/api/bff 时返回子路径基址', () => {
    withEnv({ VITE_BFF_BASE: '/tgc/api/bff' }, () => {
      expect(bffBase()).toBe('/tgc/api/bff');
      expect(bffPath('/kg')).toBe('/tgc/api/bff/kg');
    });
  });

  it('去掉尾部斜杠，避免拼接出 //', () => {
    withEnv({ VITE_BFF_BASE: '/tgc/api/bff///' }, () => {
      expect(bffBase()).toBe('/tgc/api/bff');
      expect(bffPath('/kg')).toBe('/tgc/api/bff/kg');
    });
  });

  it('bffPath 拼接：带或不带前导斜杠结果一致', () => {
    withEnv({ VITE_BFF_BASE: '/api/bff' }, () => {
      expect(bffPath('/kg/api')).toBe('/api/bff/kg/api');
      expect(bffPath('kg/api')).toBe('/api/bff/kg/api');
      expect(bffPath('')).toBe('/api/bff');
    });
  });
});

describe('appBasePath / appUrl', () => {
  it('缺省为空（根路径部署）', () => {
    withEnv({}, () => {
      expect(appBasePath()).toBe('');
      expect(appUrl('/login-next')).toBe('/login-next');
    });
  });

  it('VITE_APP_BASE_PATH=/tgc 时拼出子路径公开地址', () => {
    withEnv({ VITE_APP_BASE_PATH: '/tgc' }, () => {
      expect(appUrl('/login-next')).toBe('/tgc/login-next');
      expect(appUrl('login-next')).toBe('/tgc/login-next');
    });
  });
});

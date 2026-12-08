import type * as BrandModule from '../brand';

/**
 * 品牌单测
 *
 * 测试环境说明：jest 的 esbuild 包装器把 `import.meta.env` 改写成 `process.env`
 * （见 jest-esbuild-transformer.cjs）。`brand.ts` 里：
 *   - BRAND / isBranded 是**模块级常量** → 需要 resetModules 后重新 require
 *   - brandTitle / brandAppName 的覆盖项在**调用时**读 env → env 必须保持到断言结束
 *
 * 因此 withEnv 以回调形式包住断言，结束后恢复 env。
 */
const KEYS = [
  'VITE_BRAND',
  'VITE_BRAND_APP_NAME',
  'VITE_BRAND_TITLE_ZH',
  'VITE_BRAND_TITLE_EN',
  'BASE_URL',
];

function withEnv(
  vars: Record<string, string | undefined>,
  fn: (mod: typeof BrandModule) => void,
) {
  const prev: Record<string, string | undefined> = {};
  KEYS.forEach((k) => {
    prev[k] = process.env[k];
    delete process.env[k];
  });
  Object.entries(vars).forEach(([k, v]) => {
    if (v !== undefined) process.env[k] = v;
  });

  jest.resetModules();
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('../brand') as typeof BrandModule;
    fn(mod);
  } finally {
    KEYS.forEach((k) => {
      if (prev[k] === undefined) delete process.env[k];
      else process.env[k] = prev[k];
    });
  }
}

describe('brand（缺省品牌：agentui 行为不变）', () => {
  it('logo 仍指向 logo-96.png', () => {
    withEnv({ BASE_URL: '/' }, (m) => {
      expect(m.BRAND).toBe('default');
      expect(m.isBranded).toBe(false);
      expect(m.brandLogo()).toBe('/logo-96.png');
    });
  });

  it('favicon 仍指向根路径原文件', () => {
    withEnv({ BASE_URL: '/' }, (m) => {
      expect(m.brandFavicon(32)).toBe('/favicon-32.png');
      expect(m.brandFavicon(180)).toBe('/favicon-180.png');
      expect(m.brandFavicon(512)).toBe('/favicon-512.png');
    });
  });

  it('产品名与标题保持原样', () => {
    withEnv({ BASE_URL: '/' }, (m) => {
      expect(m.brandAppName()).toBe('Intellect');
      expect(m.brandTitle('zh')).toBe('INTELLECT AGENT HARNESS');
      expect(m.brandTitle('en')).toBe('INTELLECT AGENT HARNESS');
      // 顶栏字标是完整品牌名，不与 appName 拼接
      expect(m.brandWordmark()).toBe('INTELLECT AI中台');
    });
  });
});

describe('brand（tgc 品牌）', () => {
  it('logo 指向品牌目录', () => {
    withEnv({ VITE_BRAND: 'tgc', BASE_URL: '/' }, (m) => {
      expect(m.BRAND).toBe('tgc');
      expect(m.isBranded).toBe(true);
      expect(m.brandLogo()).toBe('/brand/tgc/logo.png');
    });
  });

  it('子路径部署时资源带 BASE_URL 前缀', () => {
    withEnv({ VITE_BRAND: 'tgc', BASE_URL: '/tgc/' }, (m) => {
      expect(m.brandLogo()).toBe('/tgc/brand/tgc/logo.png');
      expect(m.brandFavicon(32)).toBe('/tgc/brand/tgc/favicon-32.png');
    });
  });

  it('中文标题为三峡职大AI中台，英文为 Sanxia Vocational AI Platform', () => {
    withEnv({ VITE_BRAND: 'tgc', BASE_URL: '/' }, (m) => {
      expect(m.brandTitle('zh')).toBe('三峡职大AI中台');
      expect(m.brandTitle('zh-CN')).toBe('三峡职大AI中台');
      expect(m.brandTitle('en')).toBe('Sanxia Vocational AI Platform');
      expect(m.brandTitle(undefined)).toBe('Sanxia Vocational AI Platform');
    });
  });

  it('产品名为 AI中台，可被 VITE_BRAND_APP_NAME 覆盖', () => {
    withEnv({ VITE_BRAND: 'tgc', BASE_URL: '/' }, (m) => {
      expect(m.brandAppName()).toBe('AI中台');
      expect(m.brandWordmark()).toBe('三峡职大AI中台');
    });
    withEnv(
      { VITE_BRAND: 'tgc', VITE_BRAND_APP_NAME: '自定义名', BASE_URL: '/' },
      (m) => {
        expect(m.brandAppName()).toBe('自定义名');
      },
    );
  });

  it('顶栏字标可被 VITE_BRAND_WORDMARK 覆盖', () => {
    withEnv(
      { VITE_BRAND: 'tgc', VITE_BRAND_WORDMARK: '自定义字标', BASE_URL: '/' },
      (m) => {
        expect(m.brandWordmark()).toBe('自定义字标');
      },
    );
  });

  it('标题可被环境变量覆盖', () => {
    withEnv(
      { VITE_BRAND: 'tgc', VITE_BRAND_TITLE_ZH: '中文覆盖', BASE_URL: '/' },
      (m) => {
        expect(m.brandTitle('zh')).toBe('中文覆盖');
      },
    );
  });
});

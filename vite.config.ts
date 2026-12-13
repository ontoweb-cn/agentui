import { inspectorServer } from '@react-dev-inspector/vite-plugin';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'path';
import { defineConfig, loadEnv, type ProxyOptions } from 'vite';
import { createHtmlPlugin } from 'vite-plugin-html';
import { viteStaticCopy } from 'vite-plugin-static-copy';
import { appName } from './src/conf.json';
import {
  resolveDefaultSkin,
  SKIN_STORAGE_KEY,
  THEME_STORAGE_KEY,
} from './src/skins/defaults';

// Inject code location data attributes for react-dev-inspector
const inspectorBabelPlugin = (): import('vite').Plugin => ({
  name: 'inspector-babel',
  enforce: 'pre' as const,
  async transform(code: string, id: string) {
    if (id.includes('node_modules')) return;
    if (!/\.[jt]sx$/.test(id)) return;

    // Dynamically import babel transform to inject data attributes
    const { transform } = await import('@react-dev-inspector/babel-plugin');
    return {
      code: transform({
        filePath: id,
        sourceCode: code,
      }),
      map: null,
    };
  },
});

type MinifyValue = boolean | 'esbuild' | 'terser';

/** AgentUI 版本号(单一事实源 package.json):构建期注入前端,主侧栏底部展示。 */
const appVersion: string = JSON.parse(
  fs.readFileSync('./package.json', 'utf-8'),
).version;

function resolveMinify(value: string | undefined): MinifyValue {
  if (value === undefined) return 'terser';
  const lower = value.toLowerCase();
  if (lower === 'false') return false;
  if (lower === 'esbuild') return 'esbuild';
  if (lower === 'terser') return 'terser';
  return 'terser';
}

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  // Load env from .env file (also loads .env.local, .env.[mode], .env.[mode].local)
  const env = loadEnv(mode, process.cwd(), '');
  // F-ER-04d: RAG_GO_RULES 的真源在 bff/.env（BFF 与 docker gen-go-split 共用），
  // 根目录 .env 没有——补一份 bff 目录的 env 读取，未设置时回落空（旧行为）。
  const bffEnv = loadEnv(mode, path.resolve(process.cwd(), 'bff'), '');
  const ragGoRulesRaw = env.RAG_GO_RULES || bffEnv.RAG_GO_RULES || '';

  // Backend proxy targets (configurable via env for remote/local dev)
  const apiHost = env.API_HOST || 'localhost';
  const pythonApiPort = env.PYTHON_API_PORT || '9380';
  const ragUrl = (
    env.INTELLECT_RAG_URL || `http://${apiHost}:${pythonApiPort}`
  ).replace(/\/+$/, '');
  // F-ER-04d (e2erecheck 2026-12-12): RAG_GO_RULES 前缀分流——与 BFF
  // (rag-base-url.ts) 和 docker gen-go-split.sh 同源同格式：
  //   /api/v1/system=http://127.0.0.1:9382,/api/v1/agents=http://127.0.0.1:9381,...
  // 命中前缀的 /api、/v1 请求直送对应 Go 上游；未命中保持 ragUrl（Python）
  // 旧行为。未设置该 env 时本段为空数组，完全等于修复前的 dev 旁路口径。
  const ragGoProxy = ragGoRulesRaw
    .split(',')
    .map((rule) => rule.trim())
    .filter(Boolean)
    .map((rule) => {
      const idx = rule.indexOf('=');
      if (idx <= 0) return null;
      const context = rule.slice(0, idx).trim();
      const target = rule
        .slice(idx + 1)
        .trim()
        .replace(/\/+$/, '');
      if (!context || !target) return null;
      return { context, target };
    })
    .filter(
      (rule): rule is { context: string; target: string } => rule !== null,
    )
    .sort((a, b) => b.context.length - a.context.length)
    .map(({ context, target }) => [
      context,
      { target, changeOrigin: true, ws: true },
    ]);
  // admin 整段走 BFF（P2-9），Flask 地址由 BFF 的 INTELLECT_ADMIN_URL 决定，
  // dev 侧不再需要 KB_PLATFORM_ADMIN_PORT（旧名 PYTHON_ADMIN_PORT）。
  const wargamePort = env.WARGAME_PORT || '9385';
  // wargame 可单独指向远程主机（不随 API_HOST），便于前端看板展示远程 wargame 资源
  const wargameHost = env.WARGAME_HOST || apiHost;
  const bffHost = env.BFF_HOST || 'localhost';
  const bffPort = env.BFF_PORT || '9390';

  console.log(
    `[vite.config] mode: ${mode}, API_HOST: ${apiHost}, RAG_URL: ${ragUrl}, BFF_HOST: ${bffHost}`,
  );

  // 插件代理条目(中期任务 #6 去硬编码):按「BFF 已装插件 + dev 热更插件
  // (VITE_PLUGIN_DEV_ENTRIES,格式 id@port,后端仍走 BFF 代理)」的并集,
  // 为每个插件生成 /api/bff/plugins/<id>/proxy 前缀的 SSE 友好条目。
  // - 展开必须位于通用 /api/bff 之前(vite 按对象键序做前缀匹配);
  // - timeout/proxyTimeout 0:http-proxy 对 falsy 值不设超时(已核实 vite
  //   内置实现 `if (options.proxyTimeout)`),0 ≡ 不设 ≡ 通用条目语义,
  //   此处为显式 SSE 意图标记;上游挂起由 BFF 插件代理的 TTFB 超时
  //   (默认 30s)兜底 504;
  // - SSE 请求头(keep-alive/no-cache)只对 Accept: text/event-stream 的请求
  //   追加,不污染普通 REST 的内容协商;
  // - 两者皆空(全新 clone 未装插件)时返回空,请求降级走通用 /api/bff。
  const buildPluginProxyEntries = (): Record<string, ProxyOptions> => {
    const ids = new Set<string>();
    const pluginsDirOverride =
      env.BFF_PLUGINS_DIR || process.env.BFF_PLUGINS_DIR;
    const pluginsDir = pluginsDirOverride
      ? path.resolve(pluginsDirOverride)
      : path.resolve(process.cwd(), 'bff/data/plugins');
    try {
      for (const name of fs.readdirSync(pluginsDir)) {
        if (
          !name.startsWith('.') &&
          fs.existsSync(path.join(pluginsDir, name, 'app.json'))
        ) {
          ids.add(name);
        }
      }
    } catch {
      // 目录不存在:仅有 dev entries 时仍生成
    }
    for (const entry of String(
      env.VITE_PLUGIN_DEV_ENTRIES ?? process.env.VITE_PLUGIN_DEV_ENTRIES ?? '',
    ).split(',')) {
      const id = entry.trim().split('@')[0] ?? '';
      if (id) {
        ids.add(id);
      }
    }
    if (ids.size === 0) {
      return {};
    }
    const sorted = [...ids].sort();
    console.log(`[vite.config] plugin proxy entries: ${sorted.join(', ')}`);
    return Object.fromEntries(
      sorted.map((id) => [
        `/api/bff/plugins/${id}/proxy`,
        {
          target: `http://${bffHost}:${bffPort}`,
          changeOrigin: true,
          timeout: 0,
          proxyTimeout: 0,
          rewrite: (reqPath: string) => reqPath.replace(/^\/api\/bff/, ''),
          configure: (proxy) => {
            proxy.on('proxyReq', (proxyReq) => {
              if (
                String(proxyReq.getHeader('accept') ?? '').includes(
                  'text/event-stream',
                )
              ) {
                proxyReq.setHeader('Connection', 'keep-alive');
                proxyReq.setHeader('Cache-Control', 'no-cache');
              }
            });
          },
        } satisfies ProxyOptions,
      ]),
    );
  };

  // 子路径部署调试：VITE_BFF_BASE 非缺省时（如 /tgc/api/bff），
  // 需要一条同前缀的代理把请求转到本地 BFF，否则 dev 下会 404。
  // 生产由容器内 nginx 的 location ^~ /${SUBPATH}/api/bff/ 承担同样职责。
  const bffBase = (env.VITE_BFF_BASE || '/api/bff').replace(/\/+$/, '');
  const subpathBffProxy =
    bffBase === '/api/bff'
      ? {}
      : {
          // 用 ^~ 语义无法在 vite 表达，这里靠「更长的键前缀优先」保证先于 /api 匹配
          [bffBase]: {
            target: `http://${bffHost}:${bffPort}`,
            // 与上面的 '/api/bff' 同口径:不设 changeOrigin,保留浏览器 Host,
            // 让 BFF 按真实前端来源推导 OAuth redirect_uri / SSO 回跳基址
            // (bff/src/routes/auth.ts、bff/src/services/frontend-base.ts)。
            // 注意子路径实例的回调前缀(/tgc 等)无法从 Host 推导,仍需显式配
            // BFF_OAUTH_REDIRECT_URI 或 BFF_FRONTEND_BASE_PATH。
            ws: true,
            rewrite: (path: string) =>
              path.replace(new RegExp(`^${bffBase}`), ''),
          },
        };

  // ---- 品牌化的 HTML 注入数据（构建期）----
  const brandId = env.VITE_BRAND === 'tgc' ? 'tgc' : 'default';
  const branded = brandId !== 'default';
  const htmlInjectData = (() => {
    const base = (env.VITE_BASE_URL || '/').replace(/\/+$/, '/');
    const asset = (p: string) => `${base}${p}`;
    const favicon = (size: number) =>
      branded
        ? asset(`brand/${brandId}/favicon-${size}.png`)
        : asset(`favicon-${size}.png`);
    return {
      // 浏览器标签标题：品牌时用产品名（中文品牌名由页面内 brandTitle 承担）
      title: branded ? env.VITE_BRAND_APP_NAME || 'AI中台' : appName,
      favicon32: favicon(32),
      favicon180: favicon(180),
      favicon512: favicon(512),
      iconfont: asset('iconfont.js'),
      // 首屏外观启动脚本用:存储键与实例默认皮肤,和 ThemeProvider 同源
      themeStorageKey: THEME_STORAGE_KEY,
      skinStorageKey: SKIN_STORAGE_KEY,
      defaultSkin: resolveDefaultSkin(branded),
    };
  })();

  const proxy = {
    // 插件后端代理(含 SSE 事件流,#5 收编 / #6 去硬编码):按已装插件动态生成
    ...buildPluginProxyEntries(),
    ...subpathBffProxy,
    '/api/bff': {
      target: `http://${bffHost}:${bffPort}`,
      // 刻意不设 changeOrigin:后端 BFF 按请求 Host 推导 OAuth redirect_uri 与
      // SSO 失败/登出回跳的前端基址(bff/src/routes/auth.ts 的
      // resolveOAuthRedirectUri、bff/src/services/frontend-base.ts)。dev 下前端
      // 9391 / BFF 9390 端口不同,改写成 BFF Host 会让回跳落到
      // http://localhost:9390/login-next(BFF 无该路由 → 404),且网关
      // redirect_uris 白名单也拿不到正确的回调。保留浏览器 Host 后推导为
      // http://localhost:9391/api/bff/auth/oauth/callback,仍经本代理打到 BFF。
      ws: true,
      rewrite: (path: string) => path.replace(/^\/api\/bff/, ''),
    },
    // admin 整段兜底 → BFF（P2-9 / 迁移 spec S3）：与 nginx/default.conf 同口径，
    // BFF 按 (method, path) 判归属，未认领路径自己回落 Flask。
    '/api/v1/admin': {
      target: `http://${bffHost}:${bffPort}`,
      changeOrigin: true,
      ws: true,
    },
    // cognitive-wargame SSE 事件流(独立服务,端口 9385,需禁用超时)
    // rewrite 去掉 /wargame 前缀,后端仍监听 /api/v1/events/*
    '/api/v1/wargame/events': {
      target: `http://${wargameHost}:${wargamePort}`,
      changeOrigin: true,
      timeout: 0,
      proxyTimeout: 0,
      rewrite: (path: string) => path.replace(/^\/api\/v1\/wargame/, '/api/v1'),
      configure: (proxy) => {
        proxy.on('proxyReq', (proxyReq) => {
          proxyReq.setHeader('Connection', 'keep-alive');
          proxyReq.setHeader('Cache-Control', 'no-cache');
          proxyReq.setHeader('Accept', 'text/event-stream');
        });
      },
    },
    // cognitive-wargame REST 端点(独立服务,端口 9385,非 intellect-kb-app)
    // 统一前缀 /api/v1/wargame/*,与 intellect-kb-app 的 /api/v1/* 隔离
    // rewrite 去掉 /wargame 前缀,后端仍监听 /api/v1/*
    '/api/v1/wargame': {
      target: `http://${wargameHost}:${wargamePort}`,
      changeOrigin: true,
      ws: true,
      rewrite: (path: string) => path.replace(/^\/api\/v1\/wargame/, '/api/v1'),
    },
    // F-ER-04d: RAG_GO_RULES 命中前缀 → Go 上游（置于 /api、/v1 catch-all 之前；
    // /api/v1/admin、/api/bff 等 BFF 专属条目在上文，优先级不受影响）。
    ...Object.fromEntries(ragGoProxy),
    '/api': {
      target: ragUrl,
      changeOrigin: true,
      ws: true,
    },
    '/v1': {
      target: ragUrl,
      changeOrigin: true,
      ws: true,
    },
  };

  return {
    test: {
      globals: true,
      // 1b-residual D3：仓库内全部 vitest 用例都在 bff/src 下（node 环境，自带
      // setupFiles）。根配置默认会扫不到它们，`npx vitest run` 在根目录只会报
      // 「No test files found」；这里显式指向 BFF，让根级回归与 CI 口径一致。
      include: ['bff/src/**/*.test.ts'],
      setupFiles: ['bff/src/test-setup.ts'],
      environment: 'node',
    },
    define: {
      // Expose to client code via import.meta.env
      'import.meta.env.API_PROXY_SCHEME': JSON.stringify('python'),
      // AgentUI 版本号(主侧栏底部展示)
      'import.meta.env.APP_VERSION': JSON.stringify(appVersion),
      // cognitive-wargame SSE 直连地址(开发环境绕过 Vite proxy 直连后端)
      // 开发模式:import-analysis 会注入 import.meta.env 对象,define 键必须以 import.meta.env. 开头
      'import.meta.env.WARGAME_SSE_HOST': JSON.stringify(wargameHost),
      'import.meta.env.WARGAME_SSE_PORT': JSON.stringify(wargamePort),
      // Keep backward compatibility
      __API_PROXY_SCHEME__: JSON.stringify('python'),
    },
    plugins: [
      inspectorBabelPlugin(),
      react(),
      tailwindcss(),
      viteStaticCopy({
        targets: [
          {
            src: 'src/conf.json',
            dest: './',
          },
          {
            src: 'node_modules/monaco-editor/min/vs/',
            dest: './',
          },
        ],
      }),
      createHtmlPlugin({
        // 单入口：门户 aihub.html 已随 tgc-aihub 下线（v0.9），只保留主 SPA。
        pages: [
          {
            filename: 'index.html',
            template: 'index.html',
            injectOptions: { data: htmlInjectData },
          },
        ],
      }),
      inspectorServer(),
    ],
    resolve: {
      alias: {
        // ee overlay 边界别名(T2.5):'@' 的前缀语义已覆盖 '@/ee/*',显式声明仅作文档化边界
        '@': path.resolve(__dirname, './src'),
        '@/ee': path.resolve(__dirname, './src/ee'),
        '@agentui/canvas-plugin': path.resolve(
          __dirname,
          'packages/canvas-plugin/src',
        ),
        '@agentui/plugin-sdk': path.resolve(
          __dirname,
          'packages/plugin-sdk/src',
        ),
        '@agentui/plugin-sdk/host': path.resolve(
          __dirname,
          'packages/plugin-sdk/src/host.ts',
        ),
        '@intellect-docs': path.resolve(__dirname, './docs'),
      },
    },
    css: {
      modules: {
        localsConvention: 'camelCase',
      },
      preprocessorOptions: {
        less: {
          javascriptEnabled: true,
          additionalData: `
            @import "@/less/variable.less";
            @import "@/less/mixins.less";
          `,
          modifyVars: {
            hack: `true; @import "@/less/index.less";`,
          },
        },
      },
    },
    server: {
      port: Number(env.PORT) || 9391,
      strictPort: false,
      allowedHosts: true,
      hmr: {
        overlay: false,
      },
      proxy,
      fs: {
        allow: [
          path.resolve(__dirname),
          path.resolve(__dirname, '../intellect'),
        ],
      },
    },
    assetsInclude: ['**/*.md'],
    base: env.VITE_BASE_URL,
    publicDir: 'public',
    cacheDir: './node_modules/.vite-cache',
    optimizeDeps: {
      include: [
        'react',
        'react-dom',
        'react-router',
        'axios',
        'lodash',
        'dayjs',
      ],
      exclude: [],
      force: false,
    },
    build: {
      outDir: 'dist',
      assetsDir: 'assets',
      assetsInlineLimit: 4096,
      experimentalMinChunkSize: 30 * 1024,
      chunkSizeWarningLimit: 1000,
      rollupOptions: {
        // 单入口：门户 aihub.html 已随 tgc-aihub 下线（v0.9），只构建主 SPA。
        input: {
          main: path.resolve(__dirname, 'index.html'),
        },
        onwarn(warning, warn) {
          if (warning.code === 'EMPTY_BUNDLE') {
            return;
          }
          warn(warning);
        },
        output: {
          manualChunks(id) {
            // if (id.includes('src/components')) {
            //   return 'components';
            // }

            if (id.includes('src/locales/') && id.endsWith('.ts')) {
              const match = id.match(/src\/locales\/([^/]+)\.ts$/);
              if (match) {
                return `locale-${match[1]}`;
              }
            }

            if (id.includes('node_modules')) {
              if (id.includes('node_modules/d3')) {
                return 'd3';
              }
              if (id.includes('node_modules/ajv')) {
                return 'ajv';
              }
              if (id.includes('node_modules/@antv')) {
                return 'antv';
              }
              const name = id
                .toString()
                .split('node_modules/')[1]
                .split('/')[0]
                .toString();
              if (['lodash', 'dayjs', 'date-fns', 'axios'].includes(name)) {
                return 'utils';
              }
              if (['@xmldom', 'xmlbuilder '].includes(name)) {
                return 'xml-js';
              }
              return name;
            }
          },
          chunkFileNames: 'chunk/js/[name]-[hash].js',
          entryFileNames: 'entry/js/[name]-[hash].js',
          assetFileNames: 'assets/[ext]/[name]-[hash].[ext]',
        },
        plugins: [],
        treeshake: true,
      },
      minify: resolveMinify(env.VITE_MINIFY),
      terserOptions: {
        compress: {
          drop_console: true, // delete console
          drop_debugger: true, // delete debugger
          pure_funcs: ['console.log'],
        },
        mangle: {
          // properties: {
          //   regex: /^_/,
          // },
          properties: false,
        },
        format: {
          comments: false, // Delete comments
        },
      },
      sourcemap: env.VITE_BUILD_SOURCEMAP !== 'false',
      cssCodeSplit: true,
      target: 'es2015',
    },
    esbuild: {
      tsconfigRaw: {
        compilerOptions: {
          strict: false,
          noImplicitAny: false,
          skipLibCheck: true,
        },
      },
    },
    entries: ['./src/main.tsx'],
  };
});

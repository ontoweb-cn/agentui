import { inspectorServer } from '@react-dev-inspector/vite-plugin';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'path';
import { defineConfig, loadEnv, type ProxyOptions } from 'vite';
import { createHtmlPlugin } from 'vite-plugin-html';
import { viteStaticCopy } from 'vite-plugin-static-copy';
import { appName } from './src/conf.json';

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

  // Backend proxy targets (configurable via env for remote/local dev)
  const apiHost = env.API_HOST || 'localhost';
  const pythonApiPort = env.PYTHON_API_PORT || '9380';
  const pythonAdminPort = env.PYTHON_ADMIN_PORT || '9381';
  const wargamePort = env.WARGAME_PORT || '9385';
  // wargame 可单独指向远程主机（不随 API_HOST），便于前端看板展示远程 wargame 资源
  const wargameHost = env.WARGAME_HOST || apiHost;
  const bffHost = env.BFF_HOST || 'localhost';
  const bffPort = env.BFF_PORT || '9390';

  console.log(`[vite.config] mode: ${mode}, API_HOST: ${apiHost}, BFF_HOST: ${bffHost}`);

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
    const pluginsDirOverride = env.BFF_PLUGINS_DIR || process.env.BFF_PLUGINS_DIR;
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

  const proxy = {
    // 插件后端代理(含 SSE 事件流,#5 收编 / #6 去硬编码):按已装插件动态生成
    ...buildPluginProxyEntries(),
    '/api/bff': {
      target: `http://${bffHost}:${bffPort}`,
      changeOrigin: true,
      ws: true,
      rewrite: (path: string) => path.replace(/^\/api\/bff/, ''),
    },
    // 1b-rest:下列 admin 前缀经 BFF 按 KB_PLATFORM_ADMIN 切换 Go/Flask；
    // BFF 内部按 (method, path) 判定归属，未迁移子路径仍转发 Flask。
    // 其余 admin 路径仍直连 Flask。
    '/api/v1/admin/users': {
      target: `http://${bffHost}:${bffPort}`,
      changeOrigin: true,
      ws: true,
    },
    '/api/v1/admin/services': {
      target: `http://${bffHost}:${bffPort}`,
      changeOrigin: true,
      ws: true,
    },
    '/api/v1/admin/sandbox': {
      target: `http://${bffHost}:${bffPort}`,
      changeOrigin: true,
      ws: true,
    },
    '/api/v1/admin/configs': {
      target: `http://${bffHost}:${bffPort}`,
      changeOrigin: true,
      ws: true,
    },
    '/api/v1/admin/environments': {
      target: `http://${bffHost}:${bffPort}`,
      changeOrigin: true,
      ws: true,
    },
    '/api/v1/admin/version': {
      target: `http://${bffHost}:${bffPort}`,
      changeOrigin: true,
      ws: true,
    },
    '/api/v1/admin/variables': {
      target: `http://${bffHost}:${bffPort}`,
      changeOrigin: true,
      ws: true,
    },
    // 1b-residual A3：log_levels 已由 kb-platform 承接（BFF 归属表会再判一次）。
    '/api/v1/admin/log_levels': {
      target: `http://${bffHost}:${bffPort}`,
      changeOrigin: true,
      ws: true,
    },
    '/api/v1/admin': {
      target: `http://${apiHost}:${pythonAdminPort}`,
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
    '/api': {
      target: `http://${apiHost}:${pythonApiPort}`,
      changeOrigin: true,
      ws: true,
    },
    '/v1': {
      target: `http://${apiHost}:${pythonApiPort}`,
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
        inject: {
          data: {
            title: appName,
          },
        },
      }),
      inspectorServer(),
    ],
    resolve: {
      alias: {
        // ee overlay 边界别名(T2.5):'@' 的前缀语义已覆盖 '@/ee/*',显式声明仅作文档化边界
        '@': path.resolve(__dirname, './src'),
        '@/ee': path.resolve(__dirname, './src/ee'),
        '@agentui/canvas-plugin': path.resolve(__dirname, 'packages/canvas-plugin/src'),
        '@agentui/plugin-sdk': path.resolve(__dirname, 'packages/plugin-sdk/src'),
        '@agentui/plugin-sdk/host': path.resolve(__dirname, 'packages/plugin-sdk/src/host.ts'),
        '@intellect-docs': path.resolve(__dirname, './docs'),
      },
    },
    css: {
      modules: {
        localsConvention: 'camelCase',
      },
      postcss: './postcss.config.js',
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

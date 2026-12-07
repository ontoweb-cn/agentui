import type { Config } from 'jest';

const config: Config = {
  testEnvironment: 'jsdom',
  // 缓存目录收敛到 node_modules：CI 每次 `npm ci` 会重建该目录，避免跨构建
  // 复用已失效的 `import.meta.glob` 静态展开结果（默认 /tmp/jest_* 在 agent
  // 上跨构建保留，v0.6.1 首次构建即因引用已删除的 tgc-aihub/manifest.ts 失败）。
  cacheDirectory: '<rootDir>/node_modules/.cache/jest',
  transform: {
    '^.+\\.(ts|tsx|js|jsx)$': [
      // 自定义 wrapper：包装 esbuild-jest，预处理 import.meta.env 和
      // import.meta.glob。详见 jest-esbuild-transformer.cjs 注释。
      // aliases 传给 babel-plugin-import-meta-glob，用于解析 @/ 等别名
      // pattern（<rootDir> 占位符由插件内部按源文件路径推导）。
      '<rootDir>/jest-esbuild-transformer.cjs',
      {
        sourcemap: true,
        loaders: {
          '.ts': 'tsx',
        },
        aliases: {
          '@': '<rootDir>/src',
        },
      },
    ],
  },
  moduleNameMapper: {
    // 注:资产/样式 mock 必须排在 ^@/(.*)$ 别名之前——mapper 首个命中即生效,
    // 别名在前会把 '@/assets/x.svg' 先解析为真实文件路径,资产 mock 永远失效
    // (chat-settings-reveal 组件级测试实测暴露)。
    '\\.(css|less|scss|sass)$': '<rootDir>/__mocks__/styleMock.js',
    '\\.(jpg|jpeg|png|gif|svg|webp)$': '<rootDir>/__mocks__/fileMock.js',
    // 注：原 @/features/_registry 和 @/components/svg-icon 的 mock 重定向
    // 已移除——jest-esbuild-transformer.cjs 通过 babel-plugin-import-meta-glob
    // 静态解析 import.meta.glob 调用，真实模块逻辑被执行。
        // 注:ee overlay 的 @/ee/* 无需独立映射——'^@/(.*)$' 已覆盖
    // (@/ee/pages/wizard → src/ee/pages/wizard);显式别名在 vite/tsconfig/storybook。
    '^@/(.*)$': '<rootDir>/src/$1',
    '^@agentui/plugin-sdk$': '<rootDir>/packages/plugin-sdk/src/index.ts',
    '^@agentui/plugin-sdk/host$': '<rootDir>/packages/plugin-sdk/src/host.ts',
    '^human-id$': '<rootDir>/__mocks__/human-id.js',
  },
  // setupFiles 在 transform 后、测试运行前执行
  // 注入 Vite 环境变量默认值到 process.env
  setupFiles: ['<rootDir>/jest-setup-env.ts'],
  setupFilesAfterEnv: ['<rootDir>/jest-setup.ts'],
  collectCoverageFrom: [
    'src/**/*.{ts,tsx,js,jsx}',
    '!src/.umi/**',
    '!src/.umi-test/**',
    '!src/.umi-production/**',
    '!**/*.d.ts',
    '!coverage/**',
    '!dist/**',
    '!config/**',
    '!mock/**',
  ],
  coverageThreshold: {
    global: {
      lines: 1,
    },
  },
  testPathIgnorePatterns: [
    '/node_modules/',
    '/dist/',
    // BFF 使用 vitest 运行测试（见 bff/package.json scripts.test），不应被 Jest 加载
    '/bff/',
  ],
};

export default config;

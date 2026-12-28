import type { StorybookConfig } from '@storybook/react-webpack5';
import path from 'path';

const config: StorybookConfig = {
  stories: ['../src/**/*.mdx', '../src/**/*.stories.@(js|jsx|mjs|ts|tsx)'],
  staticDirs: ['../public'],
  addons: [
    '@storybook/addon-webpack5-compiler-swc',
    '@storybook/addon-docs',
    '@storybook/addon-onboarding',
    {
      name: '@storybook/addon-styling-webpack',
      options: {
        rules: [
          {
            test: /\.css$/,
            use: [
              'style-loader',
              'css-loader',
              {
                loader: 'postcss-loader',
                options: {
                  postcssOptions: {
                    // Tailwind v4:统一经 @tailwindcss/postcss(autoprefixer 已内建)
                    plugins: [require('@tailwindcss/postcss')],
                  },
                },
              },
            ],
          },
          {
            test: /\.less$/,
            use: [
              'style-loader',
              'css-loader',
              {
                loader: 'postcss-loader',
                options: {
                  postcssOptions: {
                    // Tailwind v4:统一经 @tailwindcss/postcss(autoprefixer 已内建)
                    plugins: [require('@tailwindcss/postcss')],
                  },
                },
              },
              {
                loader: 'less-loader',
                options: {
                  // 与 vite.config.ts 的 css.preprocessorOptions.less.additionalData
                  // 保持一致:每个 less 编译注入 variable/mixins,否则组件级
                  // *.module.less 里的 .chunkText()/.messageItemShared() 无法解析。
                  additionalData: `
                    @import "${path.resolve(__dirname, '../src/less/variable.less')}";
                    @import "${path.resolve(__dirname, '../src/less/mixins.less')}";
                  `,
                  lessOptions: {
                    javascriptEnabled: true,
                  },
                },
              },
            ],
          },
        ],
      },
    },
  ],
  framework: {
    name: '@storybook/react-webpack5',
    options: {},
  },
  webpackFinal: async (config) => {
    if (config.resolve) {
      config.resolve.alias = {
        ...config.resolve.alias,
        '@': path.resolve(__dirname, '../src'),
        // ee overlay 边界别名(T2.5):显式声明,继承 '@' 语义之外的文档化边界
        '@/ee': path.resolve(__dirname, '../src/ee'),
      };
    }
    // 视觉回归产物上传 Chromatic;生产构建关闭 sourcemap,避免源码随静态产物外传。
    if (config.mode === 'production') {
      config.devtool = false;
    }
    return config;
  },
};
export default config;

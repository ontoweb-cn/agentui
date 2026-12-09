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

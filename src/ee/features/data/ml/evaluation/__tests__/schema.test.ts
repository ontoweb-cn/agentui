import type { TemplateArgs } from '../api';
import {
  buildArgsDefaults,
  normalizeArgsForSubmit,
  parseRange,
  statusText,
  validateArgs,
} from '../schema';

const SCHEMA: TemplateArgs = {
  基础: {
    '--model-path': {
      type: 'str',
      require: 1,
      label: '模型路径',
      placeholder: '/mnt/models/qwen',
    },
    '--batch-size': { type: 'int', range: '1,64', default: 8 },
    '--device': { type: 'enum', choice: ['gpu', 'cpu'], default: 'gpu' },
    '--trust-remote': { type: 'bool', default: false },
  },
  高级: {
    '--extra': { type: 'json', editable: 0 },
  },
};

describe('评估任务 schema', () => {
  it('解析范围', () => {
    expect(parseRange('1,64')).toEqual({ min: 1, max: 64 });
    expect(parseRange(',64')).toEqual({ max: 64 });
    expect(parseRange('')).toEqual({});
  });

  it('按类型生成默认值', () => {
    expect(buildArgsDefaults(SCHEMA)).toEqual({
      '--model-path': '',
      '--batch-size': 8,
      '--device': 'gpu',
      '--trust-remote': false,
    });
  });

  it('必填缺失时报错', () => {
    expect(validateArgs(SCHEMA, {})).toBe('请填写「模型路径」');
  });

  it('数值越界与枚举非法均被拦截', () => {
    expect(
      validateArgs(SCHEMA, {
        '--model-path': '/mnt/qwen',
        '--batch-size': 128,
      }),
    ).toBe('「batch-size」不能大于 64');
    expect(
      validateArgs(SCHEMA, { '--model-path': '/mnt/qwen', '--device': 'tpu' }),
    ).toBe('「device」不在可选值内');
  });

  it('JSON 字段提交前解析为对象，空值不提交', () => {
    expect(
      normalizeArgsForSubmit(SCHEMA, {
        '--model-path': '/mnt/qwen',
        '--extra': '{"a":1}',
        '--trust-remote': false,
      }),
    ).toEqual({
      '--model-path': '/mnt/qwen',
      '--extra': { a: 1 },
      '--trust-remote': false,
    });
  });

  it('状态文案映射', () => {
    expect(statusText('succeeded')).toBe('成功');
    expect(statusText('unknown')).toBe('unknown');
  });
});

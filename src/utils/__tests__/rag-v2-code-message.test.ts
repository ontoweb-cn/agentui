// rag-go v2 信封码文案映射回归钉(model-page-error-copy 批,2026-12-21)。
// F-MP-01:产线 toast「提示 : 40401」不可读;F-MP-02:description 带原码。
import i18n from '@/locales/config';
import translation_en from '@/locales/en';
import translation_zh from '@/locales/zh';
import translation_zh_traditional from '@/locales/zh-traditional';
import {
  envelopeCodeTitle,
  ragV2CodeDescription,
  ragV2CodeTitle,
} from '../rag-v2-code-message';

describe('ragV2CodeTitle 已知五码(TC-01)', () => {
  it.each([
    [40001, 'ragCode40001'],
    [40101, 'ragCode40101'],
    [40301, 'ragCode40301'],
    [40401, 'ragCode40401'],
    [50001, 'ragCode50001'],
  ])('code %i 映射到 %s 文案(非空且不等于键名)', (code, key) => {
    const title = ragV2CodeTitle(code);
    expect(title).toBeTruthy();
    expect(title).not.toBe(`message.${key}`);
  });

  it('标题来自当前语言资源(测试默认语言)', () => {
    // 与语言包键值直接对齐:zh 资源含中文,en 资源为英文;只断言映射表存在性
    // 与 i18n 输出一致性,不锁具体语言(语言由 i18n 初始化决定)。
    expect(ragV2CodeTitle(40401)).toBe(i18n.t('message.ragCode40401'));
  });
});

describe('ragV2CodeDescription(TC-01/02)', () => {
  it('已知码:上游 message + 原码', () => {
    expect(ragV2CodeDescription(40401, 'not found')).toBe(
      `not found (code 40401)`,
    );
  });

  it('已知码:上游 message 缺失时仅显原码', () => {
    expect(ragV2CodeDescription(50001, '')).toBe('code 50001');
    expect(ragV2CodeDescription(40001, undefined)).toBe('code 40001');
  });

  it('未知码:上游 message 原样,无原码后缀', () => {
    expect(ragV2CodeDescription(102, "Provider 'aistack' is not allowed")).toBe(
      "Provider 'aistack' is not allowed",
    );
    expect(ragV2CodeDescription(-1, 'boom')).toBe('boom');
  });
});

describe('envelopeCodeTitle 未知码旧形态零变化(TC-02)', () => {
  it('未知码回落「提示 : <code>」(键随语言)', () => {
    expect(envelopeCodeTitle(102)).toBe(`${i18n.t('message.hint')} : 102`);
    expect(envelopeCodeTitle(409)).toBe(`${i18n.t('message.hint')} : 409`);
  });

  it('已知码不走旧形态', () => {
    expect(envelopeCodeTitle(40401)).not.toContain('40401');
  });
});

describe('拦截器既有分支不误伤(TC-04,结构守护)', () => {
  // 0/100/401/undefined 四个 code 在两个拦截器各有专属分支且先于通用分支判断;
  // 本守护钉死映射表不得吸收这些值,否则专属分支会被通用文案截胡。
  it('映射表不含 0/100/401/undefined 可触发的键', () => {
    expect(ragV2CodeTitle(0)).toBeUndefined();
    expect(ragV2CodeTitle(100)).toBeUndefined();
    expect(ragV2CodeTitle(401)).toBeUndefined();
    expect(ragV2CodeTitle(-1)).toBeUndefined();
  });
});

describe('语言包三包键齐(TC-03)', () => {
  const KEYS = [
    'ragCode40001',
    'ragCode40101',
    'ragCode40301',
    'ragCode40401',
    'ragCode50001',
  ] as const;

  it.each([
    ['zh', translation_zh],
    ['zh-traditional', translation_zh_traditional],
    ['en', translation_en],
  ])('%s 包 message 命名空间五键非空', (_name, pack) => {
    // 语言包根形态={translation:{message:{…}}}(config.ts 以 deep-merge 挂 translation)
    const message = pack.translation.message;
    for (const key of KEYS) {
      expect(typeof message[key]).toBe('string');
      expect(message[key].length).toBeGreaterThan(0);
    }
  });
});

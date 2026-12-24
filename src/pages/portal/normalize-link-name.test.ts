/**
 * normalizeLinkName 单测：与后端 normalizeLinkName 同口径的 DNS-1123 归一
 *（uid-app-perm-tier F-10）。手工建映射对话框自动填名走这里，产出的名字
 * 必须能过对话框自己的校验（plinks/ulinks 的 errorDnsFormat 正则）。
 */

import { normalizeLinkName } from './app-detail';

describe('normalizeLinkName', () => {
  it('大写转小写、下划线转连字符', () => {
    expect(normalizeLinkName('uid-prj-CS_2026')).toBe('uid-prj-cs-2026');
    expect(normalizeLinkName('uid-team-E2EAPT_DEPT')).toBe(
      'uid-team-e2eapt-dept',
    );
  });

  it('连续连字符折叠、首尾连字符去除', () => {
    expect(normalizeLinkName('a__b--c_')).toBe('a-b-c');
    expect(normalizeLinkName('-lead-')).toBe('lead');
    expect(normalizeLinkName('___')).toBe('');
  });

  it('两端空白先裁剪', () => {
    expect(normalizeLinkName('  uid-prj-ok  ')).toBe('uid-prj-ok');
  });

  it('超长截断到 50 且不再以连字符结尾', () => {
    const raw = `uid-prj-${'a'.repeat(60)}`;
    const got = normalizeLinkName(raw);
    expect(got.length).toBeLessThanOrEqual(50);
    expect(got.endsWith('-')).toBe(false);
    expect(got).toBe(`uid-prj-${'a'.repeat(42)}`);
  });

  it('已合法的名字原样返回', () => {
    expect(normalizeLinkName('uid-team-e2eapt-college')).toBe(
      'uid-team-e2eapt-college',
    );
  });
});

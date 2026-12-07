import { shouldReloadDocument } from './portal-navigation';

describe('portal navigation', () => {
  afterEach(() => {
    window.history.replaceState({}, '', '/');
  });

  it('从 aihub 跳到知识等主 SPA 页面时整页导航', () => {
    window.history.replaceState({}, '', '/aihub/dev');

    expect(shouldReloadDocument('/knowledge')).toBe(true);
    expect(shouldReloadDocument('/user-setting/team')).toBe(true);
    expect(shouldReloadDocument('/hub')).toBe(true);
  });

  it('aihub 内部页面继续使用客户端导航', () => {
    window.history.replaceState({}, '', '/aihub/dev');

    expect(shouldReloadDocument('/aihub/dev/datasets')).toBe(false);
    expect(shouldReloadDocument('/aihub/apps')).toBe(false);
  });

  it('主 SPA 中访问 /knowledge 不触发整页导航', () => {
    window.history.replaceState({}, '', '/knowledge');

    expect(shouldReloadDocument('/knowledge/dataset')).toBe(false);
  });
});

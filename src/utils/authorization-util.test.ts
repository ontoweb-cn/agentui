import { resolveAdminAuth } from './authorization-util';

// 1b-rest R6-8：admin 登录响应头给的是裸 JWT，不能被 access_token 覆盖。
describe('resolveAdminAuth', () => {
  const jwt =
    'Ijg3ZGIwZjFlZWFiOTExZjFiOWExMjdjOTczMTU0ODU1Ig.awoQ5w.RJcm8CCsQcb4GgioL5OHcGQjLi0';
  const accessToken = '87db0f1eeab911f1b9a127c973154855';

  it('保留响应头里的裸 JWT，而不是回退到 access_token', () => {
    expect(resolveAdminAuth(jwt, accessToken)).toEqual({
      authorization: `Bearer ${jwt}`,
      token: jwt,
    });
  });

  it('响应头已带 Bearer 前缀时去重', () => {
    expect(resolveAdminAuth(`Bearer ${jwt}`, accessToken)).toEqual({
      authorization: `Bearer ${jwt}`,
      token: jwt,
    });
  });

  it('响应头缺失时才回退 access_token', () => {
    expect(resolveAdminAuth(undefined, accessToken)).toEqual({
      authorization: `Bearer ${accessToken}`,
      token: accessToken,
    });
  });

  it('两者都缺失时不写入 "Bearer " 空凭证', () => {
    expect(resolveAdminAuth(undefined, undefined)).toEqual({
      authorization: '',
      token: '',
    });
    expect(resolveAdminAuth('   ', '')).toEqual({
      authorization: '',
      token: '',
    });
  });
});

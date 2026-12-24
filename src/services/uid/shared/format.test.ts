/**
 * canWriteProject 单测（uid-app-perm-tier 功能② 前端按钮门）：
 * project:write 按数据范围直接可写；project:write:own 只对本人负责的项目生效。
 */

import { canWriteProject } from './format';

describe('canWriteProject', () => {
  it('持 project:write 时任何项目都可写（数据范围由接口侧复核）', () => {
    expect(canWriteProject(['project:write'], 1, 999)).toBe(true);
  });

  it('持 * 通配时任何项目都可写', () => {
    expect(canWriteProject(['*'], 1, undefined)).toBe(true);
  });

  it('持 project:write:own 且是负责人时可写', () => {
    expect(canWriteProject(['project:write:own'], 7, 7)).toBe(true);
  });

  it('持 project:write:own 但非负责人时不可写', () => {
    expect(canWriteProject(['project:write:own'], 7, 8)).toBe(false);
  });

  it('持 project:write:own 但主体未绑定人员（personId 缺失）时不可写', () => {
    expect(canWriteProject(['project:write:own'], undefined, 7)).toBe(false);
    expect(canWriteProject(['project:write:own'], 0, 0)).toBe(false);
  });

  it('两个写权限点都没有时不可写', () => {
    expect(canWriteProject(['project:read'], 7, 7)).toBe(false);
    expect(canWriteProject([], 7, 7)).toBe(false);
  });
});

// uid shared 层总出口(双门户共享,禁止宿主环境读取(import.meta.env、localStorage、SSO 深链))。
export * from './client';
export * from './contract';
export * from './format';
export * from './permissions';
export * from './resources';
export { SHARED_VERSION } from './version';

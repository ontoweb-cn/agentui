/**
 * 系统级能力解析（features）。
 *
 * 统一认证能力默认关闭，只有显式 INTELLECT_AUTH_ENABLED=true 且
 * hiedu 断言代理配置完整时才放行；任一条件不满足一律 false（fail-closed）。
 *
 * 解析结果在进程内缓存：环境变量与密钥在进程生命周期内不变，
 * 避免每次请求重复解析 PEM。
 */

import { loadHieduConfig } from './hiedu-assertion';
import type { HieduConfigResult } from './hiedu-assertion';
import { loadAihubConfig } from './aihub-assertion';
import type { AihubConfigResult } from './aihub-assertion';
import { loadKgConfig } from './kg-config';
import type { KgConfigResult } from './kg-config';
import type { Features } from '../types/features';

export type HieduConfigLoader = (
  env: NodeJS.ProcessEnv,
) => HieduConfigResult;

export type AihubConfigLoader = (
  env: NodeJS.ProcessEnv,
) => AihubConfigResult;

export type KgConfigLoader = (env: NodeJS.ProcessEnv) => KgConfigResult;

function isEnabledFlag(value: string | undefined): boolean {
  return (value ?? '').trim().toLowerCase() === 'true';
}

/**
 * 纯函数解析（供测试注入 env / config loader）。
 */
export function resolveFeatures(
  env: NodeJS.ProcessEnv = process.env,
  configLoader: HieduConfigLoader = loadHieduConfig,
  aihubLoader: AihubConfigLoader = loadAihubConfig,
  kgLoader: KgConfigLoader = loadKgConfig,
): Features {
  const enabled = isEnabledFlag(env.INTELLECT_AUTH_ENABLED);
  const aihubEnabled = isEnabledFlag(env.AIHUB_ENABLED);
  const kgEnabled = isEnabledFlag(env.ONTOWEB_KG_ENABLED);
  return {
    'intellect-auth': enabled && configLoader(env).ok,
    aihub: aihubEnabled && aihubLoader(env).ok,
    kg: kgEnabled && kgLoader(env).ok,
  };
}

let cachedFeatures: Features | undefined;

/** 生产用：进程内缓存的能力结果。 */
export function getFeatures(): Features {
  cachedFeatures ??= resolveFeatures();
  return cachedFeatures;
}

/** 测试用：清除进程内缓存。 */
export function resetFeaturesCacheForTests(): void {
  cachedFeatures = undefined;
}

/** 总闸判定：false 时 hiedu 代理与内置页面同时不可用。 */
export function isIntellectAuthEnabled(): boolean {
  return getFeatures()['intellect-auth'];
}

/** aihub 总闸判定：false 时「资源」入口与代理同时不可用。 */
export function isAihubEnabled(): boolean {
  return getFeatures().aihub;
}

/** kg 总闸判定：false 时「知识图谱」入口与 `/api/bff/kg/*` 代理同时不可用。 */
export function isKgEnabled(): boolean {
  return getFeatures().kg;
}

/** kg 关闭原因（仅用于埋点/启动诊断，不对外暴露）。 */
export type KgDisabledReason = 'flag_disabled' | 'config_invalid';

export interface KgFeatureDiagnostics {
  enabled: boolean;
  reason?: KgDisabledReason;
}

/**
 * kg 解析结果 + 失败原因（集成方案 §7：启动日志需打印原因）。
 * 与 `resolveFeatures` 同一判定口径：先看开关，再看配置完整性（fail-closed）。
 */
export function describeKgFeature(
  env: NodeJS.ProcessEnv = process.env,
  kgLoader: KgConfigLoader = loadKgConfig,
): KgFeatureDiagnostics {
  if (!isEnabledFlag(env.ONTOWEB_KG_ENABLED)) {
    return { enabled: false, reason: 'flag_disabled' };
  }
  return kgLoader(env).ok
    ? { enabled: true }
    : { enabled: false, reason: 'config_invalid' };
}

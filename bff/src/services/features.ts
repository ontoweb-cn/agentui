/**
 * 系统级能力解析（features）。
 *
 * 统一认证能力默认关闭，只有显式 INTELLECT_AUTH_ENABLED=true 且
 * hiedu 断言代理配置完整时才放行；任一条件不满足一律 false（fail-closed）。
 *
 * 例外：AIHub 缺省开启（未设置 AIHUB_ENABLED 视为 true），显式 false 才关闭；
 * 但代理/断言配置不完整时仍为 false（fail-closed），因此缺省值不会让未配置的
 * 部署暴露接口。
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
import { loadTgcAihubConfig } from './tgc-aihub-config';
import type { TgcAihubConfigResult } from './tgc-aihub-config';
import { loadAistackConfig } from './aistack-config';
import type { AistackConfigResult } from './aistack-config';
import type { Features } from '../types/features';

export type HieduConfigLoader = (
  env: NodeJS.ProcessEnv,
) => HieduConfigResult;

export type AihubConfigLoader = (
  env: NodeJS.ProcessEnv,
) => AihubConfigResult;

export type KgConfigLoader = (env: NodeJS.ProcessEnv) => KgConfigResult;

export type TgcAihubConfigLoader = (
  env: NodeJS.ProcessEnv,
) => TgcAihubConfigResult;

export type AistackConfigLoader = (
  env: NodeJS.ProcessEnv,
) => AistackConfigResult;

function isEnabledFlag(value: string | undefined): boolean {
  return (value ?? '').trim().toLowerCase() === 'true';
}

/**
 * 缺省开启的开关：未设置（undefined/空串）视为 true，仅显式配置其他值时关闭。
 * 目前仅用于 AIHUB_ENABLED；其余能力保持 isEnabledFlag 的显式开启语义。
 */
function isEnabledByDefault(value: string | undefined): boolean {
  const normalized = (value ?? '').trim().toLowerCase();
  return normalized === '' || normalized === 'true';
}

/**
 * 纯函数解析（供测试注入 env / config loader）。
 */
export function resolveFeatures(
  env: NodeJS.ProcessEnv = process.env,
  configLoader: HieduConfigLoader = loadHieduConfig,
  aihubLoader: AihubConfigLoader = loadAihubConfig,
  kgLoader: KgConfigLoader = loadKgConfig,
  tgcAihubLoader: TgcAihubConfigLoader = loadTgcAihubConfig,
  aistackLoader: AistackConfigLoader = loadAistackConfig,
): Features {
  const enabled = isEnabledFlag(env.INTELLECT_AUTH_ENABLED);
  const aihubEnabled = isEnabledByDefault(env.AIHUB_ENABLED);
  const kgEnabled = isEnabledFlag(env.ONTOWEB_KG_ENABLED);
  const tgcAihubEnabled = isEnabledFlag(env.TGC_AIHUB_ENABLED);
  const aistackEnabled = isEnabledFlag(env.AISTACK_ENABLED);
  return {
    'intellect-auth': enabled && configLoader(env).ok,
    aihub: aihubEnabled && aihubLoader(env).ok,
    kg: kgEnabled && kgLoader(env).ok,
    tgcAihub: tgcAihubEnabled && tgcAihubLoader(env).ok,
    aistack: aistackEnabled && aistackLoader(env).ok,
  };
}

let cachedFeatures: Features | undefined;

/**
 * kg 上游探测结果（启动 + 周期探测写入）。
 * 配置只能保证 baseUrl 语法合法；地址填错/跨宿主时会出现「入口可见但代理全 503」，
 * 因此探测失败时整体关闭 kg（入口隐藏、代理 404），恢复后自动放开。
 */
let kgProbeFailed = false;

export function setKgProbeFailed(failed: boolean): void {
  kgProbeFailed = failed;
}

export function isKgProbeFailed(): boolean {
  return kgProbeFailed;
}

/** 生产用：进程内缓存的能力结果（叠加运行时探测结果）。 */
export function getFeatures(): Features {
  cachedFeatures ??= resolveFeatures();
  return kgProbeFailed ? { ...cachedFeatures, kg: false } : cachedFeatures;
}

/** 测试用：清除进程内缓存。 */
export function resetFeaturesCacheForTests(): void {
  cachedFeatures = undefined;
  kgProbeFailed = false;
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

/** tgc-aihub 总闸判定：false 时 `/api/bff/tgc-aihub/*` 代理整段不可用。 */
export function isTgcAihubEnabled(): boolean {
  return getFeatures().tgcAihub;
}

/** tgc-aihub 关闭原因（仅用于埋点/启动诊断，不对外暴露）。 */
export type TgcAihubDisabledReason = 'flag_disabled' | 'config_invalid';

export interface TgcAihubFeatureDiagnostics {
  enabled: boolean;
  reason?: TgcAihubDisabledReason;
}

/**
 * tgc-aihub 解析结果 + 失败原因。与 `resolveFeatures` 同一判定口径：
 * 先看开关，再看配置完整性。
 */
export function describeTgcAihubFeature(
  env: NodeJS.ProcessEnv = process.env,
  tgcAihubLoader: TgcAihubConfigLoader = loadTgcAihubConfig,
): TgcAihubFeatureDiagnostics {
  if (!isEnabledFlag(env.TGC_AIHUB_ENABLED)) {
    return { enabled: false, reason: 'flag_disabled' };
  }
  if (!tgcAihubLoader(env).ok) {
    return { enabled: false, reason: 'config_invalid' };
  }
  return { enabled: true };
}

/** aistack 总闸判定：false 时 `/api/bff/aistack/*` 代理整段不可用。 */
export function isAistackEnabled(): boolean {
  return getFeatures().aistack;
}

/** aistack 关闭原因（仅用于埋点/启动诊断，不对外暴露）。 */
export type AistackDisabledReason = 'flag_disabled' | 'config_invalid';

export interface AistackFeatureDiagnostics {
  enabled: boolean;
  reason?: AistackDisabledReason;
}

/**
 * aistack 解析结果 + 失败原因。与 `resolveFeatures` 同一判定口径：
 * 先看开关，再看配置完整性（baseUrl + 服务账号 API Key）。
 */
export function describeAistackFeature(
  env: NodeJS.ProcessEnv = process.env,
  aistackLoader: AistackConfigLoader = loadAistackConfig,
): AistackFeatureDiagnostics {
  if (!isEnabledFlag(env.AISTACK_ENABLED)) {
    return { enabled: false, reason: 'flag_disabled' };
  }
  if (!aistackLoader(env).ok) {
    return { enabled: false, reason: 'config_invalid' };
  }
  return { enabled: true };
}

/** kg 关闭原因（仅用于埋点/启动诊断，不对外暴露）。 */
export type KgDisabledReason =
  | 'flag_disabled'
  | 'config_invalid'
  | 'probe_failed';

export interface KgFeatureDiagnostics {
  enabled: boolean;
  reason?: KgDisabledReason;
}

/**
 * kg 解析结果 + 失败原因（集成方案 §7：启动日志需打印原因）。
 * 与 `resolveFeatures` 同一判定口径：先看开关，再看配置完整性，最后看运行时探测。
 */
export function describeKgFeature(
  env: NodeJS.ProcessEnv = process.env,
  kgLoader: KgConfigLoader = loadKgConfig,
): KgFeatureDiagnostics {
  if (!isEnabledFlag(env.ONTOWEB_KG_ENABLED)) {
    return { enabled: false, reason: 'flag_disabled' };
  }
  if (!kgLoader(env).ok) {
    return { enabled: false, reason: 'config_invalid' };
  }
  return kgProbeFailed
    ? { enabled: false, reason: 'probe_failed' }
    : { enabled: true };
}

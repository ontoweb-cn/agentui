/**
 * 系统级能力解析（features）。
 *
 * 统一身份门户与 AIHub 均缺省开启（未设置对应开关视为 true），显式 false 才关闭；
 * 且代理/断言配置完整时才放行，任一条件不满足一律 false（fail-closed），
 * 因此缺省值不会让未配置的部署暴露接口。
 *
 * 解析结果在进程内缓存：环境变量与密钥在进程生命周期内不变，
 * 避免每次请求重复解析 PEM。
 */

import type { Features } from '../types/features';
import type { AihubConfigResult } from './aihub-assertion';
import { loadAihubConfig } from './aihub-assertion';
import type { AistackConfigResult } from './aistack-config';
import { loadAistackConfig } from './aistack-config';
import type { KgConfigResult } from './kg-config';
import { loadKgConfig } from './kg-config';
import { resolveServiceEnabledFlag } from './system-services-resolve';
import type { TgcAihubConfigResult } from './tgc-aihub-config';
import { loadTgcAihubConfig } from './tgc-aihub-config';
import type { UidConfigResult } from './uid-assertion';
import { loadUidConfig } from './uid-assertion';

export type UidConfigLoader = (env: NodeJS.ProcessEnv) => UidConfigResult;

export type AihubConfigLoader = (env: NodeJS.ProcessEnv) => AihubConfigResult;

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
 * 目前用于 INTELLECT_UID_ENABLED 与 AIHUB_ENABLED；其余能力保持 isEnabledFlag
 * 的显式开启语义。
 */
function isEnabledByDefault(value: string | undefined): boolean {
  const normalized = (value ?? '').trim().toLowerCase();
  return normalized === '' || normalized === 'true';
}

function isAidevopsConfigured(env: NodeJS.ProcessEnv): boolean {
  if (!isEnabledFlag(env.AIDEVOPS_ENABLED)) return false;
  const rawBaseUrl = env.AIDEVOPS_BASE_URL?.trim();
  if (!rawBaseUrl) return false;
  try {
    const url = new URL(rawBaseUrl);
    if (!['http:', 'https:'].includes(url.protocol)) return false;
  } catch {
    return false;
  }
  // 凭据口径与 routes/aidevops.ts 的 authHeader 保持一致：M2M 服务账号
  // （client_credentials，生产主用）优先，用户名口令会话仅作联调回落。
  // 只要求口令凭据会让切换 M2M 后的部署整体关闭 aidevops（数据专区被隐藏）。
  const hasServiceCredentials = Boolean(
    env.AIDEVOPS_CLIENT_ID?.trim() && env.AIDEVOPS_CLIENT_SECRET?.trim(),
  );
  const hasSessionCredentials = Boolean(
    env.AIDEVOPS_USERNAME?.trim() && env.AIDEVOPS_PASSWORD?.trim(),
  );
  return hasServiceCredentials || hasSessionCredentials;
}

/**
 * 纯函数解析（供测试注入 env / config loader）。
 */
export function resolveFeatures(
  env: NodeJS.ProcessEnv = process.env,
  configLoader: UidConfigLoader = loadUidConfig,
  aihubLoader: AihubConfigLoader = loadAihubConfig,
  kgLoader: KgConfigLoader = loadKgConfig,
  tgcAihubLoader: TgcAihubConfigLoader = loadTgcAihubConfig,
  aistackLoader: AistackConfigLoader = loadAistackConfig,
): Features {
  const uidEnabled = isEnabledByDefault(env.INTELLECT_UID_ENABLED);
  const aihubEnabled = isEnabledByDefault(env.AIHUB_ENABLED);
  const kgEnabled = isEnabledFlag(env.ONTOWEB_KG_ENABLED);
  const tgcAihubEnabled = isEnabledFlag(env.TGC_AIHUB_ENABLED);
  // 配置中心 P1:aistack 开关走解析层(显式 env > 注册表 runtimeParams.enabled > 默认关)。
  // 其余开关维持 isEnabledFlag 原语义,UI 值待 P2 逐个接通。
  const aistackEnabled = resolveServiceEnabledFlag('aistack', env);
  return {
    'intellect-uid': uidEnabled && configLoader(env).ok,
    aihub: aihubEnabled && aihubLoader(env).ok,
    kg: kgEnabled && kgLoader(env).ok,
    tgcAihub: tgcAihubEnabled && tgcAihubLoader(env).ok,
    aistack: aistackEnabled && aistackLoader(env).ok,
    aidevops: isAidevopsConfigured(env),
    // 网关托管模型供应商面板开关（评审 2026-12-12 P2）：与 index.ts 的
    // llm-proxy 条件挂载同一判定，保证「面板可见 ⇔ 转发路由已挂载」。
    gatewayModelProviders:
      (env.BFF_MODEL_PROVIDER_SOURCE ?? 'rag').trim().toLowerCase() ===
      'gateway',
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
  resetFeaturesCache();
}

/**
 * 受控缓存失效（配置中心 P1，评审 R6/D8）：系统服务页保存配置后同步调用，
 * 使 features 门控即时反映新配置（含 kgProbeFailed 连带状态）。
 * 不暴露 HTTP 端点——只由保存动作内联触发。
 */
export function resetFeaturesCache(): void {
  cachedFeatures = undefined;
  kgProbeFailed = false;
}

/** 总闸判定：false 时 uid 代理与内置页面同时不可用。 */
export function isUidEnabled(): boolean {
  return getFeatures()['intellect-uid'];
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

/** Aidevops 总闸：关闭时数据菜单与 `/api/bff/aidevops/*` 均不可用。 */
export function isAidevopsEnabled(): boolean {
  return getFeatures().aidevops;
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

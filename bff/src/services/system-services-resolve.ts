/**
 * 系统服务解析层(配置中心 P1,方案 §15.1/§15.2)。
 *
 * 优先级硬规则:**显式 env > 本页配置(UI) > 默认值**。
 * 「显式 env」= `process.env.X` 存在且 trim 后非空——代码内默认值(如
 * AIDEVOPS_BASE_URL 的 127.0.0.1:5566)属于隐式默认,UI 值可接管。
 *
 * 密钥的同步可见性:token-vault 读取是异步的,而 loadAistackConfig /
 * resolveFeatures 是同步链路。因此 vault 写入时同步维护一份**内存镜像**
 * (uiSecretCache),启动时 hydrateSystemServiceSecrets() 从 vault 水合。
 * 镜像只保存"已配置"事实与值;vault 仍是唯一持久层,镜像可随时重建。
 *
 * 硬验收 A11:无 UI 值时所有解析结果与既有 env 行为完全一致。
 */

import type { ITokenVault } from './token-vault';
import {
  SYSTEM_SERVICE_IDS,
  systemServicesStore,
  type SystemServiceId,
} from './system-services-store';

// ---------------------------------------------------------------------------
// 显式 env 判定(§15.2)
// ---------------------------------------------------------------------------

/** trim 后非空才算显式设置;空串/未设置 = 隐式默认,UI 值可接管。 */
export function isExplicitEnv(value: string | undefined): boolean {
  return (value ?? '').trim() !== '';
}

// ---------------------------------------------------------------------------
// 每服务 runtimeParams 白名单(P1 仅 aistack 需要 enabled;其余服务 P2 按需扩)
// ---------------------------------------------------------------------------

export const RUNTIME_PARAM_WHITELIST: Record<
  SystemServiceId,
  readonly string[]
> = {
  team: [],
  'kb-app': [],
  rag: [],
  dsl: [],
  mem: [],
  aistack: ['enabled'],
  aidevops: [],
};

export function isRuntimeParamAllowed(
  id: SystemServiceId,
  key: string,
): boolean {
  return RUNTIME_PARAM_WHITELIST[id].includes(key);
}

// ---------------------------------------------------------------------------
// 密钥内存镜像(vault 的同步视图)
// ---------------------------------------------------------------------------

/** vault 句柄命名空间,避免与 harness backend id 冲突。 */
export const SYSTEM_SERVICE_SECRET_PREFIX = 'system-service';

export function systemServiceSecretRef(id: SystemServiceId): string {
  return `${SYSTEM_SERVICE_SECRET_PREFIX}:${id}`;
}

const uiSecretCache = new Map<SystemServiceId, string>();

/** 保存密钥后同步更新镜像(值只驻内存,持久层在 vault)。 */
export function setUiSecret(id: SystemServiceId, value: string): void {
  uiSecretCache.set(id, value);
}

export function clearUiSecret(id: SystemServiceId): void {
  uiSecretCache.delete(id);
}

/** 单测用:清空镜像(模块级单例,用例间必须复位)。 */
export function __resetUiSecretsForTest(): void {
  uiSecretCache.clear();
}

/** 同步读取镜像;未水合/未配置返回空串。 */
export function getUiSecret(id: SystemServiceId): string {
  return uiSecretCache.get(id) ?? '';
}

/**
 * 启动水合:store 中带 secretRef 的服务从 vault 读回密钥填充镜像。
 * 在 BFF 开始监听前后尽快完成(store 载入链内 await);vault 读取失败按
 * "未配置"处理(fail-closed),不阻塞启动,但打警告以便发现 vault 与数据文件漂移。
 * @returns 成功水合的密钥数量。
 */
export async function hydrateSystemServiceSecrets(
  vault: Pick<ITokenVault, 'getCredentials'>,
  store: typeof systemServicesStore = systemServicesStore,
): Promise<number> {
  let hydrated = 0;
  for (const id of SYSTEM_SERVICE_IDS) {
    const record = store.get(id);
    if (!record.secretRef) continue;
    try {
      const credential = await vault.getCredentials(record.secretRef);
      if (credential && credential.kind === 'bearer-token' && credential.token) {
        uiSecretCache.set(id, credential.token);
        hydrated += 1;
      } else {
        console.warn(
          `[system-services-resolve] secretRef "${record.secretRef}" has no usable credential; treating as unconfigured`,
        );
      }
    } catch (err) {
      console.warn(
        `[system-services-resolve] failed to hydrate secret for "${id}": ${(err as Error).message}`,
      );
    }
  }
  return hydrated;
}

// ---------------------------------------------------------------------------
// aistack 解析(P1 唯一接通服务)
// ---------------------------------------------------------------------------

export interface AistackResolvedParam {
  value: string;
  source: 'env' | 'ui' | 'default';
}

function resolveWithSource(
  envValue: string | undefined,
  uiValue: string,
  defaultValue: string,
): AistackResolvedParam {
  if (isExplicitEnv(envValue)) {
    return { value: (envValue ?? '').trim(), source: 'env' };
  }
  if (uiValue) {
    return { value: uiValue, source: 'ui' };
  }
  return { value: defaultValue, source: 'default' };
}

/**
 * aistack 三个关键参数的生效值与来源。
 * baseUrl:registry.baseUrl(UI)/env;enabled:runtimeParams.enabled(UI)/env。
 * 密钥:vault 镜像(UI)/env;值为空串表示未配置。
 */
export function resolveAistackSettings(
  env: NodeJS.ProcessEnv = process.env,
  store: typeof systemServicesStore = systemServicesStore,
): {
  baseUrl: AistackResolvedParam;
  apiKey: AistackResolvedParam;
  enabled: AistackResolvedParam;
} {
  const record = store.get('aistack');
  const enabledUi = (record.runtimeParams?.enabled ?? '').trim();
  return {
    baseUrl: resolveWithSource(env.AISTACK_BASE_URL, record.baseUrl, ''),
    apiKey: resolveWithSource(
      env.AISTACK_API_KEY,
      getUiSecret('aistack'),
      '',
    ),
    enabled: resolveWithSource(
      env.AISTACK_ENABLED,
      enabledUi,
      'false',
    ),
  };
}

/**
 * 各服务「能力总闸」env 键登记表(代码评审 CR-5):
 * env 键形态不可由服务 id 推导(kg→ONTOWEB_KG_ENABLED、uid→INTELLECT_UID_ENABLED),
 * 因此**显式登记**,未登记的服务禁止调用 resolveServiceEnabledFlag——
 * P2 接通哪个服务就在这里登记哪个,误用直接抛错而不是静默判 false。
 */
export const SERVICE_ENABLED_ENV_KEYS = {
  aistack: 'AISTACK_ENABLED',
} as const satisfies Partial<Record<SystemServiceId, string>>;

/**
 * 通用启用判定:显式 env 优先,其次 runtimeParams.enabled('true'),默认关闭。
 * 与 isEnabledFlag 语义对齐(仅字面 'true' 为开),避免两套布尔口径。
 * 仅允许登记在 SERVICE_ENABLED_ENV_KEYS 中的服务调用,否则抛错(防误用)。
 */
export function resolveServiceEnabledFlag(
  id: SystemServiceId,
  env: NodeJS.ProcessEnv = process.env,
  store: typeof systemServicesStore = systemServicesStore,
): boolean {
  const envKey =
    SERVICE_ENABLED_ENV_KEYS[id as keyof typeof SERVICE_ENABLED_ENV_KEYS];
  if (!envKey) {
    throw new Error(
      `resolveServiceEnabledFlag: no env key registered for "${id}" (register it in SERVICE_ENABLED_ENV_KEYS)`,
    );
  }
  const envValue = env[envKey];
  if (isExplicitEnv(envValue)) {
    return (envValue ?? '').trim().toLowerCase() === 'true';
  }
  const uiValue = (store.get(id).runtimeParams?.enabled ?? '').trim();
  return uiValue.toLowerCase() === 'true';
}

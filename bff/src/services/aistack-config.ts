/**
 * AIStack（GPUStack 内部 fork，模型服务 MaaS）代理配置解析。
 *
 * 对接目标：intellect-aistack（`https://ai.wust.edu.cn/aistack`，生产）。
 * - 管理面 `/v2/*`：模型部署/目录/路由(上下架)/实例/文件/提供商(外部模型)/评测/用量，
 *   鉴权用**服务账号 API Key**（BFF 代持，`Authorization: Bearer sk-…`）；
 * - 推理面 `/v1/*`（OpenAI 兼容）暂不在此代理（Playground 演进时另行设计 SSE 通道）。
 *
 * 与 kg/tgc-aihub-config 同构：只校验 env 完整性（开关判定在 resolveFeatures），
 * 不做网络探测——探测属代理层（失败即 503 + 熔断）。
 *
 * 缺失/非法一律结构化失败（fail-closed），上层据此使 `features.aistack=false`。
 * base_url 允许携带 base_path（生产为 `/aistack` 子路径部署），拼接后为
 * `${base}/v2/...`；凭据不得内嵌 URL。
 */

import { resolveAistackSettings } from './system-services-resolve';

export type AistackConfigFailureCode = 'AISTACK_PROXY_MISCONFIGURED';

export interface AistackConfig {
  /** 去掉末尾斜杠的 http(s) 基地址（可含子路径 base_path） */
  baseUrl: string;
  /** 只读服务账号 API Key（所有已登录用户的默认上游身份） */
  apiKey: string;
  /** 管理面服务账号 API Key（仅全局管理员角色使用）；缺省时回落到 apiKey */
  adminApiKey?: string;
}

export type AistackConfigResult =
  | { ok: true; config: AistackConfig }
  | {
      ok: false;
      statusCode: 503;
      error: AistackConfigFailureCode;
      message: string;
    };

function misconfigured(message: string): AistackConfigResult {
  return {
    ok: false,
    statusCode: 503,
    error: 'AISTACK_PROXY_MISCONFIGURED',
    message,
  };
}

/** 解析 AIStack 代理配置；缺失一律结构化失败，由 features 解析为 false。
 *
 * 配置中心 P1：baseUrl/APIKey 走解析层（显式 env > 系统服务页 UI 值 > 默认）。
 * 开关（enabled）不在本函数判定——与既有职责划分一致，由 resolveFeatures
 * 的 `resolveServiceEnabledFlag('aistack')` 组合。env 显式设置时行为与既有
 * 版本完全一致（硬验收 A11）；管理面 Key 仍仅走 env（P2）。
 */
export function loadAistackConfig(
  env: NodeJS.ProcessEnv = process.env,
): AistackConfigResult {
  const resolved = resolveAistackSettings(env);
  const rawBaseUrl = resolved.baseUrl.value;
  if (!rawBaseUrl) {
    return misconfigured('AISTACK_BASE_URL is required for the aistack proxy');
  }

  let parsed: URL;
  try {
    parsed = new URL(rawBaseUrl);
  } catch {
    return misconfigured('AISTACK_BASE_URL must be a valid http(s) URL');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return misconfigured(
      `AISTACK_BASE_URL must use http(s), got ${parsed.protocol}`,
    );
  }
  // 凭据不得出现在 URL：会经日志/错误信息泄露（API Key 走独立 env）
  if (parsed.username || parsed.password) {
    return misconfigured('AISTACK_BASE_URL must not embed credentials');
  }
  // 查询/片段会污染代理拼接（baseUrl + 请求路径），一律拒绝；允许可选路径前缀
  if (parsed.search || parsed.hash) {
    return misconfigured(
      'AISTACK_BASE_URL must not contain query string or fragment',
    );
  }

  const apiKey = resolved.apiKey.value;
  if (!apiKey) {
    return misconfigured(
      'AISTACK_API_KEY is required (service-account API key for /v2 management API)',
    );
  }

  // 管理面 Key 可选：未配置时所有请求都用默认 Key（保持既有单 Key 行为）。
  const adminApiKey = (env.AISTACK_ADMIN_API_KEY ?? '').trim();

  return {
    ok: true,
    config: {
      baseUrl: rawBaseUrl.replace(/\/+$/, ''),
      apiKey,
      ...(adminApiKey ? { adminApiKey } : {}),
    },
  };
}

/**
 * 允许使用管理面 Key 的全局角色。
 *
 * 只认全局角色，不含 Team 级 `teamAdmin`：模型部署/提供商等管理面是组织级资源，
 * 团队管理员不应借团队身份拿到组织级 Key。
 */
export const AISTACK_ADMIN_KEY_ROLES: ReadonlySet<string> = new Set([
  'owner',
  'admin',
  'administrator',
  'super_admin',
  'superadmin',
]);

export type AistackKeyTier = 'admin' | 'read';

/**
 * 角色化 Key 池：按调用方全局角色选择上游服务账号 Key。
 *
 * - 管理员/所有者 → `AISTACK_ADMIN_API_KEY`（具备管理面权限的服务账号）；
 * - 其他角色、无会话或未配置管理 Key → `AISTACK_API_KEY`（只读服务账号）。
 *
 * 上游始终只看到服务账号身份，用户级归因仍由 BFF 审计日志承载。
 */
export function selectAistackApiKey(
  config: AistackConfig,
  role: string | undefined,
): { apiKey: string; tier: AistackKeyTier } {
  const normalized = (role ?? '').trim().toLowerCase();
  if (config.adminApiKey && AISTACK_ADMIN_KEY_ROLES.has(normalized)) {
    return { apiKey: config.adminApiKey, tier: 'admin' };
  }
  return { apiKey: config.apiKey, tier: 'read' };
}

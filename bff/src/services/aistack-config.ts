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

export type AistackConfigFailureCode = 'AISTACK_PROXY_MISCONFIGURED';

export interface AistackConfig {
  /** 去掉末尾斜杠的 http(s) 基地址（可含子路径 base_path） */
  baseUrl: string;
  /** 服务账号 API Key（BFF 代持，用于上游 /v2 管理面鉴权） */
  apiKey: string;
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

/** 解析 AIStack 代理配置；缺失一律结构化失败，由 features 解析为 false。 */
export function loadAistackConfig(
  env: NodeJS.ProcessEnv = process.env,
): AistackConfigResult {
  const rawBaseUrl = (env.AISTACK_BASE_URL ?? '').trim();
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

  const apiKey = (env.AISTACK_API_KEY ?? '').trim();
  if (!apiKey) {
    return misconfigured(
      'AISTACK_API_KEY is required (service-account API key for /v2 management API)',
    );
  }

  return {
    ok: true,
    config: { baseUrl: rawBaseUrl.replace(/\/+$/, ''), apiKey },
  };
}

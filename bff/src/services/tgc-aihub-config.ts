/**
 * tgc-aihub（AI 中台）代理配置解析（内置模块 `tgc-aihub` 的总闸依据）。
 *
 * 与 kg-config 同构：只校验 env 完整性（开关判定在 resolveFeatures），
 * 不做网络探测——探测属代理层（失败即 503 + 熔断），避免启动期网络依赖
 * 与 features 的进程内缓存失真。
 *
 * 上游为 tgc-aihub-backend（Go 工程，P2b 起建设）。缺省关闭：
 * TGC_AIHUB_ENABLED 未开启或 baseUrl 缺失/非法一律 fail-closed。
 */

export type TgcAihubConfigFailureCode = 'TGC_AIHUB_PROXY_MISCONFIGURED';

export interface TgcAihubConfig {
  /** 去掉末尾斜杠的 http(s) 基地址 */
  baseUrl: string;
}

export type TgcAihubConfigResult =
  | { ok: true; config: TgcAihubConfig }
  | {
      ok: false;
      statusCode: 503;
      error: TgcAihubConfigFailureCode;
      message: string;
    };

function misconfigured(message: string): TgcAihubConfigResult {
  return {
    ok: false,
    statusCode: 503,
    error: 'TGC_AIHUB_PROXY_MISCONFIGURED',
    message,
  };
}

/** 解析 tgc-aihub 代理配置；缺失一律结构化失败，由 features 解析为 false。 */
export function loadTgcAihubConfig(
  env: NodeJS.ProcessEnv = process.env,
): TgcAihubConfigResult {
  const rawBaseUrl = (env.TGC_AIHUB_BASE_URL ?? '').trim();
  if (!rawBaseUrl) {
    return misconfigured(
      'TGC_AIHUB_BASE_URL is required for the tgc-aihub proxy',
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(rawBaseUrl);
  } catch {
    return misconfigured('TGC_AIHUB_BASE_URL must be a valid http(s) URL');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return misconfigured(
      `TGC_AIHUB_BASE_URL must use http(s), got ${parsed.protocol}`,
    );
  }
  // 凭据不得出现在 URL：会经日志/错误信息泄露
  if (parsed.username || parsed.password) {
    return misconfigured('TGC_AIHUB_BASE_URL must not embed credentials');
  }
  // 查询/片段会污染代理拼接（baseUrl + 请求路径），一律拒绝；允许可选路径前缀
  if (parsed.search || parsed.hash) {
    return misconfigured(
      'TGC_AIHUB_BASE_URL must not contain query string or fragment',
    );
  }

  return {
    ok: true,
    config: { baseUrl: rawBaseUrl.replace(/\/+$/, '') },
  };
}

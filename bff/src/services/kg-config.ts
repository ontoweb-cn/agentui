/**
 * ONTOWEB-KG 代理配置解析（内置模块 `kg` 的总闸依据）。
 *
 * 与 aihub 同构：只校验 env 完整性（开关判定在 resolveFeatures），不做网络探测——
 * 探测属代理层（P2：失败即 503），避免启动期网络依赖与 features 的进程内缓存失真。
 *
 * 缺失/非法一律结构化失败（fail-closed），上层据此使 `features.kg=false`，
 * 「知识图谱」入口与 `/api/bff/kg/*` 代理同时不可用。
 */

export type KgConfigFailureCode = 'KG_PROXY_MISCONFIGURED';

export interface KgConfig {
  /** 去掉末尾斜杠的 http(s) 基地址 */
  baseUrl: string;
}

export type KgConfigResult =
  | { ok: true; config: KgConfig }
  | {
      ok: false;
      statusCode: 503;
      error: KgConfigFailureCode;
      message: string;
    };

function misconfigured(message: string): KgConfigResult {
  return {
    ok: false,
    statusCode: 503,
    error: 'KG_PROXY_MISCONFIGURED',
    message,
  };
}

/** 解析 ONTOWEB 代理配置；缺失一律结构化失败，由 features 解析为 false。 */
export function loadKgConfig(
  env: NodeJS.ProcessEnv = process.env,
): KgConfigResult {
  const rawBaseUrl = (env.ONTOWEB_KG_BASE_URL ?? '').trim();
  if (!rawBaseUrl) {
    return misconfigured('ONTOWEB_KG_BASE_URL is required for the kg proxy');
  }

  let parsed: URL;
  try {
    parsed = new URL(rawBaseUrl);
  } catch {
    return misconfigured('ONTOWEB_KG_BASE_URL must be a valid http(s) URL');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return misconfigured(
      `ONTOWEB_KG_BASE_URL must use http(s), got ${parsed.protocol}`,
    );
  }
  // 凭据不得出现在 URL：会经日志/错误信息泄露
  if (parsed.username || parsed.password) {
    return misconfigured('ONTOWEB_KG_BASE_URL must not embed credentials');
  }
  // 查询/片段会污染代理拼接（baseUrl + 请求路径），一律拒绝；允许可选路径前缀
  if (parsed.search || parsed.hash) {
    return misconfigured(
      'ONTOWEB_KG_BASE_URL must not contain query string or fragment',
    );
  }

  return {
    ok: true,
    config: { baseUrl: rawBaseUrl.replace(/\/+$/, '') },
  };
}

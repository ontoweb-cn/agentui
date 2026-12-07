/**
 * uid signer `POST /api/token/exchange` 客户端（unified-app-access §2.1）。
 *
 * 用途：AgentUI 登录后把 Casdoor access/id token 换成目标服务的 uid 断言。
 * 本模块只负责协议与错误归一化；具体按服务灰度由调用方（proxy/team/aistack
 * 适配器）在 Phase 2B 接入。
 */

export interface UidExchangeRequest {
  /** Casdoor access_token 或 id_token；只在内存中传递，不落日志。 */
  subjectToken: string;
  /** 目标服务 audience，例如 rag / dsl / mem / team / kb-app / aistack。 */
  aud: string;
}

export interface UidExchangeResult {
  assertion: string;
  tokenType: string;
  expiresIn: number;
  authVersion: number;
}

export class UidExchangeError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status: number, code: string) {
    super(message);
    this.name = 'UidExchangeError';
    this.status = status;
    this.code = code;
  }
}

export interface UidExchangeConfig {
  url: string;
  secret: string;
  timeoutMs?: number;
}

function readConfig(): UidExchangeConfig | null {
  const url = process.env.UID_SIGNER_EXCHANGE_URL?.trim() ?? '';
  const secret = process.env.UID_SIGNER_EXCHANGE_SECRET?.trim() ?? '';
  if (!url || !secret) return null;
  const timeout = Number(process.env.UID_SIGNER_EXCHANGE_TIMEOUT_MS ?? 5000);
  return {
    url,
    secret,
    timeoutMs: Number.isFinite(timeout) && timeout > 0 ? timeout : 5000,
  };
}

export function isUidExchangeConfigured(): boolean {
  return readConfig() !== null;
}

interface ExchangeResponseBody {
  assertion?: unknown;
  token_type?: unknown;
  expires_in?: unknown;
  auth_version?: unknown;
  error?: unknown;
  error_description?: unknown;
}

function parseBody(body: ExchangeResponseBody): UidExchangeResult {
  if (
    typeof body.assertion !== 'string' ||
    body.assertion.length === 0 ||
    typeof body.token_type !== 'string' ||
    typeof body.expires_in !== 'number' ||
    !Number.isFinite(body.expires_in) ||
    body.expires_in <= 0 ||
    typeof body.auth_version !== 'number' ||
    !Number.isFinite(body.auth_version)
  ) {
    throw new UidExchangeError('uid exchange response is malformed', 502, 'invalid_response');
  }
  return {
    assertion: body.assertion,
    tokenType: body.token_type,
    expiresIn: body.expires_in,
    authVersion: body.auth_version,
  };
}

/**
 * 换取 uid 断言。未配置 `UID_SIGNER_EXCHANGE_URL/SECRET` 时抛
 * `exchange_not_configured`，调用方应回退旧通道或返回明确错误。
 */
export async function exchangeUidAssertion(
  request: UidExchangeRequest,
  config: UidExchangeConfig | null = readConfig(),
  fetchImpl: typeof fetch = fetch,
): Promise<UidExchangeResult> {
  if (!config) {
    throw new UidExchangeError(
      'uid exchange is not configured',
      503,
      'exchange_not_configured',
    );
  }
  if (!request.subjectToken || !request.aud) {
    throw new UidExchangeError(
      'subjectToken and aud are required',
      400,
      'invalid_request',
    );
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.timeoutMs ?? 5000);
  let response: Response;
  try {
    response = await fetchImpl(config.url, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${config.secret}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        subject_token: request.subjectToken,
        subject_token_type: 'oidc',
        aud: request.aud,
      }),
      signal: controller.signal,
    });
  } catch (err) {
    throw new UidExchangeError(
      (err as Error).name === 'AbortError'
        ? 'uid exchange timed out'
        : 'uid exchange request failed',
      504,
      'exchange_unavailable',
    );
  } finally {
    clearTimeout(timer);
  }

  let body: ExchangeResponseBody = {};
  try {
    body = (await response.json()) as ExchangeResponseBody;
  } catch {
    throw new UidExchangeError(
      'uid exchange returned non-JSON',
      502,
      'invalid_response',
    );
  }

  if (!response.ok) {
    const code =
      typeof body.error === 'string' && body.error.length > 0
        ? body.error
        : `http_${response.status}`;
    const message =
      typeof body.error_description === 'string' && body.error_description.length > 0
        ? body.error_description
        : `uid exchange failed (${response.status})`;
    throw new UidExchangeError(message, response.status, code);
  }

  return parseBody(body);
}

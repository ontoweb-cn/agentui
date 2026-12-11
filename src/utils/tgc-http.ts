/**
 * tgc-aihub 前后端共用请求层。
 *
 * 评审 P2-F5/F6（镜像仓 d896888 同源移植）：任务中心与资源成员各自实现了一份
 * fetch/信封/超时逻辑，已经出现「一处补 Bearer、一处发裸 token」的行为差异
 * （members-api 的 `? token : token` 死三元）。这里收口 token 形态、超时、取消与
 * 信封解析，两个域只保留自己的错误类。
 */

/** 默认预算需大于 BFF 的上游读超时（60s），否则看不到 BFF 的降级结果。 */
export const TGC_API_TIMEOUT_MS = 65_000;

export interface ApiEnvelope {
  code?: string;
  message?: string;
  data?: unknown;
}

/** 把服务端/传输错误转成各域自己的错误类。 */
export type ApiErrorFactory = (
  message: string,
  code: string,
  status: number,
) => Error;

/** 从宿主会话中取令牌（BFF 主用 Cookie，这里只是兼容既有约定）。 */
function readAuthToken(): string | null {
  try {
    return localStorage.getItem('Authorization');
  } catch {
    return null;
  }
}

/** JWT 补 `Bearer ` 前缀；非 JWT（不透明 token）按原样发送。 */
function withBearer(token: string): string {
  const t = token.trim();
  if (/^Bearer\s/i.test(t)) return t;
  return t.split('.').length === 3 ? `Bearer ${t}` : t;
}

function buildHeaders(init: RequestInit): Headers {
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const token = readAuthToken();
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', withBearer(token));
  }
  return headers;
}

/**
 * 发请求并解信封，返回 `data`。
 *
 * - 超时与调用方取消都会 abort；调用方主动取消抛 `ABORTED`，页面据此静默忽略；
 *   超时抛 `TIMEOUT`（504）——两者不再混为同一个「请求超时」（评审 P2-F4/F5）；
 * - `data` 缺失视为契约错误（BAD_ENVELOPE），不再返回 `{}` 掩盖问题。
 */
export async function requestEnvelope<T>(
  url: string,
  init: RequestInit,
  makeError: ApiErrorFactory,
  timeoutMs: number = TGC_API_TIMEOUT_MS,
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const callerSignal = init.signal ?? undefined;
  const relayAbort = () => controller.abort();
  if (callerSignal) {
    if (callerSignal.aborted) controller.abort();
    else callerSignal.addEventListener('abort', relayAbort);
  }

  try {
    const response = await fetch(url, {
      ...init,
      headers: buildHeaders(init),
      credentials: 'include',
      signal: controller.signal,
    });
    const text = await response.text();
    let envelope: ApiEnvelope | null = null;
    try {
      envelope = text ? (JSON.parse(text) as ApiEnvelope) : null;
    } catch {
      envelope = null;
    }
    if (!response.ok || (envelope?.code && envelope.code !== 'OK')) {
      throw makeError(
        envelope?.message ?? response.statusText ?? '请求失败',
        envelope?.code ?? String(response.status),
        response.status,
      );
    }
    if (!envelope || envelope.data === undefined) {
      // 错误码恒用 BAD_ENVELOPE（不透传信封里的 'OK'，评审单测逼出的瑕疵）
      throw makeError('响应缺少 data 字段', 'BAD_ENVELOPE', response.status);
    }
    return envelope.data as T;
  } catch (error) {
    if ((error as { name?: string } | null)?.name === 'AbortError') {
      if (callerSignal?.aborted) {
        throw makeError('请求已取消', 'ABORTED', 0);
      }
      throw makeError('请求超时', 'TIMEOUT', 504);
    }
    // 评审 P3：网络层失败（断网/DNS/连接中断在 fetch 表现为 TypeError）归一为
    // 友好文案，不再把 "Failed to fetch" 英文原文透传到页面。
    if (error instanceof TypeError) {
      throw makeError('网络异常，请重试', 'NETWORK', 0);
    }
    throw error;
  } finally {
    clearTimeout(timer);
    callerSignal?.removeEventListener('abort', relayAbort);
  }
}

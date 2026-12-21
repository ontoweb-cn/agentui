/**
 * uid-identity-gap Phase 2 §4.2：adapter/proxy 链路的断言注入决策与「在位探测」。
 *
 * 门控：`BFF_ASSERTION_INJECT_RAG=true` 才工作（缺省关，灰度键）。
 * 前置：exchange 链解析 aud=kb-app 断言（与 /proxy/v1 同源），无 IdP 会话即返回 null。
 * 在位探测：登录账号在 uid 投影域是否有身份，决定「能不能注入」——断言通道的消费端
 * （kb ResolveUserID / rag claims / mem）对未绑定账号 fail-closed（401/403），BFF 侧
 * 降级安全（legacy 身份头仍在），因此未就绪一律不注入。探测用 BFF 自签断言（aud=uid）
 * 打 uid `/api/me/summary`：200=在位，403=未绑定，其它/网络失败=按未就绪处理并 WARN。
 * 探测结论按 `(backendId, memberId)` 缓存 5 分钟，避免每请求打 uid。
 *
 * probe 不可用（UID_AUTH_MODE≠gateway 等自签能力缺失）时同样不注入：宁可回到纯
 * legacy 头通道，也不注入未验证过在位性的断言（fail-safe）。
 */
import { randomUUID } from 'node:crypto';
import {
  loadUidConfig,
  signUidAssertion,
  type UidAssertionConfig,
  type UidConfigResult,
} from './uid-assertion';

/** 注入灰度键（缺省关）。 */
export function isUidInjectionEnabled(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  return (env.BFF_ASSERTION_INJECT_RAG ?? '').trim().toLowerCase() === 'true';
}

/** 注入目标 audience（与 /proxy/v1 的换取 aud 同一口径）。 */
export function uidInjectionAud(env: NodeJS.ProcessEnv = process.env): string {
  return (env.BFF_UID_ASSERTION_AUD_RAG ?? '').trim() || 'kb-app';
}

const PROBE_TTL_MS = 5 * 60_000;
const PROBE_CACHE_MAX = 2_000;
const PROBE_TIMEOUT_MS = 5_000;

type ProbeVerdict = 'ready' | 'unready';

const probeCache = new Map<string, { verdict: ProbeVerdict; at: number }>();

/** 单测用：清空探测缓存。 */
export function __resetUidInjectCacheForTest(): void {
  probeCache.clear();
}

export interface UidInjectDeps {
  enabled?: () => boolean;
  /** 缺省走真实 loadUidConfig；返回 not-ok 即视为 probe 不可用。 */
  loadConfig?: () => UidConfigResult;
  /** 缺省走真实 resolveUidAssertion（exchange 链）。 */
  resolveExchangeAssertion?: (
    sessionKey: string,
    aud: string,
  ) => Promise<string | null>;
  /** 缺省走真实 signUidAssertion（自签探测断言，aud=config.aud=uid）。 */
  signProbeAssertion?: (
    config: UidAssertionConfig,
    memberId: string,
    org: string,
    nowMs: number,
    idpSubject?: string,
    idpLogin?: string,
  ) => string | null;
  fetchImpl?: typeof fetch;
  now?: () => number;
}

function probeCacheKey(backendId: string, memberId: string): string {
  return `${backendId}:${memberId}`;
}

function cachedVerdict(key: string, nowMs: number): ProbeVerdict | null {
  const hit = probeCache.get(key);
  if (hit && nowMs - hit.at <= PROBE_TTL_MS) return hit.verdict;
  if (hit) probeCache.delete(key);
  return null;
}

function storeVerdict(key: string, verdict: ProbeVerdict, nowMs: number): void {
  if (probeCache.size >= PROBE_CACHE_MAX) probeCache.clear();
  probeCache.set(key, { verdict, at: nowMs });
}

/**
 * 解析可注入断言；返回 null 表示本请求不注入（调用方保持纯身份头/服务令牌通道）。
 *
 * @param sessionKey IdP 会话键（bff_idp_session cookie 值）；空 = 无 IdP 会话
 * @param memberId   服务端解析的 intellect-team member id（sub=intellect:{memberId}）
 * @param backendId  租户 id（探测缓存维度，与 X-Backend-Id 同口径，缺省 '0'）
 * @param idpSubject/idpLogin 自签探测断言的 IdP 线索（与 /uid 代理同源语义）
 */
export async function resolveInjectableUidAssertion(
  sessionKey: string | undefined,
  memberId: string | undefined,
  backendId: string = '0',
  idpSubject?: string,
  idpLogin?: string,
  deps: UidInjectDeps = {},
): Promise<string | null> {
  const now = deps.now ?? Date.now;
  const nowMs = now();
  const enabled = deps.enabled ?? (() => isUidInjectionEnabled());
  if (!enabled()) return null;
  if (!sessionKey || !memberId) return null;

  const aud = uidInjectionAud();
  const key = probeCacheKey(backendId, memberId);
  const cached = cachedVerdict(key, nowMs);
  if (cached === 'unready') return null;

  const resolveExchangeAssertion =
    deps.resolveExchangeAssertion ?? defaultResolveExchangeAssertion;
  const assertion = await resolveExchangeAssertion(sessionKey, aud);
  if (!assertion) return null;
  if (cached === 'ready') return assertion;

  const verdict = await probeUidPresence(
    memberId,
    idpSubject,
    idpLogin,
    nowMs,
    deps,
  );
  storeVerdict(key, verdict, nowMs);
  if (verdict !== 'ready') return null;
  return assertion;
}

async function defaultResolveExchangeAssertion(
  sessionKey: string,
  aud: string,
): Promise<string | null> {
  const { resolveUidAssertion } = await import('./uid-assertion-exchange');
  return resolveUidAssertion(sessionKey, aud);
}

/** 探测登录账号在 uid 投影域的在位性；任何不确定性都按 unready 处理。 */
async function probeUidPresence(
  memberId: string,
  idpSubject: string | undefined,
  idpLogin: string | undefined,
  nowMs: number,
  deps: UidInjectDeps,
): Promise<ProbeVerdict> {
  const loadConfig = deps.loadConfig ?? (() => loadUidConfig());
  const config = loadConfig();
  if (!config.ok || !config.config) {
    console.warn(
      '[uid-inject] probe unavailable (uid config not ok); skip injection',
    );
    return 'unready';
  }
  const sign = deps.signProbeAssertion ?? defaultSignProbeAssertion;
  const assertion = sign(
    config.config,
    memberId,
    config.config.org,
    nowMs,
    idpSubject,
    idpLogin,
  );
  if (!assertion) {
    console.warn('[uid-inject] probe assertion signing failed; skip injection');
    return 'unready';
  }
  const fetchImpl = deps.fetchImpl ?? fetch;
  try {
    const probeUrl = new URL(
      'api/me/summary',
      config.config.baseUrl,
    ).toString();
    const res = await fetchImpl(probeUrl, {
      method: 'GET',
      headers: {
        'X-UID-Assertion': assertion,
        'X-Request-Id': randomUUID(),
      },
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
    });
    if (res.status === 200) return 'ready';
    if (res.status === 403) {
      // 未绑定（external_identity 缺失/人员未就绪）：投影域无身份，不注入。
      return 'unready';
    }
    console.warn(
      `[uid-inject] probe unexpected status ${res.status}; treat as unready`,
    );
    return 'unready';
  } catch (err) {
    console.warn(
      `[uid-inject] probe failed: ${(err as Error).message}; treat as unready`,
    );
    return 'unready';
  }
}

function defaultSignProbeAssertion(
  config: UidAssertionConfig,
  memberId: string,
  org: string,
  nowMs: number,
  idpSubject?: string,
  idpLogin?: string,
): string | null {
  try {
    return signUidAssertion({
      config,
      memberId,
      org,
      nowMs,
      idpSubject,
      idpLogin,
    }).assertion;
  } catch (err) {
    console.warn(`[uid-inject] sign failed: ${(err as Error).message}`);
    return null;
  }
}

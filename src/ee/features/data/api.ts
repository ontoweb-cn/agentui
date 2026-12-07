import { bffPath } from '@/utils/bff-base';

export type MetadataDomain = 'tables' | 'metrics' | 'dimensions';

const API_BASE = bffPath('/aidevops');

const ENDPOINTS: Record<MetadataDomain, string> = {
  tables: 'metadata_table_modelview',
  metrics: 'metadata_metric_modelview',
  dimensions: 'dimension_table_modelview',
};

interface FabEnvelope {
  status?: number;
  message?: string;
  result?: {
    data?: unknown[];
    count?: number;
  };
}

async function request(path: string): Promise<FabEnvelope> {
  const headers = new Headers({ Accept: 'application/json' });
  try {
    const token = localStorage.getItem('Authorization');
    if (token) headers.set('Authorization', token);
  } catch {
    // localStorage 不可用时仍尝试 Cookie 会话。
  }
  const response = await fetch(`${API_BASE}${path}`, {
    credentials: 'include',
    headers,
  });
  const text = await response.text();
  let body: FabEnvelope | null = null;
  try {
    body = text ? (JSON.parse(text) as FabEnvelope) : null;
  } catch {
    body = null;
  }
  if (!response.ok || body?.status !== 0) {
    throw new Error(
      body?.message || `Aidevops 元数据请求失败（HTTP ${response.status}）`,
    );
  }
  return body;
}

export async function listMetadata(domain: MetadataDomain) {
  const body = await request(`/${ENDPOINTS[domain]}/api/`);
  const items = Array.isArray(body.result?.data) ? body.result.data : [];
  return {
    items: items as Record<string, unknown>[],
    total: Number(body.result?.count ?? items.length) || items.length,
  };
}

export async function getMetadata(domain: MetadataDomain, id: string) {
  const body = await request(
    `/${ENDPOINTS[domain]}/api/${encodeURIComponent(id)}`,
  );
  return (body.result ?? {}) as Record<string, unknown>;
}

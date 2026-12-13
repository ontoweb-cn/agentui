// T5 活体探针:rag-go v0.41.12 /api/v1/models 契约验证(在 BFF pod 内 node 执行)
// 用法: kubectl exec -i deploy/agentui -- node --input-type=module < probe-models.js <RAGGO_BASE> <PYTHON_BASE>
// 输出 JSON 到 stdout,重定向留痕。只读 GET,不改状态。
const raggo =
  process.argv[2] ||
  'http://intellect-rag-rag-go.intellect.svc.cluster.local:9382';
const py = process.argv[3] || process.env.INTELLECT_RAG_URL;
const REAL = {
  'X-Intellect-User': 'probe-user',
  'X-Intellect-Tenant': '00000000000000000000000000000000',
  'X-Intellect-Role': 'member',
};
const FAKE = {
  'X-Intellect-User': 'fake-probe-user',
  'X-Intellect-Tenant': 'ffffffffffffffffffffffffffffffff',
  'X-Intellect-Role': 'member',
};
const NOAUTH = {};
const KEYSET = [
  'model_type',
  'name',
  'provider_id',
  'provider_name',
  'instance_id',
  'instance_name',
];

async function hit(base, headers, qs = '') {
  const t0 = Date.now();
  try {
    const r = await fetch(`${base}/api/v1/models${qs}`, { headers });
    const body = await r.json().catch(() => null);
    return { status: r.status, ms: Date.now() - t0, body };
  } catch (e) {
    return {
      status: 'ERR',
      ms: Date.now() - t0,
      error: String(e.cause?.code || e.message),
    };
  }
}
function shape(body) {
  if (!body || typeof body !== 'object') return { kind: 'non-object' };
  const d = body.data;
  if (Array.isArray(d)) {
    const keys = d.length ? Object.keys(d[0]).sort() : [];
    return {
      kind: 'bare-array',
      count: d.length,
      firstKeys: keys,
      keyMatch: keys.length
        ? keys.every((k) => KEYSET.includes(k)) && keys.length === KEYSET.length
        : null,
    };
  }
  if (d && typeof d === 'object')
    return { kind: 'OBJECT-ENVELOPE(r33断裂原形)', keys: Object.keys(d) };
  return { kind: 'other', data: d };
}
const out = {};
out.raggo_real = await hit(raggo, REAL);
out.raggo_real.shape = shape(out.raggo_real.body);
out.raggo_fake_tenant = await hit(raggo, FAKE);
out.raggo_no_auth = await hit(raggo, NOAUTH);
out.raggo_type_embedding = await hit(raggo, REAL, '?type=embedding');
out.raggo_type_embedding.shape = shape(out.raggo_type_embedding.body);
if (py) {
  out.python_real = await hit(py, REAL);
  out.python_real.shape = shape(out.python_real.body);
}
console.log(JSON.stringify(out, null, 2));

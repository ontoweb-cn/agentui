-- rag-owner-sync 止血：企业租户 0000 给 Simon 工号账号（1302031）补 owner 行。
-- 形态对齐 owner 门查询空间：member_id 必须带 mem_ 前缀原样
-- （rag-go SetTenantDefaultModel 用 X-Intellect-User 原样值 = intellect-team member id）。
-- 幂等：ON CONFLICT DO NOTHING；可安全复跑。
-- 执行方式：本机 psql stdin 管道（跨 ssh 多语句禁止 -c 嵌套引号）。
--   ssh -p 2215 root@127.0.0.1 "kubectl -n intellect exec -i intellect-rag-postgres-0 -- \
--     psql -U intellect -d intellect_rag" < stopgap-owner-row.sql
INSERT INTO tenant_membership (id, tenant_id, member_id, role, create_time, update_time)
VALUES (
  md5(random()::text || clock_timestamp()::text),
  '00000000000000000000000000000000',
  'mem_968ab9af0c8f3e87',
  'owner',
  (extract(epoch from now()) * 1000)::bigint,
  (extract(epoch from now()) * 1000)::bigint
)
ON CONFLICT (tenant_id, member_id) DO NOTHING;

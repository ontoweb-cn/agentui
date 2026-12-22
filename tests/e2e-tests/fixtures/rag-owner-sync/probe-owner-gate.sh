#!/usr/bin/env bash
# rag-owner-sync 探针：owner 门放行/拒绝取证（R6 口径=API 探针替代浏览器）。
# 用法（本机发起，脚本经 stdin 送远端 bash 执行）：
#   ssh -p 2215 root@127.0.0.1 "bash -s -- GET  mem_968ab9af0c8f3e87 member"          < probe-owner-gate.sh
#   ssh -p 2215 root@127.0.0.1 "bash -s -- PATCH mem_968ab9af0c8f3e87 member '<json>'" < probe-owner-gate.sh
# 参数：$1=GET|PATCH  $2=X-Intellect-User 值  $3=X-Intellect-Role 值  $4=PATCH JSON 体（回选同值）
# 通道：集群内经 combined pod（facade 容器，有 curl）直连 rag-go ClusterIP:9382。
# 身份头=BFF 注入头忠实复刻（proxy.ts 唯一注入方）；生产 rag-go 无 RAG_GO_API_KEY
# （T6-a 决策），身份头即完整凭据，无需服务令牌。
set -uo pipefail

MODE="${1:?mode required}"; USER_ID="${2:?user required}"; ROLE="${3:?role required}"; BODY="${4:-}"
TENANT="00000000000000000000000000000000"
RAGGO="http://intellect-rag-rag-go.intellect.svc.cluster.local:9382"
# 动态取在跑的 combined pod（facade 容器，有 curl；rollout 后 pod 名会变）
POD=$(kubectl -n intellect get pod -l app.kubernetes.io/component=kb-app -o jsonpath='{.items[0].metadata.name}' 2>/dev/null)
[ -n "$POD" ] || POD=$(kubectl -n intellect get pods --field-selector=status.phase=Running -o name 2>/dev/null | grep -E 'intellect-rag-[a-f0-9]' | head -1 | sed 's|pod/||')
[ -n "$POD" ] || { echo "no combined pod found" >&2; exit 3; }
EXEC="kubectl -n intellect exec ${POD} -c facade --"

HDR=(-H "X-Intellect-User: ${USER_ID}" -H "X-Intellect-Tenant: ${TENANT}" -H "X-Intellect-Role: ${ROLE}")

do_get() {
  ${EXEC} curl -s -w '\n__HTTP__%{http_code}' "${HDR[@]}" "${RAGGO}/api/v1/models/default"
}

if [ "$MODE" = "GET" ]; then
  do_get
  exit 0
fi

[ -n "$BODY" ] || { echo "PATCH mode requires body" >&2; exit 2; }

echo "── GET before ──"
do_get; echo
echo "── PATCH (${USER_ID} role=${ROLE}) ──"
${EXEC} curl -s -w '\n__HTTP__%{http_code}' -X PATCH "${HDR[@]}" \
  -H 'Content-Type: application/json' \
  -d "${BODY}" \
  "${RAGGO}/api/v1/models/default"
echo
echo "── GET after ──"
do_get
echo

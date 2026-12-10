#!/usr/bin/env bash
# 发版后冒烟（部署侧只读检查）
# 用法: bash scripts/smoke-deploy.sh https://agentui.wust.edu.cn
set -euo pipefail

BASE="${1:-}"
if [ -z "$BASE" ]; then
  echo "用法: $0 <base-url>，例如 $0 https://agentui.wust.edu.cn" >&2
  exit 2
fi
BASE="${BASE%/}"

fail() { echo "✗ $1" >&2; exit 1; }
ok() { echo "✓ $1"; }

code=$(curl -sS -o /tmp/smoke-health.json -w '%{http_code}' --max-time 15 "$BASE/api/bff/health" || true)
[ "$code" = "200" ] || fail "health 期望 200，实际 $code"
grep -q '"status":"ok"' /tmp/smoke-health.json || fail "health 响应非 ok: $(cat /tmp/smoke-health.json)"
ok "health 200"

code=$(curl -sS -o /dev/null -w '%{http_code}' --max-time 20 "$BASE/" || true)
[ "$code" = "200" ] || fail "首页期望 200，实际 $code"
ok "前端首页 200"

code=$(curl -sS -o /tmp/smoke-config.json -w '%{http_code}' --max-time 15 \
  -H 'X-Backend-Id: 0' "$BASE/api/bff/auth/config" || true)
[ "$code" = "200" ] || fail "auth/config 期望 200，实际 $code"
node -e 'const j=require("/tmp/smoke-config.json");process.exit(j&&j.code===0?0:1)' \
  || fail "auth/config 返回非 code=0: $(cat /tmp/smoke-config.json)"
ok "auth/config code=0"

code=$(curl -sS -o /tmp/smoke-channels.json -w '%{http_code}' --max-time 20 \
  -H 'X-Backend-Id: 0' "$BASE/api/bff/auth/login/channels" || true)
[ "$code" = "200" ] || fail "channels 期望 200，实际 $code"
node -e 'const j=require("/tmp/smoke-channels.json");process.exit(j&&j.code===0&&Array.isArray(j.data)?0:1)' \
  || fail "channels 返回结构异常: $(cat /tmp/smoke-channels.json)"
channels=$(node -e 'const j=require("/tmp/smoke-channels.json");console.log(j.data.length)')
ok "channels code=0（$channels 个渠道）"

# 授权入口存活检查：端点可达且鉴权层活着即通过。
# - 302 = 未带会话被跳 IdP/登录页（静默重登链路开启时的形态）
# - 401 = 鉴权层 fail-closed 拦截未登录探测（部署后的常见形态）
# - 404/5xx 才是异常（端点缺失/服务故障）
# （v0.8.1 发版修正：原探测的 /auth/sso/authorize/intellect-auth 端点不存在恒 404，
#   且单一 302 断言与生产 ingress 链路实测不符——本次失败发版镜像本身无问题。）
loc=$(curl -sS -o /dev/null -w '%{http_code}' --max-time 20 \
  "$BASE/api/bff/auth/login/wust-sso" || true)
case "$loc" in
  302|401) ok "authorize 链路存活（HTTP ${loc}）" ;;
  *) fail "authorize 期望 302/401，实际 ${loc}" ;;
esac

rm -f /tmp/smoke-health.json /tmp/smoke-config.json /tmp/smoke-channels.json
echo "冒烟通过: $BASE"

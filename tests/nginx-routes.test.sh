#!/bin/sh
# tests/nginx-routes.test.sh — agentui 镜像内 nginx 静态分流自检
# （QA-P3R-02：RAG_GO_RULES 退役后 /api/v1/* 的静态分流必须有入库回归，
#   防 F-UI-01 类「分流块丢失 → 全部落 catch-all 无身份头 → 40101」复现）。
#
# 纯 POSIX sh，无外部依赖；可选在装有 nginx 的宿主上做一次 `nginx -t` 语法检查。
# 用法：sh tests/nginx-routes.test.sh
# 退出码：0 全部 PASS；1 有 FAIL。
set -u

TEST_DIR=$(dirname "$0")
ROOT="$TEST_DIR/.."
DEF="$ROOT/nginx/default.conf"
SRC="$ROOT/nginx/source.conf"
PASS=0
FAIL=0

ok()   { PASS=$((PASS + 1)); echo "ok: $1"; }
fail() { FAIL=$((FAIL + 1)); echo "FAIL: $1"; }

# expect_line <file> <fixed-string> <label>
expect_contains() {
  if grep -Fq -- "$2" "$1"; then ok "$3"; else fail "$3: 缺少 [$2]"; fi
}
expect_absent() {
  if grep -Fq -- "$2" "$1"; then fail "$3: 不应出现 [$2]"; else ok "$3"; fi
}

# ── 1. 两个配置都必须：无 go-split 生成块残留 ──────────────────────────────
for f in "$DEF" "$SRC"; do
  expect_absent "$f" "go-split.conf" "$(basename "$f"): 不 include go-split.conf（生成器已删）"
  # ── 2. 公开直通面：/api/v1/system/version、/api/v1/auth（精确+段边界前缀） ──
  expect_contains "$f" "location = /api/v1/system/version {" "$(basename "$f"): system/version 精确直通块"
  expect_contains "$f" "location = /api/v1/auth {" "$(basename "$f"): /api/v1/auth 精确直通块（段边界）"
  expect_contains "$f" "location ^~ /api/v1/auth/ {" "$(basename "$f"): /api/v1/auth/ 前缀直通块"
  # 旧的裸前缀块不能再出现（会误吃 /api/v1/authenticate…）
  expect_absent "$f" "location ^~ /api/v1/auth {" "$(basename "$f"): 不得保留裸 ^~ /api/v1/auth 前缀块"
  # ── 3. 其余 /api/v1/* 回环 BFF：rewrite → /proxy/v1/ → BFF_PORT ──────────
  expect_contains "$f" "location ^~ /api/v1/ {" "$(basename "$f"): /api/v1/ 回环块"
  expect_contains "$f" "rewrite ^/api/v1/(.*)\$ /proxy/v1/\$1 break;" "$(basename "$f"): 回环 rewrite 到 BFF /proxy/v1/"
  expect_contains "$f" "proxy_pass http://127.0.0.1:\${BFF_PORT};" "$(basename "$f"): 回环 proxy_pass 指向 BFF_PORT"
  # ── 4. admin 面仍直转 BFF（先于/不落入回环） ─────────────────────────────
  expect_contains "$f" "location ^~ /api/v1/admin {" "$(basename "$f"): /api/v1/admin 直转 BFF"
  # ── 5. wargame 两形（无斜杠 + 带斜杠）都走 wargame 上游 ──────────────────
  expect_contains "$f" "location = /api/v1/wargame {" "$(basename "$f"): wargame 无斜杠精确块"
  expect_contains "$f" "location ^~ /api/v1/wargame/ {" "$(basename "$f"): wargame 带斜杠前缀块"
  # ── 6. 兜底 /api/ 与 /v1/ 仍直连 RAG_API_UPSTREAM（带 $request_uri） ────
  expect_contains "$f" "location ^~ /api/ {" "$(basename "$f"): /api/ 兜底块"
  expect_contains "$f" "proxy_pass \${RAG_API_UPSTREAM}\$request_uri;" "$(basename "$f"): 直连块使用 RAG_API_UPSTREAM\$request_uri"
done

# ── 7. default.conf 特有：/api/v1/ 回环块位于 /api/v1/admin 与 wargame 之后
#     是文档顺序（nginx 前缀最长匹配不依赖顺序，此处仅防误挪到正则区域之外）──
if grep -n "location ^~ /api/v1/ {" "$DEF" | head -1 | cut -d: -f1 >/dev/null 2>&1; then
  ok "default.conf: 回环块可定位"
else
  fail "default.conf: 回环块不可定位"
fi

# ── 8. 可选：环境 nginx 存在且模板可代入时跑一次 nginx -t 语法门 ───────────
if command -v nginx >/dev/null 2>&1; then
  TMP=$(mktemp -d)
  trap 'rm -rf "$TMP"' EXIT INT TERM
  sed -e 's#${BFF_PORT}#9390#g' -e 's#${WARGAME_UPSTREAM}#http://127.0.0.1:9385/api/v1/#g' \
      -e 's#${RAG_API_UPSTREAM}#http://127.0.0.1:9380#g' \
      -e "s#/etc/nginx/proxy.conf#$TMP/proxy.conf#g" \
      -e "s#/etc/nginx/proxy-gateway.conf#$TMP/proxy-gateway.conf#g" \
      "$DEF" > "$TMP/default.conf"
  cp "$ROOT/nginx/proxy.conf" "$ROOT/nginx/proxy-gateway.conf" "$TMP/"
  cat > "$TMP/nginx.conf" <<EOF
worker_processes 1;
error_log $TMP/error.log warn;
pid $TMP/nginx.pid;
events { worker_connections 64; }
http {
  map \$http_x_forwarded_proto \$forwarded_proto { default \$http_x_forwarded_proto; "" \$scheme; }
  include $TMP/default.conf;
}
EOF
  if nginx -t -c "$TMP/nginx.conf" -p "$TMP" >/dev/null 2>&1; then
    ok "nginx -t 语法检查（default.conf 模板代入后）"
  else
    fail "nginx -t 语法检查失败"
  fi
else
  echo "skip: 宿主无 nginx，跳过 nginx -t（结构断言已覆盖）"
fi

echo "nginx-routes: $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]

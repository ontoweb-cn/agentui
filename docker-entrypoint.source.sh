#!/bin/sh
# AgentUI 源码镜像入口：tsx 跑 BFF、Vite dev server 跑前端、nginx 做反代。
# 不执行任何构建命令（vite build / esbuild / canvas-plugin）。
set -e

export BFF_PORT="${BFF_PORT:-9390}"
export FRONTEND_PORT="${FRONTEND_PORT:-9391}"
export INTELLECT_RAG_HOST="${INTELLECT_RAG_HOST:-intellect-rag}"
export PYTHON_API_PORT="${PYTHON_API_PORT:-9380}"
# F-ER-04f (e2erecheck 2026-12-12): admin 上游端口=kb-platform(Go, 9381)。
# 旧名 PYTHON_ADMIN_PORT 保留为兼容回退（老 manifests 不破坏）。
export KB_PLATFORM_ADMIN_PORT="${KB_PLATFORM_ADMIN_PORT:-${PYTHON_ADMIN_PORT:-9381}}"
export INTELLECT_RAG_URL="${INTELLECT_RAG_URL:-http://intellect-rag:9380}"
export WARGAME_HOST="${WARGAME_HOST:-host.docker.internal}"
export WARGAME_PORT="${WARGAME_PORT:-9385}"
export WARGAME_UPSTREAM="${WARGAME_UPSTREAM:-http://${WARGAME_HOST}:${WARGAME_PORT}/api/v1/}"
export RAG_API_UPSTREAM="${RAG_API_UPSTREAM:-http://${INTELLECT_RAG_HOST}:${PYTHON_API_PORT}}"
export RAG_ADMIN_UPSTREAM="${RAG_ADMIN_UPSTREAM:-http://${INTELLECT_RAG_HOST}:${KB_PLATFORM_ADMIN_PORT}}"

envsubst '${BFF_PORT} ${FRONTEND_PORT} ${WARGAME_UPSTREAM} ${RAG_API_UPSTREAM}' \
  < /etc/nginx/http.d/source.conf.template \
  > /etc/nginx/http.d/default.conf

# D10 路径级灰度分流（与生产镜像保持一致）
export RAG_GO_UPSTREAM="${RAG_GO_UPSTREAM:-}"
export RAG_GO_PREFIXES="${RAG_GO_PREFIXES:-}"
if [ -x /usr/local/bin/gen-go-split.sh ]; then
  /usr/local/bin/gen-go-split.sh > /etc/nginx/http.d/go-split.conf
else
  : > /etc/nginx/http.d/go-split.conf
fi

# 前端与 BFF 都从源码运行；npm ci 已把 bin 放在根 node_modules/.bin。
PATH="/app/node_modules/.bin:/app/bff/node_modules/.bin:$PATH"
export PATH

cd /app/bff
tsx src/index.ts &
BFF_PID=$!

cd /app
vite --host 127.0.0.1 --port "$FRONTEND_PORT" --strictPort &

# 等待 BFF 健康，避免插件安装与首批请求打到未就绪进程
i=0
until wget -q -O /dev/null "http://127.0.0.1:${BFF_PORT}/health" 2>/dev/null; do
  i=$((i+1))
  if [ "$i" -ge 120 ]; then
    echo "[entrypoint] BFF 健康检查超时" >&2
    break
  fi
  sleep 0.5
done

install_bundled_plugins() {
  [ -d /opt/bundled-plugins ] || return 0
  [ -n "$(ls -d /opt/bundled-plugins/*/ 2>/dev/null)" ] || return 0
  if [ -z "${BFF_PLUGIN_INSTALL_TOKEN:-}" ]; then
    echo "[entrypoint] 检测到内置插件 bundle 但未设置 BFF_PLUGIN_INSTALL_TOKEN,跳过安装" >&2
    return 0
  fi
  for dir in /opt/bundled-plugins/*/; do
    [ -f "$dir/app.json" ] || continue
    echo "[entrypoint] 安装内置插件: $dir"
    wget -q -O - --header='Content-Type: application/json' \
      --header="X-Plugin-Admin-Token: ${BFF_PLUGIN_INSTALL_TOKEN}" \
      --post-data="{\"source\": \"${dir%/}\"}" \
      "http://127.0.0.1:${BFF_PORT}/plugins/install" || true
  done
}
install_bundled_plugins &

# BFF 退出时容器退出，避免 nginx 空转
trap 'kill "$BFF_PID" 2>/dev/null || true' EXIT

exec nginx -g 'daemon off;'

#!/bin/sh
set -e

# =============================================================================
# 子目录部署 entrypoint(方案 A)
# 与根 docker-entrypoint.sh 的差异:
#   1. 新增 SUBPATH/WARGAME_HOST/WARGAME_PORT 环境变量(注入 Nginx 配置)
#   2. BFF_OAUTH_FRONTEND_HOME 默认值改为 /${SUBPATH}/
# =============================================================================

# 子目录名(必须与构建时 --build-arg SUBPATH 一致,不带前后斜杠)
export SUBPATH="${SUBPATH:-agentui}"

# 后端地址
export INTELLECT_RAG_HOST="${INTELLECT_RAG_HOST:-intellect-rag}"
export PYTHON_API_PORT="${PYTHON_API_PORT:-9380}"
# F-ER-04f (e2erecheck 2026-12-12): admin 上游端口=kb-platform(Go, 9381)。
# 旧名 PYTHON_ADMIN_PORT 保留为兼容回退（老 manifests 不破坏）。
export KB_PLATFORM_ADMIN_PORT="${KB_PLATFORM_ADMIN_PORT:-${PYTHON_ADMIN_PORT:-9381}}"
export BFF_PORT="${BFF_PORT:-9390}"
export INTELLECT_RAG_URL="${INTELLECT_RAG_URL:-http://intellect-rag:9380}"

# cognitive-wargame 后端
export WARGAME_HOST="${WARGAME_HOST:-${INTELLECT_RAG_HOST}}"
export WARGAME_PORT="${WARGAME_PORT:-9385}"

# OAuth 回调默认重定向到子目录首页
export BFF_OAUTH_FRONTEND_HOME="${BFF_OAUTH_FRONTEND_HOME:-/${SUBPATH}/}"

# 子路径实例的前端基址前缀（SSO 错误回跳/登出回跳都用它拼 URL）。
# 未设置时若不显式给出，BFF 只按请求头推导 origin，会丢掉 /${SUBPATH} 前缀。
export BFF_FRONTEND_BASE_PATH="${BFF_FRONTEND_BASE_PATH:-/${SUBPATH}}"

# 同域多实例（根门户 + 子路径实例）必须隔离会话 Cookie：
# 同名同 path 会互相覆盖，同名不同 path 会让请求带上两份同名 Cookie。
# 仅子路径镜像改默认值，根路径实例不受影响。
export BFF_COOKIE_NAME="${BFF_COOKIE_NAME:-imt_token_${SUBPATH}}"
export BFF_COOKIE_PATH="${BFF_COOKIE_PATH:-/${SUBPATH}}"

# 注入 Nginx 配置
# 评审 P2-21：模板移到 /app/nginx，输出目录由 k8s emptyDir 挂载（非 root 可写）。
envsubst '${SUBPATH} ${INTELLECT_RAG_HOST} ${PYTHON_API_PORT} ${KB_PLATFORM_ADMIN_PORT} ${BFF_PORT} ${WARGAME_HOST} ${WARGAME_PORT}' \
  < /app/nginx/default.conf.template \
  > /etc/nginx/http.d/default.conf

# 启动 BFF(后台)
cd /app/bff && node dist/index.mjs &

# 启动 Nginx(前台)
exec nginx -g 'daemon off;'

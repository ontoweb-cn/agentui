# =============================================================================
# 子目录部署 Dockerfile(方案 A:前端在子目录,API 走根路径)
#
# 用法:
#   docker build -f deploy/subpath/Dockerfile \
#     --build-arg SUBPATH=agentui \
#     -t agentui:subpath .
#
# 运行时需注入环境变量(见 deploy/subpath/.env.subpath.example):
#   SUBPATH=agentui
#   BFF_OAUTH_FRONTEND_HOME=/agentui/
#   WARGAME_HOST=wargame-service
#   WARGAME_PORT=9385
#   ...
#
# 注:本 Dockerfile 与根 Dockerfile 共存,不替换原文件。
#     生产可按需选择根部署或子目录部署。
# =============================================================================

# ===== Stage 1: Frontend build =====
FROM hub.wust.edu.cn/intellect/node:20-alpine AS frontend-builder
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
RUN npm ci --no-audit --no-fund --engine-strict=false
COPY . .

# 子目录前缀(构建时注入,如 "agentui";不带前后斜杠)
ARG SUBPATH=agentui
# VITE_BASE_URL 必须以 / 开头并以 / 结尾
ENV VITE_BASE_URL=/${SUBPATH}/

# BFF 基址(构建期常量)。缺省 /api/bff —— 与子路径前的历史行为一致。
# 同域存在「根路径门户」时必须改成本实例专属前缀(如 /tgc/api/bff),
# 否则浏览器请求会打到根路径那个实例的 BFF。
ARG VITE_BFF_BASE=/api/bff
ENV VITE_BFF_BASE=${VITE_BFF_BASE}

# 品牌(构建期)。缺省空=Intellect;tgc=品牌化实例。
# 标识资产由 CI 拷入 public/brand/<品牌>/(构建上下文随 COPY . . 带入);
# 标识字符串经下方 ARG 透传(品牌包 brand.env,Jenkins --build-arg)。
# 见 src/utils/brand.ts:缺省完全不改变现有构建产物;兜底为中性占位。
ARG VITE_BRAND=
ENV VITE_BRAND=${VITE_BRAND}
ARG VITE_BRAND_APP_NAME=
ENV VITE_BRAND_APP_NAME=${VITE_BRAND_APP_NAME}
ARG VITE_BRAND_TITLE_ZH=
ENV VITE_BRAND_TITLE_ZH=${VITE_BRAND_TITLE_ZH}
ARG VITE_BRAND_TITLE_EN=
ENV VITE_BRAND_TITLE_EN=${VITE_BRAND_TITLE_EN}
ARG VITE_BRAND_EYEBROW=
ENV VITE_BRAND_EYEBROW=${VITE_BRAND_EYEBROW}
ARG VITE_BRAND_UNIVERSITY=
ENV VITE_BRAND_UNIVERSITY=${VITE_BRAND_UNIVERSITY}

# 堆上限必须是**构建机可用内存的子集**，否则 Node 会一路吃满导致被 OOM kill。
# 原先写死 8192，而本院 Jenkins/Docker VM 通常只有 8GB 总量 —— 打包到
# vite transform 阶段就被杀（日志停在 Tailwind warn 后无声退出，无 BUILD_RC）。
# 4096 仍远高于实际峰值（本仓实测 <2GB），可通过 --build-arg 覆盖。
ARG NODE_HEAP_MB=4096
RUN NODE_OPTIONS="--max-old-space-size=${NODE_HEAP_MB}" \
    VITE_BUILD_SOURCEMAP=false VITE_MINIFY=esbuild \
    npm run build

# ===== Stage 2: BFF build =====
FROM hub.wust.edu.cn/intellect/node:20-alpine AS bff-builder
WORKDIR /app/bff
COPY bff/package.json bff/package-lock.json* ./
RUN npm install --no-audit --no-fund
COPY bff/ ./
RUN npx esbuild src/index.ts --bundle --platform=node --format=esm --banner:js="import { createRequire } from 'module'; const require = createRequire(import.meta.url);" --outfile=dist/index.mjs

# ===== Stage 3: Production runtime =====
FROM hub.wust.edu.cn/intellect/node:20-alpine AS production
RUN apk add --no-cache nginx gettext
WORKDIR /app

ARG SUBPATH=agentui
ENV SUBPATH=${SUBPATH}

# Nginx config(使用 subpath 版本)
COPY nginx/nginx.conf /etc/nginx/nginx.conf
COPY nginx/proxy.conf /etc/nginx/proxy.conf
COPY deploy/subpath/default.conf /etc/nginx/http.d/default.conf.template

# Frontend static assets(放到子目录下,与 VITE_BASE_URL 对齐)
COPY --from=frontend-builder /app/dist /usr/share/nginx/html/${SUBPATH}

# BFF build output and dependencies
COPY --from=bff-builder /app/bff/dist /app/bff/dist
COPY bff/package.json bff/package-lock.json* /app/bff/
RUN cd /app/bff && npm install --omit=dev --no-audit --no-fund

# Entrypoint(使用 subpath 版本)
COPY deploy/subpath/docker-entrypoint.sh /docker-entrypoint.sh
RUN chmod +x /docker-entrypoint.sh

EXPOSE 80

ENTRYPOINT ["/docker-entrypoint.sh"]

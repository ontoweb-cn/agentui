# node deps 基底（2026-12-10）：npm 依赖预装入 hub，构建期零下载；
# 缺省回退 node:20-alpine 走原 npm ci 路径（Jenkinsfile.release 按 lock sha 传入）。
ARG NODE_DEPS_IMAGE=hub.wust.edu.cn/intellect/node:20-alpine

# ===== Stage 1: Frontend build =====
FROM ${NODE_DEPS_IMAGE} AS frontend-builder
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
RUN if [ ! -d node_modules ]; then npm ci --no-audit --no-fund --engine-strict=false; fi
COPY . .
# 品牌(构建期)。缺省空=Intellect;tgc=三峡职大 AI 中台。
ARG VITE_BRAND=
ENV VITE_BRAND=${VITE_BRAND}

# 堆上限须小于构建机可用内存，否则 Node 一路吃满被 OOM kill（见 deploy/subpath/Dockerfile
# 同处注释）。4096 远高于实际峰值，可用 --build-arg NODE_HEAP_MB=... 覆盖。
ARG NODE_HEAP_MB=4096
RUN NODE_OPTIONS="--max-old-space-size=${NODE_HEAP_MB}" \
    VITE_BUILD_SOURCEMAP=false VITE_MINIFY=esbuild \
    npm run build
# canvas Tier B 插件产物(canvas-stage4 spec §9.2):单例外部化独立构建,
# 装配进 deploy/plugin-bundles/canvas/,production 阶段叠加 COPY 烤入镜像。
RUN npm run build:canvas-plugin

# ===== Stage 2: BFF build(独立 lock 钉版:bff/package-lock.json,评审 Q1)=====
FROM ${NODE_DEPS_IMAGE} AS bff-builder
WORKDIR /app/bff
COPY bff/package.json bff/package-lock.json ./
RUN if [ ! -d node_modules ]; then npm ci --no-audit --no-fund --engine-strict=false; fi
COPY bff/ ./
RUN npx esbuild src/index.ts --bundle --platform=node --format=esm --banner:js="import { createRequire } from 'module'; const require = createRequire(import.meta.url);" --outfile=dist/index.mjs

# ===== Stage 3: Production runtime =====
FROM hub.wust.edu.cn/intellect/node:20-alpine AS production
# APK 镜像开关（评审轮新增，F-A1-05 同类）：APK_MIRROR 非空时切源，
# 解决本机 daemon 无代理时 dl-cdn.alpinelinux.org 不可达。
ARG APK_MIRROR=
RUN if [ -n "$APK_MIRROR" ]; then sed -i "s|https://dl-cdn.alpinelinux.org|$APK_MIRROR|" /etc/apk/repositories; fi
RUN apk add --no-cache nginx gettext
WORKDIR /app

# Nginx config
COPY nginx/nginx.conf /etc/nginx/nginx.conf
COPY nginx/proxy.conf /etc/nginx/proxy.conf
COPY nginx/proxy-gateway.conf /etc/nginx/proxy-gateway.conf
COPY nginx/default.conf /etc/nginx/http.d/default.conf.template

# Frontend static assets
COPY --from=frontend-builder /app/dist /usr/share/nginx/html

# BFF build output and dependencies(同 lock 钉版)
COPY --from=bff-builder /app/bff/dist /app/bff/dist
COPY bff/package.json bff/package-lock.json /app/bff/
RUN cd /app/bff && npm ci --omit=dev --no-audit --no-fund

# Entrypoint
COPY docker-entrypoint.sh /docker-entrypoint.sh
RUN chmod +x /docker-entrypoint.sh

# D10 路径级灰度分流生成器(spec w1b §5.2):entrypoint 启动时写
# /etc/nginx/http.d/go-split.conf(空 RAG_GO_PREFIXES → 空文件)。
COPY docker/gen-go-split.sh /usr/local/bin/gen-go-split.sh
RUN chmod +x /usr/local/bin/gen-go-split.sh

# 运行时插件 bundle(可选,#2b 方案 B):手工 bundle 随上下文分发;
# canvas Tier B 插件(frontend-builder 阶段产出)在下方叠加 COPY,
# entrypoint 启动时幂等安装。二者皆空即纯宿主形态。
COPY deploy/plugin-bundles/ /opt/bundled-plugins/
COPY --from=frontend-builder /app/deploy/plugin-bundles/ /opt/bundled-plugins/

EXPOSE 80

ENTRYPOINT ["/docker-entrypoint.sh"]

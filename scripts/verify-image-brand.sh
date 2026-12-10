#!/usr/bin/env bash
# 校验镜像的**品牌形态**（发布前必跑）。
#
# 背景（2026-12-04）：根门户 0.5.3 构建时误传 `--build-arg VITE_BRAND=tgc`，
# 导致 ai.wust.edu.cn 与 ai.wust.edu.cn/tgc 两个实例渲染出同一套 TGC 品牌
# （标题「AI中台」、三峡职大校徽 favicon、登录页大标题「三峡职大AI中台」）。
# 品牌是构建期注入（vite.config.ts 的 htmlInjectData + src/utils/brand.ts），
# 运行时无法纠正，只能重出镜像。本脚本把「根路径=缺省品牌 / 子路径=tgc 品牌」
# 变成可自动判定的门槛。
#
# 用法：
#   scripts/verify-image-brand.sh <image-ref> default   # 根路径门户
#   scripts/verify-image-brand.sh <image-ref> tgc       # /tgc 子路径实例
#   scripts/verify-image-brand.sh <image-ref> tgc '<title>'  # 品牌包自定义产品名
#
# 判定依据：容器内 /usr/share/nginx/html/index.html
#   default: <title>INTELLECT</title>、favicon 为 /favicon-*.png、不含 brand/tgc/
#   tgc:     含 brand/tgc/、title 为期望产品名(缺省「AI中台」;
#            品牌包 brand.env 的 VITE_BRAND_APP_NAME 若非缺省值必须显式传入)
set -euo pipefail

img="${1:-}"
expect="${2:-}"
expect_title="${3:-AI中台}"
if [[ -z "$img" || -z "$expect" ]]; then
  echo "usage: $0 <image-ref> <default|tgc> [expect-title]" >&2
  exit 2
fi
case "$expect" in default|tgc) ;; *) echo "expect 只能是 default 或 tgc" >&2; exit 2 ;; esac

cid=$(docker create "$img")
trap 'docker rm -f "$cid" >/dev/null 2>&1 || true' EXIT

tmp=$(mktemp -t brandcheck.XXXXXX)
docker cp "$cid":/usr/share/nginx/html/index.html "$tmp" >/dev/null

fail=0
has_tgc_brand=0
grep -q 'brand/tgc/' "$tmp" && has_tgc_brand=1
title=$(grep -oE '<title>[^<]*</title>' "$tmp" | head -1)

if [[ "$expect" == "default" ]]; then
  if [[ $has_tgc_brand -eq 1 ]]; then
    echo "FAIL: 根路径镜像出现了 TGC 品牌资源（brand/tgc/），说明构建时误传 VITE_BRAND=tgc" >&2
    fail=1
  fi
  if [[ "$title" != "<title>INTELLECT</title>" ]]; then
    echo "FAIL: 根路径镜像 title 应为 <title>INTELLECT</title>，实际: ${title:-<缺失>}" >&2
    fail=1
  fi
else
  if [[ $has_tgc_brand -eq 0 ]]; then
    echo "FAIL: 子路径镜像缺少 TGC 品牌资源（brand/tgc/），构建时应传 VITE_BRAND=tgc" >&2
    fail=1
  fi
  if [[ "$title" != "<title>${expect_title}</title>" ]]; then
    echo "FAIL: 子路径镜像 title 应为 <title>${expect_title}</title>，实际: ${title:-<缺失>}" >&2
    fail=1
  fi
fi

if [[ $fail -eq 0 ]]; then
  echo "OK: ${img} 品牌=${expect}（${title}）"
fi
exit $fail

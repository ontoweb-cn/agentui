#!/usr/bin/env bash
# tgc-aihub web 镜像仓同步脚本（agentui → tgc-aihub-web 单向发布镜像）。
#
# 用法：scripts/sync-tgc-aihub-web.sh [镜像仓路径]
#   默认镜像仓 = ~/workspace/tgc-aihub-web（gitee.com/wustbd/tgc-aihub-web 的本地克隆）
#
# 镜像范围（与 tgc-aihub-web 仓根结构一一对应）：
#   aihub.html
#   src/aihub/**
#   src/ee/features/tgc-aihub/**
#   docs/tgc-aihub/**        （方案文档跟门户走）
#
# 纪律：单一事实源在 agentui——开发在 agentui 完成，本脚本发布到镜像仓；
# 镜像仓侧的修改（如 gitee issue 驱动的文档微调）需手工搬回 agentui 后再次发布。

set -euo pipefail

AGENTUI="$(cd "$(dirname "$0")/.." && pwd)"
MIRROR="${1:-$HOME/workspace/tgc-aihub-web}"

if [ ! -d "$MIRROR/.git" ]; then
  echo "error: mirror repo not found at $MIRROR (git clone gitee.com/wustbd/tgc-aihub-web first)" >&2
  exit 1
fi

SRC_HASH="$(git -C "$AGENTUI" rev-parse --short HEAD)"
echo "[sync] agentui@$SRC_HASH → $MIRROR"

mkdir -p "$MIRROR/src/ee/features" "$MIRROR/docs"
rsync -a --delete "$AGENTUI/aihub.html"                          "$MIRROR/aihub.html"
rsync -a --delete "$AGENTUI/src/aihub/"                          "$MIRROR/src/aihub/"
rsync -a --delete "$AGENTUI/src/ee/features/tgc-aihub/"          "$MIRROR/src/ee/features/tgc-aihub/"
rsync -a --delete "$AGENTUI/docs/tgc-aihub/"                     "$MIRROR/docs/tgc-aihub/"

cd "$MIRROR"
if git diff --quiet && git diff --cached --quiet && [ -z "$(git ls-files --others --exclude-standard)" ]; then
  echo "[sync] no changes since last mirror"
  exit 0
fi
git add -A
git commit -m "mirror: agentui@$SRC_HASH"
echo "[sync] done. push with: git -C '$MIRROR' push origin main"

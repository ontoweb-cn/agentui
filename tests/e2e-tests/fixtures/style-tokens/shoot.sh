#!/usr/bin/env bash
# style-tokens 夹具：对静态 specimen 页截图（TC-STY-05）。
# 用法：shoot.sh <tag> ；先跑 make-specimen.mjs 生成 C:\temp\style-tokens\specimen.html。
#
# 环境注记（2026-12-11 实测）：本机 WSL 为 mirrored 网络且 Hyper-V 防火墙未开 loopback，
# Windows 侧连不上 WSL 内的 storybook/vite（ERR_CONNECTION_REFUSED，修复需管理员改
# Set-NetFirewallHyperVVMSetting），所以证据路径走 file:// + 内联 CSS 的静态页，
# 证据价值等同：同一套类名、同一份令牌源编译产物。若未来网络打通，可改回 iframe.html 直截。
#
# Windows Chrome 实测约束：必须 legacy --headless（--headless=new 挂起）；每次截图必须
# 独立 --user-data-dir（共享 profile 会移交挂死）；外层必须 timeout。
set -u
TAG="$1"
OUT="/home/simon/projects/agentui/tests/e2e-tests/results/style-tokens/$TAG"
mkdir -p "$OUT" /mnt/c/temp/style-tokens
CHROME='/mnt/c/Program Files/Google/Chrome/Application/chrome.exe'
[ -s /mnt/c/temp/style-tokens/specimen.html ] || { echo 'specimen.html 不存在，先跑 make-specimen.mjs'; exit 2; }
for s in default graphite ocean tgc; do for m in light dark; do
  prof="C:\\temp\\style-tokens\\prof-$RANDOM$RANDOM"
  timeout 60 "$CHROME" --headless --no-first-run --no-default-browser-check --disable-gpu \
    --user-data-dir="$prof" --hide-scrollbars --force-device-scale-factor=1 \
    --window-size=1440,900 --virtual-time-budget=8000 \
    --screenshot='C:\temp\style-tokens\cur.png' \
    "file:///C:/temp/style-tokens/specimen.html?skin=$s&mode=$m" >/dev/null 2>&1
  if [ -s /mnt/c/temp/style-tokens/cur.png ]; then cp /mnt/c/temp/style-tokens/cur.png "$OUT/${s}_${m}.png" && echo "  ok ${s}_${m}"; else echo "  MISS ${s}_${m}"; fi
  rm -f /mnt/c/temp/style-tokens/cur.png
done; done

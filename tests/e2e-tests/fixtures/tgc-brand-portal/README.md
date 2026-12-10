# 夹具：tgc 品牌门户

## 品牌包（唯一事实源，不在本仓）

- 位置：**tgc-aihub-web 仓 `brand/tgc/`**（`assets/` 校徽+favicon、`brand.env` 标识字符串）。
- **严禁把标识资产拷入 agentui 仓**（开源边界）：`public/brand/*/` 已 gitignore，
  TC-UI-02/TC-BP-02 验证时临时拷入 `public/brand/tgc/`，用例末必须删除。

## 注入命令（本地模拟 CI）

```bash
# tgc 构建注入
mkdir -p public/brand/tgc && cp ~/workspace/tgc-aihub-web/brand/tgc/assets/* public/brand/tgc/
set -a; . ~/workspace/tgc-aihub-web/brand/tgc/brand.env; set +a
VITE_BASE_URL=/tgc/ VITE_BRAND=tgc VITE_BUILD_SOURCEMAP=false \
  VITE_BRAND_APP_NAME="$VITE_BRAND_APP_NAME" VITE_BRAND_TITLE_ZH="$VITE_BRAND_TITLE_ZH" \
  VITE_BRAND_TITLE_EN="$VITE_BRAND_TITLE_EN" VITE_BRAND_EYEBROW="$VITE_BRAND_EYEBROW" \
  VITE_BRAND_UNIVERSITY="$VITE_BRAND_UNIVERSITY" npm run build
# 清理
rm -rf public/brand/tgc
```

## tgc 登录页第二 dev 实例（TC-UI-02）

```bash
cd agentui
mkdir -p public/brand/tgc && cp ~/workspace/tgc-aihub-web/brand/tgc/assets/* public/brand/tgc/
set -a; . ~/workspace/tgc-aihub-web/brand/tgc/brand.env; set +a
VITE_BRAND=tgc npx vite --host   # 端口自动递增(9392+),从启动日志确认
```

## 缺品牌包负例（TC-BP-03-2）

```bash
mkdir -p /tmp/brand-bad && printf "VITE_BRAND_TITLE_ZH='x'\n" > /tmp/brand-bad/brand.env
# Jenkinsfile 注入段解析后无 VITE_BRAND_APP_NAME → error
```

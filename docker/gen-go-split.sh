#!/bin/sh
# D10 路径级灰度分流生成器(spec 2026-11-27-go-migration-w1b §5.2)。
#
# 读 RAG_GO_PREFIXES(+可选 RAG_GO_UPSTREAM / RAG_GO_API_KEY / BFF_PORT),
# 向 stdout 打印 nginx `location ^~ <prefix> { ... }` 块。RAG_GO_PREFIXES 为空/
# 空白时打印空内容并退出 0 —— 重定向即得到空文件,nginx 行为零变化。
#
# D10 收口(2026-12-02):生成块改写为「回环到 BFF」——业务前缀流量
# rewrite 到 /proxy/v1/* 交给 BFF(authSession + requireValidImtSession 校验
# imt_token 后由 intellect-rag-client 注入 X-Intellect-* 五头并按同一
# RAG_GO_PREFIXES 在 resolveRagBaseUrl 选 Go 上游)。原先「直连 Go + 清空身份头」
# 的形态会让浏览器流量必 401(withIdentity 要求 User/Tenant 非空)。
#
# RAG_GO_UPSTREAM / RAG_GO_API_KEY 自本版起**不再被生成块使用**(上游选择与
# 鉴权移到 BFF);给出时打 WARN 提示,保持向后兼容不报错。
#
# 生成的是「已展开」的静态配置(nginx 不对该文件做 envsubst),
# 因此 proxy_pass 写真实值(BFF_PORT 在生成时解析,默认 9390),不能写 ${VAR} 字面量。
#
# 用法:
#   RAG_GO_PREFIXES='/api/v1/datasets' RAG_GO_UPSTREAM='http://127.0.0.1:9382' \
#     gen-go-split.sh > /etc/nginx/http.d/go-split.conf
set -eu

# 禁用前缀:管理面 / 平台通道 / BFF 自身 / 画布。与 BFF 侧
# bff/src/utils/rag-base-url.ts 同源规则,误切到 Go 会造成权限语义错乱。
FORBIDDEN_PREFIXES='/api/v1/admin /api/v1/platform /api/bff /api/v1/wargame'
MAX_PREFIX_LEN=128

err() {
  echo "gen-go-split: $*" >&2
}

prefixes="${RAG_GO_PREFIXES:-}"
upstream="${RAG_GO_UPSTREAM:-}"
api_key="${RAG_GO_API_KEY:-}"

# 列表语法:空格和/或逗号分隔(逗号/制表符/换行统一成空格后由 for 切词)
list=$(printf '%s' "$prefixes" | tr ',\t\n' '   ')

# 空列表 → 不输出任何内容(默认路径:行为完全不变)
if [ -z "$(printf '%s' "$list" | tr -d ' ')" ]; then
  exit 0
fi

if [ -z "$upstream" ]; then
  : # D10 起上游选择移到 BFF(resolveRagBaseUrl),不再要求本变量
else
  case "$upstream" in
  http://* | https://*) ;;
  *)
    err "RAG_GO_UPSTREAM 必须以 http:// 或 https:// 开头: $upstream"
    exit 1
    ;;
esac
case "$upstream" in
  *[!A-Za-z0-9.:/_-]*)
    err "RAG_GO_UPSTREAM 含非法字符: $upstream"
    exit 1
    ;;
  esac
  echo "gen-go-split: WARN RAG_GO_UPSTREAM 已忽略——上游选择由 BFF resolveRagBaseUrl 完成(D10)" >&2
fi

# D10 起生成块不再写 Authorization(BFF 统一鉴权);给出时 WARN 提示。
if [ -n "$api_key" ]; then
  echo "gen-go-split: WARN RAG_GO_API_KEY 已忽略——鉴权由 BFF 统一处理(D10)" >&2
fi

BFF_PORT="${BFF_PORT:-9390}"
case "$BFF_PORT" in
  '' | *[!0-9]*)
    err "BFF_PORT 必须为纯数字端口(默认 9390): $BFF_PORT"
    exit 1
    ;;
esac

for prefix in $list; do
  # 归一化:去掉尾部斜杠(保留根 /),与 BFF 侧匹配规则保持一致
  while [ "$prefix" != "/" ] && [ "${prefix%/}" != "$prefix" ]; do
    prefix="${prefix%/}"
  done

  case "$prefix" in
    /*) ;;
    *)
      err "非法前缀(必须以 / 开头): $prefix"
      exit 1
      ;;
  esac
  case "$prefix" in
    *[!A-Za-z0-9/._-]*)
      err "非法前缀(仅允许 A-Za-z0-9 / _ . -): $prefix"
      exit 1
      ;;
  esac
  case "$prefix" in
    *..*)
      err "非法前缀(不允许路径穿越 ..): $prefix"
      exit 1
      ;;
  esac
  if [ "${#prefix}" -gt "$MAX_PREFIX_LEN" ]; then
    err "非法前缀(长度 ${#prefix} > $MAX_PREFIX_LEN): $prefix"
    exit 1
  fi

  for forbidden in $FORBIDDEN_PREFIXES; do
    # 双向包含判定,按 nginx `^~` 的真实语义:
    # - 禁用面被前缀按字符串覆盖(`/api/v1/ad` 会捕获 `/api/v1/admin`)→ 拒绝,
    #   因为 nginx 前缀匹配不看路径段边界;
    # - 前缀落在禁用面内部(`/api/v1/admin/x`)→ 拒绝(按段边界,避免
    #   `/api/v1/adminx` 这类同段形近前缀被误杀)。
    case "$forbidden" in
      "$prefix"*)
        err "禁用前缀(会捕获 $forbidden): $prefix"
        exit 1
        ;;
    esac
    case "$prefix" in
      "$forbidden"/*)
        err "禁用前缀(位于 $forbidden 之下): $prefix"
        exit 1
        ;;
    esac
  done

  echo "    location ^~ ${prefix} {"
  # D10:回环 BFF —— /proxy/v1/* 链路校验 imt_token 并注入 X-Intellect-* 五头,
  # 再按同一 RAG_GO_PREFIXES 在 resolveRagBaseUrl 选 Go 上游。
  echo '        rewrite ^/api/v1/(.*)$ /proxy/v1/$1 break;'
  echo "        proxy_pass http://127.0.0.1:${BFF_PORT};"
  echo '        include /etc/nginx/proxy.conf;'
  echo "    }"
done

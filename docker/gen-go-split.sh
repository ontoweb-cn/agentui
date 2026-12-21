#!/bin/sh
# D10 路径级灰度分流生成器(spec 2026-11-27-go-migration-w1b §5.2)。
#
# 读 RAG_GO_RULES(`前缀=上游` 多上游清单,2026-12-21 起为主源)或
# RAG_GO_PREFIXES(+可选 RAG_GO_UPSTREAM / RAG_GO_API_KEY / BFF_PORT /
# RAG_API_UPSTREAM),向 stdout 打印 nginx `location ^~ <prefix> { ... }` 块。
# 两者皆空/空白时打印空内容并退出 0 —— 重定向即得到空文件,nginx 行为零变化。
#
# D10 收口(2026-12-02):生成块改写为「回环到 BFF」——业务前缀流量
# rewrite 到 /proxy/v1/* 交给 BFF(authSession + requireValidImtSession 校验
# imt_token 后由 intellect-rag-client 注入 X-Intellect-* 五头并按同一
# RAG_GO_RULES 在 resolveRagBaseUrl 选 Go 上游)。原先「直连 Go + 清空身份头」
# 的形态会让浏览器流量必 401(withIdentity 要求 User/Tenant 非空)。
#
# F-UI-01 根因(2026-12-21):生产只配 RAG_GO_RULES,本生成器此前只读
# RAG_GO_PREFIXES → go-split.conf 0 字节 → /api/v1/* 全部落入 default.conf 的
# ^~ /api/ catch-all 直连 RAG_API_UPSTREAM(无身份头)→ rag-go 40101
# identity required,登录用户 UI 全量阻断。本版补齐 RAG_GO_RULES 消费,
# 回环语义不变(上游选择仍由 BFF resolveRagBaseUrl 按同一规则清单完成,
# 生成块只依赖前缀)。
#
# RAG_GO_UPSTREAM / RAG_GO_API_KEY 自本版起**不再被生成块使用**(上游选择与
# 鉴权移到 BFF);给出时打 WARN 提示,保持向后兼容不报错。
#
# 公开直通前缀(PUBLIC_DIRECT_PREFIXES):登录/版本等登录前就要可用的公开面
# 不回环,生成与 catch-all 同目标的直连块。原因:回环块把流量交给 BFF
# /proxy/* 面,其 authMiddleware 要求已登录会话——未登录的 /api/v1/auth/*
# (社区登录链)与 /api/v1/system/version(登录页特征探测)会 401。
# 直连目标优先 RAG_API_UPSTREAM(entrypoint 恒导出,与 catch-all 完全同源),
# 未设置时 RULES 形态回退该规则自己的上游值。
#
# 生成的是「已展开」的静态配置(nginx 不对该文件做 envsubst),
# 因此 proxy_pass 写真实值(BFF_PORT / RAG_API_UPSTREAM 在生成时解析),
# 不能写 ${VAR} 字面量。
#
# 用法:
#   RAG_GO_RULES='/api/v1/datasets=http://127.0.0.1:9382,/api/v1/memories=http://127.0.0.1:9381/intellect-kb' \
#     gen-go-split.sh > /etc/nginx/http.d/go-split.conf
set -eu

# 禁用前缀:管理面 / 平台通道 / BFF 自身 / 画布。与 BFF 侧
# bff/src/utils/rag-base-url.ts 同源规则,误切到 Go 会造成权限语义错乱。
FORBIDDEN_PREFIXES='/api/v1/admin /api/v1/platform /api/bff /api/v1/wargame'
# 公开直通前缀:见文件头注释。
PUBLIC_DIRECT_PREFIXES='/api/v1/auth /api/v1/system/version'
MAX_PREFIX_LEN=128

err() {
  echo "gen-go-split: $*" >&2
}

# 生成块只允许 [A-Za-z0-9/._-],必须以 / 开头,长度 ≤ 128。与 BFF 侧
# rag-base-url.ts 的 PREFIX_ALLOWED_RE 同源。
validate_prefix_chars() {
  prefix="$1"
  case "$prefix" in
    /*) ;;
    *)
      err "非法前缀(必须以 / 开头): $prefix"
      return 1
      ;;
  esac
  case "$prefix" in
    *[!A-Za-z0-9/._-]*)
      err "非法前缀(仅允许 A-Za-z0-9 / _ . -): $prefix"
      return 1
      ;;
  esac
  case "$prefix" in
    *..*)
      err "非法前缀(不允许路径穿越 ..): $prefix"
      return 1
      ;;
  esac
  if [ "${#prefix}" -gt "$MAX_PREFIX_LEN" ]; then
    err "非法前缀(长度 ${#prefix} > $MAX_PREFIX_LEN): $prefix"
    return 1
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
        return 1
        ;;
    esac
    case "$prefix" in
      "$forbidden"/*)
        err "禁用前缀(位于 $forbidden 之下): $prefix"
        return 1
        ;;
    esac
  done
}

# 归一化:去掉尾部斜杠(保留根 /),与 BFF 侧匹配规则保持一致
normalize_prefix() {
  prefix="$1"
  while [ "$prefix" != "/" ] && [ "${prefix%/}" != "$prefix" ]; do
    prefix="${prefix%/}"
  done
  printf '%s' "$prefix"
}

# 打印一个回环块:rewrite 到 /proxy/v1/* 交 BFF(BFF_PORT 生成时展开为静态值)
emit_loopback_block() {
  prefix="$1"
  echo "    location ^~ ${prefix} {"
  echo '        rewrite ^/api/v1/(.*)$ /proxy/v1/$1 break;'
  echo "        proxy_pass http://127.0.0.1:${BFF_PORT};"
  echo '        include /etc/nginx/proxy.conf;'
  echo "    }"
}

# 打印一个公开直通块:与 default.conf 的 ^~ /api/ catch-all 同目标同形态
# (静态主机名启动期解析 + $request_uri 原样透传,proxy-gateway.conf 的
# Host $proxy_host 语义保持一致)。
# 直连目标:RAG_API_UPSTREAM(entrypoint 恒导出)优先,未设置时回退该规则
# 自己的上游值(RULES 形态才有)。两者皆无 → 跳过(流量留 catch-all)并 WARN。
emit_direct_block() {
  prefix="$1"
  fallback="$2"
  if [ -n "${RAG_API_UPSTREAM:-}" ]; then
    target="$RAG_API_UPSTREAM"
  elif [ -n "$fallback" ]; then
    target="$fallback"
    echo "gen-go-split: WARN RAG_API_UPSTREAM 未设置,公开前缀 $prefix 直连同规则上游 $fallback" >&2
  else
    err "公开前缀 $prefix 无直连目标(RAG_API_UPSTREAM 未设置且该前缀无上游值),已跳过生成"
    return 0
  fi
  case "$target" in
  http://* | https://*) ;;
  *)
    err "直连目标必须以 http:// 或 https:// 开头: $target"
    exit 1
    ;;
  esac
  case "$target" in
  *[!A-Za-z0-9.:/_-]*)
    err "直连目标含非法字符: $target"
    exit 1
    ;;
  esac
  echo "    location ^~ ${prefix} {"
  echo "        proxy_pass ${target}\$request_uri;"
  echo '        include /etc/nginx/proxy-gateway.conf;'
  echo "    }"
}

is_public_direct() {
  for public in $PUBLIC_DIRECT_PREFIXES; do
    if [ "$1" = "$public" ]; then
      return 0
    fi
  done
  return 1
}

BFF_PORT="${BFF_PORT:-9390}"
case "$BFF_PORT" in
'' | *[!0-9]*)
  err "BFF_PORT 必须为纯数字端口(默认 9390): $BFF_PORT"
  exit 1
  ;;
esac

# D10 起生成块不再写 Authorization(BFF 统一鉴权);给出时 WARN 提示。
if [ -n "${RAG_GO_API_KEY:-}" ]; then
  echo "gen-go-split: WARN RAG_GO_API_KEY 已忽略——鉴权由 BFF 统一处理(D10)" >&2
fi

rules="${RAG_GO_RULES:-}"
prefixes="${RAG_GO_PREFIXES:-}"

if [ -n "$(printf '%s' "$rules" | tr -d ' \t\n,')" ]; then
  # ---------------- RAG_GO_RULES 形态(主源,`前缀=上游` 清单) ----------------
  # 上游值不进回环块(选择由 BFF resolveRagBaseUrl 完成),仅作公开直通块
  # 的回退目标。任一条非法 → 整体失败(fail fast,entrypoint set -e 使
  # 容器启动失败,不进入半切换状态)。
  echo "gen-go-split: INFO RAG_GO_RULES 模式(回环 BFF,上游选择在 BFF resolveRagBaseUrl)" >&2
  for entry in $(printf '%s' "$rules" | tr ',\t\n' '   '); do
    # POSIX sh 拆 前缀=上游 用 case + 参数展开
    case "$entry" in
      *=*) prefix_raw=${entry%%=*}; upstream=${entry#*=} ;;
      *)
        err "规则必须形如 前缀=上游: $entry"
        exit 1
        ;;
    esac
    upstream=$(printf '%s' "$upstream" | tr -d ' ')
    case "$upstream" in
      http://* | https://*) ;;
      *)
        err "上游必须以 http:// 或 https:// 开头: $entry"
        exit 1
        ;;
    esac
    prefix=$(normalize_prefix "$prefix_raw")
    validate_prefix_chars "$prefix"
    if is_public_direct "$prefix"; then
      emit_direct_block "$prefix" "$upstream"
    else
      emit_loopback_block "$prefix"
    fi
  done
elif [ -n "$(printf '%s' "$prefixes" | tr -d ' \t\n,')" ]; then
  # ---------------- RAG_GO_PREFIXES 旧形态(向后兼容) ----------------
  if [ -n "${RAG_GO_UPSTREAM:-}" ]; then
    echo "gen-go-split: WARN RAG_GO_UPSTREAM 已忽略——上游选择由 BFF resolveRagBaseUrl 完成(D10)" >&2
  fi
  for prefix in $prefixes; do
    prefix=$(normalize_prefix "$prefix")
    validate_prefix_chars "$prefix"
    if is_public_direct "$prefix"; then
      emit_direct_block "$prefix" ""
    else
      emit_loopback_block "$prefix"
    fi
  done
fi

/**
 * AgentUI 系统级能力（feature flags）。
 *
 * 与 harness 后端能力（HarnessCapabilities）解耦：这里描述宿主自身集成的
 * 外部领域能力，例如统一身份门户（intellect-uid）。
 * 缺省口径：`intellect-uid` 与 `aihub` 缺省开启（未设置对应开关即视为 true），
 * 其余一律 false；缺省开启的能力在配置不完整时仍为 false（fail-closed）。
 */
export interface Features {
  /**
   * 统一身份门户能力。按产品约定 JSON 键名使用连字符 `intellect-uid`。
   * 未设置 INTELLECT_UID_ENABLED 时缺省开启（显式 false 关闭）；且 UID_BASE_URL
   * 合法、断言配置完整（UID_AUTH_MODE=gateway + KID/私钥）时才为 true。
   */
  'intellect-uid': boolean;
  /**
   * AIHub 能力。未设置 AIHUB_ENABLED 时缺省开启（显式 false 关闭），
   * 且 aihub 代理/断言配置完整时才为 true（配置缺失 fail-closed）。
   * 控制 AgentUI 顶部「资源」入口与 `/api/bff/aihub/*` 代理总闸。
   */
  aihub: boolean;
  /**
   * ONTOWEB-KG 能力。仅当 ONTOWEB_KG_ENABLED=true 且 ONTOWEB_KG_BASE_URL 合法时为 true。
   * 控制「知识」hub 的「知识图谱」子菜单与 `/api/bff/kg/*` 代理总闸（内置模块，非运行时插件）。
   */
  kg: boolean;
  /**
   * tgc-aihub（AI 中台）能力。仅当 TGC_AIHUB_ENABLED=true 且 TGC_AIHUB_BASE_URL
   * 合法时为 true。控制 `/api/bff/tgc-aihub/*` 代理总闸（P1 管道先行，
   * 上游为 tgc-aihub-backend Go 工程，未部署时保持关闭）。
   */
  tgcAihub: boolean;
  /**
   * AIStack（GPUStack 内部 fork，模型服务 MaaS）能力。仅当 AISTACK_ENABLED=true
   * 且 AISTACK_BASE_URL / AISTACK_API_KEY 配置完整时为 true。
   * 控制 `/api/bff/aistack/*` 代理总闸（模型管理域：部署/目录/路由/实例/提供商）。
   */
  aistack: boolean;
  /**
   * AI DevOps 数据集能力。AIDEVOPS_ENABLED=true、服务地址合法且当前联调
   * 管理员凭据齐备时为 true。生产用户 IdP 透传是后续阶段。
   */
  aidevops: boolean;
  /**
   * 网关托管模型供应商面板（user-setting/model 页 GatewayProviderPanel）。
   * 仅当 BFF_MODEL_PROVIDER_SOURCE=gateway 时为 true——该模式下 llm-proxy
   * 把 /proxy/v1/providers* 转发到网关 /v1/admin/*；默认 'rag' 模式下这些
   * 路径归通用 RAG 代理（rag-go/python），面板应隐藏（评审 2026-12-12 P2：
   * 无条件挂载会把网关语义的 CRUD 打到 RAG 上游）。
   */
  gatewayModelProviders: boolean;
}

export interface FeaturesResponse {
  features: Features;
}

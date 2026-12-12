/**
 * AgentUI 系统级能力（features）服务封装。
 *
 * 与 harness 后端能力（/api/bff/capabilities）解耦：
 * 门户等宿主集成能力由 `/api/bff/features` 返回，缺省 false。
 */

import { bffPath } from '@/utils/bff-base';
import request from '@/utils/next-request';

export interface Features {
  /**
   * 门户能力（intellect-uid）。按产品约定 JSON 键名使用连字符 `intellect-uid`。
   */
  'intellect-uid': boolean;
  /** AIHub 能力：控制顶部「资源」入口与 `/api/bff/aihub/*`。 */
  aihub: boolean;
  /** ONTOWEB-KG 能力：控制知识 hub 的「知识图谱」子菜单与 `/api/bff/kg/*`。 */
  kg: boolean;
  /**
   * tgc-aihub-backend 能力（任务中心等）。BFF 侧由
   * `TGC_AIHUB_ENABLED` + `TGC_AIHUB_BASE_URL` 决策，缺省关闭。
   * gap-audit P1-6：前端此前未声明该键，导致入口无法按能力隐藏。
   */
  tgcAihub: boolean;
  /** AIStack 模型服务能力（BFF `/api/bff/aistack/*`），缺省关闭。 */
  aistack: boolean;
  /** AI DevOps 数据集与数据标注能力（BFF `/api/bff/aidevops/*`）。 */
  aidevops: boolean;
  /**
   * 网关托管模型供应商面板（user-setting/model 页）。仅当 BFF
   * MODEL_PROVIDER_SOURCE=gateway（llm-proxy 已挂载）时为 true；默认 'rag'
   * 模式下面板隐藏——其网关语义请求在 rag 模式会错位打到 RAG 上游。
   */
  gatewayModelProviders: boolean;
}

export interface FeaturesResponse {
  features: Features;
}

interface ApiEnvelope<T> {
  code: number;
  message: string;
  data: T;
}

/**
 * GET /api/bff/features
 * 仅要求宿主会话，不携带 X-Backend-Id / X-User-Id。
 */
export const fetchFeatures = () =>
  request.get<ApiEnvelope<FeaturesResponse>>(bffPath('/features'));

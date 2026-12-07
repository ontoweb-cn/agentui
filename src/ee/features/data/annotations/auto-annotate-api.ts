/**
 * 自动标注客户端（知识库文档分段页）。
 *
 * 契约：tgc-aihub-backend `internal/annotations/autoannotate.go`
 * - `GET  /api/v1/annotations/auto-annotate/models` → 可用 chat 模型清单
 * - `POST /api/v1/annotations/auto-annotate` → 同步批量（≤20）生成回答并写回禁用态
 *
 * 未配置 kb-app 时后端不注册路由（404）；生成仅管理员。
 */

import { tgcRequest } from '@/utils/tgc-api-client';

const BASE = '/api/v1/annotations/auto-annotate';

export interface AutoAnnotateModel {
  id: string;
  provider?: string;
  instance?: string;
}

export interface AutoAnnotateInput {
  datasetId: string;
  documentId: string;
  chunkIds: string[];
  modelId: string;
  onConflict?: 'skip' | 'overwrite';
  force?: boolean;
}

export interface AutoAnnotateResult {
  generated: { chunkId: string; modelId: string; generatedAt: string }[];
  skipped: { chunkId: string; reason: string }[];
  failed: { chunkId: string; error: string }[];
}

export const listAutoAnnotateModels = async () => {
  const data = await tgcRequest<{ models: AutoAnnotateModel[] }>(
    `${BASE}/models`,
  );
  return data?.models ?? [];
};

export const generateAutoAnnotation = (input: AutoAnnotateInput) =>
  tgcRequest<AutoAnnotateResult>(BASE, {
    method: 'POST',
    body: JSON.stringify(input),
  });

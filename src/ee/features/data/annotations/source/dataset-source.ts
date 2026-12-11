import kbService from '@/services/knowledge-service';
import {
  getDataset,
  listDatasetItems,
  saveDatasetItem,
} from '../../datasets/aidevops-api';

export interface ParsedDatasetItemRef {
  source: 'aidevops' | 'knowledge';
  datasetId: string;
  version: string;
  segment: string;
  itemId: string;
}

function encodePart(value: string): string {
  return encodeURIComponent(value);
}

function decodePart(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function encodeAidevopsDatasetId(
  datasetId: string,
  version: string,
): string {
  return `aidevops:${encodePart(datasetId)}~${encodePart(version)}`;
}

export function encodeAidevopsItemRef(input: {
  datasetId: string;
  version: string;
  segment?: string;
  rowIndex: string;
}): string {
  return [
    'dv',
    encodePart(input.datasetId),
    encodePart(input.version),
    encodePart(input.segment ?? ''),
    encodePart(input.rowIndex),
  ].join('|');
}

export function encodeKnowledgeItemRef(input: {
  datasetId: string;
  documentId: string;
  chunkId: string;
}): string {
  return [
    'kb',
    encodePart(input.datasetId),
    encodePart(input.documentId),
    encodePart(input.chunkId),
  ].join('|');
}

export function parseDatasetItemRef(
  value: string,
): ParsedDatasetItemRef | null {
  const parts = value.split('|');
  if (parts.length === 5 && parts[0] === 'dv') {
    return {
      source: 'aidevops',
      datasetId: decodePart(parts[1]),
      version: decodePart(parts[2]),
      segment: decodePart(parts[3]),
      itemId: decodePart(parts[4]),
    };
  }
  if (parts.length === 4 && parts[0] === 'kb') {
    return {
      source: 'knowledge',
      datasetId: decodePart(parts[1]),
      version: '',
      segment: '',
      itemId: `${decodePart(parts[2])}::${decodePart(parts[3])}`,
    };
  }

  const legacy = value.split('::');
  if (legacy.length === 2) {
    return {
      source: 'knowledge',
      datasetId: '',
      version: '',
      segment: '',
      itemId: value,
    };
  }
  return null;
}

export function parseDatasetId(value: string): {
  source: 'aidevops' | 'knowledge';
  id: string;
  version: string;
} {
  if (value.startsWith('aidevops:')) {
    const [id, version = ''] = value.slice('aidevops:'.length).split('~');
    return {
      source: 'aidevops',
      id: decodePart(id),
      version: decodePart(version),
    };
  }
  if (value.startsWith('kb:')) {
    return { source: 'knowledge', id: value.slice(3), version: '' };
  }
  return { source: 'knowledge', id: value, version: '' };
}

export async function loadAnnotationItemContent(item: {
  datasetId: string;
  datasetItemId: string;
  contentSnapshot?: string | null;
}): Promise<{
  prompt: string;
  response: string;
  supported: boolean;
  reason?: string;
}> {
  const parsed = parseDatasetItemRef(item.datasetItemId);
  if (!parsed) {
    return {
      prompt: snapshotPrompt(item.contentSnapshot),
      response: snapshotResponse(item.contentSnapshot),
      supported: false,
      reason: '旧任务条目格式不支持读取数据集内容',
    };
  }

  if (parsed.source === 'knowledge') {
    const [documentId, chunkId] = parsed.itemId.split('::');
    const datasetId = parsed.datasetId || parseDatasetId(item.datasetId).id;
    const response = await kbService.getChunk({
      dataset_id: datasetId,
      document_id: documentId,
      chunk_id: chunkId,
    });
    const content = String(
      response.data?.data?.content_with_weight ??
        response.data?.data?.content ??
        '',
    );
    const index = content.search(/[\t\n]/);
    return {
      prompt: index < 0 ? content.trim() : content.slice(0, index).trim(),
      response: index < 0 ? '' : content.slice(index + 1).trim(),
      supported: true,
    };
  }

  const page = await listDatasetItems({
    datasetId: parsed.datasetId,
    version: parsed.version,
    segment: parsed.segment,
    page: 1,
    pageSize: 500,
  });
  if (!page.supported) {
    return {
      prompt: snapshotPrompt(item.contentSnapshot),
      response: snapshotResponse(item.contentSnapshot),
      supported: false,
      reason: page.reason,
    };
  }
  const found = page.items.find((row) => row.itemId === parsed.itemId);
  return {
    prompt: found?.prompt ?? '',
    response: found?.response ?? '',
    supported: Boolean(found),
    reason: found ? undefined : '未找到对应数据集条目',
  };
}

export async function writeAnnotationItemContent(
  item: { datasetId: string; datasetItemId: string },
  prompt: string,
  response: string,
): Promise<{ supported: boolean; reason?: string }> {
  const parsed = parseDatasetItemRef(item.datasetItemId);
  if (!parsed) return { supported: false, reason: '旧任务条目格式不支持写回' };

  if (parsed.source === 'knowledge') {
    const [documentId, chunkId] = parsed.itemId.split('::');
    const datasetId = parsed.datasetId || parseDatasetId(item.datasetId).id;
    await kbService.setChunk({
      dataset_id: datasetId,
      document_id: documentId,
      chunk_id: chunkId,
      content: `${prompt.trimEnd()}\t${response.trim()}`,
      available_int: 0,
    });
    return { supported: true };
  }

  await saveDatasetItem({
    datasetId: parsed.datasetId,
    version: parsed.version,
    segment: parsed.segment,
    itemId: parsed.itemId,
    prompt,
    response,
  });
  return { supported: true };
}

export async function loadAidevopsDataset(datasetId: string) {
  return getDataset(datasetId);
}

function snapshotPrompt(value?: string | null): string {
  try {
    const payload = JSON.parse(value ?? '{}') as { prompt?: string };
    return payload.prompt ?? '';
  } catch {
    return '';
  }
}

function snapshotResponse(value?: string | null): string {
  try {
    const payload = JSON.parse(value ?? '{}') as { response?: string };
    return payload.response ?? '';
  } catch {
    return '';
  }
}

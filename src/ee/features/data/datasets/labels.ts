import type { DatasetItem, DatasetKind, PublicationStatus } from './types';

const DATASET_KIND_LABELS: Record<DatasetKind, string> = {
  qa: 'Prompt + Response',
  text: '纯文本',
  ranking: 'Prompt + 多 Response 排序',
  unknown: '未设置',
};

const PUBLICATION_STATUS_LABELS: Record<PublicationStatus, string> = {
  draft: '草稿',
  annotating: '标注中',
  published: '已发布',
  offline: '已下线',
  unknown: '未设置',
};

const ANNOTATION_STATUS_LABELS: Record<
  DatasetItem['annotationStatus'],
  string
> = {
  unannotated: '未标注',
  annotated: '已标注',
  reviewed: '已审核',
  unknown: '未知',
};

export function datasetKindLabel(kind: DatasetKind): string {
  return DATASET_KIND_LABELS[kind];
}

export function publicationStatusLabel(status: PublicationStatus): string {
  return PUBLICATION_STATUS_LABELS[status];
}

export function annotationStatusLabel(
  status: DatasetItem['annotationStatus'],
): string {
  return ANNOTATION_STATUS_LABELS[status];
}

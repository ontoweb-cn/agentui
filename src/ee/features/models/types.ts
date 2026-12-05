export interface PageResult<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface ResourceColumn {
  key: string;
  labelKey: string;
  width?: string;
  kind?: 'text' | 'status' | 'date' | 'number';
}

export interface ResourceConfig {
  key: string;
  titleKey: string;
  descriptionKey: string;
  endpoint: string;
  columns: ResourceColumn[];
  emptyKey: string;
}

export type ModelRecord = Record<string, unknown>;

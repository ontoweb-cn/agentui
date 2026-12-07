export type DatasetKind = 'qa' | 'text' | 'ranking' | 'unknown';

export type PublicationStatus =
  | 'draft'
  | 'annotating'
  | 'published'
  | 'offline'
  | 'unknown';

export interface DatasetRow {
  id: string;
  name: string;
  label: string;
  description: string;
  version: string;
  kind: DatasetKind;
  publicationStatus: PublicationStatus;
  status: string;
  itemCount: number | null;
  owner: string;
  createdAt: string;
  storageUri?: string;
  path?: string;
  downloadUrl?: string;
  children?: DatasetRow[];
  raw?: Record<string, unknown>;
}

export interface DatasetListPage {
  items: DatasetRow[];
  total: number;
}

export interface DatasetItem {
  itemId: string;
  rowIndex: number;
  prompt: string;
  response: string;
  responses?: DatasetResponse[];
  annotationStatus: 'unannotated' | 'annotated' | 'reviewed' | 'unknown';
  updatedAt?: string;
}

export interface DatasetResponse {
  id: string;
  content: string;
  rank?: number;
}

export interface DatasetItemPage {
  items: DatasetItem[];
  total: number;
  supported: boolean;
  reason?: string;
}

export interface DatasetDraft {
  name: string;
  label: string;
  description: string;
  version: string;
  kind: Exclude<DatasetKind, 'unknown'>;
  publicationStatus: PublicationStatus;
  owner: string;
  path?: string;
  downloadUrl?: string;
  storageUri?: string;
  features?: Record<string, unknown> | string;
}

export interface DatasetCapabilities {
  canAdd: boolean;
  canEdit: boolean;
  canDelete: boolean;
  permissions: string[];
}

export interface AidevopsTeam {
  id: number;
  name: string;
  description?: string;
  enabled?: boolean;
}

export interface AidevopsTeamMember {
  teamId: number;
  userId: string;
  username: string;
  role: string;
}

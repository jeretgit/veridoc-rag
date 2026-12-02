export type DocumentStatus = 'UPLOADED' | 'PROCESSING' | 'READY' | 'FAILED';

export interface DocumentDto {
  id: string;
  fileName: string;
  fileSize: number;
  contentType: string;
  status: DocumentStatus;
  pageCount: number;
  chunkCount: number;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
}

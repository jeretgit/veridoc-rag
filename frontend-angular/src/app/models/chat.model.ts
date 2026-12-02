export interface Citation {
  documentId: string;
  fileName: string;
  pageNumber: number;
  chunkIndex: number;
  /** Cosine similarity in the 0..1 range, rounded to 4 decimals server-side. */
  score: number;
  snippet: string;
}

export interface ChatResponse {
  answer: string;
  grounded: boolean;
  modelUsed: string;
  citations: Citation[];
}

export interface ChatRequest {
  question: string;
  documentIds?: string[];
  topK?: number;
  minScore?: number;
  model?: string;
}

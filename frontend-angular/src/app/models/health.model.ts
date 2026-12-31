export type OllamaStatus = 'up' | 'down' | 'unknown';

export interface HealthResponse {
  backend: string;
  database: string;
  aiService: string;
  llmProvider: string;
  ollamaStatus?: OllamaStatus | string;
  embeddingModelReady?: boolean;
  ollamaError?: string | null;
  availableModels?: string[];
}

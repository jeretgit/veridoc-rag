/** Server-side defaults plus the models installed on the host. */
export interface SystemConfig {
  llmProvider: string;
  chatModel: string;
  embeddingModel: string;
  topK: number;
  minSimilarityScore: number;
  chunkSize: number;
  chunkOverlap: number;
  availableModels: string[];
}

/** User-adjustable parameters, persisted in localStorage. */
export interface LocalSettings {
  chatModel: string;
  topK: number;
  minSimilarityScore: number;
  chunkSize: number;
  chunkOverlap: number;
}

export const TOP_K_MIN = 1;
export const TOP_K_MAX = 15;
export const MIN_SCORE_MIN = 0;
export const MIN_SCORE_MAX = 0.95;
export const MIN_SCORE_STEP = 0.05;
export const CHUNK_SIZE_MIN = 200;
export const CHUNK_SIZE_MAX = 2000;
export const CHUNK_OVERLAP_MIN = 0;
export const CHUNK_OVERLAP_MAX = 800;

/**
 * Recommendation surfaced in the settings drawer: with `nomic-embed-text`
 * unrelated text regularly scores 0.4-0.55, so a 0.50-0.60 floor is what
 * actually makes the anti-hallucination short-circuit fire.
 */
export const MIN_SCORE_RECOMMENDED = { low: 0.5, high: 0.6 } as const;

/** Used only before the backend answers — mirrors the Python defaults. */
export const FALLBACK_SETTINGS: LocalSettings = {
  chatModel: 'llama3.1:8b',
  topK: 5,
  minSimilarityScore: 0.5,
  chunkSize: 600,
  chunkOverlap: 100,
};

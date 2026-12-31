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

/** Global interface font-size presets. */
export const FONT_SCALES = ['compact', 'default', 'comfortable'] as const;
export type FontScale = (typeof FONT_SCALES)[number];
export const DEFAULT_FONT_SCALE: FontScale = 'default';

export function isFontScale(value: unknown): value is FontScale {
  return FONT_SCALES.includes(value as FontScale);
}

/** User-adjustable parameters, persisted in localStorage. */
export interface LocalSettings {
  chatModel: string;
  topK: number;
  minSimilarityScore: number;
  chunkSize: number;
  chunkOverlap: number;
  fontScale: FontScale;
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
 * Recommendation surfaced in the settings drawer for the legacy
 * `nomic-embed-text` setup. The backend's current 0.35 default is transitional
 * and will be calibrated against the Step 1 evaluation set.
 */
export const MIN_SCORE_RECOMMENDED = { low: 0.5, high: 0.6 } as const;

/** Used only before the backend answers; server defaults replace it on load. */
export const FALLBACK_SETTINGS: LocalSettings = {
  chatModel: 'llama3.1:8b',
  topK: 5,
  minSimilarityScore: 0.5,
  chunkSize: 600,
  chunkOverlap: 100,
  fontScale: DEFAULT_FONT_SCALE,
};

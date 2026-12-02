import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import {
  CHUNK_OVERLAP_MAX,
  CHUNK_OVERLAP_MIN,
  CHUNK_SIZE_MAX,
  CHUNK_SIZE_MIN,
  DEFAULT_FONT_SCALE,
  FALLBACK_SETTINGS,
  LocalSettings,
  MIN_SCORE_MAX,
  MIN_SCORE_MIN,
  SystemConfig,
  TOP_K_MAX,
  TOP_K_MIN,
  isFontScale,
} from '../models/settings.model';

const STORAGE_KEY = 'veridoc.settings.v1';

/**
 * Single source of truth for the Local Settings panel.
 *
 * Priority order, highest first:
 *   1. what the user explicitly saved (localStorage)
 *   2. what the backend reports as its defaults
 *   3. {@link FALLBACK_SETTINGS} — only to render something before (2) arrives
 *
 * Keeping (1) ahead of (2) matters: the backend defaults are what "Restore
 * defaults" resets to, not something that should silently overwrite a user's
 * chosen values on every page load.
 */
@Injectable({ providedIn: 'root' })
export class SettingsService {
  private http = inject(HttpClient);
  private readonly document = inject(DOCUMENT);

  private readonly defaultsSignal = signal<LocalSettings>({ ...FALLBACK_SETTINGS });
  private readonly settingsSignal = signal<LocalSettings>(this.readStored());
  private readonly availableModelsSignal = signal<string[]>([]);
  private readonly embeddingModelSignal = signal<string>('');
  private readonly llmProviderSignal = signal<string>('');
  private readonly loadedSignal = signal<boolean>(false);
  private readonly loadErrorSignal = signal<string>('');

  constructor() {
    // Keep the root element in sync so global CSS can scale every rem-based
    // font size from one place, including changes made before Angular boots.
    effect(() => {
      const fontScale = this.settingsSignal().fontScale;
      this.document.documentElement.setAttribute('data-font-scale', fontScale);
    });
  }

  readonly settings = this.settingsSignal.asReadonly();
  readonly defaults = this.defaultsSignal.asReadonly();
  readonly availableModels = this.availableModelsSignal.asReadonly();
  readonly embeddingModel = this.embeddingModelSignal.asReadonly();
  readonly llmProvider = this.llmProviderSignal.asReadonly();
  readonly loaded = this.loadedSignal.asReadonly();
  readonly loadError = this.loadErrorSignal.asReadonly();

  /** True when the current values differ from the server defaults. */
  readonly isDirty = computed(() => {
    const current = this.settingsSignal();
    const defaults = this.defaultsSignal();
    return (Object.keys(defaults) as (keyof LocalSettings)[]).some(
      (key) => current[key] !== defaults[key],
    );
  });

  /**
   * Model suggestions: detected Ollama models, with the configured chat model
   * added on top so the current selection is always visible even when
   * discovery failed (Ollama down).
   */
  readonly modelOptions = computed(() => {
    const options = new Set(this.availableModelsSignal());
    options.add(this.settingsSignal().chatModel);
    options.add(this.defaultsSignal().chatModel);
    return [...options].filter((m) => !!m);
  });

  /** Fetch once; subsequent calls are no-ops unless forced. */
  async load(force = false): Promise<void> {
    if (this.loadedSignal() && !force) {
      return;
    }

    try {
      const config = await firstValueFrom(this.http.get<SystemConfig>('/api/system/config'));
      const defaults: LocalSettings = {
        chatModel: config.chatModel,
        topK: config.topK,
        minSimilarityScore: config.minSimilarityScore,
        chunkSize: config.chunkSize,
        chunkOverlap: config.chunkOverlap,
        fontScale: DEFAULT_FONT_SCALE,
      };

      this.defaultsSignal.set(defaults);
      this.availableModelsSignal.set(config.availableModels ?? []);
      this.embeddingModelSignal.set(config.embeddingModel ?? '');
      this.llmProviderSignal.set(config.llmProvider ?? '');
      this.loadErrorSignal.set('');

      // Only adopt server defaults when the user has no saved values yet.
      if (!this.hasStoredSettings()) {
        this.settingsSignal.set({ ...defaults });
      } else {
        // Re-apply sanitation so a stale stored value cannot escape the UI ranges.
        this.applyToState(this.settingsSignal());
      }

      this.loadedSignal.set(true);
    } catch {
      // Keep whatever we have; the panel stays usable with fallbacks.
      this.loadErrorSignal.set('Could not load defaults from the backend. Showing fallback values.');
      this.loadedSignal.set(true);
    }
  }

  update<K extends keyof LocalSettings>(key: K, value: LocalSettings[K]): void {
    this.applyToState({ ...this.settingsSignal(), [key]: value });
  }

  resetToDefaults(): void {
    this.applyToState({ ...this.defaultsSignal() });
  }

  // ------------------------------------------------------------------
  // internals
  // ------------------------------------------------------------------

  private applyToState(next: LocalSettings): void {
    const sanitized: LocalSettings = {
      chatModel: (next.chatModel ?? '').trim() || FALLBACK_SETTINGS.chatModel,
      topK: clamp(Math.round(next.topK), TOP_K_MIN, TOP_K_MAX),
      minSimilarityScore: clamp(round2(next.minSimilarityScore), MIN_SCORE_MIN, MIN_SCORE_MAX),
      chunkSize: clamp(Math.round(next.chunkSize), CHUNK_SIZE_MIN, CHUNK_SIZE_MAX),
      chunkOverlap: clamp(Math.round(next.chunkOverlap), CHUNK_OVERLAP_MIN, CHUNK_OVERLAP_MAX),
      fontScale: isFontScale(next.fontScale) ? next.fontScale : DEFAULT_FONT_SCALE,
    };

    // Overlap must stay below size or the backend rejects the re-ingest call.
    if (sanitized.chunkOverlap >= sanitized.chunkSize) {
      sanitized.chunkOverlap = Math.max(0, sanitized.chunkSize - 100);
    }

    this.settingsSignal.set(sanitized);
    this.persist(sanitized);
  }

  private hasStoredSettings(): boolean {
    try {
      return localStorage.getItem(STORAGE_KEY) !== null;
    } catch {
      return false;
    }
  }

  private readStored(): LocalSettings {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        return { ...FALLBACK_SETTINGS };
      }
      const parsed = JSON.parse(raw) as Partial<LocalSettings>;
      return {
        chatModel: parsed.chatModel ?? FALLBACK_SETTINGS.chatModel,
        topK: parsed.topK ?? FALLBACK_SETTINGS.topK,
        minSimilarityScore: parsed.minSimilarityScore ?? FALLBACK_SETTINGS.minSimilarityScore,
        chunkSize: parsed.chunkSize ?? FALLBACK_SETTINGS.chunkSize,
        chunkOverlap: parsed.chunkOverlap ?? FALLBACK_SETTINGS.chunkOverlap,
        fontScale: isFontScale(parsed.fontScale) ? parsed.fontScale : DEFAULT_FONT_SCALE,
      };
    } catch {
      return { ...FALLBACK_SETTINGS };
    }
  }

  private persist(value: LocalSettings): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
    } catch {
      // Private mode / quota: settings simply stop persisting, nothing breaks.
    }
  }
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min;
  }
  return Math.min(max, Math.max(min, value));
}

function round2(value: number): number {
  return Number.isFinite(value) ? Math.round(value * 100) / 100 : 0;
}

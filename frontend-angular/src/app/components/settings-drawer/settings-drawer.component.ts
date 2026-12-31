import { Component, EventEmitter, Input, Output, computed, inject, signal } from '@angular/core';
import {
  CHUNK_OVERLAP_MAX,
  CHUNK_OVERLAP_MIN,
  CHUNK_SIZE_MAX,
  CHUNK_SIZE_MIN,
  FONT_SCALES,
  FontScale,
  LocalSettings,
  MIN_SCORE_MAX,
  MIN_SCORE_MIN,
  MIN_SCORE_RECOMMENDED,
  MIN_SCORE_STEP,
  TOP_K_MAX,
  TOP_K_MIN,
} from '../../models/settings.model';
import { SettingsService } from '../../services/settings.service';
import { IconComponent } from '../icon/icon.component';

@Component({
  selector: 'app-settings-drawer',
  standalone: true,
  imports: [IconComponent],
  template: `
    @if (open) {
      <div class="scrim" (click)="close.emit()"></div>

      <aside class="drawer" role="dialog" aria-modal="true" aria-label="Local settings">
        <header class="drawer__head">
          <div>
            <h2>Local Settings</h2>
            <p class="drawer__sub">Stored in this browser only · applied to every new question</p>
          </div>
          <button class="drawer__close" type="button" (click)="close.emit()" aria-label="Close settings">
            <app-icon name="close" [size]="16" />
          </button>
        </header>

        <div class="drawer__body">
          @if (loadError()) {
            <div class="notice notice--warn">
              <app-icon name="alert" [size]="14" />
              <span>{{ loadError() }}</span>
            </div>
          }

          <!-- Appearance -->
          <section class="field field--appearance">
            <div class="field__head">
              <label id="font-scale-label">Interface Font Size</label>
              <span class="field__badge">live preview</span>
            </div>
            <div class="segmented" role="group" aria-labelledby="font-scale-label">
              @for (option of fontScaleOptions; track option.value) {
                <button
                  type="button"
                  class="segmented__btn"
                  [class.segmented__btn--active]="value.fontScale === option.value"
                  [attr.aria-pressed]="value.fontScale === option.value"
                  (click)="setFontScale(option.value)"
                >
                  {{ option.label }}
                </button>
              }
            </div>
            <p class="field__hint">
              Scales document list, conversation, citations and inputs together. Saved in this
              browser.
            </p>
          </section>

          <!-- Chat model -->
          <section class="field">
            <div class="field__head">
              <label for="chat-model-select">Chat Model</label>
              <span class="field__badge">{{ providerLabel() }}</span>
            </div>

            @if (availableModels().length > 0) {
              <select
                id="chat-model-select"
                class="control"
                [value]="selectedModel"
                (change)="setModel($any($event.target).value)"
              >
                @for (model of modelOptions(); track model) {
                  <option [value]="model">{{ model }}</option>
                }
              </select>
            } @else {
              <input
                class="control control--mono"
                type="text"
                [value]="value.chatModel"
                (input)="setModel($any($event.target).value)"
                placeholder="e.g. llama3.1:8b"
                spellcheck="false"
                autocomplete="off"
                aria-label="Chat model name"
              />
            }
            <p class="field__hint">
              @if (availableModels().length > 0) {
                Detected {{ availableModels().length }} local chat model(s) from Ollama.
              } @else {
                No models detected from Ollama. Type the model tag you have pulled, e.g.
                <code>llama3.1:8b</code>.
              }
            </p>
          </section>

          <!-- Top-K -->
          <section class="field">
            <div class="field__head">
              <label for="topk-range">Top-K</label>
              <span class="field__value">{{ value.topK }}</span>
            </div>
            <input
              id="topk-range"
              type="range"
              class="range"
              [min]="topKMin"
              [max]="topKMax"
              step="1"
              [value]="value.topK"
              (input)="setNumber('topK', $any($event.target).value)"
            />
            <p class="field__hint">
              How many chunks are retrieved per question. Higher = more context, slower and noisier.
            </p>
          </section>

          <!-- Min similarity -->
          <section class="field">
            <div class="field__head">
              <label for="min-score-range">Min Similarity Score</label>
              <span class="field__value">{{ value.minSimilarityScore.toFixed(2) }}</span>
            </div>
            <input
              id="min-score-range"
              type="range"
              class="range"
              [min]="minScoreMin"
              [max]="minScoreMax"
              [step]="minScoreStep"
              [value]="value.minSimilarityScore"
              (input)="setNumber('minSimilarityScore', $any($event.target).value)"
            />
            <div class="range__scale">
              <span>0.00</span>
              <span>0.95</span>
            </div>
            <p class="field__hint">
              Chunks below this cosine similarity are discarded. If nothing clears it, the model is
              never called and the answer is refused.
              <strong class="field__reco">
                Recommended {{ recommendedLow }}–{{ recommendedHigh }} for
                <code>{{ embeddingModel() || 'nomic-embed-text' }}</code
                >.
              </strong>
            </p>
          </section>

          <!-- Chunking -->
          <section class="field">
            <div class="field__head">
              <label>Chunk Size / Overlap</label>
              <span class="field__badge">used by Re-ingest</span>
            </div>
            <div class="field__pair">
              <div class="field__pair-item">
                <span class="field__pair-label">Size</span>
                <input
                  class="control control--mono"
                  type="number"
                  [min]="chunkSizeMin"
                  [max]="chunkSizeMax"
                  step="50"
                  [value]="value.chunkSize"
                  (input)="setNumber('chunkSize', $any($event.target).value)"
                  aria-label="Chunk size"
                />
              </div>
              <div class="field__pair-item">
                <span class="field__pair-label">Overlap</span>
                <input
                  class="control control--mono"
                  type="number"
                  [min]="chunkOverlapMin"
                  [max]="chunkOverlapMax"
                  step="10"
                  [value]="value.chunkOverlap"
                  (input)="setNumber('chunkOverlap', $any($event.target).value)"
                  aria-label="Chunk overlap"
                />
              </div>
            </div>
            <p class="field__hint">
              Applies the next time you press <strong>Re-ingest</strong> on a document. Overlap must
              stay below size (kept at size − 100).
            </p>
          </section>
        </div>

        <footer class="drawer__foot">
          <button class="btn btn--sm" type="button" (click)="reset()" [disabled]="!isDirty()">
            <app-icon name="refresh" [size]="13" />
            Restore Defaults
          </button>
          <span class="drawer__saved" [class.drawer__saved--visible]="justSaved()">
            Auto-saved
          </span>          <button class="btn btn--sm btn--primary" type="button" (click)="close.emit()">Done</button>
        </footer>
      </aside>
    }
  `,
  styles: [
    `
      .scrim {
        position: fixed;
        inset: 0;
        background: rgba(16, 24, 40, 0.32);
        z-index: 40;
        animation: fade 0.16s ease;
      }

      @keyframes fade {
        from {
          opacity: 0;
        }
      }

      .drawer {
        position: fixed;
        top: 0;
        right: 0;
        bottom: 0;
        width: 380px;
        max-width: 92vw;
        background: var(--c-surface);
        border-left: 1px solid var(--c-border);
        box-shadow: var(--shadow-lg);
        z-index: 50;
        display: flex;
        flex-direction: column;
        animation: slide 0.2s cubic-bezier(0.22, 1, 0.36, 1);
      }

      @keyframes slide {
        from {
          transform: translateX(24px);
          opacity: 0.6;
        }
      }

      .drawer__head {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 10px;
        padding: 15px 16px 12px;
        border-bottom: 1px solid var(--c-border);
      }

      .drawer__head h2 {
        font-size: 0.9062rem;
        font-weight: 680;
        letter-spacing: -0.01em;
      }

      .drawer__sub {
        font-size: 0.7188rem;
        color: var(--c-text-subtle);
        margin-top: 2px;
      }

      .drawer__close {
        width: 26px;
        height: 26px;
        flex: none;
        display: grid;
        place-items: center;
        border-radius: var(--r-sm);
        color: var(--c-text-muted);
      }

      .drawer__close:hover {
        background: var(--c-surface-hover);
        color: var(--c-text);
      }

      .drawer__body {
        flex: 1;
        overflow-y: auto;
        padding: 4px 16px 16px;
        display: flex;
        flex-direction: column;
        gap: 4px;
      }

      .notice {
        display: flex;
        gap: 7px;
        align-items: flex-start;
        padding: 8px 10px;
        border-radius: var(--r-sm);
        font-size: 0.7188rem;
        line-height: 1.5;
        margin-top: 12px;
      }

      .notice--warn {
        background: var(--c-amber-soft);
        color: var(--c-amber);
      }

      .field {
        padding: 14px 0;
        border-bottom: 1px solid var(--c-border);
        display: flex;
        flex-direction: column;
        gap: 7px;
      }

      .field:last-child {
        border-bottom: none;
      }

      .field__head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }

      .field__head label {
        font-size: 0.7812rem;
        font-weight: 620;
      }

      .field__badge {
        font-size: 0.625rem;
        font-weight: 600;
        padding: 1px 6px;
        border-radius: 999px;
        background: var(--c-surface-sunken);
        color: var(--c-text-subtle);
        text-transform: uppercase;
        letter-spacing: 0.04em;
      }

      .segmented {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 2px;
        padding: 2px;
        border: 1px solid var(--c-border);
        border-radius: var(--r-sm);
        background: var(--c-surface-sunken);
      }

      .segmented__btn {
        padding: 5px 4px;
        border-radius: 4px;
        font-size: 0.75rem;
        font-weight: 600;
        color: var(--c-text-muted);
        text-align: center;
        transition: background 0.15s ease, color 0.15s ease, box-shadow 0.15s ease;
      }

      .segmented__btn:hover {
        background: var(--c-surface-hover);
        color: var(--c-text);
      }

      .segmented__btn--active {
        background: var(--c-surface);
        color: var(--c-accent);
        box-shadow: var(--shadow-sm);
      }

      .field__value {
        font-family: var(--font-mono);
        font-size: 0.75rem;
        font-weight: 700;
        color: var(--c-accent);
        background: var(--c-accent-soft);
        padding: 1px 7px;
        border-radius: 4px;
      }

      .control {
        width: 100%;
        padding: 7px 9px;
        border: 1px solid var(--c-border-strong);
        border-radius: var(--r-sm);
        background: var(--c-surface);
        font-size: 0.7812rem;
        outline: none;
        transition: border-color 0.15s ease, box-shadow 0.15s ease;
      }

      .control:focus {
        border-color: var(--c-accent);
        box-shadow: 0 0 0 3px rgba(47, 95, 216, 0.12);
      }

      .control--mono {
        font-family: var(--font-mono);
        font-size: 0.75rem;
      }

      .range {
        width: 100%;
        height: 18px;
        accent-color: var(--c-accent);
        cursor: pointer;
      }

      .range__scale {
        display: flex;
        justify-content: space-between;
        font-size: 0.625rem;
        color: var(--c-text-subtle);
        margin-top: -4px;
      }

      .field__hint {
        font-size: 0.6875rem;
        line-height: 1.55;
        color: var(--c-text-subtle);
      }

      .field__hint code,
      .field__reco code {
        font-family: var(--font-mono);
        font-size: 0.6562rem;
        background: var(--c-surface-sunken);
        padding: 0 3px;
        border-radius: 3px;
      }

      .field__reco {
        display: block;
        margin-top: 3px;
        color: var(--c-text-muted);
        font-weight: 550;
      }

      .field__pair {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 10px;
      }

      .field__pair-item {
        display: flex;
        flex-direction: column;
        gap: 3px;
      }

      .field__pair-label {
        font-size: 0.6562rem;
        color: var(--c-text-subtle);
        font-weight: 600;
        text-transform: uppercase;
        letter-spacing: 0.04em;
      }

      .drawer__foot {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 12px 16px;
        border-top: 1px solid var(--c-border);
        background: var(--c-surface-sunken);
      }

      .drawer__saved {
        margin-left: auto;
        font-size: 0.6562rem;
        color: var(--c-green);
        opacity: 0;
        transition: opacity 0.2s ease;
      }

      .drawer__saved--visible {
        opacity: 1;
      }
    `,
  ],
})
export class SettingsDrawerComponent {
  @Input() open = false;
  @Output() close = new EventEmitter<void>();

  private settingsService = inject(SettingsService);

  readonly topKMin = TOP_K_MIN;
  readonly topKMax = TOP_K_MAX;
  readonly minScoreMin = MIN_SCORE_MIN;
  readonly minScoreMax = MIN_SCORE_MAX;
  readonly minScoreStep = MIN_SCORE_STEP;
  readonly chunkSizeMin = CHUNK_SIZE_MIN;
  readonly chunkSizeMax = CHUNK_SIZE_MAX;
  readonly chunkOverlapMin = CHUNK_OVERLAP_MIN;
  readonly chunkOverlapMax = CHUNK_OVERLAP_MAX;
  readonly recommendedLow = MIN_SCORE_RECOMMENDED.low.toFixed(2);
  readonly recommendedHigh = MIN_SCORE_RECOMMENDED.high.toFixed(2);
  readonly fontScaleOptions: ReadonlyArray<{ value: FontScale; label: string }> = FONT_SCALES.map(
    (value) => ({ value, label: value.charAt(0).toUpperCase() + value.slice(1) }),
  );

  /** Briefly flashes "Auto-saved" whenever a value changes. */
  readonly justSaved = signal(false);
  private savedTimer?: ReturnType<typeof setTimeout>;

  get value(): LocalSettings {
    return this.settingsService.settings();
  }

  /**
   * Keep the select bound to a real option. `modelOptions` retains the saved
   * model even after it disappears from Ollama, so a deleted model stays
   * visible instead of leaving the select blank; the first option is a final
   * guard for an unexpectedly empty current value.
   */
  get selectedModel(): string {
    const current = this.value.chatModel;
    const options = this.modelOptions();
    return options.includes(current) ? current : (options[0] ?? current);
  }

  readonly modelOptions = this.settingsService.modelOptions;
  readonly availableModels = this.settingsService.availableModels;
  readonly embeddingModel = this.settingsService.embeddingModel;
  readonly loadError = this.settingsService.loadError;
  readonly isDirty = this.settingsService.isDirty;

  readonly providerLabel = computed(() => {
    const provider = this.settingsService.llmProvider() || 'local';
    if (provider.toLowerCase() === 'ollama') {
      return 'Ollama';
    }
    if (provider.toLowerCase() === 'openai_compatible') {
      return 'OpenAI-compatible';
    }
    return provider;
  });

  setModel(value: string): void {
    this.settingsService.update('chatModel', value);
    this.flashSaved();
  }

  setNumber(key: 'topK' | 'minSimilarityScore' | 'chunkSize' | 'chunkOverlap', raw: string): void {
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) {
      return;
    }
    this.settingsService.update(key, parsed);
    this.flashSaved();
  }

  setFontScale(scale: FontScale): void {
    this.settingsService.update('fontScale', scale);
    this.flashSaved();
  }

  reset(): void {
    this.settingsService.resetToDefaults();
    this.flashSaved();
  }

  private flashSaved(): void {
    this.justSaved.set(true);
    clearTimeout(this.savedTimer);
    this.savedTimer = setTimeout(() => this.justSaved.set(false), 1400);
  }
}

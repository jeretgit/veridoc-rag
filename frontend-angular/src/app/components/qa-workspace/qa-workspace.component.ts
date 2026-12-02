import {
  Component,
  ElementRef,
  Injector,
  Input,
  ViewChild,
  afterNextRender,
  inject,
  signal,
} from '@angular/core';
import { DatePipe } from '@angular/common';
import { ChatResponse } from '../../models/chat.model';
import { LocalSettings } from '../../models/settings.model';
import { ChatService } from '../../services/chat.service';
import { CitationCardComponent, ExpandCommand } from '../citation-card/citation-card.component';
import { IconComponent } from '../icon/icon.component';

/** One entry of the in-memory conversation. */
interface Turn {
  id: number;
  question: string;
  answer: string | null;
  grounded: boolean;
  modelUsed: string;
  citations: ChatResponse['citations'];
  error: string | null;
  pending: boolean;
  createdAt: Date;
  /** Current expand-all command for this turn's citation group. */
  expandCommand: ExpandCommand | null;
  expandAll: boolean;
  /** Documents the question was scoped to, resolved to file names. */
  scopeLabel: string;
}

@Component({
  selector: 'app-qa-workspace',
  standalone: true,
  imports: [IconComponent, CitationCardComponent, DatePipe],
  template: `
    <section class="workspace">
      <!-- Conversation header -->
      <div class="workspace__bar">
        <div class="workspace__title-row">
          <h2>Verifiable Q&amp;A</h2>
          @if (turns().length > 0) {
            <span class="workspace__turn-count">{{ turns().length }} turn(s)</span>
          }
        </div>
        <button
          class="btn btn--sm btn--ghost"
          type="button"
          (click)="clear()"
          [disabled]="turns().length === 0 || busy()"
        >
          <app-icon name="trash" [size]="13" />
          Clear
        </button>
      </div>

      <!-- Transcript -->
      <div class="transcript" #transcript>
        @if (turns().length === 0) {
          <div class="placeholder">
            <div class="placeholder__mark"><app-icon name="file" [size]="22" /></div>
            <h3>Ask a question about your documents</h3>
            <p>
              Answers are generated only from the chunks retrieved above the similarity floor, and
              every claim is traced back to a numbered source with its page number.
            </p>
            <ul class="placeholder__hints">
              <li>Upload a PDF, DOCX, MD, or TXT file in the library on the left.</li>
              <li>Optionally tick specific documents to narrow the search.</li>
              <li>Open <strong>Settings</strong> to pick a model or tune strictness.</li>
            </ul>
          </div>
        }

        @for (turn of turns(); track turn.id) {
          <!-- Question -->
          <div class="turn turn--question">
            <div class="bubble-question">
              <p class="bubble-question__text">{{ turn.question }}</p>
              <div class="bubble-question__meta">
                <span>{{ turn.createdAt | date: 'HH:mm:ss' }}</span>
                <span class="bubble-question__sep">·</span>
                <span>{{ turn.scopeLabel }}</span>
              </div>
            </div>
          </div>

          <!-- Answer -->
          <div class="turn turn--answer">
            @if (turn.pending) {
              <div class="answer-card answer-card--pending">
                <div class="answer-card__status">
                  <span class="spinner"></span>
                  <span>Retrieving context and generating with</span>
                  <code class="model-name">{{ turn.modelUsed }}</code>
                </div>
                <div class="skeleton">
                  <span></span><span></span><span class="skeleton--short"></span>
                </div>
              </div>
            } @else if (turn.error) {
              <div class="answer-card answer-card--error">
                <div class="answer-card__badges">
                  <span class="chip chip--red">
                    <app-icon name="alert" [size]="11" />
                    Request Failed
                  </span>
                </div>
                <p class="answer-card__error-text">{{ turn.error }}</p>
              </div>
            } @else {
              <div class="answer-card">
                <div class="answer-card__badges">
                  @if (turn.grounded) {
                    <span class="chip chip--green">
                      <app-icon name="check" [size]="11" />
                      Grounded
                    </span>
                  } @else {
                    <span class="chip chip--amber">
                      <app-icon name="alert" [size]="11" />
                      No Matching Context
                    </span>
                  }
                  <span class="chip chip--neutral">
                    <span class="model-name">{{ turn.modelUsed }}</span>
                  </span>
                  @if (turn.citations.length > 0) {
                    <span class="answer-card__count">
                      {{ turn.citations.length }} source{{ turn.citations.length === 1 ? '' : 's' }}
                    </span>
                  }
                </div>

                <p class="answer-card__body">{{ turn.answer }}</p>

                @if (turn.citations.length > 0) {
                  <div class="citations">
                    <div class="citations__head">
                      <span class="citations__title">Citations</span>
                      <button
                        class="citations__toggle"
                        type="button"
                        (click)="toggleAll(turn)"
                      >
                        <app-icon
                          [name]="turn.expandAll ? 'collapse' : 'expand'"
                          [size]="12"
                        />
                        {{ turn.expandAll ? 'Collapse all' : 'Expand all' }}
                      </button>
                    </div>

                    <div class="citations__list">
                      @for (citation of turn.citations; track $index) {
                        <app-citation-card
                          [citation]="citation"
                          [index]="$index + 1"
                          [expandCommand]="turn.expandCommand"
                          (toggled)="onCitationToggled()"
                        />
                      }
                    </div>
                  </div>
                }
              </div>
            }
          </div>
        }
      </div>

      <!-- Composer -->
      <div class="composer">
        <div class="composer__box" [class.composer__box--busy]="busy()">
          <textarea
            #questionInput
            class="composer__input"
            rows="1"
            [placeholder]="
              busy()
                ? 'Generating an answer…'
                : 'Ask something about your documents — Enter to send, Shift+Enter for a new line'
            "
            [value]="draft()"
            [disabled]="busy()"
            (input)="onInput($event)"
            (keydown)="onKeydown($event)"
            aria-label="Question"
          ></textarea>

          <div class="composer__actions">
            <span class="composer__hint">
              @if (busy()) {
                <span class="spinner"></span>
                <span>{{ activeModelLabel() }}</span>
              } @else {
                <span class="composer__model">
                  <code class="model-name">{{ settings.chatModel }}</code>
                  <span class="composer__sep">·</span>
                  top-{{ settings.topK }}
                  <span class="composer__sep">·</span>
                  min {{ settings.minSimilarityScore.toFixed(2) }}
                </span>
              }
            </span>

            <button
              class="btn btn--primary btn--sm composer__send"
              type="button"
              (click)="send()"
              [disabled]="busy() || !draft().trim()"
            >
              @if (busy()) {
                <span class="spinner"></span>
              } @else {
                <app-icon name="send" [size]="13" />
              }
              Send
            </button>
          </div>
        </div>
      </div>
    </section>
  `,
  styles: [
    `
      /* Three strict bands: a fixed header bar, a scrollable transcript that
         absorbs all spare height, and a composer pinned to the bottom. */
      :host {
        display: flex;
        flex-direction: column;
        flex: 1;
        min-height: 0;
        min-width: 0;
        height: 100%;
        overflow: hidden;
      }

      .workspace {
        display: flex;
        flex-direction: column;
        flex: 1;
        min-height: 0;
        min-width: 0;
        height: 100%;
        overflow: hidden;
        background: var(--c-bg);
      }

      .workspace__bar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 10px 20px;
        border-bottom: 1px solid var(--c-border);
        background: var(--c-surface);
        flex-shrink: 0;
      }

      .workspace__title-row {
        display: flex;
        align-items: center;
        gap: 8px;
      }

      h2 {
        font-size: 0.8125rem;
        font-weight: 650;
        text-transform: uppercase;
        letter-spacing: 0.06em;
        color: var(--c-text-muted);
      }

      .workspace__turn-count {
        font-size: 0.6875rem;
        color: var(--c-text-subtle);
      }

      /* ---- Transcript ---- */
      .transcript {
        flex: 1;
        min-height: 0;
        overflow-y: auto;
        overflow-x: hidden;
        /* Momentum scrolling on iOS inside a fixed-height pane. */
        -webkit-overflow-scrolling: touch;
        overscroll-behavior: contain;
        padding: 20px;
        display: flex;
        flex-direction: column;
        gap: 14px;
      }

      /* Turns size to their content — without this they are flex items that
         would shrink and clip their own text. */
      .turn {
        flex: 0 0 auto;
      }

      /* Centres the empty state in the visible transcript area without
         letting it push the composer down. */
      .placeholder {
        flex: 1;
        min-height: 0;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        margin: 0 auto;
        max-width: 430px;
        text-align: center;
        color: var(--c-text-muted);
        padding: 24px 16px;
      }

      .placeholder__mark {
        width: 46px;
        height: 46px;
        margin: 0 auto 12px;
        border-radius: 12px;
        background: var(--c-surface);
        border: 1px solid var(--c-border);
        color: var(--c-accent);
        display: grid;
        place-items: center;
      }

      .placeholder h3 {
        font-size: 0.9375rem;
        font-weight: 650;
        color: var(--c-text);
        margin-bottom: 6px;
      }

      .placeholder p {
        font-size: 0.7812rem;
        line-height: 1.6;
      }

      .placeholder__hints {
        margin-top: 14px;
        padding-left: 16px;
        font-size: 0.75rem;
        line-height: 1.75;
        text-align: left;
        color: var(--c-text-subtle);
      }

      .turn {
        display: flex;
        flex: 0 0 auto;
      }

      .turn--question {
        justify-content: flex-end;
      }

      .bubble-question {
        max-width: 78%;
        background: var(--c-accent);
        color: #fff;
        padding: 9px 13px;
        border-radius: var(--r-md) var(--r-md) 3px var(--r-md);
        box-shadow: var(--shadow-sm);
      }

      .bubble-question__text {
        font-size: 0.8438rem;
        line-height: 1.55;
        white-space: pre-wrap;
        word-break: break-word;
      }

      .bubble-question__meta {
        margin-top: 4px;
        font-size: 0.6562rem;
        color: rgba(255, 255, 255, 0.72);
        display: flex;
        gap: 4px;
        flex-wrap: wrap;
      }

      .bubble-question__sep {
        opacity: 0.6;
      }

      /* ---- Answer card ---- */
      .answer-card {
        flex: 1;
        min-width: 0;
        max-width: 100%;
        background: var(--c-surface);
        border: 1px solid var(--c-border);
        border-radius: 3px var(--r-md) var(--r-md) var(--r-md);
        padding: 13px 15px;
        box-shadow: var(--shadow-sm);
        display: flex;
        flex-direction: column;
        gap: 10px;
      }

      .answer-card--pending {
        border-style: dashed;
      }

      .answer-card--error {
        border-color: var(--c-red);
        background: #fffafa;
      }

      .answer-card__badges {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-wrap: wrap;
      }

      .answer-card__count {
        font-size: 0.6875rem;
        color: var(--c-text-subtle);
        margin-left: auto;
      }

      .answer-card__body {
        font-size: 0.8438rem;
        line-height: 1.68;
        white-space: pre-wrap;
        word-break: break-word;
        color: var(--c-text);
      }

      .answer-card__error-text {
        font-size: 0.7812rem;
        color: var(--c-red);
        line-height: 1.6;
        white-space: pre-wrap;
      }

      .answer-card__status {
        display: flex;
        align-items: center;
        gap: 7px;
        font-size: 0.7812rem;
        color: var(--c-text-muted);
        flex-wrap: wrap;
      }

      .model-name {
        font-family: var(--font-mono);
        font-size: 0.6875rem;
      }

      .skeleton {
        display: flex;
        flex-direction: column;
        gap: 7px;
      }

      .skeleton span {
        height: 9px;
        border-radius: 4px;
        background: linear-gradient(
          90deg,
          var(--c-surface-sunken) 25%,
          var(--c-surface-hover) 50%,
          var(--c-surface-sunken) 75%
        );
        background-size: 200% 100%;
        animation: shimmer 1.3s ease-in-out infinite;
      }

      .skeleton span:nth-child(2) {
        width: 88%;
        animation-delay: 0.1s;
      }

      .skeleton .skeleton--short {
        width: 55%;
        animation-delay: 0.2s;
      }

      @keyframes shimmer {
        0% {
          background-position: 200% 0;
        }
        100% {
          background-position: -200% 0;
        }
      }

      /* ---- Citations ---- */
      .citations {
        border-top: 1px solid var(--c-border);
        padding-top: 9px;
      }

      .citations__head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        margin-bottom: 7px;
      }

      .citations__title {
        font-size: 0.6562rem;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.07em;
        color: var(--c-text-subtle);
      }

      .citations__toggle {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        font-size: 0.6875rem;
        font-weight: 550;
        color: var(--c-accent);
        padding: 2px 5px;
        border-radius: 4px;
      }

      .citations__toggle:hover {
        background: var(--c-accent-soft);
      }

      .citations__list {
        display: flex;
        flex-direction: column;
        gap: 6px;
      }

      /* ---- Composer ---- */
      .composer {
        flex-shrink: 0;
        padding: 12px 20px 16px;
        border-top: 1px solid var(--c-border);
        background: var(--c-surface);
        box-shadow: 0 -1px 0 rgba(16, 24, 40, 0.02);
      }

      .composer__box {
        border: 1px solid var(--c-border-strong);
        border-radius: var(--r-md);
        background: var(--c-surface);
        padding: 8px 10px;
        transition: border-color 0.15s ease, box-shadow 0.15s ease;
      }

      .composer__box:focus-within {
        border-color: var(--c-accent);
        box-shadow: 0 0 0 3px rgba(47, 95, 216, 0.12);
      }

      .composer__box--busy {
        background: var(--c-surface-sunken);
      }

      .composer__input {
        width: 100%;
        border: none;
        outline: none;
        resize: none;
        font-size: 0.8438rem;
        line-height: 1.55;
        max-height: 180px;
        min-height: 24px;
        background: transparent;
        padding: 2px 0;
      }

      .composer__input::placeholder {
        color: var(--c-text-subtle);
      }

      .composer__actions {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        margin-top: 6px;
      }

      .composer__hint {
        font-size: 0.6875rem;
        color: var(--c-text-subtle);
        display: flex;
        align-items: center;
        gap: 6px;
        min-width: 0;
      }

      .composer__model {
        display: flex;
        align-items: center;
        gap: 5px;
      }

      .composer__sep {
        color: var(--c-border-strong);
      }

      .composer__send {
        flex: none;
      }

      @media (max-width: 900px) {
        .transcript,
        .composer {
          padding-left: 14px;
          padding-right: 14px;
        }
        .bubble-question {
          max-width: 88%;
        }
      }
    `,
  ],
})
export class QaWorkspaceComponent {
  @Input({ required: true }) settings!: LocalSettings;
  /** Human-readable scope label, e.g. "all READY documents" or "2 documents". */
  @Input() scopeLabel = 'all READY documents';
  /** Document ids the next question is limited to (empty = all READY docs). */
  @Input() documentIds: string[] = [];

  @ViewChild('transcript') transcriptRef?: ElementRef<HTMLElement>;
  @ViewChild('questionInput') questionInputRef?: ElementRef<HTMLTextAreaElement>;

  private chatService = inject(ChatService);
  private injector = inject(Injector);

  readonly turns = signal<Turn[]>([]);
  readonly draft = signal('');
  readonly busy = signal(false);
  readonly activeModelLabel = signal('');

  private nextId = 1;

  onInput(event: Event): void {
    const el = event.target as HTMLTextAreaElement;
    this.draft.set(el.value);
    this.autoGrow(el);
  }

  onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      this.send();
    }
  }

  send(): void {
    const question = this.draft().trim();
    if (!question || this.busy()) {
      return;
    }

    const model = this.settings.chatModel;
    const turn: Turn = {
      id: this.nextId++,
      question,
      answer: null,
      grounded: false,
      modelUsed: model,
      citations: [],
      error: null,
      pending: true,
      createdAt: new Date(),
      expandCommand: null,
      expandAll: false,
      scopeLabel: this.scopeLabel,
    };

    this.turns.update((list) => [...list, turn]);
    this.draft.set('');
    this.resetComposerHeight();
    this.busy.set(true);
    this.activeModelLabel.set(`Generating with ${model}…`);
    this.scrollToBottom();

    this.chatService
      .query({
        question,
        documentIds: this.documentIds.length > 0 ? [...this.documentIds] : undefined,
        topK: this.settings.topK,
        minScore: this.settings.minSimilarityScore,
        model,
      })
      .subscribe({
        next: (response) => {
          this.patchTurn(turn.id, {
            answer: response.answer,
            grounded: response.grounded,
            modelUsed: response.modelUsed,
            citations: response.citations ?? [],
            pending: false,
            error: null,
          });
          this.finish();
        },
        error: (err) => {
          this.patchTurn(turn.id, {
            pending: false,
            error: this.describeError(err),
          });
          this.finish();
        },
      });
  }

  toggleAll(turn: Turn): void {
    const expandAll = !turn.expandAll;
    this.patchTurn(turn.id, {
      expandAll,
      // New object identity so every card's ngOnChanges fires.
      expandCommand: { expanded: expandAll },
    });
  }

  clear(): void {
    if (this.busy()) {
      return;
    }
    this.turns.set([]);
    this.focusComposer();
  }

  /** Called when a citation card is expanded so it is not clipped off-screen. */
  onCitationToggled(): void {
    const el = this.transcriptRef?.nativeElement;
    if (!el) {
      return;
    }
    // Only follow when the reader was already parked near the bottom — do not
    // yank them away from a card they scrolled up to read.
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    this.scrollToBottom(distanceFromBottom < 220);
  }

  private finish(): void {
    this.busy.set(false);
    this.activeModelLabel.set('');
    this.scrollToBottom();
    this.focusComposer();
  }

  private patchTurn(id: number, patch: Partial<Turn>): void {
    this.turns.update((list) =>
      list.map((turn) => (turn.id === id ? { ...turn, ...patch } : turn)),
    );
  }

  private scrollToBottom(smooth = true): void {
    // Wait for the DOM to settle, then scroll on the next frame so the
    // animation starts from the fully measured scrollHeight.
    afterNextRender(
      () => {
        const el = this.transcriptRef?.nativeElement;
        if (!el) {
          return;
        }
        requestAnimationFrame(() => {
          const behavior: ScrollToOptions['behavior'] = smooth ? 'smooth' : 'auto';
          el.scrollTo({ top: el.scrollHeight, behavior });
        });
      },
      { injector: this.injector },
    );
  }

  private focusComposer(): void {
    this.questionInputRef?.nativeElement?.focus();
  }

  private resetComposerHeight(): void {
    const el = this.questionInputRef?.nativeElement;
    if (el) {
      el.style.height = 'auto';
    }
  }

  private autoGrow(el: HTMLTextAreaElement): void {
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }

  private describeError(err: unknown): string {
    const body = (err as { error?: { message?: string; error?: string } })?.error;
    if (body?.message) {
      return body.message;
    }
    const status = (err as { status?: number })?.status;
    if (status === 504) {
      return 'The request timed out. A local model can take a while on first run — try again, or pick a smaller model in Settings.';
    }
    if (status === 502) {
      return 'The AI service could not be reached. Check that Ollama is running.';
    }
    return 'Something went wrong while generating the answer.';
  }
}

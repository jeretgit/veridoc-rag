import {
  Component,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
  signal,
} from '@angular/core';
import { Citation } from '../../models/chat.model';
import { IconComponent } from '../icon/icon.component';

/**
 * One numbered source card. Collapsed it shows `[n] file · p.PAGE · NN%`;
 * expanding reveals the full retrieved snippet.
 *
 * Group-level "expand all / collapse all" is driven by an `expandToken`
 * object identity change that carries a target state — the parent swaps the
 * token and every card follows. Local clicks are independent of it.
 */
export interface ExpandCommand {
  expanded: boolean;
}

@Component({
  selector: 'app-citation-card',
  standalone: true,
  imports: [IconComponent],
  template: `
    <div class="citation" [class.citation--open]="expanded()">
      <button
        class="citation__header"
        type="button"
        (click)="toggle()"
        [attr.aria-expanded]="expanded()"
      >
        <span class="citation__index">[{{ index }}]</span>

        <span class="citation__summary">
          <span class="citation__file" [title]="citation.fileName">{{ citation.fileName }}</span>
          <span class="citation__sep">·</span>
          <span class="citation__page">p.{{ citation.pageNumber }}</span>
          <span class="citation__sep">·</span>
          <span class="citation__score">{{ percent(citation.score) }}%</span>
        </span>

        <span class="citation__chevron" [class.is-open]="expanded()">
          <app-icon name="chevron" [size]="14" />
        </span>
      </button>

      @if (expanded()) {
        <div class="citation__body">
          <div class="citation__meta">
            Chunk #{{ citation.chunkIndex }} · cosine similarity {{ citation.score.toFixed(4) }}
          </div>
          <p class="citation__snippet">{{ citation.snippet }}</p>
        </div>
      }
    </div>
  `,
  styles: [
    `
      .citation {
        border: 1px solid var(--c-border);
        border-radius: var(--r-sm);
        background: var(--c-surface);
        overflow: hidden;
        transition: border-color 0.15s ease;
      }

      .citation:hover {
        border-color: var(--c-border-strong);
      }

      .citation--open {
        border-color: var(--c-accent);
      }

      .citation__header {
        width: 100%;
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 7px 10px;
        text-align: left;
        background: transparent;
      }

      .citation__header:hover {
        background: var(--c-surface-sunken);
      }

      .citation__index {
        font-family: var(--font-mono);
        font-size: 0.6875rem;
        font-weight: 700;
        color: var(--c-accent);
        flex: none;
      }

      .citation__summary {
        flex: 1;
        min-width: 0;
        display: flex;
        align-items: center;
        gap: 5px;
        font-size: 0.7188rem;
        color: var(--c-text-muted);
      }

      .citation__file {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        max-width: 210px;
        font-weight: 550;
        color: var(--c-text);
      }

      .citation__sep {
        color: var(--c-border-strong);
      }

      .citation__page {
        flex: none;
      }

      .citation__score {
        flex: none;
        padding: 0 5px;
        border-radius: 4px;
        background: var(--c-green-soft);
        color: var(--c-green);
        font-weight: 650;
        font-size: 0.6562rem;
      }

      .citation__chevron {
        flex: none;
        color: var(--c-text-subtle);
        display: inline-flex;
        transition: transform 0.18s ease;
      }

      .citation__chevron.is-open {
        transform: rotate(90deg);
      }

      .citation__body {
        padding: 8px 10px 10px;
        border-top: 1px solid var(--c-border);
      }

      .citation__meta {
        font-size: 0.6562rem;
        color: var(--c-text-subtle);
        margin-bottom: 5px;
      }

      .citation__snippet {
        font-size: 0.75rem;
        line-height: 1.6;
        color: var(--c-text-muted);
        white-space: pre-wrap;
        word-break: break-word;
        max-height: 260px;
        overflow-y: auto;
        padding: 8px 10px;
        background: var(--c-surface-sunken);
        border-radius: var(--r-sm);
        border-left: 2px solid var(--c-accent);
      }
    `,
  ],
})
export class CitationCardComponent implements OnChanges {
  @Input({ required: true }) citation!: Citation;
  /** 1-based number matching the `[n]` markers in the answer text. */
  @Input({ required: true }) index!: number;
  /** Flipping this object forces every card in a group open or closed. */
  @Input() expandCommand: ExpandCommand | null = null;

  /** Emitted whenever this card opens or closes (local or group-driven). */
  @Output() toggled = new EventEmitter<boolean>();

  readonly expanded = signal(false);

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['expandCommand'] && this.expandCommand) {
      this.expanded.set(this.expandCommand.expanded);
      this.toggled.emit(this.expandCommand.expanded);
    }
  }

  toggle(): void {
    this.expanded.update((v) => !v);
    this.toggled.emit(this.expanded());
  }

  /** Similarity as an integer percentage, e.g. 0.7686 -> 77. */
  percent(score: number): number {
    return Math.round((score ?? 0) * 100);
  }
}

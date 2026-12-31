import {
  Component,
  EventEmitter,
  OnDestroy,
  OnInit,
  Output,
  inject,
  signal,
} from '@angular/core';
import { HealthService } from '../../services/health.service';
import { HealthResponse } from '../../models/health.model';
import { IconComponent } from '../icon/icon.component';

type HealthState = 'up' | 'warn' | 'down' | 'unknown';

interface HealthIndicator {
  key: string;
  label: string;
  state: HealthState;
  detail: string;
}

@Component({
  selector: 'app-header',
  standalone: true,
  imports: [IconComponent],
  template: `
    <header class="header">
      <div class="brand">
        <div class="brand__mark" aria-hidden="true">VD</div>
        <div class="brand__text">
          <span class="brand__name">VeriDoc RAG</span>
          <span class="brand__tagline">Local-First Verifiable Document Q&amp;A</span>
        </div>
      </div>

      <div class="header__actions">
        <button
          class="health"
          type="button"
          (click)="refresh()"
          [disabled]="loading()"
          [title]="'Click to refresh system status'"
        >
          @for (indicator of indicators(); track indicator.key) {
            <span class="health__item" [attr.data-state]="indicator.state" [title]="indicator.detail">
              <span class="health__dot" aria-hidden="true"></span>
              <span class="health__label">{{ indicator.label }}</span>
            </span>
          }
          <span class="health__refresh" [class.is-spinning]="loading()" aria-hidden="true">
            <app-icon name="refresh" [size]="13" />
          </span>
          <span class="sr-only">Refresh system status</span>
        </button>

        <button class="btn btn--sm settings-btn" type="button" (click)="settingsClick.emit()">
          <app-icon name="settings" [size]="14" />
          Settings
        </button>
      </div>
    </header>
  `,
  styles: [
    `
      :host {
        display: block;
        flex-shrink: 0;
      }

      .header {
        height: var(--header-h);
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 16px;
        padding: 0 18px;
        background: var(--c-surface);
        border-bottom: 1px solid var(--c-border);
        position: relative;
        z-index: 30;
      }

      .brand {
        display: flex;
        align-items: center;
        gap: 10px;
        min-width: 0;
      }

      .brand__mark {
        width: 30px;
        height: 30px;
        flex: none;
        border-radius: 8px;
        background: linear-gradient(140deg, #2f5fd8, #4f8bef);
        color: #fff;
        font-size: 0.6875rem;
        font-weight: 700;
        letter-spacing: 0.04em;
        display: grid;
        place-items: center;
      }

      .brand__text {
        display: flex;
        flex-direction: column;
        min-width: 0;
        line-height: 1.25;
      }

      .brand__name {
        font-size: 0.9062rem;
        font-weight: 650;
        letter-spacing: -0.01em;
      }

      .brand__tagline {
        font-size: 0.7188rem;
        color: var(--c-text-subtle);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .header__actions {
        display: flex;
        align-items: center;
        gap: 10px;
        flex: none;
      }

      /* Compact status strip doubles as the refresh control. */
      .health {
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 5px 10px;
        border-radius: 999px;
        border: 1px solid var(--c-border);
        background: var(--c-surface-sunken);
        transition: border-color 0.15s ease, background 0.15s ease;
      }

      .health:hover:not(:disabled) {
        border-color: var(--c-border-strong);
        background: var(--c-surface-hover);
      }

      .health__item {
        display: inline-flex;
        align-items: center;
        gap: 5px;
      }

      .health__dot {
        width: 7px;
        height: 7px;
        border-radius: 50%;
        background: var(--c-text-subtle);
        flex: none;
      }

      .health__item[data-state='up'] .health__dot {
        background: var(--c-green);
        box-shadow: 0 0 0 3px rgba(15, 138, 77, 0.14);
      }

      .health__item[data-state='warn'] .health__dot {
        background: var(--c-amber);
        box-shadow: 0 0 0 3px rgba(168, 100, 0, 0.14);
      }

      .health__item[data-state='down'] .health__dot {
        background: var(--c-red);
        box-shadow: 0 0 0 3px rgba(194, 42, 42, 0.14);
      }

      .health__label {
        font-size: 0.7188rem;
        font-weight: 550;
        color: var(--c-text-muted);
      }

      .health__item[data-state='warn'] .health__label {
        color: var(--c-amber);
      }

      .health__item[data-state='down'] .health__label {
        color: var(--c-red);
      }

      .health__refresh {
        display: inline-flex;
        color: var(--c-text-subtle);
        margin-left: 2px;
      }

      .health__refresh.is-spinning {
        animation: spin 0.9s linear infinite;
      }

      .settings-btn {
        padding: 5px 11px;
      }

      @media (max-width: 900px) {
        .brand__tagline {
          display: none;
        }
        .health__label {
          display: none;
        }
        .health {
          gap: 9px;
        }
      }

      @media (max-width: 560px) {
        .header {
          padding: 0 12px;
        }
        .settings-btn span {
          display: none;
        }
      }
    `,
  ],
})
export class HeaderComponent implements OnInit, OnDestroy {
  @Output() settingsClick = new EventEmitter<void>();

  private healthService = inject(HealthService);

  readonly loading = signal(false);
  readonly indicators = signal<HealthIndicator[]>([]);

  private readonly onWindowFocus = (): void => {
    this.refresh();
  };

  private readonly onVisibilityChange = (): void => {
    if (document.visibilityState === 'visible') {
      this.refresh();
    }
  };

  ngOnInit(): void {
    this.refresh();
    window.addEventListener('focus', this.onWindowFocus);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
  }

  ngOnDestroy(): void {
    window.removeEventListener('focus', this.onWindowFocus);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
  }

  refresh(): void {
    if (this.loading()) {
      return;
    }
    this.loading.set(true);

    this.healthService.getHealth().subscribe({
      next: (health) => {
        this.indicators.set(this.toIndicators(health));
        this.loading.set(false);
      },
      error: () => {
        this.indicators.set([
          { key: 'backend', label: 'Backend', state: 'down', detail: 'Backend unreachable' },
          { key: 'database', label: 'DB', state: 'unknown', detail: 'Unknown' },
          { key: 'ai', label: 'AI', state: 'unknown', detail: 'Unknown' },
          {
            key: 'ollama',
            label: 'Ollama',
            state: 'down',
            detail: 'Backend unreachable; Ollama status unknown',
          },
        ]);
        this.loading.set(false);
      },
    });
  }

  private toIndicators(health: HealthResponse): HealthIndicator[] {
    return [
      {
        key: 'backend',
        label: 'Backend',
        state: health.backend === 'up' ? 'up' : 'down',
        detail: `Backend: ${health.backend}`,
      },
      {
        key: 'database',
        label: 'DB',
        state: health.database === 'up' ? 'up' : 'down',
        detail: `Database: ${health.database}`,
      },
      {
        key: 'ai',
        label: 'AI',
        state: this.serviceState(health.aiService),
        detail: `AI Service: ${health.aiService}`,
      },
      this.ollamaIndicator(health),
    ];
  }

  private ollamaIndicator(health: HealthResponse): HealthIndicator {
    const label = this.providerLabel(health.llmProvider);
    const status = (health.ollamaStatus || 'unknown').toLowerCase();
    const ready = health.embeddingModelReady === true;
    const error = health.ollamaError?.trim();

    if (status === 'up' && ready) {
      return {
        key: 'ollama',
        label,
        state: 'up',
        detail: 'Ollama is online and the embedding model is ready.',
      };
    }

    if (status === 'up') {
      return {
        key: 'ollama',
        label,
        state: 'warn',
        detail: error || 'Ollama is online but the configured embedding model is missing.',
      };
    }

    return {
      key: 'ollama',
      label,
      state: 'down',
      detail: error || 'Ollama is unreachable.',
    };
  }

  private serviceState(value: string | undefined): HealthState {
    const normalized = (value || '').toLowerCase();
    return normalized === 'ok' || normalized === 'up' ? 'up' : 'down';
  }

  private providerLabel(provider: string | undefined): string {
    const value = (provider || '').trim();
    if (!value || value.toLowerCase() === 'ollama') {
      return 'Ollama';
    }
    if (value.toLowerCase() === 'openai_compatible') {
      return 'OpenAI-compatible';
    }
    return value.charAt(0).toUpperCase() + value.slice(1);
  }
}

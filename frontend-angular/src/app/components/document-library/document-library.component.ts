import { Component, EventEmitter, Input, Output, inject, signal } from '@angular/core';
import { DocumentDto } from '../../models/document.model';
import { LocalSettings } from '../../models/settings.model';
import { DocumentService } from '../../services/document.service';
import { IconComponent } from '../icon/icon.component';

@Component({
  selector: 'app-document-library',
  standalone: true,
  imports: [IconComponent],
  template: `
    <aside class="library">
      <div class="library__head">
        <div class="library__title-row">
          <h2>Document Library</h2>
          <span class="library__count">{{ documents.length }}</span>
        </div>
        <button
          class="btn btn--sm btn--ghost"
          type="button"
          (click)="refresh.emit()"
          [disabled]="refreshing || uploading()"
          title="Reload the document list"
        >
          <app-icon name="refresh" [size]="13" />
          Reload
        </button>
      </div>

      <!-- Upload dropzone -->
      <div
        class="dropzone"
        [class.dropzone--active]="dragActive()"
        [class.dropzone--busy]="uploading()"
        (dragover)="onDragOver($event)"
        (dragleave)="onDragLeave($event)"
        (drop)="onDrop($event)"
        (click)="fileInput.click()"
        [attr.aria-disabled]="uploading()"
        role="button"
        tabindex="0"
        (keydown.enter)="fileInput.click()"
        (keydown.space)="fileInput.click(); $event.preventDefault()"
      >
        <input
          #fileInput
          type="file"
          accept=".pdf,.docx,.md,.txt"
          class="sr-only"
          [disabled]="uploading()"
          (change)="onFileSelected($event)"
        />

        @if (uploading()) {
          <div class="dropzone__busy">
            <span class="spinner"></span>
            <div>
              <div class="dropzone__busy-title">Uploading &amp; indexing…</div>
              <div class="dropzone__busy-file">{{ uploadingName() }}</div>
            </div>
          </div>
        } @else {
          <div class="dropzone__idle">
            <span class="dropzone__icon"><app-icon name="plus" [size]="16" /></span>
            <div>
              <div class="dropzone__title">
                Drop a PDF, DOCX, MD, or TXT file or click to browse
              </div>
              <div class="dropzone__hint">
                PDF, DOCX, MD, TXT · parsed and embedded on upload · max 20 MB
              </div>
            </div>
          </div>
        }
      </div>

      @if (uploadError()) {
        <div class="banner banner--error" role="alert">
          <app-icon name="alert" [size]="14" />
          <span>{{ uploadError() }}</span>
        </div>
      }

      <!-- Scope hint -->
      <div class="scope">
        @if (selectedIds.length === 0) {
          <app-icon name="file" [size]="13" />
          <span>Searching <strong>all READY documents</strong></span>
        } @else {
          <app-icon name="check" [size]="13" />
          <span>Searching <strong>{{ selectedIds.length }}</strong> selected document(s)</span>
          <button class="scope__clear" type="button" (click)="clearSelection.emit()">reset</button>
        }
      </div>

      <!-- List -->
      <div class="library__list">
        @if (documents.length === 0 && !refreshing) {
          <p class="empty">
            No documents yet. Upload a PDF, DOCX, MD, or TXT file to start.
          </p>
        }

        @for (doc of documents; track doc.id) {
          <article class="doc" [class.doc--selected]="isSelected(doc.id)">
            <div class="doc__row">
              <label class="doc__check" [class.doc__check--hidden]="doc.status !== 'READY'">
                <input
                  type="checkbox"
                  [checked]="isSelected(doc.id)"
                  [disabled]="doc.status !== 'READY'"
                  (change)="toggleSelection(doc.id, $event)"
                />
                <span class="sr-only">Limit answers to {{ doc.fileName }}</span>
              </label>

              <div class="doc__body">
                <div class="doc__name" [title]="doc.fileName">{{ doc.fileName }}</div>
                <div class="doc__meta">
                  <span class="chip" [class]="statusClass(doc.status)">{{ doc.status }}</span>
                  @if (doc.status === 'READY') {
                    <span class="doc__stat">{{ doc.pageCount }}{{ pageUnit(doc.fileName) }}</span>
                    <span class="doc__dot">·</span>
                    <span class="doc__stat">{{ doc.chunkCount }} chunks</span>
                  }
                </div>

                @if (doc.status === 'FAILED' && doc.errorMessage) {
                  <details class="doc__error">
                    <summary class="doc__error-summary" [title]="doc.errorMessage">
                      {{ errorSummary(doc.errorMessage) }}
                    </summary>
                    <pre class="doc__error-raw">{{ doc.errorMessage }}</pre>
                  </details>
                }

                <div class="doc__actions">
                  <button
                    class="btn btn--sm btn--ghost"
                    type="button"
                    [disabled]="busyId() === doc.id || uploading()"
                    (click)="reingest(doc)"
                    [title]="
                      'Re-ingest with chunk size ' +
                      settings.chunkSize +
                      ' / overlap ' +
                      settings.chunkOverlap
                    "
                  >
                    @if (busyId() === doc.id) {
                      <span class="spinner"></span>
                      Re-ingesting…
                    } @else {
                      <app-icon name="reingest" [size]="13" />
                      Re-ingest
                    }
                  </button>

                  @if (confirmDeleteId() === doc.id) {
                    <span class="doc__confirm">
                      <span>Delete?</span>
                      <button class="btn btn--sm btn--danger" type="button" (click)="confirmDelete(doc)">
                        Yes
                      </button>
                      <button class="btn btn--sm btn--ghost" type="button" (click)="cancelDelete()">
                        No
                      </button>
                    </span>
                  } @else {
                    <button
                      class="btn btn--sm btn--ghost doc__delete"
                      type="button"
                      [disabled]="uploading()"
                      (click)="askDelete(doc)"
                      title="Delete this document"
                    >
                      <app-icon name="trash" [size]="13" />
                    </button>
                  }
                </div>
              </div>
            </div>
          </article>
        }
      </div>
    </aside>
  `,
  styles: [
    `
      /* Pane shell: fills the grid cell, never grows past it, and lets only
         the document list scroll. */
      :host {
        display: flex;
        flex-direction: column;
        min-height: 0;
        height: 100%;
        overflow: hidden;
      }

      .library {
        display: flex;
        flex-direction: column;
        gap: 12px;
        padding: 14px;
        background: var(--c-surface);
        border-right: 1px solid var(--c-border);
        flex: 1;
        min-height: 0;
        height: 100%;
        overflow: hidden;
      }

      .library__head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        flex-shrink: 0;
      }

      .library__title-row {
        display: flex;
        align-items: center;
        gap: 7px;
      }

      h2 {
        font-size: 0.8125rem;
        font-weight: 650;
        text-transform: uppercase;
        letter-spacing: 0.06em;
        color: var(--c-text-muted);
      }

      .library__count {
        min-width: 20px;
        padding: 0 6px;
        border-radius: 999px;
        background: var(--c-surface-sunken);
        color: var(--c-text-muted);
        font-size: 0.6875rem;
        font-weight: 600;
        text-align: center;
      }

      /* ---- Dropzone ---- */
      .dropzone {
        border: 1.5px dashed var(--c-border-strong);
        border-radius: var(--r-md);
        padding: 14px;
        cursor: pointer;
        transition: border-color 0.15s ease, background 0.15s ease;
        background: var(--c-surface-sunken);
        flex-shrink: 0;
      }

      .dropzone:hover:not(.dropzone--busy),
      .dropzone:focus-visible {
        border-color: var(--c-accent);
        background: var(--c-accent-soft);
      }

      .dropzone--active {
        border-color: var(--c-accent);
        background: var(--c-accent-soft);
        border-style: solid;
      }

      .dropzone--busy {
        cursor: progress;
      }

      .dropzone__idle,
      .dropzone__busy {
        display: flex;
        align-items: center;
        gap: 10px;
      }

      .dropzone__icon {
        width: 28px;
        height: 28px;
        flex: none;
        border-radius: 7px;
        background: var(--c-surface);
        border: 1px solid var(--c-border);
        color: var(--c-accent);
        display: grid;
        place-items: center;
      }

      .dropzone__title {
        font-size: 0.7812rem;
        font-weight: 600;
      }

      .dropzone__hint {
        font-size: 0.6875rem;
        color: var(--c-text-subtle);
      }

      .dropzone__busy-title {
        font-size: 0.7812rem;
        font-weight: 600;
        color: var(--c-accent);
      }

      .dropzone__busy-file {
        font-size: 0.6875rem;
        color: var(--c-text-muted);
        max-width: 220px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      /* ---- Banners ---- */
      .banner {
        display: flex;
        align-items: flex-start;
        gap: 7px;
        padding: 8px 10px;
        border-radius: var(--r-sm);
        font-size: 0.7188rem;
        line-height: 1.45;
        flex-shrink: 0;
      }

      .banner--error {
        background: var(--c-red-soft);
        color: var(--c-red);
      }

      /* ---- Scope ---- */
      .scope {
        display: flex;
        align-items: center;
        gap: 6px;
        padding: 6px 9px;
        border-radius: var(--r-sm);
        background: var(--c-surface-sunken);
        color: var(--c-text-muted);
        font-size: 0.7188rem;
        flex-shrink: 0;
      }

      .scope strong {
        color: var(--c-text);
        font-weight: 600;
      }

      .scope__clear {
        margin-left: auto;
        color: var(--c-accent);
        font-size: 0.6875rem;
        font-weight: 600;
        text-decoration: underline;
      }

      /* ---- List ---- */
      .library__list {
        flex: 1;
        min-height: 0;
        overflow-y: auto;
        display: flex;
        flex-direction: column;
        gap: 8px;
        margin: 0 -4px;
        padding: 0 4px;
      }

      .empty {
        font-size: 0.75rem;
        color: var(--c-text-subtle);
        text-align: center;
        padding: 22px 8px;
        line-height: 1.6;
      }

      .doc {
        border: 1px solid var(--c-border);
        border-radius: var(--r-md);
        background: var(--c-surface);
        padding: 9px 10px;
        transition: border-color 0.15s ease, box-shadow 0.15s ease;
      }

      .doc:hover {
        border-color: var(--c-border-strong);
      }

      .doc--selected {
        border-color: var(--c-accent);
        box-shadow: inset 0 0 0 1px var(--c-accent);
      }

      .doc__row {
        display: flex;
        gap: 8px;
      }

      .doc__check {
        display: flex;
        align-items: flex-start;
        padding-top: 2px;
        cursor: pointer;
      }

      .doc__check--hidden {
        visibility: hidden;
      }

      .doc__check input {
        width: 14px;
        height: 14px;
        accent-color: var(--c-accent);
        cursor: pointer;
      }

      .doc__body {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 5px;
      }

      .doc__name {
        font-size: 0.7812rem;
        font-weight: 600;
        line-height: 1.35;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .doc__meta {
        display: flex;
        align-items: center;
        gap: 5px;
        flex-wrap: wrap;
      }

      .doc__stat {
        font-size: 0.6875rem;
        color: var(--c-text-subtle);
      }

      .doc__dot {
        color: var(--c-border-strong);
        font-size: 0.6875rem;
      }

      .doc__error {
        font-size: 0.6875rem;
        color: var(--c-red);
        line-height: 1.4;
      }

      .doc__error-summary {
        cursor: pointer;
        overflow-wrap: anywhere;
      }

      .doc__error-raw {
        margin-top: 5px;
        padding: 7px 8px;
        border: 1px solid var(--c-border);
        border-radius: var(--r-sm);
        background: var(--c-surface-sunken);
        color: var(--c-text-muted);
        font-family: var(--font-mono);
        font-size: 0.6562rem;
        line-height: 1.45;
        white-space: pre-wrap;
        overflow-wrap: anywhere;
        max-height: 160px;
        overflow-y: auto;
        user-select: text;
      }

      .doc__actions {
        display: flex;
        align-items: center;
        gap: 4px;
        margin-top: 1px;
      }

      .doc__delete {
        margin-left: auto;
        color: var(--c-text-subtle);
      }

      .doc__delete:hover:not(:disabled) {
        color: var(--c-red);
        background: var(--c-red-soft);
      }

      .doc__confirm {
        display: flex;
        align-items: center;
        gap: 4px;
        margin-left: auto;
        font-size: 0.6875rem;
        color: var(--c-text-muted);
      }

      @media (max-width: 900px) {
        .library {
          border-right: none;
          border-bottom: 1px solid var(--c-border);
        }
      }
    `,
  ],
})
export class DocumentLibraryComponent {
  @Input({ required: true }) documents: DocumentDto[] = [];
  @Input({ required: true }) selectedIds: string[] = [];
  @Input({ required: true }) settings!: LocalSettings;
  @Input() refreshing = false;

  @Output() refresh = new EventEmitter<void>();
  @Output() toggleSelectionChange = new EventEmitter<string>();
  @Output() clearSelection = new EventEmitter<void>();
  @Output() documentsChanged = new EventEmitter<void>();

  private static readonly ALLOWED_EXTENSIONS = ['.pdf', '.docx', '.md', '.txt'];

  private documentService = inject(DocumentService);

  readonly uploading = signal(false);
  readonly uploadingName = signal('');
  readonly uploadError = signal('');
  readonly busyId = signal<string | null>(null);
  readonly confirmDeleteId = signal<string | null>(null);
  readonly dragActive = signal(false);

  onDragOver(event: DragEvent): void {
    event.preventDefault();
    if (this.uploading()) {
      return;
    }
    this.dragActive.set(true);
  }

  onDragLeave(event: DragEvent): void {
    event.preventDefault();
    this.dragActive.set(false);
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragActive.set(false);
    if (this.uploading()) {
      return;
    }
    const file = event.dataTransfer?.files?.[0];
    if (file) {
      this.upload(file);
    }
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (file) {
      this.upload(file);
    }
    // Reset so selecting the same file again still fires (change).
    input.value = '';
  }

  private upload(file: File): void {
    if (this.uploading()) {
      return;
    }

    const extension = this.extensionOf(file.name);
    if (!DocumentLibraryComponent.ALLOWED_EXTENSIONS.includes(extension)) {
      this.uploadError.set(
        `"${file.name}" is not a supported document. Use PDF, DOCX, MD, or TXT.`,
      );
      return;
    }

    this.uploadError.set('');
    this.uploading.set(true);
    this.uploadingName.set(file.name);

    this.documentService.upload(file).subscribe({
      next: () => {
        this.uploading.set(false);
        this.uploadingName.set('');
        this.documentsChanged.emit();
      },
      error: (err) => {
        this.uploading.set(false);
        this.uploadingName.set('');
        this.uploadError.set(this.describeError(err, 'Upload failed'));
        this.documentsChanged.emit();
      },
    });
  }

  reingest(doc: DocumentDto): void {
    if (this.busyId()) {
      return;
    }
    this.busyId.set(doc.id);
    this.uploadError.set('');

    this.documentService.reingest(doc.id, this.settings.chunkSize, this.settings.chunkOverlap).subscribe({
      next: () => {
        this.busyId.set(null);
        this.documentsChanged.emit();
      },
      error: (err) => {
        this.busyId.set(null);
        this.uploadError.set(this.describeError(err, 'Re-ingest failed'));
        this.documentsChanged.emit();
      },
    });
  }

  askDelete(doc: DocumentDto): void {
    this.confirmDeleteId.set(doc.id);
  }

  cancelDelete(): void {
    this.confirmDeleteId.set(null);
  }

  confirmDelete(doc: DocumentDto): void {
    this.confirmDeleteId.set(null);
    this.busyId.set(doc.id);
    this.uploadError.set('');

    this.documentService.delete(doc.id).subscribe({
      next: () => {
        this.busyId.set(null);
        this.toggleSelectionChange.emit(doc.id);
        this.documentsChanged.emit();
      },
      error: (err) => {
        this.busyId.set(null);
        this.uploadError.set(this.describeError(err, 'Delete failed'));
      },
    });
  }

  isSelected(id: string): boolean {
    return this.selectedIds.includes(id);
  }

  toggleSelection(id: string, event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    const already = this.isSelected(id);
    if (checked !== already) {
      this.toggleSelectionChange.emit(id);
    }
  }

  statusClass(status: DocumentDto['status']): string {
    switch (status) {
      case 'READY':
        return 'chip chip--green';
      case 'PROCESSING':
        return 'chip chip--blue';
      case 'FAILED':
        return 'chip chip--red';
      default:
        return 'chip chip--neutral';
    }
  }

  pageUnit(fileName: string): string {
    return this.extensionOf(fileName) === '.pdf' ? 'p' : 'sec';
  }

  errorSummary(message: string): string {
    const raw = (message || '').trim();
    if (!raw) {
      return 'Ingestion failed. Expand for details.';
    }

    const lower = raw.toLowerCase();
    if (
      lower.includes('cannot connect to ollama') ||
      lower.includes('connection refused') ||
      lower.includes('errno 111') ||
      lower.includes('econnrefused')
    ) {
      return 'Cannot reach Ollama on the host. Check that Ollama is running and port 11434 is listening.';
    }
    if (
      lower.includes('errno 101') ||
      lower.includes('network is unreachable') ||
      lower.includes('enetunreach')
    ) {
      return 'The container cannot reach Ollama on the host network. Check Docker networking and that Ollama is running.';
    }
    if (lower.includes('timed out') || lower.includes('timeout')) {
      return 'Ollama did not respond in time. Check the host service and try re-ingesting.';
    }
    if (lower.includes('http 422') || lower.includes('unprocessable entity')) {
      return 'Document parsing failed. Check the file format/content and try re-ingesting.';
    }
    if (lower.includes('http 502') || lower.includes('bad gateway')) {
      return 'The AI/embedding service returned a bad gateway. Check the AI service and Ollama logs.';
    }
    return raw;
  }

  private extensionOf(fileName: string): string {
    const dot = fileName.lastIndexOf('.');
    return dot >= 0 ? fileName.slice(dot).toLowerCase() : '';
  }

  private describeError(err: unknown, prefix: string): string {
    const message = (err as { error?: { message?: string }; message?: string })?.error?.message;
    return message ? `${prefix}: ${message}` : `${prefix}. Please try again.`;
  }
}

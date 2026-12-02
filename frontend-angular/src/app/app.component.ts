import { Component, OnInit, computed, effect, inject, signal } from '@angular/core';
import { HeaderComponent } from './components/header/header.component';
import { DocumentLibraryComponent } from './components/document-library/document-library.component';
import { QaWorkspaceComponent } from './components/qa-workspace/qa-workspace.component';
import { SettingsDrawerComponent } from './components/settings-drawer/settings-drawer.component';
import { DocumentService } from './services/document.service';
import { SettingsService } from './services/settings.service';
import { DocumentDto } from './models/document.model';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    HeaderComponent,
    DocumentLibraryComponent,
    QaWorkspaceComponent,
    SettingsDrawerComponent,
  ],
  template: `
    <div class="shell">
      <app-header (settingsClick)="settingsOpen.set(true)" />

      <main class="shell__main">
        <app-document-library
          [documents]="documents()"
          [selectedIds]="selectedIds()"
          [settings]="settings.settings()"
          [refreshing]="loadingDocuments()"
          (refresh)="loadDocuments()"
          (toggleSelectionChange)="toggleSelection($event)"
          (clearSelection)="selectedIds.set([])"
          (documentsChanged)="loadDocuments()"
        />

        <app-qa-workspace
          [settings]="settings.settings()"
          [scopeLabel]="scopeLabel()"
          [documentIds]="selectedIds()"
        />
      </main>
    </div>

    <app-settings-drawer [open]="settingsOpen()" (close)="settingsOpen.set(false)" />
  `,
  styles: [
    `
      :host {
        display: block;
        height: 100%;
      }

      .shell {
        display: flex;
        flex-direction: column;
        height: 100%;
        min-height: 0;
      }

      .shell__main {
        flex: 1;
        min-height: 0;
        display: grid;
        grid-template-columns: var(--sidebar-w) minmax(0, 1fr);
        overflow: hidden;
      }

      @media (max-width: 900px) {
        .shell__main {
          grid-template-columns: 1fr;
          grid-template-rows: auto minmax(0, 1fr);
          overflow-y: auto;
        }
      }
    `,
  ],
})
export class AppComponent implements OnInit {
  readonly settings = inject(SettingsService);
  private documentService = inject(DocumentService);

  readonly documents = signal<DocumentDto[]>([]);
  readonly loadingDocuments = signal(false);
  readonly selectedIds = signal<string[]>([]);
  readonly settingsOpen = signal(false);

  /** Explains the current retrieval scope above the composer. */
  readonly scopeLabel = computed(() => {
    const selected = this.selectedIds();
    if (selected.length === 0) {
      return 'all READY documents';
    }
    return selected.length === 1 ? '1 selected document' : `${selected.length} selected documents`;
  });

  constructor() {
    // Drop selections that no longer point at a READY document (deleted or
    // re-ingested into FAILED) so a stale id never narrows the search silently.
    effect(() => {
      const readyIds = new Set(
        this.documents()
          .filter((doc) => doc.status === 'READY')
          .map((doc) => doc.id),
      );
      const current = this.selectedIds();
      const pruned = current.filter((id) => readyIds.has(id));
      if (pruned.length !== current.length) {
        this.selectedIds.set(pruned);
      }
    });
  }

  ngOnInit(): void {
    void this.settings.load();
    this.loadDocuments();
  }

  loadDocuments(): void {
    this.loadingDocuments.set(true);
    this.documentService.list().subscribe({
      next: (docs) => {
        this.documents.set(docs);
        this.loadingDocuments.set(false);
      },
      error: () => {
        this.loadingDocuments.set(false);
      },
    });
  }

  toggleSelection(id: string): void {
    this.selectedIds.update((ids) =>
      ids.includes(id) ? ids.filter((existing) => existing !== id) : [...ids, id],
    );
  }
}

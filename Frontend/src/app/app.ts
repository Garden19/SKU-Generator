import {
  ChangeDetectorRef,
  Component,
  OnDestroy,
  OnInit
} from '@angular/core';

import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';

import {
  CreateSkuRequest,
  SkuEntry,
  SkuService
} from './services/sku.service';

@Component({
  selector: 'app-root',
  imports: [FormsModule],
  templateUrl: './app.html',
  styleUrl: './app.css'
})
export class App implements OnInit, OnDestroy {

  activeSkus: SkuEntry[] = [];
  deletedSkus: SkuEntry[] = [];

  currentView: 'active' | 'deleted' = 'active';

  loading = true;
  saving = false;

  searchQuery = '';

  error = '';
  message = '';

  createdBy = '';

  brand = '';
  series = '';
  model = '';

  opt1 = '';
  opt2 = '';
  opt3 = '';
  opt4 = '';

  colour = '';
  grade = 'New';

  modalOpen = false;
  modalTitle = '';
  modalMessage = '';
  modalConfirmText = 'Continue';
  modalDanger = false;

  modalType:
    | 'duplicate'
    | 'permanent-delete'
    | 'name-required'
    | 'server-settings'
    | null = null;

  namePromptValue = '';

  pendingNameAction:
    | 'commit'
    | 'soft-delete'
    | 'restore'
    | 'permanent-delete'
    | null = null;

  pendingNameEntry: SkuEntry | null = null;
  pendingDeleteEntry: SkuEntry | null = null;

  serverAddressInput = '';

  serverConnectionState:
    | 'idle'
    | 'testing'
    | 'success'
    | 'error' = 'idle';

  serverConnectionMessage = '';

  private skuEvents?: EventSource;

  private realTimeRefreshTimer?:
    ReturnType<typeof setTimeout>;

  constructor(
    private skuService: SkuService,
    private changeDetector: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.loadActiveSkus();
    this.loadDeletedSkus();
    this.startRealTimeSync();
  }

  ngOnDestroy(): void {
    this.stopRealTimeSync();
  }

  private startRealTimeSync(): void {
    this.stopRealTimeSync();

    this.skuEvents =
      this.skuService.connectToSkuEvents();

    this.skuEvents.addEventListener(
      'sku-changed',
      () => {
        if (this.realTimeRefreshTimer) {
          clearTimeout(
            this.realTimeRefreshTimer
          );
        }

        this.realTimeRefreshTimer =
          setTimeout(() => {
            this.loadActiveSkus(false);
            this.loadDeletedSkus();
          }, 200);
      }
    );

    this.skuEvents.onerror = (error) => {
      console.warn(
        'Real-time connection interrupted. Reconnecting...',
        error
      );
    };
  }

  private stopRealTimeSync(): void {
    if (this.realTimeRefreshTimer) {
      clearTimeout(
        this.realTimeRefreshTimer
      );

      this.realTimeRefreshTimer =
        undefined;
    }

    if (this.skuEvents) {
      this.skuEvents.close();
      this.skuEvents = undefined;
    }
  }

  loadActiveSkus(
    showLoading = true
  ): void {

    if (showLoading) {
      this.loading = true;
    }

    this.error = '';

    this.skuService
      .getActive()
      .subscribe({

        next: (entries) => {
          this.activeSkus = entries;

          this.loading = false;

          this.changeDetector
            .detectChanges();
        },

        error: (error) => {
          console.error(error);

          this.error =
            'Could not load SKUs from the backend.';

          this.loading = false;

          this.changeDetector
            .detectChanges();
        }
      });
  }

  loadDeletedSkus(): void {

    this.skuService
      .getDeleted()
      .subscribe({

        next: (entries) => {
          this.deletedSkus = entries;

          this.changeDetector
            .detectChanges();
        },

        error: (error) => {
          console.error(error);

          this.error =
            'Could not load deleted SKUs from the backend.';

          this.changeDetector
            .detectChanges();
        }
      });
  }

  showActive(): void {
    this.currentView = 'active';
  }

  showDeleted(): void {
    this.currentView = 'deleted';
  }

  cleanValue(
    value: string,
    length: number
  ): string {

    return value
      .trim()
      .replace(/[\s-]+/g, '')
      .toUpperCase()
      .slice(0, length);
  }

  get skuPreview(): string {

    return (
      this.cleanValue(this.brand, 0) +
      this.cleanValue(this.series, 2) +
      this.cleanValue(this.model, 4) +
      this.cleanValue(this.opt1, 2) +
      this.cleanValue(this.opt2, 2) +
      this.cleanValue(this.opt3, 2) +
      this.cleanValue(this.opt4, 2) +
      this.cleanValue(this.colour, 1) +
      this.cleanValue(this.grade, 1)
    );
  }

  createRequest(
    allowDuplicate = false
  ): CreateSkuRequest {

    return {
      brand: this.brand,
      series: this.series,
      model: this.model,

      opt1: this.opt1,
      opt2: this.opt2,
      opt3: this.opt3,
      opt4: this.opt4,

      colour: this.colour,
      grade: this.grade,

      createdBy: this.createdBy,
      allowDuplicate
    };
  }

  openNamePrompt(
    action:
      | 'commit'
      | 'soft-delete'
      | 'restore'
      | 'permanent-delete',
    entry: SkuEntry | null = null
  ): void {

    this.modalType =
      'name-required';

    this.pendingNameAction =
      action;

    this.pendingNameEntry =
      entry;

    this.pendingDeleteEntry =
      null;

    this.namePromptValue = '';

    this.modalTitle =
      'Name required';

    this.modalMessage =
      'You need to enter your name to do that.';

    this.modalConfirmText =
      'Continue';

    this.modalDanger = false;

    this.modalOpen = true;

    this.changeDetector
      .detectChanges();
  }

  commitSku(
    allowDuplicate = false
  ): void {

    this.message = '';

    if (!this.createdBy.trim()) {

      this.openNamePrompt(
        'commit'
      );

      return;
    }

    if (!this.skuPreview) {

      this.message =
        'Enter at least one value that contributes to the SKU.';

      this.changeDetector
        .detectChanges();

      return;
    }

    this.saving = true;

    this.changeDetector
      .detectChanges();

    this.skuService
      .create(
        this.createRequest(
          allowDuplicate
        )
      )
      .subscribe({

        next: (response) => {

          this.activeSkus = [
            response.entry,
            ...this.activeSkus
          ];

          this.message =
            `SKU ${response.entry.sku} saved successfully.`;

          this.resetFields();

          this.saving = false;

          this.changeDetector
            .detectChanges();
        },

        error: (
          error: HttpErrorResponse
        ) => {

          this.saving = false;

          this.changeDetector
            .detectChanges();

          if (error.status === 409) {

            this.modalType =
              'duplicate';

            this.pendingNameAction =
              null;

            this.pendingNameEntry =
              null;

            this.pendingDeleteEntry =
              null;

            this.modalTitle =
              'Duplicate found';

            this.modalMessage =
              'An entry with these exact values is already in the ledger.';

            this.modalConfirmText =
              'Continue anyway';

            this.modalDanger =
              false;

            this.modalOpen = true;

            this.changeDetector
              .detectChanges();

            return;
          }

          this.message =
            error.error?.message ||
            'Could not save the SKU.';

          this.changeDetector
            .detectChanges();
        }
      });
  }

  resetFields(): void {

    this.brand = '';
    this.series = '';
    this.model = '';

    this.opt1 = '';
    this.opt2 = '';
    this.opt3 = '';
    this.opt4 = '';

    this.colour = '';
    this.grade = 'New';

    this.changeDetector
      .detectChanges();
  }

  softDelete(
    entry: SkuEntry
  ): void {

    if (!this.createdBy.trim()) {

      this.openNamePrompt(
        'soft-delete',
        entry
      );

      return;
    }

    this.skuService
      .softDelete(
        entry.id,
        this.createdBy.trim()
      )
      .subscribe({

        next: (response) => {

          this.activeSkus =
            this.activeSkus.filter(
              (item) =>
                item.id !== entry.id
            );

          this.deletedSkus = [
            response.entry,
            ...this.deletedSkus
          ];

          this.message =
            `${entry.sku} moved to Deleted.`;

          this.changeDetector
            .detectChanges();
        },

        error: (error) => {

          console.error(error);

          this.message =
            'Could not delete the SKU.';

          this.changeDetector
            .detectChanges();
        }
      });
  }

  restore(
    entry: SkuEntry
  ): void {

    if (!this.createdBy.trim()) {

      this.openNamePrompt(
        'restore',
        entry
      );

      return;
    }

    this.skuService
      .restore(entry.id)
      .subscribe({

        next: (response) => {

          this.deletedSkus =
            this.deletedSkus.filter(
              (item) =>
                item.id !== entry.id
            );

          this.activeSkus = [
            response.entry,
            ...this.activeSkus
          ];

          this.message =
            `${entry.sku} restored.`;

          this.changeDetector
            .detectChanges();
        },

        error: (error) => {

          console.error(error);

          this.message =
            'Could not restore the SKU.';

          this.changeDetector
            .detectChanges();
        }
      });
  }

  permanentlyDelete(
    entry: SkuEntry
  ): void {

    if (!this.createdBy.trim()) {

      this.openNamePrompt(
        'permanent-delete',
        entry
      );

      return;
    }

    this.modalType =
      'permanent-delete';

    this.pendingDeleteEntry =
      entry;

    this.pendingNameAction =
      null;

    this.pendingNameEntry =
      null;

    this.modalTitle =
      'Delete permanently?';

    this.modalMessage =
      `${entry.sku} will be removed permanently and cannot be recovered.`;

    this.modalConfirmText =
      'Delete permanently';

    this.modalDanger = true;

    this.modalOpen = true;

    this.changeDetector
      .detectChanges();
  }

  openServerSettings(): void {

    this.modalType =
      'server-settings';

    this.modalTitle =
      'Server Connection';

    this.modalMessage =
      'Enter the address of the computer running the SKU Server.';

    this.serverAddressInput =
      this.skuService
        .getServerAddress();

    this.serverConnectionState =
      'idle';

    this.serverConnectionMessage =
      '';

    this.modalDanger = false;

    this.modalOpen = true;

    this.changeDetector
      .detectChanges();
  }

  serverAddressChanged(): void {

    this.serverConnectionState =
      'idle';

    this.serverConnectionMessage =
      '';

    this.changeDetector
      .detectChanges();
  }

  testServerConnection(): void {

    const address =
      this.serverAddressInput
        .trim();

    if (!address) {

      this.serverConnectionState =
        'error';

      this.serverConnectionMessage =
        'Enter a server address first.';

      this.changeDetector
        .detectChanges();

      return;
    }

    this.serverConnectionState =
      'testing';

    this.serverConnectionMessage =
      'Testing connection...';

    this.changeDetector
      .detectChanges();

    this.skuService
      .testConnection(address)
      .subscribe({

        next: () => {

          this.serverConnectionState =
            'success';

          this.serverConnectionMessage =
            'Connected successfully to the SKU Server and database.';

          this.changeDetector
            .detectChanges();
        },

        error: (error) => {

          console.error(
            'Server connection test failed:',
            error
          );

          this.serverConnectionState =
            'error';

          this.serverConnectionMessage =
            'Could not connect to the SKU Server.';

          this.changeDetector
            .detectChanges();
        }
      });
  }

  saveServerSettings(): void {

    if (
      this.serverConnectionState !==
      'success'
    ) {

      this.serverConnectionMessage =
        'Test the connection successfully before saving.';

      this.serverConnectionState =
        'error';

      this.changeDetector
        .detectChanges();

      return;
    }

    try {

      const savedAddress =
        this.skuService
          .setServerAddress(
            this.serverAddressInput
          );

      this.activeSkus = [];
      this.deletedSkus = [];

      this.closeModal();

      this.message =
        `Server changed to ${savedAddress}.`;

      this.loadActiveSkus();
      this.loadDeletedSkus();

      this.startRealTimeSync();

    } catch (error) {

      console.error(error);

      this.serverConnectionState =
        'error';

      this.serverConnectionMessage =
        'The server address is not valid.';

      this.changeDetector
        .detectChanges();
    }
  }

  closeModal(): void {

    this.modalOpen = false;

    this.modalType = null;

    this.modalTitle = '';
    this.modalMessage = '';

    this.modalConfirmText =
      'Continue';

    this.modalDanger = false;

    this.namePromptValue = '';

    this.pendingNameAction = null;
    this.pendingNameEntry = null;
    this.pendingDeleteEntry = null;

    this.serverAddressInput = '';

    this.serverConnectionState =
      'idle';

    this.serverConnectionMessage =
      '';

    this.changeDetector
      .detectChanges();
  }

  confirmModal(): void {

    if (
      this.modalType ===
      'name-required'
    ) {

      const name =
        this.namePromptValue
          .trim();

      if (!name) {

        this.modalMessage =
          'You need to enter your name to continue.';

        this.changeDetector
          .detectChanges();

        return;
      }

      const action =
        this.pendingNameAction;

      const entry =
        this.pendingNameEntry;

      this.createdBy = name;

      this.modalOpen = false;
      this.modalType = null;

      this.namePromptValue = '';

      this.pendingNameAction = null;
      this.pendingNameEntry = null;

      this.changeDetector
        .detectChanges();

      if (action === 'commit') {

        this.commitSku();

        return;
      }

      if (
        action === 'soft-delete' &&
        entry
      ) {

        this.softDelete(entry);

        return;
      }

      if (
        action === 'restore' &&
        entry
      ) {

        this.restore(entry);

        return;
      }

      if (
        action ===
          'permanent-delete' &&
        entry
      ) {

        this.permanentlyDelete(
          entry
        );

        return;
      }

      return;
    }

    if (
      this.modalType ===
      'duplicate'
    ) {

      this.modalOpen = false;
      this.modalType = null;

      this.changeDetector
        .detectChanges();

      this.commitSku(true);

      return;
    }

    if (
      this.modalType ===
        'permanent-delete' &&
      this.pendingDeleteEntry
    ) {

      const entry =
        this.pendingDeleteEntry;

      this.modalOpen = false;
      this.modalType = null;

      this.pendingDeleteEntry =
        null;

      this.changeDetector
        .detectChanges();

      this.skuService
        .permanentlyDelete(
          entry.id
        )
        .subscribe({

          next: () => {

            this.deletedSkus =
              this.deletedSkus.filter(
                (item) =>
                  item.id !==
                  entry.id
              );

            this.message =
              `${entry.sku} permanently deleted.`;

            this.changeDetector
              .detectChanges();
          },

          error: (
            error:
              HttpErrorResponse
          ) => {

            console.error(
              'Permanent delete failed:',
              error
            );

            this.message =
              error.error?.message ||
              'Could not permanently delete the SKU.';

            this.changeDetector
              .detectChanges();
          }
        });
    }
  }

  async copySku(
    sku: string
  ): Promise<void> {

    try {

      await navigator.clipboard
        .writeText(sku);

      this.message =
        `Copied ${sku} to clipboard.`;

      this.changeDetector
        .detectChanges();

    } catch (error) {

      console.error(error);

      this.message =
        'Could not copy the SKU.';

      this.changeDetector
        .detectChanges();
    }
  }

  formatDate(
    value: string | null
  ): string {

    if (!value) {
      return '';
    }

    const date =
      new Date(value);

    return date.toLocaleString(
      'en-GB',
      {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      }
    );
  }

  get filteredActiveSkus():
    SkuEntry[] {

    const query =
      this.searchQuery
        .trim()
        .toLowerCase();

    if (!query) {
      return this.activeSkus;
    }

    return this.activeSkus.filter(
      (entry) =>
        [
          entry.identifiers,
          entry.sku,
          entry.created_by,
          entry.created_at
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(query)
    );
  }

  get filteredDeletedSkus():
    SkuEntry[] {

    const query =
      this.searchQuery
        .trim()
        .toLowerCase();

    if (!query) {
      return this.deletedSkus;
    }

    return this.deletedSkus.filter(
      (entry) =>
        [
          entry.identifiers,
          entry.sku,
          entry.created_by,
          entry.created_at,
          entry.deleted_by,
          entry.deleted_at
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(query)
    );
  }
}
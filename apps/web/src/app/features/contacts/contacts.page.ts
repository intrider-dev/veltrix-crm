import { CdkTrapFocus } from '@angular/cdk/a11y';
import type { ElementRef, OnDestroy, OnInit } from '@angular/core';
import {
  ChangeDetectionStrategy,
  Component,
  HostListener,
  Injector,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { FormField, email, form, required, validate } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { MatSelectModule } from '@angular/material/select';
import { Router } from '@angular/router';
import { AgGridAngular } from 'ag-grid-angular';
import {
  CellStyleModule,
  ClientSideRowModelModule,
  RowSelectionModule,
  themeQuartz,
  type CellKeyDownEvent,
  type ColDef,
  type FullWidthCellKeyDownEvent,
  type GridApi,
  type GridReadyEvent,
  type ICellRendererParams,
  type RowClickedEvent,
  type RowSelectionOptions,
  type SelectionChangedEvent,
} from 'ag-grid-community';

import type {
  Contact,
  ContactImportMapping,
  ContactImportPreview,
  CreateContact,
  SavedView,
} from '../../core/api/api.types';
import { Permissions } from '../../core/auth/permissions';
import { DraftQuotaError, DraftService, type DraftKey } from '../../core/drafts/draft.service';
import type { AppMessageKey } from '../../core/i18n/app-message-key';
import { I18nService } from '../../core/i18n/i18n.service';
import { AppearanceStore } from '../../core/preferences/appearance.store';
import { WorkspaceStore } from '../../core/workspace/workspace.store';
import { focusAfterNextRender } from '../../shared/a11y/focus-after-render';
import { PhoneInputComponent } from '../../shared/forms/phone-input.component';
import { IconComponent } from '../../shared/icon/icon.component';
import { ErrorPanelComponent } from '../../shared/state/error-panel.component';
import { pluralText, shortDate } from './client-format';
import { ContactsStore, type DeletedContact } from './contacts.store';

type ImportField = Exclude<keyof ContactImportMapping, 'customFields'>;

// AG Grid themes allocate generated CSS and internal class-name metadata.
// Reuse one immutable theme across route instances instead of rebuilding it
// whenever the contacts list is reattached. Values are design tokens, so the
// grid follows the light and dark themes like the rest of the table primitives.
const CONTACTS_GRID_THEME = themeQuartz.withParams({
  accentColor: 'var(--color-border-focus)',
  backgroundColor: 'var(--color-bg-surface)',
  borderColor: 'var(--color-border-subtle)',
  browserColorScheme: 'inherit',
  cellHorizontalPadding: 16,
  checkboxBorderRadius: 2,
  checkboxCheckedBackgroundColor: 'var(--color-text-primary)',
  checkboxCheckedShapeColor: 'var(--color-bg-surface)',
  checkboxUncheckedBorderColor: 'var(--color-border-strong)',
  columnBorder: false,
  fontFamily: 'var(--font-family-text)',
  fontSize: 14,
  foregroundColor: 'var(--color-text-primary)',
  headerBackgroundColor: 'var(--color-bg-canvas)',
  headerColumnBorder: false,
  headerColumnResizeHandleColor: 'transparent',
  headerFontSize: 12,
  headerFontWeight: 500,
  headerRowBorder: { color: 'var(--color-border-strong)', width: 1, style: 'solid' },
  headerTextColor: 'var(--color-text-secondary)',
  rowBorder: { color: 'var(--color-border-subtle)', width: 1, style: 'solid' },
  rowHoverColor: 'var(--color-bg-hover)',
  selectedRowBackgroundColor: 'var(--color-bg-pressed)',
  wrapperBorder: false,
  wrapperBorderRadius: 0,
});

function textElement(tag: 'span' | 'strong' | 'small', text: string, className = ''): HTMLElement {
  const element = document.createElement(tag);
  element.textContent = text;
  if (className) element.className = className;
  return element;
}

@Component({
  selector: 'app-contacts-page',
  imports: [
    AgGridAngular,
    CdkTrapFocus,
    ErrorPanelComponent,
    FormField,
    IconComponent,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatMenuModule,
    MatSelectModule,
    PhoneInputComponent,
  ],
  providers: [ContactsStore],
  templateUrl: './contacts.page.html',
  styleUrl: './contacts.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ContactsPage implements OnInit, OnDestroy {
  readonly store = inject(ContactsStore);
  readonly i18n = inject(I18nService);
  readonly permissions = inject(Permissions);
  readonly appearance = inject(AppearanceStore);
  readonly statusOptions: ReadonlyArray<{
    value: 'all' | 'active' | 'inactive';
    label: AppMessageKey;
  }> = [
    { value: 'all', label: 'contacts.filter.allStatuses' },
    { value: 'active', label: 'common.status.active' },
    { value: 'inactive', label: 'common.status.inactive' },
  ];
  readonly createOpen = signal(false);
  readonly importOpen = signal(false);
  readonly createError = signal<string | null>(null);
  readonly draftStatus = signal<AppMessageKey | null>(null);
  readonly selectedRows = signal<readonly Contact[]>([]);
  readonly selectedOwnerId = signal('');
  readonly selectedTagId = signal('');
  readonly tagMode = signal<'add' | 'remove' | 'replace'>('add');
  readonly bulkDeleteConfirm = signal(false);
  readonly savedViewEditorOpen = signal(false);
  readonly savedViewName = signal('');
  readonly savedViewError = signal<string | null>(null);
  readonly selectedSavedView = signal<SavedView | null>(null);
  readonly importMapping = signal<ContactImportMapping>({
    firstName: '',
    lastName: '',
    customFields: {},
  });
  readonly importMappingError = signal<AppMessageKey | null>(null);
  readonly firstNameInput = viewChild<ElementRef<HTMLInputElement>>('firstName');
  readonly addContactButton = viewChild<ElementRef<HTMLButtonElement>>('addContactButton');
  readonly savedViewNameInput = viewChild<ElementRef<HTMLInputElement>>('savedViewNameInput');
  readonly importFileInput = viewChild<ElementRef<HTMLInputElement>>('importFileInput');
  readonly bulkDeleteConfirmButton =
    viewChild<ElementRef<HTMLButtonElement>>('bulkDeleteConfirmButton');
  readonly phoneValid = signal(true);
  readonly model = signal({ firstName: '', lastName: '', email: '', phone: '', jobTitle: '' });
  readonly contactForm = form(this.model, (schema) => {
    required(schema.firstName);
    required(schema.lastName);
    email(schema.email);
    validate(schema.phone, ({ value }) =>
      !value() || this.phoneValid()
        ? undefined
        : { kind: 'phone', message: this.i18n.t('common.validation.phone') },
    );
  });
  readonly gridModules = [CellStyleModule, ClientSideRowModelModule, RowSelectionModule];
  readonly gridTheme = CONTACTS_GRID_THEME;
  readonly gridRowHeight = computed(() => (this.appearance.density() === 'compact' ? 48 : 64));
  readonly gridHeaderHeight = computed(() => (this.appearance.density() === 'compact' ? 32 : 33));
  readonly defaultColumn: ColDef<Contact> = {
    flex: 1,
    minWidth: 130,
    resizable: true,
    sortable: true,
  };
  readonly columns: ColDef<Contact>[] = [
    {
      field: 'displayName',
      flex: 2,
      minWidth: 220,
      headerValueGetter: () => this.i18n.t('contacts.contacts.name'),
      cellRenderer: ({ data }: ICellRendererParams<Contact>) => {
        const stack = document.createElement('span');
        stack.className = 'grid-stack';
        stack.append(textElement('strong', data?.displayName ?? ''));
        if (data?.email) stack.append(textElement('small', data.email));
        return stack;
      },
    },
    {
      field: 'companyName',
      flex: 1.4,
      minWidth: 160,
      headerValueGetter: () => this.i18n.t('contacts.contacts.company'),
      valueFormatter: ({ value }) => (typeof value === 'string' && value ? value : '—'),
    },
    {
      field: 'phone',
      minWidth: 160,
      cellClass: 'grid-strong tabular',
      headerValueGetter: () => this.i18n.t('common.field.phone'),
      valueFormatter: ({ value }) => (typeof value === 'string' && value ? value : '—'),
    },
    {
      colId: 'owner',
      minWidth: 180,
      headerValueGetter: () => this.i18n.t('common.field.owner'),
      valueGetter: ({ data }) => this.ownerName(data?.ownerId),
      cellRenderer: ({ value }: ICellRendererParams<Contact, string>) => {
        if (!value || value === '—') return '—';
        const cell = document.createElement('span');
        cell.className = 'grid-owner';
        const avatar = textElement('span', initials(value), 'c-avatar');
        avatar.setAttribute('aria-hidden', 'true');
        cell.append(avatar, textElement('span', value));
        return cell;
      },
    },
    {
      field: 'status',
      minWidth: 120,
      maxWidth: 140,
      headerValueGetter: () => this.i18n.t('common.field.status'),
      valueFormatter: ({ value }) =>
        value === 'active'
          ? this.i18n.t('common.status.active')
          : this.i18n.t('common.status.inactive'),
    },
    {
      field: 'createdAt',
      minWidth: 120,
      maxWidth: 140,
      type: 'rightAligned',
      cellClass: ['grid-strong', 'tabular', 'ag-right-aligned-cell'],
      headerValueGetter: () => this.i18n.t('contacts.contacts.created'),
      valueFormatter: ({ value }) => (typeof value === 'string' ? shortDate(this.i18n, value) : ''),
    },
  ];
  readonly rowSelection = computed<RowSelectionOptions<Contact>>(() => ({
    mode: 'multiRow',
    checkboxes:
      this.permissions.allows('records.update') || this.permissions.allows('records.delete'),
    headerCheckbox:
      this.permissions.allows('records.update') || this.permissions.allows('records.delete'),
    enableClickSelection: false,
    selectAll: 'all',
    isRowSelectable: () =>
      this.permissions.allows('records.update') || this.permissions.allows('records.delete'),
  }));
  readonly getRowId = ({ data }: { data: Contact }) => data.id;
  readonly gridRows = computed(() => [...this.store.contacts()]);
  readonly loadedCount = computed(() => this.store.contacts().length);
  readonly withCompanyCount = computed(
    () => this.store.contacts().filter((contact) => Boolean(contact.companyId)).length,
  );
  readonly summary = computed(() => {
    if (this.store.mode() === 'trash')
      return pluralText(this.i18n, 'contacts.summary.trashLine', this.store.trash().length);
    return (
      pluralText(this.i18n, 'contacts.summary.loadedLine', this.loadedCount()) +
      this.i18n.t('contacts.summary.withCompanyLine', { count: this.withCompanyCount() })
    );
  });
  readonly resultCount = computed(() =>
    this.store.mode() === 'contacts' ? this.store.contacts().length : this.store.trash().length,
  );
  readonly importFields: ReadonlyArray<{
    key: ImportField;
    label: AppMessageKey;
    required: boolean;
  }> = [
    { key: 'firstName', label: 'contacts.contacts.firstName', required: true },
    { key: 'lastName', label: 'contacts.contacts.lastName', required: true },
    { key: 'email', label: 'common.field.email', required: false },
    { key: 'phone', label: 'common.field.phone', required: false },
    { key: 'jobTitle', label: 'contacts.contacts.jobTitle', required: false },
    { key: 'companyName', label: 'contacts.contacts.company', required: false },
    { key: 'ownerEmail', label: 'contacts.import.ownerEmail', required: false },
    { key: 'status', label: 'common.field.status', required: false },
    { key: 'source', label: 'contacts.contacts.source', required: false },
  ];

  private readonly router = inject(Router);
  private readonly drafts = inject(DraftService);
  private readonly workspace = inject(WorkspaceStore);
  private readonly injector = inject(Injector);
  private draftTimer: ReturnType<typeof setTimeout> | null = null;
  private gridApi: GridApi<Contact> | null = null;

  ownerName(ownerId: string | null | undefined): string {
    if (!ownerId) return '—';
    return this.store.members().find((member) => member.userId === ownerId)?.displayName ?? '—';
  }

  ngOnInit(): void {
    void Promise.all([
      this.store.load(),
      this.store.loadReferences(this.permissions.allows('members.read')),
    ]);
  }

  ngOnDestroy(): void {
    this.cancelScheduledDraft();
    if (this.gridApi && !this.gridApi.isDestroyed()) this.gridApi.destroy();
    this.gridApi = null;
  }

  setQuery(event: Event): void {
    this.store.query.set((event.target as HTMLInputElement).value);
  }

  setStatus(status: string): void {
    if (status !== 'all' && status !== 'active' && status !== 'inactive') return;
    this.store.status.set(status);
    this.clearSelection();
    void this.store.load();
  }

  statusLabel(): string {
    const status = this.store.status();
    return this.i18n.t('contacts.filter.statusValue', {
      value:
        status === 'all'
          ? this.i18n.t('contacts.filter.all')
          : this.i18n.t(status === 'active' ? 'common.status.active' : 'common.status.inactive'),
    });
  }

  savedViewLabel(): string {
    return this.i18n.t('contacts.savedViews.valueLabel', {
      value: this.selectedSavedView()?.name ?? this.i18n.t('contacts.savedViews.current'),
    });
  }

  search(event: SubmitEvent): void {
    event.preventDefault();
    this.clearSelection();
    void this.store.load();
  }

  setMode(mode: 'contacts' | 'trash'): void {
    this.clearSelection();
    void this.store.setMode(mode);
  }

  applySavedView(id: string): void {
    const view = this.store.savedViews().find((item) => item.id === id) ?? null;
    this.selectedSavedView.set(view);
    this.clearSelection();
    void this.store.applySavedView(view);
  }

  openSavedViewEditor(): void {
    this.savedViewError.set(null);
    this.savedViewEditorOpen.set(true);
    focusAfterNextRender(this.injector, () => this.savedViewNameInput()?.nativeElement);
  }

  closeSavedViewEditor(): void {
    this.savedViewEditorOpen.set(false);
    this.savedViewName.set('');
    this.savedViewError.set(null);
  }

  setSavedViewName(event: Event): void {
    this.savedViewName.set((event.target as HTMLInputElement).value);
  }

  async saveCurrentView(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    const name = this.savedViewName().trim();
    if (!name) {
      this.savedViewError.set(this.i18n.t('contacts.savedViews.nameRequired'));
      return;
    }
    try {
      const view = await this.store.createSavedView(name);
      this.selectedSavedView.set(view);
      this.closeSavedViewEditor();
    } catch {
      this.savedViewError.set(this.operationErrorMessage());
    }
  }

  async deleteSavedView(view: SavedView): Promise<void> {
    try {
      await this.store.deleteSavedView(view);
      this.selectedSavedView.set(null);
    } catch {
      // The persistent operation panel owns the localized error.
    }
  }

  onGridReady(event: GridReadyEvent<Contact>): void {
    this.gridApi = event.api;
  }

  selectionChanged(event: SelectionChangedEvent<Contact>): void {
    this.selectedRows.set(
      (event.selectedNodes ?? [])
        .map((node) => node.data)
        .filter((contact): contact is Contact => contact !== undefined),
    );
    this.bulkDeleteConfirm.set(false);
  }

  setSelectedOwner(ownerId: string): void {
    this.selectedOwnerId.set(ownerId);
  }

  setSelectedTag(tagId: string): void {
    this.selectedTagId.set(tagId);
  }

  setTagMode(mode: string): void {
    if (mode === 'add' || mode === 'remove' || mode === 'replace') this.tagMode.set(mode);
  }

  async bulkAssign(): Promise<void> {
    try {
      await this.store.bulkAssign(this.selectedRows(), this.selectedOwnerId() || null);
      this.clearSelection();
    } catch {
      // The persistent operation panel owns the localized error.
    }
  }

  async bulkTag(): Promise<void> {
    if (!this.selectedTagId()) return;
    try {
      await this.store.bulkTag(this.selectedRows(), [this.selectedTagId()], this.tagMode());
      this.clearSelection();
    } catch {
      // The persistent operation panel owns the localized error.
    }
  }

  confirmBulkDelete(): void {
    this.bulkDeleteConfirm.set(true);
    focusAfterNextRender(this.injector, () => this.bulkDeleteConfirmButton()?.nativeElement);
  }

  async bulkDelete(): Promise<void> {
    try {
      await this.store.bulkDelete(this.selectedRows());
      this.clearSelection();
    } catch {
      // The persistent operation panel owns the localized error.
    } finally {
      this.bulkDeleteConfirm.set(false);
    }
  }

  async restoreContact(record: DeletedContact): Promise<void> {
    try {
      await this.store.restore(record);
    } catch {
      // The persistent operation panel owns the localized error.
    }
  }

  async exportContacts(): Promise<void> {
    try {
      const blob = await this.store.exportCurrentView();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `contacts-${new Date().toISOString().slice(0, 10)}.csv`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 0);
    } catch {
      // The persistent operation panel owns the localized error.
    }
  }

  openImport(): void {
    const status = this.store.importStatus();
    if (status?.status === 'completed' || status?.status === 'failed') this.store.resetImport();
    this.importOpen.set(true);
    focusAfterNextRender(this.injector, () => this.importFileInput()?.nativeElement);
  }

  closeImport(): void {
    this.importOpen.set(false);
    focusAfterNextRender(this.injector, () => this.addContactButton()?.nativeElement);
  }

  async previewImport(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.item(0);
    if (!file) return;
    try {
      const preview = await this.store.previewImport(file);
      this.applySuggestedMapping(preview);
    } catch {
      // The import panel owns the localized error.
    }
  }

  mappingValue(field: ImportField): string {
    return this.importMapping()[field] ?? '';
  }

  setMapping(field: ImportField, value: string): void {
    this.importMapping.update((current) => ({ ...current, [field]: value }));
    this.importMappingError.set(null);
  }

  customMappingValue(fieldKey: string): string {
    return this.importMapping().customFields?.[fieldKey] ?? '';
  }

  setCustomMapping(fieldKey: string, value: string): void {
    this.importMapping.update((current) => {
      const customFields = { ...current.customFields };
      if (value) customFields[fieldKey] = value;
      else delete customFields[fieldKey];
      return { ...current, customFields };
    });
    this.importMappingError.set(null);
  }

  async queueImport(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    const mapping = this.importMapping();
    if (!mapping.firstName || !mapping.lastName) {
      this.importMappingError.set('contacts.import.namesRequired');
      return;
    }
    const mappedHeaders = Object.values(mapping).filter(
      (value): value is string => typeof value === 'string' && value.length > 0,
    );
    mappedHeaders.push(...Object.values(mapping.customFields ?? {}).filter(Boolean));
    if (new Set(mappedHeaders).size !== mappedHeaders.length) {
      this.importMappingError.set('contacts.import.uniqueHeaders');
      return;
    }
    try {
      await this.store.queueImport(mapping);
    } catch {
      // The import panel owns the localized error.
    }
  }

  startAnotherImport(): void {
    this.store.resetImport();
    this.importMapping.set({ firstName: '', lastName: '', customFields: {} });
    focusAfterNextRender(this.injector, () => this.importFileInput()?.nativeElement);
  }

  importStatusKey(status: string): AppMessageKey {
    switch (status) {
      case 'queued':
        return 'contacts.import.status.queued';
      case 'processing':
        return 'contacts.import.status.processing';
      case 'completed':
        return 'contacts.import.status.completed';
      case 'failed':
        return 'contacts.import.status.failed';
      default:
        return 'contacts.import.status.preview';
    }
  }

  operationErrorMessage(): string {
    const error = this.store.operationError();
    return this.i18n.problem(error instanceof Error ? error.message : 'generic');
  }

  importErrorMessage(): string {
    const error = this.store.importError();
    return this.i18n.problem(error instanceof Error ? error.message : 'generic');
  }

  async openCreate(): Promise<void> {
    this.createError.set(null);
    this.phoneValid.set(true);
    this.createOpen.set(true);
    const draft = await this.drafts.load<ContactDraftModel>(this.draftKey());
    if (draft) {
      this.model.set(draft);
      this.draftStatus.set('pwa.draftRestored');
    }
    focusAfterNextRender(this.injector, () => this.firstNameInput()?.nativeElement);
  }

  closeCreate(): void {
    if (!this.store.creating()) {
      this.createOpen.set(false);
      focusAfterNextRender(this.injector, () => this.addContactButton()?.nativeElement);
    }
  }

  @HostListener('document:keydown.escape')
  closeOnEscape(): void {
    if (this.createOpen()) this.closeCreate();
    else if (this.importOpen()) this.closeImport();
  }

  scheduleDraft(): void {
    if (this.draftTimer !== null) clearTimeout(this.draftTimer);
    this.draftTimer = setTimeout(() => {
      this.draftTimer = null;
      void this.saveDraft();
    }, 250);
  }

  openRow(event: RowClickedEvent<Contact>): void {
    const target = event.event?.target;
    if (target instanceof Element && target.closest('.ag-selection-checkbox')) return;
    if (event.data) void this.router.navigate(['/contacts', event.data.id]);
  }

  openRowFromKeyboard(event: CellKeyDownEvent<Contact> | FullWidthCellKeyDownEvent<Contact>): void {
    if (event.event instanceof KeyboardEvent && event.event.key === 'Enter' && event.data) {
      void this.router.navigate(['/contacts', event.data.id]);
    }
  }

  async create(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    this.createError.set(null);
    if (this.contactForm().invalid() || (!!this.model().phone && !this.phoneValid())) {
      this.contactForm().markAsTouched();
      return;
    }
    const value = this.model();
    const body: CreateContact = {
      firstName: value.firstName.trim(),
      lastName: value.lastName.trim(),
      email: value.email.trim() || null,
      phone: value.phone.trim() || null,
      jobTitle: value.jobTitle.trim() || null,
      status: 'active',
    };
    this.cancelScheduledDraft();
    await this.saveDraft();
    try {
      const contact = await this.drafts.submitWithDraft(this.draftKey(), () =>
        this.store.create(body),
      );
      this.createOpen.set(false);
      this.draftStatus.set(null);
      this.model.set({ firstName: '', lastName: '', email: '', phone: '', jobTitle: '' });
      await this.router.navigate(['/contacts', contact.id]);
    } catch (error) {
      this.createError.set(
        this.i18n.problem(error instanceof Error ? error.message : 'contact.create'),
      );
    }
  }

  private clearSelection(): void {
    this.gridApi?.deselectAll();
    this.selectedRows.set([]);
    this.bulkDeleteConfirm.set(false);
  }

  private applySuggestedMapping(preview: ContactImportPreview): void {
    const suggested = preview.suggestedMapping;
    this.importMapping.set({
      firstName: suggested['firstName'] ?? '',
      lastName: suggested['lastName'] ?? '',
      email: suggested['email'] ?? '',
      phone: suggested['phone'] ?? '',
      jobTitle: suggested['jobTitle'] ?? '',
      companyName: suggested['companyName'] ?? '',
      ownerEmail: suggested['ownerEmail'] ?? '',
      status: suggested['status'] ?? '',
      source: suggested['source'] ?? '',
      customFields: {},
    });
    this.importMappingError.set(null);
  }

  private draftKey(): DraftKey {
    return {
      workspaceId: this.workspace.id() ?? 'unavailable',
      feature: 'contact-create',
      recordId: 'new',
    };
  }

  private async saveDraft(): Promise<void> {
    if (!this.workspace.id()) return;
    try {
      await this.drafts.save(this.draftKey(), this.model());
      this.draftStatus.set('pwa.draftSaved');
    } catch (error) {
      if (error instanceof DraftQuotaError) {
        this.draftStatus.set(
          error.reason === 'entry-too-large' ? 'pwa.draftTooLarge' : 'pwa.storageFull',
        );
      }
    }
  }

  private cancelScheduledDraft(): void {
    if (this.draftTimer === null) return;
    clearTimeout(this.draftTimer);
    this.draftTimer = null;
  }
}

type ContactDraftModel = {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  jobTitle: string;
};

function initials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toLocaleUpperCase())
    .join('');
}

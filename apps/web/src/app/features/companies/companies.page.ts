import { A11yModule } from '@angular/cdk/a11y';
import type { OnDestroy, OnInit } from '@angular/core';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormField, form, maxLength, required } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { Router, RouterLink } from '@angular/router';

import { apiErrorMessage } from '../../core/api/api-error-message';
import type { Company, CreateCompany, SavedView } from '../../core/api/api.types';
import { Permissions } from '../../core/auth/permissions';
import type { AppMessageKey } from '../../core/i18n/app-message-key';
import { I18nService } from '../../core/i18n/i18n.service';
import { IconComponent } from '../../shared/icon/icon.component';
import { ErrorPanelComponent } from '../../shared/state/error-panel.component';
import { pluralText, shortDate } from '../contacts/client-format';
import { MemberDirectory } from '../contacts/member-directory';
import { CompaniesStore, type CompanyStatusFilter } from './companies.store';

@Component({
  selector: 'app-companies-page',
  imports: [
    A11yModule,
    ErrorPanelComponent,
    FormField,
    IconComponent,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatMenuModule,
    RouterLink,
  ],
  providers: [CompaniesStore],
  templateUrl: './companies.page.html',
  styleUrl: './companies.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CompaniesPage implements OnInit, OnDestroy {
  readonly store = inject(CompaniesStore);
  readonly i18n = inject(I18nService);
  readonly permissions = inject(Permissions);
  readonly members = inject(MemberDirectory);
  readonly statusOptions: ReadonlyArray<{ value: CompanyStatusFilter; label: AppMessageKey }> = [
    { value: 'all', label: 'companies.filters.allStatuses' },
    { value: 'active', label: 'common.status.active' },
    { value: 'inactive', label: 'common.status.inactive' },
  ];
  readonly createOpen = signal(false);
  readonly createError = signal<string | null>(null);
  readonly createAttempted = signal(false);
  readonly saveViewOpen = signal(false);
  readonly selectedViewId = signal('');
  readonly loadedCount = computed(() => this.store.companies().length);
  readonly activeCount = computed(
    () => this.store.companies().filter((company) => company.status === 'active').length,
  );
  readonly summary = computed(() =>
    this.store.mode() === 'trash'
      ? pluralText(this.i18n, 'companies.summary.trashLine', this.store.trash().length)
      : pluralText(this.i18n, 'companies.summary.loadedLine', this.loadedCount()) +
        this.i18n.t('companies.summary.activeLine', { count: this.activeCount() }),
  );
  readonly model = signal({ name: '', domain: '', industry: '' });
  readonly companyForm = form(this.model, (schema) => {
    required(schema.name);
    maxLength(schema.name, 200);
    maxLength(schema.domain, 253);
    maxLength(schema.industry, 120);
  });
  readonly viewModel = signal({ name: '' });
  readonly viewForm = form(this.viewModel, (schema) => required(schema.name));
  private readonly router = inject(Router);
  private searchTimer: ReturnType<typeof setTimeout> | null = null;

  ngOnInit(): void {
    void this.store.initialize();
  }

  ngOnDestroy(): void {
    if (this.searchTimer !== null) clearTimeout(this.searchTimer);
  }

  visibleCount(): number {
    return this.store.mode() === 'trash'
      ? this.store.trash().length
      : this.store.companies().length;
  }

  selectedView(): SavedView | null {
    return this.store.savedViews().find((view) => view.id === this.selectedViewId()) ?? null;
  }

  searchChanged(event: Event): void {
    this.store.query.set((event.target as HTMLInputElement).value);
    if (this.searchTimer !== null) clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => {
      this.searchTimer = null;
      void this.store.load(true);
    }, 150);
  }

  statusLabel(): string {
    const status = this.store.status();
    return this.i18n.t('companies.filters.statusValue', {
      value:
        status === 'all'
          ? this.i18n.t('companies.filters.all')
          : this.i18n.t(this.statusKey(status)),
    });
  }

  savedViewLabel(): string {
    return this.i18n.t('companies.savedViews.valueLabel', {
      value: this.selectedView()?.name ?? this.i18n.t('companies.savedViews.current'),
    });
  }

  city(company: Company): string {
    return company.address?.['city'] || '—';
  }

  dateLabel(value: string): string {
    return shortDate(this.i18n, value);
  }

  statusChanged(value: string): void {
    if (value === 'all' || value === 'active' || value === 'inactive') {
      void this.store.setStatus(value);
    }
  }

  savedViewChanged(id: string): void {
    this.selectedViewId.set(id);
    const view = this.selectedView();
    if (view) void this.store.applySavedView(view);
  }

  openSaveView(): void {
    this.viewModel.set({ name: '' });
    this.saveViewOpen.set(true);
  }

  async saveCurrentView(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (this.viewForm().invalid()) {
      this.viewForm().markAsTouched();
      return;
    }
    try {
      const view = await this.store.saveCurrentView(this.viewModel().name);
      this.selectedViewId.set(view.id);
      this.closeSaveView();
    } catch {
      // The persistent operation panel shows the localized API problem.
    }
  }

  async deleteSelectedView(): Promise<void> {
    const view = this.selectedView();
    if (!view) return;
    try {
      await this.store.deleteSavedView(view);
      this.selectedViewId.set('');
    } catch {
      // The persistent operation panel shows the localized API problem.
    }
  }

  closeSaveView(): void {
    this.saveViewOpen.set(false);
    this.viewModel.set({ name: '' });
  }

  openCreate(): void {
    this.createError.set(null);
    this.createAttempted.set(false);
    this.createOpen.set(true);
  }

  closeCreate(): void {
    this.createOpen.set(false);
    this.createError.set(null);
    this.createAttempted.set(false);
  }

  async create(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    this.createError.set(null);
    this.createAttempted.set(true);
    this.model.update((value) => ({
      name: value.name.trim(),
      domain: value.domain.trim(),
      industry: value.industry.trim(),
    }));
    if (this.companyForm().invalid()) {
      this.companyForm.name().markAsTouched();
      this.companyForm.domain().markAsTouched();
      this.companyForm.industry().markAsTouched();
      return;
    }
    const value = this.model();
    const body: CreateCompany = {
      name: value.name.trim(),
      domain: value.domain.trim() || null,
      industry: value.industry.trim() || null,
    };
    try {
      const company = await this.store.create(body);
      this.closeCreate();
      await this.router.navigate(['/companies', company.id]);
    } catch (error) {
      this.createError.set(apiErrorMessage(this.i18n, error, 'validation'));
    }
  }

  statusKey(status: string): AppMessageKey {
    return status === 'active' ? 'common.status.active' : 'common.status.inactive';
  }

  operationErrorMessage(): string {
    const error = this.store.operationError();
    return this.i18n.problem(error instanceof Error ? error.message : 'generic');
  }
}

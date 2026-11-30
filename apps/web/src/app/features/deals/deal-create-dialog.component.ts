import { CdkTrapFocus } from '@angular/cdk/a11y';
import type { ElementRef, OnInit } from '@angular/core';
import {
  ChangeDetectionStrategy,
  Component,
  HostListener,
  Injector,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { FormField, form, min, required } from '@angular/forms/signals';
import type { MatAutocompleteSelectedEvent } from '@angular/material/autocomplete';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatSelectModule } from '@angular/material/select';
import { RouterLink } from '@angular/router';

import { ApiClient } from '../../core/api/api-client.service';
import type { Company, Contact, CreateDeal, Deal } from '../../core/api/api.types';
import { AuthStore } from '../../core/auth/auth.store';
import { Permissions } from '../../core/auth/permissions';
import { I18nService } from '../../core/i18n/i18n.service';
import { WorkspaceStore } from '../../core/workspace/workspace.store';
import { focusAfterNextRender } from '../../shared/a11y/focus-after-render';
import { ToastService } from '../../shared/feedback/toast.service';
import { IconComponent } from '../../shared/icon/icon.component';
import { sortedStages } from './deal-format';
import { DealLookupService } from './deal-lookup.service';
import { DealsStore } from './deals.store';

const currencyCodes = ['RUB', 'USD', 'EUR', 'KZT', 'GBP', 'CNY', 'AED', 'TRY'];
const createCompanyOption = '__create_company__';

interface CompanyChoice {
  readonly id: string;
  readonly name: string;
}

/** New deal as a modal: company is a searchable combobox that can create the company too. */
@Component({
  selector: 'app-deal-create-dialog',
  imports: [
    CdkTrapFocus,
    FormField,
    IconComponent,
    MatAutocompleteModule,
    MatSelectModule,
    RouterLink,
  ],
  template: `
    <div class="scrim" aria-hidden="true" (click)="close()"></div>
    <section
      class="dialog"
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-deal-title"
      cdkTrapFocus
      [cdkTrapFocusAutoCapture]="true"
    >
      <header>
        <h2 id="new-deal-title" class="t-heading-lg">{{ i18n.t('sales.deal.createTitle') }}</h2>
        <button
          type="button"
          class="icon-button"
          [attr.aria-label]="i18n.t('common.action.close')"
          (click)="close()"
        >
          <app-icon name="close" />
        </button>
      </header>
      @if (stages().length) {
        <form novalidate (submit)="submit($event)">
          <div class="field">
            <label for="new-deal-name">{{ i18n.t('common.field.name') }}</label>
            <input
              #nameInput
              id="new-deal-name"
              autocomplete="off"
              [formField]="dealForm.name"
              [attr.aria-invalid]="showError('name')"
              [attr.aria-describedby]="showError('name') ? 'new-deal-name-error' : null"
            />
            @if (showError('name')) {
              <p id="new-deal-name-error" class="error">{{ i18n.t('sales.deal.nameRequired') }}</p>
            }
          </div>

          <div class="field">
            <label for="new-deal-company">{{ i18n.t('sales.deal.company') }}</label>
            <div class="control combo">
              <input
                id="new-deal-company"
                type="text"
                autocomplete="off"
                [placeholder]="i18n.t('sales.deal.companyPlaceholder')"
                [value]="companyQuery()"
                [matAutocomplete]="companyPanel"
                (input)="searchCompanies($any($event.target).value)"
              />
              <app-icon name="chevronDown" aria-hidden="true" />
            </div>
            <mat-autocomplete
              #companyPanel="matAutocomplete"
              class="crm-select-panel"
              [displayWith]="companyDisplay"
              (optionSelected)="pickCompany($event)"
            >
              @for (company of companyOptions(); track company.id) {
                <mat-option [value]="company.id">
                  <span class="option"><app-icon name="building" />{{ company.name }}</span>
                </mat-option>
              }
              @if (canCreateCompany()) {
                <mat-option [value]="createCompanyValue">
                  <span class="option create"
                    ><app-icon name="add" />{{
                      i18n.t('sales.deal.createCompany', { name: companyQuery().trim() })
                    }}</span
                  >
                </mat-option>
              }
            </mat-autocomplete>
          </div>

          <div class="row">
            <div class="field">
              <label for="new-deal-amount">{{ i18n.t('sales.deal.amount') }}</label>
              <input
                id="new-deal-amount"
                type="number"
                step="any"
                inputmode="decimal"
                [formField]="dealForm.amount"
              />
            </div>
            <div class="field">
              <span class="label" id="new-deal-currency-label">{{
                i18n.t('sales.deal.currency')
              }}</span>
              <mat-select
                class="control"
                panelClass="crm-select-panel"
                aria-labelledby="new-deal-currency-label"
                [formField]="dealForm.currency"
              >
                @for (code of currencies(); track code) {
                  <mat-option [value]="code">{{ currencyLabel(code) }}</mat-option>
                }
              </mat-select>
            </div>
          </div>

          <div class="row">
            <div class="field">
              <span class="label" id="new-deal-stage-label">{{ i18n.t('sales.deal.stage') }}</span>
              <mat-select
                class="control"
                panelClass="crm-select-panel"
                aria-labelledby="new-deal-stage-label"
                [formField]="dealForm.stageId"
              >
                @for (stage of stages(); track stage.id) {
                  <mat-option [value]="stage.id">{{ stage.displayName }}</mat-option>
                }
              </mat-select>
            </div>
            <div class="field">
              <span class="label" id="new-deal-owner-label">{{
                i18n.t('common.field.owner')
              }}</span>
              <mat-select
                class="control"
                panelClass="crm-select-panel"
                aria-labelledby="new-deal-owner-label"
                [formField]="dealForm.ownerId"
              >
                <mat-option value="">{{ i18n.t('sales.deal.noOwner') }}</mat-option>
                @for (user of lookup.users(); track user.userId) {
                  <mat-option [value]="user.userId">{{ user.displayName }}</mat-option>
                }
              </mat-select>
            </div>
          </div>

          <div class="row">
            <div class="field">
              <label for="new-deal-contact">{{ i18n.t('sales.deal.contact') }}</label>
              <div class="control combo">
                <input
                  id="new-deal-contact"
                  type="text"
                  autocomplete="off"
                  [placeholder]="i18n.t('sales.deal.contactPlaceholder')"
                  [value]="contactQuery()"
                  [matAutocomplete]="contactPanel"
                  (input)="searchContacts($any($event.target).value)"
                />
                <app-icon name="chevronDown" aria-hidden="true" />
              </div>
              <mat-autocomplete
                #contactPanel="matAutocomplete"
                class="crm-select-panel"
                [displayWith]="contactDisplay"
                (optionSelected)="pickContact($event)"
              >
                @for (contact of contactOptions(); track contact.id) {
                  <mat-option [value]="contact.id">
                    <span class="option"
                      ><app-icon name="user" />{{ contact.displayName }}
                      @if (contact.companyName) {
                        <span class="hint">{{ contact.companyName }}</span>
                      }
                    </span>
                  </mat-option>
                }
              </mat-autocomplete>
            </div>
            <div class="field">
              <label for="new-deal-close">{{ i18n.t('sales.deal.expectedClose') }}</label>
              <input id="new-deal-close" type="date" [formField]="dealForm.expectedCloseDate" />
            </div>
          </div>

          <div class="row">
            <div class="field">
              <label for="new-deal-start">{{ i18n.t('sales.deal.plannedStart') }}</label>
              <input id="new-deal-start" type="date" [formField]="dealForm.plannedStartDate" />
            </div>
            <span></span>
          </div>

          @if (failure()) {
            <p class="error" role="alert">{{ failure() }}</p>
          }

          <footer>
            <label class="check">
              <input
                type="checkbox"
                [checked]="createAnother()"
                (change)="createAnother.set($any($event.target).checked)"
              />
              {{ i18n.t('sales.deal.createAnother') }}
            </label>
            <button type="button" class="c-button c-button-ghost" (click)="close()">
              {{ i18n.t('common.action.cancel') }}
            </button>
            <button
              type="submit"
              class="c-button c-button-primary"
              [disabled]="store.saving()"
              [attr.aria-busy]="store.saving()"
            >
              {{ i18n.t(store.saving() ? 'web.form.saving' : 'sales.deal.createSubmit') }}
            </button>
          </footer>
        </form>
      } @else {
        <section class="entity-config-required" role="status">
          <span class="entity-config-required__icon" aria-hidden="true">
            <app-icon name="deal" />
          </span>
          <h3>{{ i18n.t('pipelines.empty') }}</h3>
          <p>{{ i18n.t('pipelines.subtitle') }}</p>
          @if (permissions.allows('deal_stages.manage')) {
            <a class="c-button c-button-primary" routerLink="/settings/pipelines" (click)="close()">
              {{ i18n.t('settings.settings.pipelines') }}
            </a>
          }
        </section>
      }
    </section>
  `,
  styleUrl: './deal-create-dialog.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DealCreateDialogComponent implements OnInit {
  readonly store = inject(DealsStore);
  readonly lookup = inject(DealLookupService);
  readonly i18n = inject(I18nService);
  readonly permissions = inject(Permissions);
  private readonly api = inject(ApiClient);
  private readonly auth = inject(AuthStore);
  private readonly workspace = inject(WorkspaceStore);
  private readonly toasts = inject(ToastService);
  private readonly injector = inject(Injector);

  readonly stageId = input<string | null>(null);
  readonly closed = output<Deal | null>();
  readonly nameInput = viewChild<ElementRef<HTMLInputElement>>('nameInput');
  readonly createCompanyValue = createCompanyOption;

  readonly stages = computed(() => sortedStages(this.store.activePipeline()));
  readonly createAnother = signal(false);
  readonly submitted = signal(false);
  readonly failure = signal<string | null>(null);
  readonly companyQuery = signal('');
  readonly companyResults = signal<readonly Company[]>([]);
  readonly companyId = signal<string | null>(null);
  readonly contactQuery = signal('');
  readonly contactResults = signal<readonly Contact[]>([]);
  readonly contactId = signal<string | null>(null);
  readonly companyDisplay = (value: string | null): string =>
    value === createCompanyOption
      ? this.companyQuery()
      : (this.companyResults().find((company) => company.id === value)?.name ??
        this.companyQuery());
  readonly contactDisplay = (value: string | null): string =>
    this.contactResults().find((contact) => contact.id === value)?.displayName ??
    this.contactQuery();
  private companyTimer: ReturnType<typeof setTimeout> | null = null;
  private contactTimer: ReturnType<typeof setTimeout> | null = null;

  readonly companyOptions = computed<CompanyChoice[]>(() =>
    this.companyResults().map((company) => ({ id: company.id, name: company.name })),
  );
  readonly canCreateCompany = computed(() => {
    const query = this.companyQuery().trim();
    if (!query || !this.permissions.allows('records.create')) return false;
    const lower = query.toLocaleLowerCase();
    return !this.companyResults().some((company) => company.name.toLocaleLowerCase() === lower);
  });
  readonly contactOptions = computed(() => {
    const companyId = this.companyId();
    const contacts = this.contactResults();
    return companyId ? contacts.filter((contact) => contact.companyId === companyId) : contacts;
  });
  readonly currencies = computed(() => {
    const current = this.dealModel().currency;
    return currencyCodes.includes(current) ? currencyCodes : [current, ...currencyCodes];
  });

  readonly dealModel = signal({
    name: '',
    amount: 0,
    currency: 'USD',
    stageId: '',
    ownerId: '',
    plannedStartDate: '',
    expectedCloseDate: '',
  });
  readonly dealForm = form(this.dealModel, (schema) => {
    required(schema.name);
    min(schema.amount, 0);
    required(schema.currency);
    required(schema.stageId);
  });

  ngOnInit(): void {
    void this.lookup.loadUsers();
    const userId = this.auth.user()?.id ?? '';
    this.dealModel.update((value) => ({
      ...value,
      currency: this.defaultCurrency(),
      stageId: this.stageId() ?? this.stages()[0]?.id ?? '',
      ownerId: userId,
    }));
    focusAfterNextRender(this.injector, () => this.nameInput()?.nativeElement);
    void this.searchCompanies('', 0);
    void this.searchContacts('', 0);
  }

  @HostListener('document:keydown.escape', ['$event'])
  onEscape(event: Event): void {
    if (document.querySelector('.cdk-overlay-container .cdk-overlay-pane:not(:empty)')) return;
    event.stopPropagation();
    this.close();
  }

  close(): void {
    this.closed.emit(null);
  }

  showError(field: 'name'): boolean {
    return this.submitted() && this.dealForm[field]().invalid();
  }

  currencyLabel(code: string): string {
    try {
      const symbol =
        new Intl.NumberFormat(this.i18n.locale(), { style: 'currency', currency: code })
          .formatToParts(0)
          .find((part) => part.type === 'currency')?.value ?? code;
      const name = new Intl.DisplayNames([this.i18n.locale()], { type: 'currency' }).of(code);
      const label = name
        ? name.charAt(0).toLocaleUpperCase(this.i18n.locale()) + name.slice(1)
        : code;
      return symbol === code ? `${code} ${label}` : `${symbol} ${label}`;
    } catch {
      return code;
    }
  }

  searchCompanies(query: string, delay = 250): void {
    this.companyQuery.set(query);
    if (this.companyId() && this.lookup.companyName(this.companyId()) !== query) {
      this.companyId.set(null);
    }
    if (this.companyTimer) clearTimeout(this.companyTimer);
    this.companyTimer = setTimeout(() => void this.loadCompanies(query.trim()), delay);
  }

  searchContacts(query: string, delay = 250): void {
    this.contactQuery.set(query);
    this.contactId.set(null);
    if (this.contactTimer) clearTimeout(this.contactTimer);
    this.contactTimer = setTimeout(() => void this.loadContacts(query.trim()), delay);
  }

  async pickCompany(event: MatAutocompleteSelectedEvent): Promise<void> {
    const value = event.option.value as string;
    if (value === createCompanyOption) {
      await this.createCompany(this.companyQuery().trim());
      return;
    }
    const company = this.companyResults().find((item) => item.id === value);
    if (!company) return;
    this.companyId.set(company.id);
    this.companyQuery.set(company.name);
    this.lookup.rememberCompany(company.id, company.name);
  }

  pickContact(event: MatAutocompleteSelectedEvent): void {
    const contact = this.contactResults().find((item) => item.id === event.option.value);
    if (!contact) return;
    this.contactId.set(contact.id);
    this.contactQuery.set(contact.displayName);
    if (!this.companyId() && contact.companyId && contact.companyName) {
      this.companyId.set(contact.companyId);
      this.companyQuery.set(contact.companyName);
      this.lookup.rememberCompany(contact.companyId, contact.companyName);
    }
  }

  async submit(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    this.submitted.set(true);
    this.failure.set(null);
    if (this.dealForm().invalid()) {
      this.dealForm().markAsTouched();
      this.nameInput()?.nativeElement.focus();
      return;
    }
    const pipeline = this.store.activePipeline();
    if (!pipeline) return;
    const value = this.dealModel();
    const body: CreateDeal = {
      name: value.name.trim(),
      pipelineId: pipeline.id,
      stageId: value.stageId,
      companyId: this.companyId(),
      contactId: this.contactId(),
      ownerId: value.ownerId || null,
      amountMinor: Math.round(value.amount * 100),
      currency: value.currency.trim().toUpperCase(),
      plannedStartDate: value.plannedStartDate || null,
      expectedCloseDate: value.expectedCloseDate || null,
    };
    try {
      const deal = await this.store.create(body);
      if (!deal) return;
      this.toasts.show({ messageKey: 'sales.deal.created', messageParams: {}, tone: 'success' });
      if (this.createAnother()) {
        this.submitted.set(false);
        this.dealModel.update((current) => ({ ...current, name: '', amount: 0 }));
        this.nameInput()?.nativeElement.focus();
        return;
      }
      this.closed.emit(deal);
    } catch {
      this.failure.set(this.i18n.t('web.status.error'));
    }
  }

  private async createCompany(name: string): Promise<void> {
    const workspaceId = this.workspace.id();
    if (!workspaceId || !name) return;
    try {
      const company = await this.api.createCompany(workspaceId, { name });
      this.companyResults.update((items) => [company, ...items]);
      this.companyId.set(company.id);
      this.companyQuery.set(company.name);
      this.lookup.rememberCompany(company.id, company.name);
    } catch (error) {
      this.toasts.showError(error);
    }
  }

  private async loadCompanies(query: string): Promise<void> {
    const workspaceId = this.workspace.id();
    if (!workspaceId) return;
    try {
      const page = await this.api.listCompanies(workspaceId, {
        query: query || undefined,
        limit: 8,
      });
      if (this.companyQuery().trim() === query) this.companyResults.set(page.items);
    } catch {
      this.companyResults.set([]);
    }
  }

  private async loadContacts(query: string): Promise<void> {
    const workspaceId = this.workspace.id();
    if (!workspaceId) return;
    try {
      const page = await this.api.listContacts(workspaceId, { query: query || undefined });
      if (this.contactQuery().trim() === query) this.contactResults.set(page.items.slice(0, 20));
    } catch {
      this.contactResults.set([]);
    }
  }

  private defaultCurrency(): string {
    const counts = new Map<string, number>();
    for (const deal of [...this.store.deals(), ...this.store.listDeals()]) {
      counts.set(deal.currency, (counts.get(deal.currency) ?? 0) + 1);
    }
    return [...counts.entries()].sort((left, right) => right[1] - left[1])[0]?.[0] ?? 'USD';
  }
}

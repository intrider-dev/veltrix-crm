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
  signal,
  viewChild,
} from '@angular/core';
import {
  FormField,
  email,
  form,
  readonly as readonlyField,
  required,
  validate,
} from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { MatSelectModule } from '@angular/material/select';
import { Router, RouterLink } from '@angular/router';

import type { UpdateCompany } from '../../core/api/api.types';
import { Permissions } from '../../core/auth/permissions';
import type { AppMessageKey } from '../../core/i18n/app-message-key';
import { I18nService } from '../../core/i18n/i18n.service';
import { focusAfterNextRender } from '../../shared/a11y/focus-after-render';
import { AttachmentPanelComponent } from '../../shared/attachments/attachment-panel.component';
import { PhoneInputComponent } from '../../shared/forms/phone-input.component';
import { IconComponent } from '../../shared/icon/icon.component';
import { ErrorPanelComponent } from '../../shared/state/error-panel.component';
import { shortDate } from '../contacts/client-format';
import { MemberDirectory } from '../contacts/member-directory';
import {
  RecordActivityFeedComponent,
  type ActivityDraft,
} from '../contacts/record-activity-feed.component';
import { CompanyDetailsStore } from './company-details.store';

type CompanyTab = 'feed' | 'files' | 'duplicates';
type Drawer = 'edit' | 'contact' | null;

@Component({
  selector: 'app-company-details-page',
  imports: [
    AttachmentPanelComponent,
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
    RecordActivityFeedComponent,
    RouterLink,
  ],
  providers: [CompanyDetailsStore],
  templateUrl: './company-details.page.html',
  styleUrl: './company-details.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CompanyDetailsPage implements OnInit {
  readonly id = input.required<string>();
  readonly store = inject(CompanyDetailsStore);
  readonly i18n = inject(I18nService);
  readonly permissions = inject(Permissions);
  readonly members = inject(MemberDirectory);
  readonly tabs: readonly CompanyTab[] = ['feed', 'files', 'duplicates'];
  readonly tab = signal<CompanyTab>('feed');
  readonly drawer = signal<Drawer>(null);
  readonly saveError = signal<string | null>(null);
  readonly contactError = signal<string | null>(null);
  readonly contactSaving = signal(false);
  readonly deleteOpen = signal(false);
  readonly mergeConfirmId = signal<string | null>(null);
  readonly phoneValid = signal(true);
  readonly address = computed(() => this.store.company()?.address ?? {});
  readonly addressLine = computed(() => {
    const address = this.address();
    return [address['street'], address['city'], address['region'], address['postalCode']]
      .filter(Boolean)
      .join(', ');
  });
  readonly companyModel = signal({
    name: '',
    domain: '',
    industry: '',
    status: 'active',
    street: '',
    city: '',
    region: '',
    postalCode: '',
    country: '',
  });
  readonly companyForm = form(this.companyModel, (schema) => {
    required(schema.name);
    readonlyField(schema, { when: () => !this.permissions.allows('records.update') });
  });
  readonly contactModel = signal({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    jobTitle: '',
  });
  readonly contactForm = form(this.contactModel, (schema) => {
    required(schema.firstName);
    required(schema.lastName);
    email(schema.email);
    validate(schema.phone, ({ value }) =>
      !value() || this.phoneValid()
        ? undefined
        : { kind: 'phone', message: this.i18n.t('common.validation.phone') },
    );
  });
  readonly firstFieldInput = viewChild<ElementRef<HTMLInputElement>>('firstField');
  readonly moreButton = viewChild<ElementRef<HTMLButtonElement>>('moreButton');
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private drawerTrigger: HTMLElement | null = null;

  readonly saveActivity = async (draft: ActivityDraft): Promise<boolean> => {
    if (!this.permissions.allows('records.create')) return false;
    try {
      await this.store.addActivity({
        ...draft,
        relatedType: 'company',
        relatedId: this.id(),
        priority: 'normal',
      });
      return true;
    } catch {
      return false;
    }
  };

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    await this.store.load(this.id());
    this.resetModel();
  }

  openDrawer(drawer: Exclude<Drawer, null>, event?: Event): void {
    this.drawerTrigger =
      (event?.currentTarget as HTMLElement | null) ?? this.moreButton()?.nativeElement ?? null;
    if (drawer === 'edit') {
      this.resetModel();
      this.saveError.set(null);
    } else {
      this.contactModel.set({ firstName: '', lastName: '', email: '', phone: '', jobTitle: '' });
      this.contactForm().reset();
      this.phoneValid.set(true);
      this.contactError.set(null);
    }
    this.drawer.set(drawer);
    focusAfterNextRender(this.injector, () => this.firstFieldInput()?.nativeElement);
  }

  closeDrawer(): void {
    this.drawer.set(null);
    const trigger = this.drawerTrigger;
    focusAfterNextRender(this.injector, () => trigger ?? this.moreButton()?.nativeElement);
  }

  @HostListener('document:keydown.escape')
  closeOnEscape(): void {
    if (this.drawer()) this.closeDrawer();
  }

  tabKeydown(event: KeyboardEvent): void {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const index = this.tabs.indexOf(this.tab());
    const next = this.tabs[(index + step + this.tabs.length) % this.tabs.length] ?? 'feed';
    this.tab.set(next);
    focusAfterNextRender(this.injector, () => document.getElementById(`company-tab-${next}`));
  }

  tabKey(tab: CompanyTab): AppMessageKey {
    return tab === 'feed'
      ? 'contacts.details.tabFeed'
      : tab === 'files'
        ? 'files.title'
        : 'companies.details.duplicatesTitle';
  }

  showDuplicates(): void {
    this.tab.set('duplicates');
    if (!this.store.duplicatesLoaded()) void this.store.loadDuplicates(this.id());
  }

  async save(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (!this.permissions.allows('records.update')) return;
    this.saveError.set(null);
    if (this.companyForm().invalid()) {
      this.companyForm().markAsTouched();
      return;
    }
    const current = this.store.company();
    if (!current) return;
    const value = this.companyModel();
    const body: UpdateCompany = {
      name: value.name.trim(),
      domain: value.domain.trim() || null,
      industry: value.industry.trim() || null,
      ownerId: current.ownerId,
      teamId: current.teamId,
      status: value.status,
      address: compactAddress(value),
      customFields: current.customFields ?? {},
    };
    try {
      await this.store.save(this.id(), body);
      this.closeDrawer();
    } catch (error) {
      this.saveError.set(this.i18n.problem(error instanceof Error ? error.message : 'generic'));
    }
  }

  async createContact(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    this.contactError.set(null);
    if (this.contactForm().invalid() || (!!this.contactModel().phone && !this.phoneValid())) {
      this.contactForm().markAsTouched();
      return;
    }
    const value = this.contactModel();
    this.contactSaving.set(true);
    try {
      const contact = await this.store.createContact({
        firstName: value.firstName.trim(),
        lastName: value.lastName.trim(),
        email: value.email.trim() || null,
        phone: value.phone.trim() || null,
        jobTitle: value.jobTitle.trim() || null,
        status: 'active',
      });
      this.drawer.set(null);
      await this.router.navigate(['/contacts', contact.id]);
    } catch (error) {
      this.contactError.set(
        this.i18n.problem(error instanceof Error ? error.message : 'contact.create'),
      );
    } finally {
      this.contactSaving.set(false);
    }
  }

  async deleteCompany(): Promise<void> {
    try {
      await this.store.deleteCompany(this.id());
      await this.router.navigate(['/companies']);
    } catch (error) {
      this.saveError.set(this.i18n.problem(error instanceof Error ? error.message : 'generic'));
      this.deleteOpen.set(false);
    }
  }

  async mergeDuplicate(candidateId: string): Promise<void> {
    try {
      await this.store.mergeDuplicate(this.id(), candidateId);
      this.mergeConfirmId.set(null);
    } catch {
      // The duplicates tab keeps the localized error visible.
    }
  }

  dateLabel(value: string): string {
    return shortDate(this.i18n, value);
  }

  statusKey(status: string): AppMessageKey {
    return status === 'active' ? 'common.status.active' : 'common.status.inactive';
  }

  duplicateReasonKey(reason: string): AppMessageKey {
    return reason === 'domain_exact'
      ? 'companies.details.duplicatesReasonDomain'
      : 'companies.details.duplicatesReasonName';
  }

  duplicateScore(score: number): string {
    return new Intl.NumberFormat(this.i18n.locale(), {
      style: 'percent',
      maximumFractionDigits: 0,
    }).format(score);
  }

  activityErrorMessage(): string {
    const error = this.store.activityError();
    return this.i18n.problem(error instanceof Error ? error.message : 'generic');
  }

  duplicateErrorMessage(): string {
    const error = this.store.duplicatesError();
    return this.i18n.problem(error instanceof Error ? error.message : 'generic');
  }

  siteUrl(domain: string): string {
    return /^https?:\/\//i.test(domain) ? domain : `https://${domain}`;
  }

  private resetModel(): void {
    const company = this.store.company();
    if (!company) return;
    const address = company.address ?? {};
    this.companyModel.set({
      name: company.name,
      domain: company.domain ?? '',
      industry: company.industry ?? '',
      status: company.status,
      street: address['street'] ?? '',
      city: address['city'] ?? '',
      region: address['region'] ?? '',
      postalCode: address['postalCode'] ?? '',
      country: address['country'] ?? '',
    });
  }
}

function compactAddress(value: {
  readonly street: string;
  readonly city: string;
  readonly region: string;
  readonly postalCode: string;
  readonly country: string;
}): Record<string, string> {
  return Object.fromEntries(
    Object.entries({
      street: value.street.trim(),
      city: value.city.trim(),
      region: value.region.trim(),
      postalCode: value.postalCode.trim(),
      country: value.country.trim(),
    }).filter((entry) => entry[1] !== ''),
  );
}

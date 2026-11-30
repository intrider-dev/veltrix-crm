import { CdkTrapFocus } from '@angular/cdk/a11y';
import type { ElementRef } from '@angular/core';
import {
  ChangeDetectionStrategy,
  Component,
  HostListener,
  Injector,
  computed,
  effect,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { FormField, email, form, required, validate } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { MatSelectModule } from '@angular/material/select';
import { Router, RouterLink } from '@angular/router';

import type { Lead, LeadInput, LeadStage } from '../../core/api/api.types';
import { Permissions } from '../../core/auth/permissions';
import type { AppMessageKey } from '../../core/i18n/app-message-key';
import { I18nService } from '../../core/i18n/i18n.service';
import { focusAfterNextRender } from '../../shared/a11y/focus-after-render';
import { RecordAssignmentsComponent } from '../../shared/assignments/record-assignments.component';
import { CustomFieldEditorComponent } from '../../shared/custom-fields/custom-field-editor.component';
import { PhoneInputComponent } from '../../shared/forms/phone-input.component';
import { IconComponent } from '../../shared/icon/icon.component';
import { ErrorPanelComponent } from '../../shared/state/error-panel.component';
import { EntityChatComponent } from '../chat/entity-chat.component';
import { daysAgo, pluralText, shortDate } from '../contacts/client-format';
import { MemberDirectory } from '../contacts/member-directory';
import { LeadDetailsStore } from './lead-details.store';
import { STALE_LEAD_DAYS } from './leads.store';

type LeadTab = 'discussion' | 'assignments';

@Component({
  selector: 'app-lead-details-page',
  imports: [
    CdkTrapFocus,
    CustomFieldEditorComponent,
    EntityChatComponent,
    ErrorPanelComponent,
    FormField,
    IconComponent,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatMenuModule,
    MatSelectModule,
    PhoneInputComponent,
    RecordAssignmentsComponent,
    RouterLink,
  ],
  providers: [LeadDetailsStore],
  templateUrl: './lead-details.page.html',
  styleUrl: './lead-details.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LeadDetailsPage {
  readonly id = input.required<string>();
  readonly store = inject(LeadDetailsStore);
  readonly i18n = inject(I18nService);
  readonly permissions = inject(Permissions);
  readonly members = inject(MemberDirectory);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  readonly tabs: readonly LeadTab[] = ['discussion', 'assignments'];
  readonly tab = signal<LeadTab>('discussion');
  readonly editOpen = signal(false);
  readonly customFields = signal<Record<string, unknown>>({});
  readonly phoneValid = signal(true);
  readonly model = signal({
    name: '',
    email: '',
    phone: '',
    companyName: '',
    jobTitle: '',
    source: '',
    plannedStartDate: '',
    expectedCloseDate: '',
    stageId: '',
  });
  readonly leadForm = form(this.model, (schema) => {
    required(schema.name);
    email(schema.email);
    validate(schema.phone, ({ value }) =>
      !value() || this.phoneValid()
        ? undefined
        : { kind: 'phone', message: this.i18n.t('common.validation.phone') },
    );
  });
  readonly canEdit = computed(
    () => this.permissions.allows('leads.update') && this.store.lead()?.status !== 'converted',
  );
  readonly stage = computed(() => {
    const lead = this.store.lead();
    return lead ? (this.store.stages().find((stage) => stage.id === lead.stageId) ?? null) : null;
  });
  readonly staleDays = computed(() => {
    const lead = this.store.lead();
    if (!lead || lead.status !== 'new') return 0;
    const days = daysAgo(lead.updatedAt);
    return days > STALE_LEAD_DAYS ? days : 0;
  });
  readonly nameInput = viewChild<ElementRef<HTMLInputElement>>('nameInput');
  readonly moreButton = viewChild<ElementRef<HTMLButtonElement>>('moreButton');
  private editTrigger: HTMLElement | null = null;
  private readonly routeLoad = effect(() => void this.load(this.id()));

  async load(id = this.id()): Promise<void> {
    const lead = await this.store.load(id);
    if (lead) this.resetModel(lead);
  }

  openEdit(event?: Event): void {
    const lead = this.store.lead();
    if (!lead) return;
    this.editTrigger =
      (event?.currentTarget as HTMLElement | null) ?? this.moreButton()?.nativeElement ?? null;
    this.resetModel(lead);
    this.editOpen.set(true);
    focusAfterNextRender(this.injector, () => this.nameInput()?.nativeElement);
  }

  closeEdit(): void {
    this.editOpen.set(false);
    const trigger = this.editTrigger;
    focusAfterNextRender(this.injector, () => trigger ?? this.moreButton()?.nativeElement);
  }

  @HostListener('document:keydown.escape')
  closeOnEscape(): void {
    if (this.editOpen()) this.closeEdit();
  }

  tabKeydown(event: KeyboardEvent): void {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const index = this.tabs.indexOf(this.tab());
    const next = this.tabs[(index + step + this.tabs.length) % this.tabs.length] ?? 'discussion';
    this.tab.set(next);
    focusAfterNextRender(this.injector, () => document.getElementById(`lead-tab-${next}`));
  }

  tabKey(tab: LeadTab): AppMessageKey {
    return tab === 'discussion' ? 'leads.details.tabDiscussion' : 'leads.details.tabAssignments';
  }

  openStages(): readonly LeadStage[] {
    return this.store
      .stages()
      .filter((stage) => stage.category !== 'converted' && stage.systemKey !== 'converted');
  }

  stageLabel(stage: LeadStage | null, lead: Lead): string {
    if (stage?.systemKey) return this.i18n.t(`leads.status.${stage.systemKey}` as AppMessageKey);
    return stage?.displayName ?? this.i18n.t(`leads.status.${lead.status}` as AppMessageKey);
  }

  staleLabel(days: number): string {
    return pluralText(this.i18n, 'leads.details.staleDays', days);
  }

  dateLabel(value: string): string {
    return shortDate(this.i18n, value);
  }

  async save(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    const lead = this.store.lead();
    this.leadForm().markAsTouched();
    if (!lead || this.leadForm().invalid() || (!!this.model().phone && !this.phoneValid())) return;
    const value = this.model();
    const body: LeadInput = {
      name: value.name.trim(),
      email: value.email.trim() || null,
      phone: value.phone.trim() || null,
      companyName: value.companyName.trim() || null,
      jobTitle: value.jobTitle.trim() || null,
      source: value.source.trim() || null,
      status: lead.status === 'converted' ? 'qualified' : lead.status,
      stageId: lead.stageId,
      ownerId: lead.ownerId ?? null,
      teamId: lead.teamId ?? null,
      plannedStartDate: value.plannedStartDate || null,
      expectedCloseDate: value.expectedCloseDate || null,
      customFields: this.customFields(),
    };
    if (!(await this.store.save(body))) return;
    const stage = this.store.stages().find((item) => item.id === value.stageId);
    if (stage && stage.id !== lead.stageId && !(await this.store.move(stage))) return;
    this.closeEdit();
  }

  async lose(): Promise<void> {
    const stage =
      this.store.stages().find((item) => item.category === 'disqualified' && item.isDefault) ??
      this.store.stages().find((item) => item.category === 'disqualified');
    if (stage) await this.store.move(stage);
  }

  async convert(): Promise<void> {
    const result = await this.store.win();
    if (result?.dealId) await this.router.navigate(['/deals', result.dealId]);
  }

  private resetModel(lead: Lead): void {
    this.model.set({
      name: lead.name,
      email: lead.email ?? '',
      phone: lead.phone ?? '',
      companyName: lead.companyName ?? '',
      jobTitle: lead.jobTitle ?? '',
      source: lead.source ?? '',
      plannedStartDate: lead.plannedStartDate ?? '',
      expectedCloseDate: lead.expectedCloseDate ?? '',
      stageId: lead.stageId,
    });
    this.customFields.set({ ...lead.customFields });
  }
}

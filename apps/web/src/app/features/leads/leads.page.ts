import { CdkTrapFocus } from '@angular/cdk/a11y';
import {
  CdkDrag,
  CdkDragHandle,
  CdkDropList,
  CdkDropListGroup,
  type CdkDragDrop,
} from '@angular/cdk/drag-drop';
import type { ElementRef, OnInit } from '@angular/core';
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
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';

import type { Lead, LeadStage, LeadStatus } from '../../core/api/api.types';
import { Permissions } from '../../core/auth/permissions';
import { I18nService } from '../../core/i18n/i18n.service';
import { focusAfterNextRender } from '../../shared/a11y/focus-after-render';
import { RecordAssignmentsComponent } from '../../shared/assignments/record-assignments.component';
import { trimmedOrNull } from '../../shared/forms/feature-validation';
import { PhoneInputComponent } from '../../shared/forms/phone-input.component';
import { IconComponent, type IconName } from '../../shared/icon/icon.component';
import { ErrorPanelComponent } from '../../shared/state/error-panel.component';
import { daysAgo, pluralText, relativeDay, shortDate } from '../contacts/client-format';
import { MemberDirectory } from '../contacts/member-directory';
import { LeadsStore, STALE_LEAD_DAYS } from './leads.store';

@Component({
  selector: 'app-leads-page',
  imports: [
    CdkTrapFocus,
    CdkDrag,
    CdkDragHandle,
    CdkDropList,
    CdkDropListGroup,
    ErrorPanelComponent,
    FormField,
    FormsModule,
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
  providers: [LeadsStore],
  templateUrl: './leads.page.html',
  styleUrl: './leads.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LeadsPage implements OnInit {
  readonly store = inject(LeadsStore);
  readonly i18n = inject(I18nService);
  readonly permissions = inject(Permissions);
  readonly members = inject(MemberDirectory);
  readonly createOpen = signal(false);
  readonly selectedLead = signal<Lead | null>(null);
  readonly statuses = ['new', 'qualified', 'disqualified'] as const;
  readonly filterStatuses = ['new', 'qualified', 'disqualified', 'converted'] as const;
  readonly viewModes = ['list', 'kanban', 'gantt'] as const;
  readonly viewIcons: Record<(typeof this.viewModes)[number], IconName> = {
    list: 'list',
    kanban: 'kanban',
    gantt: 'gantt',
  };
  readonly summary = computed(() => {
    const leads = this.store.leads();
    const loaded = pluralText(this.i18n, 'leads.summary.loaded', leads.length);
    const fresh = leads.filter((lead) => lead.status === 'new').length;
    return fresh ? loaded + this.i18n.t('leads.summary.newSuffix', { count: fresh }) : `${loaded}.`;
  });
  readonly staleCount = computed(
    () => this.store.leads().filter((lead) => this.isStale(lead)).length,
  );
  readonly phoneValid = signal(true);
  readonly model = signal({
    name: '',
    email: '',
    phone: '',
    companyName: '',
    jobTitle: '',
    source: '',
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
  readonly nameInput = viewChild<ElementRef<HTMLInputElement>>('nameInput');
  readonly leadCreateTrigger = viewChild<ElementRef<HTMLButtonElement>>('leadCreateTrigger');
  readonly assignmentClose = viewChild<ElementRef<HTMLButtonElement>>('assignmentClose');
  private assignmentTrigger: HTMLElement | null = null;
  private readonly injector = inject(Injector);

  ngOnInit(): void {
    void this.initialize();
  }

  openCreate(): void {
    this.store.formError.set(null);
    this.phoneValid.set(true);
    this.leadForm().reset();
    this.createOpen.set(true);
    focusAfterNextRender(this.injector, () => this.nameInput()?.nativeElement);
  }

  closeCreate(): void {
    this.createOpen.set(false);
    this.leadForm().reset();
    focusAfterNextRender(this.injector, () => this.leadCreateTrigger()?.nativeElement);
  }

  @HostListener('document:keydown.escape')
  closeCreateFromKeyboard(): void {
    if (this.createOpen()) this.closeCreate();
    else if (this.selectedLead()) this.closeAssignments();
  }

  openAssignments(lead: Lead, event: Event): void {
    this.assignmentTrigger = event.currentTarget as HTMLElement | null;
    this.selectedLead.set(lead);
    focusAfterNextRender(this.injector, () => this.assignmentClose()?.nativeElement);
  }

  closeAssignments(): void {
    this.selectedLead.set(null);
    const trigger = this.assignmentTrigger;
    focusAfterNextRender(this.injector, () => trigger);
  }

  setStatus(status: LeadStatus | ''): void {
    this.store.status.set(status);
    void this.store.load(true);
  }

  setStage(stageId: string): void {
    this.store.stageId.set(stageId);
    void this.store.load(true);
  }

  stageFilterLabel(): string {
    const stage = this.store.stages().find((candidate) => candidate.id === this.store.stageId());
    return this.i18n.t('leads.filters.stageValue', {
      value: stage ? this.stageLabel(stage) : this.i18n.t('leads.filters.all'),
    });
  }

  statusFilterLabel(): string {
    const status = this.store.status();
    return this.i18n.t('leads.filters.statusValue', {
      value: status ? this.i18n.t(this.statusKey(status)) : this.i18n.t('leads.filters.all'),
    });
  }

  staleLine(): string {
    return pluralText(this.i18n, 'leads.summary.stale', this.staleCount(), {
      days: STALE_LEAD_DAYS,
    });
  }

  isStale(lead: Lead): boolean {
    return lead.status === 'new' && daysAgo(lead.updatedAt) > STALE_LEAD_DAYS;
  }

  leadCaption(lead: Lead): string {
    const parts = [lead.companyName, lead.jobTitle].filter(Boolean).join(', ');
    return parts || lead.email || this.i18n.t('leads.noDetails');
  }

  updatedLabel(lead: Lead): string {
    return relativeDay(this.i18n, lead.updatedAt, daysAgo(lead.updatedAt) === 0);
  }

  dateLabel(value: string): string {
    return shortDate(this.i18n, value);
  }

  badgeTone(lead: Lead): string {
    switch (lead.status) {
      case 'new':
        return 'c-badge-attention';
      case 'disqualified':
        return 'c-badge-critical';
      case 'converted':
        return 'c-badge-positive';
      default:
        return '';
    }
  }

  badgeIcon(lead: Lead): IconName | null {
    switch (lead.status) {
      case 'new':
        return 'clock';
      case 'disqualified':
        return 'alert';
      case 'converted':
        return 'checkCircle';
      default:
        return null;
    }
  }

  filter(event: Event): void {
    event.preventDefault();
    void this.store.load();
  }

  async retryStages(): Promise<void> {
    await this.store.loadStages();
    this.model.update((value) => ({ ...value, stageId: this.defaultStageId() }));
    if (!this.store.stageError()) await this.store.load();
  }

  inputValue(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  clearFilters(): void {
    this.store.query.set('');
    this.store.status.set('');
    this.store.stageId.set('');
    void this.store.load(true);
  }

  statusCount(status: LeadStatus): number {
    return this.store.leads().filter((lead) => lead.status === status).length;
  }

  viewModeLabel(mode: (typeof this.viewModes)[number]): string {
    return this.i18n.t(
      mode === 'list'
        ? 'leads.view.list'
        : mode === 'gantt'
          ? 'leads.view.gantt'
          : 'leads.view.kanban',
    );
  }

  drop(event: CdkDragDrop<readonly Lead[]>, stage: LeadStage): void {
    const lead = event.item.data as Lead;
    if (lead.stageId !== stage.id) void this.store.changeStage(lead, stage);
  }

  moveFromSelect(lead: Lead, stageId: string): void {
    const stage = this.store.stages().find((candidate) => candidate.id === stageId);
    if (stage) void this.store.changeStage(lead, stage);
  }

  unscheduledLeads(): readonly Lead[] {
    return this.store.leads().filter((lead) => !lead.plannedStartDate && !lead.expectedCloseDate);
  }

  timelineBounds(): { start: string; end: string } {
    const dates = this.store
      .scheduledLeads()
      .flatMap((lead) => [lead.plannedStartDate, lead.expectedCloseDate])
      .filter((value): value is string => Boolean(value))
      .map((value) => new Date(`${value}T00:00:00Z`).getTime());
    const now = new Date();
    const start = dates.length ? Math.min(...dates) : now.getTime();
    const end = dates.length ? Math.max(...dates) : start + 86400000;
    return {
      start: new Date(start).toISOString(),
      // The last day is inclusive, so a bar that ends on it stays visible.
      end: new Date(Math.max(end, start) + 86400000).toISOString(),
    };
  }

  rangeLabel(): { start: string; end: string } {
    const bounds = this.timelineBounds();
    const format = (value: number) =>
      this.i18n.date(new Date(value), { dateStyle: 'medium', timeZone: 'UTC' });
    return {
      start: format(new Date(bounds.start).getTime()),
      end: format(new Date(bounds.end).getTime() - 86400000),
    };
  }

  ganttStart(lead: Lead): number {
    const bounds = this.timelineBounds();
    const start = new Date(
      `${lead.plannedStartDate ?? lead.expectedCloseDate}T00:00:00Z`,
    ).getTime();
    return (
      ((start - new Date(bounds.start).getTime()) /
        (new Date(bounds.end).getTime() - new Date(bounds.start).getTime())) *
      100
    );
  }

  ganttWidth(lead: Lead): number {
    const bounds = this.timelineBounds();
    const start = new Date(
      `${lead.plannedStartDate ?? lead.expectedCloseDate}T00:00:00Z`,
    ).getTime();
    const end = new Date(`${lead.expectedCloseDate ?? lead.plannedStartDate}T00:00:00Z`).getTime();
    return Math.max(
      2,
      ((Math.max(end, start) - start + 86400000) /
        (new Date(bounds.end).getTime() - new Date(bounds.start).getTime())) *
        100,
    );
  }

  editableStages(): readonly LeadStage[] {
    return this.store
      .stages()
      .filter((stage) => stage.category !== 'converted' && stage.systemKey !== 'converted');
  }

  stageLabel(stage: LeadStage): string {
    return stage.systemKey ? this.i18n.t(this.statusKey(stage.systemKey)) : stage.displayName;
  }

  leadStageLabel(lead: Lead): string {
    const stage = this.store.stages().find((candidate) => candidate.id === lead.stageId);
    return stage ? this.stageLabel(stage) : this.i18n.t(this.statusKey(lead.status));
  }

  assignmentVersionChanged(lead: Lead, version: number): void {
    this.store.setVersion(lead.id, version);
    this.selectedLead.update((current) =>
      current?.id === lead.id ? { ...current, version } : current,
    );
  }

  statusKey(
    status: LeadStatus,
  ):
    | 'leads.status.new'
    | 'leads.status.qualified'
    | 'leads.status.disqualified'
    | 'leads.status.converted' {
    return `leads.status.${status}`;
  }

  async create(event: Event): Promise<void> {
    event.preventDefault();
    this.leadForm().markAsTouched();
    if (this.leadForm().invalid() || (!!this.model().phone && !this.phoneValid())) return;
    const value = this.model();
    const stage = this.store.stages().find((candidate) => candidate.id === value.stageId);
    if (!stage || stage.category === 'converted') return;
    const created = await this.store.create({
      name: value.name.trim(),
      email: trimmedOrNull(value.email),
      phone: trimmedOrNull(value.phone),
      companyName: trimmedOrNull(value.companyName),
      jobTitle: trimmedOrNull(value.jobTitle),
      source: trimmedOrNull(value.source),
      status: stage.category,
      stageId: stage.id,
      customFields: {},
    });
    if (!created) return;
    this.model.set({
      name: '',
      email: '',
      phone: '',
      companyName: '',
      jobTitle: '',
      source: '',
      stageId: this.defaultStageId(),
    });
    this.closeCreate();
  }

  private async initialize(): Promise<void> {
    await this.store.loadStages();
    this.model.update((value) => ({ ...value, stageId: this.defaultStageId() }));
    await this.store.load();
  }

  private defaultStageId(): string {
    return (
      this.store.stages().find((stage) => stage.category === 'new' && stage.isDefault)?.id ??
      this.editableStages()[0]?.id ??
      ''
    );
  }
}

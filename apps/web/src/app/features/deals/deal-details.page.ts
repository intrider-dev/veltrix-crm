import type { ElementRef } from '@angular/core';
import {
  ChangeDetectionStrategy,
  Component,
  Injector,
  computed,
  effect,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { FormField, form, min, required } from '@angular/forms/signals';
import { MatMenuModule } from '@angular/material/menu';
import { MatSelectModule } from '@angular/material/select';
import { RouterLink } from '@angular/router';

import type {
  Activity,
  CreateActivity,
  DealLineItemInput,
  DealParticipantInput,
  DealUpdateInput,
} from '../../core/api/api.types';
import { Permissions } from '../../core/auth/permissions';
import type { AppMessageKey } from '../../core/i18n/app-message-key';
import { I18nService } from '../../core/i18n/i18n.service';
import { focusAfterNextRender } from '../../shared/a11y/focus-after-render';
import { AttachmentPanelComponent } from '../../shared/attachments/attachment-panel.component';
import { RecordAssignmentsComponent } from '../../shared/assignments/record-assignments.component';
import { CustomFieldEditorComponent } from '../../shared/custom-fields/custom-field-editor.component';
import { IconComponent, type IconName } from '../../shared/icon/icon.component';
import { ErrorPanelComponent } from '../../shared/state/error-panel.component';
import { EntityChatComponent } from '../chat/entity-chat.component';
import { DealDetailsStore } from './deal-details.store';
import {
  dateValue,
  dayMilliseconds,
  daysBetween,
  isOverdue,
  localDay,
  longDate,
  pluralText,
  relativeDay,
  shortDate,
  sortedStages,
  todayIso,
} from './deal-format';
import { DealLookupService } from './deal-lookup.service';

interface DealEditorModel {
  readonly name: string;
  readonly amount: number;
  readonly currency: string;
  readonly ownerId: string;
  readonly plannedStartDate: string;
  readonly expectedCloseDate: string;
  readonly forecastCategory: DealUpdateInput['forecastCategory'];
}

type Tab = 'feed' | 'tasks' | 'files' | 'discussion';
type ComposerType = 'note' | 'call' | 'meeting' | 'task';

interface FeedItem {
  readonly id: string;
  readonly icon: IconName;
  readonly title: string;
  readonly body: string | null;
  readonly author: string | null;
  readonly at: string;
  readonly activity: Activity | null;
}

const forecastKeys: Record<string, AppMessageKey> = {
  pipeline: 'sales.forecast.pipeline',
  best_case: 'sales.forecast.bestCase',
  commit: 'sales.forecast.commit',
  omitted: 'sales.forecast.omitted',
};
const activityIcons: Record<Activity['type'], IconName> = {
  call: 'phone',
  meeting: 'users',
  task: 'activity',
  note: 'chat',
};

@Component({
  selector: 'app-deal-details-page',
  imports: [
    AttachmentPanelComponent,
    CustomFieldEditorComponent,
    EntityChatComponent,
    RecordAssignmentsComponent,
    ErrorPanelComponent,
    FormField,
    IconComponent,
    MatMenuModule,
    MatSelectModule,
    RouterLink,
  ],
  providers: [DealDetailsStore, DealLookupService],
  templateUrl: './deal-details.page.html',
  styleUrl: './deal-details.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DealDetailsPage {
  readonly id = input.required<string>();
  readonly store = inject(DealDetailsStore);
  readonly lookup = inject(DealLookupService);
  readonly i18n = inject(I18nService);
  readonly permissions = inject(Permissions);
  private readonly injector = inject(Injector);
  readonly composerInput = viewChild<ElementRef<HTMLTextAreaElement>>('composerInput');
  readonly lostInput = viewChild<ElementRef<HTMLInputElement>>('lostInput');

  readonly tabs: readonly Tab[] = ['feed', 'tasks', 'files', 'discussion'];
  readonly tab = signal<Tab>('feed');
  readonly editing = signal(false);
  readonly lostOpen = signal(false);
  readonly actionError = signal<string | null>(null);
  readonly customFields = signal<Record<string, unknown>>({});
  readonly composerType = signal<ComposerType>('note');
  readonly composerText = signal('');
  readonly composerDue = signal('');
  readonly composerTypes: readonly Exclude<ComposerType, 'note'>[] = ['call', 'meeting', 'task'];

  readonly dealModel = signal<DealEditorModel>({
    name: '',
    amount: 0,
    currency: 'USD',
    ownerId: '',
    plannedStartDate: '',
    expectedCloseDate: '',
    forecastCategory: 'pipeline',
  });
  readonly dealForm = form(this.dealModel, (schema) => {
    required(schema.name);
    min(schema.amount, 0);
    required(schema.currency);
  });
  readonly outcomeModel = signal({ lostReason: '' });
  readonly outcomeForm = form(this.outcomeModel);
  readonly lineItemModel = signal({ name: '', quantity: 1, unitPrice: 0 });
  readonly lineItemForm = form(this.lineItemModel, (schema) => {
    required(schema.name);
    min(schema.quantity, 0.0001);
    min(schema.unitPrice, 0);
  });
  readonly participantModel = signal({ contactId: '', role: '' });
  readonly participantForm = form(this.participantModel, (schema) => required(schema.contactId));

  readonly today = computed(() => todayIso(this.i18n.currentTimeZone()));
  readonly pipeline = computed(() => {
    const deal = this.store.deal();
    return this.store.pipelines().find((pipeline) => pipeline.id === deal?.pipelineId) ?? null;
  });
  readonly stages = computed(() => sortedStages(this.pipeline()));
  readonly stageIndex = computed(() =>
    this.stages().findIndex((stage) => stage.id === this.store.deal()?.stageId),
  );
  readonly currentStage = computed(() => this.stages()[this.stageIndex()] ?? null);
  readonly nextStage = computed(() => this.stages()[this.stageIndex() + 1] ?? null);
  readonly companyName = computed(() => this.lookup.companyName(this.store.deal()?.companyId));
  readonly contact = computed(() => this.lookup.contact(this.store.deal()?.contactId));
  readonly ownerName = computed(() => this.lookup.userName(this.store.deal()?.ownerId));
  readonly weightedLine = computed(() => {
    const deal = this.store.deal();
    const probability = this.currentStage()?.probability ?? 0;
    if (!deal) return '';
    return this.i18n.t('sales.deal.weightedLine', {
      amount: this.i18n.money(Math.round((deal.amountMinor * probability) / 100), deal.currency),
      probability,
    });
  });
  /** Days spent in each stage, from the stage history. */
  readonly daysByStage = computed(() => {
    const entries = [...this.store.history()].sort((a, b) =>
      a.changedAt.localeCompare(b.changedAt),
    );
    const result: Record<string, number> = {};
    entries.forEach((entry, index) => {
      const start = localDay(this.i18n, entry.changedAt);
      const next = entries[index + 1];
      const end = next ? localDay(this.i18n, next.changedAt) : this.today();
      result[entry.toStageId] =
        (result[entry.toStageId] ?? 0) + Math.max(daysBetween(start, end), 0);
    });
    return result;
  });
  readonly trackMeta = computed(() =>
    this.stages().map((stage, index) => {
      const days = this.daysByStage()[stage.id];
      if (index < this.stageIndex()) {
        return days === undefined
          ? `${stage.probability} %`
          : pluralText(this.i18n, 'sales.deal.daysShort', days);
      }
      if (index === this.stageIndex()) {
        return this.i18n.t('sales.deal.dayNumber', { day: (days ?? 0) + 1 });
      }
      return `${stage.probability} %`;
    }),
  );
  readonly closeSub = computed(() => {
    const deal = this.store.deal();
    if (!deal?.expectedCloseDate) return null;
    const days = daysBetween(this.today(), deal.expectedCloseDate);
    if (isOverdue(deal, this.today())) {
      return pluralText(this.i18n, 'sales.deal.overdueDays', -days);
    }
    if (deal.status !== 'open') return null;
    return days === 0
      ? this.i18n.t('sales.deal.closesToday')
      : pluralText(this.i18n, 'sales.deal.inDays', days);
  });
  readonly overdue = computed(() => {
    const deal = this.store.deal();
    return deal
      ? isOverdue(
          { status: deal.status, expectedCloseDate: deal.expectedCloseDate ?? null },
          this.today(),
        )
      : false;
  });
  readonly tasks = computed(() =>
    this.store
      .activities()
      .filter((activity) => activity.type === 'task')
      .sort((a, b) => {
        if (a.status !== b.status) return a.status === 'open' ? -1 : 1;
        return (a.dueAt ?? '9999').localeCompare(b.dueAt ?? '9999');
      }),
  );
  readonly openTaskCount = computed(
    () => this.tasks().filter((task) => task.status === 'open').length,
  );
  readonly nextTask = computed(() => this.tasks().find((task) => task.status === 'open') ?? null);
  readonly feed = computed(() => {
    const items: FeedItem[] = [
      ...this.store.activities().map((activity) => ({
        id: activity.id,
        icon: activityIcons[activity.type],
        title:
          activity.type === 'task' && activity.status === 'completed'
            ? this.i18n.t('sales.deal.taskDone', { title: activity.title })
            : activity.title,
        body: activity.body ?? null,
        author: this.lookup.userName(activity.createdBy),
        at: activity.occurredAt,
        activity,
      })),
      ...this.store.history().map((entry) => ({
        id: entry.id,
        icon: 'history' as const,
        title: this.i18n.t('sales.history.stageChanged'),
        body: `${this.store.stageName(entry.fromStageId)} → ${this.store.stageName(entry.toStageId)}`,
        author: this.lookup.userName(entry.changedBy),
        at: entry.changedAt,
        activity: null,
      })),
    ].sort((a, b) => b.at.localeCompare(a.at));
    const today = dateValue(this.today());
    const monday = today - ((new Date(today).getUTCDay() + 6) % 7) * dayMilliseconds;
    const thisWeek = items.filter((item) => dateValue(localDay(this.i18n, item.at)) >= monday);
    const earlier = items.filter((item) => dateValue(localDay(this.i18n, item.at)) < monday);
    return [
      { key: 'week', label: this.i18n.t('sales.deal.feed.thisWeek'), items: thisWeek },
      { key: 'earlier', label: this.i18n.t('sales.deal.feed.earlier'), items: earlier },
    ].filter((group) => group.items.length);
  });

  private readonly routeLoad = effect(() => void this.load(this.id()));

  async load(id = this.id()): Promise<void> {
    void this.lookup.loadUsers();
    const deal = await this.store.load(id);
    if (!deal) return;
    this.resetEditor();
    this.outcomeModel.set({ lostReason: deal.lostReason ?? '' });
    void this.lookup.ensureCompanies([deal.companyId]);
    void this.lookup.ensureContact(deal.contactId);
  }

  tabLabel(tab: Tab): string {
    const keys: Record<Tab, AppMessageKey> = {
      feed: 'sales.deal.tab.feed',
      tasks: 'sales.deal.tab.tasks',
      files: 'sales.deal.tab.files',
      discussion: 'sales.deal.tab.discussion',
    };
    return this.i18n.t(keys[tab]);
  }

  onTabKey(event: KeyboardEvent): void {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const index = (this.tabs.indexOf(this.tab()) + step + this.tabs.length) % this.tabs.length;
    this.tab.set(this.tabs[index] ?? 'feed');
    focusAfterNextRender(this.injector, () => document.getElementById(`deal-tab-${this.tab()}`));
  }

  composerLabel(type: Exclude<ComposerType, 'note'>): string {
    return this.i18n.t(`sales.deal.composer.${type}`);
  }

  composerIcon(type: Exclude<ComposerType, 'note'>): IconName {
    return activityIcons[type];
  }

  toggleComposerType(type: Exclude<ComposerType, 'note'>): void {
    this.composerType.set(this.composerType() === type ? 'note' : type);
  }

  startTask(): void {
    this.tab.set('feed');
    this.composerType.set('task');
    focusAfterNextRender(this.injector, () => this.composerInput()?.nativeElement);
  }

  feedTime(value: string): string {
    const time = this.i18n.date(value, { timeStyle: 'short' });
    const day = localDay(this.i18n, value);
    const diff = daysBetween(day, this.today());
    const date =
      diff >= 0 && diff < 7
        ? relativeDay(this.i18n, value, this.today())
        : shortDate(this.i18n, day);
    return `${date}, ${time}`;
  }

  longDateOf(value: string | null | undefined): string {
    return value ? longDate(this.i18n, value) : '—';
  }

  forecastLabel(value: string | undefined): string {
    return value && forecastKeys[value] ? this.i18n.t(forecastKeys[value]) : '—';
  }

  statusKey(status: 'open' | 'won' | 'lost'): AppMessageKey {
    return `sales.status.${status}`;
  }

  startEdit(): void {
    this.resetEditor();
    this.editing.set(true);
  }

  cancelEdit(): void {
    this.resetEditor();
    this.editing.set(false);
  }

  async save(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (this.dealForm().invalid()) {
      this.dealForm().markAsTouched();
      return;
    }
    const current = this.store.deal();
    if (!current) return;
    const value = this.dealModel();
    const body: DealUpdateInput = {
      name: value.name.trim(),
      pipelineId: current.pipelineId,
      stageId: current.stageId,
      contactId: current.contactId ?? null,
      companyId: current.companyId ?? null,
      ownerId: value.ownerId || null,
      amountMinor: Math.round(value.amount * 100),
      currency: value.currency.trim().toUpperCase(),
      plannedStartDate: value.plannedStartDate || null,
      expectedCloseDate: value.expectedCloseDate || null,
      forecastCategory: value.forecastCategory,
      customFields: this.customFields(),
    };
    await this.run(() => this.store.save(body));
    if (!this.actionError()) this.editing.set(false);
  }

  moveTo(stageId: string): void {
    void this.run(() => this.store.moveStage(stageId));
  }

  openLost(): void {
    this.lostOpen.set(true);
    focusAfterNextRender(this.injector, () => this.lostInput()?.nativeElement);
  }

  async setOutcome(status: 'open' | 'won' | 'lost'): Promise<void> {
    const lostReason = status === 'lost' ? this.outcomeModel().lostReason.trim() || null : null;
    if (status === 'lost' && !lostReason) {
      this.actionError.set(this.i18n.t('sales.deal.lostReasonRequired'));
      return;
    }
    await this.run(() => this.store.setOutcome(status, lostReason));
    if (!this.actionError()) this.lostOpen.set(false);
  }

  async addActivity(event: Event): Promise<void> {
    event.preventDefault();
    const text = this.composerText().trim();
    if (!text) return;
    const type = this.composerType();
    const [firstLine = ''] = text.split('\n');
    const title = firstLine.length > 120 ? `${firstLine.slice(0, 119)}…` : firstLine;
    const body: CreateActivity = {
      type,
      title,
      body: text !== title ? text : null,
      relatedType: 'deal',
      relatedId: this.id(),
      dueAt:
        type === 'task' && this.composerDue() ? new Date(this.composerDue()).toISOString() : null,
      priority: 'normal',
    };
    await this.run(() => this.store.addActivity(body));
    if (!this.actionError()) {
      this.composerText.set('');
      this.composerDue.set('');
      this.composerType.set('note');
    }
  }

  onComposerKey(event: KeyboardEvent): void {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) void this.addActivity(event);
  }

  async completeTask(activity: Activity): Promise<void> {
    await this.run(() => this.store.completeActivity(activity));
  }

  async addLineItem(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (this.lineItemForm().invalid()) {
      this.lineItemForm().markAsTouched();
      return;
    }
    const deal = this.store.deal();
    if (!deal) return;
    const value = this.lineItemModel();
    const body: DealLineItemInput = {
      name: value.name.trim(),
      quantity: String(value.quantity),
      unitPriceMinor: Math.round(value.unitPrice * 100),
      currency: deal.currency,
      position: this.store.lineItems().length,
    };
    await this.run(() => this.store.addLineItem(body));
    if (!this.actionError()) this.lineItemModel.set({ name: '', quantity: 1, unitPrice: 0 });
  }

  async addParticipant(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (this.participantForm().invalid()) {
      this.participantForm().markAsTouched();
      return;
    }
    const value = this.participantModel();
    const body: DealParticipantInput = {
      contactId: value.contactId.trim(),
      role: value.role.trim() || null,
    };
    await this.run(() => this.store.addParticipant(body));
    if (!this.actionError()) this.participantModel.set({ contactId: '', role: '' });
  }

  private resetEditor(): void {
    const deal = this.store.deal();
    if (!deal) return;
    this.dealModel.set({
      name: deal.name,
      amount: deal.amountMinor / 100,
      currency: deal.currency,
      ownerId: deal.ownerId ?? '',
      plannedStartDate: deal.plannedStartDate ?? '',
      expectedCloseDate: deal.expectedCloseDate ?? '',
      forecastCategory: normalizeForecastCategory(deal.forecastCategory),
    });
    this.customFields.set({ ...deal.customFields });
  }

  private async run(operation: () => Promise<void>): Promise<void> {
    this.actionError.set(null);
    try {
      await operation();
    } catch {
      this.actionError.set(this.i18n.t('web.status.error'));
    }
  }
}

function normalizeForecastCategory(value: string): DealUpdateInput['forecastCategory'] {
  switch (value) {
    case 'best_case':
    case 'commit':
    case 'omitted':
    case 'pipeline':
      return value;
    default:
      return 'pipeline';
  }
}

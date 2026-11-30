import { A11yModule } from '@angular/cdk/a11y';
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
import { FormField, form, maxLength, required } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { MatSelectModule } from '@angular/material/select';
import { RouterLink } from '@angular/router';

import { apiErrorMessage } from '../../core/api/api-error-message';
import type { Activity, CreateActivity } from '../../core/api/api.types';
import { AuthStore } from '../../core/auth/auth.store';
import type { AppMessageKey } from '../../core/i18n/app-message-key';
import { I18nService } from '../../core/i18n/i18n.service';
import { focusAfterNextRender } from '../../shared/a11y/focus-after-render';
import { RecordAssignmentsComponent } from '../../shared/assignments/record-assignments.component';
import type { IconName } from '../../shared/icon/icon.component';
import { IconComponent } from '../../shared/icon/icon.component';
import { ErrorPanelComponent } from '../../shared/state/error-panel.component';
import { initials, pluralKey } from '../projects/plural-key';
import { ActivitiesStore } from './activities.store';

type ActivityType = Activity['type'];
type TypeFilter = 'all' | ActivityType;
type StatusFilter = 'all' | Activity['status'];
type PriorityFilter = 'all' | NonNullable<Activity['priority']>;
type DueFilter = 'all' | 'today' | 'week' | 'overdue' | 'none';

interface FilterOption<T> {
  readonly value: T;
  readonly label: AppMessageKey;
}

interface ActivityCreateModel {
  readonly type: CreateActivity['type'];
  readonly title: string;
  readonly body: string;
  readonly dueAt: string;
  readonly priority: CreateActivity['priority'];
  readonly assigneeId: string;
}

const DAY_MS = 86_400_000;

function emptyModel(): ActivityCreateModel {
  return { type: 'task', title: '', body: '', dueAt: '', priority: 'normal', assigneeId: '' };
}

@Component({
  selector: 'app-activities-page',
  imports: [
    A11yModule,
    ErrorPanelComponent,
    FormField,
    IconComponent,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatMenuModule,
    MatSelectModule,
    RecordAssignmentsComponent,
    RouterLink,
  ],
  providers: [ActivitiesStore],
  templateUrl: './activities.page.html',
  styleUrl: './activities.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ActivitiesPage implements OnInit {
  readonly store = inject(ActivitiesStore);
  readonly i18n = inject(I18nService);
  private readonly auth = inject(AuthStore);
  private readonly injector = inject(Injector);

  readonly createOpen = signal(false);
  readonly createError = signal<string | null>(null);
  readonly selectedTaskId = signal<string | null>(null);
  readonly query = signal('');
  readonly mine = signal(false);
  readonly typeFilter = signal<TypeFilter>('all');
  readonly statusFilter = signal<StatusFilter>('all');
  readonly priorityFilter = signal<PriorityFilter>('all');
  readonly dueFilter = signal<DueFilter>('all');
  readonly createTrigger = viewChild<ElementRef<HTMLButtonElement>>('createTrigger');
  readonly titleInput = viewChild<ElementRef<HTMLInputElement>>('titleInput');

  readonly typeOptions: readonly FilterOption<TypeFilter>[] = [
    { value: 'all', label: 'activities.filters.any' },
    { value: 'task', label: 'activities.activity.task' },
    { value: 'call', label: 'activities.activity.call' },
    { value: 'meeting', label: 'activities.activity.meeting' },
    { value: 'note', label: 'activities.activity.note' },
  ];
  readonly dueOptions: readonly FilterOption<DueFilter>[] = [
    { value: 'all', label: 'activities.due.any' },
    { value: 'today', label: 'activities.due.today' },
    { value: 'week', label: 'activities.due.week' },
    { value: 'overdue', label: 'activities.due.overdue' },
    { value: 'none', label: 'activities.due.none' },
  ];
  readonly statusOptions: readonly FilterOption<StatusFilter>[] = [
    { value: 'all', label: 'activities.filters.any' },
    { value: 'open', label: 'activities.statusFilter.open' },
    { value: 'completed', label: 'activities.statusFilter.completed' },
    { value: 'cancelled', label: 'activities.statusFilter.cancelled' },
  ];
  readonly priorityOptions: readonly FilterOption<PriorityFilter>[] = [
    { value: 'all', label: 'activities.filters.any' },
    { value: 'high', label: 'activities.priority.high' },
    { value: 'normal', label: 'activities.priority.normal' },
    { value: 'low', label: 'activities.priority.low' },
  ];
  readonly skeletonRows = [0, 1, 2, 3, 4];

  readonly model = signal<ActivityCreateModel>(emptyModel());
  readonly activityForm = form(this.model, (schema) => {
    required(schema.title);
    maxLength(schema.title, 200);
  });

  readonly memberNames = computed(
    () => new Map(this.store.members().map((member) => [member.userId, member.displayName])),
  );
  /** Calendar day (YYYY-MM-DD) in the workspace time zone. */
  private readonly dayFormat = computed(
    () =>
      new Intl.DateTimeFormat('en-CA', {
        timeZone: this.i18n.currentTimeZone(),
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }),
  );
  readonly openActivities = computed(() =>
    this.store.activities().filter((item) => item.status === 'open'),
  );
  readonly dueTodayCount = computed(
    () => this.openActivities().filter((item) => this.dueOffset(item) === 0).length,
  );
  readonly dueWeekCount = computed(
    () => this.openActivities().filter((item) => this.isDueThisWeek(item)).length,
  );
  readonly overdueCount = computed(
    () => this.openActivities().filter((item) => this.isOverdue(item)).length,
  );
  readonly summary = computed(() =>
    this.i18n.t(this.plural('activities.page.summary', this.dueTodayCount()), {
      today: this.dueTodayCount(),
      week: this.dueWeekCount(),
    }),
  );
  readonly filtersActive = computed(
    () =>
      this.mine() ||
      this.typeFilter() !== 'all' ||
      this.statusFilter() !== 'all' ||
      this.priorityFilter() !== 'all' ||
      this.dueFilter() !== 'all' ||
      this.query().trim() !== '',
  );
  readonly filteredActivities = computed(() => {
    const locale = this.i18n.locale();
    const query = this.query().trim().toLocaleLowerCase(locale);
    const userId = this.auth.user()?.id;
    const matches = this.store.activities().filter((item) => {
      if (this.mine() && item.assigneeId !== userId) return false;
      if (this.typeFilter() !== 'all' && item.type !== this.typeFilter()) return false;
      if (this.statusFilter() !== 'all' && item.status !== this.statusFilter()) return false;
      if (this.priorityFilter() !== 'all' && (item.priority ?? 'normal') !== this.priorityFilter())
        return false;
      const due = this.dueFilter();
      if (due === 'today' && this.dueOffset(item) !== 0) return false;
      if (due === 'week' && !this.isDueThisWeek(item)) return false;
      if (due === 'overdue' && !this.isOverdue(item)) return false;
      if (due === 'none' && item.dueAt) return false;
      return !query || `${item.title} ${item.body ?? ''}`.toLocaleLowerCase(locale).includes(query);
    });
    // Open work first, nearest due date on top; items without a date go last.
    const rank = (item: Activity): number => (item.status === 'open' ? 0 : 1);
    const due = (item: Activity): number =>
      item.dueAt ? new Date(item.dueAt).getTime() : Number.POSITIVE_INFINITY;
    return [...matches].sort(
      (a, b) =>
        rank(a) - rank(b) ||
        (due(a) === due(b) ? 0 : due(a) < due(b) ? -1 : 1) ||
        b.occurredAt.localeCompare(a.occurredAt),
    );
  });

  ngOnInit(): void {
    void this.store.load();
  }

  plural(base: string, count: number): AppMessageKey {
    return pluralKey(this.i18n.locale(), base, count);
  }

  optionLabel<T>(options: readonly FilterOption<T>[], value: T): string {
    const option = options.find((item) => item.value === value) ?? options[0];
    return this.i18n.t(option.label).toLocaleLowerCase(this.i18n.locale());
  }

  typeKey(activity: Activity): AppMessageKey {
    return `activities.activity.${activity.type}`;
  }

  statusKey(activity: Activity): AppMessageKey {
    return activity.status === 'cancelled'
      ? 'activities.status.cancelled'
      : activity.status === 'completed'
        ? 'common.status.completed'
        : 'common.status.open';
  }

  typeIcon(type: ActivityType): IconName {
    const icons: Record<ActivityType, IconName> = {
      task: 'activity',
      call: 'phone',
      meeting: 'users',
      note: 'file',
    };
    return icons[type];
  }

  caption(activity: Activity): string {
    const firstLine = activity.body?.split('\n', 1)[0]?.trim();
    if (firstLine) return firstLine;
    return activity.relatedType ? this.i18n.t(`activities.related.${activity.relatedType}`) : '';
  }

  assigneeName(activity: Activity): string | null {
    return activity.assigneeId ? (this.memberNames().get(activity.assigneeId) ?? null) : null;
  }

  initialsOf(name: string): string {
    return initials(name);
  }

  isOverdue(activity: Activity): boolean {
    return (
      activity.status === 'open' &&
      Boolean(activity.dueAt) &&
      new Date(activity.dueAt!).getTime() < Date.now()
    );
  }

  /** Calendar days between today and the due date, in the workspace time zone. */
  dueOffset(activity: Activity): number | null {
    if (!activity.dueAt) return null;
    return this.dayDistance(new Date(), new Date(activity.dueAt));
  }

  dueLabel(activity: Activity): string {
    if (!activity.dueAt) return this.i18n.t('activities.filters.noDueDate');
    const date = new Date(activity.dueAt);
    const offset = this.dueOffset(activity)!;
    const time = this.i18n.date(date, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    const showTime = time !== '00:00' && !(this.isOverdue(activity) && offset < 0);
    let day: string;
    if (Math.abs(offset) <= 1) {
      day = new Intl.RelativeTimeFormat(this.i18n.locale(), { numeric: 'auto' }).format(
        offset,
        'day',
      );
    } else {
      const sameYear =
        this.dayFormat().format(date).slice(0, 4) ===
        this.dayFormat().format(new Date()).slice(0, 4);
      day = this.i18n.date(date, {
        day: 'numeric',
        month: 'long',
        ...(sameYear ? {} : { year: 'numeric' }),
      });
    }
    return showTime ? `${day}, ${time}` : day;
  }

  resetFilters(): void {
    this.query.set('');
    this.mine.set(false);
    this.typeFilter.set('all');
    this.statusFilter.set('all');
    this.priorityFilter.set('all');
    this.dueFilter.set('all');
  }

  openCreate(): void {
    this.model.set(emptyModel());
    this.createError.set(null);
    this.createOpen.set(true);
    focusAfterNextRender(this.injector, () => this.titleInput()?.nativeElement);
  }

  closeCreate(): void {
    this.createOpen.set(false);
    focusAfterNextRender(this.injector, () => this.createTrigger()?.nativeElement);
  }

  @HostListener('document:keydown.escape')
  closeCreateFromKeyboard(): void {
    if (this.createOpen()) this.closeCreate();
  }

  toggleAssignments(activity: Activity): void {
    this.selectedTaskId.update((current) => (current === activity.id ? null : activity.id));
  }

  async create(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    this.createError.set(null);
    if (this.activityForm().invalid()) {
      this.activityForm.title().markAsTouched();
      return;
    }
    const value = this.model();
    try {
      await this.store.create({
        type: value.type,
        title: value.title.trim(),
        body: value.body.trim() || null,
        priority: value.priority,
        assigneeId: value.assigneeId || null,
        dueAt: value.dueAt ? new Date(value.dueAt).toISOString() : null,
      });
      this.closeCreate();
    } catch (error) {
      this.createError.set(apiErrorMessage(this.i18n, error, 'validation'));
    }
  }

  private isDueThisWeek(activity: Activity): boolean {
    const offset = this.dueOffset(activity);
    if (offset === null) return false;
    const weekday =
      (new Date(`${this.dayFormat().format(new Date())}T12:00:00Z`).getUTCDay() + 6) % 7;
    return offset >= -weekday && offset <= 6 - weekday;
  }

  private dayDistance(from: Date, to: Date): number {
    const start = Date.parse(`${this.dayFormat().format(from)}T00:00:00Z`);
    const end = Date.parse(`${this.dayFormat().format(to)}T00:00:00Z`);
    return Math.round((end - start) / DAY_MS);
  }
}

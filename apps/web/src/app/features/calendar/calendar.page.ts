import { CdkTrapFocus } from '@angular/cdk/a11y';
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
import { FormField, form, required } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';

import type { CalendarActivity, CalendarActivityInput } from '../../core/api/api.types';
import { Permissions } from '../../core/auth/permissions';
import type { AppMessageKey } from '../../core/i18n/app-message-key';
import { I18nService } from '../../core/i18n/i18n.service';
import { focusAfterNextRender } from '../../shared/a11y/focus-after-render';
import { trimmedOrNull } from '../../shared/forms/feature-validation';
import { IconComponent } from '../../shared/icon/icon.component';
import { ErrorPanelComponent } from '../../shared/state/error-panel.component';
import { capitalize } from './calendar-format';
import { CalendarMonthEventComponent } from './calendar-month-event.component';
import { CalendarTimelineComponent } from './calendar-timeline.component';
import { CalendarStore, calendarActivityIntersectsDay, type CalendarView } from './calendar.store';

type ActivityType = CalendarActivity['type'];
type VisibilityScope = CalendarActivity['visibilityScope'];

@Component({
  selector: 'app-calendar-page',
  imports: [
    CdkTrapFocus,
    ErrorPanelComponent,
    CalendarMonthEventComponent,
    CalendarTimelineComponent,
    FormField,
    IconComponent,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
  ],
  providers: [CalendarStore],
  template: `
    <div class="l-page calendar-page">
      <header class="l-page-header">
        <div class="l-page-text">
          <h1>{{ i18n.t('common.nav.calendar') }}</h1>
          <p>{{ summary() }}</p>
        </div>
        @if (permissions.allows('records.create')) {
          <div class="l-page-actions">
            <button
              #calendarCreateTrigger
              class="c-button c-button-primary"
              type="button"
              (click)="openCreate()"
            >
              <app-icon name="add" />{{ i18n.t('calendar.add') }}
            </button>
          </div>
        }
      </header>

      @if (store.error()) {
        <app-error-panel [error]="store.error()" (retry)="store.load()" />
      }

      <section class="calendar-workspace" [attr.aria-busy]="store.loading()">
        <div class="l-toolbar calendar-toolbar">
          <button class="c-button" type="button" (click)="store.today()">
            {{ i18n.t('common.date.today') }}
          </button>
          <button
            class="c-button icon-only"
            type="button"
            (click)="store.move(-1)"
            [attr.aria-label]="i18n.t('calendar.previous')"
          >
            <app-icon name="back" />
          </button>
          <button
            class="c-button icon-only"
            type="button"
            (click)="store.move(1)"
            [attr.aria-label]="i18n.t('calendar.next')"
          >
            <app-icon name="chevron" />
          </button>
          <h2 class="range-label" aria-live="polite">{{ periodLabel() }}</h2>

          <div class="toolbar-filters">
            <mat-select
              panelClass="crm-select-panel"
              class="crm-select filter-select"
              [aria-label]="i18n.t('calendar.typeFilter')"
              [value]="typeFilter()"
              (selectionChange)="setTypeFilter($event.value)"
            >
              <mat-option value="all">{{ i18n.t('calendar.allTypes') }}</mat-option>
              @for (type of activityTypes; track type) {
                <mat-option [value]="type">{{ i18n.t(typeKey(type)) }}</mat-option>
              }
            </mat-select>
            <mat-select
              panelClass="crm-select-panel"
              class="crm-select filter-select"
              multiple
              [aria-label]="i18n.t('calendar.calendars')"
              [value]="scopeSelection()"
              (selectionChange)="setScopes($event.value)"
            >
              <mat-select-trigger>{{ scopeSummary() }}</mat-select-trigger>
              @for (scope of scopes; track scope) {
                <mat-option [value]="scope">
                  {{ i18n.t(scopeKey(scope)) }} · {{ scopeCount(scope) }}
                </mat-option>
              }
            </mat-select>
            @if (store.icsUrl(); as url) {
              <a
                class="c-button icon-only"
                [href]="url"
                download="calendar.ics"
                [attr.aria-label]="i18n.t('calendar.export')"
                [attr.title]="i18n.t('calendar.export')"
              >
                <app-icon name="download" />
              </a>
            }
          </div>

          <div class="c-segment" role="radiogroup" [attr.aria-label]="i18n.t('calendar.view')">
            @for (view of views; track view) {
              <button
                type="button"
                role="radio"
                [attr.aria-checked]="store.view() === view"
                [attr.tabindex]="store.view() === view ? 0 : -1"
                (click)="store.setView(view)"
                (keydown)="segmentKeydown($event)"
              >
                {{ i18n.t(viewKey(view)) }}
              </button>
            }
          </div>
        </div>

        @if (store.view() === 'month') {
          <div class="month-grid" role="group" [attr.aria-label]="i18n.t('common.nav.calendar')">
            <div class="month-head" aria-hidden="true">
              @for (weekday of weekdayLabels(); track $index) {
                <span [class.is-weekend]="$index > 4">{{ weekday }}</span>
              }
            </div>
            <div class="month-days">
              @for (day of visibleDays(); track day.key) {
                <article
                  class="day-cell"
                  [class.is-outside]="!day.currentMonth"
                  [class.is-weekend]="isWeekend(day.date)"
                  [attr.aria-label]="dayAriaLabel(day.date, day.items.length)"
                >
                  <button
                    class="day-number"
                    type="button"
                    [class.is-today]="isToday(day.date)"
                    [attr.aria-current]="isToday(day.date) ? 'date' : null"
                    [attr.aria-label]="dayActionLabel(day.date)"
                    (click)="openCreate(day.date)"
                  >
                    <time [attr.datetime]="day.key">{{ day.date.getDate() }}</time>
                  </button>
                  @if (store.loading() && store.activities().length === 0) {
                    <span class="skeleton day-skeleton"></span>
                  } @else {
                    <div class="day-events">
                      @for (item of day.items.slice(0, monthEventLimit); track item.id) {
                        <app-calendar-month-event [item]="item" [highlightId]="highlightId()" />
                      }
                      @if (day.items.length > monthEventLimit) {
                        <button class="more-events" type="button" (click)="selectDay(day.date)">
                          +{{ day.items.length - monthEventLimit }} {{ i18n.t('calendar.more') }}
                        </button>
                      }
                    </div>
                  }
                </article>
              }
            </div>
          </div>
        } @else {
          <app-calendar-timeline
            [days]="visibleDays()"
            [view]="store.view() === 'day' ? 'day' : 'week'"
            [highlightId]="highlightId()"
            (createRequested)="openCreate($event)"
          />
        }
      </section>

      @if (createOpen()) {
        <button
          class="entity-drawer-scrim"
          type="button"
          (click)="closeCreate()"
          [attr.aria-label]="i18n.t('common.action.close')"
        ></button>
        <aside
          class="entity-create-drawer"
          role="dialog"
          aria-modal="true"
          cdkTrapFocus
          [cdkTrapFocusAutoCapture]="true"
          aria-labelledby="calendar-create-title"
        >
          <header>
            <h2 id="calendar-create-title">{{ i18n.t('calendar.createTitle') }}</h2>
            <button
              mat-icon-button
              type="button"
              (click)="closeCreate()"
              [attr.aria-label]="i18n.t('common.action.close')"
            >
              <app-icon name="close" />
            </button>
          </header>
          <form class="entity-create-form" (submit)="create($event)" novalidate>
            <div class="entity-create-body">
              @if (validationError()) {
                <div class="error-panel" role="alert">{{ i18n.t('calendar.endAfterStart') }}</div>
              }
              <mat-form-field appearance="outline">
                <mat-label>{{ i18n.t('activities.activity.title') }}</mat-label>
                <input #titleInput matInput [formField]="activityForm.title" />
              </mat-form-field>
              <mat-form-field appearance="outline">
                <mat-label>{{ i18n.t('web.activity.type') }}</mat-label>
                <mat-select panelClass="crm-select-panel" [formField]="activityForm.type">
                  <mat-option value="task">{{ i18n.t('activities.activity.task') }}</mat-option>
                  <mat-option value="call">{{ i18n.t('activities.activity.call') }}</mat-option>
                  <mat-option value="meeting">{{
                    i18n.t('activities.activity.meeting')
                  }}</mat-option>
                </mat-select>
              </mat-form-field>
              <mat-form-field appearance="outline">
                <mat-label>{{ i18n.t('calendar.start') }}</mat-label>
                <input matInput type="datetime-local" [formField]="activityForm.start" />
              </mat-form-field>
              <mat-form-field appearance="outline">
                <mat-label>{{ i18n.t('calendar.end') }}</mat-label>
                <input matInput type="datetime-local" [formField]="activityForm.end" />
              </mat-form-field>
              <mat-form-field appearance="outline">
                <mat-label>{{ i18n.t('calendar.location') }}</mat-label>
                <input matInput [formField]="activityForm.location" />
              </mat-form-field>
              <mat-form-field appearance="outline">
                <mat-label>{{ i18n.t('calendar.audience') }}</mat-label>
                <mat-select
                  panelClass="crm-select-panel"
                  [formField]="activityForm.visibilityScope"
                  (selectionChange)="scopeChanged()"
                >
                  <mat-option value="workspace">{{
                    i18n.t('calendar.audience.workspace')
                  }}</mat-option>
                  <mat-option value="user">{{ i18n.t('calendar.audience.user') }}</mat-option>
                  @if (store.departments().length) {
                    <mat-option value="department">{{
                      i18n.t('calendar.audience.department')
                    }}</mat-option>
                  }
                </mat-select>
              </mat-form-field>
              @if (model().visibilityScope === 'user') {
                <mat-form-field appearance="outline">
                  <mat-label>{{ i18n.t('calendar.targetUser') }}</mat-label>
                  <mat-select panelClass="crm-select-panel" [formField]="activityForm.scopeUserId">
                    @if (store.currentUser(); as currentUser) {
                      <mat-option [value]="currentUser.id">{{
                        currentUser.displayName
                      }}</mat-option>
                    }
                    @for (member of store.members(); track member.id) {
                      @if (member.userId !== store.currentUser()?.id) {
                        <mat-option [value]="member.userId">{{ member.displayName }}</mat-option>
                      }
                    }
                  </mat-select>
                </mat-form-field>
              } @else if (model().visibilityScope === 'department') {
                <mat-form-field appearance="outline">
                  <mat-label>{{ i18n.t('calendar.targetDepartment') }}</mat-label>
                  <mat-select
                    panelClass="crm-select-panel"
                    [formField]="activityForm.scopeDepartmentId"
                  >
                    @for (department of store.departments(); track department.id) {
                      <mat-option [value]="department.id">{{ department.name }}</mat-option>
                    }
                  </mat-select>
                </mat-form-field>
              }
            </div>
            <footer class="entity-create-actions">
              <button mat-button type="button" (click)="closeCreate()">
                {{ i18n.t('common.action.cancel') }}
              </button>
              <button
                mat-flat-button
                type="submit"
                [disabled]="store.saving()"
                [attr.aria-busy]="store.saving()"
              >
                {{ i18n.t(store.saving() ? 'web.form.saving' : 'common.action.create') }}
              </button>
            </footer>
          </form>
        </aside>
      }
    </div>
  `,
  styleUrl: './calendar.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CalendarPage implements OnInit {
  readonly store = inject(CalendarStore);
  readonly i18n = inject(I18nService);
  readonly permissions = inject(Permissions);
  readonly createOpen = signal(false);
  readonly validationError = signal(false);
  readonly typeFilter = signal<'all' | ActivityType>('all');
  readonly visibleScopes = signal<ReadonlySet<VisibilityScope>>(
    new Set(['workspace', 'department', 'user']),
  );
  readonly views = ['day', 'week', 'month'] as const;
  readonly activityTypes = ['meeting', 'call', 'task', 'note'] as const;
  readonly scopes = ['workspace', 'department', 'user'] as const;
  readonly monthEventLimit = 3;

  readonly visibleActivities = computed(() =>
    this.store.activities().filter((item) => this.matchesFilters(item)),
  );
  readonly visibleDays = computed(() => {
    const activities = this.visibleActivities();
    return this.store.days().map((day) => ({
      ...day,
      items: activities
        .filter((item) =>
          calendarActivityIntersectsDay(item, day.date, this.i18n.currentTimeZone()),
        )
        .sort((left, right) => Date.parse(left.occurredAt) - Date.parse(right.occurredAt)),
    }));
  });
  /** The event happening now, or the next one later today. */
  readonly highlightId = computed(() => {
    const now = Date.now();
    const today = new Date();
    const candidates = this.visibleActivities()
      .filter(
        (item) =>
          item.status === 'open' &&
          calendarActivityIntersectsDay(item, today, this.i18n.currentTimeZone()) &&
          eventEnd(item) > now,
      )
      .sort((left, right) => Date.parse(left.occurredAt) - Date.parse(right.occurredAt));
    return candidates[0]?.id ?? null;
  });
  readonly scopeSelection = computed(() =>
    this.scopes.filter((scope) => this.visibleScopes().has(scope)),
  );
  readonly summary = computed(() => {
    if (this.store.loading() && this.store.activities().length === 0) {
      return this.i18n.t('calendar.summary.loading');
    }
    const period = this.i18n.t(this.periodKey());
    const anchor = this.store.anchor();
    const monthOnly = this.store.view() === 'month';
    const items = this.visibleActivities().filter((item) => {
      if (item.status === 'cancelled') return false;
      if (!monthOnly) return true;
      const start = new Date(item.occurredAt);
      return start.getFullYear() === anchor.getFullYear() && start.getMonth() === anchor.getMonth();
    });
    if (items.length === 0) return this.i18n.t('calendar.summary.empty', { period });
    const category = pluralCategory(this.i18n.locale(), items.length);
    const deals = items.filter((item) => item.relatedType === 'deal').length;
    const count = this.i18n.t(`calendar.summary.count.${category}`, {
      period,
      count: items.length,
    });
    return deals > 0
      ? `${count}${this.i18n.t('calendar.summary.deals', { count: deals })}`
      : `${count}.`;
  });
  readonly weekdayLabels = computed(() =>
    Array.from({ length: 7 }, (_, index) =>
      capitalize(
        this.i18n.date(new Date(Date.UTC(2026, 0, 5 + index, 12)), {
          weekday: 'short',
          timeZone: 'UTC',
        }),
      ),
    ),
  );

  readonly model = signal<{
    readonly type: CalendarActivityInput['type'];
    readonly title: string;
    readonly start: string;
    readonly end: string;
    readonly location: string;
    readonly visibilityScope: NonNullable<CalendarActivityInput['visibilityScope']>;
    readonly scopeUserId: string;
    readonly scopeDepartmentId: string;
  }>({
    type: 'meeting',
    title: '',
    start: '',
    end: '',
    location: '',
    visibilityScope: 'workspace',
    scopeUserId: '',
    scopeDepartmentId: '',
  });
  readonly activityForm = form(this.model, (schema) => {
    required(schema.title);
    required(schema.start);
    required(schema.end);
  });
  readonly titleInput = viewChild<ElementRef<HTMLInputElement>>('titleInput');
  readonly calendarCreateTrigger =
    viewChild<ElementRef<HTMLButtonElement>>('calendarCreateTrigger');
  private readonly injector = inject(Injector);
  private createReturnFocus: HTMLElement | null = null;

  ngOnInit(): void {
    void this.store.load();
    void this.store.loadAudienceOptions();
  }

  openCreate(date = new Date()): void {
    const activeElement = globalThis.document?.activeElement;
    this.createReturnFocus = activeElement instanceof HTMLElement ? activeElement : null;
    this.activityForm().reset();
    this.validationError.set(false);
    const start = new Date(date);
    const now = new Date();
    start.setHours(
      dateKey(date) === dateKey(now) ? now.getHours() : 9,
      dateKey(date) === dateKey(now) ? Math.ceil(now.getMinutes() / 30) * 30 : 0,
      0,
      0,
    );
    if (start.getMinutes() === 60) start.setHours(start.getHours() + 1, 0, 0, 0);
    const end = new Date(start.getTime() + 3_600_000);
    this.model.update((value) => ({
      ...value,
      start: localDateTime(start),
      end: localDateTime(end),
      visibilityScope: 'workspace',
      scopeUserId: '',
      scopeDepartmentId: '',
    }));
    this.createOpen.set(true);
    focusAfterNextRender(this.injector, () => this.titleInput()?.nativeElement);
  }

  closeCreate(): void {
    const returnFocus = this.createReturnFocus ?? this.calendarCreateTrigger()?.nativeElement;
    this.createReturnFocus = null;
    this.createOpen.set(false);
    this.activityForm().reset();
    this.validationError.set(false);
    focusAfterNextRender(this.injector, () => returnFocus);
  }

  @HostListener('document:keydown.escape')
  closeCreateFromKeyboard(): void {
    if (this.createOpen()) this.closeCreate();
  }

  segmentKeydown(event: KeyboardEvent): void {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const index = this.views.indexOf(this.store.view());
    const next = this.views[(index + step + this.views.length) % this.views.length];
    void this.store.setView(next);
    const group = (event.currentTarget as HTMLElement).parentElement;
    focusAfterNextRender(this.injector, () =>
      group?.querySelector<HTMLElement>('[aria-checked="true"]'),
    );
  }

  periodLabel(): string {
    const anchor = this.store.anchor();
    const view = this.store.view();
    if (view === 'month') {
      return this.i18n.t('calendar.range.month', {
        month: capitalize(this.calendarDate(anchor, { month: 'long' })),
        year: anchor.getFullYear(),
      });
    }
    if (view === 'day') {
      return this.i18n.t('calendar.range.day', {
        weekday: capitalize(this.calendarDate(anchor, { weekday: 'long' })),
        date: this.calendarDate(anchor, { day: 'numeric', month: 'long' }),
        year: anchor.getFullYear(),
      });
    }
    const range = this.store.range();
    const last = addDays(range.end, -1);
    return this.i18n.t('calendar.range.week', {
      start: this.calendarDate(range.start, { day: 'numeric', month: 'long' }),
      end: this.calendarDate(last, { day: 'numeric', month: 'long' }),
      year: last.getFullYear(),
    });
  }

  isToday(date: Date): boolean {
    return dateKey(date) === dateKey(new Date());
  }

  isWeekend(date: Date): boolean {
    return date.getDay() === 0 || date.getDay() === 6;
  }

  dayAriaLabel(date: Date, count: number): string {
    return `${this.calendarDate(date, { dateStyle: 'full' })}, ${count} ${this.i18n.t('calendar.eventsCount')}`;
  }

  dayActionLabel(date: Date): string {
    return `${this.i18n.t('calendar.add')}: ${this.calendarDate(date, { dateStyle: 'full' })}`;
  }

  viewKey(view: CalendarView): 'calendar.view.day' | 'calendar.view.week' | 'calendar.view.month' {
    return `calendar.view.${view}`;
  }

  typeKey(
    type: ActivityType,
  ):
    | 'activities.activity.task'
    | 'activities.activity.call'
    | 'activities.activity.meeting'
    | 'activities.activity.note' {
    return `activities.activity.${type}`;
  }

  scopeKey(
    scope: VisibilityScope,
  ): 'calendar.audience.workspace' | 'calendar.audience.department' | 'calendar.audience.user' {
    return `calendar.audience.${scope}`;
  }

  setTypeFilter(value: 'all' | ActivityType): void {
    this.typeFilter.set(value);
  }

  setScopes(value: readonly VisibilityScope[]): void {
    this.visibleScopes.set(new Set(value.length ? value : this.scopes));
  }

  scopeSummary(): string {
    const selected = this.scopeSelection();
    if (selected.length === this.scopes.length) return this.i18n.t('calendar.allCalendars');
    return selected.map((scope) => this.i18n.t(this.scopeKey(scope))).join(', ');
  }

  scopeCount(scope: VisibilityScope): number {
    return this.store.activities().filter((item) => item.visibilityScope === scope).length;
  }

  async selectDay(date: Date): Promise<void> {
    await this.store.selectDate(date, 'day');
  }

  scopeChanged(): void {
    const scope = this.model().visibilityScope;
    this.model.update((value) => ({
      ...value,
      scopeUserId: scope === 'user' ? (this.store.currentUser()?.id ?? '') : '',
      scopeDepartmentId: '',
    }));
  }

  async create(event: Event): Promise<void> {
    event.preventDefault();
    if (this.activityForm().invalid()) {
      this.activityForm().markAsTouched();
      return;
    }
    const value = this.model();
    const start = new Date(value.start);
    const end = new Date(value.end);
    if (end <= start) {
      this.validationError.set(true);
      return;
    }
    if (
      (value.visibilityScope === 'user' && !value.scopeUserId) ||
      (value.visibilityScope === 'department' && !value.scopeDepartmentId)
    )
      return;
    this.validationError.set(false);
    await this.store.create({
      type: value.type,
      title: value.title.trim(),
      status: 'open',
      priority: 'normal',
      occurredAt: start.toISOString(),
      endsAt: end.toISOString(),
      location: trimmedOrNull(value.location),
      visibilityScope: value.visibilityScope,
      scopeUserId: value.visibilityScope === 'user' ? value.scopeUserId : null,
      scopeDepartmentId: value.visibilityScope === 'department' ? value.scopeDepartmentId : null,
    });
    this.model.set({
      type: 'meeting',
      title: '',
      start: '',
      end: '',
      location: '',
      visibilityScope: 'workspace',
      scopeUserId: '',
      scopeDepartmentId: '',
    });
    this.closeCreate();
  }

  private periodKey(): AppMessageKey {
    const view = this.store.view();
    const range = this.store.range();
    const now = Date.now();
    const current = range.start.getTime() <= now && now < range.end.getTime();
    if (view === 'month') {
      const anchor = this.store.anchor();
      const today = new Date();
      const sameMonth =
        anchor.getFullYear() === today.getFullYear() && anchor.getMonth() === today.getMonth();
      return sameMonth ? 'calendar.period.month.current' : 'calendar.period.month.other';
    }
    return current ? `calendar.period.${view}.current` : `calendar.period.${view}.other`;
  }

  private calendarDate(date: Date, options: Intl.DateTimeFormatOptions): string {
    const value = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate(), 12));
    return this.i18n.date(value, { ...options, timeZone: 'UTC' });
  }

  private matchesFilters(item: CalendarActivity): boolean {
    return (
      (this.typeFilter() === 'all' || item.type === this.typeFilter()) &&
      this.visibleScopes().has(item.visibilityScope)
    );
  }
}

function pluralCategory(locale: string, count: number): 'one' | 'few' | 'many' | 'other' {
  const category = new Intl.PluralRules(locale).select(count);
  return category === 'one' || category === 'few' || category === 'many' ? category : 'other';
}

function eventEnd(item: Pick<CalendarActivity, 'occurredAt' | 'endsAt'>): number {
  const start = Date.parse(item.occurredAt);
  const end = item.endsAt ? Date.parse(item.endsAt) : Number.NaN;
  return Number.isFinite(end) && end > start ? end : start + 3_600_000;
}

function localDateTime(date: Date): string {
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

function dateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function addDays(date: Date, days: number): Date {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}

import type { ElementRef } from '@angular/core';
import {
  ChangeDetectionStrategy,
  Component,
  Injector,
  computed,
  effect,
  inject,
  input,
  output,
  untracked,
  viewChild,
} from '@angular/core';

import type { CalendarActivity } from '../../core/api/api.types';
import { I18nService } from '../../core/i18n/i18n.service';
import { calendarEventLayout, type CalendarDay, type CalendarView } from './calendar.store';
import { calendarEventTone, calendarTimeRange, capitalize } from './calendar-format';
import { runAfterNextRender } from '../../shared/a11y/focus-after-render';

type ActivityType = CalendarActivity['type'];
type VisibilityScope = CalendarActivity['visibilityScope'];

interface PlacedEvent {
  readonly item: CalendarActivity;
  readonly top: number;
  readonly height: number;
  readonly lane: number;
  readonly lanes: number;
}

const HOUR_HEIGHT = 52;
const EVENT_INSET = 2;
const DEFAULT_FIRST_HOUR = 9;

@Component({
  selector: 'app-calendar-timeline',
  template: `
    <div
      #scroller
      class="timeline"
      [class.is-day]="view() === 'day'"
      role="group"
      [attr.aria-label]="i18n.t('common.nav.calendar')"
    >
      <div class="timeline-inner" [style.--day-count]="days().length">
        <div class="timeline-head">
          <span class="gutter" aria-hidden="true"></span>
          @for (day of days(); track day.key) {
            <button
              type="button"
              class="day-head"
              [class.is-weekend]="isWeekend(day.date)"
              [attr.aria-current]="isToday(day.date) ? 'date' : null"
              [attr.aria-label]="dayActionLabel(day.date)"
              (click)="createRequested.emit(day.date)"
            >
              <span [class.is-today]="isToday(day.date)">{{ dayLabel(day.date) }}</span>
            </button>
          }
        </div>
        <div class="timeline-body" [style.height.px]="24 * hourHeight">
          <div class="gutter" aria-hidden="true">
            @for (hour of hours; track hour) {
              @if (hour > 0) {
                <time class="hour-label" [style.top.px]="hour * hourHeight">{{
                  hourLabel(hour)
                }}</time>
              }
            }
          </div>
          @for (column of columns(); track column.day.key) {
            <section
              class="day-column"
              [class.is-weekend]="isWeekend(column.day.date)"
              [attr.aria-label]="dayAriaLabel(column.day.date, column.events.length)"
            >
              @for (placed of column.events; track placed.item.id) {
                <article
                  class="calendar-event"
                  [class]="'tone-' + tone(placed.item)"
                  [class.is-short]="placed.height < 40"
                  [class.is-roomy]="placed.height >= 64"
                  [style.top.px]="placed.top"
                  [style.height.px]="placed.height"
                  [style.left]="laneLeft(placed)"
                  [style.width]="laneWidth(placed)"
                  [attr.aria-label]="eventAriaLabel(placed.item)"
                >
                  <strong>{{ placed.item.title }}</strong>
                  <span class="event-meta">{{ eventMeta(placed.item) }}</span>
                </article>
              }
            </section>
          }
        </div>
      </div>
    </div>
  `,
  styleUrl: './calendar-timeline.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CalendarTimelineComponent {
  readonly days = input.required<readonly CalendarDay[]>();
  readonly view = input.required<Exclude<CalendarView, 'month'>>();
  readonly highlightId = input<string | null>(null);
  readonly createRequested = output<Date>();
  readonly i18n = inject(I18nService);
  readonly hours = Array.from({ length: 24 }, (_, hour) => hour);
  readonly hourHeight = HOUR_HEIGHT;
  private readonly scroller = viewChild.required<ElementRef<HTMLElement>>('scroller');
  private readonly injector = inject(Injector);
  private scrolledFor = '';

  readonly columns = computed(() => this.days().map((day) => ({ day, events: this.place(day) })));

  constructor() {
    effect(() => {
      const columns = this.columns();
      const key = `${this.view()}:${columns[0]?.day.key ?? ''}`;
      untracked(() => {
        if (key === this.scrolledFor) return;
        this.scrolledFor = key;
        const tops = columns.flatMap((column) => column.events.map((event) => event.top));
        const firstEventHour = tops.length
          ? Math.floor(Math.min(...tops) / HOUR_HEIGHT)
          : DEFAULT_FIRST_HOUR;
        const hour = Math.min(DEFAULT_FIRST_HOUR, firstEventHour);
        runAfterNextRender(this.injector, () => {
          this.scroller().nativeElement.scrollTop = hour * HOUR_HEIGHT;
        });
      });
    });
  }

  tone(item: CalendarActivity): string {
    return calendarEventTone(item, this.highlightId());
  }

  laneLeft(placed: PlacedEvent): string {
    return `calc(${(placed.lane / placed.lanes) * 100}% + ${EVENT_INSET + 1}px)`;
  }

  laneWidth(placed: PlacedEvent): string {
    return `calc(${100 / placed.lanes}% - ${EVENT_INSET * 2 + 2}px)`;
  }

  eventMeta(item: CalendarActivity): string {
    const range = calendarTimeRange(this.i18n, item);
    return item.location ? `${range}, ${item.location}` : range;
  }

  eventAriaLabel(item: CalendarActivity): string {
    const parts = [
      this.i18n.t(this.typeKey(item.type)),
      item.title,
      calendarTimeRange(this.i18n, item),
      this.i18n.t(this.scopeKey(item.visibilityScope)),
    ];
    if (item.location) parts.push(item.location);
    return parts.join(', ');
  }

  hourLabel(hour: number): string {
    return `${hour}:00`;
  }

  dayLabel(date: Date): string {
    const weekday = capitalize(this.calendarDate(date, { weekday: 'short' }));
    return `${weekday}, ${date.getDate()}`;
  }

  dayActionLabel(date: Date): string {
    return `${this.i18n.t('calendar.add')}: ${this.calendarDate(date, { dateStyle: 'full' })}`;
  }

  isWeekend(date: Date): boolean {
    return date.getDay() === 0 || date.getDay() === 6;
  }

  isToday(date: Date): boolean {
    const today = new Date();
    return (
      date.getFullYear() === today.getFullYear() &&
      date.getMonth() === today.getMonth() &&
      date.getDate() === today.getDate()
    );
  }

  dayAriaLabel(date: Date, count: number): string {
    return `${this.calendarDate(date, { dateStyle: 'full' })}, ${count} ${this.i18n.t('calendar.eventsCount')}`;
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

  private place(day: CalendarDay): PlacedEvent[] {
    const timeZone = this.i18n.currentTimeZone();
    const boxes = day.items
      .map((item) => {
        const layout = calendarEventLayout(
          item,
          day.date,
          HOUR_HEIGHT,
          timeZone,
          22 + EVENT_INSET * 2,
        );
        return {
          item,
          top: layout.top + EVENT_INSET,
          height: layout.height - EVENT_INSET * 2,
          end: layout.top + layout.height,
          start: layout.top,
        };
      })
      .sort((left, right) => left.start - right.start || right.end - left.end);

    const placed: PlacedEvent[] = [];
    let cluster: Array<(typeof boxes)[number] & { lane: number }> = [];
    let clusterEnd = -1;
    const flush = (): void => {
      const lanes = Math.max(1, ...cluster.map((box) => box.lane + 1));
      for (const box of cluster) {
        placed.push({ item: box.item, top: box.top, height: box.height, lane: box.lane, lanes });
      }
      cluster = [];
    };
    for (const box of boxes) {
      if (cluster.length && box.start >= clusterEnd) flush();
      const laneEnds: number[] = [];
      for (const other of cluster)
        laneEnds[other.lane] = Math.max(laneEnds[other.lane] ?? 0, other.end);
      let lane = 0;
      while (laneEnds[lane] !== undefined && laneEnds[lane] > box.start) lane += 1;
      cluster.push({ ...box, lane });
      clusterEnd = Math.max(clusterEnd, box.end);
    }
    if (cluster.length) flush();
    return placed;
  }

  private calendarDate(date: Date, options: Intl.DateTimeFormatOptions): string {
    const value = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate(), 12));
    return this.i18n.date(value, { ...options, timeZone: 'UTC' });
  }
}

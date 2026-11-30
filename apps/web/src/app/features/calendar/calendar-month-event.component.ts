import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';

import type { CalendarActivity } from '../../core/api/api.types';
import { I18nService } from '../../core/i18n/i18n.service';
import { calendarEventTone, calendarTime, calendarTimeRange } from './calendar-format';

type ActivityType = CalendarActivity['type'];

@Component({
  selector: 'app-calendar-month-event',
  template: `
    <article
      class="calendar-event"
      [class]="'tone-' + tone()"
      [attr.aria-label]="eventAriaLabel()"
      [attr.title]="item().title"
    >
      <time [attr.datetime]="item().occurredAt">{{ startTime() }}</time>
      <strong>{{ item().title }}</strong>
    </article>
  `,
  styleUrl: './calendar-month-event.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CalendarMonthEventComponent {
  readonly item = input.required<CalendarActivity>();
  readonly highlightId = input<string | null>(null);
  readonly i18n = inject(I18nService);

  tone(): string {
    return calendarEventTone(this.item(), this.highlightId());
  }

  startTime(): string {
    return calendarTime(this.i18n, this.item().occurredAt);
  }

  eventAriaLabel(): string {
    const item = this.item();
    return [
      this.i18n.t(this.typeKey(item.type)),
      item.title,
      calendarTimeRange(this.i18n, item),
    ].join(', ');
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
}

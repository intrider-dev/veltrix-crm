import type { CalendarActivity } from '../../core/api/api.types';
import type { I18nService } from '../../core/i18n/i18n.service';

export type CalendarEventTone = 'next' | 'deal' | 'plain' | 'done';

/** Next or ongoing event is inverse, deal-related events use the brand fill, the rest stay neutral. */
export function calendarEventTone(
  item: Pick<CalendarActivity, 'id' | 'status' | 'relatedType'>,
  highlightId: string | null,
): CalendarEventTone {
  if (item.status !== 'open') return 'done';
  if (item.id === highlightId) return 'next';
  return item.relatedType === 'deal' ? 'deal' : 'plain';
}

export function calendarTime(i18n: I18nService, value: string): string {
  return i18n.date(value, { hour: 'numeric', minute: '2-digit', hour12: false });
}

export function calendarTimeRange(
  i18n: I18nService,
  item: Pick<CalendarActivity, 'occurredAt' | 'endsAt'>,
): string {
  const start = calendarTime(i18n, item.occurredAt);
  if (!item.endsAt || Date.parse(item.endsAt) <= Date.parse(item.occurredAt)) return start;
  return `${start} — ${calendarTime(i18n, item.endsAt)}`;
}

export function capitalize(value: string): string {
  return value ? value.charAt(0).toLocaleUpperCase() + value.slice(1) : value;
}

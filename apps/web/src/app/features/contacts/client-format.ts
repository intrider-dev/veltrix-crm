import type { AppMessageKey } from '../../core/i18n/app-message-key';
import type { I18nService } from '../../core/i18n/i18n.service';

const DAY = 86_400_000;

/** Picks `<prefix>.one|few|many|other` by the locale plural rule. */
export function pluralText(
  i18n: I18nService,
  prefix: string,
  count: number,
  params: Record<string, string | number> = {},
): string {
  const category = new Intl.PluralRules(i18n.locale()).select(count);
  const form = category === 'one' || category === 'few' || category === 'many' ? category : 'other';
  return i18n.t(`${prefix}.${form}` as AppMessageKey, { count, ...params });
}

function startOfDay(value: Date): number {
  return new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
}

/** Whole calendar days between the value and today; positive means in the past. */
export function daysAgo(value: string, now = new Date()): number {
  return Math.round((startOfDay(now) - startOfDay(new Date(value))) / DAY);
}

/** "today", "yesterday", "3 days ago" (optionally with the time), then a short date. */
export function relativeDay(i18n: I18nService, value: string, withTime = false): string {
  const days = daysAgo(value);
  const time = i18n.date(value, { hour: '2-digit', minute: '2-digit' });
  if (days >= 0 && days < 7) {
    const label = new Intl.RelativeTimeFormat(i18n.locale(), { numeric: 'auto' }).format(
      -days,
      'day',
    );
    return withTime ? `${label}, ${time}` : label;
  }
  if (!withTime) return shortDate(i18n, value);
  const sameYear = new Date(value).getFullYear() === new Date().getFullYear();
  return i18n.date(value, {
    day: 'numeric',
    month: 'short',
    ...(sameYear ? {} : { year: 'numeric' }),
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** "26 Nov", with the year only when it is not the current one. */
export function shortDate(i18n: I18nService, value: string): string {
  // Plain calendar dates (YYYY-MM-DD) carry no zone: show them as written.
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const instant = dateOnly ? `${value}T00:00:00Z` : value;
  const sameYear = new Date(instant).getFullYear() === new Date().getFullYear();
  const zone = dateOnly ? { timeZone: 'UTC' } : {};
  return i18n.date(
    instant,
    sameYear ? { day: 'numeric', month: 'short', ...zone } : { dateStyle: 'medium', ...zone },
  );
}

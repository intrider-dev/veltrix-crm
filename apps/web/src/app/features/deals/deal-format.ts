import type { Deal, PipelineRecord, PipelineStageRecord } from '../../core/api/api.types';
import type { AppMessageKey } from '../../core/i18n/app-message-key';
import type { I18nService } from '../../core/i18n/i18n.service';

export const dayMilliseconds = 86_400_000;

/** Calendar date (YYYY-MM-DD) of "now" in the active time zone. */
export function todayIso(timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  return parts.slice(0, 10);
}

export function dateValue(value: string): number {
  return Date.parse(`${value.slice(0, 10)}T00:00:00Z`);
}

export function isoDate(value: number): string {
  return new Date(value).toISOString().slice(0, 10);
}

/** Whole days from `from` to `to` (both calendar dates). */
export function daysBetween(from: string, to: string): number {
  return Math.round((dateValue(to) - dateValue(from)) / dayMilliseconds);
}

export function isOverdue(
  deal: Pick<Deal, 'status' | 'expectedCloseDate'>,
  today: string,
): boolean {
  return deal.status === 'open' && !!deal.expectedCloseDate && deal.expectedCloseDate < today;
}

export function initials(name: string | null | undefined): string {
  const words = (name ?? '')
    .trim()
    .split(/[\s-]+/u)
    .filter(Boolean);
  const letters = words.length > 1 ? [words[0], words.at(-1)] : words.slice(0, 1);
  return letters
    .map((word) => (word ?? '').charAt(0))
    .join('')
    .toLocaleUpperCase();
}

/** Picks the plural category key, for example `sales.deal.days.few`. */
export function pluralKey(i18n: I18nService, base: string, count: number): AppMessageKey {
  const category = new Intl.PluralRules(i18n.locale()).select(count);
  const supported = category === 'zero' || category === 'two' ? 'other' : category;
  return `${base}.${supported}` as AppMessageKey;
}

export function pluralText(i18n: I18nService, base: string, count: number): string {
  return i18n.t(pluralKey(i18n, base, count), {
    count: new Intl.NumberFormat(i18n.locale()).format(count),
  });
}

export function compactMoney(i18n: I18nService, minor: number, currency: string): string {
  return new Intl.NumberFormat(i18n.locale(), {
    style: 'currency',
    currency,
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(minor / 100);
}

export function shortDate(i18n: I18nService, value: string): string {
  return i18n.date(`${value.slice(0, 10)}T12:00:00Z`, {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
}

export function longDate(i18n: I18nService, value: string): string {
  return i18n.date(`${value.slice(0, 10)}T12:00:00Z`, {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  });
}

/** "yesterday", "3 days ago" within a week, otherwise a short date. */
export function relativeDay(i18n: I18nService, value: string, today: string): string {
  const local = localDay(i18n, value);
  const diff = daysBetween(local, today);
  if (diff >= 0 && diff < 7) {
    return new Intl.RelativeTimeFormat(i18n.locale(), { numeric: 'auto' }).format(-diff, 'day');
  }
  return shortDate(i18n, local);
}

function toIsoFromParts(i18n: I18nService, value: string): string | null {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: i18n.currentTimeZone(),
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(value));
  return /^\d{4}-\d{2}-\d{2}/.test(parts) ? parts.slice(0, 10) : null;
}

export function localDay(i18n: I18nService, value: string): string {
  return toIsoFromParts(i18n, value) ?? value.slice(0, 10);
}

export function sortedStages(pipeline: PipelineRecord | null | undefined): PipelineStageRecord[] {
  return [...(pipeline?.stages ?? [])].sort((left, right) => left.position - right.position);
}

/**
 * Sums amounts when every deal shares one currency. Mixed currencies return null so the
 * caller can say so instead of adding roubles to dollars.
 */
export function sumAmounts(
  deals: readonly Deal[],
  weight: (deal: Deal) => number = () => 1,
): { readonly minor: number; readonly currency: string } | null {
  const currencies = new Set(deals.map((deal) => deal.currency));
  if (currencies.size > 1) return null;
  const currency = deals[0]?.currency ?? 'USD';
  const minor = deals.reduce((sum, deal) => sum + Math.round(deal.amountMinor * weight(deal)), 0);
  return { minor, currency };
}

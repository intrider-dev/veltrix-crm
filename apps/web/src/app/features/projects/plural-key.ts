import type { AppMessageKey } from '../../core/i18n/app-message-key';

/** Catalog keys with `.one`, `.few`, `.many` and `.other` variants. */
export function pluralKey(locale: string, base: string, count: number): AppMessageKey {
  const category = new Intl.PluralRules(locale).select(count);
  const supported = category === 'zero' || category === 'two' ? 'other' : category;
  return `${base}.${supported}` as AppMessageKey;
}

/** Whole calendar days from today to the given date (negative when in the past). */
export function daysFromToday(value: string, now = new Date()): number {
  const [year, month, day] = value.slice(0, 10).split('-').map(Number);
  const target = Date.UTC(year, month - 1, day);
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target - today) / 86_400_000);
}

export function initials(name: string): string {
  return name
    .split(/\s+/u)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.slice(0, 1).toUpperCase())
    .join('');
}

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  signal,
} from '@angular/core';
import { FormField, form, maxLength, minLength, pattern, required } from '@angular/forms/signals';
import { MatSelectModule } from '@angular/material/select';
import { Router } from '@angular/router';
import type { SupportedLocale } from '@veltrix-crm/product-config';

import { ApiClient } from '../../core/api/api-client.service';
import type { CreateWorkspaceRequest } from '../../core/api/api.types';
import { AuthStore } from '../../core/auth/auth.store';
import { I18nService } from '../../core/i18n/i18n.service';
import { WorkspaceStore } from '../../core/workspace/workspace.store';
import { IconComponent } from '../../shared/icon/icon.component';
import { AuthShellComponent } from '../auth/auth-shell.component';
import { focusFirstInvalid } from '../auth/focus-invalid';
import { identityErrorMessage } from '../auth/identity-error';

interface SelectOption {
  readonly id: string;
  readonly label: string;
}

interface CurrencyOption {
  readonly code: string;
  readonly label: string;
}

const FALLBACK_CURRENCIES = ['EUR', 'GBP', 'RUB', 'USD'];

function supportedValues(key: 'currency' | 'timeZone'): readonly string[] {
  return typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf(key) : [];
}

/** IANA zones with their current UTC offset, e.g. "Europe/Moscow (UTC+3)". */
function buildTimeZoneOptions(current: string): readonly SelectOption[] {
  const zones = ['UTC', ...supportedValues('timeZone').filter((zone) => zone !== 'UTC')];
  if (!zones.includes(current)) zones.unshift(current);
  const now = new Date();
  return zones.map((zone) => {
    if (zone === 'UTC') return { id: zone, label: zone };
    let offset: string;
    try {
      offset =
        new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'shortOffset' })
          .formatToParts(now)
          .find((part) => part.type === 'timeZoneName')
          ?.value.replace('GMT', 'UTC') ?? '';
    } catch {
      offset = '';
    }
    const name = zone.replace(/_/g, ' ');
    return { id: zone, label: offset && offset !== zone ? `${name} (${offset})` : name };
  });
}

interface WorkspaceCreateModel {
  readonly name: string;
  readonly slug: string;
  readonly defaultLocale: SupportedLocale;
  readonly timezone: string;
  readonly defaultCurrency: string;
}

const CYRILLIC_SLUG_TRANSLITERATION: Readonly<Record<string, string>> = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  д: 'd',
  е: 'e',
  ё: 'e',
  ж: 'zh',
  з: 'z',
  и: 'i',
  й: 'y',
  к: 'k',
  л: 'l',
  м: 'm',
  н: 'n',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  у: 'u',
  ф: 'f',
  х: 'h',
  ц: 'ts',
  ч: 'ch',
  ш: 'sh',
  щ: 'sch',
  ъ: '',
  ы: 'y',
  ь: '',
  э: 'e',
  ю: 'yu',
  я: 'ya',
};

@Component({
  selector: 'app-workspace-create-page',
  imports: [AuthShellComponent, FormField, IconComponent, MatSelectModule],
  template: `
    <app-auth-shell
      [title]="i18n.t('identity.workspace.title')"
      [subtitle]="i18n.t('identity.workspace.subtitle')"
    >
      <form (submit)="submit($event)" novalidate>
        <div class="field">
          <label class="t-label-md" for="workspace-name">{{
            i18n.t('identity.workspace.name')
          }}</label>
          <div class="control" [class.invalid]="nameInvalid()">
            <input
              id="workspace-name"
              autocomplete="organization"
              [attr.aria-invalid]="nameInvalid()"
              [attr.aria-describedby]="nameInvalid() ? 'workspace-name-error' : null"
              [formField]="workspaceForm.name"
              (input)="suggestSlug($event)"
            />
          </div>
          @if (nameInvalid()) {
            <p class="field-error t-caption-md" id="workspace-name-error">
              {{ i18n.t('identity.validation.workspaceName') }}
            </p>
          }
        </div>

        <div class="field">
          <label class="t-label-md" for="workspace-slug">{{
            i18n.t('identity.workspace.slug')
          }}</label>
          <div class="control" [class.invalid]="slugInvalid()">
            <input
              id="workspace-slug"
              autocomplete="off"
              autocapitalize="none"
              spellcheck="false"
              aria-describedby="workspace-slug-hint"
              [attr.aria-invalid]="slugInvalid()"
              [formField]="workspaceForm.slug"
              (input)="slugEdited.set(true)"
            />
          </div>
          <p
            class="t-caption-md"
            id="workspace-slug-hint"
            [class.hint]="!slugInvalid()"
            [class.field-error]="slugInvalid()"
          >
            {{ i18n.t(slugInvalid() ? 'identity.validation.slug' : 'identity.workspace.slugHint') }}
          </p>
        </div>

        <div class="field">
          <span class="t-label-md" id="workspace-currency-label">{{
            i18n.t('identity.workspace.currency')
          }}</span>
          <mat-select
            class="select"
            panelClass="crm-select-panel"
            aria-labelledby="workspace-currency-label"
            [class.invalid]="currencyInvalid()"
            [formField]="workspaceForm.defaultCurrency"
          >
            @for (currency of currencyOptions(); track currency.code) {
              <mat-option [value]="currency.code">{{ currency.label }}</mat-option>
            }
          </mat-select>
          @if (currencyInvalid()) {
            <p class="field-error t-caption-md">{{ i18n.t('identity.validation.currency') }}</p>
          }
        </div>

        <div class="field">
          <span class="t-label-md" id="workspace-timezone-label">{{
            i18n.t('identity.workspace.timezone')
          }}</span>
          <mat-select
            class="select"
            panelClass="crm-select-panel"
            aria-labelledby="workspace-timezone-label"
            [class.invalid]="timezoneInvalid()"
            [formField]="workspaceForm.timezone"
          >
            @for (zone of timeZoneOptions; track zone.id) {
              <mat-option [value]="zone.id">{{ zone.label }}</mat-option>
            }
          </mat-select>
          @if (timezoneInvalid()) {
            <p class="field-error t-caption-md">{{ i18n.t('auth.validation.required') }}</p>
          }
        </div>

        <div class="field">
          <span class="t-label-md" id="workspace-locale-label">{{
            i18n.t('identity.workspace.defaultLocale')
          }}</span>
          <mat-select
            class="select"
            panelClass="crm-select-panel"
            aria-labelledby="workspace-locale-label"
            [formField]="workspaceForm.defaultLocale"
          >
            @for (locale of i18n.supportedLocales; track locale) {
              <mat-option [value]="locale">{{ i18n.languageName(locale) }}</mat-option>
            }
          </mat-select>
        </div>

        @if (error()) {
          <p class="banner critical t-body-md" role="alert">
            <app-icon name="alert" /><span>{{ error() }}</span>
          </p>
        }

        <button
          class="c-button c-button-primary wide"
          type="submit"
          [disabled]="pending()"
          [attr.aria-busy]="pending()"
        >
          {{ i18n.t(pending() ? 'identity.workspace.creating' : 'identity.workspace.submit') }}
        </button>
        <button class="text-link t-body-md" type="button" [disabled]="pending()" (click)="cancel()">
          {{ i18n.t('common.action.cancel') }}
        </button>
      </form>
    </app-auth-shell>
  `,
  styleUrl: '../auth/auth-flow.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkspaceCreatePage {
  readonly i18n = inject(I18nService);
  readonly pending = signal(false);
  readonly error = signal<string | null>(null);
  readonly slugEdited = signal(false);
  readonly model = signal<WorkspaceCreateModel>({
    name: '',
    slug: '',
    defaultLocale: this.i18n.locale(),
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
    defaultCurrency: 'USD',
  });
  readonly workspaceForm = form(this.model, (schema) => {
    required(schema.name);
    minLength(schema.name, 2);
    maxLength(schema.name, 120);
    required(schema.slug);
    minLength(schema.slug, 2);
    pattern(schema.slug, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    maxLength(schema.slug, 63);
    required(schema.defaultLocale);
    required(schema.timezone);
    maxLength(schema.timezone, 100);
    required(schema.defaultCurrency);
    pattern(schema.defaultCurrency, /^[A-Z]{3}$/);
  });

  readonly timeZoneOptions = buildTimeZoneOptions(this.model().timezone);
  readonly currencyOptions = computed<readonly CurrencyOption[]>(() => {
    const codes = supportedValues('currency');
    const list = codes.length ? [...codes] : [...FALLBACK_CURRENCIES];
    const current = this.model().defaultCurrency;
    if (current && !list.includes(current)) list.unshift(current);
    let names: Intl.DisplayNames | null = null;
    try {
      names = new Intl.DisplayNames([this.i18n.locale()], { type: 'currency' });
    } catch {
      names = null;
    }
    return list.map((code) => {
      const name = names?.of(code);
      return { code, label: name && name !== code ? `${code} · ${name}` : code };
    });
  });
  readonly nameInvalid = computed(
    () => this.workspaceForm.name().touched() && this.workspaceForm.name().invalid(),
  );
  readonly slugInvalid = computed(
    () => this.workspaceForm.slug().touched() && this.workspaceForm.slug().invalid(),
  );
  readonly currencyInvalid = computed(
    () =>
      this.workspaceForm.defaultCurrency().touched() &&
      this.workspaceForm.defaultCurrency().invalid(),
  );
  readonly timezoneInvalid = computed(
    () => this.workspaceForm.timezone().touched() && this.workspaceForm.timezone().invalid(),
  );

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private readonly api = inject(ApiClient);
  private readonly auth = inject(AuthStore);
  private readonly workspace = inject(WorkspaceStore);
  private readonly router = inject(Router);

  suggestSlug(event: Event): void {
    if (this.slugEdited()) return;
    const name = (event.target as HTMLInputElement).value;
    this.model.update((current) => ({ ...current, slug: this.slugify(name) }));
  }

  async submit(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    this.error.set(null);
    this.workspaceForm().markAsTouched();
    if (this.workspaceForm().invalid()) {
      focusFirstInvalid(this.host, this.injector);
      return;
    }
    this.pending.set(true);
    try {
      const value = this.model();
      const body: CreateWorkspaceRequest = {
        name: value.name.trim(),
        slug: value.slug.trim(),
        defaultLocale: value.defaultLocale,
        timezone: value.timezone.trim(),
        defaultCurrency: value.defaultCurrency,
      };
      const created = await this.api.createWorkspace(body);
      if (!(await this.auth.refreshSession())) {
        await this.router.navigateByUrl('/login');
        return;
      }
      await this.workspace.select(created.id);
      await this.router.navigateByUrl('/dashboard');
    } catch (error) {
      this.error.set(identityErrorMessage(this.i18n, error));
    } finally {
      this.pending.set(false);
    }
  }

  async cancel(): Promise<void> {
    await this.router.navigateByUrl(this.workspace.id() ? '/settings' : '/dashboard');
  }

  private slugify(value: string): string {
    return value
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[а-яё]/g, (character) => CYRILLIC_SLUG_TRANSLITERATION[character] ?? character)
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 63);
  }
}

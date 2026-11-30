import type { OnInit } from '@angular/core';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormField, disabled, form, required } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatSelectModule } from '@angular/material/select';
import type { SupportedLocale } from '@veltrix-crm/product-config';

import { AuthStore } from '../../core/auth/auth.store';
import { Permissions } from '../../core/auth/permissions';
import { I18nService } from '../../core/i18n/i18n.service';
import { WorkspaceStore } from '../../core/workspace/workspace.store';
import { ErrorPanelComponent } from '../../shared/state/error-panel.component';
import { LocalizationSettingsStore } from '../translations/localization-settings.store';
import { PersonalPreferencesComponent } from './personal-preferences.component';
import { SettingsSectionHeaderComponent } from './settings-section-header.component';

/** Sample amount used only to preview number formatting. */
const previewAmount = 1_240_000;

/** Language and formats: workspace locale policy plus personal language and appearance. */
@Component({
  selector: 'app-settings-page',
  imports: [
    ErrorPanelComponent,
    FormField,
    MatButtonModule,
    MatSelectModule,
    PersonalPreferencesComponent,
    SettingsSectionHeaderComponent,
  ],
  providers: [LocalizationSettingsStore],
  template: `
    <section class="settings-section" aria-labelledby="settings-section-title">
      <app-settings-section-header
        [heading]="i18n.t('settings.section.language.title')"
        [description]="i18n.t('settings.section.language.description')"
      >
        @if (canWrite() && store.settings()) {
          <button
            mat-flat-button
            type="submit"
            form="locale-policy-form"
            [disabled]="store.saving()"
            [attr.aria-busy]="store.saving()"
          >
            {{ i18n.t(store.saving() ? 'web.form.saving' : 'common.action.save') }}
          </button>
        }
      </app-settings-section-header>

      @if (store.error()) {
        <app-error-panel [error]="store.error()" (retry)="load()" />
      }
      @if (store.conflict()) {
        <div class="banner critical" role="alert">
          <span>{{ i18n.t('translations.policyConflict') }}</span>
          <button mat-button type="button" (click)="load()">
            {{ i18n.t('common.action.retry') }}
          </button>
        </div>
      }
      @if (validationError()) {
        <div class="banner critical" role="alert">{{ validationError() }}</div>
      }
      @if (store.saved()) {
        <div class="banner" role="status" aria-live="polite">
          {{ i18n.t('translations.policySaved') }}
        </div>
      }

      <div class="form-column" [attr.aria-busy]="store.loading()">
        @if (store.loading() && !store.settings()) {
          <div class="skeleton field-skeleton"></div>
          <div class="skeleton field-skeleton"></div>
        } @else if (store.settings()) {
          <form id="locale-policy-form" class="policy-form" (submit)="save($event)" novalidate>
            <label class="field">
              <span class="field-label">{{ i18n.t('translations.defaultLocale') }}</span>
              <mat-select
                panelClass="crm-select-panel"
                class="crm-select"
                [aria-label]="i18n.t('translations.defaultLocale')"
                [formField]="policyForm.defaultLocale"
              >
                @for (locale of supported(); track locale) {
                  <mat-option [value]="locale">{{ i18n.languageName(locale) }}</mat-option>
                }
              </mat-select>
            </label>

            <fieldset class="field">
              <legend class="field-label">{{ i18n.t('translations.supportedLocales') }}</legend>
              <div class="locale-options">
                @for (locale of i18n.supportedLocales; track locale) {
                  <label class="check">
                    <input
                      type="checkbox"
                      [checked]="supported().includes(locale)"
                      [disabled]="!canWrite()"
                      (change)="toggleLocale(locale, $event)"
                    />
                    <span>{{ i18n.languageName(locale) }}</span>
                  </label>
                }
              </div>
              <small class="hint">{{ i18n.t('translations.supportedLocalesHint') }}</small>
            </fieldset>

            @if (workspace.active(); as active) {
              <label class="field">
                <span class="field-label">{{ i18n.t('settings.workspace.timezone') }}</span>
                <input class="readonly-input" readonly [value]="active.timezone" />
              </label>
            }

            <div class="preview">
              <small>{{ i18n.t('settings.section.language.preview') }}</small>
              <strong class="tabular">{{ preview() }}</strong>
            </div>

            @if (!canWrite()) {
              <p class="hint">{{ i18n.t('translations.policyPermission') }}</p>
            }
          </form>
        }
      </div>

      <div class="personal">
        <h3 class="l-section-title">{{ i18n.t('settings.section.language.personal') }}</h3>
        <app-personal-preferences />
      </div>
    </section>
  `,
  styles: `
    :host {
      display: block;
    }
    .settings-section {
      display: flex;
      flex-direction: column;
      gap: var(--space-5);
    }
    .form-column,
    .policy-form {
      display: flex;
      max-width: 30rem;
      flex-direction: column;
      gap: var(--space-4);
    }
    .field {
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
      margin: 0;
      padding: 0;
      border: 0;
    }
    .field-label {
      padding: 0;
      font-size: 0.875rem;
      font-weight: 500;
      line-height: 1.25rem;
    }
    .readonly-input {
      height: var(--size-control-md);
      padding-inline: var(--space-3);
      border: 1px solid var(--color-border-default);
      border-radius: var(--radius-control);
      color: var(--color-text-secondary);
      background: var(--color-bg-sunken);
      font-size: 0.875rem;
    }
    .locale-options {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2) var(--space-6);
    }
    .check {
      display: inline-flex;
      align-items: center;
      gap: var(--space-2);
      min-height: var(--size-control-sm);
      font-size: 0.875rem;
    }
    .check input {
      width: 1rem;
      height: 1rem;
      margin: 0;
      accent-color: var(--color-action-primary);
    }
    .hint {
      margin: 0;
      color: var(--color-text-secondary);
      font-size: 0.75rem;
      line-height: 1rem;
    }
    .preview {
      display: flex;
      flex-direction: column;
      gap: var(--space-1);
      padding: var(--space-4);
      border-radius: var(--radius-control);
      background: var(--color-bg-sunken);
    }
    .preview small {
      color: var(--color-text-secondary);
      font-size: 0.75rem;
      line-height: 1rem;
    }
    .preview strong {
      font-size: 0.875rem;
      font-weight: 500;
      line-height: 1.25rem;
    }
    .banner {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-4);
      padding: var(--space-3) var(--space-4);
      border-radius: var(--radius-control);
      color: var(--color-text-primary);
      background: var(--color-bg-sunken);
      font-size: 0.875rem;
    }
    .banner.critical {
      color: var(--color-text-on-critical);
      background: var(--color-status-critical);
    }
    .banner.critical button {
      color: inherit !important;
    }
    .field-skeleton {
      height: 4.5rem;
    }
    .personal {
      display: flex;
      flex-direction: column;
      margin-block-start: var(--space-4);
    }
    .personal .l-section-title {
      margin: 0;
      font-size: 1rem;
      font-weight: 600;
      line-height: 1.5rem;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsPage implements OnInit {
  readonly store = inject(LocalizationSettingsStore);
  readonly i18n = inject(I18nService);
  readonly permissions = inject(Permissions);
  readonly workspace = inject(WorkspaceStore);
  readonly supported = signal<readonly SupportedLocale[]>([]);
  readonly validationError = signal<string | null>(null);
  readonly policyModel = signal<{ defaultLocale: SupportedLocale }>({
    defaultLocale: this.i18n.supportedLocales[0],
  });
  readonly policyForm = form(this.policyModel, (schema) => {
    required(schema.defaultLocale);
    disabled(schema.defaultLocale, { when: () => !this.canWrite() });
  });
  readonly preview = computed(() => {
    const locale = this.i18n.locale();
    const amount = new Intl.NumberFormat(locale).format(previewAmount);
    const moment = this.i18n.date(new Date().toISOString(), {
      dateStyle: 'long',
      timeStyle: 'short',
      timeZone: this.workspace.active()?.timezone,
    });
    return `${amount}, ${moment}`;
  });

  private readonly auth = inject(AuthStore);

  ngOnInit(): void {
    void this.load();
  }

  canWrite(): boolean {
    return this.permissions.allows('settings.write');
  }

  async load(): Promise<void> {
    const settings = await this.store.load();
    if (!settings) return;
    const supported = settings.supportedLocales
      .map((locale) => this.i18n.supportedLocale(locale))
      .filter((locale): locale is SupportedLocale => locale !== null);
    const defaultLocale = this.i18n.supportedLocale(settings.defaultLocale);
    this.supported.set(supported);
    this.policyModel.set({ defaultLocale: defaultLocale ?? supported[0] ?? 'en' });
    this.validationError.set(null);
  }

  toggleLocale(locale: SupportedLocale, event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    this.supported.update((current) =>
      checked
        ? [...new Set([...current, locale])]
        : current.filter((candidate) => candidate !== locale),
    );
    if (!this.supported().includes(this.policyModel().defaultLocale) && this.supported()[0]) {
      this.policyModel.set({ defaultLocale: this.supported()[0] });
    }
  }

  async save(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    this.validationError.set(null);
    const supported = this.supported();
    const defaultLocale = this.policyModel().defaultLocale;
    if (supported.length === 0) {
      this.validationError.set(this.i18n.t('translations.atLeastOneLocale'));
      return;
    }
    if (!supported.includes(defaultLocale)) {
      this.validationError.set(this.i18n.t('translations.defaultMustBeSupported'));
      return;
    }
    const updated = await this.store.save(defaultLocale, supported);
    if (!updated) return;
    const workspaceId = this.workspace.id();
    await this.auth.refreshSession();
    if (workspaceId) await this.workspace.select(workspaceId);
  }
}

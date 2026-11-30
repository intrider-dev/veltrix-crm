import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import type { SupportedLocale } from '@veltrix-crm/product-config';

import { AuthStore } from '../../core/auth/auth.store';
import type { AppMessageKey } from '../../core/i18n/app-message-key';
import { I18nService } from '../../core/i18n/i18n.service';
import {
  AppearanceStore,
  type DensityPreference,
  type ThemePreference,
} from '../../core/preferences/appearance.store';
import { IconComponent } from '../../shared/icon/icon.component';

/** Personal language, theme and density. Every choice applies at once. */
@Component({
  selector: 'app-personal-preferences',
  imports: [IconComponent],
  template: `
    @if (message()) {
      <p class="message" [class.error]="messageError()" role="status" aria-live="polite">
        {{ message() }}
      </p>
    }
    <div class="row">
      <div class="label">
        <strong id="pref-language">{{ i18n.t('settings.language.label') }}</strong>
        <small>{{ i18n.t('settings.language.description') }}</small>
      </div>
      <div class="c-segment" role="group" aria-labelledby="pref-language">
        @for (locale of i18n.supportedLocales; track locale) {
          <button
            type="button"
            [class.selected]="i18n.locale() === locale"
            [attr.aria-pressed]="i18n.locale() === locale"
            [disabled]="saving()"
            (click)="setLocale(locale)"
          >
            {{ i18n.languageName(locale) }}
          </button>
        }
      </div>
    </div>
    <div class="row">
      <div class="label">
        <strong id="pref-theme">{{ i18n.t('settings.appearance.theme') }}</strong>
      </div>
      <div class="c-segment" role="group" aria-labelledby="pref-theme">
        @for (theme of themes; track theme.value) {
          <button
            type="button"
            [class.selected]="appearance.theme() === theme.value"
            [attr.aria-pressed]="appearance.theme() === theme.value"
            (click)="appearance.setTheme(theme.value)"
          >
            <app-icon [name]="theme.icon" />{{ i18n.t(theme.key) }}
          </button>
        }
      </div>
    </div>
    <div class="row">
      <div class="label">
        <strong id="pref-density">{{ i18n.t('settings.appearance.density') }}</strong>
        <small>{{ i18n.t('settings.appearance.densityDescription') }}</small>
      </div>
      <div class="c-segment" role="group" aria-labelledby="pref-density">
        @for (density of densities; track density.value) {
          <button
            type="button"
            [class.selected]="appearance.density() === density.value"
            [attr.aria-pressed]="appearance.density() === density.value"
            (click)="appearance.setDensity(density.value)"
          >
            {{ i18n.t(density.key) }}
          </button>
        }
      </div>
    </div>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
    }
    .row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-4);
      padding-block: var(--space-3);
      border-block-end: 1px solid var(--color-border-subtle);
    }
    .label {
      display: flex;
      min-width: 0;
      flex-direction: column;
      gap: var(--space-0-5);
    }
    strong {
      font-size: 0.875rem;
      font-weight: 500;
      line-height: 1.25rem;
    }
    small {
      color: var(--color-text-secondary);
      font-size: 0.75rem;
      line-height: 1rem;
    }
    .c-segment {
      flex: 0 0 auto;
    }
    .c-segment app-icon {
      width: var(--size-icon-sm);
      height: var(--size-icon-sm);
    }
    .c-segment button:disabled {
      cursor: progress;
    }
    .message {
      margin: 0 0 var(--space-2);
      color: var(--color-text-secondary);
      font-size: 0.875rem;
      line-height: 1.25rem;
    }
    .message.error {
      color: var(--color-text-critical);
    }
    @media (max-width: 600px) {
      .row {
        align-items: stretch;
        flex-direction: column;
        gap: var(--space-2);
      }
      .c-segment {
        align-self: flex-start;
        max-width: 100%;
        overflow-x: auto;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PersonalPreferencesComponent {
  readonly i18n = inject(I18nService);
  readonly appearance = inject(AppearanceStore);
  private readonly auth = inject(AuthStore);
  readonly saving = signal(false);
  readonly message = signal<string | null>(null);
  readonly messageError = signal(false);
  readonly themes: readonly {
    value: ThemePreference;
    key: AppMessageKey;
    icon: 'sun' | 'moon' | 'sliders';
  }[] = [
    { value: 'light', key: 'settings.appearance.light', icon: 'sun' },
    { value: 'dark', key: 'settings.appearance.dark', icon: 'moon' },
    { value: 'system', key: 'settings.appearance.system', icon: 'sliders' },
  ];
  readonly densities: readonly { value: DensityPreference; key: AppMessageKey }[] = [
    { value: 'comfortable', key: 'settings.appearance.comfortable' },
    { value: 'compact', key: 'settings.appearance.compact' },
  ];

  async setLocale(locale: SupportedLocale): Promise<void> {
    if (this.i18n.locale() === locale) return;
    this.saving.set(true);
    this.message.set(null);
    try {
      await this.auth.updateLocale(locale);
      this.messageError.set(false);
      this.message.set(this.i18n.t('settings.language.saved'));
    } catch (error) {
      this.messageError.set(true);
      this.message.set(this.i18n.problem(error instanceof Error ? error.message : 'network'));
    } finally {
      this.saving.set(false);
    }
  }
}

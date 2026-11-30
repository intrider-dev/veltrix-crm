import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { MatMenuModule } from '@angular/material/menu';
import { productConfig, type SupportedLocale } from '@veltrix-crm/product-config';

import { I18nService } from '../../core/i18n/i18n.service';
import { IconComponent } from '../../shared/icon/icon.component';

/**
 * Full-page frame for signed-out and onboarding screens: logo and language
 * switch on top, a single 400 px column centred in the remaining height.
 */
@Component({
  selector: 'app-auth-shell',
  imports: [IconComponent, MatMenuModule],
  template: `
    <main id="main-content" class="auth-frame" tabindex="-1">
      <header class="auth-top">
        <span class="auth-logo">
          <img [src]="product.logoPath" alt="" width="28" height="28" />
          <span class="t-heading-lg">{{ brandName }}</span>
        </span>
        <button
          type="button"
          class="c-button c-button-ghost c-button-sm locale-trigger"
          [matMenuTriggerFor]="localeMenu"
          [attr.aria-label]="
            i18n.t('auth.language', { language: i18n.languageName(i18n.locale()) })
          "
        >
          <app-icon name="language" />
          <span>{{ i18n.languageName(i18n.locale()) }}</span>
          <app-icon name="chevronDown" class="chevron" />
        </button>
        <mat-menu #localeMenu="matMenu" xPosition="before">
          @for (locale of i18n.supportedLocales; track locale) {
            <button
              mat-menu-item
              type="button"
              role="menuitemradio"
              [attr.aria-checked]="i18n.locale() === locale"
              (click)="changeLocale(locale)"
            >
              <span>{{ i18n.languageName(locale) }}</span>
              @if (i18n.locale() === locale) {
                <app-icon name="check" class="locale-check" />
              }
            </button>
          }
        </mat-menu>
      </header>

      <div class="auth-body">
        <section class="auth-column" aria-labelledby="auth-title">
          <header class="auth-heading">
            @if (eyebrow()) {
              <p class="t-caption-strong eyebrow">{{ eyebrow() }}</p>
            }
            <h1 id="auth-title" class="t-heading-xl">{{ title() }}</h1>
            @if (subtitle()) {
              <p class="t-body-md subtitle">{{ subtitle() }}</p>
            }
          </header>
          <ng-content />
        </section>
      </div>
    </main>
  `,
  styleUrl: './auth-shell.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AuthShellComponent {
  readonly title = input.required<string>();
  readonly subtitle = input<string>('');
  readonly eyebrow = input<string>('');
  readonly i18n = inject(I18nService);
  readonly product = productConfig;
  readonly brandName = productConfig.shortName.replace(/CRM$/, '');

  async changeLocale(locale: SupportedLocale): Promise<void> {
    await this.i18n.setLocale(locale);
  }
}

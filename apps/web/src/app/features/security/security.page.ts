import type { OnInit } from '@angular/core';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import { I18nService } from '../../core/i18n/i18n.service';
import { ErrorPanelComponent } from '../../shared/state/error-panel.component';
import { SettingsSectionHeaderComponent } from '../settings/settings-section-header.component';
import { ChangePasswordPanel } from './change-password.panel';
import { MFAPanel } from './mfa.panel';
import { SecurityStore } from './security.store';
import { SessionsPanel } from './sessions.panel';

@Component({
  selector: 'app-security-page',
  imports: [
    ChangePasswordPanel,
    ErrorPanelComponent,
    MFAPanel,
    SessionsPanel,
    SettingsSectionHeaderComponent,
  ],
  providers: [SecurityStore],
  template: `
    <section class="security-page" aria-labelledby="settings-section-title">
      <app-settings-section-header
        [heading]="i18n.t('settings.section.security.title')"
        [description]="i18n.t('settings.section.security.description')"
      />

      @if (store.loadError()) {
        <app-error-panel [error]="store.loadError()" (retry)="store.load()" />
      }

      @if (store.loading()) {
        <div class="loading-block" aria-busy="true">
          <span class="skeleton"></span>
          <span class="skeleton short"></span>
        </div>
      } @else if (store.status()) {
        <app-mfa-panel />
      }

      <app-change-password-panel />

      <app-sessions-panel />
    </section>
  `,
  styles: `
    :host {
      display: block;
    }
    .security-page {
      display: flex;
      flex-direction: column;
      gap: var(--space-8);
    }
    .security-page > app-settings-section-header {
      margin-block-end: calc(var(--space-3) * -1);
    }
    .loading-block {
      display: grid;
      gap: var(--space-3);
    }
    .loading-block .skeleton {
      width: min(22rem, 75%);
      height: 1.25rem;
    }
    .loading-block .short {
      width: min(14rem, 50%);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SecurityPage implements OnInit {
  readonly i18n = inject(I18nService);
  readonly store = inject(SecurityStore);

  ngOnInit(): void {
    void this.store.load();
  }
}

import type { OnInit } from '@angular/core';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';

import { AuthStore } from '../../core/auth/auth.store';
import { I18nService } from '../../core/i18n/i18n.service';
import { WorkspaceStore } from '../../core/workspace/workspace.store';
import { SecurityStore } from '../security/security.store';
import { PersonalPreferencesComponent } from './personal-preferences.component';

/** The signed-in user's profile: account details, security summary and interface. */
@Component({
  selector: 'app-profile-page',
  imports: [PersonalPreferencesComponent, RouterLink],
  providers: [SecurityStore],
  template: `
    <div class="l-page">
      <header class="l-page-header">
        <div class="l-page-text">
          <h1>{{ user()?.displayName }}</h1>
          @if (workspace.active(); as active) {
            <p>
              {{
                i18n.t('settings.profile.description', {
                  role: roleName(),
                  workspace: active.name,
                })
              }}
            </p>
          }
        </div>
      </header>

      <div class="profile-grid">
        <div class="column">
          <section aria-labelledby="profile-personal">
            <h2 class="l-section-title" id="profile-personal">
              {{ i18n.t('settings.profile.personal') }}
            </h2>
            <div class="identity">
              <span class="c-avatar c-avatar-lg" aria-hidden="true">{{ initials() }}</span>
              <small>{{ i18n.t('settings.profile.readonlyHint') }}</small>
            </div>
            <div class="field-grid">
              <label class="field">
                <span>{{ i18n.t('settings.profile.name') }}</span>
                <input readonly [value]="user()?.displayName ?? ''" />
              </label>
              <label class="field">
                <span>{{ i18n.t('settings.profile.email') }}</span>
                <input readonly type="email" [value]="user()?.email ?? ''" />
              </label>
              <label class="field">
                <span>{{ i18n.t('settings.profile.workspace') }}</span>
                <input readonly [value]="workspace.active()?.name ?? ''" />
              </label>
              <label class="field">
                <span>{{ i18n.t('settings.profile.role') }}</span>
                <input readonly [value]="roleName()" />
              </label>
            </div>
          </section>

          <section aria-labelledby="profile-security">
            <h2 class="l-section-title" id="profile-security">
              {{ i18n.t('settings.profile.security') }}
            </h2>
            <dl class="security-rows">
              <div>
                <dt>{{ i18n.t('settings.profile.password') }}</dt>
                <dd>{{ i18n.t('settings.profile.passwordValue') }}</dd>
                <dd>
                  <a class="c-button c-button-ghost c-button-sm" routerLink="/settings/security">{{
                    i18n.t('settings.profile.change')
                  }}</a>
                </dd>
              </div>
              <div>
                <dt>{{ i18n.t('settings.profile.mfa') }}</dt>
                <dd [attr.aria-busy]="security.loading()">
                  @if (security.status(); as status) {
                    {{
                      i18n.t(status.enabled ? 'settings.profile.mfaOn' : 'settings.profile.mfaOff')
                    }}
                  } @else if (security.loading()) {
                    <span class="skeleton line"></span>
                  }
                </dd>
                <dd>
                  <a class="c-button c-button-ghost c-button-sm" routerLink="/settings/security">{{
                    i18n.t('settings.profile.configure')
                  }}</a>
                </dd>
              </div>
              <div>
                <dt>{{ i18n.t('settings.profile.sessions') }}</dt>
                <dd>{{ i18n.t('settings.profile.sessionsValue') }}</dd>
                <dd>
                  <a class="c-button c-button-ghost c-button-sm" routerLink="/settings/security">{{
                    i18n.t('settings.profile.manage')
                  }}</a>
                </dd>
              </div>
            </dl>
          </section>
        </div>

        <section class="column" aria-labelledby="profile-interface">
          <h2 class="l-section-title" id="profile-interface">
            {{ i18n.t('settings.profile.interface') }}
          </h2>
          <app-personal-preferences />
        </section>
      </div>
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
    .l-page {
      gap: var(--space-6);
    }
    .profile-grid {
      display: grid;
      grid-template-columns: minmax(0, 2fr) minmax(0, 1fr);
      align-items: start;
      gap: var(--space-4);
    }
    .column {
      display: flex;
      min-width: 0;
      flex-direction: column;
      gap: var(--space-8);
    }
    section {
      display: flex;
      flex-direction: column;
    }
    .l-section-title {
      display: block;
      margin: 0 0 var(--space-4);
      font-size: 1rem;
      font-weight: 600;
      line-height: 1.5rem;
    }
    .identity {
      display: flex;
      align-items: center;
      gap: var(--space-4);
      margin-block-end: var(--space-4);
    }
    .identity small {
      color: var(--color-text-secondary);
      font-size: 0.75rem;
      line-height: 1rem;
    }
    .field-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: var(--space-4);
    }
    .field {
      display: flex;
      min-width: 0;
      flex-direction: column;
      gap: var(--space-2);
      font-size: 0.875rem;
      font-weight: 500;
      line-height: 1.25rem;
    }
    .field input {
      height: var(--size-control-md);
      min-width: 0;
      padding-inline: var(--space-3);
      border: 1px solid var(--color-border-default);
      border-radius: var(--radius-control);
      color: var(--color-text-primary);
      background: var(--color-bg-surface);
      font-size: 0.875rem;
      font-weight: 400;
    }
    .security-rows {
      margin: 0;
    }
    .security-rows > div {
      display: grid;
      grid-template-columns: 12rem minmax(0, 1fr) auto;
      align-items: center;
      gap: var(--space-4);
      min-height: 4rem;
      border-block-end: 1px solid var(--color-border-subtle);
    }
    dt {
      color: var(--color-text-secondary);
      font-size: 0.875rem;
    }
    dd {
      margin: 0;
      font-size: 0.875rem;
    }
    .skeleton.line {
      display: block;
      width: 8rem;
      height: 1rem;
    }
    @media (max-width: 1024px) {
      .profile-grid {
        grid-template-columns: minmax(0, 1fr);
        gap: var(--space-8);
      }
    }
    @media (max-width: 600px) {
      .field-grid {
        grid-template-columns: minmax(0, 1fr);
      }
      .security-rows > div {
        grid-template-columns: minmax(0, 1fr) auto;
        padding-block: var(--space-3);
      }
      .security-rows dd:nth-of-type(1) {
        grid-column: 1;
        grid-row: 2;
        color: var(--color-text-secondary);
      }
      .security-rows dd:nth-of-type(2) {
        grid-column: 2;
        grid-row: 1 / span 2;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProfilePage implements OnInit {
  readonly i18n = inject(I18nService);
  readonly workspace = inject(WorkspaceStore);
  readonly security = inject(SecurityStore);
  private readonly auth = inject(AuthStore);
  readonly user = this.auth.user;
  readonly initials = computed(() =>
    (this.user()?.displayName ?? '')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part.charAt(0).toLocaleUpperCase())
      .join(''),
  );
  readonly roleName = computed(() => {
    const active = this.workspace.active();
    if (!active) return '';
    const systemKey = `members.role.${active.role}` as const;
    const translated = this.i18n.t(systemKey);
    return translated === systemKey ? active.roleName : translated;
  });

  ngOnInit(): void {
    void this.security.load();
  }
}

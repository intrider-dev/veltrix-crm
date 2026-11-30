import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';

import { ApiClient } from '../../core/api/api-client.service';
import { AuthStore } from '../../core/auth/auth.store';
import { I18nService } from '../../core/i18n/i18n.service';
import { IconComponent } from '../../shared/icon/icon.component';
import { AuthShellComponent } from '../auth/auth-shell.component';
import { identityErrorMessage } from '../auth/identity-error';

@Component({
  selector: 'app-invitation-accept-page',
  imports: [AuthShellComponent, IconComponent],
  template: `
    <app-auth-shell
      [title]="i18n.t('identity.invitation.title')"
      [subtitle]="i18n.t('identity.invitation.subtitle')"
    >
      <div class="flow">
        @if (!token()) {
          <p class="banner critical t-body-md" role="alert">
            <app-icon name="alert" /><span>{{ i18n.t('identity.invitation.missing') }}</span>
          </p>
          <button class="c-button wide" type="button" (click)="goToDashboard()">
            {{ i18n.t('common.nav.dashboard') }}
          </button>
        } @else if (accepted()) {
          <p class="banner positive t-body-md" role="status" aria-live="polite">
            <app-icon name="checkCircle" />
            <span>{{ i18n.t('identity.invitation.success') }}</span>
          </p>
          <button class="c-button c-button-primary wide" type="button" (click)="goToDashboard()">
            {{ i18n.t('identity.action.continueToWorkspace') }}
          </button>
        } @else {
          @if (userEmail(); as email) {
            <div class="field">
              <label class="t-label-md" for="invitation-email">{{
                i18n.t('identity.invitation.email')
              }}</label>
              <div class="control readonly">
                <input
                  id="invitation-email"
                  type="email"
                  readonly
                  aria-describedby="invitation-email-hint"
                  [value]="email"
                />
              </div>
              <p class="hint t-caption-md" id="invitation-email-hint">
                {{ i18n.t('identity.invitation.emailHint') }}
              </p>
            </div>
          }
          @if (error()) {
            <p class="banner critical t-body-md" role="alert">
              <app-icon name="alert" /><span>{{ error() }}</span>
            </p>
          }
          <button
            class="c-button c-button-primary wide"
            type="button"
            [disabled]="pending()"
            [attr.aria-busy]="pending()"
            (click)="accept()"
          >
            {{ i18n.t(pending() ? 'identity.invitation.accepting' : 'identity.invitation.accept') }}
          </button>
          <button
            class="text-link t-body-md"
            type="button"
            [disabled]="pending()"
            (click)="goToDashboard()"
          >
            {{ i18n.t('common.action.cancel') }}
          </button>
        }
      </div>
    </app-auth-shell>
  `,
  styleUrl: '../auth/auth-flow.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InvitationAcceptPage {
  readonly i18n = inject(I18nService);
  readonly token = signal(inject(ActivatedRoute).snapshot.queryParamMap.get('token')?.trim() ?? '');
  readonly pending = signal(false);
  readonly accepted = signal(false);
  readonly error = signal<string | null>(null);

  private readonly api = inject(ApiClient);
  private readonly auth = inject(AuthStore);
  private readonly router = inject(Router);
  /** The invitation is bound to an address; show which account will accept it. */
  readonly userEmail = computed(() => this.auth.user()?.email ?? null);

  async accept(): Promise<void> {
    if (!this.token() || this.pending()) return;
    this.pending.set(true);
    this.error.set(null);
    try {
      await this.api.acceptInvitation({ token: this.token() });
      const authenticated = await this.auth.refreshSession();
      if (!authenticated) {
        const returnUrl = `/invitations/accept?token=${encodeURIComponent(this.token())}`;
        await this.router.navigate(['/login'], {
          queryParams: { returnUrl },
        });
        return;
      }
      this.accepted.set(true);
    } catch (error) {
      this.error.set(identityErrorMessage(this.i18n, error));
    } finally {
      this.pending.set(false);
    }
  }

  async goToDashboard(): Promise<void> {
    await this.router.navigateByUrl('/dashboard');
  }
}

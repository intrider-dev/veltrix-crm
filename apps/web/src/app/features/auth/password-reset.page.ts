import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  signal,
} from '@angular/core';
import { FormField, email, form, minLength, required } from '@angular/forms/signals';
import { ActivatedRoute, RouterLink } from '@angular/router';

import { ApiClient } from '../../core/api/api-client.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { IconComponent } from '../../shared/icon/icon.component';
import { AuthShellComponent } from './auth-shell.component';
import { focusFirstInvalid } from './focus-invalid';
import { identityErrorMessage } from './identity-error';

/** Seconds before another reset email can be requested from the same screen. */
const RESEND_COOLDOWN_SECONDS = 60;

@Component({
  selector: 'app-password-reset-page',
  imports: [AuthShellComponent, FormField, IconComponent, RouterLink],
  template: `
    <app-auth-shell [title]="title()" [subtitle]="subtitle()">
      @if (complete() && token()) {
        <div class="flow">
          <p class="banner positive t-body-md" role="status" aria-live="polite">
            <app-icon name="checkCircle" />
            <span>{{ i18n.t('identity.reset.confirmSuccess') }}</span>
          </p>
          <a class="c-button c-button-primary wide" routerLink="/login">
            {{ i18n.t('identity.action.continueToLogin') }}
          </a>
        </div>
      } @else if (complete()) {
        <div class="flow">
          <p class="banner t-body-md" role="status">
            <app-icon name="info" />
            <span>{{ i18n.t('identity.reset.noEmail') }}</span>
          </p>
          @if (error()) {
            <p class="banner critical t-body-md" role="alert">
              <app-icon name="alert" /><span>{{ error() }}</span>
            </p>
          }
          <button
            class="c-button wide"
            type="button"
            [disabled]="pending() || cooldown() > 0"
            [attr.aria-busy]="pending()"
            (click)="resend()"
          >
            {{
              cooldown() > 0
                ? i18n.t('identity.reset.resendIn', { time: cooldownLabel() })
                : i18n.t(pending() ? 'identity.reset.sending' : 'identity.reset.resend')
            }}
          </button>
          <p class="flow-footer t-body-md">
            <span>{{ i18n.t('identity.reset.remembered') }}</span>
            <a class="text-link" routerLink="/login">{{ i18n.t('identity.action.signIn') }}</a>
          </p>
        </div>
      } @else if (token()) {
        <form (submit)="confirm($event)" novalidate>
          <div class="field">
            <label class="t-label-md" for="reset-new-password">{{
              i18n.t('identity.field.newPassword')
            }}</label>
            <div class="control" [class.invalid]="newPasswordInvalid()">
              <input
                id="reset-new-password"
                type="password"
                autocomplete="new-password"
                aria-describedby="reset-new-password-hint"
                [attr.aria-invalid]="newPasswordInvalid()"
                [formField]="confirmationForm.newPassword"
              />
            </div>
            <p
              class="t-caption-md"
              id="reset-new-password-hint"
              [class.hint]="!newPasswordInvalid()"
              [class.field-error]="newPasswordInvalid()"
            >
              {{ i18n.t('identity.validation.passwordLength') }}
            </p>
          </div>
          <div class="field">
            <label class="t-label-md" for="reset-confirm-password">{{
              i18n.t('identity.field.confirmPassword')
            }}</label>
            <div class="control" [class.invalid]="confirmInvalid()">
              <input
                id="reset-confirm-password"
                type="password"
                autocomplete="new-password"
                [attr.aria-invalid]="confirmInvalid()"
                [attr.aria-describedby]="confirmInvalid() ? 'reset-confirm-error' : null"
                [formField]="confirmationForm.confirmPassword"
              />
            </div>
            @if (confirmInvalid()) {
              <p class="field-error t-caption-md" id="reset-confirm-error">
                {{
                  i18n.t(
                    passwordMismatch()
                      ? 'identity.validation.passwordMismatch'
                      : 'auth.validation.required'
                  )
                }}
              </p>
            }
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
            {{ i18n.t(pending() ? 'web.form.saving' : 'identity.reset.confirmSubmit') }}
          </button>
        </form>
      } @else {
        <form (submit)="request($event)" novalidate>
          <div class="field">
            <label class="t-label-md" for="reset-email">{{ i18n.t('auth.login.email') }}</label>
            <div class="control" [class.invalid]="emailInvalid()">
              <input
                id="reset-email"
                type="email"
                inputmode="email"
                autocomplete="email"
                spellcheck="false"
                [attr.aria-invalid]="emailInvalid()"
                [attr.aria-describedby]="emailInvalid() ? 'reset-email-error' : null"
                [formField]="requestForm.email"
              />
            </div>
            @if (emailInvalid()) {
              <p class="field-error t-caption-md" id="reset-email-error">
                {{ i18n.t('auth.validation.email') }}
              </p>
            }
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
            {{ i18n.t(pending() ? 'identity.reset.sending' : 'identity.reset.requestSubmit') }}
          </button>
          <p class="flow-footer t-body-md">
            <span>{{ i18n.t('identity.reset.remembered') }}</span>
            <a class="text-link" routerLink="/login">{{ i18n.t('identity.action.signIn') }}</a>
          </p>
        </form>
      }
    </app-auth-shell>
  `,
  styleUrl: './auth-flow.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PasswordResetPage {
  readonly i18n = inject(I18nService);
  readonly token = signal(inject(ActivatedRoute).snapshot.queryParamMap.get('token')?.trim() ?? '');
  readonly pending = signal(false);
  readonly complete = signal(false);
  readonly error = signal<string | null>(null);
  readonly cooldown = signal(0);
  readonly requestModel = signal({ email: '' });
  readonly confirmationModel = signal({ newPassword: '', confirmPassword: '' });
  readonly requestForm = form(this.requestModel, (schema) => {
    required(schema.email);
    email(schema.email);
  });
  readonly confirmationForm = form(this.confirmationModel, (schema) => {
    required(schema.newPassword);
    minLength(schema.newPassword, 8);
    required(schema.confirmPassword);
  });
  readonly passwordMismatch = () =>
    this.confirmationForm.confirmPassword().touched() &&
    this.confirmationModel().newPassword !== this.confirmationModel().confirmPassword;

  readonly title = computed(() => {
    if (this.token()) {
      return this.i18n.t('identity.reset.confirmTitle');
    }
    return this.i18n.t(
      this.complete() ? 'identity.reset.sentTitle' : 'identity.reset.requestTitle',
    );
  });
  readonly subtitle = computed(() => {
    if (this.token()) {
      return this.complete() ? '' : this.i18n.t('identity.reset.confirmSubtitle');
    }
    return this.complete()
      ? this.i18n.t('identity.reset.sentSubtitle', { email: this.requestModel().email.trim() })
      : this.i18n.t('identity.reset.requestSubtitle');
  });
  readonly cooldownLabel = computed(() => {
    const seconds = this.cooldown();
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  });
  readonly emailInvalid = computed(
    () => this.requestForm.email().touched() && this.requestForm.email().invalid(),
  );
  readonly newPasswordInvalid = computed(
    () =>
      this.confirmationForm.newPassword().touched() &&
      this.confirmationForm.newPassword().invalid(),
  );
  readonly confirmInvalid = computed(
    () =>
      this.confirmationForm.confirmPassword().touched() &&
      (this.confirmationForm.confirmPassword().invalid() || this.passwordMismatch()),
  );

  private readonly api = inject(ApiClient);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private cooldownTimer: ReturnType<typeof setInterval> | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stopCooldown());
  }

  async request(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    this.error.set(null);
    this.requestForm().markAsTouched();
    if (this.requestForm().invalid()) {
      focusFirstInvalid(this.host, this.injector);
      return;
    }
    if (await this.sendResetEmail()) this.complete.set(true);
  }

  async resend(): Promise<void> {
    if (this.pending() || this.cooldown() > 0) return;
    this.error.set(null);
    await this.sendResetEmail();
  }

  async confirm(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    this.error.set(null);
    this.confirmationForm().markAsTouched();
    const value = this.confirmationModel();
    if (this.confirmationForm().invalid() || value.newPassword !== value.confirmPassword) {
      focusFirstInvalid(this.host, this.injector);
      return;
    }
    this.pending.set(true);
    try {
      await this.api.confirmPasswordReset({ token: this.token(), newPassword: value.newPassword });
      this.complete.set(true);
    } catch (error) {
      this.error.set(identityErrorMessage(this.i18n, error));
    } finally {
      this.pending.set(false);
    }
  }

  private async sendResetEmail(): Promise<boolean> {
    this.pending.set(true);
    try {
      await this.api.requestPasswordReset({ email: this.requestModel().email.trim() });
      this.startCooldown();
      return true;
    } catch (error) {
      this.error.set(identityErrorMessage(this.i18n, error));
      return false;
    } finally {
      this.pending.set(false);
    }
  }

  private startCooldown(): void {
    this.stopCooldown();
    this.cooldown.set(RESEND_COOLDOWN_SECONDS);
    this.cooldownTimer = setInterval(() => {
      const next = this.cooldown() - 1;
      this.cooldown.set(Math.max(0, next));
      if (next <= 0) this.stopCooldown();
    }, 1000);
  }

  private stopCooldown(): void {
    if (this.cooldownTimer !== null) clearInterval(this.cooldownTimer);
    this.cooldownTimer = null;
  }
}

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  signal,
} from '@angular/core';
import { FormField, email, form, required } from '@angular/forms/signals';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import { ApiError } from '../../core/api/api-error';
import { safeLocalReturnUrl } from '../../core/auth/auth.guard';
import { AuthStore } from '../../core/auth/auth.store';
import { I18nService } from '../../core/i18n/i18n.service';
import { IconComponent } from '../../shared/icon/icon.component';
import { AuthShellComponent } from './auth-shell.component';
import { focusFirstInvalid } from './focus-invalid';

@Component({
  selector: 'app-login-page',
  imports: [AuthShellComponent, FormField, IconComponent, RouterLink],
  template: `
    <app-auth-shell
      [title]="i18n.t(mfaChallenge() ? 'auth.mfa.title' : 'auth.login.title')"
      [subtitle]="mfaChallenge() ? i18n.t('auth.mfa.subtitle') : ''"
    >
      @if (mfaChallenge()) {
        <form (submit)="verifyMFA($event)" novalidate>
          <div class="field">
            <label class="t-label-md" for="login-mfa-code">{{ i18n.t('auth.mfa.code') }}</label>
            <div class="control" [class.invalid]="mfaInvalid()">
              <input
                id="login-mfa-code"
                autocomplete="one-time-code"
                inputmode="numeric"
                aria-describedby="login-mfa-hint login-mfa-error"
                [attr.aria-invalid]="mfaInvalid()"
                [formField]="mfaForm.code"
              />
            </div>
            <p class="hint t-caption-md" id="login-mfa-hint">
              {{ i18n.t('auth.mfa.recoveryHint') }}
            </p>
            @if (mfaInvalid()) {
              <p class="field-error t-caption-md" id="login-mfa-error">
                {{ i18n.t('auth.validation.required') }}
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
            [disabled]="auth.pending()"
            [attr.aria-busy]="auth.pending()"
          >
            {{ i18n.t(auth.pending() ? 'web.login.progress' : 'auth.mfa.submit') }}
          </button>
          <button class="c-button wide" type="button" (click)="backToPassword()">
            {{ i18n.t('auth.login.back') }}
          </button>
        </form>
      } @else {
        <form (submit)="submit($event)" novalidate>
          <div class="field">
            <label class="t-label-md" for="login-email">{{ i18n.t('auth.login.email') }}</label>
            <div class="control" [class.invalid]="emailInvalid()">
              <input
                id="login-email"
                type="email"
                autocomplete="username"
                inputmode="email"
                spellcheck="false"
                [attr.aria-invalid]="emailInvalid()"
                [attr.aria-describedby]="emailInvalid() ? 'login-email-error' : null"
                [formField]="loginForm.email"
              />
            </div>
            @if (emailInvalid()) {
              <p class="field-error t-caption-md" id="login-email-error">
                {{ i18n.t('auth.validation.email') }}
              </p>
            }
          </div>

          <div class="field">
            <label class="t-label-md" for="login-password">{{
              i18n.t('auth.login.password')
            }}</label>
            <div class="control" [class.invalid]="passwordInvalid()">
              <input
                id="login-password"
                autocomplete="current-password"
                [type]="passwordVisible() ? 'text' : 'password'"
                [attr.aria-invalid]="passwordInvalid()"
                [attr.aria-describedby]="passwordInvalid() ? 'login-password-error' : null"
                [formField]="loginForm.password"
              />
              <button
                type="button"
                class="trailing-button"
                (click)="passwordVisible.set(!passwordVisible())"
                [attr.aria-label]="i18n.t('auth.login.showPassword')"
                [attr.aria-pressed]="passwordVisible()"
              >
                <app-icon [name]="passwordVisible() ? 'eyeOff' : 'eye'" />
              </button>
            </div>
            @if (passwordInvalid()) {
              <p class="field-error t-caption-md" id="login-password-error">
                {{ i18n.t('auth.validation.required') }}
              </p>
            }
          </div>

          <a class="text-link t-body-md" routerLink="/password-reset">{{
            i18n.t('auth.login.forgot')
          }}</a>

          @if (error()) {
            <p class="banner critical t-body-md" role="alert">
              <app-icon name="alert" /><span>{{ error() }}</span>
            </p>
          }

          <button
            class="c-button c-button-primary wide"
            type="submit"
            [disabled]="auth.pending()"
            [attr.aria-busy]="auth.pending()"
          >
            {{ i18n.t(auth.pending() ? 'web.login.progress' : 'auth.login.submit') }}
          </button>
          <p class="flow-footer t-body-md">
            <span>{{ i18n.t('auth.login.noAccount') }}</span>
            <a class="text-link" routerLink="/register">{{ i18n.t('auth.login.createAccount') }}</a>
          </p>
        </form>
      }
    </app-auth-shell>
  `,
  styleUrl: './auth-flow.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoginPage {
  readonly auth = inject(AuthStore);
  readonly i18n = inject(I18nService);
  readonly passwordVisible = signal(false);
  private readonly problem = signal<{ readonly code: string; readonly requestId: string } | null>(
    null,
  );
  readonly error = computed(() => {
    const problem = this.problem();
    return problem ? this.i18n.problem(problem.code, problem.requestId) : null;
  });
  readonly mfaChallenge = signal<string | null>(null);
  readonly model = signal({ email: '', password: '' });
  readonly mfaModel = signal({ code: '' });
  readonly loginForm = form(this.model, (schema) => {
    required(schema.email);
    email(schema.email);
    required(schema.password);
  });
  readonly mfaForm = form(this.mfaModel, (schema) => required(schema.code));
  readonly emailInvalid = computed(
    () => this.loginForm.email().touched() && this.loginForm.email().invalid(),
  );
  readonly passwordInvalid = computed(
    () => this.loginForm.password().touched() && this.loginForm.password().invalid(),
  );
  readonly mfaInvalid = computed(
    () => this.mfaForm.code().touched() && this.mfaForm.code().invalid(),
  );

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);

  private readonly router = inject(Router);
  private readonly returnUrl = safeLocalReturnUrl(
    inject(ActivatedRoute).snapshot.queryParamMap.get('returnUrl'),
  );

  async submit(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    this.problem.set(null);
    if (this.loginForm().invalid()) {
      this.loginForm.email().markAsTouched();
      this.loginForm.password().markAsTouched();
      focusFirstInvalid(this.host, this.injector);
      return;
    }
    try {
      const value = this.model();
      const challenge = await this.auth.login(value.email.trim(), value.password);
      if (challenge) {
        this.mfaChallenge.set(challenge.challengeToken);
        return;
      }
      await this.router.navigateByUrl(this.returnUrl);
    } catch (error) {
      const apiError = error instanceof ApiError ? error : null;
      this.problem.set({
        code: apiError?.problem?.code ?? 'network',
        requestId: apiError?.problem?.requestId ?? '',
      });
    }
  }

  async verifyMFA(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    this.problem.set(null);
    const challengeToken = this.mfaChallenge();
    if (!challengeToken || this.mfaForm().invalid()) {
      this.mfaForm.code().markAsTouched();
      focusFirstInvalid(this.host, this.injector);
      return;
    }
    try {
      await this.auth.verifyMFA(challengeToken, this.mfaModel().code.trim());
      await this.router.navigateByUrl(this.returnUrl);
    } catch (error) {
      const apiError = error instanceof ApiError ? error : null;
      this.problem.set({
        code: apiError?.problem?.code ?? 'network',
        requestId: apiError?.problem?.requestId ?? '',
      });
    }
  }

  backToPassword(): void {
    this.mfaChallenge.set(null);
    this.mfaModel.set({ code: '' });
    this.problem.set(null);
  }
}

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  signal,
} from '@angular/core';
import { FormField, email, form, minLength, required } from '@angular/forms/signals';
import { RouterLink } from '@angular/router';
import type { SupportedLocale } from '@veltrix-crm/product-config';

import { ApiClient } from '../../core/api/api-client.service';
import { ApiError } from '../../core/api/api-error';
import type { DevelopmentRegistrationRequest, RegisteredUser } from '../../core/api/api.types';
import { I18nService } from '../../core/i18n/i18n.service';
import { IconComponent } from '../../shared/icon/icon.component';
import { AuthShellComponent } from './auth-shell.component';
import { focusFirstInvalid } from './focus-invalid';
import { identityErrorMessage } from './identity-error';

@Component({
  selector: 'app-registration-page',
  imports: [AuthShellComponent, FormField, IconComponent, RouterLink],
  template: `
    <app-auth-shell
      [title]="i18n.t('identity.registration.title')"
      [subtitle]="registered() ? '' : i18n.t('identity.registration.subtitle')"
    >
      @if (registered(); as user) {
        <div class="flow">
          <p class="banner positive t-body-md" role="status" aria-live="polite">
            <app-icon name="checkCircle" />
            <span>{{ i18n.t('identity.registration.success', { email: user.email }) }}</span>
          </p>
          <a class="c-button c-button-primary wide" routerLink="/login">
            {{ i18n.t('identity.action.continueToLogin') }}
          </a>
        </div>
      } @else {
        <form (submit)="submit($event)" novalidate>
          <div class="field">
            <label class="t-label-md" for="register-name">{{
              i18n.t('identity.registration.displayName')
            }}</label>
            <div class="control" [class.invalid]="nameInvalid()">
              <input
                id="register-name"
                autocomplete="name"
                [attr.aria-invalid]="nameInvalid()"
                [attr.aria-describedby]="nameInvalid() ? 'register-name-error' : null"
                [formField]="registrationForm.displayName"
              />
            </div>
            @if (nameInvalid()) {
              <p class="field-error t-caption-md" id="register-name-error">
                {{ i18n.t('auth.validation.required') }}
              </p>
            }
          </div>

          <div class="field">
            <label class="t-label-md" for="register-email">{{ i18n.t('auth.login.email') }}</label>
            <div class="control" [class.invalid]="emailInvalid()">
              <input
                id="register-email"
                type="email"
                autocomplete="email"
                inputmode="email"
                spellcheck="false"
                [attr.aria-invalid]="emailInvalid()"
                [attr.aria-describedby]="emailInvalid() ? 'register-email-error' : null"
                [formField]="registrationForm.email"
                (input)="duplicateEmailError.set(false)"
              />
            </div>
            @if (emailInvalid()) {
              <p class="field-error t-caption-md" id="register-email-error" role="alert">
                {{ emailServerError() ?? i18n.t('auth.validation.email') }}
              </p>
            }
          </div>

          <div class="field">
            <label class="t-label-md" for="register-password">{{
              i18n.t('auth.login.password')
            }}</label>
            <div class="control" [class.invalid]="passwordInvalid()">
              <input
                id="register-password"
                type="password"
                autocomplete="new-password"
                aria-describedby="register-password-hint"
                [attr.aria-invalid]="passwordInvalid()"
                [formField]="registrationForm.password"
              />
            </div>
            <p
              class="t-caption-md"
              id="register-password-hint"
              [class.hint]="!passwordInvalid()"
              [class.field-error]="passwordInvalid()"
            >
              {{ i18n.t('identity.validation.passwordLength') }}
            </p>
          </div>

          <div class="field">
            <label class="t-label-md" for="register-confirm">{{
              i18n.t('identity.field.confirmPassword')
            }}</label>
            <div class="control" [class.invalid]="confirmInvalid()">
              <input
                id="register-confirm"
                type="password"
                autocomplete="new-password"
                [attr.aria-invalid]="confirmInvalid()"
                [attr.aria-describedby]="confirmInvalid() ? 'register-confirm-error' : null"
                [formField]="registrationForm.confirmPassword"
              />
            </div>
            @if (confirmInvalid()) {
              <p class="field-error t-caption-md" id="register-confirm-error">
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
            {{
              i18n.t(pending() ? 'identity.action.creatingAccount' : 'identity.registration.submit')
            }}
          </button>
          <p class="flow-footer t-body-md">
            <span>{{ i18n.t('identity.registration.haveAccount') }}</span>
            <a class="text-link" routerLink="/login">{{ i18n.t('identity.action.signIn') }}</a>
          </p>
        </form>
      }
    </app-auth-shell>
  `,
  styleUrl: './auth-flow.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RegistrationPage {
  readonly i18n = inject(I18nService);
  readonly pending = signal(false);
  private readonly submissionError = signal<unknown>(null);
  readonly error = computed(() => {
    const error = this.submissionError();
    return error ? identityErrorMessage(this.i18n, error) : null;
  });
  readonly duplicateEmailError = signal(false);
  readonly emailServerError = computed(() =>
    this.duplicateEmailError() ? this.i18n.t('identity.validation.emailAlreadyUsed') : null,
  );
  readonly registered = signal<RegisteredUser | null>(null);
  readonly model = signal<{
    email: string;
    displayName: string;
    password: string;
    confirmPassword: string;
    locale: SupportedLocale;
  }>({
    email: '',
    displayName: '',
    password: '',
    confirmPassword: '',
    locale: this.i18n.locale(),
  });
  readonly registrationForm = form(this.model, (schema) => {
    required(schema.email);
    email(schema.email);
    required(schema.displayName);
    required(schema.password);
    minLength(schema.password, 8);
    required(schema.confirmPassword);
  });
  readonly passwordMismatch = () =>
    this.registrationForm.confirmPassword().touched() &&
    this.model().password !== this.model().confirmPassword;

  readonly nameInvalid = computed(
    () =>
      this.registrationForm.displayName().touched() &&
      this.registrationForm.displayName().invalid(),
  );
  readonly emailInvalid = computed(
    () =>
      this.emailServerError() !== null ||
      (this.registrationForm.email().touched() && this.registrationForm.email().invalid()),
  );
  readonly passwordInvalid = computed(
    () => this.registrationForm.password().touched() && this.registrationForm.password().invalid(),
  );
  readonly confirmInvalid = computed(
    () =>
      this.registrationForm.confirmPassword().touched() &&
      (this.registrationForm.confirmPassword().invalid() || this.passwordMismatch()),
  );

  private readonly api = inject(ApiClient);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);

  async submit(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    this.submissionError.set(null);
    this.duplicateEmailError.set(false);
    this.model.update((value) => ({
      ...value,
      email: value.email.trim(),
      displayName: value.displayName.trim(),
    }));
    this.registrationForm.email().markAsTouched();
    this.registrationForm.displayName().markAsTouched();
    this.registrationForm.password().markAsTouched();
    this.registrationForm.confirmPassword().markAsTouched();
    if (
      this.registrationForm().invalid() ||
      this.model().password !== this.model().confirmPassword
    ) {
      focusFirstInvalid(this.host, this.injector);
      return;
    }
    this.pending.set(true);
    try {
      const value = this.model();
      const body: DevelopmentRegistrationRequest = {
        email: value.email.trim(),
        displayName: value.displayName.trim(),
        password: value.password,
        locale: this.i18n.locale(),
      };
      this.registered.set(await this.api.registerDevelopmentUser(body));
    } catch (error) {
      const emailError = this.registrationEmailError(error);
      if (emailError) {
        this.duplicateEmailError.set(true);
        focusFirstInvalid(this.host, this.injector);
      } else this.submissionError.set(error);
    } finally {
      this.pending.set(false);
    }
  }

  private registrationEmailError(error: unknown): boolean {
    if (!(error instanceof ApiError)) return false;
    const field = error.problem?.fieldErrors?.find(({ pointer }) => pointer === '/email');
    return field?.code === 'validation.email.alreadyUsed';
  }
}

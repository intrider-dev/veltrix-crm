import { CdkTrapFocus } from '@angular/cdk/a11y';
import type { ElementRef, OnInit } from '@angular/core';
import {
  ChangeDetectionStrategy,
  Component,
  HostListener,
  Injector,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import {
  FormField,
  email,
  form,
  readonly as readonlyField,
  required,
  validate,
} from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { Router, RouterLink } from '@angular/router';

import type { UpdateContact } from '../../core/api/api.types';
import { Permissions } from '../../core/auth/permissions';
import type { AppMessageKey } from '../../core/i18n/app-message-key';
import { I18nService } from '../../core/i18n/i18n.service';
import { focusAfterNextRender } from '../../shared/a11y/focus-after-render';
import { AttachmentPanelComponent } from '../../shared/attachments/attachment-panel.component';
import { PhoneInputComponent } from '../../shared/forms/phone-input.component';
import { IconComponent } from '../../shared/icon/icon.component';
import { ErrorPanelComponent } from '../../shared/state/error-panel.component';
import { relativeDay, shortDate } from './client-format';
import { ContactDetailsStore } from './contact-details.store';
import { MemberDirectory } from './member-directory';
import { RecordActivityFeedComponent, type ActivityDraft } from './record-activity-feed.component';

type ContactTab = 'feed' | 'files' | 'duplicates';

@Component({
  selector: 'app-contact-details-page',
  imports: [
    AttachmentPanelComponent,
    CdkTrapFocus,
    ErrorPanelComponent,
    FormField,
    IconComponent,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatMenuModule,
    PhoneInputComponent,
    RecordActivityFeedComponent,
    RouterLink,
  ],
  providers: [ContactDetailsStore],
  template: `
    <div class="record-page">
      <div class="record-top">
        <a
          class="c-button c-button-ghost c-button-sm"
          routerLink="/contacts"
          [attr.aria-label]="i18n.t('web.contact.back')"
          ><app-icon name="back" />{{ i18n.t('contacts.contacts.title') }}</a
        >
        @if (store.contact(); as contact) {
          <div class="record-actions">
            @if (contact.email) {
              <a class="c-button" [href]="'mailto:' + contact.email">{{
                i18n.t('contacts.details.write')
              }}</a>
            }
            @if (contact.phone) {
              <a class="c-button c-button-primary" [href]="'tel:' + contact.phone">{{
                i18n.t('contacts.details.call')
              }}</a>
            }
            <button
              #moreButton
              type="button"
              class="c-button icon-only"
              [matMenuTriggerFor]="moreMenu"
              [attr.aria-label]="i18n.t('contacts.details.more')"
            >
              <app-icon name="ellipsis" />
            </button>
            <mat-menu #moreMenu="matMenu" xPosition="before">
              @if (permissions.allows('records.update')) {
                <button mat-menu-item type="button" (click)="openEdit()">
                  <app-icon name="edit" />{{ i18n.t('common.action.edit') }}
                </button>
              }
              <button mat-menu-item type="button" (click)="showDuplicates()">
                <app-icon name="copy" />{{ i18n.t('contacts.duplicates.find') }}
              </button>
              @if (permissions.allows('records.delete')) {
                <button mat-menu-item type="button" (click)="deleteConfirm.set(true)">
                  <app-icon name="trash" />{{ i18n.t('contacts.trash.moveAction') }}
                </button>
              }
            </mat-menu>
          </div>
        }
      </div>

      @if (store.error()) {
        <app-error-panel class="record-error" [error]="store.error()" (retry)="load()" />
      }
      @if (store.loading() && !store.contact()) {
        <div class="record-skeleton" [attr.aria-busy]="true">
          <div class="skeleton"></div>
          <div class="skeleton"></div>
        </div>
      } @else if (store.contact(); as contact) {
        <header class="record-title">
          <h1>{{ contact.displayName }}</h1>
          @if (contact.companyName && contact.companyId) {
            <p>
              <a [routerLink]="['/companies', contact.companyId]">{{ contact.companyName }}</a>
            </p>
          } @else if (contact.companyName) {
            <p>{{ contact.companyName }}</p>
          }
        </header>

        @if (deleteConfirm()) {
          <section class="record-notice critical" role="alert">
            <span>{{ i18n.t('contacts.trash.moveConfirm', { name: contact.displayName }) }}</span>
            <div>
              <button type="button" class="c-button" (click)="deleteConfirm.set(false)">
                {{ i18n.t('common.action.cancel') }}
              </button>
              <button
                type="button"
                class="c-button c-button-danger"
                [disabled]="store.deleting()"
                (click)="deleteContact()"
              >
                {{ i18n.t('contacts.trash.confirmMove') }}
              </button>
            </div>
          </section>
        }
        @if (deleteError()) {
          <section class="record-notice critical" role="alert">{{ deleteError() }}</section>
        }
        @if (store.conflict()) {
          <section class="record-notice critical" role="alert">
            <strong>{{ i18n.t('contacts.problem.contact.conflict') }}</strong>
            <button type="button" class="c-button c-button-sm" (click)="load()">
              {{ i18n.t('common.action.retry') }}
            </button>
          </section>
        }

        <section class="record-facts" [attr.aria-label]="i18n.t('contacts.details.facts')">
          <div class="fact">
            <span>{{ i18n.t('contacts.contacts.jobTitle') }}</span>
            <strong>{{ contact.jobTitle || '—' }}</strong>
            @if (contact.source) {
              <small>{{ contact.source }}</small>
            }
          </div>
          <div class="fact">
            <span>{{ i18n.t('contacts.details.lastContact') }}</span>
            @if (contact.lastContactedAt) {
              <strong class="tabular">{{ relative(contact.lastContactedAt) }}</strong>
              <small class="tabular">{{ timeLabel(contact.lastContactedAt) }}</small>
            } @else {
              <strong>{{ i18n.t('contacts.details.never') }}</strong>
            }
          </div>
          <div class="fact">
            <span>{{ i18n.t('contacts.details.nextActivity') }}</span>
            @if (contact.nextActivityAt) {
              <strong class="tabular">{{ dateLabel(contact.nextActivityAt) }}</strong>
              <small class="tabular">{{ timeLabel(contact.nextActivityAt) }}</small>
            } @else {
              <strong>{{ i18n.t('contacts.details.notPlanned') }}</strong>
            }
          </div>
          <div class="fact">
            <span>{{ i18n.t('common.field.owner') }}</span>
            <strong>{{
              members.name(contact.ownerId) ?? i18n.t('contacts.details.noOwner')
            }}</strong>
            <small>{{ i18n.t(statusKey(contact.status)) }}</small>
          </div>
        </section>

        <div class="record-body">
          <div class="record-main">
            <div class="record-tabs" role="tablist" [attr.aria-label]="contact.displayName">
              @for (item of tabs; track item) {
                <button
                  type="button"
                  role="tab"
                  [id]="'contact-tab-' + item"
                  [attr.aria-selected]="tab() === item"
                  [attr.aria-controls]="'contact-panel-' + item"
                  [tabindex]="tab() === item ? 0 : -1"
                  (click)="selectTab(item)"
                  (keydown)="tabKeydown($event)"
                >
                  {{ i18n.t(tabKey(item)) }}
                  @if (item === 'feed' && store.activities().length) {
                    <small>{{ store.activities().length }}</small>
                  } @else if (item === 'duplicates' && store.duplicatesLoaded()) {
                    <small>{{ store.duplicates().length }}</small>
                  }
                </button>
              }
            </div>
            <div
              role="tabpanel"
              [id]="'contact-panel-' + tab()"
              [attr.aria-labelledby]="'contact-tab-' + tab()"
            >
              @switch (tab()) {
                @case ('feed') {
                  <app-record-activity-feed
                    inputId="contact-activity-input"
                    [activities]="store.activities()"
                    [canCreate]="permissions.allows('records.create')"
                    [save]="saveActivity"
                  />
                }
                @case ('files') {
                  <app-attachment-panel entityType="contact" [entityId]="id()" />
                }
                @case ('duplicates') {
                  <section class="duplicates">
                    <header>
                      <p>{{ i18n.t('contacts.duplicates.description') }}</p>
                      <button
                        type="button"
                        class="c-button c-button-sm"
                        [disabled]="store.duplicatesLoading()"
                        (click)="store.loadDuplicates(id())"
                      >
                        {{
                          i18n.t(
                            store.duplicatesLoaded()
                              ? 'contacts.duplicates.refresh'
                              : 'contacts.duplicates.find'
                          )
                        }}
                      </button>
                    </header>
                    @if (store.duplicatesError()) {
                      <p class="drawer-error" role="alert">{{ duplicateErrorMessage() }}</p>
                    }
                    @if (store.duplicatesLoading() && !store.duplicatesLoaded()) {
                      <div class="skeleton duplicates-skeleton"></div>
                    } @else if (store.duplicatesLoaded() && store.duplicates().length === 0) {
                      <p class="muted">{{ i18n.t('contacts.duplicates.empty') }}</p>
                    } @else if (store.duplicates().length > 0) {
                      <ul>
                        @for (candidate of store.duplicates(); track candidate.id) {
                          <li>
                            <div class="c-cell-stack">
                              <a [routerLink]="['/contacts', candidate.id]">{{
                                candidate.displayName
                              }}</a>
                              <span>{{ candidate.email ?? candidate.phone ?? '—' }}</span>
                            </div>
                            <div class="c-cell-stack">
                              <span class="tabular">{{ duplicateScore(candidate.score) }}</span>
                              <span>{{ i18n.t(duplicateReasonKey(candidate.reason)) }}</span>
                            </div>
                            @if (permissions.allows('records.delete')) {
                              @if (mergeConfirmId() === candidate.id) {
                                <div class="merge-confirm" role="alert">
                                  <span>{{ i18n.t('contacts.duplicates.mergeWarning') }}</span>
                                  <button
                                    type="button"
                                    class="c-button c-button-sm"
                                    (click)="mergeConfirmId.set(null)"
                                  >
                                    {{ i18n.t('common.action.cancel') }}
                                  </button>
                                  <button
                                    type="button"
                                    class="c-button c-button-sm c-button-danger"
                                    [disabled]="store.merging() === candidate.id"
                                    (click)="mergeDuplicate(candidate.id)"
                                  >
                                    {{ i18n.t('contacts.duplicates.confirmMerge') }}
                                  </button>
                                </div>
                              } @else {
                                <button
                                  type="button"
                                  class="c-button c-button-sm c-button-ghost"
                                  (click)="mergeConfirmId.set(candidate.id)"
                                >
                                  {{ i18n.t('contacts.duplicates.merge') }}
                                </button>
                              }
                            }
                          </li>
                        }
                      </ul>
                    }
                  </section>
                }
              }
            </div>
          </div>

          <aside class="record-aside">
            <section class="kv-section" aria-labelledby="contact-card-title">
              <header>
                <h2 id="contact-card-title">{{ i18n.t('contacts.details.card') }}</h2>
                @if (permissions.allows('records.update')) {
                  <button
                    #editButton
                    type="button"
                    class="c-button c-button-ghost c-button-sm"
                    (click)="openEdit()"
                  >
                    {{ i18n.t('common.action.edit') }}
                  </button>
                }
              </header>
              <dl>
                <div>
                  <dt>{{ i18n.t('common.field.phone') }}</dt>
                  <dd class="tabular">
                    @if (contact.phone) {
                      <a [href]="'tel:' + contact.phone">{{ contact.phone }}</a>
                    } @else {
                      —
                    }
                  </dd>
                </div>
                <div>
                  <dt>{{ i18n.t('common.field.email') }}</dt>
                  <dd>
                    @if (contact.email) {
                      <a [href]="'mailto:' + contact.email">{{ contact.email }}</a>
                    } @else {
                      —
                    }
                  </dd>
                </div>
                <div>
                  <dt>{{ i18n.t('contacts.contacts.company') }}</dt>
                  <dd>
                    @if (contact.companyName && contact.companyId) {
                      <a [routerLink]="['/companies', contact.companyId]">{{
                        contact.companyName
                      }}</a>
                    } @else {
                      {{ contact.companyName || '—' }}
                    }
                  </dd>
                </div>
                <div>
                  <dt>{{ i18n.t('contacts.contacts.source') }}</dt>
                  <dd>{{ contact.source || '—' }}</dd>
                </div>
                <div>
                  <dt>{{ i18n.t('contacts.contacts.created') }}</dt>
                  <dd class="tabular">{{ dateLabel(contact.createdAt) }}</dd>
                </div>
              </dl>
            </section>
          </aside>
        </div>
      }
    </div>

    @if (editOpen()) {
      <button
        class="entity-drawer-scrim"
        type="button"
        (click)="closeEdit()"
        [attr.aria-label]="i18n.t('common.action.close')"
      ></button>
      <aside
        class="entity-create-drawer"
        role="dialog"
        aria-modal="true"
        cdkTrapFocus
        [cdkTrapFocusAutoCapture]="true"
        aria-labelledby="edit-contact-title"
      >
        <header>
          <h2 id="edit-contact-title">{{ i18n.t('contacts.details.editTitle') }}</h2>
          <button
            mat-icon-button
            type="button"
            (click)="closeEdit()"
            [attr.aria-label]="i18n.t('common.action.close')"
          >
            <app-icon name="close" />
          </button>
        </header>
        <form class="entity-create-form" (submit)="save($event)" novalidate>
          <div class="entity-create-body">
            @if (saveError()) {
              <p class="drawer-error" role="alert">{{ saveError() }}</p>
            }
            <mat-form-field appearance="outline"
              ><mat-label>{{ i18n.t('contacts.contacts.firstName') }}</mat-label
              ><input #firstNameInput matInput [formField]="contactForm.firstName"
            /></mat-form-field>
            <mat-form-field appearance="outline"
              ><mat-label>{{ i18n.t('contacts.contacts.lastName') }}</mat-label
              ><input matInput [formField]="contactForm.lastName"
            /></mat-form-field>
            <mat-form-field appearance="outline"
              ><mat-label>{{ i18n.t('common.field.email') }}</mat-label
              ><input matInput type="email" [formField]="contactForm.email"
            /></mat-form-field>
            <app-phone-input
              [formField]="contactForm.phone"
              [label]="i18n.t('common.field.phone')"
              (validityChange)="phoneValid.set($event)"
            />
            <mat-form-field appearance="outline"
              ><mat-label>{{ i18n.t('contacts.contacts.jobTitle') }}</mat-label
              ><input matInput [formField]="contactForm.jobTitle"
            /></mat-form-field>
            <mat-form-field appearance="outline"
              ><mat-label>{{ i18n.t('contacts.contacts.source') }}</mat-label
              ><input matInput [formField]="contactForm.source"
            /></mat-form-field>
          </div>
          <footer class="entity-create-actions">
            <button mat-button type="button" (click)="closeEdit()">
              {{ i18n.t('common.action.cancel') }}
            </button>
            <button mat-flat-button type="submit" [disabled]="store.saving()">
              {{ i18n.t(store.saving() ? 'web.form.saving' : 'common.action.save') }}
            </button>
          </footer>
        </form>
      </aside>
    }
  `,
  styleUrl: './contact-details.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ContactDetailsPage implements OnInit {
  readonly id = input.required<string>();
  readonly store = inject(ContactDetailsStore);
  readonly i18n = inject(I18nService);
  readonly permissions = inject(Permissions);
  readonly members = inject(MemberDirectory);
  readonly tabs: readonly ContactTab[] = ['feed', 'files', 'duplicates'];
  readonly tab = signal<ContactTab>('feed');
  readonly saveError = signal<string | null>(null);
  readonly editOpen = signal(false);
  readonly deleteConfirm = signal(false);
  readonly deleteError = signal<string | null>(null);
  readonly mergeConfirmId = signal<string | null>(null);
  readonly phoneValid = signal(true);
  readonly contactModel = signal({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    jobTitle: '',
    source: '',
  });
  readonly contactForm = form(this.contactModel, (schema) => {
    required(schema.firstName);
    required(schema.lastName);
    email(schema.email);
    validate(schema.phone, ({ value }) =>
      !value() || this.phoneValid()
        ? undefined
        : { kind: 'phone', message: this.i18n.t('common.validation.phone') },
    );
    readonlyField(schema, { when: () => !this.permissions.allows('records.update') });
  });
  readonly firstNameInput = viewChild<ElementRef<HTMLInputElement>>('firstNameInput');
  readonly editButton = viewChild<ElementRef<HTMLButtonElement>>('editButton');
  readonly moreButton = viewChild<ElementRef<HTMLButtonElement>>('moreButton');
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);

  readonly saveActivity = async (draft: ActivityDraft): Promise<boolean> => {
    try {
      await this.store.addActivity(this.id(), {
        ...draft,
        relatedType: 'contact',
        relatedId: this.id(),
        priority: 'normal',
      });
      return true;
    } catch {
      return false;
    }
  };

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    await this.store.load(this.id());
    this.resetModel();
  }

  openEdit(): void {
    this.resetModel();
    this.saveError.set(null);
    this.editOpen.set(true);
    focusAfterNextRender(this.injector, () => this.firstNameInput()?.nativeElement);
  }

  closeEdit(): void {
    this.editOpen.set(false);
    focusAfterNextRender(
      this.injector,
      () => this.editButton()?.nativeElement ?? this.moreButton()?.nativeElement,
    );
  }

  @HostListener('document:keydown.escape')
  closeOnEscape(): void {
    if (this.editOpen()) this.closeEdit();
  }

  selectTab(tab: ContactTab): void {
    this.tab.set(tab);
  }

  tabKeydown(event: KeyboardEvent): void {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const index = this.tabs.indexOf(this.tab());
    const next = this.tabs[(index + step + this.tabs.length) % this.tabs.length] ?? 'feed';
    this.tab.set(next);
    focusAfterNextRender(this.injector, () => document.getElementById(`contact-tab-${next}`));
  }

  tabKey(tab: ContactTab): AppMessageKey {
    return tab === 'feed'
      ? 'contacts.details.tabFeed'
      : tab === 'files'
        ? 'files.title'
        : 'contacts.duplicates.title';
  }

  showDuplicates(): void {
    this.tab.set('duplicates');
    if (!this.store.duplicatesLoaded()) void this.store.loadDuplicates(this.id());
  }

  async save(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (!this.permissions.allows('records.update')) return;
    this.saveError.set(null);
    if (this.contactForm().invalid() || (!!this.contactModel().phone && !this.phoneValid())) {
      this.contactForm().markAsTouched();
      return;
    }
    const value = this.contactModel();
    const current = this.store.contact();
    if (!current) return;
    const body: UpdateContact = {
      firstName: value.firstName.trim(),
      lastName: value.lastName.trim(),
      email: value.email.trim() || null,
      phone: value.phone.trim() || null,
      jobTitle: value.jobTitle.trim() || null,
      source: value.source.trim() || null,
      companyId: current.companyId,
      ownerId: current.ownerId,
      status: current.status,
      customFields: current.customFields,
    };
    try {
      await this.store.save(this.id(), body);
      this.closeEdit();
    } catch (error) {
      this.saveError.set(
        this.i18n.problem(error instanceof Error ? error.message : 'versionConflict'),
      );
    }
  }

  async deleteContact(): Promise<void> {
    this.deleteError.set(null);
    try {
      await this.store.deleteContact(this.id());
      await this.router.navigate(['/contacts']);
    } catch (error) {
      this.deleteError.set(
        this.i18n.problem(error instanceof Error ? error.message : 'contact.delete'),
      );
    }
  }

  async mergeDuplicate(candidateId: string): Promise<void> {
    try {
      await this.store.mergeDuplicate(this.id(), candidateId);
      this.mergeConfirmId.set(null);
    } catch {
      // The duplicates tab renders the localized store error.
    }
  }

  relative(value: string): string {
    return relativeDay(this.i18n, value);
  }

  timeLabel(value: string): string {
    return this.i18n.date(value, { hour: '2-digit', minute: '2-digit' });
  }

  dateLabel(value: string): string {
    return shortDate(this.i18n, value);
  }

  statusKey(status: string): AppMessageKey {
    return status === 'active' ? 'common.status.active' : 'common.status.inactive';
  }

  duplicateScore(score: number): string {
    return new Intl.NumberFormat(this.i18n.locale(), {
      style: 'percent',
      maximumFractionDigits: 0,
    }).format(score);
  }

  duplicateReasonKey(reason: string): AppMessageKey {
    switch (reason) {
      case 'email_exact':
        return 'contacts.duplicates.reason.emailExact';
      case 'phone_exact':
        return 'contacts.duplicates.reason.phoneExact';
      default:
        return 'contacts.duplicates.reason.nameSimilar';
    }
  }

  duplicateErrorMessage(): string {
    const error = this.store.duplicatesError();
    return this.i18n.problem(error instanceof Error ? error.message : 'generic');
  }

  private resetModel(): void {
    const contact = this.store.contact();
    if (!contact) return;
    this.contactModel.set({
      firstName: contact.firstName,
      lastName: contact.lastName,
      email: contact.email ?? '',
      phone: contact.phone ?? '',
      jobTitle: contact.jobTitle ?? '',
      source: contact.source ?? '',
    });
  }
}

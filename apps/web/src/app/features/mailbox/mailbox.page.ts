import { CdkTrapFocus } from '@angular/cdk/a11y';
import type { ElementRef, OnInit } from '@angular/core';
import {
  ChangeDetectionStrategy,
  Component,
  HostListener,
  Injector,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';

import type { MailboxAccount, MailboxAccountInput, MailboxMessage } from '../../core/api/api.types';
import { Permissions } from '../../core/auth/permissions';
import { I18nService } from '../../core/i18n/i18n.service';
import { focusAfterNextRender } from '../../shared/a11y/focus-after-render';
import { IconComponent } from '../../shared/icon/icon.component';
import { ErrorPanelComponent } from '../../shared/state/error-panel.component';
import { MailboxStore } from './mailbox.store';

type Drawer = 'account' | 'compose' | null;

@Component({
  selector: 'app-mailbox-page',
  imports: [
    CdkTrapFocus,
    ErrorPanelComponent,
    IconComponent,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
  ],
  providers: [MailboxStore],
  templateUrl: './mailbox.page.html',
  styleUrl: './mailbox.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MailboxPage implements OnInit {
  readonly store = inject(MailboxStore);
  readonly i18n = inject(I18nService);
  readonly permissions = inject(Permissions);
  readonly drawer = signal<Drawer>(null);
  readonly editingAccount = signal<MailboxAccount | null>(null);
  readonly accountModel = signal<MailboxAccountInput>(emptyAccount());
  readonly composeTo = signal('');
  readonly composeCc = signal('');
  readonly composeSubject = signal('');
  readonly composeBody = signal('');
  readonly skeletonRows = [0, 1, 2, 3, 4];
  readonly drawerFirstField = viewChild<ElementRef<HTMLInputElement>>('drawerFirstField');
  private readonly injector = inject(Injector);
  private drawerReturnFocus: HTMLElement | null = null;

  readonly hasAccount = computed(() => this.store.accounts().length > 0);
  readonly inboxUnread = computed(() => {
    const folders = this.store.folders();
    const inbox = folders.find((folder) => folder.specialUse === 'inbox') ?? folders[0];
    return inbox?.unreadCount ?? 0;
  });
  readonly summary = computed(() => {
    if (this.store.loading() && !this.hasAccount()) return this.i18n.t('mailbox.summary.loading');
    if (!this.hasAccount()) return this.i18n.t('mailbox.summary.noAccount');
    const unread = this.inboxUnread();
    if (unread === 0) return this.i18n.t('mailbox.summary.allRead');
    const category = pluralCategory(this.i18n.locale(), unread);
    return this.i18n.t(`mailbox.summary.unread.${category}`, { count: unread });
  });

  ngOnInit(): void {
    void this.store.load();
  }

  @HostListener('document:keydown.escape')
  closeDrawerFromKeyboard(): void {
    if (this.drawer()) this.closeDrawer();
  }

  startAccountCreate(): void {
    this.editingAccount.set(null);
    this.accountModel.set(emptyAccount());
    this.openDrawer('account');
  }

  startAccountEdit(account: MailboxAccount): void {
    this.editingAccount.set(account);
    this.accountModel.set({
      displayName: account.displayName,
      email: account.email,
      username: account.username,
      imapHost: account.imapHost,
      imapPort: account.imapPort,
      imapSecurity: account.imapSecurity,
      smtpHost: account.smtpHost,
      smtpPort: account.smtpPort,
      smtpSecurity: account.smtpSecurity,
      password: '',
      syncEnabled: account.syncEnabled,
    });
    this.openDrawer('account');
  }

  startCompose(): void {
    this.composeTo.set('');
    this.composeCc.set('');
    this.composeSubject.set('');
    this.composeBody.set('');
    this.openDrawer('compose');
  }

  reply(message: MailboxMessage): void {
    const subject = message.subject.trim();
    this.composeTo.set(message.sender.address);
    this.composeCc.set('');
    this.composeSubject.set(/^re:/i.test(subject) ? subject : `Re: ${subject}`.trim());
    this.composeBody.set('');
    this.openDrawer('compose');
  }

  async createTask(message: MailboxMessage): Promise<void> {
    const subject = message.subject.trim() || this.i18n.t('mailbox.noSubject');
    const sender = message.sender.name
      ? `${message.sender.name} <${message.sender.address}>`
      : message.sender.address;
    await this.store.createTask(
      this.i18n.t('mailbox.taskTitle', { subject }),
      this.i18n.t('mailbox.taskBody', { sender }),
    );
  }

  closeDrawer(): void {
    const returnFocus = this.drawerReturnFocus;
    this.drawerReturnFocus = null;
    this.drawer.set(null);
    focusAfterNextRender(this.injector, () => returnFocus);
  }

  setAccountField<K extends keyof MailboxAccountInput>(
    key: K,
    value: MailboxAccountInput[K],
  ): void {
    this.accountModel.update((model) => ({ ...model, [key]: value }));
  }

  accountValid(): boolean {
    const model = this.accountModel();
    return Boolean(
      model.displayName.trim() &&
      model.email.trim() &&
      model.username.trim() &&
      model.imapHost.trim() &&
      model.smtpHost.trim() &&
      (this.editingAccount() || model.password),
    );
  }

  async submitAccount(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (await this.store.saveAccount(this.accountModel(), this.editingAccount())) {
      this.closeDrawer();
    }
  }

  async deleteAccount(account: MailboxAccount): Promise<void> {
    if (!globalThis.confirm(this.i18n.t('mailbox.deleteConfirm', { name: account.displayName })))
      return;
    if (await this.store.deleteAccount(account)) this.closeDrawer();
  }

  composeValid(): boolean {
    return parseAddresses(this.composeTo()).length > 0 && Boolean(this.composeBody().trim());
  }

  async submitMessage(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    const sent = await this.store.send({
      to: parseAddresses(this.composeTo()),
      cc: parseAddresses(this.composeCc()),
      subject: this.composeSubject().trim(),
      plainText: this.composeBody(),
    });
    if (sent) this.closeDrawer();
  }

  isUnread(message: MailboxMessage): boolean {
    return !message.flags.some((flag) => flag.toLowerCase() === '\\seen');
  }

  senderLabel(message: MailboxMessage): string {
    return message.sender.name || message.sender.address;
  }

  recipientsLabel(message: MailboxMessage): string {
    return message.recipients
      .map((recipient) => recipient.name || recipient.address)
      .filter(Boolean)
      .join(', ');
  }

  initials(message: MailboxMessage): string {
    const source = this.senderLabel(message).replace(/[<>"]/g, '').trim();
    const parts = source.split(/[\s@._-]+/).filter(Boolean);
    return parts
      .slice(0, 2)
      .map((part) => part.charAt(0).toLocaleUpperCase())
      .join('');
  }

  /** Short list stamp: time today, "yesterday", otherwise day and month. */
  listTime(value: string): string {
    const days = this.daysAgo(value);
    if (days === 0) return this.i18n.date(value, { hour: 'numeric', minute: '2-digit' });
    if (days === 1) return this.i18n.t('mailbox.yesterday').toLocaleLowerCase();
    return this.i18n.date(value, { day: 'numeric', month: 'short' }).replace(/\.$/, '');
  }

  readingTime(value: string): string {
    const time = this.i18n.date(value, { hour: 'numeric', minute: '2-digit' });
    const days = this.daysAgo(value);
    if (days === 0) return `${this.i18n.t('common.date.today')}, ${time}`;
    if (days === 1) return `${this.i18n.t('mailbox.yesterday')}, ${time}`;
    return this.i18n.date(value, { dateStyle: 'medium', timeStyle: 'short' });
  }

  syncStateKey(state: MailboxAccount['syncState']): `mailbox.state.${MailboxAccount['syncState']}` {
    return `mailbox.state.${state}`;
  }

  textValue(event: Event): string {
    return (event.target as HTMLInputElement | HTMLTextAreaElement).value;
  }

  checkedValue(event: Event): boolean {
    return (event.target as HTMLInputElement).checked;
  }

  private openDrawer(kind: Exclude<Drawer, null>): void {
    const active = globalThis.document?.activeElement;
    this.drawerReturnFocus = active instanceof HTMLElement ? active : null;
    this.drawer.set(kind);
    focusAfterNextRender(this.injector, () => this.drawerFirstField()?.nativeElement);
  }

  private daysAgo(value: string): number {
    const options: Intl.DateTimeFormatOptions = {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    };
    const parts = (date: Date | string): number => {
      const [year, month, day] = new Intl.DateTimeFormat('en-CA', {
        ...options,
        timeZone: this.i18n.currentTimeZone(),
      })
        .format(new Date(date))
        .split('-')
        .map(Number);
      return Date.UTC(year, month - 1, day);
    };
    return Math.round((parts(new Date()) - parts(value)) / 86_400_000);
  }
}

function pluralCategory(locale: string, count: number): 'one' | 'few' | 'many' | 'other' {
  const category = new Intl.PluralRules(locale).select(count);
  return category === 'one' || category === 'few' || category === 'many' ? category : 'other';
}

function emptyAccount(): MailboxAccountInput {
  return {
    displayName: '',
    email: '',
    username: '',
    imapHost: '',
    imapPort: 993,
    imapSecurity: 'tls',
    smtpHost: '',
    smtpPort: 465,
    smtpSecurity: 'tls',
    password: '',
    syncEnabled: true,
  };
}

function parseAddresses(value: string): Array<{ address: string }> {
  return value
    .split(',')
    .map((address) => address.trim())
    .filter(Boolean)
    .map((address) => ({ address }));
}

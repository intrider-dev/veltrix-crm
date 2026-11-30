import type { OnInit } from '@angular/core';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormField, email, form, required } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { MatSelectModule } from '@angular/material/select';

import type {
  WorkspaceMember,
  WorkspaceRole,
  WorkspaceRoleDefinition,
} from '../../core/api/api.types';
import { Permissions } from '../../core/auth/permissions';
import { I18nService } from '../../core/i18n/i18n.service';
import { IconComponent } from '../../shared/icon/icon.component';
import { ErrorPanelComponent } from '../../shared/state/error-panel.component';
import { SettingsDrawerComponent } from '../settings/settings-drawer.component';
import { SettingsSectionHeaderComponent } from '../settings/settings-section-header.component';
import { MembersStore } from './members.store';

type MembersDrawer = 'invite' | 'teams' | null;

@Component({
  selector: 'app-members-page',
  imports: [
    ErrorPanelComponent,
    FormField,
    IconComponent,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatMenuModule,
    MatSelectModule,
    SettingsDrawerComponent,
    SettingsSectionHeaderComponent,
  ],
  providers: [MembersStore],
  template: `
    <section class="settings-section" aria-labelledby="settings-section-title">
      <app-settings-section-header
        [heading]="i18n.t('settings.section.members.title')"
        [description]="i18n.t('settings.section.members.description')"
      >
        @if (permissions.allows('members.read') && permissions.allows('members.write')) {
          <button mat-button type="button" (click)="drawer.set('teams')">
            {{ i18n.t('members.departments') }}
          </button>
          <button mat-stroked-button type="button" (click)="drawer.set('invite')">
            {{ i18n.t('settings.section.members.invite') }}
          </button>
        }
      </app-settings-section-header>

      @if (!permissions.allows('members.read')) {
        <div class="error-panel" role="alert">{{ i18n.t('members.permission') }}</div>
      } @else {
        @if (store.error()) {
          <app-error-panel [error]="store.error()" (retry)="store.load()" />
        }
        @if (store.invitation(); as invitation) {
          <div class="secret-panel" role="status">
            <div>
              <strong>{{ i18n.t('members.invitationReady') }}</strong>
              <p>{{ i18n.t('members.invitationOnce') }}</p>
            </div>
            <code>{{ invitation.token }}</code>
          </div>
        }

        <div
          class="c-table members-table"
          role="table"
          [attr.aria-label]="i18n.t('settings.section.members.title')"
          [attr.aria-busy]="store.loading()"
        >
          <div class="c-table-head" role="row">
            <span role="columnheader">{{ i18n.t('members.member') }}</span>
            <span role="columnheader">{{ i18n.t('members.role') }}</span>
            <span role="columnheader">{{ i18n.t('settings.section.members.language') }}</span>
            <span role="columnheader">{{ i18n.t('settings.section.members.status') }}</span>
            <span role="columnheader"
              ><span class="visually-hidden">{{ i18n.t('settings.table.actions') }}</span></span
            >
          </div>
          @if (store.loading()) {
            @for (row of [1, 2, 3]; track row) {
              <div class="c-table-row" role="row" aria-hidden="true">
                <span class="skeleton line"></span>
              </div>
            }
          } @else {
            @for (member of store.members(); track member.id) {
              <div class="c-table-row" role="row">
                <span class="c-cell-stack" role="cell">
                  <span>{{ member.displayName }}</span>
                  <span>{{ member.email }}</span>
                </span>
                <span role="cell" class="ellipsis">{{ roleName(member) }}</span>
                <span role="cell" class="text-secondary">{{
                  i18n.languageName(member.localeOverride || member.preferredLocale || 'en')
                }}</span>
                <span role="cell">
                  @if (member.status === 'active') {
                    <span class="text-secondary">{{ i18n.t('common.status.active') }}</span>
                  } @else {
                    <span class="c-badge"
                      ><app-icon name="lock" />{{
                        i18n.t('settings.section.members.disabled')
                      }}</span
                    >
                  }
                </span>
                <span role="cell" class="c-cell-end">
                  @if (permissions.allows('members.write') && member.role !== 'owner') {
                    <button
                      mat-icon-button
                      type="button"
                      class="row-menu"
                      [matMenuTriggerFor]="memberMenu"
                      [attr.aria-label]="
                        i18n.t('settings.table.actionsFor', { name: member.displayName })
                      "
                    >
                      <app-icon name="ellipsis" />
                    </button>
                    <mat-menu #memberMenu="matMenu" xPosition="before">
                      <button mat-menu-item type="button" [matMenuTriggerFor]="roleMenu">
                        {{ i18n.t('settings.section.members.changeRole') }}
                      </button>
                      <button mat-menu-item type="button" (click)="store.toggleStatus(member)">
                        {{
                          i18n.t(member.status === 'active' ? 'members.disable' : 'members.enable')
                        }}
                      </button>
                    </mat-menu>
                    <mat-menu #roleMenu="matMenu">
                      @if (permissions.allows('roles.write')) {
                        @for (role of assignableRoles(); track role.id) {
                          <button
                            mat-menu-item
                            type="button"
                            role="menuitemradio"
                            [attr.aria-checked]="member.roleId === role.id"
                            (click)="assignRole(member, role.id)"
                          >
                            {{ roleLabel(role) }}
                            @if (member.roleId === role.id) {
                              <app-icon name="check" />
                            }
                          </button>
                        }
                      } @else {
                        @for (role of roles; track role) {
                          <button
                            mat-menu-item
                            type="button"
                            role="menuitemradio"
                            [attr.aria-checked]="member.role === role"
                            (click)="changeRole(member, role)"
                          >
                            {{ i18n.t(roleKey(role)) }}
                            @if (member.role === role) {
                              <app-icon name="check" />
                            }
                          </button>
                        }
                      }
                    </mat-menu>
                  }
                </span>
              </div>
            } @empty {
              <div class="empty-state">{{ i18n.t('members.empty') }}</div>
            }
          }
        </div>
      }
    </section>

    @if (drawer() === 'invite') {
      <app-settings-drawer
        [heading]="i18n.t('members.invite')"
        titleId="invite-drawer-title"
        (closed)="drawer.set(null)"
      >
        <form class="entity-create-form" (submit)="invite($event)" novalidate>
          <div class="entity-create-body">
            <mat-form-field appearance="outline">
              <mat-label>{{ i18n.t('common.field.email') }}</mat-label>
              <input matInput inputmode="email" [formField]="inviteForm.email" />
            </mat-form-field>
            <label class="native-field">
              <span>{{ i18n.t('members.role') }}</span>
              <mat-select
                panelClass="crm-select-panel"
                [aria-label]="i18n.t('members.role')"
                [formField]="inviteForm.role"
              >
                @for (role of invitableRoles; track role) {
                  <mat-option [value]="role">{{ i18n.t(roleKey(role)) }}</mat-option>
                }
              </mat-select>
            </label>
          </div>
          <div class="entity-create-actions">
            <button mat-button type="button" (click)="drawer.set(null)">
              {{ i18n.t('common.action.cancel') }}
            </button>
            <button
              mat-flat-button
              type="submit"
              [disabled]="store.saving()"
              [attr.aria-busy]="store.saving()"
            >
              {{ i18n.t('members.sendInvite') }}
            </button>
          </div>
        </form>
      </app-settings-drawer>
    }

    @if (drawer() === 'teams') {
      <app-settings-drawer
        [heading]="i18n.t('members.departments')"
        titleId="teams-drawer-title"
        (closed)="drawer.set(null)"
      >
        <div class="entity-create-form">
          <div class="entity-create-body drawer-stack">
            <form class="drawer-group" (submit)="createDepartment($event)" novalidate>
              <h3>{{ i18n.t('members.createDepartment') }}</h3>
              <mat-form-field appearance="outline">
                <mat-label>{{ i18n.t('members.departmentName') }}</mat-label>
                <input matInput [formField]="departmentForm.name" />
              </mat-form-field>
              <button mat-stroked-button type="submit" [disabled]="store.saving()">
                {{ i18n.t('members.createDepartment') }}
              </button>
            </form>
            @if (store.departments().length && store.members().length) {
              <div class="drawer-group">
                <h3>{{ i18n.t('members.addToDepartment') }}</h3>
                <label class="native-field">
                  <span>{{ i18n.t('members.department') }}</span>
                  <mat-select
                    panelClass="crm-select-panel"
                    [aria-label]="i18n.t('members.department')"
                    [value]="departmentId()"
                    (selectionChange)="departmentId.set($event.value)"
                  >
                    @for (department of store.departments(); track department.id) {
                      <mat-option [value]="department.id">{{ department.name }}</mat-option>
                    }
                  </mat-select>
                </label>
                <label class="native-field">
                  <span>{{ i18n.t('members.member') }}</span>
                  <mat-select
                    panelClass="crm-select-panel"
                    [aria-label]="i18n.t('members.member')"
                    [value]="membershipId()"
                    (selectionChange)="membershipId.set($event.value)"
                  >
                    @for (member of store.members(); track member.id) {
                      <mat-option [value]="member.id">{{ member.displayName }}</mat-option>
                    }
                  </mat-select>
                </label>
                <button
                  mat-stroked-button
                  type="button"
                  [disabled]="store.saving()"
                  (click)="addToDepartment()"
                >
                  {{ i18n.t('common.action.add') }}
                </button>
              </div>
            }
            @if (store.departments().length) {
              <ul class="department-list" [attr.aria-label]="i18n.t('members.departments')">
                @for (department of store.departments(); track department.id) {
                  <li>{{ department.name }}</li>
                }
              </ul>
            }
          </div>
        </div>
      </app-settings-drawer>
    }
  `,
  styles: `
    :host {
      display: block;
    }
    .settings-section {
      display: flex;
      flex-direction: column;
      gap: var(--space-5);
    }
    .members-table {
      --table-columns: minmax(0, 1fr) 10rem 8.75rem 7.5rem 2rem;
    }
    .members-table .c-table-row {
      min-height: 3.9375rem;
    }
    .ellipsis {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .row-menu {
      width: var(--size-control-md);
      height: var(--size-control-md);
      margin-block: calc((var(--size-control-sm) - var(--size-control-md)) / 2);
    }
    .skeleton.line {
      height: 1.25rem;
      grid-column: 1 / -1;
    }
    .secret-panel {
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
      padding: var(--space-4);
      border-radius: var(--radius-control);
      background: var(--color-bg-sunken);
    }
    .secret-panel p {
      margin: var(--space-1) 0 0;
      color: var(--color-text-secondary);
      font-size: 0.875rem;
    }
    .secret-panel code {
      overflow-wrap: anywhere;
      user-select: all;
    }
    .drawer-stack {
      gap: var(--space-6);
    }
    .drawer-group {
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
    }
    .drawer-group h3 {
      margin: 0 0 var(--space-1);
      font-size: 1rem;
      font-weight: 600;
      line-height: 1.5rem;
    }
    .drawer-group > button {
      align-self: flex-start;
    }
    .department-list {
      margin: 0;
      padding: 0;
      list-style: none;
      border-block-start: 1px solid var(--color-border-strong);
    }
    .department-list li {
      padding: var(--space-3) 0;
      border-block-end: 1px solid var(--color-border-subtle);
      font-size: 0.875rem;
    }
    .mat-mdc-menu-item app-icon {
      width: var(--size-icon-sm);
      height: var(--size-icon-sm);
      margin-inline-start: var(--space-2);
    }
    @media (max-width: 760px) {
      .members-table {
        --table-columns: minmax(0, 1fr) 7rem 2rem;
      }
      .members-table [role='columnheader']:nth-child(3),
      .members-table [role='columnheader']:nth-child(4),
      .members-table .c-table-row > [role='cell']:nth-child(3),
      .members-table .c-table-row > [role='cell']:nth-child(4) {
        display: none;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MembersPage implements OnInit {
  readonly store = inject(MembersStore);
  readonly i18n = inject(I18nService);
  readonly permissions = inject(Permissions);
  readonly roles: readonly WorkspaceRole[] = ['owner', 'admin', 'manager', 'sales', 'viewer'];
  readonly invitableRoles: readonly WorkspaceRole[] = ['admin', 'manager', 'sales', 'viewer'];
  readonly drawer = signal<MembersDrawer>(null);
  readonly inviteModel = signal<{ email: string; role: WorkspaceRole }>({
    email: '',
    role: 'sales',
  });
  readonly inviteForm = form(this.inviteModel, (schema) => {
    required(schema.email);
    email(schema.email);
  });
  readonly departmentModel = signal({ name: '' });
  readonly departmentForm = form(this.departmentModel, (schema) => required(schema.name));
  readonly departmentId = signal('');
  readonly membershipId = signal('');
  ngOnInit(): void {
    if (this.permissions.allows('members.read'))
      void this.store.load().then(() => {
        this.departmentId.set(this.store.departments()[0]?.id ?? '');
        this.membershipId.set(this.store.members()[0]?.id ?? '');
      });
  }
  roleKey(role: WorkspaceRole): `members.role.${WorkspaceRole}` {
    return `members.role.${role}`;
  }
  roleName(member: WorkspaceMember): string {
    const role = this.store.roles().find((item) => item.id === member.roleId);
    if (role) return this.roleLabel(role);
    return member.roleName || this.i18n.t(this.roleKey(member.role));
  }
  changeRole(member: WorkspaceMember, role: WorkspaceRole): void {
    void this.store.changeRole(member, role);
  }
  assignableRoles(): readonly WorkspaceRoleDefinition[] {
    return this.store.roles().filter((role) => role.baseRole !== 'owner');
  }
  roleLabel(role: WorkspaceRoleDefinition): string {
    return role.system ? this.i18n.t(this.roleKey(role.baseRole)) : role.name;
  }
  assignRole(member: WorkspaceMember, roleId: string): void {
    const role = this.store.roles().find((item) => item.id === roleId);
    if (role) void this.store.assignRole(member, role);
  }
  async invite(event: Event): Promise<void> {
    event.preventDefault();
    if (this.inviteForm().invalid()) return;
    const value = this.inviteModel();
    try {
      await this.store.invite(value.email.trim(), value.role);
    } catch {
      return;
    }
    this.inviteModel.set({ email: '', role: 'sales' });
    this.drawer.set(null);
  }
  async createDepartment(event: Event): Promise<void> {
    event.preventDefault();
    if (this.departmentForm().invalid()) return;
    try {
      await this.store.createDepartment(this.departmentModel().name.trim());
    } catch {
      return;
    }
    this.departmentModel.set({ name: '' });
    this.departmentId.set(this.store.departments().at(-1)?.id ?? '');
  }
  async addToDepartment(): Promise<void> {
    if (this.departmentId() && this.membershipId())
      await this.store
        .addDepartmentMember(this.departmentId(), this.membershipId())
        .catch(() => undefined);
  }
}

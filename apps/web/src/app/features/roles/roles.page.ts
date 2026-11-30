import type { OnInit } from '@angular/core';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormField, form, required } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { MatSelectModule } from '@angular/material/select';

import type {
  AssignableWorkspaceRole,
  Permission,
  WorkspaceRole,
  WorkspaceRoleDefinition,
  WorkspaceRoleInput,
} from '../../core/api/api.types';
import { Permissions } from '../../core/auth/permissions';
import type { AppMessageKey } from '../../core/i18n/app-message-key';
import { I18nService } from '../../core/i18n/i18n.service';
import { IconComponent } from '../../shared/icon/icon.component';
import { ErrorPanelComponent } from '../../shared/state/error-panel.component';
import { SettingsDrawerComponent } from '../settings/settings-drawer.component';
import { SettingsSectionHeaderComponent } from '../settings/settings-section-header.component';
import { RolesStore } from './roles.store';

interface RoleEditorModel {
  readonly name: string;
  readonly baseRole: AssignableWorkspaceRole;
  readonly permissions: readonly Permission[];
}

const roleOrder: readonly WorkspaceRole[] = ['owner', 'admin', 'manager', 'sales', 'viewer'];

const editablePermissions: readonly Permission[] = [
  'records.read',
  'records.create',
  'records.update',
  'records.delete',
  'leads.read',
  'leads.create',
  'leads.update',
  'leads.delete',
  'deals.read',
  'deals.create',
  'deals.update',
  'deals.delete',
  'lead_stages.manage',
  'deal_stages.manage',
  'data.export',
  'reports.read',
  'audit.read',
  'settings.write',
  'members.read',
  'members.write',
];

@Component({
  selector: 'app-roles-page',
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
  providers: [RolesStore],
  template: `
    <section class="settings-section" aria-labelledby="settings-section-title">
      <app-settings-section-header
        [heading]="i18n.t('settings.section.roles.title')"
        [description]="i18n.t('settings.section.roles.description')"
      >
        @if (permissions.allows('roles.write')) {
          <button mat-stroked-button type="button" (click)="startCreate()">
            {{ i18n.t('settings.section.roles.add') }}
          </button>
        }
      </app-settings-section-header>

      @if (store.error()) {
        <app-error-panel [error]="store.error()" (retry)="store.load()" />
      }

      @if (!permissions.allows('roles.write')) {
        <p class="note" role="note">{{ i18n.t('roles.permissionDenied') }}</p>
      }

      <div class="matrix-scroll">
        <div
          class="c-table matrix"
          role="table"
          [attr.aria-label]="i18n.t('settings.section.roles.title')"
          [attr.aria-busy]="store.loading()"
          [style.--table-columns]="matrixColumns()"
        >
          <div class="c-table-head" role="row">
            <span role="columnheader">{{ i18n.t('settings.section.roles.permission') }}</span>
            @for (role of orderedRoles(); track role.id) {
              <span role="columnheader" class="role-head">
                <span class="role-name">{{ roleLabel(role) }}</span>
                @if (!role.system && permissions.allows('roles.write')) {
                  <button
                    mat-icon-button
                    type="button"
                    class="row-menu"
                    [matMenuTriggerFor]="roleMenu"
                    [attr.aria-label]="i18n.t('settings.table.actionsFor', { name: role.name })"
                  >
                    <app-icon name="ellipsis" />
                  </button>
                  <mat-menu #roleMenu="matMenu" xPosition="before">
                    <button mat-menu-item type="button" (click)="startEdit(role)">
                      {{ i18n.t('roles.edit') }}
                    </button>
                    <button mat-menu-item type="button" (click)="store.remove(role)">
                      {{ i18n.t('roles.delete') }}
                    </button>
                  </mat-menu>
                }
              </span>
            }
          </div>
          @if (store.loading()) {
            @for (row of [1, 2, 3]; track row) {
              <div class="c-table-row" role="row" aria-hidden="true">
                <span class="skeleton line"></span>
              </div>
            }
          } @else if (orderedRoles().length) {
            @for (permission of matrixPermissions; track permission) {
              <div class="c-table-row" role="row">
                <span role="rowheader">{{ i18n.t(permissionKey(permission)) }}</span>
                @for (role of orderedRoles(); track role.id) {
                  @let allowed = role.permissions.includes(permission);
                  <span role="cell" class="mark-cell">
                    <span
                      class="mark"
                      [class.on]="allowed"
                      role="img"
                      [attr.aria-label]="
                        i18n.t(
                          allowed
                            ? 'settings.section.roles.allowed'
                            : 'settings.section.roles.denied'
                        )
                      "
                    >
                      @if (allowed) {
                        <app-icon name="check" />
                      }
                    </span>
                  </span>
                }
              </div>
            }
          } @else {
            <div class="empty-state">{{ i18n.t('roles.empty') }}</div>
          }
        </div>
      </div>
    </section>

    @if (editorOpen() && permissions.allows('roles.write')) {
      <app-settings-drawer
        [heading]="i18n.t(editing() ? 'roles.edit' : 'roles.create')"
        titleId="role-editor-title"
        (closed)="closeEditor()"
      >
        <form class="entity-create-form" (submit)="save($event)" novalidate>
          <div class="entity-create-body">
            <mat-form-field appearance="outline">
              <mat-label>{{ i18n.t('roles.name') }}</mat-label>
              <input matInput [formField]="roleForm.name" />
            </mat-form-field>
            <label class="native-field">
              <span>{{ i18n.t('roles.base') }}</span>
              <mat-select
                panelClass="crm-select-panel"
                class="crm-select"
                [aria-label]="i18n.t('roles.base')"
                [value]="model().baseRole"
                (selectionChange)="setBaseRole($event.value)"
              >
                @for (role of baseRoles; track role) {
                  <mat-option [value]="role">{{ i18n.t(systemRoleKey(role)) }}</mat-option>
                }
              </mat-select>
              <small>{{ i18n.t('roles.baseHint') }}</small>
            </label>
            <fieldset class="permission-list">
              <legend>{{ i18n.t('roles.permissions') }}</legend>
              @for (permission of editablePermissions; track permission) {
                <label [class.disabled]="!availableForBase(permission)">
                  <input
                    type="checkbox"
                    [checked]="model().permissions.includes(permission)"
                    [disabled]="!availableForBase(permission)"
                    (change)="togglePermission(permission, $event)"
                  />
                  <span>{{ i18n.t(permissionKey(permission)) }}</span>
                </label>
              }
            </fieldset>
          </div>
          <div class="entity-create-actions">
            <button mat-button type="button" (click)="closeEditor()">
              {{ i18n.t('roles.cancelEdit') }}
            </button>
            <button
              mat-flat-button
              type="submit"
              [disabled]="store.saving() || roleForm().invalid()"
              [attr.aria-busy]="store.saving()"
            >
              {{ i18n.t(editing() ? 'roles.save' : 'roles.add') }}
            </button>
          </div>
        </form>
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
    .note {
      margin: 0;
      color: var(--color-text-secondary);
      font-size: 0.875rem;
    }
    .matrix-scroll {
      overflow-x: auto;
    }
    .matrix {
      min-width: max-content;
    }
    .role-head {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: var(--space-1);
      min-width: 0;
      text-align: center;
    }
    .role-name {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .row-menu {
      width: var(--size-control-md);
      height: var(--size-control-md);
      margin-block: calc(var(--space-2) * -1);
    }
    .mark-cell {
      display: flex;
      justify-content: center;
    }
    .mark {
      display: inline-grid;
      width: 1.25rem;
      height: 1.25rem;
      place-items: center;
      border: 1px solid var(--color-border-strong);
      border-radius: var(--radius-xs);
      background: var(--color-bg-surface);
    }
    .mark.on {
      border-color: var(--color-text-primary);
      color: var(--color-text-on-primary);
      background: var(--color-action-primary);
    }
    .mark app-icon {
      width: var(--size-icon-sm);
      height: var(--size-icon-sm);
    }
    .skeleton.line {
      height: 1.25rem;
      grid-column: 1 / -1;
    }
    .permission-list {
      display: flex;
      flex-direction: column;
      gap: var(--space-1);
      margin: var(--space-2) 0 0;
      padding: 0;
      border: 0;
    }
    .permission-list legend {
      margin-block-end: var(--space-2);
      padding: 0;
      font-size: 0.875rem;
      font-weight: 500;
    }
    .permission-list label {
      display: flex;
      align-items: center;
      gap: var(--space-2);
      min-height: var(--size-control-sm);
      font-size: 0.875rem;
    }
    .permission-list input {
      width: 1rem;
      height: 1rem;
      margin: 0;
      accent-color: var(--color-action-primary);
    }
    .permission-list label.disabled {
      color: var(--color-text-disabled);
    }
    .native-field small {
      color: var(--color-text-secondary);
      font-size: 0.75rem;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RolesPage implements OnInit {
  readonly store = inject(RolesStore);
  readonly i18n = inject(I18nService);
  readonly permissions = inject(Permissions);
  readonly editablePermissions = editablePermissions;
  readonly matrixPermissions: readonly Permission[] = [...editablePermissions, 'roles.write'];
  readonly orderedRoles = computed(() =>
    [...this.store.roles()].sort(
      (left, right) =>
        Number(left.system ? 0 : 1) - Number(right.system ? 0 : 1) ||
        roleOrder.indexOf(left.baseRole) - roleOrder.indexOf(right.baseRole) ||
        left.name.localeCompare(right.name),
    ),
  );
  readonly matrixColumns = computed(
    () =>
      `minmax(12rem, 1fr) repeat(${Math.max(this.orderedRoles().length, 1)}, minmax(6.5rem, 8.5rem))`,
  );
  readonly baseRoles: readonly AssignableWorkspaceRole[] = ['admin', 'manager', 'sales', 'viewer'];
  readonly editorOpen = signal(false);
  readonly editing = signal<WorkspaceRoleDefinition | null>(null);
  readonly model = signal<RoleEditorModel>({
    name: '',
    baseRole: 'sales',
    permissions: ['records.read'],
  });
  readonly roleForm = form(this.model, (schema) => required(schema.name));

  ngOnInit(): void {
    if (this.permissions.allows('members.read')) void this.store.load();
  }

  startCreate(): void {
    this.editing.set(null);
    this.model.set({ name: '', baseRole: 'sales', permissions: ['records.read'] });
    this.editorOpen.set(true);
  }

  startEdit(role: WorkspaceRoleDefinition): void {
    if (role.system) return;
    this.editing.set(role);
    this.model.set({
      name: role.name,
      baseRole: role.baseRole as AssignableWorkspaceRole,
      permissions: role.permissions.filter((permission) => permission !== 'roles.write'),
    });
    this.editorOpen.set(true);
  }

  closeEditor(): void {
    this.editorOpen.set(false);
    this.editing.set(null);
  }

  setBaseRole(baseRole: AssignableWorkspaceRole): void {
    const available = new Set(this.systemPermissions(baseRole));
    this.model.update((model) => ({
      ...model,
      baseRole,
      permissions: model.permissions.filter((permission) => available.has(permission)),
    }));
  }

  togglePermission(permission: Permission, event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    this.model.update((model) => ({
      ...model,
      permissions: checked
        ? [...new Set([...model.permissions, permission])]
        : model.permissions.filter((item) => item !== permission),
    }));
  }

  availableForBase(permission: Permission): boolean {
    return this.systemPermissions(this.model().baseRole).includes(permission);
  }

  private systemPermissions(role: AssignableWorkspaceRole): readonly Permission[] {
    return this.store.roles().find((item) => item.system && item.key === role)?.permissions ?? [];
  }

  async save(event: Event): Promise<void> {
    event.preventDefault();
    if (this.roleForm().invalid()) return;
    const model = this.model();
    const input: WorkspaceRoleInput = {
      name: model.name.trim(),
      baseRole: model.baseRole,
      permissions: [...model.permissions],
    };
    const current = this.editing();
    if (current) await this.store.update(current, input);
    else await this.store.create(input);
    this.closeEditor();
  }

  roleLabel(role: WorkspaceRoleDefinition): string {
    return role.system ? this.i18n.t(this.systemRoleKey(role.baseRole)) : role.name;
  }

  systemRoleKey(role: WorkspaceRole): `members.role.${WorkspaceRole}` {
    return `members.role.${role}`;
  }

  permissionKey(permission: Permission): AppMessageKey {
    return `roles.permission.${permission}` as AppMessageKey;
  }
}

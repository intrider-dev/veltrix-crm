import type { OnInit } from '@angular/core';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormField, form, required } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';

import type { ApiKeyScope } from '../../core/api/api.types';
import { Permissions } from '../../core/auth/permissions';
import { I18nService } from '../../core/i18n/i18n.service';
import { IconComponent } from '../../shared/icon/icon.component';
import { ErrorPanelComponent } from '../../shared/state/error-panel.component';
import { SettingsDrawerComponent } from '../settings/settings-drawer.component';
import { SettingsSectionHeaderComponent } from '../settings/settings-section-header.component';
import { ApiKeysStore } from './api-keys.store';

@Component({
  selector: 'app-api-keys-page',
  imports: [
    ErrorPanelComponent,
    FormField,
    IconComponent,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatMenuModule,
    SettingsDrawerComponent,
    SettingsSectionHeaderComponent,
  ],
  providers: [ApiKeysStore],
  template: `
    <section class="settings-section" aria-labelledby="settings-section-title">
      <app-settings-section-header
        [heading]="i18n.t('settings.section.api.title')"
        [description]="i18n.t('settings.section.api.description')"
      >
        @if (permissions.allows('settings.write')) {
          <button mat-stroked-button type="button" (click)="createOpen.set(true)">
            {{ i18n.t('settings.section.api.add') }}
          </button>
        }
      </app-settings-section-header>
      @if (!permissions.allows('settings.write')) {
        <div class="error-panel" role="alert">{{ i18n.t('integrations.permission') }}</div>
      } @else {
        @if (store.error()) {
          <app-error-panel [error]="store.error()" (retry)="store.load()" />
        }
        @if (store.revealedToken(); as token) {
          <div class="secret-panel" role="status">
            <div class="secret-text">
              <strong>{{ i18n.t('integrations.apiKeys.created') }}</strong>
              <p>{{ i18n.t('integrations.secretOnce') }}</p>
              <code>{{ token }}</code>
            </div>
            <button mat-button type="button" (click)="store.revealedToken.set(null)">
              {{ i18n.t('common.action.close') }}
            </button>
          </div>
        }
        <div
          class="c-table key-table"
          role="table"
          [attr.aria-label]="i18n.t('settings.section.api.title')"
          [attr.aria-busy]="store.loading()"
        >
          <div class="c-table-head" role="row">
            <span role="columnheader">{{ i18n.t('common.field.name') }}</span>
            <span role="columnheader">{{ i18n.t('settings.section.api.key') }}</span>
            <span role="columnheader">{{ i18n.t('settings.section.api.scopes') }}</span>
            <span role="columnheader">{{ i18n.t('settings.section.api.lastUsed') }}</span>
            <span role="columnheader"
              ><span class="visually-hidden">{{ i18n.t('settings.table.actions') }}</span></span
            >
          </div>
          @if (store.loading()) {
            @for (row of [1, 2]; track row) {
              <div class="c-table-row" role="row" aria-hidden="true">
                <span class="skeleton line"></span>
              </div>
            }
          } @else {
            @for (key of store.keys(); track key.id) {
              <div class="c-table-row" role="row" [class.revoked]="key.revokedAt">
                <span role="cell" class="name-cell">
                  <span class="ellipsis">{{ key.name }}</span>
                  @if (key.revokedAt) {
                    <span class="c-badge"
                      ><app-icon name="lock" />{{ i18n.t('integrations.apiKeys.revoked') }}</span
                    >
                  }
                </span>
                <span role="cell"
                  ><code>{{ key.prefix }}••••</code></span
                >
                <span role="cell" class="ellipsis" [attr.title]="scopeSummary(key.scopes)">{{
                  scopeSummary(key.scopes)
                }}</span>
                <span role="cell" class="text-secondary tabular">
                  @if (key.lastUsedAt) {
                    <time [attr.datetime]="key.lastUsedAt">{{
                      i18n.date(key.lastUsedAt, { dateStyle: 'medium', timeStyle: 'short' })
                    }}</time>
                  } @else {
                    {{ i18n.t('settings.section.api.never') }}
                  }
                </span>
                <span role="cell" class="c-cell-end">
                  @if (!key.revokedAt) {
                    <button
                      mat-icon-button
                      type="button"
                      class="row-menu"
                      [matMenuTriggerFor]="keyMenu"
                      [attr.aria-label]="i18n.t('settings.table.actionsFor', { name: key.name })"
                    >
                      <app-icon name="ellipsis" />
                    </button>
                    <mat-menu #keyMenu="matMenu" xPosition="before">
                      <button mat-menu-item type="button" (click)="store.revoke(key)">
                        {{ i18n.t('integrations.apiKeys.revoke') }}
                      </button>
                    </mat-menu>
                  }
                </span>
              </div>
            } @empty {
              <div class="empty-state">{{ i18n.t('integrations.apiKeys.empty') }}</div>
            }
          }
        </div>
      }
    </section>

    @if (createOpen() && permissions.allows('settings.write')) {
      <app-settings-drawer
        [heading]="i18n.t('integrations.apiKeys.create')"
        titleId="api-key-create-title"
        (closed)="createOpen.set(false)"
      >
        <form class="entity-create-form" (submit)="create($event)" novalidate>
          <div class="entity-create-body">
            <mat-form-field appearance="outline">
              <mat-label>{{ i18n.t('common.field.name') }}</mat-label>
              <input matInput [formField]="keyForm.name" />
            </mat-form-field>
            <fieldset class="scope-list">
              <legend>{{ i18n.t('integrations.apiKeys.scopes') }}</legend>
              @for (scope of scopes; track scope) {
                <label
                  ><input
                    type="checkbox"
                    [checked]="selectedScopes().includes(scope)"
                    (change)="toggleScope(scope)"
                  />{{ i18n.t(scopeKey(scope)) }}</label
                >
              }
            </fieldset>
          </div>
          <div class="entity-create-actions">
            <button mat-button type="button" (click)="createOpen.set(false)">
              {{ i18n.t('common.action.cancel') }}
            </button>
            <button
              mat-flat-button
              type="submit"
              [disabled]="store.saving() || selectedScopes().length === 0"
              [attr.aria-busy]="store.saving()"
            >
              {{ i18n.t('integrations.apiKeys.create') }}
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
    .key-table {
      --table-columns: minmax(0, 1fr) 12.5rem 11rem 10rem 2rem;
    }
    .key-table .c-table-row {
      min-height: 3.5625rem;
    }
    .key-table .c-table-row.revoked {
      color: var(--color-text-secondary);
    }
    .name-cell {
      display: flex;
      min-width: 0;
      align-items: center;
      gap: var(--space-2);
    }
    .ellipsis {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    code {
      font-family: inherit;
      font-size: 0.875rem;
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
      align-items: flex-start;
      justify-content: space-between;
      gap: var(--space-4);
      padding: var(--space-4);
      border-radius: var(--radius-control);
      background: var(--color-bg-sunken);
    }
    .secret-text {
      display: flex;
      min-width: 0;
      flex-direction: column;
      gap: var(--space-1);
    }
    .secret-text p {
      margin: 0;
      color: var(--color-text-secondary);
      font-size: 0.875rem;
    }
    .secret-text code {
      overflow-wrap: anywhere;
      user-select: all;
    }
    .scope-list {
      display: flex;
      flex-direction: column;
      gap: var(--space-1);
      margin: var(--space-2) 0 0;
      padding: 0;
      border: 0;
    }
    .scope-list legend {
      margin-block-end: var(--space-2);
      padding: 0;
      font-size: 0.875rem;
      font-weight: 500;
    }
    .scope-list label {
      display: flex;
      align-items: center;
      gap: var(--space-2);
      min-height: var(--size-control-sm);
      font-size: 0.875rem;
    }
    .scope-list input {
      width: 1rem;
      height: 1rem;
      margin: 0;
      accent-color: var(--color-action-primary);
    }
    @media (max-width: 760px) {
      .key-table {
        --table-columns: minmax(0, 1fr) 8rem 2rem;
      }
      .key-table [role='columnheader']:nth-child(3),
      .key-table [role='columnheader']:nth-child(4),
      .key-table .c-table-row > [role='cell']:nth-child(3),
      .key-table .c-table-row > [role='cell']:nth-child(4) {
        display: none;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ApiKeysPage implements OnInit {
  readonly store = inject(ApiKeysStore);
  readonly i18n = inject(I18nService);
  readonly permissions = inject(Permissions);
  readonly scopes: readonly ApiKeyScope[] = [
    'contacts.read',
    'contacts.write',
    'companies.read',
    'companies.write',
    'deals.read',
    'deals.write',
    'activities.read',
    'activities.write',
    'reports.read',
    'webhooks.write',
  ];
  readonly createOpen = signal(false);
  readonly selectedScopes = signal<readonly ApiKeyScope[]>(['contacts.read']);
  readonly model = signal({ name: '' });
  readonly keyForm = form(this.model, (schema) => required(schema.name));
  ngOnInit(): void {
    if (this.permissions.allows('settings.write')) void this.store.load();
  }
  scopeKey(scope: ApiKeyScope): `integrations.scope.${ApiKeyScope}` {
    return `integrations.scope.${scope}`;
  }
  scopeSummary(scopes: readonly ApiKeyScope[]): string {
    return scopes.map((scope) => this.i18n.t(this.scopeKey(scope))).join(', ');
  }
  toggleScope(scope: ApiKeyScope): void {
    this.selectedScopes.update((items) =>
      items.includes(scope) ? items.filter((item) => item !== scope) : [...items, scope],
    );
  }
  async create(event: Event): Promise<void> {
    event.preventDefault();
    if (this.keyForm().invalid() || !this.selectedScopes().length) return;
    try {
      await this.store.create(this.model().name.trim(), this.selectedScopes());
    } catch {
      return;
    }
    this.model.set({ name: '' });
    this.createOpen.set(false);
  }
}

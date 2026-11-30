import type { OnInit } from '@angular/core';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormField, form, required } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { MatSelectModule } from '@angular/material/select';

import type { CustomFieldDefinitionInput, CustomFieldValueType } from '../../core/api/api.types';
import { Permissions } from '../../core/auth/permissions';
import { I18nService } from '../../core/i18n/i18n.service';
import { IconComponent } from '../../shared/icon/icon.component';
import { ErrorPanelComponent } from '../../shared/state/error-panel.component';
import { SettingsDrawerComponent } from '../settings/settings-drawer.component';
import { SettingsSectionHeaderComponent } from '../settings/settings-section-header.component';
import { CustomFieldsStore } from './custom-fields.store';

@Component({
  selector: 'app-custom-fields-page',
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
  providers: [CustomFieldsStore],
  template: `
    <section class="settings-section" aria-labelledby="settings-section-title">
      <app-settings-section-header
        [heading]="i18n.t('settings.section.fields.title')"
        [description]="i18n.t('settings.section.fields.description')"
      >
        @if (permissions.allows('settings.write')) {
          <button mat-stroked-button type="button" (click)="createOpen.set(true)">
            {{ i18n.t('settings.section.fields.add') }}
          </button>
        }
      </app-settings-section-header>
      @if (store.error()) {
        <app-error-panel [error]="store.error()" (retry)="store.load()" />
      }
      <div
        class="c-table field-table"
        role="table"
        [attr.aria-label]="i18n.t('settings.section.fields.title')"
        [attr.aria-busy]="store.loading()"
      >
        <div class="c-table-head" role="row">
          <span role="columnheader">{{ i18n.t('settings.section.fields.field') }}</span>
          <span role="columnheader">{{ i18n.t('settings.section.fields.entity') }}</span>
          <span role="columnheader">{{ i18n.t('customFields.type') }}</span>
          <span role="columnheader" class="center">{{
            i18n.t('settings.section.fields.required')
          }}</span>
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
          @for (field of store.definitions(); track field.id) {
            <div class="c-table-row" role="row">
              <span class="c-cell-stack" role="cell">
                <span>{{ field.label }}</span>
                <span
                  ><code>{{ field.fieldKey }}</code></span
                >
              </span>
              <span role="cell">{{ i18n.t(entityKey(field.entityType)) }}</span>
              <span role="cell">{{ i18n.t(typeKey(field.valueType)) }}</span>
              <span role="cell" class="center">
                @let isRequired = field.validation.required === true;
                <span
                  class="mark"
                  [class.on]="isRequired"
                  role="img"
                  [attr.aria-label]="
                    i18n.t(
                      isRequired
                        ? 'settings.section.roles.allowed'
                        : 'settings.section.roles.denied'
                    )
                  "
                >
                  @if (isRequired) {
                    <app-icon name="check" />
                  }
                </span>
              </span>
              <span role="cell" class="c-cell-end">
                @if (permissions.allows('settings.write')) {
                  <button
                    mat-icon-button
                    type="button"
                    class="row-menu"
                    [matMenuTriggerFor]="fieldMenu"
                    [attr.aria-label]="i18n.t('settings.table.actionsFor', { name: field.label })"
                  >
                    <app-icon name="ellipsis" />
                  </button>
                  <mat-menu #fieldMenu="matMenu" xPosition="before">
                    <button mat-menu-item type="button" (click)="store.remove(field)">
                      {{ i18n.t('common.action.delete') }}
                    </button>
                  </mat-menu>
                }
              </span>
            </div>
          } @empty {
            <div class="empty-state">{{ i18n.t('customFields.empty') }}</div>
          }
        }
      </div>
    </section>

    @if (createOpen() && permissions.allows('settings.write')) {
      <app-settings-drawer
        [heading]="i18n.t('settings.section.fields.add')"
        titleId="field-create-title"
        (closed)="createOpen.set(false)"
      >
        <form class="entity-create-form" (submit)="create($event)" novalidate>
          <div class="entity-create-body">
            <label class="native-field"
              ><span>{{ i18n.t('customFields.entity') }}</span
              ><mat-select
                panelClass="crm-select-panel"
                class="crm-select"
                [aria-label]="i18n.t('customFields.entity')"
                [formField]="fieldForm.entityType"
              >
                <mat-option value="contact">{{ i18n.t('web.entity.contact') }}</mat-option>
                <mat-option value="company">{{ i18n.t('web.entity.company') }}</mat-option>
                <mat-option value="lead">{{ i18n.t('web.entity.lead') }}</mat-option>
                <mat-option value="deal">{{ i18n.t('web.entity.deal') }}</mat-option>
              </mat-select></label
            >
            <mat-form-field appearance="outline"
              ><mat-label>{{ i18n.t('customFields.label') }}</mat-label
              ><input matInput [formField]="fieldForm.label"
            /></mat-form-field>
            <mat-form-field appearance="outline"
              ><mat-label>{{ i18n.t('customFields.key') }}</mat-label
              ><input matInput [formField]="fieldForm.fieldKey"
            /></mat-form-field>
            <label class="native-field"
              ><span>{{ i18n.t('customFields.type') }}</span
              ><mat-select
                panelClass="crm-select-panel"
                class="crm-select"
                [aria-label]="i18n.t('customFields.type')"
                [formField]="fieldForm.valueType"
              >
                @for (type of valueTypes; track type) {
                  <mat-option [value]="type">{{ i18n.t(typeKey(type)) }}</mat-option>
                }
              </mat-select></label
            >
            @if (model().valueType === 'single_select' || model().valueType === 'multi_select') {
              <mat-form-field appearance="outline"
                ><mat-label>{{ i18n.t('customFields.options') }}</mat-label
                ><textarea matInput rows="3" [formField]="fieldForm.options"></textarea
                ><mat-hint>{{ i18n.t('customFields.optionsHint') }}</mat-hint></mat-form-field
              >
            }
            <label class="check"
              ><input type="checkbox" [formField]="fieldForm.required" />{{
                i18n.t('customFields.required')
              }}</label
            >
          </div>
          <div class="entity-create-actions">
            <button mat-button type="button" (click)="createOpen.set(false)">
              {{ i18n.t('common.action.cancel') }}
            </button>
            <button
              mat-flat-button
              type="submit"
              [disabled]="store.saving()"
              [attr.aria-busy]="store.saving()"
            >
              {{ i18n.t(store.saving() ? 'web.form.saving' : 'common.action.create') }}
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
    .field-table {
      --table-columns: minmax(0, 1fr) 8.75rem 10rem 7.5rem 2rem;
    }
    .field-table .c-table-row {
      min-height: 3.9375rem;
    }
    .center {
      justify-self: center;
      text-align: center;
    }
    code {
      font-family: inherit;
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
    .row-menu {
      width: var(--size-control-md);
      height: var(--size-control-md);
      margin-block: calc((var(--size-control-sm) - var(--size-control-md)) / 2);
    }
    .skeleton.line {
      height: 1.25rem;
      grid-column: 1 / -1;
    }
    .check {
      display: flex;
      align-items: center;
      gap: var(--space-2);
      min-height: var(--size-control-md);
      font-size: 0.875rem;
    }
    .check input {
      width: 1rem;
      height: 1rem;
      margin: 0;
      accent-color: var(--color-action-primary);
    }
    @media (max-width: 760px) {
      .field-table {
        --table-columns: minmax(0, 1fr) 6rem 2rem;
      }
      .field-table [role='columnheader']:nth-child(3),
      .field-table [role='columnheader']:nth-child(4),
      .field-table .c-table-row > [role='cell']:nth-child(3),
      .field-table .c-table-row > [role='cell']:nth-child(4) {
        display: none;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CustomFieldsPage implements OnInit {
  readonly store = inject(CustomFieldsStore);
  readonly i18n = inject(I18nService);
  readonly permissions = inject(Permissions);
  readonly createOpen = signal(false);
  readonly valueTypes: readonly CustomFieldValueType[] = [
    'text',
    'multiline_text',
    'number',
    'money',
    'date',
    'boolean',
    'single_select',
    'multi_select',
    'user_reference',
  ];
  readonly model = signal<{
    readonly entityType: CustomFieldDefinitionInput['entityType'];
    readonly fieldKey: string;
    readonly label: string;
    readonly valueType: CustomFieldValueType;
    readonly required: boolean;
    readonly options: string;
  }>({
    entityType: 'contact',
    fieldKey: '',
    label: '',
    valueType: 'text',
    required: false,
    options: '',
  });
  readonly fieldForm = form(this.model, (schema) => {
    required(schema.fieldKey);
    required(schema.label);
  });
  ngOnInit(): void {
    void this.store.load();
  }
  typeKey(type: CustomFieldValueType): `customFields.type.${CustomFieldValueType}` {
    return `customFields.type.${type}`;
  }
  entityKey(
    entityType: CustomFieldDefinitionInput['entityType'],
  ): 'web.entity.contact' | 'web.entity.company' | 'web.entity.lead' | 'web.entity.deal' {
    return `web.entity.${entityType}`;
  }
  async create(event: Event): Promise<void> {
    event.preventDefault();
    if (this.fieldForm().invalid()) return;
    const value = this.model();
    await this.store.create({
      entityType: value.entityType,
      fieldKey: value.fieldKey.trim(),
      label: value.label.trim(),
      valueType: value.valueType,
      validation: { required: value.required },
      options: parseOptions(value.options),
    });
    this.model.set({
      entityType: 'contact',
      fieldKey: '',
      label: '',
      valueType: 'text',
      required: false,
      options: '',
    });
    this.createOpen.set(false);
  }
}

function parseOptions(value: string): { value: string; label: string }[] {
  return value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [key, ...label] = line.split(':');
      return { value: key?.trim() ?? '', label: (label.join(':').trim() || key?.trim()) ?? '' };
    });
}

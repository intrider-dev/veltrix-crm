import type { CdkDragDrop } from '@angular/cdk/drag-drop';
import { CdkDrag, CdkDragHandle, CdkDropList } from '@angular/cdk/drag-drop';
import type { ElementRef, OnInit } from '@angular/core';
import {
  ChangeDetectionStrategy,
  Component,
  Injector,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { FormField, form, maxLength, required } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { MatSelectModule } from '@angular/material/select';
import { RouterLink } from '@angular/router';

import type { LeadStage, LeadStageCategory, LeadStageInput } from '../../core/api/api.types';
import { Permissions } from '../../core/auth/permissions';
import { I18nService } from '../../core/i18n/i18n.service';
import { focusAfterNextRender } from '../../shared/a11y/focus-after-render';
import { IconComponent, type IconName } from '../../shared/icon/icon.component';
import { StageAccessEditorComponent } from '../../shared/stage-access/stage-access-editor.component';
import { ErrorPanelComponent } from '../../shared/state/error-panel.component';
import { SettingsDrawerComponent } from '../settings/settings-drawer.component';
import { SettingsSectionHeaderComponent } from '../settings/settings-section-header.component';
import { LeadStagesStore } from './lead-stages.store';

const categoryTones: Record<LeadStageCategory, string> = {
  new: 'c-badge-attention',
  qualified: '',
  converted: 'c-badge-positive',
  disqualified: 'c-badge-critical',
};

const categoryIcons: Record<LeadStageCategory, IconName> = {
  new: 'clock',
  qualified: 'activity',
  converted: 'checks',
  disqualified: 'alert',
};

interface StageModel {
  readonly name: string;
  readonly category: LeadStageCategory;
  readonly color: string;
}

@Component({
  selector: 'app-lead-stages-page',
  imports: [
    CdkDrag,
    CdkDragHandle,
    CdkDropList,
    ErrorPanelComponent,
    FormField,
    IconComponent,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatMenuModule,
    MatSelectModule,
    RouterLink,
    SettingsDrawerComponent,
    SettingsSectionHeaderComponent,
    StageAccessEditorComponent,
  ],
  providers: [LeadStagesStore],
  template: `
    <section class="settings-section" aria-labelledby="settings-section-title">
      <app-settings-section-header
        [heading]="i18n.t('settings.section.leadStages.title')"
        [description]="i18n.t('settings.section.leadStages.description')"
      >
        @if (permissions.allows('settings.write')) {
          <a
            mat-button
            routerLink="/settings/translations"
            [queryParams]="{ namespace: 'sales.lead_stage.name' }"
            >{{ i18n.t('leadStages.translateNames') }}</a
          >
        }
        @if (permissions.allows('lead_stages.manage')) {
          <button mat-stroked-button type="button" (click)="startCreate($event)">
            {{ i18n.t('settings.section.leadStages.add') }}
          </button>
        }
      </app-settings-section-header>

      @if (store.error()) {
        <app-error-panel [error]="store.error()" (retry)="store.load()" />
      }

      <div
        class="c-table stage-table"
        role="table"
        [attr.aria-label]="i18n.t('settings.section.leadStages.title')"
        [attr.aria-busy]="store.loading() || store.saving()"
      >
        <div class="c-table-head" role="row">
          <span role="columnheader">{{ i18n.t('settings.section.leadStages.stage') }}</span>
          <span role="columnheader">{{ i18n.t('settings.section.leadStages.type') }}</span>
          <span role="columnheader"
            ><span class="visually-hidden">{{ i18n.t('settings.table.actions') }}</span></span
          >
        </div>
        <div
          cdkDropList
          class="stage-rows"
          role="rowgroup"
          [cdkDropListDisabled]="!permissions.allows('lead_stages.manage') || store.saving()"
          (cdkDropListDropped)="drop($event)"
        >
          @if (store.loading() && store.stages().length === 0) {
            @for (row of [1, 2, 3]; track row) {
              <div class="c-table-row stage-row" role="row" aria-hidden="true">
                <span class="skeleton line"></span>
              </div>
            }
          }
          @for (stage of store.stages(); track stage.id; let first = $first; let last = $last) {
            <div class="c-table-row stage-row" role="row" cdkDrag cdkDragLockAxis="y">
              <span role="cell" class="stage-name">
                @if (permissions.allows('lead_stages.manage')) {
                  <span
                    class="grip"
                    cdkDragHandle
                    [attr.aria-label]="
                      i18n.t('settings.section.pipelines.reorder', { name: stageLabel(stage) })
                    "
                    ><app-icon name="grip"
                  /></span>
                }
                <span class="swatch" [style.background]="stage.color" aria-hidden="true"></span>
                <span class="name-stack">
                  <strong>{{ stageLabel(stage) }}</strong>
                  @if (stage.isDefault) {
                    <small>{{ i18n.t('leadStages.default') }}</small>
                  }
                </span>
              </span>
              <span role="cell">
                <span class="c-badge" [class]="'c-badge ' + categoryTone(stage.category)"
                  ><app-icon [name]="categoryIcon(stage.category)" />{{
                    i18n.t(categoryKey(stage.category))
                  }}</span
                >
              </span>
              <span role="cell" class="c-cell-end">
                @if (permissions.allows('lead_stages.manage')) {
                  <button
                    mat-icon-button
                    type="button"
                    class="row-menu"
                    [matMenuTriggerFor]="stageMenu"
                    [attr.aria-label]="
                      i18n.t('settings.table.actionsFor', { name: stageLabel(stage) })
                    "
                  >
                    <app-icon name="ellipsis" />
                  </button>
                  <mat-menu #stageMenu="matMenu" xPosition="before">
                    <button mat-menu-item type="button" (click)="startEdit(stage, $event)">
                      {{ i18n.t('common.action.edit') }}
                    </button>
                    <button mat-menu-item type="button" (click)="accessStage.set(stage)">
                      {{ i18n.t('leadStages.access') }}
                    </button>
                    <button
                      mat-menu-item
                      type="button"
                      [disabled]="first || store.saving()"
                      (click)="store.move(stage, -1)"
                    >
                      {{ i18n.t('leadStages.moveUpLabel', { name: stageLabel(stage) }) }}
                    </button>
                    <button
                      mat-menu-item
                      type="button"
                      [disabled]="last || store.saving()"
                      (click)="store.move(stage, 1)"
                    >
                      {{ i18n.t('leadStages.moveDownLabel', { name: stageLabel(stage) }) }}
                    </button>
                    @if (!stage.systemKey) {
                      <button
                        mat-menu-item
                        type="button"
                        [disabled]="store.saving()"
                        (click)="remove(stage)"
                      >
                        {{ i18n.t('common.action.delete') }}
                      </button>
                    }
                  </mat-menu>
                }
              </span>
            </div>
          } @empty {
            @if (!store.loading()) {
              <div class="empty-state">{{ i18n.t('leadStages.empty') }}</div>
            }
          }
        </div>
      </div>

      @if (accessStage(); as stage) {
        <app-stage-access-editor
          kind="lead"
          [stageId]="stage.id"
          [stageName]="stageLabel(stage)"
          (closed)="accessStage.set(null)"
        />
      }
    </section>

    @if (editorOpen() && permissions.allows('lead_stages.manage')) {
      <app-settings-drawer
        [heading]="i18n.t(editing() ? 'leadStages.edit' : 'leadStages.create')"
        titleId="lead-stage-editor-title"
        (closed)="closeEditor()"
      >
        <form class="entity-create-form" (submit)="save($event)" novalidate>
          <div class="entity-create-body">
            <mat-form-field appearance="outline">
              <mat-label>{{ i18n.t('common.field.name') }}</mat-label>
              @if (editing()?.systemKey) {
                <input
                  #stageNameInput
                  matInput
                  [value]="systemStageName()"
                  readonly
                  aria-readonly="true"
                />
              } @else {
                <input #stageNameInput matInput [formField]="stageForm.name" />
                @if (
                  stageForm.name().touched() && (stageForm.name().invalid() || !model().name.trim())
                ) {
                  <mat-error>{{ i18n.t('leadStages.nameError') }}</mat-error>
                }
              }
            </mat-form-field>
            <label class="native-field">
              <span>{{ i18n.t('leadStages.category') }}</span>
              <mat-select
                panelClass="crm-select-panel"
                class="crm-select"
                [aria-label]="i18n.t('leadStages.category')"
                [value]="model().category"
                [disabled]="editing() !== null"
                (selectionChange)="setCategory($event.value)"
              >
                @for (category of creatableCategories; track category) {
                  <mat-option [value]="category">{{ i18n.t(categoryKey(category)) }}</mat-option>
                }
                @if (model().category === 'converted') {
                  <mat-option value="converted">{{ i18n.t(categoryKey('converted')) }}</mat-option>
                }
              </mat-select>
            </label>
            <label class="color-field">
              <span>{{ i18n.t('leadStages.color') }}</span>
              <span class="color-control">
                <input type="color" [value]="model().color" (input)="setColor($event)" />
                <code>{{ model().color }}</code>
              </span>
            </label>
          </div>
          <div class="entity-create-actions">
            <button mat-button type="button" (click)="closeEditor()">
              {{ i18n.t('common.action.cancel') }}
            </button>
            <button
              mat-flat-button
              type="submit"
              [disabled]="store.saving() || stageForm().invalid() || !model().name.trim()"
              [attr.aria-busy]="store.saving()"
            >
              {{ i18n.t('common.action.save') }}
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
    .stage-table,
    .stage-row {
      --table-columns: minmax(0, 1fr) 12rem 2rem;
    }
    .stage-row {
      min-height: 3.5625rem;
    }
    .stage-name {
      display: flex;
      min-width: 0;
      align-items: center;
      gap: var(--space-2);
    }
    .name-stack {
      display: flex;
      min-width: 0;
      flex-direction: column;
    }
    .name-stack strong {
      overflow: hidden;
      font-weight: 500;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .name-stack small {
      color: var(--color-text-secondary);
      font-size: 0.75rem;
      line-height: 1rem;
    }
    .swatch {
      width: 0.5rem;
      height: 1.25rem;
      flex: 0 0 auto;
      border-radius: var(--radius-2xs);
    }
    .grip {
      display: inline-grid;
      flex: 0 0 auto;
      place-items: center;
      color: var(--color-text-secondary);
      cursor: grab;
    }
    .grip app-icon {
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
    .color-field {
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
      margin-block-start: var(--space-2);
      font-size: 0.875rem;
    }
    .color-control {
      display: flex;
      align-items: center;
      gap: var(--space-3);
    }
    .color-control input {
      width: var(--size-control-md);
      height: var(--size-control-md);
      padding: var(--space-0-5);
      border: 1px solid var(--color-border-default);
      border-radius: var(--radius-control);
      background: var(--color-bg-surface);
    }
    .color-control code {
      color: var(--color-text-secondary);
    }
    .cdk-drag-preview.stage-row {
      box-shadow: var(--shadow-drag);
    }
    .cdk-drag-placeholder {
      opacity: 0.4;
    }
    .cdk-drag-animating,
    .stage-rows.cdk-drop-list-dragging .stage-row:not(.cdk-drag-placeholder) {
      transition: transform var(--duration-sheet) var(--ease-sheet);
    }
    @media (prefers-reduced-motion: reduce) {
      .cdk-drag-animating,
      .stage-rows.cdk-drop-list-dragging .stage-row:not(.cdk-drag-placeholder) {
        transition: none;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LeadStagesPage implements OnInit {
  readonly store = inject(LeadStagesStore);
  readonly permissions = inject(Permissions);
  readonly i18n = inject(I18nService);
  readonly creatableCategories: readonly Exclude<LeadStageCategory, 'converted'>[] = [
    'new',
    'qualified',
    'disqualified',
  ];
  readonly editorOpen = signal(false);
  readonly editing = signal<LeadStage | null>(null);
  readonly accessStage = signal<LeadStage | null>(null);
  readonly model = signal<StageModel>({ name: '', category: 'new', color: '#64748b' });
  readonly stageForm = form(this.model, (schema) => {
    required(schema.name);
    maxLength(schema.name, 100);
  });
  readonly stageNameInput = viewChild<ElementRef<HTMLInputElement>>('stageNameInput');

  ngOnInit(): void {
    void this.store.load();
  }

  startCreate(event: Event): void {
    this.editorTrigger = event.currentTarget as HTMLButtonElement;
    this.editing.set(null);
    this.model.set({ name: '', category: 'new', color: '#64748b' });
    this.editorOpen.set(true);
    focusAfterNextRender(this.injector, () => this.stageNameInput()?.nativeElement);
  }

  startEdit(stage: LeadStage, event: Event): void {
    this.editorTrigger = event.currentTarget as HTMLButtonElement;
    this.editing.set(stage);
    this.model.set({ name: stage.name, category: stage.category, color: stage.color });
    this.editorOpen.set(true);
    focusAfterNextRender(this.injector, () => this.stageNameInput()?.nativeElement);
  }

  closeEditor(): void {
    this.editorOpen.set(false);
    this.editing.set(null);
    focusAfterNextRender(this.injector, () => this.editorTrigger);
  }

  setCategory(category: LeadStageCategory): void {
    this.model.update((value) => ({ ...value, category }));
  }

  setColor(event: Event): void {
    const color = (event.target as HTMLInputElement).value;
    this.model.update((value) => ({ ...value, color }));
  }

  async save(event: Event): Promise<void> {
    event.preventDefault();
    const name = this.model().name.trim();
    if (this.stageForm().invalid() || !name) {
      this.stageForm().markAsTouched();
      return;
    }
    const input: LeadStageInput = { ...this.model(), name };
    const stage = this.editing();
    const saved = stage ? await this.store.update(stage, input) : await this.store.create(input);
    if (saved) this.closeEditor();
  }

  async remove(stage: LeadStage): Promise<void> {
    if (
      !window.confirm(this.i18n.t('leadStages.deleteConfirm', { name: this.stageLabel(stage) }))
    ) {
      return;
    }
    await this.store.remove(stage);
  }

  stageLabel(stage: LeadStage): string {
    return stage.systemKey ? this.i18n.t(this.categoryKey(stage.systemKey)) : stage.displayName;
  }

  systemStageName(): string {
    const stage = this.editing();
    return stage ? this.stageLabel(stage) : '';
  }

  drop(event: CdkDragDrop<unknown>): void {
    void this.store.moveTo(event.previousIndex, event.currentIndex);
  }

  categoryTone(category: LeadStageCategory): string {
    return categoryTones[category];
  }

  categoryIcon(category: LeadStageCategory): IconName {
    return categoryIcons[category];
  }

  categoryKey(category: LeadStageCategory): `leadStages.category.${LeadStageCategory}` {
    return `leadStages.category.${category}`;
  }

  private readonly injector = inject(Injector);
  private editorTrigger: HTMLButtonElement | null = null;
}

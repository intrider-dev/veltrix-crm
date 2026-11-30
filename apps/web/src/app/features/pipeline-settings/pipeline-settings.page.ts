import type { CdkDragDrop } from '@angular/cdk/drag-drop';
import { CdkDrag, CdkDragHandle, CdkDropList } from '@angular/cdk/drag-drop';
import type { OnInit } from '@angular/core';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { MatSelectModule } from '@angular/material/select';
import { RouterLink } from '@angular/router';

import type {
  PipelineInput,
  PipelineRecord,
  PipelineStageInput,
  PipelineStageRecord,
} from '../../core/api/api.types';
import { Permissions } from '../../core/auth/permissions';
import { I18nService } from '../../core/i18n/i18n.service';
import { ToastService } from '../../shared/feedback/toast.service';
import { IconComponent } from '../../shared/icon/icon.component';
import { StageAccessEditorComponent } from '../../shared/stage-access/stage-access-editor.component';
import { ErrorPanelComponent } from '../../shared/state/error-panel.component';
import { SettingsDrawerComponent } from '../settings/settings-drawer.component';
import { SettingsSectionHeaderComponent } from '../settings/settings-section-header.component';
import { PipelineSettingsStore } from './pipeline-settings.store';

type ForecastCategory = PipelineStageInput['forecastCategory'];

@Component({
  selector: 'app-pipeline-settings-page',
  imports: [
    CdkDrag,
    CdkDragHandle,
    CdkDropList,
    ErrorPanelComponent,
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
  providers: [PipelineSettingsStore],
  template: `
    <section class="settings-section" aria-labelledby="settings-section-title">
      <app-settings-section-header
        [heading]="i18n.t('settings.section.pipelines.title')"
        [description]="i18n.t('settings.section.pipelines.description')"
      >
        @if (canManage()) {
          <button mat-stroked-button type="button" (click)="startPipelineCreate()">
            {{ i18n.t('settings.section.pipelines.add') }}
          </button>
        }
      </app-settings-section-header>

      @if (store.error()) {
        <app-error-panel [error]="store.error()" (retry)="store.load()" />
      }

      @if (store.loading() && store.pipelines().length === 0) {
        <div class="skeleton field-skeleton" aria-hidden="true"></div>
      } @else if (selectedPipeline(); as pipeline) {
        <div class="pipeline-bar">
          <label class="field">
            <span class="field-label">{{ i18n.t('settings.section.pipelines.pipeline') }}</span>
            <mat-select
              panelClass="crm-select-panel"
              class="crm-select"
              [aria-label]="i18n.t('settings.section.pipelines.pipeline')"
              [value]="pipeline.id"
              (selectionChange)="selectedPipelineId.set($event.value)"
            >
              @for (item of store.pipelines(); track item.id) {
                <mat-option [value]="item.id">{{ item.displayName }}</mat-option>
              }
            </mat-select>
          </label>
          @if (pipeline.isDefault) {
            <span class="c-badge"><app-icon name="flag" />{{ i18n.t('pipelines.default') }}</span>
          }
          <span class="spacer"></span>
          @if (canManage() || canTranslate()) {
            <button
              mat-icon-button
              type="button"
              [matMenuTriggerFor]="pipelineMenu"
              [attr.aria-label]="
                i18n.t('settings.table.actionsFor', { name: pipeline.displayName })
              "
            >
              <app-icon name="ellipsis" />
            </button>
            <mat-menu #pipelineMenu="matMenu" xPosition="before">
              @if (canManage()) {
                <button mat-menu-item type="button" (click)="startPipelineEdit(pipeline)">
                  {{ i18n.t('pipelines.editPipeline') }}
                </button>
                @if (!pipeline.isDefault && pipeline.stages.length === 0) {
                  <button mat-menu-item type="button" (click)="deletePipeline(pipeline)">
                    {{ i18n.t('common.action.delete') }}
                  </button>
                }
              }
              @if (canTranslate()) {
                <a
                  mat-menu-item
                  routerLink="/settings/translations"
                  [queryParams]="{ namespace: 'sales.pipeline.name' }"
                  >{{ i18n.t('pipelines.translatePipelines') }}</a
                >
                <a
                  mat-menu-item
                  routerLink="/settings/translations"
                  [queryParams]="{ namespace: 'sales.pipeline_stage.name' }"
                  >{{ i18n.t('pipelines.translateStages') }}</a
                >
              }
            </mat-menu>
          }
        </div>

        <div
          class="c-table stage-table"
          role="table"
          [attr.aria-label]="pipeline.displayName"
          [attr.aria-busy]="store.saving()"
        >
          <div class="c-table-head" role="row">
            <span role="columnheader">{{ i18n.t('settings.section.pipelines.stage') }}</span>
            <span role="columnheader" class="c-cell-end">{{
              i18n.t('pipelines.probability')
            }}</span>
            <span role="columnheader">{{ i18n.t('pipelines.forecast') }}</span>
            <span role="columnheader"
              ><span class="visually-hidden">{{ i18n.t('settings.table.actions') }}</span></span
            >
          </div>
          <div
            cdkDropList
            class="stage-rows"
            role="rowgroup"
            [cdkDropListDisabled]="!canManage() || store.saving()"
            (cdkDropListDropped)="drop(pipeline, $event)"
          >
            @for (stage of pipeline.stages; track stage.id; let first = $first; let last = $last) {
              <div class="c-table-row stage-row" role="row" cdkDrag cdkDragLockAxis="y">
                <span role="cell" class="stage-name">
                  @if (canManage()) {
                    <span
                      class="grip"
                      cdkDragHandle
                      [attr.aria-label]="
                        i18n.t('settings.section.pipelines.reorder', { name: stage.displayName })
                      "
                      ><app-icon name="grip"
                    /></span>
                  }
                  <strong>{{ stage.displayName }}</strong>
                </span>
                <span role="cell" class="c-cell-end tabular strong">{{ stage.probability }} %</span>
                <span role="cell" class="text-secondary">{{
                  i18n.t(forecastKey(stage.forecastCategory))
                }}</span>
                <span role="cell" class="c-cell-end">
                  @if (canManage()) {
                    <button
                      mat-icon-button
                      type="button"
                      class="row-menu"
                      [matMenuTriggerFor]="stageMenu"
                      [attr.aria-label]="
                        i18n.t('settings.table.actionsFor', { name: stage.displayName })
                      "
                    >
                      <app-icon name="ellipsis" />
                    </button>
                    <mat-menu #stageMenu="matMenu" xPosition="before">
                      <button mat-menu-item type="button" (click)="startStageEdit(pipeline, stage)">
                        {{ i18n.t('common.action.edit') }}
                      </button>
                      <button mat-menu-item type="button" (click)="accessStage.set(stage)">
                        {{ i18n.t('pipelines.access') }}
                      </button>
                      <button
                        mat-menu-item
                        type="button"
                        [disabled]="first || store.saving()"
                        (click)="store.moveStage(pipeline, stage, -1)"
                      >
                        {{ i18n.t('pipelines.moveUpLabel', { name: stage.displayName }) }}
                      </button>
                      <button
                        mat-menu-item
                        type="button"
                        [disabled]="last || store.saving()"
                        (click)="store.moveStage(pipeline, stage, 1)"
                      >
                        {{ i18n.t('pipelines.moveDownLabel', { name: stage.displayName }) }}
                      </button>
                      <button mat-menu-item type="button" (click)="deleteStage(stage)">
                        {{ i18n.t('common.action.delete') }}
                      </button>
                    </mat-menu>
                  }
                </span>
              </div>
            } @empty {
              <div class="empty-state">{{ i18n.t('pipelines.emptyStages') }}</div>
            }
          </div>
        </div>

        @if (canManage()) {
          <button mat-button type="button" class="add-stage" (click)="startStageCreate(pipeline)">
            <app-icon name="add" />{{ i18n.t('pipelines.addStage') }}
          </button>
        }

        @if (accessStage(); as stage) {
          <app-stage-access-editor
            kind="deal"
            [stageId]="stage.id"
            [stageName]="stage.displayName"
            (closed)="accessStage.set(null)"
          />
        }
      } @else {
        <div class="empty-state">{{ i18n.t('pipelines.empty') }}</div>
      }
    </section>

    @if (pipelineEditorOpen() && canManage()) {
      <app-settings-drawer
        [heading]="
          i18n.t(editingPipeline() ? 'pipelines.editPipeline' : 'pipelines.createPipeline')
        "
        titleId="pipeline-editor-title"
        (closed)="pipelineEditorOpen.set(false)"
      >
        <form class="entity-create-form" (submit)="savePipeline($event)" novalidate>
          <div class="entity-create-body">
            <mat-form-field appearance="outline">
              <mat-label>{{ i18n.t('common.field.name') }}</mat-label>
              <input matInput [value]="pipelineName()" (input)="setPipelineName($event)" />
            </mat-form-field>
            <label class="check">
              <input
                type="checkbox"
                [checked]="pipelineDefault()"
                (change)="setPipelineDefault($event)"
              />
              <span>{{ i18n.t('pipelines.default') }}</span>
            </label>
          </div>
          <div class="entity-create-actions">
            <button mat-button type="button" (click)="pipelineEditorOpen.set(false)">
              {{ i18n.t('common.action.cancel') }}
            </button>
            <button
              mat-flat-button
              type="submit"
              [disabled]="store.saving() || !pipelineName().trim()"
              [attr.aria-busy]="store.saving()"
            >
              {{ i18n.t('common.action.save') }}
            </button>
          </div>
        </form>
      </app-settings-drawer>
    }

    @if (stagePipeline(); as pipeline) {
      <app-settings-drawer
        [heading]="i18n.t(editingStage() ? 'pipelines.editStage' : 'pipelines.createStage')"
        titleId="stage-editor-title"
        (closed)="closeStageEditor()"
      >
        <form class="entity-create-form" (submit)="saveStage(pipeline, $event)" novalidate>
          <div class="entity-create-body">
            <mat-form-field appearance="outline">
              <mat-label>{{ i18n.t('common.field.name') }}</mat-label>
              <input matInput [value]="stageName()" (input)="setStageName($event)" />
            </mat-form-field>
            <mat-form-field appearance="outline">
              <mat-label>{{ i18n.t('pipelines.probability') }}</mat-label>
              <input
                matInput
                type="number"
                min="0"
                max="100"
                [value]="stageProbability()"
                (input)="setStageProbability($event)"
              />
            </mat-form-field>
            <label class="native-field">
              <span>{{ i18n.t('pipelines.forecast') }}</span>
              <mat-select
                panelClass="crm-select-panel"
                class="crm-select"
                [aria-label]="i18n.t('pipelines.forecast')"
                [value]="stageForecast()"
                (selectionChange)="setStageForecast($event.value)"
              >
                @for (category of forecastCategories; track category) {
                  <mat-option [value]="category">{{ i18n.t(forecastKey(category)) }}</mat-option>
                }
              </mat-select>
            </label>
          </div>
          <div class="entity-create-actions">
            <button mat-button type="button" (click)="closeStageEditor()">
              {{ i18n.t('common.action.cancel') }}
            </button>
            <button
              mat-flat-button
              type="submit"
              [disabled]="store.saving() || !stageName().trim()"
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
    .pipeline-bar {
      display: flex;
      align-items: flex-end;
      gap: var(--space-3);
    }
    .field {
      display: flex;
      width: min(100%, 22.5rem);
      flex-direction: column;
      gap: var(--space-2);
    }
    .field-label {
      font-size: 0.875rem;
      font-weight: 500;
      line-height: 1.25rem;
    }
    .pipeline-bar .c-badge {
      margin-block-end: calc((var(--size-control-md) - 1.25rem) / 2);
    }
    .spacer {
      flex: 1;
    }
    .field-skeleton {
      height: 4.5rem;
    }
    .stage-table,
    .stage-row {
      --table-columns: minmax(0, 1fr) 7.5rem 10rem 2rem;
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
    .stage-name strong {
      overflow: hidden;
      font-weight: 500;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .strong {
      font-weight: 500;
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
    .add-stage {
      align-self: flex-start;
    }
    .add-stage app-icon {
      width: var(--size-icon-sm);
      height: var(--size-icon-sm);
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
    @media (max-width: 600px) {
      .stage-table,
      .stage-row {
        --table-columns: minmax(0, 1fr) 4rem 2rem;
      }
      .stage-table [role='columnheader']:nth-child(3),
      .stage-row > [role='cell']:nth-child(3) {
        display: none;
      }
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
export class PipelineSettingsPage implements OnInit {
  readonly store = inject(PipelineSettingsStore);
  readonly i18n = inject(I18nService);
  private readonly permissions = inject(Permissions);
  private readonly toasts = inject(ToastService);
  readonly forecastCategories: readonly ForecastCategory[] = [
    'pipeline',
    'best_case',
    'commit',
    'omitted',
  ];
  readonly selectedPipelineId = signal<string | null>(null);
  readonly selectedPipeline = computed(() => {
    const pipelines = this.store.pipelines();
    return (
      pipelines.find((item) => item.id === this.selectedPipelineId()) ??
      pipelines.find((item) => item.isDefault) ??
      pipelines[0] ??
      null
    );
  });
  readonly pipelineEditorOpen = signal(false);
  readonly editingPipeline = signal<PipelineRecord | null>(null);
  readonly pipelineName = signal('');
  readonly pipelineDefault = signal(false);
  readonly stagePipeline = signal<PipelineRecord | null>(null);
  readonly editingStage = signal<PipelineStageRecord | null>(null);
  readonly accessStage = signal<PipelineStageRecord | null>(null);
  readonly stageName = signal('');
  readonly stageProbability = signal(20);
  readonly stageForecast = signal<ForecastCategory>('pipeline');

  ngOnInit(): void {
    void this.store.load();
  }
  canManage(): boolean {
    return this.permissions.allows('deal_stages.manage');
  }
  canTranslate(): boolean {
    return this.permissions.allows('settings.write');
  }
  setPipelineName(event: Event): void {
    this.pipelineName.set((event.target as HTMLInputElement).value);
  }
  setPipelineDefault(event: Event): void {
    this.pipelineDefault.set((event.target as HTMLInputElement).checked);
  }
  setStageName(event: Event): void {
    this.stageName.set((event.target as HTMLInputElement).value);
  }
  setStageProbability(event: Event): void {
    this.stageProbability.set(Number((event.target as HTMLInputElement).value));
  }
  setStageForecast(forecast: ForecastCategory): void {
    this.stageForecast.set(forecast);
  }
  startPipelineCreate(): void {
    this.editingPipeline.set(null);
    this.pipelineName.set('');
    this.pipelineDefault.set(false);
    this.pipelineEditorOpen.set(true);
  }
  startPipelineEdit(pipeline: PipelineRecord): void {
    this.editingPipeline.set(pipeline);
    this.pipelineName.set(pipeline.name);
    this.pipelineDefault.set(pipeline.isDefault);
    this.pipelineEditorOpen.set(true);
  }
  drop(pipeline: PipelineRecord, event: CdkDragDrop<unknown>): void {
    void this.store.moveStageTo(pipeline, event.previousIndex, event.currentIndex);
  }
  async savePipeline(event?: Event): Promise<void> {
    event?.preventDefault();
    if (!this.pipelineName().trim()) return;
    const input: PipelineInput = {
      name: this.pipelineName().trim(),
      isDefault: this.pipelineDefault(),
    };
    const current = this.editingPipeline();
    const saved = current
      ? await this.store.updatePipeline(current, input)
      : await this.store.createPipeline(input);
    if (saved) {
      if (!current) {
        const created = this.store.pipelines().find((item) => item.name === input.name);
        if (created) this.selectedPipelineId.set(created.id);
      }
      this.pipelineEditorOpen.set(false);
      this.toasts.show({ messageKey: 'pipelines.saved', messageParams: {} });
    }
  }
  async deletePipeline(pipeline: PipelineRecord): Promise<void> {
    if (await this.store.deletePipeline(pipeline))
      this.toasts.show({ messageKey: 'pipelines.deleted', messageParams: {} });
  }
  startStageCreate(pipeline: PipelineRecord): void {
    this.stagePipeline.set(pipeline);
    this.editingStage.set(null);
    this.stageName.set('');
    this.stageProbability.set(20);
    this.stageForecast.set('pipeline');
  }
  startStageEdit(pipeline: PipelineRecord, stage: PipelineStageRecord): void {
    this.stagePipeline.set(pipeline);
    this.editingStage.set(stage);
    this.stageName.set(stage.name);
    this.stageProbability.set(stage.probability);
    this.stageForecast.set(stage.forecastCategory as ForecastCategory);
  }
  closeStageEditor(): void {
    this.stagePipeline.set(null);
    this.editingStage.set(null);
  }
  async saveStage(pipeline: PipelineRecord, event?: Event): Promise<void> {
    event?.preventDefault();
    if (!this.stageName().trim()) return;
    const probability = Math.max(0, Math.min(100, Math.round(this.stageProbability())));
    const input: PipelineStageInput = {
      name: this.stageName().trim(),
      probability,
      forecastCategory: this.stageForecast(),
    };
    const current = this.editingStage();
    const saved = current
      ? await this.store.updateStage(current, input)
      : await this.store.createStage(pipeline, input);
    if (saved) {
      this.closeStageEditor();
      this.toasts.show({ messageKey: 'pipelines.saved', messageParams: {} });
    }
  }
  async deleteStage(stage: PipelineStageRecord): Promise<void> {
    if (await this.store.deleteStage(stage))
      this.toasts.show({ messageKey: 'pipelines.deleted', messageParams: {} });
  }
  forecastKey(
    category: string,
  ):
    | 'pipelines.forecast.pipeline'
    | 'pipelines.forecast.best_case'
    | 'pipelines.forecast.commit'
    | 'pipelines.forecast.omitted'
    | 'pipelines.forecast.closed' {
    return `pipelines.forecast.${category}` as
      | 'pipelines.forecast.pipeline'
      | 'pipelines.forecast.best_case'
      | 'pipelines.forecast.commit'
      | 'pipelines.forecast.omitted'
      | 'pipelines.forecast.closed';
  }
}

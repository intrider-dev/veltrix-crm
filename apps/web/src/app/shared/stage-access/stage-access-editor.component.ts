import type { OnInit } from '@angular/core';
import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';

import { ApiClient } from '../../core/api/api-client.service';
import type {
  StageAccessRequest,
  StageAccessRule,
  WorkspaceRoleDefinition,
} from '../../core/api/api.types';
import { I18nService } from '../../core/i18n/i18n.service';
import { WorkspaceStore } from '../../core/workspace/workspace.store';
import { ToastService } from '../feedback/toast.service';
import { ErrorPanelComponent } from '../state/error-panel.component';
import { isStageAccessRoleEditable } from './stage-access-role';

interface StageAccessDraft {
  readonly role: WorkspaceRoleDefinition;
  readonly explicit: boolean;
  readonly canView: boolean;
  readonly canEnter: boolean;
  readonly canLeave: boolean;
}

@Component({
  selector: 'app-stage-access-editor',
  imports: [ErrorPanelComponent, MatButtonModule, MatCheckboxModule],
  template: `
    <section class="access-editor" aria-labelledby="stage-access-title">
      <header>
        <div>
          <h3 id="stage-access-title">{{ i18n.t('stageAccess.title', { name: stageName() }) }}</h3>
          <p>{{ i18n.t('stageAccess.subtitle') }}</p>
        </div>
        <button mat-button type="button" (click)="closed.emit()">
          {{ i18n.t('common.action.close') }}
        </button>
      </header>

      @if (error()) {
        <app-error-panel [error]="error()" (retry)="load()" />
      }

      @if (loading()) {
        <p class="loading" role="status">{{ i18n.t('common.app.loading') }}</p>
      } @else {
        <div class="rule-table" role="table" [attr.aria-label]="i18n.t('stageAccess.tableLabel')">
          <div class="rule-header" role="row">
            <span role="columnheader">{{ i18n.t('stageAccess.role') }}</span>
            <span role="columnheader">{{ i18n.t('stageAccess.restrict') }}</span>
            <span role="columnheader">{{ i18n.t('stageAccess.view') }}</span>
            <span role="columnheader">{{ i18n.t('stageAccess.enter') }}</span>
            <span role="columnheader">{{ i18n.t('stageAccess.leave') }}</span>
          </div>
          @for (draft of drafts(); track draft.role.id; let index = $index) {
            <div class="rule-row" role="row">
              <div role="cell">
                <strong>{{ draft.role.name }}</strong>
                <small>{{ i18n.t(baseRoleKey(draft.role.baseRole)) }}</small>
              </div>
              <mat-checkbox
                role="cell"
                [checked]="draft.explicit"
                [attr.aria-label]="i18n.t('stageAccess.restrictLabel', { role: draft.role.name })"
                (change)="setFlag(index, 'explicit', $event.checked)"
              />
              <mat-checkbox
                role="cell"
                [checked]="draft.canView"
                [disabled]="!draft.explicit"
                [attr.aria-label]="i18n.t('stageAccess.viewLabel', { role: draft.role.name })"
                (change)="setFlag(index, 'canView', $event.checked)"
              />
              <mat-checkbox
                role="cell"
                [checked]="draft.canEnter"
                [disabled]="!draft.explicit"
                [attr.aria-label]="i18n.t('stageAccess.enterLabel', { role: draft.role.name })"
                (change)="setFlag(index, 'canEnter', $event.checked)"
              />
              <mat-checkbox
                role="cell"
                [checked]="draft.canLeave"
                [disabled]="!draft.explicit"
                [attr.aria-label]="i18n.t('stageAccess.leaveLabel', { role: draft.role.name })"
                (change)="setFlag(index, 'canLeave', $event.checked)"
              />
            </div>
          } @empty {
            <p class="empty-state">{{ i18n.t('stageAccess.empty') }}</p>
          }
        </div>
        <p class="inheritance-note">{{ i18n.t('stageAccess.inheritance') }}</p>
        <div class="actions">
          <button mat-flat-button type="button" [disabled]="saving()" (click)="save()">
            {{ i18n.t('common.action.save') }}
          </button>
        </div>
      }
    </section>
  `,
  styles: `
    .access-editor {
      display: flex;
      flex-direction: column;
      gap: var(--space-3);
    }
    header {
      display: flex;
      align-items: flex-end;
      justify-content: space-between;
      gap: var(--space-4);
      padding-block-end: var(--space-3);
      border-bottom: 1px solid var(--color-border-default);
    }
    h3,
    p {
      margin: 0;
    }
    h3 {
      font-size: 1rem;
      font-weight: 600;
      line-height: 1.5rem;
    }
    header p,
    .inheritance-note,
    small {
      color: var(--color-text-secondary);
    }
    header p {
      margin-top: var(--space-1);
      font-size: 0.875rem;
      line-height: 1.25rem;
    }
    .inheritance-note {
      font-size: 0.75rem;
      line-height: 1rem;
    }
    .rule-header,
    .rule-row {
      display: grid;
      grid-template-columns: minmax(12rem, 1fr) repeat(4, minmax(5rem, 0.35fr));
      align-items: center;
      gap: var(--space-4);
      padding-inline: var(--space-4);
    }
    .rule-header {
      padding-block: var(--space-2);
      border-bottom: 1px solid var(--color-border-strong);
      color: var(--color-text-secondary);
      font-size: 0.75rem;
      font-weight: 500;
      line-height: 1rem;
    }
    .rule-row {
      min-height: 3rem;
      border-bottom: 1px solid var(--color-border-subtle);
      background: var(--color-bg-surface);
      font-size: 0.875rem;
    }
    .rule-row > div {
      display: grid;
      gap: var(--space-0-5);
    }
    .rule-row strong {
      font-weight: 500;
    }
    .rule-row small {
      font-size: 0.75rem;
    }
    .rule-row mat-checkbox,
    .rule-header span:not(:first-child) {
      justify-self: center;
    }
    .actions {
      display: flex;
      justify-content: flex-end;
    }
    @media (max-width: 760px) {
      .rule-table {
        overflow-x: auto;
      }
      .rule-header,
      .rule-row {
        min-width: 42rem;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StageAccessEditorComponent implements OnInit {
  private readonly api = inject(ApiClient);
  private readonly workspace = inject(WorkspaceStore);
  private readonly toast = inject(ToastService);

  readonly i18n = inject(I18nService);
  readonly stageId = input.required<string>();
  readonly stageName = input.required<string>();
  readonly kind = input.required<'lead' | 'deal'>();
  readonly closed = output<void>();
  readonly drafts = signal<readonly StageAccessDraft[]>([]);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly error = signal<unknown>(null);

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    const workspaceId = this.workspace.id();
    if (!workspaceId) return;
    this.loading.set(true);
    this.error.set(null);
    try {
      const [roles, rules] = await Promise.all([
        this.api.listWorkspaceRoles(workspaceId),
        this.kind() === 'lead'
          ? this.api.listLeadStageAccess(workspaceId, this.stageId())
          : this.api.listPipelineStageAccess(workspaceId, this.stageId()),
      ]);
      const byRole = new Map(rules.map((rule) => [rule.roleId, rule]));
      this.drafts.set(
        roles
          .filter(isStageAccessRoleEditable)
          .map((role) => stageAccessDraft(role, byRole.get(role.id))),
      );
    } catch (error) {
      this.error.set(error);
    } finally {
      this.loading.set(false);
    }
  }

  setFlag(
    index: number,
    flag: 'explicit' | 'canView' | 'canEnter' | 'canLeave',
    value: boolean,
  ): void {
    this.drafts.update((drafts) =>
      drafts.map((draft, draftIndex) => {
        if (draftIndex !== index) return draft;
        if (flag === 'explicit' && !value) {
          return { ...draft, explicit: false, canView: false, canEnter: false, canLeave: false };
        }
        return { ...draft, [flag]: value };
      }),
    );
  }

  async save(): Promise<void> {
    const workspaceId = this.workspace.id();
    if (!workspaceId) return;
    const body: StageAccessRequest = {
      rules: this.drafts()
        .filter((draft) => draft.explicit)
        .map((draft) => ({
          roleId: draft.role.id,
          canView: draft.canView,
          canEnter: draft.canEnter,
          canLeave: draft.canLeave,
        })),
    };
    this.saving.set(true);
    this.error.set(null);
    try {
      if (this.kind() === 'lead') {
        await this.api.replaceLeadStageAccess(workspaceId, this.stageId(), body);
      } else {
        await this.api.replacePipelineStageAccess(workspaceId, this.stageId(), body);
      }
      this.toast.show({ messageKey: 'stageAccess.saved', messageParams: {} });
      this.closed.emit();
    } catch (error) {
      this.error.set(error);
    } finally {
      this.saving.set(false);
    }
  }

  baseRoleKey(
    role: WorkspaceRoleDefinition['baseRole'],
  ): `members.role.${WorkspaceRoleDefinition['baseRole']}` {
    return `members.role.${role}`;
  }
}

function stageAccessDraft(
  role: WorkspaceRoleDefinition,
  rule: StageAccessRule | undefined,
): StageAccessDraft {
  return {
    role,
    explicit: rule !== undefined,
    canView: rule?.canView ?? false,
    canEnter: rule?.canEnter ?? false,
    canLeave: rule?.canLeave ?? false,
  };
}

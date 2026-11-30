import { DOCUMENT } from '@angular/common';
import type { OnInit } from '@angular/core';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';

import { ApiClient } from '../../core/api/api-client.service';
import type { AuditEvent, WorkspaceMember } from '../../core/api/api.types';
import { Permissions } from '../../core/auth/permissions';
import type { AppMessageKey } from '../../core/i18n/app-message-key';
import { I18nService } from '../../core/i18n/i18n.service';
import { WorkspaceStore } from '../../core/workspace/workspace.store';
import { ErrorPanelComponent } from '../../shared/state/error-panel.component';
import { SettingsSectionHeaderComponent } from '../settings/settings-section-header.component';

@Component({
  selector: 'app-audit-page',
  imports: [ErrorPanelComponent, MatButtonModule, SettingsSectionHeaderComponent],
  template: `
    <section class="settings-section" aria-labelledby="settings-section-title">
      <app-settings-section-header
        [heading]="i18n.t('settings.section.audit.title')"
        [description]="i18n.t('settings.section.audit.description')"
      >
        <button
          mat-stroked-button
          type="button"
          [disabled]="loading() || events().length === 0"
          (click)="exportCsv()"
        >
          {{ i18n.t('settings.section.audit.export') }}
        </button>
      </app-settings-section-header>
      @if (error()) {
        <app-error-panel [error]="error()" (retry)="load()" />
      }
      <div
        class="c-table audit-table"
        role="table"
        [attr.aria-label]="i18n.t('settings.section.audit.title')"
        [attr.aria-busy]="loading()"
      >
        <div class="c-table-head" role="row">
          <span role="columnheader">{{ i18n.t('web.audit.date') }}</span>
          <span role="columnheader">{{ i18n.t('settings.section.audit.who') }}</span>
          <span role="columnheader">{{ i18n.t('web.audit.action') }}</span>
          <span role="columnheader">{{ i18n.t('web.audit.id') }}</span>
        </div>
        @if (loading()) {
          @for (row of [1, 2, 3]; track row) {
            <div class="c-table-row" role="row" aria-hidden="true">
              <span class="skeleton line"></span>
            </div>
          }
        } @else {
          @for (event of events(); track event.id) {
            <article class="c-table-row" role="row">
              <time role="cell" class="tabular strong" [attr.datetime]="event.occurredAt">{{
                i18n.date(event.occurredAt, { dateStyle: 'medium', timeStyle: 'short' })
              }}</time>
              <span role="cell" class="who">
                @if (actorName(event); as name) {
                  <span class="c-avatar" aria-hidden="true">{{ initials(name) }}</span>
                  <span class="ellipsis">{{ name }}</span>
                } @else {
                  <span class="text-secondary">{{ i18n.t('settings.section.audit.system') }}</span>
                }
              </span>
              <span role="cell" class="c-cell-stack">
                <span>{{ auditAction(event.action) }}</span>
                <span>{{ entityType(event.entityType) }}</span>
              </span>
              <code role="cell" class="ellipsis" [attr.title]="event.entityId">{{
                event.entityId
              }}</code>
            </article>
          } @empty {
            <div class="empty-state">{{ i18n.t('web.audit.empty') }}</div>
          }
        }
      </div>
    </section>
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
    .audit-table {
      --table-columns: 9.5rem minmax(0, 13rem) minmax(0, 1fr) 11rem;
    }
    .audit-table .c-table-row {
      min-height: 3.5625rem;
    }
    .strong {
      font-weight: 500;
    }
    .who {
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
    .c-cell-stack > :first-child {
      font-weight: 400;
    }
    code {
      color: var(--color-text-secondary);
      font-size: 0.75rem;
    }
    .skeleton.line {
      height: 1.25rem;
      grid-column: 1 / -1;
    }
    @media (max-width: 760px) {
      .audit-table {
        --table-columns: 6.5rem minmax(0, 1fr);
      }
      .audit-table [role='columnheader']:nth-child(2),
      .audit-table [role='columnheader']:nth-child(4),
      .audit-table .c-table-row > :nth-child(2),
      .audit-table .c-table-row > :nth-child(4) {
        display: none;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AuditPage implements OnInit {
  readonly i18n = inject(I18nService);
  readonly events = signal<readonly AuditEvent[]>([]);
  readonly members = signal<readonly WorkspaceMember[]>([]);
  readonly loading = signal(false);
  readonly error = signal<unknown>(null);
  private readonly api = inject(ApiClient);
  private readonly workspace = inject(WorkspaceStore);
  private readonly permissions = inject(Permissions);
  private readonly document = inject(DOCUMENT);
  private readonly names = computed(
    () => new Map(this.members().map((member) => [member.userId, member.displayName])),
  );
  ngOnInit(): void {
    void this.load();
  }
  async load(): Promise<void> {
    const workspaceId = this.workspace.id();
    if (!workspaceId) return;
    this.loading.set(true);
    this.error.set(null);
    try {
      const members = this.permissions.allows('members.read')
        ? this.api.listMembers(workspaceId).catch(() => [])
        : Promise.resolve([]);
      const [events, people] = await Promise.all([this.api.listAudit(workspaceId), members]);
      this.events.set(events);
      this.members.set(people);
    } catch (error) {
      this.error.set(error);
    } finally {
      this.loading.set(false);
    }
  }
  actorName(event: AuditEvent): string | null {
    if (!event.actorId) return null;
    return this.names().get(event.actorId) ?? event.actorId;
  }
  initials(name: string): string {
    return name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part.charAt(0).toLocaleUpperCase())
      .join('');
  }
  auditAction(action: string): string {
    const key = `web.audit.action.${action}` as AppMessageKey;
    const value = this.i18n.t(key);
    return value === key ? action : value;
  }
  entityType(entity: string): string {
    const key = `web.entity.${entity}` as AppMessageKey;
    const value = this.i18n.t(key);
    return value === key ? entity : value;
  }
  exportCsv(): void {
    const header = [
      this.i18n.t('web.audit.date'),
      this.i18n.t('settings.section.audit.who'),
      this.i18n.t('web.audit.action'),
      this.i18n.t('web.audit.entity'),
      this.i18n.t('web.audit.id'),
    ];
    const rows = this.events().map((event) => [
      event.occurredAt,
      this.actorName(event) ?? this.i18n.t('settings.section.audit.system'),
      this.auditAction(event.action),
      this.entityType(event.entityType),
      event.entityId,
    ]);
    const csv = [header, ...rows]
      .map((row) =>
        row
          .map((cell) => (/^[=+\-@]/.test(cell) ? `'${cell}` : cell))
          .map((cell) => `"${cell.replaceAll('"', '""')}"`)
          .join(','),
      )
      .join('\r\n');
    const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv' }));
    const link = this.document.createElement('a');
    link.href = url;
    link.download = `audit-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }
}

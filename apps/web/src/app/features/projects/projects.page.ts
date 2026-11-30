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
import { FormField, form, maxLength, required } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { MatSelectModule } from '@angular/material/select';
import { RouterLink } from '@angular/router';

import { apiErrorMessage } from '../../core/api/api-error-message';
import type { Project, ProjectInput } from '../../core/api/api.types';
import { Permissions } from '../../core/auth/permissions';
import type { AppMessageKey } from '../../core/i18n/app-message-key';
import { I18nService } from '../../core/i18n/i18n.service';
import { focusAfterNextRender } from '../../shared/a11y/focus-after-render';
import { IconComponent } from '../../shared/icon/icon.component';
import { ErrorPanelComponent } from '../../shared/state/error-panel.component';
import { daysFromToday, initials, pluralKey } from './plural-key';
import { ProjectsStore } from './projects.store';

interface ProjectCreateModel {
  readonly name: string;
  readonly description: string;
  readonly plannedStartDate: string;
  readonly targetEndDate: string;
  readonly visibility: ProjectInput['visibility'];
  readonly ownerUserId: string;
}

type ProjectStatus = ProjectInput['status'];
type StatusFilter = 'open' | 'all' | ProjectStatus;
type BadgeTone = 'critical' | 'attention' | 'positive' | 'neutral';

const OPEN_STATUSES: readonly ProjectStatus[] = ['planned', 'active', 'on_hold'];
const ALL_STATUSES: readonly ProjectStatus[] = [
  'planned',
  'active',
  'on_hold',
  'completed',
  'archived',
];

function emptyModel(): ProjectCreateModel {
  return {
    name: '',
    description: '',
    plannedStartDate: '',
    targetEndDate: '',
    visibility: 'workspace',
    ownerUserId: '',
  };
}

@Component({
  selector: 'app-projects-page',
  imports: [
    CdkTrapFocus,
    ErrorPanelComponent,
    FormField,
    IconComponent,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatMenuModule,
    MatSelectModule,
    RouterLink,
  ],
  providers: [ProjectsStore],
  template: `
    <div class="l-page projects-page">
      <header class="l-page-header">
        <div class="l-page-text">
          <h1>{{ i18n.t('projects.title') }}</h1>
          <p>{{ summary() }}</p>
          @if (behindCount() > 0) {
            <p class="text-critical">
              {{
                i18n.t(plural('projects.summary.behind', behindCount()), { count: behindCount() })
              }}
            </p>
          }
        </div>
        @if (permissions.allows('records.create')) {
          <div class="l-page-actions">
            <button
              #projectCreateTrigger
              class="c-button c-button-primary"
              type="button"
              (click)="openCreate()"
            >
              <app-icon name="add" />{{ i18n.t('projects.add') }}
            </button>
          </div>
        }
      </header>

      <div
        class="l-toolbar projects-toolbar"
        role="toolbar"
        [attr.aria-label]="i18n.t('projects.filter.title')"
      >
        <button class="c-button" type="button" [matMenuTriggerFor]="statusMenu">
          <app-icon name="kanban" />{{
            i18n.t('projects.filter.status', { value: statusFilterLabel() })
          }}
        </button>
        <mat-menu #statusMenu="matMenu">
          @for (option of statusOptions; track option) {
            <button
              mat-menu-item
              type="button"
              role="menuitemradio"
              [attr.aria-checked]="statusFilter() === option"
              (click)="statusFilter.set(option)"
            >
              <span class="menu-check" aria-hidden="true">
                @if (statusFilter() === option) {
                  <app-icon name="check" />
                }
              </span>
              {{ i18n.t(statusFilterKey(option)) }}
            </button>
          }
        </mat-menu>
        <button class="c-button" type="button" [matMenuTriggerFor]="ownerMenu">
          <app-icon name="user" />{{
            i18n.t('projects.filter.owner', { value: ownerFilterLabel() })
          }}
        </button>
        <mat-menu #ownerMenu="matMenu">
          <button
            mat-menu-item
            type="button"
            role="menuitemradio"
            [attr.aria-checked]="ownerFilter() === 'all'"
            (click)="ownerFilter.set('all')"
          >
            <span class="menu-check" aria-hidden="true">
              @if (ownerFilter() === 'all') {
                <app-icon name="check" />
              }
            </span>
            {{ i18n.t('projects.filter.all') }}
          </button>
          @for (member of store.members(); track member.userId) {
            <button
              mat-menu-item
              type="button"
              role="menuitemradio"
              [attr.aria-checked]="ownerFilter() === member.userId"
              (click)="ownerFilter.set(member.userId)"
            >
              <span class="menu-check" aria-hidden="true">
                @if (ownerFilter() === member.userId) {
                  <app-icon name="check" />
                }
              </span>
              {{ member.displayName }}
            </button>
          }
          <button
            mat-menu-item
            type="button"
            role="menuitemradio"
            [attr.aria-checked]="ownerFilter() === 'none'"
            (click)="ownerFilter.set('none')"
          >
            <span class="menu-check" aria-hidden="true">
              @if (ownerFilter() === 'none') {
                <app-icon name="check" />
              }
            </span>
            {{ i18n.t('projects.owner.none') }}
          </button>
        </mat-menu>
        <span class="l-toolbar-spacer"></span>
        <label class="c-search-field">
          <app-icon name="search" />
          <span class="visually-hidden">{{ i18n.t('projects.search') }}</span>
          <input
            type="search"
            [placeholder]="i18n.t('projects.search')"
            [value]="query()"
            (input)="query.set($any($event.target).value)"
          />
        </label>
      </div>

      @if (store.error()) {
        <app-error-panel [error]="store.error()" (retry)="store.load()" />
      }

      <section
        class="c-table project-table"
        [attr.aria-busy]="store.loading()"
        [attr.aria-label]="i18n.t('projects.title')"
      >
        <div class="c-table-head" aria-hidden="true">
          <span>{{ i18n.t('projects.column.project') }}</span>
          <span>{{ i18n.t('projects.column.status') }}</span>
          <span>{{ i18n.t('projects.column.progress') }}</span>
          <span>{{ i18n.t('projects.column.start') }}</span>
          <span>{{ i18n.t('projects.column.due') }}</span>
          <span>{{ i18n.t('projects.column.owner') }}</span>
        </div>
        @if (store.loading() && store.items().length === 0) {
          @for (row of skeletonRows; track row) {
            <div class="c-table-row skeleton-row" aria-hidden="true">
              <span class="skeleton"></span><span class="skeleton"></span
              ><span class="skeleton"></span><span class="skeleton"></span
              ><span class="skeleton"></span><span class="skeleton"></span>
            </div>
          }
        }
        @for (project of visibleProjects(); track project.id) {
          <a class="c-table-row project-row" [routerLink]="['/projects', project.id]">
            <span class="c-cell-stack">
              <span>{{ project.name }}</span>
              <span>{{ caption(project) }}</span>
            </span>
            <span class="cell" [attr.data-label]="i18n.t('projects.column.status')">
              <span class="c-badge" [class]="'c-badge c-badge-' + badgeTone(project)">
                @if (isBehind(project)) {
                  <app-icon name="alert" />
                }
                {{ i18n.t(badgeKey(project)) }}
              </span>
            </span>
            <span class="cell progress-cell" [attr.data-label]="i18n.t('projects.column.progress')">
              @if (store.progress()[project.id]; as progress) {
                @if (progress.total > 0) {
                  <span
                    class="progress-track"
                    role="img"
                    [attr.aria-label]="
                      i18n.t(plural('projects.progress.label', progress.total), {
                        done: progress.done,
                        total: progress.total,
                      })
                    "
                  >
                    <span
                      class="progress-value"
                      [class.critical]="isBehind(project)"
                      [style.width.%]="percent(progress.done, progress.total)"
                    ></span>
                  </span>
                  <span class="text-secondary tabular progress-pct" aria-hidden="true"
                    >{{ percent(progress.done, progress.total) }}&nbsp;%</span
                  >
                } @else {
                  <span class="text-tertiary">{{ i18n.t('projects.progress.none') }}</span>
                }
              } @else {
                <span class="text-tertiary">—</span>
              }
            </span>
            <span class="cell tabular" [attr.data-label]="i18n.t('projects.column.start')">
              @if (project.plannedStartDate) {
                <time [attr.datetime]="project.plannedStartDate">{{
                  shortDate(project.plannedStartDate)
                }}</time>
              } @else {
                <span class="text-tertiary">—</span>
              }
            </span>
            <span
              class="cell tabular due-cell"
              [class.text-critical]="isBehind(project)"
              [attr.data-label]="i18n.t('projects.column.due')"
            >
              @if (project.targetEndDate) {
                <time [attr.datetime]="project.targetEndDate">{{
                  shortDate(project.targetEndDate)
                }}</time>
              } @else {
                <span class="text-tertiary">—</span>
              }
            </span>
            <span class="cell owner-cell" [attr.data-label]="i18n.t('projects.column.owner')">
              @if (ownerName(project); as name) {
                <span class="c-avatar" aria-hidden="true">{{ initialsOf(name) }}</span>
                <span class="owner-name">{{ name }}</span>
              } @else {
                <span class="text-tertiary">{{ i18n.t('projects.owner.none') }}</span>
              }
            </span>
          </a>
        } @empty {
          @if (!store.loading()) {
            <div class="table-empty">
              @if (store.items().length === 0) {
                <p>{{ i18n.t('projects.empty') }}</p>
              } @else {
                <p>{{ i18n.t('projects.emptyFiltered') }}</p>
                <button class="c-button" type="button" (click)="resetFilters()">
                  {{ i18n.t('projects.filter.reset') }}
                </button>
              }
            </div>
          }
        }
      </section>
      @if (store.nextCursor()) {
        <button
          class="c-button c-button-ghost load-more"
          type="button"
          [disabled]="store.loading()"
          (click)="store.load(false)"
        >
          {{ i18n.t('projects.loadMore') }}
        </button>
      }
    </div>

    @if (createOpen()) {
      <button
        class="entity-drawer-scrim"
        type="button"
        (click)="closeCreate()"
        [attr.aria-label]="i18n.t('common.action.close')"
      ></button>
      <aside
        class="entity-create-drawer project-drawer"
        role="dialog"
        aria-modal="true"
        cdkTrapFocus
        [cdkTrapFocusAutoCapture]="true"
        aria-labelledby="project-create-title"
      >
        <header>
          <h2 id="project-create-title">{{ i18n.t('projects.createTitle') }}</h2>
          <button
            mat-icon-button
            type="button"
            (click)="closeCreate()"
            [attr.aria-label]="i18n.t('common.action.close')"
          >
            <app-icon name="close" />
          </button>
        </header>
        <form class="entity-create-form" (submit)="create($event)" novalidate>
          <div class="entity-create-body">
            <mat-form-field appearance="outline">
              <mat-label>{{ i18n.t('common.field.name') }}</mat-label>
              <input
                #projectNameInput
                matInput
                [formField]="projectForm.name"
                [attr.aria-invalid]="createAttempted() && projectForm.name().invalid()"
                [attr.aria-describedby]="
                  createAttempted() && projectForm.name().invalid() ? 'project-name-error' : null
                "
              />
            </mat-form-field>
            @if (createAttempted() && projectForm.name().invalid()) {
              <p class="field-error" id="project-name-error" role="alert">
                {{ i18n.t('common.validation.name') }}
              </p>
            }
            <mat-form-field appearance="outline"
              ><mat-label>{{ i18n.t('projects.description') }}</mat-label
              ><textarea
                matInput
                rows="4"
                [formField]="projectForm.description"
                [attr.aria-invalid]="createAttempted() && projectForm.description().invalid()"
                [attr.aria-describedby]="
                  createAttempted() && projectForm.description().invalid()
                    ? 'project-description-error'
                    : null
                "
              ></textarea>
            </mat-form-field>
            @if (createAttempted() && projectForm.description().invalid()) {
              <p class="field-error" id="project-description-error" role="alert">
                {{ i18n.t('projects.error.descriptionLength') }}
              </p>
            }
            <mat-form-field appearance="outline"
              ><mat-label>{{ i18n.t('projects.plannedStart') }}</mat-label
              ><input
                matInput
                type="date"
                [formField]="projectForm.plannedStartDate"
                [attr.aria-invalid]="dateRangeInvalid() ? 'true' : null"
                [attr.aria-describedby]="dateRangeInvalid() ? 'project-date-error' : null"
            /></mat-form-field>
            <mat-form-field appearance="outline"
              ><mat-label>{{ i18n.t('projects.targetEnd') }}</mat-label
              ><input
                matInput
                type="date"
                [formField]="projectForm.targetEndDate"
                [attr.aria-invalid]="dateRangeInvalid() ? 'true' : null"
                [attr.aria-describedby]="dateRangeInvalid() ? 'project-date-error' : null"
            /></mat-form-field>
            <mat-form-field appearance="outline">
              <mat-label>{{ i18n.t('projects.owner.title') }}</mat-label>
              <mat-select panelClass="crm-select-panel" [formField]="projectForm.ownerUserId">
                <mat-option value="">{{ i18n.t('projects.owner.none') }}</mat-option>
                @for (member of store.members(); track member.userId) {
                  <mat-option [value]="member.userId">{{ member.displayName }}</mat-option>
                }
              </mat-select>
            </mat-form-field>
            <mat-form-field appearance="outline">
              <mat-label>{{ i18n.t('projects.visibility.title') }}</mat-label>
              <mat-select panelClass="crm-select-panel" [formField]="projectForm.visibility">
                <mat-option value="workspace">{{
                  i18n.t('projects.visibility.workspace')
                }}</mat-option>
                <mat-option value="restricted">{{
                  i18n.t('projects.visibility.restricted')
                }}</mat-option>
              </mat-select>
            </mat-form-field>
            @if (createError()) {
              <div class="form-error" id="project-date-error" role="alert">
                {{ createError() }}
              </div>
            }
          </div>
          <footer class="entity-create-actions">
            <button class="c-button" type="button" (click)="closeCreate()">
              {{ i18n.t('common.action.cancel') }}
            </button>
            <button
              class="c-button c-button-primary"
              type="submit"
              [disabled]="store.saving()"
              [attr.aria-busy]="store.saving()"
            >
              {{ i18n.t('common.action.create') }}
            </button>
          </footer>
        </form>
      </aside>
    }
  `,
  styleUrl: './projects.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectsPage implements OnInit {
  readonly store = inject(ProjectsStore);
  readonly i18n = inject(I18nService);
  readonly permissions = inject(Permissions);
  readonly createOpen = signal(false);
  readonly createError = signal<string | null>(null);
  readonly dateRangeInvalid = signal(false);
  readonly createAttempted = signal(false);
  readonly query = signal('');
  readonly statusFilter = signal<StatusFilter>('open');
  /** 'all', 'none' or a user id. */
  readonly ownerFilter = signal<string>('all');
  readonly statusOptions: readonly StatusFilter[] = ['open', 'all', ...ALL_STATUSES];
  readonly skeletonRows = [0, 1, 2, 3];
  readonly projectModel = signal<ProjectCreateModel>(emptyModel());
  readonly projectForm = form(this.projectModel, (schema) => {
    required(schema.name);
    maxLength(schema.name, 200);
    maxLength(schema.description, 20_000);
  });
  readonly projectCreateTrigger = viewChild<ElementRef<HTMLButtonElement>>('projectCreateTrigger');
  readonly projectNameInput = viewChild<ElementRef<HTMLInputElement>>('projectNameInput');
  private readonly injector = inject(Injector);

  readonly memberNames = computed(
    () => new Map(this.store.members().map((member) => [member.userId, member.displayName])),
  );
  readonly openProjects = computed(() =>
    this.store.items().filter((project) => OPEN_STATUSES.includes(project.status)),
  );
  readonly behindCount = computed(
    () => this.openProjects().filter((project) => this.isBehind(project)).length,
  );
  readonly summary = computed(() => {
    const count = this.openProjects().length;
    if (count === 0) return this.i18n.t('projects.summary.none');
    const label = this.store.nextCursor() ? `${count}+` : String(count);
    return this.i18n.t(this.plural('projects.summary.open', count), { count: label });
  });
  readonly visibleProjects = computed(() => {
    const locale = this.i18n.locale();
    const query = this.query().trim().toLocaleLowerCase(locale);
    const status = this.statusFilter();
    const owner = this.ownerFilter();
    return this.store.items().filter((project) => {
      if (status === 'open' && !OPEN_STATUSES.includes(project.status)) return false;
      if (status !== 'open' && status !== 'all' && project.status !== status) return false;
      if (owner === 'none' && project.ownerUserId) return false;
      if (owner !== 'all' && owner !== 'none' && project.ownerUserId !== owner) return false;
      if (!query) return true;
      return `${project.name} ${project.description}`.toLocaleLowerCase(locale).includes(query);
    });
  });
  readonly statusFilterLabel = computed(() =>
    this.i18n.t(this.statusFilterKey(this.statusFilter())).toLocaleLowerCase(this.i18n.locale()),
  );
  readonly ownerFilterLabel = computed(() => {
    const owner = this.ownerFilter();
    if (owner === 'all') return this.i18n.t('projects.filter.all');
    if (owner === 'none') return this.i18n.t('projects.owner.none').toLocaleLowerCase();
    return this.memberNames().get(owner) ?? this.i18n.t('projects.filter.all');
  });

  ngOnInit(): void {
    void this.store.load();
  }

  plural(base: string, count: number): AppMessageKey {
    return pluralKey(this.i18n.locale(), base, count);
  }

  statusFilterKey(option: StatusFilter): AppMessageKey {
    if (option === 'open') return 'projects.filter.open';
    if (option === 'all') return 'projects.filter.all';
    return `projects.status.${option}`;
  }

  isBehind(project: Project): boolean {
    return (
      OPEN_STATUSES.includes(project.status) &&
      Boolean(project.targetEndDate) &&
      daysFromToday(project.targetEndDate!) < 0
    );
  }

  badgeTone(project: Project): BadgeTone {
    if (this.isBehind(project)) return 'critical';
    if (project.status === 'active') return 'positive';
    if (project.status === 'on_hold') return 'attention';
    return 'neutral';
  }

  badgeKey(project: Project): AppMessageKey {
    return this.isBehind(project) ? 'projects.health.behind' : `projects.status.${project.status}`;
  }

  caption(project: Project): string {
    const firstLine = project.description.split('\n', 1)[0]?.trim();
    return firstLine || this.i18n.t(`projects.visibility.${project.visibility}`);
  }

  ownerName(project: Project): string | null {
    return project.ownerUserId ? (this.memberNames().get(project.ownerUserId) ?? null) : null;
  }

  initialsOf(name: string): string {
    return initials(name);
  }

  percent(done: number, total: number): number {
    return total > 0 ? Math.round((done / total) * 100) : 0;
  }

  shortDate(value: string): string {
    const date = new Date(`${value.slice(0, 10)}T12:00:00`);
    const sameYear = date.getFullYear() === new Date().getFullYear();
    return new Intl.DateTimeFormat(this.i18n.locale(), {
      day: 'numeric',
      month: 'short',
      ...(sameYear ? {} : { year: 'numeric' }),
    }).format(date);
  }

  resetFilters(): void {
    this.query.set('');
    this.statusFilter.set('all');
    this.ownerFilter.set('all');
  }

  openCreate(): void {
    this.createError.set(null);
    this.dateRangeInvalid.set(false);
    this.createAttempted.set(false);
    this.createOpen.set(true);
    focusAfterNextRender(this.injector, () => this.projectNameInput()?.nativeElement);
  }

  closeCreate(): void {
    this.createOpen.set(false);
    this.createError.set(null);
    this.dateRangeInvalid.set(false);
    this.createAttempted.set(false);
    focusAfterNextRender(this.injector, () => this.projectCreateTrigger()?.nativeElement);
  }

  @HostListener('document:keydown.escape')
  closeCreateFromKeyboard(): void {
    if (this.createOpen()) this.closeCreate();
  }

  async create(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    this.createError.set(null);
    this.dateRangeInvalid.set(false);
    this.createAttempted.set(true);
    this.projectModel.update((value) => ({
      ...value,
      name: value.name.trim(),
      description: value.description.trim(),
    }));
    if (this.projectForm().invalid()) {
      this.projectForm.name().markAsTouched();
      this.projectForm.description().markAsTouched();
      return;
    }
    const value = this.projectModel();
    if (
      value.plannedStartDate &&
      value.targetEndDate &&
      value.plannedStartDate > value.targetEndDate
    ) {
      this.dateRangeInvalid.set(true);
      this.createError.set(this.i18n.t('projects.error.dateRange'));
      return;
    }
    try {
      const created = await this.store.create({
        name: value.name,
        description: value.description,
        status: 'planned',
        visibility: value.visibility,
        plannedStartDate: value.plannedStartDate || null,
        targetEndDate: value.targetEndDate || null,
        ownerUserId: value.ownerUserId || null,
      });
      if (!created) {
        this.createError.set(this.i18n.t('projects.error.workspaceRequired'));
        return;
      }
      this.closeCreate();
      this.projectModel.set(emptyModel());
    } catch (error) {
      this.createError.set(apiErrorMessage(this.i18n, error, 'validation'));
    }
  }
}

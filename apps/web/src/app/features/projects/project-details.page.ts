import { CdkTrapFocus } from '@angular/cdk/a11y';
import { NgTemplateOutlet } from '@angular/common';
import type { ElementRef, OnInit } from '@angular/core';
import {
  ChangeDetectionStrategy,
  Component,
  HostListener,
  Injector,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { FormField, form, maxLength, required } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { MatSelectModule } from '@angular/material/select';
import { Router, RouterLink } from '@angular/router';

import type {
  Activity,
  ProjectAssignment,
  ProjectAssignmentInput,
  ProjectInput,
} from '../../core/api/api.types';
import type { AppMessageKey } from '../../core/i18n/app-message-key';
import { I18nService } from '../../core/i18n/i18n.service';
import { focusAfterNextRender } from '../../shared/a11y/focus-after-render';
import { AttachmentPanelComponent } from '../../shared/attachments/attachment-panel.component';
import type { IconName } from '../../shared/icon/icon.component';
import { IconComponent } from '../../shared/icon/icon.component';
import { ErrorPanelComponent } from '../../shared/state/error-panel.component';
import { daysFromToday, pluralKey } from './plural-key';
import { ProjectDetailsStore } from './project-details.store';

interface ProjectEditorModel {
  readonly name: string;
  readonly description: string;
  readonly status: ProjectInput['status'];
  readonly visibility: ProjectInput['visibility'];
  readonly ownerUserId: string;
  readonly plannedStartDate: string;
  readonly targetEndDate: string;
}

type EntryType = Activity['type'];

interface EntryModel {
  readonly text: string;
  readonly dueAt: string;
  readonly assigneeId: string;
  readonly priority: 'low' | 'normal' | 'high';
}

interface AssignmentEditorModel {
  readonly kind: ProjectAssignmentInput['kind'];
  readonly subjectType: ProjectAssignmentInput['subjectType'];
  readonly subjectId: string;
}

type ProjectTab = 'tasks' | 'feed' | 'files';

const ACTIVITY_PAGE_LIMIT = 100;
const TITLE_LIMIT = 200;
const ENTRY_ICONS: Record<EntryType, IconName> = {
  task: 'activity',
  call: 'phone',
  meeting: 'users',
  note: 'file',
};

function emptyEntry(): EntryModel {
  return { text: '', dueAt: '', assigneeId: '', priority: 'normal' };
}

@Component({
  selector: 'app-project-details-page',
  imports: [
    AttachmentPanelComponent,
    CdkTrapFocus,
    ErrorPanelComponent,
    FormField,
    IconComponent,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatMenuModule,
    MatSelectModule,
    NgTemplateOutlet,
    RouterLink,
  ],
  providers: [ProjectDetailsStore],
  templateUrl: './project-details.page.html',
  styleUrl: './project-details.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectDetailsPage implements OnInit {
  readonly id = input.required<string>();
  readonly store = inject(ProjectDetailsStore);
  readonly i18n = inject(I18nService);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);

  readonly tabs: readonly ProjectTab[] = ['tasks', 'feed', 'files'];
  readonly entryTypes: readonly EntryType[] = ['note', 'call', 'meeting', 'task'];
  readonly tab = signal<ProjectTab>('tasks');
  readonly entryType = signal<EntryType>('note');
  readonly editOpen = signal(false);
  readonly teamFormOpen = signal(false);
  readonly editTrigger = viewChild<ElementRef<HTMLButtonElement>>('editTrigger');
  readonly editNameInput = viewChild<ElementRef<HTMLInputElement>>('editNameInput');

  readonly projectModel = signal<ProjectEditorModel>({
    name: '',
    description: '',
    status: 'planned',
    visibility: 'workspace',
    ownerUserId: '',
    plannedStartDate: '',
    targetEndDate: '',
  });
  readonly projectForm = form(this.projectModel, (schema) => {
    required(schema.name);
    maxLength(schema.name, 200);
    maxLength(schema.description, 20_000);
  });
  readonly entryModel = signal<EntryModel>(emptyEntry());
  readonly entryForm = form(this.entryModel, (schema) => required(schema.text));
  readonly assignmentModel = signal<AssignmentEditorModel>({
    kind: 'responsible',
    subjectType: 'user',
    subjectId: '',
  });
  readonly assignmentForm = form(this.assignmentModel, (schema) => required(schema.subjectId));

  readonly memberNames = computed(
    () => new Map(this.store.members().map((member) => [member.userId, member.displayName])),
  );
  readonly tasks = computed(() => this.store.activities().filter((item) => item.type === 'task'));
  readonly openTasks = computed(() =>
    this.tasks()
      .filter((item) => item.status === 'open')
      .sort((a, b) => (a.dueAt ?? '9999').localeCompare(b.dueAt ?? '9999')),
  );
  readonly doneTasks = computed(() =>
    this.tasks()
      .filter((item) => item.status !== 'open')
      .sort((a, b) => (b.completedAt ?? b.occurredAt).localeCompare(a.completedAt ?? a.occurredAt)),
  );
  readonly feed = computed(() =>
    this.store
      .activities()
      .filter((item) => item.type !== 'task')
      .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt)),
  );
  readonly progress = computed(() => {
    if (this.store.activities().length >= ACTIVITY_PAGE_LIMIT) return null;
    const counted = this.tasks().filter((item) => item.status !== 'cancelled');
    return {
      done: counted.filter((item) => item.status === 'completed').length,
      total: counted.length,
    };
  });
  readonly dueDays = computed(() => {
    const project = this.store.project();
    return project?.targetEndDate ? daysFromToday(project.targetEndDate) : null;
  });
  readonly ownerName = computed(() => {
    const ownerId = this.store.project()?.ownerUserId;
    return ownerId ? (this.memberNames().get(ownerId) ?? null) : null;
  });
  readonly isClosed = computed(() => {
    const status = this.store.project()?.status;
    return status === 'completed' || status === 'archived';
  });

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    await this.store.load(this.id());
    this.resetEditor();
  }

  plural(base: string, count: number): AppMessageKey {
    return pluralKey(this.i18n.locale(), base, count);
  }

  statusKey(status: ProjectInput['status']): AppMessageKey {
    return `projects.status.${status}`;
  }

  visibilityKey(visibility: ProjectInput['visibility']): AppMessageKey {
    return `projects.visibility.${visibility}`;
  }

  tabKey(tab: ProjectTab): AppMessageKey {
    return `projects.tab.${tab}`;
  }

  tabCount(tab: ProjectTab): number | null {
    if (tab === 'tasks') return this.tasks().length;
    if (tab === 'feed') return this.feed().length;
    return null;
  }

  entryTypeKey(type: EntryType): AppMessageKey {
    return `activities.activity.${type}`;
  }

  entryIcon(type: EntryType): IconName {
    return ENTRY_ICONS[type];
  }

  percent(done: number, total: number): number {
    return total > 0 ? Math.round((done / total) * 100) : 0;
  }

  longDate(value: string): string {
    const date = new Date(`${value.slice(0, 10)}T12:00:00`);
    const sameYear = date.getFullYear() === new Date().getFullYear();
    return new Intl.DateTimeFormat(this.i18n.locale(), {
      day: 'numeric',
      month: 'long',
      ...(sameYear ? {} : { year: 'numeric' }),
    }).format(date);
  }

  shortDate(value: string): string {
    const date = new Date(value);
    const sameYear = date.getFullYear() === new Date().getFullYear();
    return this.i18n.date(date, {
      day: 'numeric',
      month: 'short',
      ...(sameYear ? {} : { year: 'numeric' }),
    });
  }

  memberName(userId: string | null | undefined): string | null {
    return userId ? (this.memberNames().get(userId) ?? null) : null;
  }

  assignmentKindKey(assignment: ProjectAssignment): AppMessageKey {
    return assignment.kind === 'responsible'
      ? 'projects.assignments.responsible'
      : 'projects.assignments.watcher';
  }

  selectTab(tab: ProjectTab): void {
    this.tab.set(tab);
  }

  onTabKeydown(event: KeyboardEvent): void {
    const index = this.tabs.indexOf(this.tab());
    const count = this.tabs.length;
    const targets: Record<string, number> = {
      ArrowRight: (index + 1) % count,
      ArrowLeft: (index - 1 + count) % count,
      Home: 0,
      End: count - 1,
    };
    const next = targets[event.key];
    if (next === undefined) return;
    event.preventDefault();
    this.tab.set(this.tabs[next]);
    const list = (event.currentTarget as HTMLElement).parentElement;
    list?.querySelectorAll<HTMLElement>('[role="tab"]')[next]?.focus();
  }

  openEdit(): void {
    this.resetEditor();
    this.editOpen.set(true);
    focusAfterNextRender(this.injector, () => this.editNameInput()?.nativeElement);
  }

  closeEdit(): void {
    this.editOpen.set(false);
    focusAfterNextRender(this.injector, () => this.editTrigger()?.nativeElement);
  }

  @HostListener('document:keydown.escape')
  closeEditFromKeyboard(): void {
    if (this.editOpen()) this.closeEdit();
  }

  async save(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (this.projectForm().invalid()) {
      this.projectForm.name().markAsTouched();
      return;
    }
    const value = this.projectModel();
    try {
      await this.store.save({
        name: value.name.trim(),
        description: value.description.trim(),
        status: value.status,
        visibility: value.visibility,
        plannedStartDate: value.plannedStartDate || null,
        targetEndDate: value.targetEndDate || null,
        ownerUserId: value.ownerUserId || null,
      });
      this.closeEdit();
    } catch {
      // The store exposes the error and the conflict banner.
    }
  }

  async setStatus(status: ProjectInput['status']): Promise<void> {
    const project = this.store.project();
    if (!project) return;
    try {
      await this.store.save({
        name: project.name,
        description: project.description,
        status,
        visibility: project.visibility,
        plannedStartDate: project.plannedStartDate ?? null,
        targetEndDate: project.targetEndDate ?? null,
        ownerUserId: project.ownerUserId ?? null,
      });
      this.resetEditor();
    } catch {
      // The store exposes the error and the conflict banner.
    }
  }

  async submitEntry(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    const value = this.entryModel();
    const text = value.text.trim();
    if (!text) {
      this.entryForm.text().markAsTouched();
      return;
    }
    const [firstLine, ...rest] = text.split('\n');
    const title = firstLine.trim().slice(0, TITLE_LIMIT);
    const overflow = firstLine.trim().length > TITLE_LIMIT ? firstLine.trim() : '';
    const body = (overflow ? [overflow, ...rest] : rest).join('\n').trim();
    const type = this.entryType();
    try {
      await this.store.addActivity({
        type,
        title,
        body: body || null,
        relatedType: 'project',
        relatedId: this.id(),
        assigneeId: type === 'task' ? value.assigneeId || null : null,
        priority: type === 'task' ? value.priority : 'normal',
        dueAt: type === 'task' && value.dueAt ? new Date(value.dueAt).toISOString() : null,
      });
      this.entryModel.set(emptyEntry());
      if (type !== 'task' && this.tab() === 'tasks') this.tab.set('feed');
    } catch {
      // The store exposes the error.
    }
  }

  async completeTask(task: Activity): Promise<void> {
    try {
      await this.store.completeTask(task);
    } catch {
      // The store exposes the error.
    }
  }

  async addAssignment(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (this.assignmentForm().invalid()) {
      this.assignmentForm.subjectId().markAsTouched();
      return;
    }
    try {
      await this.store.addAssignment(this.assignmentModel());
      this.assignmentModel.update((current) => ({ ...current, subjectId: '' }));
    } catch {
      // The store exposes the error and the conflict banner.
    }
  }

  async removeAssignment(id: string): Promise<void> {
    try {
      await this.store.removeAssignment(id);
    } catch {
      // The store exposes the error and the conflict banner.
    }
  }

  async deleteProject(): Promise<void> {
    if (!window.confirm(this.i18n.t('projects.deleteConfirm'))) return;
    try {
      await this.store.remove();
      await this.router.navigateByUrl('/projects');
    } catch {
      // The store exposes the error.
    }
  }

  private resetEditor(): void {
    const project = this.store.project();
    if (!project) return;
    this.projectModel.set({
      name: project.name,
      description: project.description,
      status: project.status,
      visibility: project.visibility,
      ownerUserId: project.ownerUserId ?? '',
      plannedStartDate: project.plannedStartDate ?? '',
      targetEndDate: project.targetEndDate ?? '',
    });
  }
}

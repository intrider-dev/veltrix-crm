import { inject, Injectable, signal } from '@angular/core';

import { ApiClient } from '../../core/api/api-client.service';
import type { Project, ProjectInput, WorkspaceMember } from '../../core/api/api.types';
import { WorkspaceStore } from '../../core/workspace/workspace.store';

/** The activity list endpoint returns at most this many rows per record. */
const ACTIVITY_PAGE_LIMIT = 100;
const PROGRESS_CONCURRENCY = 4;

export interface ProjectProgress {
  readonly done: number;
  readonly total: number;
}

@Injectable()
export class ProjectsStore {
  private readonly api = inject(ApiClient);
  private readonly workspace = inject(WorkspaceStore);

  readonly items = signal<readonly Project[]>([]);
  readonly members = signal<readonly WorkspaceMember[]>([]);
  /** Task progress per project; missing while loading, null when it cannot be counted. */
  readonly progress = signal<Readonly<Record<string, ProjectProgress | null>>>({});
  readonly nextCursor = signal<string | null>(null);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly error = signal<unknown>(null);

  async load(reset = true): Promise<void> {
    const workspaceId = this.workspace.id();
    if (!workspaceId || this.loading()) return;
    this.loading.set(true);
    this.error.set(null);
    try {
      const [page, members] = await Promise.all([
        this.api.listProjects(workspaceId, {
          cursor: reset ? undefined : (this.nextCursor() ?? undefined),
          limit: 25,
        }),
        reset || this.members().length === 0
          ? this.api.listMembers(workspaceId).catch(() => this.members())
          : Promise.resolve(this.members()),
      ]);
      this.items.update((items) => (reset ? page.items : [...items, ...page.items]));
      this.members.set(members.filter((member) => member.status === 'active'));
      this.nextCursor.set(page.nextCursor ?? null);
      void this.loadProgress(workspaceId, page.items);
    } catch (error) {
      this.error.set(error);
    } finally {
      this.loading.set(false);
    }
  }

  async create(input: ProjectInput): Promise<boolean> {
    const workspaceId = this.workspace.id();
    if (!workspaceId) return false;
    this.saving.set(true);
    try {
      const project = await this.api.createProject(workspaceId, input);
      this.items.update((items) => [project, ...items]);
      this.progress.update((value) => ({ ...value, [project.id]: { done: 0, total: 0 } }));
      return true;
    } finally {
      this.saving.set(false);
    }
  }

  private async loadProgress(workspaceId: string, projects: readonly Project[]): Promise<void> {
    const queue = [...projects];
    const worker = async (): Promise<void> => {
      for (let project = queue.shift(); project; project = queue.shift()) {
        let result: ProjectProgress | null = null;
        try {
          const activities = await this.api.listActivities(workspaceId, 'project', project.id);
          // A full page may hide older tasks, so the share would be a guess.
          if (activities.length < ACTIVITY_PAGE_LIMIT) {
            const tasks = activities.filter((item) => item.type === 'task');
            result = {
              done: tasks.filter((item) => item.status === 'completed').length,
              total: tasks.filter((item) => item.status !== 'cancelled').length,
            };
          }
        } catch {
          result = null;
        }
        const id = project.id;
        this.progress.update((value) => ({ ...value, [id]: result }));
      }
    };
    await Promise.all(Array.from({ length: PROGRESS_CONCURRENCY }, () => worker()));
  }
}

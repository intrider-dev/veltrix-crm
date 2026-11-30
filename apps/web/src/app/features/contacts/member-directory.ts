import { computed, effect, inject, Injectable, signal } from '@angular/core';

import { ApiClient } from '../../core/api/api-client.service';
import type { WorkspaceMember } from '../../core/api/api.types';
import { Permissions } from '../../core/auth/permissions';
import { WorkspaceStore } from '../../core/workspace/workspace.store';

/**
 * Resolves owner and author ids to member names for the client screens.
 * Members are read once per workspace and only when the role may list them.
 */
@Injectable({ providedIn: 'root' })
export class MemberDirectory {
  private readonly api = inject(ApiClient);
  private readonly workspace = inject(WorkspaceStore);
  private readonly permissions = inject(Permissions);
  private loadedFor: string | null = null;

  readonly members = signal<readonly WorkspaceMember[]>([]);
  private readonly byUserId = computed(
    () => new Map(this.members().map((member) => [member.userId, member])),
  );

  constructor() {
    effect(() => {
      const workspaceId = this.workspace.id();
      if (workspaceId !== this.loadedFor) void this.load(workspaceId);
    });
  }

  name(userId: string | null | undefined): string | null {
    if (!userId) return null;
    return this.byUserId().get(userId)?.displayName ?? null;
  }

  initials(name: string | null | undefined): string {
    if (!name) return '';
    const parts = name.trim().split(/\s+/).filter(Boolean);
    return parts
      .slice(0, 2)
      .map((part) => part.charAt(0).toLocaleUpperCase())
      .join('');
  }

  private async load(workspaceId: string | null): Promise<void> {
    this.loadedFor = workspaceId;
    this.members.set([]);
    if (!workspaceId || !this.permissions.allows('members.read')) return;
    try {
      const members = await this.api.listMembers(workspaceId);
      if (this.loadedFor === workspaceId) this.members.set(members);
    } catch {
      // Names fall back to a dash; the record itself stays usable.
    }
  }
}

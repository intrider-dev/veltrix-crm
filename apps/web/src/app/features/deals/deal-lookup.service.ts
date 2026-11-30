import { inject, Injectable, signal } from '@angular/core';

import { ApiClient } from '../../core/api/api-client.service';
import type { ContactDetails, ReferenceUser } from '../../core/api/api.types';
import { WorkspaceStore } from '../../core/workspace/workspace.store';

/**
 * Deals carry only ids for the company, contact and owner. This resolves them to names
 * once per workspace and keeps the answers for the lifetime of the page.
 */
@Injectable()
export class DealLookupService {
  private readonly api = inject(ApiClient);
  private readonly workspace = inject(WorkspaceStore);
  private workspaceId: string | null = null;
  private usersPromise: Promise<void> | null = null;
  private readonly pendingCompanies = new Set<string>();
  private readonly pendingContacts = new Set<string>();

  readonly users = signal<readonly ReferenceUser[]>([]);
  readonly companies = signal<Readonly<Record<string, string>>>({});
  readonly contacts = signal<Readonly<Record<string, ContactDetails>>>({});

  userName(userId: string | null | undefined): string | null {
    if (!userId) return null;
    return this.users().find((user) => user.userId === userId)?.displayName ?? null;
  }

  companyName(companyId: string | null | undefined): string | null {
    return companyId ? (this.companies()[companyId] ?? null) : null;
  }

  contact(contactId: string | null | undefined): ContactDetails | null {
    return contactId ? (this.contacts()[contactId] ?? null) : null;
  }

  rememberCompany(companyId: string, name: string): void {
    this.companies.update((items) => ({ ...items, [companyId]: name }));
  }

  async loadUsers(): Promise<void> {
    const workspaceId = this.reset();
    if (!workspaceId) return;
    this.usersPromise ??= this.api
      .listReferenceUsers(workspaceId)
      .then((users) => {
        if (this.workspaceId === workspaceId) this.users.set(users);
      })
      .catch(() => {
        // Names are a convenience: initials fall back to nothing rather than blocking the board.
      });
    await this.usersPromise;
  }

  async ensureCompanies(ids: readonly (string | null | undefined)[]): Promise<void> {
    const workspaceId = this.reset();
    if (!workspaceId) return;
    const known = this.companies();
    const missing = [...new Set(ids.filter((id): id is string => !!id))].filter(
      (id) => !(id in known) && !this.pendingCompanies.has(id),
    );
    if (!missing.length) return;
    missing.forEach((id) => this.pendingCompanies.add(id));
    const results = await Promise.all(
      missing.map((id) =>
        this.api
          .getCompany(workspaceId, id)
          .then((response) => [id, response.body.name] as const)
          .catch(() => null),
      ),
    );
    missing.forEach((id) => this.pendingCompanies.delete(id));
    if (this.workspaceId !== workspaceId) return;
    const found = results.filter((entry): entry is readonly [string, string] => entry !== null);
    if (found.length) {
      this.companies.update((items) => ({ ...items, ...Object.fromEntries(found) }));
    }
  }

  async ensureContact(contactId: string | null | undefined): Promise<void> {
    const workspaceId = this.reset();
    if (!workspaceId || !contactId) return;
    if (this.contacts()[contactId] || this.pendingContacts.has(contactId)) return;
    this.pendingContacts.add(contactId);
    try {
      const response = await this.api.getContact(workspaceId, contactId);
      if (this.workspaceId === workspaceId) {
        this.contacts.update((items) => ({ ...items, [contactId]: response.body }));
      }
    } catch {
      // A contact the user cannot read stays unnamed.
    } finally {
      this.pendingContacts.delete(contactId);
    }
  }

  private reset(): string | null {
    const workspaceId = this.workspace.id();
    if (workspaceId !== this.workspaceId) {
      this.workspaceId = workspaceId;
      this.usersPromise = null;
      this.users.set([]);
      this.companies.set({});
      this.contacts.set({});
    }
    return workspaceId;
  }
}

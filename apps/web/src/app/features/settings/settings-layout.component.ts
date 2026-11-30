import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

import type { Permission } from '../../core/api/api.types';
import { Permissions } from '../../core/auth/permissions';
import type { AppMessageKey } from '../../core/i18n/app-message-key';
import { I18nService } from '../../core/i18n/i18n.service';
import { WorkspaceStore } from '../../core/workspace/workspace.store';

interface SettingsNavItem {
  readonly path: string;
  readonly key: AppMessageKey;
  readonly permission?: Permission;
  readonly exact?: boolean;
}

interface SettingsNavGroup {
  readonly key: AppMessageKey;
  readonly items: readonly SettingsNavItem[];
}

const groups: readonly SettingsNavGroup[] = [
  {
    key: 'settings.nav.group.workspace',
    items: [
      { path: '/settings/members', key: 'settings.nav.members', permission: 'members.read' },
      { path: '/settings/roles', key: 'settings.nav.roles', permission: 'members.read' },
      { path: '/settings/security', key: 'settings.nav.security' },
      { path: '/settings', key: 'settings.nav.language', exact: true },
      { path: '/settings/translations', key: 'settings.nav.translations' },
    ],
  },
  {
    key: 'settings.nav.group.sales',
    items: [
      {
        path: '/settings/pipelines',
        key: 'settings.nav.pipelines',
        permission: 'deal_stages.manage',
      },
      {
        path: '/settings/lead-stages',
        key: 'settings.nav.leadStages',
        permission: 'lead_stages.manage',
      },
      { path: '/settings/custom-fields', key: 'settings.nav.fields' },
    ],
  },
  {
    key: 'settings.nav.group.integrations',
    items: [
      { path: '/settings/api', key: 'settings.nav.api', permission: 'settings.write' },
      { path: '/settings/webhooks', key: 'settings.nav.webhooks', permission: 'settings.write' },
    ],
  },
  {
    key: 'settings.nav.group.control',
    items: [{ path: '/settings/audit', key: 'settings.nav.audit' }],
  },
];

/** Settings frame: page title, grouped section navigation and the active section. */
@Component({
  selector: 'app-settings-layout',
  imports: [RouterLink, RouterLinkActive, RouterOutlet],
  template: `
    <div class="l-page settings-layout">
      <header class="l-page-header">
        <div class="l-page-text">
          <h1>{{ i18n.t('settings.settings.title') }}</h1>
          @if (workspace.active(); as active) {
            <p>{{ i18n.t('settings.layout.workspace', { name: active.name }) }}</p>
          }
        </div>
      </header>
      <div class="settings-workspace">
        <nav class="settings-nav" [attr.aria-label]="i18n.t('settings.nav.label')">
          @for (group of visibleGroups(); track group.key) {
            <div class="nav-group">
              <h2 [id]="'settings-group-' + $index">{{ i18n.t(group.key) }}</h2>
              <ul [attr.aria-labelledby]="'settings-group-' + $index">
                @for (item of group.items; track item.path) {
                  <li>
                    <a
                      #link
                      [routerLink]="item.path"
                      routerLinkActive="selected"
                      ariaCurrentWhenActive="page"
                      [routerLinkActiveOptions]="{ exact: item.exact ?? false }"
                      (isActiveChange)="$event && reveal(link)"
                      >{{ i18n.t(item.key) }}</a
                    >
                  </li>
                }
              </ul>
            </div>
          }
        </nav>
        <div class="settings-content">
          <router-outlet />
        </div>
      </div>
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
    .settings-layout {
      gap: var(--space-6);
    }
    .settings-workspace {
      display: grid;
      grid-template-columns: 14.5rem minmax(0, 1fr);
      align-items: start;
      gap: var(--space-8);
    }
    .settings-nav {
      position: sticky;
      top: var(--space-4);
      display: flex;
      flex-direction: column;
      gap: var(--space-5);
    }
    .nav-group {
      display: flex;
      flex-direction: column;
      gap: var(--space-0-5);
    }
    .nav-group h2 {
      margin: 0;
      color: var(--color-text-secondary);
      font-size: 0.75rem;
      font-weight: 500;
      line-height: 1rem;
    }
    ul {
      display: flex;
      flex-direction: column;
      gap: var(--space-0-5);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    a {
      display: block;
      padding: var(--space-2) var(--space-3);
      border-radius: var(--radius-control);
      color: var(--color-text-primary);
      font-size: 0.875rem;
      line-height: 1.25rem;
      text-decoration: none;
      transition: background-color var(--duration-hover) ease;
    }
    a.selected {
      color: var(--color-text-on-inverse);
      background: var(--color-bg-inverse);
    }
    @media (hover: hover) {
      a:not(.selected):hover {
        background: var(--color-bg-hover);
      }
    }
    .settings-content {
      min-width: 0;
    }
    @media (max-width: 1100px) {
      .settings-workspace {
        grid-template-columns: 12rem minmax(0, 1fr);
        gap: var(--space-6);
      }
    }
    @media (max-width: 860px) {
      .settings-workspace {
        grid-template-columns: minmax(0, 1fr);
      }
      .settings-nav {
        position: relative;
        top: auto;
        flex-direction: row;
        gap: var(--space-4);
        overflow-x: auto;
        padding-block-end: var(--space-2);
        scrollbar-width: thin;
      }
      .nav-group {
        flex: 0 0 auto;
      }
      ul {
        flex-direction: row;
      }
      a {
        white-space: nowrap;
      }
    }
    @media (forced-colors: active) {
      a.selected {
        outline: 2px solid CanvasText;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsLayoutComponent {
  readonly i18n = inject(I18nService);
  readonly workspace = inject(WorkspaceStore);
  private readonly permissions = inject(Permissions);

  readonly visibleGroups = computed(() =>
    groups
      .map((group) => ({
        ...group,
        items: group.items.filter(
          (item) => !item.permission || this.permissions.allows(item.permission),
        ),
      }))
      .filter((group) => group.items.length > 0),
  );

  /** Keeps the selected section visible when the navigation collapses into a scrolling strip. */
  reveal(link: HTMLElement): void {
    const strip = link.closest('nav');
    if (!strip || strip.scrollWidth <= strip.clientWidth) return;
    queueMicrotask(() =>
      strip.scrollTo({ left: link.offsetLeft - strip.clientWidth / 2 + link.offsetWidth / 2 }),
    );
  }
}

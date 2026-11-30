import { CdkTrapFocus } from '@angular/cdk/a11y';
import { OverlayContainer } from '@angular/cdk/overlay';
import type { ElementRef } from '@angular/core';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  HostListener,
  Injector,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatMenuModule } from '@angular/material/menu';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { productConfig } from '@veltrix-crm/product-config';
import {
  Subject,
  catchError,
  debounceTime,
  distinctUntilChanged,
  filter,
  of,
  switchMap,
  tap,
} from 'rxjs';

import { ApiClient } from '../core/api/api-client.service';
import type { NavigationCounts, SearchResult } from '../core/api/api.types';
import { AuthStore } from '../core/auth/auth.store';
import { Permissions, type Permission } from '../core/auth/permissions';
import type { AppMessageKey } from '../core/i18n/app-message-key';
import { I18nService } from '../core/i18n/i18n.service';
import { NetworkStatusService } from '../core/network/network-status.service';
import { NotificationRealtimeService } from '../core/notifications/notification-realtime.service';
import { AppearanceStore, type ThemePreference } from '../core/preferences/appearance.store';
import { WorkspaceStore } from '../core/workspace/workspace.store';
import { ChatDockComponent } from '../features/chat/chat-dock.component';
import { focusAfterNextRender } from '../shared/a11y/focus-after-render';
import { ToastViewportComponent } from '../shared/feedback/toast-viewport.component';
import { IconComponent, type IconName } from '../shared/icon/icon.component';

interface NavItem {
  readonly path: string;
  readonly key: AppMessageKey;
  readonly icon: IconName;
  readonly exact?: boolean;
  readonly permission?: Permission;
  readonly count?: keyof NavigationCounts;
}

interface NavGroup {
  readonly id: 'work' | 'more' | 'admin';
  readonly items: readonly NavItem[];
}

interface ResultGroup {
  readonly key: AppMessageKey;
  readonly items: readonly { readonly result: SearchResult; readonly index: number }[];
}

const resultGroupKeys: Record<SearchResult['entityType'], AppMessageKey> = {
  deal: 'web.search.groupDeals',
  company: 'web.search.groupPeople',
  contact: 'web.search.groupPeople',
  lead: 'web.search.groupLeads',
  note: 'web.search.groupNotes',
};

/** Counters refresh on navigation once they are older than this. */
const navCountsMaxAgeMs = 30_000;

const resultIcons: Record<SearchResult['entityType'], IconName> = {
  deal: 'deal',
  company: 'building',
  contact: 'contact',
  lead: 'lead',
  note: 'file',
};

@Component({
  selector: 'app-shell',
  imports: [
    CdkTrapFocus,
    ChatDockComponent,
    IconComponent,
    MatMenuModule,
    RouterLink,
    RouterLinkActive,
    RouterOutlet,
    ToastViewportComponent,
  ],
  template: `
    <a class="skip-link" href="#main-content">{{ i18n.t('common.app.skipToContent') }}</a>
    <div class="shell" [class.nav-collapsed]="collapsed()" [class.mobile-open]="mobileOpen()">
      <aside
        id="primary-navigation"
        class="rail theme-dark"
        [cdkTrapFocus]="mobileViewport() && mobileOpen()"
        [attr.aria-label]="i18n.t('web.shell.navigation')"
        [attr.aria-hidden]="mobileViewport() && !mobileOpen() ? 'true' : null"
        [attr.inert]="mobileViewport() && !mobileOpen() ? '' : null"
      >
        <div class="rail-head">
          @if (workspace.active(); as activeWorkspace) {
            <button
              type="button"
              class="workspace-trigger"
              [matMenuTriggerFor]="workspaceMenu"
              [disabled]="workspaceSwitching()"
              [attr.aria-label]="
                i18n.t('web.shell.switchWorkspace', { name: activeWorkspace.name })
              "
            >
              <img class="mark" [src]="product.logoPath" alt="" width="28" height="28" />
              <span class="workspace-text">
                <span class="t-heading-sm">{{ brandName }}</span>
                <span class="t-caption-md secondary workspace-name">{{
                  activeWorkspace.name
                }}</span>
              </span>
              <app-icon name="chevronDown" class="workspace-chevron" />
            </button>
          } @else {
            <a routerLink="/workspace/new" class="workspace-trigger">
              <img class="mark" [src]="product.logoPath" alt="" width="28" height="28" />
              <span class="workspace-text">
                <span class="t-heading-sm">{{ brandName }}</span>
                <span class="t-caption-md secondary">{{
                  i18n.t('settings.settings.newWorkspace')
                }}</span>
              </span>
            </a>
          }
          <button
            #mobileNavClose
            cdkFocusInitial
            type="button"
            class="icon-button rail-close"
            (click)="closeMobileNavigation()"
            [attr.aria-label]="i18n.t('web.shell.closeNavigation')"
          >
            <app-icon name="close" />
          </button>
        </div>

        <mat-menu #workspaceMenu="matMenu" class="perspective-menu workspace-menu">
          <span class="menu-label">{{ i18n.t('web.shell.workspaces') }}</span>
          @for (item of workspace.workspaces(); track item.id) {
            <button
              mat-menu-item
              type="button"
              class="rich-option"
              [class.selected]="item.id === workspace.id()"
              [attr.aria-current]="item.id === workspace.id() ? 'true' : null"
              (click)="switchWorkspace(item.id)"
            >
              <img class="mark" [src]="product.logoPath" alt="" width="28" height="28" />
              <span class="option-text">
                <span class="t-body-md-strong">{{ item.name }}</span>
                <span class="t-caption-md secondary">{{ item.roleName }}</span>
              </span>
              @if (item.id === workspace.id()) {
                <app-icon name="check" class="option-check" />
              }
            </button>
          }
          <hr />
          <a mat-menu-item routerLink="/workspace/new">
            <app-icon name="add" /><span>{{ i18n.t('settings.settings.newWorkspace') }}</span>
          </a>
          <a mat-menu-item routerLink="/settings">
            <app-icon name="settings" /><span>{{ i18n.t('web.shell.workspaceSettings') }}</span>
          </a>
        </mat-menu>

        <nav class="rail-nav">
          @for (group of visibleNavGroups(); track group.id) {
            @if (group.id === 'more') {
              <hr class="rail-divider" />
            }
            @if (group.id === 'admin') {
              <span class="rail-spacer"></span>
            }
            <div class="nav-group">
              @for (item of group.items; track item.path) {
                <a
                  class="nav-item"
                  [routerLink]="item.path"
                  routerLinkActive="selected"
                  ariaCurrentWhenActive="page"
                  [routerLinkActiveOptions]="{ exact: item.exact ?? false }"
                  [attr.title]="collapsed() ? i18n.t(item.key) : null"
                >
                  <app-icon [name]="item.icon" />
                  <span class="nav-label t-label-md">{{ i18n.t(item.key) }}</span>
                  @if (countFor(item); as count) {
                    <span class="nav-count t-caption-md">{{ count }}</span>
                  }
                </a>
              }
            </div>
          }
        </nav>

        <button
          type="button"
          class="account-trigger"
          [matMenuTriggerFor]="accountMenu"
          [attr.aria-label]="
            i18n.t('web.shell.signedInAs', { name: auth.user()?.displayName ?? '' })
          "
        >
          <span class="avatar t-label-sm" aria-hidden="true">{{ initials() }}</span>
          <span class="account-text">
            <span class="t-body-md-strong">{{ auth.user()?.displayName }}</span>
            <span class="t-caption-md secondary">{{ workspace.active()?.roleName }}</span>
          </span>
        </button>
        <mat-menu #accountMenu="matMenu" class="perspective-menu account-menu" yPosition="above">
          <div class="menu-account">
            <span class="avatar t-label-sm" aria-hidden="true">{{ initials() }}</span>
            <span class="option-text">
              <span class="t-body-md-strong">{{ auth.user()?.displayName }}</span>
              <span class="t-caption-md secondary">{{ workspace.active()?.roleName }}</span>
            </span>
          </div>
          <hr />
          <a mat-menu-item routerLink="/settings/security">
            <app-icon name="user" /><span>{{ i18n.t('web.shell.myProfile') }}</span>
          </a>
          <a mat-menu-item routerLink="/notifications">
            <app-icon name="notification" /><span>{{ i18n.t('web.shell.myNotifications') }}</span>
          </a>
          <button mat-menu-item type="button" (click)="openCommandPalette()">
            <app-icon name="command" /><span>{{ i18n.t('web.shell.shortcuts') }}</span>
          </button>
          <hr />
          <div class="menu-theme">
            <span class="t-body-md" [id]="themeLabelId">{{ i18n.t('web.shell.theme') }}</span>
            <div class="segment" role="radiogroup" [attr.aria-labelledby]="themeLabelId">
              @for (option of themeOptions; track option.value) {
                <button
                  type="button"
                  role="radio"
                  class="segment-item t-label-md"
                  [attr.aria-checked]="appearance.theme() === option.value"
                  (click)="selectTheme($event, option.value)"
                >
                  {{ i18n.t(option.key) }}
                </button>
              }
            </div>
          </div>
          <hr />
          <button mat-menu-item type="button" (click)="logout()">
            <app-icon name="logout" /><span>{{ i18n.t('auth.logout.submit') }}</span>
          </button>
        </mat-menu>
      </aside>

      <button
        class="scrim"
        type="button"
        tabindex="-1"
        [attr.aria-hidden]="mobileOpen() ? null : 'true'"
        (click)="closeMobileNavigation()"
        [attr.aria-label]="i18n.t('web.shell.closeNavigation')"
      ></button>

      <div class="work-area">
        <header class="top-bar">
          <button
            #mobileMenu
            type="button"
            class="icon-button mobile-menu"
            aria-controls="primary-navigation"
            [attr.aria-expanded]="mobileOpen()"
            (click)="openMobileNavigation()"
            [attr.aria-label]="i18n.t('web.shell.openNavigation')"
          >
            <app-icon name="menu" />
          </button>
          <button
            type="button"
            class="icon-button collapse-toggle"
            (click)="collapsed.set(!collapsed())"
            [attr.aria-pressed]="collapsed()"
            [attr.aria-label]="
              i18n.t(collapsed() ? 'web.shell.expandNavigation' : 'web.shell.collapseNavigation')
            "
          >
            <app-icon name="panelLeft" />
          </button>
          <button
            type="button"
            class="global-search"
            (click)="openCommandPalette()"
            [attr.aria-label]="i18n.t('web.search.label')"
          >
            <app-icon name="search" />
            <span class="t-body-md search-placeholder">{{
              i18n.t('web.shell.searchPlaceholder')
            }}</span>
            <kbd class="t-caption-md">{{ i18n.t('web.shell.commandShortcut') }}</kbd>
          </button>
          <span class="top-bar-spacer"></span>
          <a
            class="icon-button"
            routerLink="/notifications"
            routerLinkActive="selected"
            [attr.aria-label]="i18n.t('web.shell.notifications')"
          >
            <app-icon name="notification" />
          </a>
        </header>

        <main #mainContent id="main-content" tabindex="-1" [attr.aria-busy]="workspaceSwitching()">
          <router-outlet />
        </main>
      </div>
      @if (!network.online()) {
        <div class="offline-indicator t-label-sm" role="status" aria-live="polite">
          {{ i18n.t('pwa.offline') }}
        </div>
      }
    </div>

    <app-toast-viewport />
    <app-chat-dock />

    @if (commandOpen()) {
      <section class="palette-backdrop" role="presentation" (mousedown)="closeFromBackdrop($event)">
        <div
          class="palette"
          role="dialog"
          aria-modal="true"
          cdkTrapFocus
          [cdkTrapFocusAutoCapture]="true"
          [attr.aria-label]="i18n.t('web.shell.commandPalette')"
        >
          <div class="palette-query">
            <app-icon name="search" />
            <input
              #searchInput
              type="search"
              class="t-body-lg"
              autocomplete="off"
              role="combobox"
              aria-controls="palette-results"
              aria-autocomplete="list"
              aria-expanded="true"
              [attr.aria-activedescendant]="activeResultId()"
              [attr.aria-label]="i18n.t('web.search.label')"
              [placeholder]="i18n.t('web.shell.searchPlaceholder')"
              (input)="search($event)"
              (keydown)="onPaletteKeydown($event)"
            />
            <kbd class="t-caption-md">{{ i18n.t('web.search.escape') }}</kbd>
          </div>
          <div class="palette-results" id="palette-results" role="listbox" aria-live="polite">
            @if (searchPending()) {
              <p class="palette-note t-body-md">{{ i18n.t('common.result.loading') }}</p>
            } @else if (searchQuery().length < 2) {
              <p class="palette-note t-body-md">{{ i18n.t('web.search.minimum') }}</p>
            } @else if (searchResults().length === 0) {
              <p class="palette-note t-body-md">{{ i18n.t('web.search.empty') }}</p>
            } @else {
              @for (group of groupedResults(); track group.key) {
                <div class="result-group" role="group" [attr.aria-label]="i18n.t(group.key)">
                  <span class="menu-label">{{ i18n.t(group.key) }}</span>
                  @for (
                    entry of group.items;
                    track entry.result.entityType + entry.result.entityId
                  ) {
                    <a
                      class="result"
                      role="option"
                      [id]="'palette-result-' + entry.index"
                      [class.active]="entry.index === activeResult()"
                      [attr.aria-selected]="entry.index === activeResult()"
                      [routerLink]="searchLink(entry.result)"
                      (mouseenter)="activeResult.set(entry.index)"
                      (click)="closeCommandPalette()"
                    >
                      <app-icon [name]="resultIcon(entry.result)" />
                      <span class="option-text">
                        <span class="t-body-md-strong">{{ entry.result.title }}</span>
                        @if (entry.result.subtitle) {
                          <span class="t-caption-md secondary">{{ entry.result.subtitle }}</span>
                        }
                      </span>
                    </a>
                  }
                </div>
              }
            }
          </div>
          <div class="palette-footer t-caption-md">
            <span>{{ i18n.t('web.search.hintArrows') }}</span>
            <span>{{ i18n.t('web.search.hintEnter') }}</span>
            <span>{{ i18n.t('web.search.hintShortcut') }}</span>
          </div>
        </div>
      </section>
    }
  `,
  styleUrl: './app-shell.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppShellComponent {
  readonly auth = inject(AuthStore);
  readonly i18n = inject(I18nService);
  readonly network = inject(NetworkStatusService);
  readonly notifications = inject(NotificationRealtimeService);
  readonly appearance = inject(AppearanceStore);
  readonly workspace = inject(WorkspaceStore);
  readonly permissions = inject(Permissions);
  readonly product = productConfig;
  readonly collapsed = signal(false);
  readonly mobileOpen = signal(false);
  readonly mobileViewport = signal(false);
  readonly commandOpen = signal(false);
  readonly darkTheme = computed(() => this.appearance.dark());
  readonly searchPending = signal(false);
  readonly searchQuery = signal('');
  readonly searchResults = signal<readonly SearchResult[]>([]);
  readonly searchInput = viewChild<ElementRef<HTMLInputElement>>('searchInput');
  readonly mainContent = viewChild<ElementRef<HTMLElement>>('mainContent');
  readonly mobileMenu = viewChild<ElementRef<HTMLButtonElement>>('mobileMenu');
  readonly mobileNavClose = viewChild.required<ElementRef<HTMLButtonElement>>('mobileNavClose');
  readonly workspaceSwitching = signal(false);
  readonly brandName = productConfig.shortName.replace(/CRM$/, '');
  readonly themeLabelId = 'shell-theme-label';
  readonly themeOptions: readonly { value: ThemePreference; key: AppMessageKey }[] = [
    { value: 'light', key: 'web.shell.themeLight' },
    { value: 'dark', key: 'web.shell.themeDark' },
    { value: 'system', key: 'web.shell.themeAuto' },
  ];
  readonly navGroups: readonly NavGroup[] = [
    {
      id: 'work',
      items: [
        { path: '/dashboard', key: 'common.nav.dashboard', icon: 'dashboard', exact: true },
        {
          path: '/deals',
          key: 'common.nav.deals',
          icon: 'deal',
          permission: 'deals.read',
          count: 'openDeals',
        },
        {
          path: '/projects',
          key: 'common.nav.projects',
          icon: 'project',
          count: 'activeProjects',
        },
        {
          path: '/leads',
          key: 'common.nav.leads',
          icon: 'lead',
          permission: 'leads.read',
          count: 'openLeads',
        },
        { path: '/contacts', key: 'common.nav.contacts', icon: 'contact' },
        { path: '/companies', key: 'common.nav.companies', icon: 'building' },
        {
          path: '/activities',
          key: 'common.nav.activities',
          icon: 'activity',
          count: 'myOpenTasks',
        },
        { path: '/calendar', key: 'common.nav.calendar', icon: 'calendar' },
      ],
    },
    {
      id: 'more',
      items: [
        { path: '/mail', key: 'common.nav.mailbox', icon: 'mail', count: 'unreadMail' },
        { path: '/reports', key: 'common.nav.reports', icon: 'report', permission: 'reports.read' },
        {
          path: '/automations',
          key: 'common.nav.automations',
          icon: 'automation',
          permission: 'settings.write',
        },
      ],
    },
    {
      id: 'admin',
      items: [{ path: '/settings', key: 'common.nav.settings', icon: 'settings' }],
    },
  ];
  readonly visibleNavGroups = computed(() =>
    this.navGroups
      .map((group) => ({
        ...group,
        items: group.items.filter(
          (item) => !item.permission || this.permissions.allows(item.permission),
        ),
      }))
      .filter((group) => group.items.length > 0),
  );
  readonly navCounts = signal<NavigationCounts | null>(null);
  readonly activeResult = signal(0);
  readonly groupedResults = computed<readonly ResultGroup[]>(() => {
    const groups = new Map<AppMessageKey, { result: SearchResult; index: number }[]>();
    for (const result of this.searchResults()) {
      const key = resultGroupKeys[result.entityType];
      groups.set(key, [...(groups.get(key) ?? []), { result, index: 0 }]);
    }
    let index = 0;
    return [...groups].map(([key, items]) => ({
      key,
      items: items.map((item) => ({ ...item, index: index++ })),
    }));
  });
  readonly orderedResults = computed(() =>
    this.groupedResults().flatMap((group) => group.items.map((item) => item.result)),
  );
  readonly activeResultId = computed(() =>
    this.orderedResults().length ? `palette-result-${this.activeResult()}` : null,
  );

  private readonly api = inject(ApiClient);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly overlayContainer = inject(OverlayContainer);
  private readonly searchTerms = new Subject<string>();
  private navCountsLoadedAt = 0;
  private lastPath = '';

  constructor() {
    effect((onCleanup) => {
      const container = this.overlayContainer.getContainerElement();
      container.classList.toggle('dark-theme-overlay', this.darkTheme());
      onCleanup(() => container.classList.remove('dark-theme-overlay'));
    });
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      const mobileQuery = window.matchMedia('(max-width: 820px)');
      const syncMobileViewport = (matches: boolean) => {
        this.mobileViewport.set(matches);
        if (!matches) this.mobileOpen.set(false);
      };
      syncMobileViewport(mobileQuery.matches);
      const listener = (event: MediaQueryListEvent) => syncMobileViewport(event.matches);
      mobileQuery.addEventListener('change', listener);
      this.destroyRef.onDestroy(() => mobileQuery.removeEventListener('change', listener));
    }
    effect(() => {
      const workspaceId = this.workspace.id();
      this.navCounts.set(null);
      if (workspaceId) void this.refreshNavCounts(workspaceId);
    });
    this.router.events
      .pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe((event) => {
        const workspaceId = this.workspace.id();
        if (workspaceId && Date.now() - this.navCountsLoadedAt > navCountsMaxAgeMs)
          void this.refreshNavCounts(workspaceId);
        this.mobileOpen.set(false);
        // Move focus to the page only when the page changes; query-only updates
        // (a selected deal, a view switch) keep focus where the user is working.
        const path = event.urlAfterRedirects.split(/[?#]/)[0];
        if (path === this.lastPath) return;
        this.lastPath = path;
        // The shell main element is stable across child-route navigation, so
        // it does not need an Angular after-render registration per route.
        queueMicrotask(() => this.mainContent()?.nativeElement.focus());
      });
    this.searchTerms
      .pipe(
        debounceTime(150),
        distinctUntilChanged(),
        tap((query) => {
          this.searchQuery.set(query);
          this.searchPending.set(query.length >= 2);
        }),
        switchMap((query) => {
          const workspaceId = this.workspace.id();
          if (query.length < 2 || !workspaceId) return of([]);
          return this.api.searchStream(workspaceId, query).pipe(catchError(() => of([])));
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((results) => {
        this.searchResults.set(results);
        this.activeResult.set(0);
        this.searchPending.set(false);
      });
  }

  readonly initials = () => {
    const name = this.auth.user()?.displayName ?? '';
    return name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join('');
  };

  @HostListener('document:keydown', ['$event'])
  onKeydown(event: KeyboardEvent): void {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      if (this.commandOpen()) this.closeCommandPalette();
      else this.openCommandPalette();
    } else if (event.key === 'Escape') {
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest('[role="combobox"][aria-expanded="true"]')) return;
      if (this.commandOpen()) this.closeCommandPalette();
      else if (this.mobileOpen()) this.closeMobileNavigation();
    }
  }

  openMobileNavigation(): void {
    this.mobileOpen.set(true);
    setTimeout(() => {
      if (this.mobileOpen()) this.mobileNavClose().nativeElement.focus();
    });
  }

  closeMobileNavigation(): void {
    this.mobileOpen.set(false);
    setTimeout(() => {
      if (!this.mobileOpen()) this.mobileMenu()?.nativeElement.focus();
    });
  }

  openCommandPalette(): void {
    this.commandOpen.set(true);
    focusAfterNextRender(this.injector, () => this.searchInput()?.nativeElement);
  }

  closeCommandPalette(): void {
    this.commandOpen.set(false);
    this.searchQuery.set('');
    this.searchResults.set([]);
  }

  closeFromBackdrop(event: MouseEvent): void {
    if (event.target === event.currentTarget) this.closeCommandPalette();
  }

  search(event: Event): void {
    this.searchTerms.next((event.target as HTMLInputElement).value.trim());
  }

  async switchWorkspace(workspaceId: string): Promise<void> {
    if (this.workspaceSwitching() || workspaceId === this.workspace.id()) return;
    this.workspaceSwitching.set(true);
    try {
      // Destroy the current feature before changing tenant context so no old
      // feature cache or SSE subscription can remain visible under the new label.
      await this.router.navigateByUrl('/settings', { skipLocationChange: true });
      await this.workspace.select(workspaceId);
      this.searchQuery.set('');
      this.searchResults.set([]);
      await this.router.navigateByUrl('/dashboard');
    } finally {
      this.workspaceSwitching.set(false);
    }
  }

  countFor(item: NavItem): number | null {
    const counts = this.navCounts();
    if (!item.count || !counts) return null;
    const value = counts[item.count];
    return typeof value === 'number' && value > 0 ? value : null;
  }

  private async refreshNavCounts(workspaceId: string): Promise<void> {
    this.navCountsLoadedAt = Date.now();
    try {
      const counts = await this.api.navigationCounts(workspaceId);
      if (this.workspace.id() === workspaceId) this.navCounts.set(counts);
    } catch {
      // Counters are a hint; the navigation works without them.
    }
  }

  selectTheme(event: Event, theme: ThemePreference): void {
    // Keep the account menu open so the change is visible right away.
    event.stopPropagation();
    this.appearance.setTheme(theme);
  }

  onPaletteKeydown(event: KeyboardEvent): void {
    const total = this.orderedResults().length;
    if (!total) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      this.activeResult.set((this.activeResult() + step + total) % total);
    } else if (event.key === 'Enter') {
      const result = this.orderedResults()[this.activeResult()];
      if (!result) return;
      event.preventDefault();
      this.closeCommandPalette();
      void this.router.navigateByUrl(this.searchLink(result));
    }
  }

  resultIcon(result: SearchResult): IconName {
    return resultIcons[result.entityType];
  }

  searchLink(result: SearchResult): string {
    if (result.entityType === 'contact') return `/contacts/${result.entityId}`;
    if (result.entityType === 'company') return `/companies/${result.entityId}`;
    if (result.entityType === 'deal') return `/deals/${result.entityId}`;
    if (result.entityType === 'lead') return '/leads';
    return '/activities';
  }

  async logout(): Promise<void> {
    await this.auth.logout();
    await this.router.navigateByUrl('/login');
  }
}

import { A11yModule } from '@angular/cdk/a11y';
import { DOCUMENT } from '@angular/common';
import type { OnDestroy } from '@angular/core';
import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';

import { I18nService } from '../../core/i18n/i18n.service';
import { IconComponent } from '../../shared/icon/icon.component';

/**
 * Right-side sheet for settings editors. Projects a form that uses the shared
 * `.entity-create-form` / `.entity-create-body` / `.entity-create-actions` classes.
 * Esc and the scrim close it; focus returns to the element that opened it.
 */
@Component({
  selector: 'app-settings-drawer',
  imports: [A11yModule, IconComponent, MatButtonModule],
  host: { '(document:keydown.escape)': 'closed.emit()' },
  template: `
    <button
      class="entity-drawer-scrim"
      type="button"
      tabindex="-1"
      [attr.aria-label]="i18n.t('common.action.close')"
      (click)="closed.emit()"
    ></button>
    <aside
      class="entity-create-drawer"
      role="dialog"
      aria-modal="true"
      cdkTrapFocus
      [cdkTrapFocusAutoCapture]="true"
      [attr.aria-labelledby]="titleId()"
    >
      <header>
        <h2 [id]="titleId()">{{ heading() }}</h2>
        <button
          mat-icon-button
          type="button"
          [attr.aria-label]="i18n.t('common.action.close')"
          (click)="closed.emit()"
        >
          <app-icon name="close" />
        </button>
      </header>
      <ng-content />
    </aside>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsDrawerComponent implements OnDestroy {
  readonly i18n = inject(I18nService);
  readonly heading = input.required<string>();
  readonly titleId = input('settings-drawer-title');
  readonly closed = output<void>();

  private readonly trigger = inject(DOCUMENT).activeElement as HTMLElement | null;

  ngOnDestroy(): void {
    const trigger = this.trigger;
    if (trigger?.isConnected) queueMicrotask(() => trigger.focus());
  }
}

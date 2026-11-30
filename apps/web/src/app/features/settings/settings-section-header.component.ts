import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Section title, one-line description and section actions over a strong rule. */
@Component({
  selector: 'app-settings-section-header',
  template: `
    <div class="text">
      <h2 [id]="headingId()">{{ heading() }}</h2>
      @if (description()) {
        <p>{{ description() }}</p>
      }
    </div>
    <div class="actions"><ng-content /></div>
  `,
  styles: `
    :host {
      display: flex;
      align-items: flex-end;
      gap: var(--space-4);
      padding-block-end: var(--space-4);
      border-block-end: 1px solid var(--color-border-strong);
    }
    .text {
      display: flex;
      min-width: 0;
      flex: 1;
      flex-direction: column;
      gap: var(--space-1);
    }
    h2 {
      margin: 0;
      font-family: var(--font-family-display);
      font-size: 1.75rem;
      font-weight: var(--font-weight-display);
      line-height: 2rem;
      letter-spacing: -0.5px;
    }
    p {
      margin: 0;
      color: var(--color-text-secondary);
      font-size: 0.875rem;
      line-height: 1.25rem;
    }
    .actions {
      display: flex;
      flex: 0 0 auto;
      flex-wrap: wrap;
      justify-content: flex-end;
      gap: var(--space-2);
    }
    .actions:empty {
      display: none;
    }
    @media (max-width: 600px) {
      :host {
        align-items: stretch;
        flex-direction: column;
      }
      .actions {
        justify-content: flex-start;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsSectionHeaderComponent {
  readonly heading = input.required<string>();
  readonly description = input<string>('');
  readonly headingId = input<string>('settings-section-title');
}

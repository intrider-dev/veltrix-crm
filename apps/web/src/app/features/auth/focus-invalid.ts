import type { Injector } from '@angular/core';

import { focusAfterNextRender } from '../../shared/a11y/focus-after-render';

/** After a failed submit, move focus to the first field marked invalid. */
export function focusFirstInvalid(host: HTMLElement, injector: Injector): void {
  focusAfterNextRender(injector, () => host.querySelector<HTMLElement>('[aria-invalid="true"]'));
}

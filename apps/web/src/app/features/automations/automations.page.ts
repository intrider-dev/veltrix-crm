import type { OnInit } from '@angular/core';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { map } from 'rxjs';

import type {
  AutomationActionType,
  AutomationEntity,
  AutomationRule,
  AutomationTrigger,
} from '../../core/api/api.types';
import { Permissions } from '../../core/auth/permissions';
import { I18nService } from '../../core/i18n/i18n.service';
import { IconComponent } from '../../shared/icon/icon.component';
import { ErrorPanelComponent } from '../../shared/state/error-panel.component';
import { AutomationEditorComponent } from './automation-editor.component';
import { AutomationsStore } from './automations.store';

@Component({
  selector: 'app-automations-page',
  imports: [
    AutomationEditorComponent,
    ErrorPanelComponent,
    IconComponent,
    MatButtonModule,
    RouterLink,
  ],
  providers: [AutomationsStore],
  templateUrl: './automations.page.html',
  styleUrl: './automations.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AutomationsPage implements OnInit {
  readonly store = inject(AutomationsStore);
  readonly i18n = inject(I18nService);
  readonly permissions = inject(Permissions);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  /** `?rule=new` opens an empty editor, `?rule=<id>` edits that rule. */
  readonly ruleParam = toSignal(
    this.route.queryParamMap.pipe(map((params) => params.get('rule'))),
    {
      initialValue: null,
    },
  );

  readonly editedRule = computed<AutomationRule | null>(() => {
    const id = this.ruleParam();
    if (!id || id === 'new') return null;
    return this.store.rules().find((rule) => rule.id === id) ?? null;
  });

  readonly editorOpen = computed(() => {
    const id = this.ruleParam();
    if (!id) return false;
    return id === 'new' || this.editedRule() !== null;
  });

  readonly missingRule = computed(() => {
    const id = this.ruleParam();
    return Boolean(id && id !== 'new' && this.store.loaded() && !this.editedRule());
  });

  readonly summary = computed(() => {
    const rules = this.store.rules();
    if (rules.length === 0) return this.i18n.t('automations.summaryEmpty');
    return this.i18n.t('automations.summary', {
      enabled: rules.filter((rule) => rule.enabled).length,
      total: rules.length,
    });
  });

  ngOnInit(): void {
    if (this.permissions.allows('settings.write')) void this.store.load();
  }

  closeEditor(): void {
    void this.router.navigate([], { relativeTo: this.route, queryParams: { rule: null } });
  }

  whenText(rule: AutomationRule): string {
    return this.i18n.t('automations.whenText', {
      trigger: this.i18n.t(this.triggerKey(rule.trigger)),
      entity: this.i18n.t(this.entityKey(rule.entityType)),
    });
  }

  doesText(rule: AutomationRule): string {
    return rule.actions.map((action) => this.i18n.t(this.actionKey(action.type))).join(', ');
  }

  private triggerKey(value: AutomationTrigger): `automations.trigger.${AutomationTrigger}` {
    return `automations.trigger.${value}`;
  }

  private entityKey(value: AutomationEntity): `automations.entity.${AutomationEntity}` {
    return `automations.entity.${value}`;
  }

  private actionKey(value: AutomationActionType): `automations.action.${AutomationActionType}` {
    return `automations.action.${value}`;
  }
}

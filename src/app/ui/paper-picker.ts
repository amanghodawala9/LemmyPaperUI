import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { PAPERS, PrefsStore } from '../core/prefs';

/** The paper stocks, each shown on a scrap of itself. */
@Component({
  selector: 'app-paper-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @for (o of papers; track o.id) {
      <label class="flex min-h-11 items-center gap-3 border-b border-rule py-1.5">
        <input type="radio" class="h-5 w-5 shrink-0 accent-ink" [name]="group()" [value]="o.id" [checked]="prefs.value().theme === o.id" (change)="prefs.set('theme', o.id)" />
        <span class="flex-1">{{ o.name }}<span class="meta block">{{ o.note }}</span></span>
        <span class="flex shrink-0 border border-edge" aria-hidden="true">
          @for (s of o.id === 'auto' ? autoPair : [o.id]; track s) {
            <span class="press flex h-9 items-center justify-center bg-paper text-lg text-ink" [class.w-14]="o.id !== 'auto'" [class.w-7]="o.id === 'auto'" [attr.data-theme]="s">A<span class="text-oxblood">a</span></span>
          }
        </span>
      </label>
    }
  `,
})
export class PaperPicker {
  /** Radio group name: must differ between pickers on the same page. */
  readonly group = input.required<string>();
  protected readonly prefs = inject(PrefsStore);
  protected readonly papers = PAPERS;
  protected readonly autoPair = ['paper', 'night'];
}

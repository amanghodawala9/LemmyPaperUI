import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { PrefsStore, TYPEFACES } from '../core/prefs';

/** The typefaces, each named in itself, with its figures. */
@Component({
  selector: 'app-type-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @for (o of typefaces; track o.id) {
      <label class="flex min-h-11 items-center gap-3 border-b border-rule py-1.5">
        <input type="radio" class="h-5 w-5 shrink-0 accent-ink" [name]="group()" [value]="o.id" [checked]="prefs.value().font === o.id" (change)="prefs.set('font', o.id)" />
        <span class="min-w-0 flex-1">
          <span class="flex flex-wrap items-baseline justify-between gap-x-3 font-text" [attr.data-font]="o.id">
            <span>{{ o.name }}</span><span data-figures aria-hidden="true">0123456789</span>
          </span>
          <span class="meta block">{{ o.note }}</span>
        </span>
      </label>
    }
  `,
})
export class TypePicker {
  /** Radio group name: must differ between pickers on the same page. */
  readonly group = input.required<string>();
  protected readonly prefs = inject(PrefsStore);
  protected readonly typefaces = TYPEFACES;
}

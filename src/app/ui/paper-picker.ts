import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { PAPERS, PrefsStore } from '../core/prefs';

/** The paper stocks, each shown on a scrap of itself. */
@Component({
  selector: 'app-paper-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @for (shelf of shelves; track shelf.label) {
      @if (shelf.label) { <p class="meta mt-4 border-b border-rule pb-1 text-xs tracking-[0.12em] uppercase">{{ shelf.label }}</p> }
      @for (o of shelf.papers; track o.id) {
        <label class="flex min-h-11 items-center gap-3 border-b border-rule py-1.5">
          <input type="radio" class="h-5 w-5 shrink-0 accent-ink" [name]="group()" [value]="o.id" [checked]="prefs.value().theme === o.id" (change)="prefs.set('theme', o.id)" />
          <span class="flex-1">{{ o.name }}<span class="meta block">{{ o.note }}</span></span>
          <span class="flex shrink-0 border border-edge shadow-[1px_1px_0_var(--rule)]" aria-hidden="true">
            @for (s of o.id === 'auto' ? autoPair : [o.id]; track s) {
              <span class="press swatch flex h-9 items-center justify-center text-lg text-ink" [class.w-14]="o.id !== 'auto'" [class.w-7]="o.id === 'auto'" [attr.data-theme]="s">A<span class="text-oxblood">a</span></span>
            }
          </span>
        </label>
      }
    }
  `,
})
export class PaperPicker {
  /** Radio group name: must differ between pickers on the same page. */
  readonly group = input.required<string>();
  protected readonly prefs = inject(PrefsStore);
  /** Daylight papers, then the dark ones, so the long list reads in two runs. */
  protected readonly shelves = [
    { label: '', papers: PAPERS.filter((p) => p.id === 'auto') },
    { label: 'Light', papers: PAPERS.filter((p) => p.id !== 'auto' && !p.dark) },
    { label: 'Dark', papers: PAPERS.filter((p) => p.dark) },
  ];
  protected readonly autoPair = ['paper', 'night'];
}

import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

/** A labelled checkbox with a line of explanation. */
@Component({
  selector: 'app-toggle',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <label class="flex min-h-11 items-center gap-3 border-b border-rule py-1.5" [class.opacity-60]="off()">
      <input #box type="checkbox" class="h-5 w-5 shrink-0 accent-ink" [checked]="on()" [disabled]="off()" (change)="changed.emit(box.checked)" />
      <span>{{ title() }}@if (note()) {<span class="meta block">{{ note() }}</span>}</span>
    </label>
  `,
})
export class Toggle {
  readonly title = input.required<string>();
  readonly note = input('');
  readonly on = input(false);
  readonly off = input(false);
  readonly changed = output<boolean>();
}

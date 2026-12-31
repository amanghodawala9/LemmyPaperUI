import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { COMMENT_SORTS } from '../../core/models';
import { DEFAULT_PREFS, Prefs, PrefsStore } from '../../core/prefs';
import { Session } from '../../core/session';
import { InstancePicker } from '../../ui/instance-picker';
import { MarkdownView } from '../../ui/markdown-view';
import { PaperPicker } from '../../ui/paper-picker';
import { Toggle } from '../../ui/toggle';
import { TypePicker } from '../../ui/type-picker';

type Choice = { key: 'images' | 'spacing'; title: string; options: [string, string, string][] };
type Switch = { key: 'grain' | 'thumbnails' | 'excerpts' | 'hideNsfw' | 'shortcuts'; title: string; note: string };

/** How the page looks. Kept in this browser. */
@Component({
  selector: 'app-reading-settings',
  imports: [MarkdownView, PaperPicker, TypePicker, Toggle, InstancePicker],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <div class="grid gap-10 lg:grid-cols-2 lg:gap-14">
      <div class="space-y-9">
        <fieldset>
          <legend class="press mb-2 text-2xl">Paper</legend>
          <app-paper-picker group="theme" />
        </fieldset>
        <fieldset>
          <legend class="press mb-2 text-2xl">Typeface</legend>
          <app-type-picker group="font" />
        </fieldset>
      </div>
      <div class="space-y-9">
        <section>
          <h2 class="press text-2xl"><label for="size">Text size</label></h2>
          <div class="mt-2 flex items-center gap-4">
            <span class="text-sm" aria-hidden="true">A</span>
            <input #size id="size" class="min-h-11 min-w-0 flex-1 accent-ink" type="range" min="14" max="26" step="1" [value]="p().size" (input)="prefs.set('size', +size.value)" />
            <span class="text-2xl" aria-hidden="true">A</span>
          </div>
          <div class="card mt-4"><app-markdown [source]="sample" /></div>
        </section>
        @for (c of choices; track c.key) {
          <fieldset>
            <legend class="press mb-2 text-2xl">{{ c.title }}</legend>
            @for (o of c.options; track o[0]) {
              <label class="flex min-h-11 items-center gap-3 border-b border-rule py-1.5">
                <input type="radio" class="h-5 w-5 shrink-0 accent-ink" [name]="c.key" [checked]="p()[c.key] === o[0]" (change)="choose(c.key, o[0])" />
                <span>{{ o[1] }}<span class="meta block">{{ o[2] }}</span></span>
              </label>
            }
          </fieldset>
        }
        <fieldset>
          <legend class="press mb-2 text-2xl">On the page</legend>
          @for (t of toggles(); track t.key) {
            <app-toggle [title]="t.title" [note]="t.note" [on]="p()[t.key]" (changed)="prefs.set(t.key, $event)" />
          }
          <label class="flex min-h-11 flex-wrap items-center justify-between gap-x-3 border-b border-rule py-1.5">Sort comments by
            <select #sort class="choice" (change)="choose('commentSort', sort.value)">
              @for (o of sorts; track o[0]) { <option [value]="o[0]" [selected]="o[0] === p().commentSort">{{ o[1] }}</option> }
            </select>
          </label>
        </fieldset>
        <button type="button" class="btn" (click)="prefs.value.set(defaults)">Restore the defaults</button>

        @if (!session.config().lockInstance) {
          <section id="instance" tabindex="-1">
            <h2 class="press text-2xl">Instance</h2>
            <p class="meta mb-3">You are reading {{ session.instance() }}. Logins are kept for each instance separately.</p>
            <app-instance-picker />
          </section>
        }
      </div>
    </div>
  `,
})
export class ReadingSettings {
  protected readonly session = inject(Session);
  protected readonly prefs = inject(PrefsStore);
  protected readonly p = this.prefs.value;
  protected readonly defaults = DEFAULT_PREFS;
  protected readonly sorts = COMMENT_SORTS;
  protected readonly sample =
    'The rain had not let up since noon, so she put the kettle on, found her *place in the book*, and read until the lamps came on.';

  protected readonly choices: Choice[] = [
    {
      key: 'images',
      title: 'Pictures',
      options: [
        ['ink', 'Printed in ink', 'Shades of grey; any picture can still be seen in colour'],
        ['colour', 'In full colour', 'As they were posted'],
      ],
    },
    {
      key: 'spacing',
      title: 'Lists',
      options: [
        ['roomy', 'Roomy', 'White space around every post'],
        ['close', 'Close set', 'More posts to a page'],
      ],
    },
  ];
  protected readonly toggles = computed((): Switch[] => [
    { key: 'grain', title: 'Paper texture', note: 'A faint fibre in the page, with worn edges or woven lines on some papers' },
    { key: 'thumbnails', title: 'Small pictures in lists', note: 'Turn off for a text-only page' },
    { key: 'excerpts', title: 'Opening lines in lists', note: 'The first words of each post, under its title' },
    // A member's account has its own setting for this, under Feeds.
    ...(this.session.me()
      ? []
      : [{ key: 'hideNsfw' as const, title: 'Cover NSFW pictures', note: 'Blurs them, and leaves NSFW posts out of lists. Accounts have their own setting' }]),
    { key: 'shortcuts', title: 'Keyboard shortcuts', note: 'J and K move between posts and comments, Shift+J and Shift+K between top-level comments, X folds a thread, B goes back from a post to its list, / opens search' },
  ]);
  protected choose<K extends keyof Prefs>(key: K, value: string): void {
    this.prefs.set(key, value as Prefs[K]);
  }
}

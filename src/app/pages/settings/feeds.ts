import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { Desk } from '../../core/desk';
import { LocalUser, SORTS, UserSettings } from '../../core/models';
import { Session } from '../../core/session';
import { VoteSetting, voteSettings } from '../../core/settings';
import { Toggle } from '../../ui/toggle';

type Flag = { [K in keyof LocalUser]-?: LocalUser[K] extends boolean ? K : never }[keyof LocalUser] & keyof UserSettings;
type Row<K> = { key: K; title: string; note?: string };

/** What the account sees in its lists. Every change is saved as it is made. */
@Component({
  selector: 'app-feed-settings',
  imports: [Toggle],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @if (session.settings(); as s) {
      <div class="grid gap-10 lg:grid-cols-2 lg:gap-14">
        <div class="space-y-9">
          <fieldset>
            <legend class="press mb-2 text-2xl">Front page</legend>
            <label class="flex min-h-11 flex-wrap items-center justify-between gap-x-3 border-b border-rule py-1.5">Opens on
              <select #type class="choice" (change)="save({ default_listing_type: type.value })">
                @for (o of listings(); track o[0]) { <option [value]="o[0]" [selected]="o[0] === s.default_listing_type">{{ o[1] }}</option> }
              </select>
            </label>
            <label class="flex min-h-11 flex-wrap items-center justify-between gap-x-3 border-b border-rule py-1.5">Sorted by
              <select #sort class="choice" (change)="save({ default_sort_type: sort.value })">
                @for (o of sorts; track o[0]) { <option [value]="o[0]" [selected]="o[0] === s.default_sort_type">{{ o[1] }}</option> }
              </select>
            </label>
          </fieldset>
          <fieldset>
            <legend class="press mb-2 text-2xl">In your lists</legend>
            @for (t of lists(); track t.key) { <app-toggle [title]="t.title" [note]="t.note ?? ''" [on]="s[t.key]" (changed)="flag(t.key, $event)" /> }
          </fieldset>
          <fieldset>
            <legend class="press mb-2 text-2xl">While reading</legend>
            @for (t of reading; track t.key) { <app-toggle [title]="t.title" [note]="t.note ?? ''" [on]="s[t.key]" (changed)="flag(t.key, $event)" /> }
          </fieldset>
        </div>
        <div class="space-y-9">
          @if (votes(); as v) {
            <fieldset>
              <legend class="press mb-2 text-2xl">Votes</legend>
              @for (t of tallies; track t.key) { <app-toggle [title]="t.title" [note]="t.note ?? ''" [on]="!!v[t.key]" (changed)="flag(t.key, $event)" /> }
            </fieldset>
          }
          <fieldset>
            <legend class="press mb-2 text-2xl">Languages</legend>
            <p class="meta">Posts in other languages are left out. Keep “Undetermined”: most posts don’t name their language.</p>
            <label for="lang" class="sr-only">Find a language</label>
            <input #lang id="lang" type="search" class="field mt-3" placeholder="Find a language" (input)="query.set(lang.value)" />
            <div class="mt-2 max-h-72 overflow-y-auto border border-rule bg-sheet px-3">
              @for (l of languages(); track l.id) { <app-toggle [title]="l.name" [on]="picked().has(l.id)" (changed)="pick(l.id, $event)" /> }
              @empty { <p class="meta py-3">No language by that name.</p> }
            </div>
            <div class="mt-3 flex flex-wrap items-center gap-3">
              <button type="button" class="btn btn-ink" [disabled]="!changed() || !picked().size" (click)="saveLanguages()">Save languages</button>
              <button type="button" class="tool" (click)="pickAll()">All</button>
              <button type="button" class="tool" (click)="picked.set(none)">None</button>
              <span class="meta" role="status">{{ picked().size }} chosen</span>
            </div>
          </fieldset>
          <fieldset>
            <legend class="press mb-2 text-2xl">On the instance’s own site</legend>
            <p class="meta">These follow your account to {{ session.instance() }} and other apps. This one does without them.</p>
            <label class="flex min-h-11 flex-wrap items-center justify-between gap-x-3 border-b border-rule py-1.5">Show posts as
              <select #mode class="choice" (change)="save({ post_listing_mode: mode.value })">
                @for (o of modes; track o[0]) { <option [value]="o[0]" [selected]="o[0] === s.post_listing_mode">{{ o[1] }}</option> }
              </select>
            </label>
            @for (t of elsewhere; track t.key) { <app-toggle [title]="t.title" [on]="s[t.key]" (changed)="flag(t.key, $event)" /> }
          </fieldset>
        </div>
      </div>
    }
  `,
})
export class FeedSettings {
  protected readonly session = inject(Session);
  private readonly desk = inject(Desk);
  protected readonly sorts = SORTS;
  protected readonly modes = [['List', 'A list'], ['Card', 'Cards'], ['SmallCard', 'Small cards']];
  protected readonly listings = computed(() => [
    ['Subscribed', 'Subscribed'],
    ['Local', 'Local'],
    ['All', 'Everywhere'],
    ...(this.session.moderator() ? [['ModeratorView', 'Moderated']] : []),
  ]);
  protected readonly votes = computed(() => {
    const shown = this.session.me()?.local_user_view.local_user_vote_display_mode;
    return shown && voteSettings(shown);
  });
  protected readonly lists = computed((): Row<Flag>[] => [
    ...(this.session.site()?.site_view.local_site.enable_nsfw === false
      ? []
      : [
          { key: 'show_nsfw' as const, title: 'Show NSFW posts' },
          { key: 'blur_nsfw' as const, title: 'Cover NSFW pictures', note: 'Until you ask to see one' },
        ]),
    { key: 'show_read_posts', title: 'Show posts you have read' },
    { key: 'show_bot_accounts', title: 'Show posts and comments by bots' },
    { key: 'auto_expand', title: 'Open pictures in lists', note: 'Full width, instead of a small one at the side' },
  ]);
  protected readonly reading: Row<Flag>[] = [
    { key: 'show_avatars', title: 'Show avatars and icons', note: 'Or an initial in their place' },
    { key: 'collapse_bot_comments', title: 'Fold away comments by bots' },
    { key: 'open_links_in_new_tab', title: 'Open links in a new tab' },
  ];
  protected readonly tallies: Row<VoteSetting>[] = [
    { key: 'show_upvotes', title: 'Upvotes' },
    { key: 'show_downvotes', title: 'Downvotes' },
    { key: 'show_scores', title: 'Score', note: 'Upvotes less downvotes. Comments show it if any of these three is on' },
    { key: 'show_upvote_percentage', title: 'Percentage upvoted' },
  ];
  protected readonly elsewhere: Row<Flag>[] = [
    { key: 'infinite_scroll_enabled', title: 'Endless scrolling' },
    { key: 'enable_animated_images', title: 'Moving avatars and banners' },
    { key: 'enable_keyboard_navigation', title: 'Keyboard navigation' },
  ];

  protected readonly none: ReadonlySet<number> = new Set();
  private readonly saved = computed(() => new Set(this.session.me()?.discussion_languages));
  protected readonly picked = linkedSignal<ReadonlySet<number>>(() => this.saved());
  protected readonly changed = computed(() => {
    const [picked, saved] = [this.picked(), this.saved()];
    return picked.size !== saved.size || [...picked].some((id) => !saved.has(id));
  });
  protected readonly query = signal('');
  /** Saved languages lead the list; ticking one does not move it. */
  protected readonly languages = computed(() => {
    const words = this.query().trim().toLowerCase();
    const known = this.session.site()?.all_languages ?? [];
    const first = (id: number) => (id === 0 ? 2 : this.saved().has(id) ? 1 : 0);
    return known.filter((l) => l.name.toLowerCase().includes(words) || l.code === words).sort((a, b) => first(b.id) - first(a.id));
  });

  protected save(patch: UserSettings): Promise<boolean> {
    return this.desk.saveSettings(patch);
  }
  protected flag(key: Flag | VoteSetting, on: boolean): void {
    this.save({ [key]: on });
  }
  protected pick(id: number, on: boolean): void {
    const next = new Set(this.picked());
    if (on) next.add(id);
    else next.delete(id);
    this.picked.set(next);
  }
  protected pickAll(): void {
    this.picked.set(new Set(this.session.site()?.all_languages.map((l) => l.id)));
  }
  protected saveLanguages(): void {
    this.desk.saveSettings({ discussion_languages: [...this.picked()].sort((a, b) => a - b) }, 'Languages saved.');
  }
}

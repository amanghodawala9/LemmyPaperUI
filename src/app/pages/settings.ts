import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Api } from '../core/api';
import { Desk } from '../core/desk';
import { pageTitle } from '../core/page';
import { DEFAULT_PREFS, Prefs, PrefsStore } from '../core/prefs';
import { Session } from '../core/session';
import { cleanHost, handle } from '../core/util';
import { MarkdownView } from '../ui/markdown-view';
import { PaperPicker } from '../ui/paper-picker';
import { TypePicker } from '../ui/type-picker';

type Choice = { key: 'images'; title: string; options: [string, string, string][] };
type Toggle = { key: 'grain' | 'thumbnails' | 'hideNsfw' | 'shortcuts'; title: string; note: string };

@Component({
  imports: [MarkdownView, PaperPicker, TypePicker],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1 class="press text-4xl">Settings</h1>
    <p class="mt-2 text-pencil italic">Kept in this browser only.</p>

    <div class="mt-8 grid gap-10 lg:grid-cols-2 lg:gap-14">
      <div class="space-y-9">
        <fieldset>
          <legend class="press mb-2 text-2xl">Paper</legend>
          <app-paper-picker group="theme" />
        </fieldset>
        <fieldset>
          <legend class="press mb-2 text-2xl">Typeface</legend>
          <app-type-picker group="font" />
        </fieldset>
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
        <fieldset>
          <legend class="press mb-2 text-2xl">On the page</legend>
          @for (t of toggles; track t.key) {
            <label class="flex min-h-11 items-center gap-3 border-b border-rule py-1.5">
              <input type="checkbox" class="h-5 w-5 shrink-0 accent-ink" [checked]="p()[t.key]" (change)="prefs.set(t.key, !p()[t.key])" />
              <span>{{ t.title }}<span class="meta block">{{ t.note }}</span></span>
            </label>
          }
        </fieldset>
        <button type="button" class="btn" (click)="prefs.value.set(defaults)">Restore the defaults</button>

        @if (!session.config().lockInstance) {
          <section id="instance" tabindex="-1">
            <h2 class="press text-2xl">Instance</h2>
            <p class="meta">You are reading {{ session.instance() }}. Logins are kept for each instance separately.</p>
            <form class="mt-3 flex gap-2" (submit)="$event.preventDefault(); visit(host.value)">
              <label for="host" class="sr-only">Instance address</label>
              <input #host id="host" class="field" placeholder="lemmy.example.org" autocapitalize="none" spellcheck="false" inputmode="url" [attr.aria-invalid]="bad()" aria-describedby="host-problem" />
              <button class="btn">Open</button>
            </form>
            <p id="host-problem" class="mt-1 text-sm text-oxblood" role="status">{{ bad() ? 'That doesn’t look like an instance address.' : '' }}</p>
            <div class="mt-2 flex flex-wrap gap-2">
              @for (h of session.config().suggestedInstances; track h) {
                <button type="button" class="btn" [attr.aria-pressed]="h === session.instance()" (click)="visit(h)">{{ h }}</button>
              }
            </div>
          </section>
        }

        @if (session.me(); as me) {
          <section>
            <h2 class="press text-2xl">Account</h2>
            <p class="meta">Logged in as {{ me.local_user_view.person.name }}. Email, password and profile are changed
              <a class="link text-ink" [href]="'https://' + session.instance() + '/settings'" target="_blank" rel="noopener noreferrer">on the instance</a>.</p>
            <button type="button" class="btn mt-3" (click)="logout()">Log out</button>
            @if (me.person_blocks.length || me.community_blocks.length) {
              <h3 class="mt-6 font-semibold">Blocked</h3>
              <ul>
                @for (b of me.community_blocks; track b.community.id) {
                  <li class="flex items-center justify-between gap-3 border-b border-rule">!{{ handle(b.community) }}<button type="button" class="tool" (click)="unblock('community', b.community.id)">Unblock</button></li>
                }
                @for (b of me.person_blocks; track b.target.id) {
                  <li class="flex items-center justify-between gap-3 border-b border-rule">&#64;{{ handle(b.target) }}<button type="button" class="tool" (click)="unblock('person', b.target.id)">Unblock</button></li>
                }
              </ul>
            }
          </section>
        }
      </div>
    </div>
  `,
})
export class SettingsPage {
  protected readonly session = inject(Session);
  protected readonly prefs = inject(PrefsStore);
  private readonly api = inject(Api);
  private readonly desk = inject(Desk);
  private readonly router = inject(Router);
  protected readonly p = this.prefs.value;
  protected readonly defaults = DEFAULT_PREFS;
  protected readonly bad = signal(false);
  protected readonly handle = handle;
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
  ];
  protected readonly toggles: Toggle[] = [
    { key: 'grain', title: 'Paper grain', note: 'A faint fibre in the page' },
    { key: 'thumbnails', title: 'Small pictures in lists', note: 'Turn off for a text-only page' },
    { key: 'hideNsfw', title: 'Cover NSFW pictures', note: 'Blurs them, and leaves NSFW posts out of lists for guests' },
    { key: 'shortcuts', title: 'Keyboard shortcuts', note: 'J and K move between posts, / opens search' },
  ];
  constructor() {
    pageTitle(() => 'Settings');
  }
  protected choose(key: Choice['key'], value: string): void {
    this.prefs.set(key, value as Prefs[typeof key]);
  }
  protected visit(text: string): void {
    const host = cleanHost(text);
    this.bad.set(!host);
    if (host) this.router.navigate(['/', host]);
  }
  protected async logout(): Promise<void> {
    // The token is dropped here even if the instance can't be told.
    await this.api.logout().catch(() => null);
    this.session.setToken(this.session.instance(), null);
    this.session.unread.set({ replies: 0, mentions: 0, private_messages: 0 });
    this.api.forget();
    await this.desk.refreshSite();
    this.desk.say('Logged out.');
  }
  protected async unblock(kind: 'community' | 'person', id: number): Promise<void> {
    const ok = await this.desk.attempt(() => (kind === 'community' ? this.api.blockCommunity(id, false) : this.api.blockPerson(id, false)), 'Unblocked.');
    if (!ok) return;
    this.api.forget();
    this.desk.refreshSite();
  }
}

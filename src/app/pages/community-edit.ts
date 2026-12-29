import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, resource, signal, viewChild } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Api, messageOf } from '../core/api';
import { Desk } from '../core/desk';
import type { ModeratorView } from '../core/models';
import { pageTitle } from '../core/page';
import { Session } from '../core/session';
import { handle } from '../core/util';
import { Blank, Waiting } from '../ui/bits';
import { Composer } from '../ui/composer';
import { PictureField } from '../ui/picture-field';
import { Toggle } from '../ui/toggle';

/** Founds a community, or changes one the reader moderates. */
@Component({
  imports: [RouterLink, Composer, PictureField, Toggle, Blank, Waiting],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block max-w-2xl' },
  template: `
    <h1 class="press text-4xl">{{ name() ? 'Edit this community' : 'Start a community' }}</h1>
    @if (!session.loggedIn()) {
      <app-blank title="A library card, please" text="Log in first."><a class="btn btn-ink mt-6" [routerLink]="session.to('login')" [queryParams]="{ back: here }">Log in</a></app-blank>
    } @else if (name() && !old.hasValue()) {
      @if (old.error(); as e) { <app-blank title="This page is missing" [text]="message(e)" [retry]="true" (again)="old.reload()" /> }
      @else { <app-waiting [lines]="3" /> }
    } @else if (closed(); as why) {
      <app-blank title="Not from here" [text]="why" />
    } @else {
      @let f = form();
      <form class="mt-6 space-y-6" (submit)="$event.preventDefault(); save()">
        @if (!name()) {
          <div><label for="cname">Name</label>
            <input #cname id="cname" class="field mt-1" autocapitalize="none" autocomplete="off" spellcheck="false" minlength="3" [attr.maxlength]="session.site()?.site_view?.local_site?.actor_name_max_length ?? 20" pattern="[a-z0-9_]+" title="Small letters, numbers and underscores" required [value]="f.name" (input)="set({ name: cname.value })" />
            <p class="meta mt-1">Its address: !{{ f.name || 'name' }}&#64;{{ session.instance() }}. Small letters, numbers and underscores. It can’t be changed later.</p></div>
        }
        <div><label for="ctitle">Title</label>
          <input #ctitle id="ctitle" class="field mt-1" dir="auto" autocomplete="off" minlength="3" maxlength="100" required [value]="f.title" (input)="set({ title: ctitle.value })" /></div>
        <app-composer label="About it, and its rules" [rows]="8" [start]="f.description" (startChange)="set({ description: $event })" />
        <app-picture-field label="Icon" [value]="f.icon" (valueChange)="set({ icon: $event })" />
        <app-picture-field label="Banner" [wide]="true" [value]="f.banner" (valueChange)="set({ banner: $event })" />
        <div>
          <app-toggle title="Not safe for work" [on]="f.nsfw" (changed)="set({ nsfw: $event })" />
          <app-toggle title="Only moderators can post" note="Anyone can still comment" [on]="f.posting_restricted_to_mods" (changed)="set({ posting_restricted_to_mods: $event })" />
          <app-toggle title="Only for this instance" note="Hidden from guests and from other instances" [on]="f.local" (changed)="set({ local: $event })" />
        </div>
        <div class="flex flex-wrap gap-3">
          <button class="btn btn-ink" [disabled]="busy() || !!composer()?.uploading()">{{ busy() ? 'Sending…' : name() ? 'Save changes' : 'Start it' }}</button>
          @if (name()) { <a class="btn" [routerLink]="session.to('c', name()!)">Back to the community</a> }
        </div>
      </form>
      @if (old.hasValue()) {
        <section class="mt-10">
          <h2 class="press text-2xl">Moderators</h2>
          <ul class="mt-1">
            @for (m of old.value().moderators; track m.moderator.id) {
              <li class="flex min-h-11 items-center justify-between gap-3 border-b border-rule">&#64;{{ handle(m.moderator) }}
                @if (old.value().moderators.length > 1) { <button type="button" class="tool" [attr.aria-label]="'Remove ' + handle(m.moderator) + ' as moderator'" (click)="dismiss(m)">{{ m.moderator.id === session.myId() ? 'Step down' : 'Remove' }}</button> }
              </li>
            }
          </ul>
          <form class="mt-3" (submit)="$event.preventDefault(); appoint(who)">
            <label for="who">Appoint a moderator</label>
            <div class="mt-1 flex gap-2"><input #who id="who" class="field" placeholder="name or name&#64;example.org" autocapitalize="none" autocomplete="off" spellcheck="false" required /><button class="btn" [disabled]="busy()">Appoint</button></div>
          </form>
        </section>
        @if (founder()) {
          <section class="mt-10">
            <h2 class="press text-2xl">{{ gone() ? 'Restore' : 'Delete' }} this community</h2>
            <p class="mt-2 text-pencil">{{ gone() ? 'It comes back with all its posts.' : 'It disappears for everyone. You can restore it later from this page.' }}</p>
            <button type="button" class="btn mt-3 text-oxblood" (click)="erase()">{{ gone() ? 'Restore it' : 'Delete it' }}</button>
          </section>
        }
      }
    }
  `,
})
export class CommunityEditPage {
  protected readonly session = inject(Session);
  private readonly api = inject(Api);
  private readonly desk = inject(Desk);
  private readonly router = inject(Router);
  readonly name = input<string>();
  protected readonly here = this.router.url;
  protected readonly message = messageOf;
  protected readonly handle = handle;
  protected readonly busy = signal(false);
  protected readonly composer = viewChild(Composer);
  protected readonly old = resource({
    params: () => (this.name() && this.session.loggedIn() ? { name: this.name()!, host: this.session.instance() } : undefined),
    loader: ({ params, abortSignal }) => this.api.community(params.name, abortSignal),
  });
  private readonly community = computed(() => (this.old.hasValue() ? this.old.value().community_view.community : undefined));
  protected readonly closed = computed(() => {
    const c = this.community();
    if (!this.session.site()) return '';
    if (c) return this.session.canModerate(c.id) ? '' : 'Only this community’s moderators can change it.';
    return this.session.site()?.site_view.local_site.community_creation_admin_only && !this.session.admin() ? 'Only admins can start communities on this instance.' : '';
  });
  protected readonly founder = computed(() => this.old.hasValue() && this.old.value().moderators[0]?.moderator.id === this.session.myId());
  protected readonly gone = computed(() => !!this.community()?.deleted);
  protected readonly form = linkedSignal({
    // Changes to the moderators or a deletion leave the form alone.
    source: () => this.community()?.id,
    computation: () => {
      const c = this.community();
      return {
        name: '',
        title: c?.title ?? '',
        description: c?.description ?? '',
        icon: c?.icon ?? '',
        banner: c?.banner ?? '',
        nsfw: c?.nsfw ?? false,
        posting_restricted_to_mods: c?.posting_restricted_to_mods ?? false,
        local: c?.visibility === 'LocalOnly',
      };
    },
  });

  constructor() {
    pageTitle(() => (this.name() ? 'Edit this community' : 'Start a community'));
  }
  protected set(patch: Partial<ReturnType<typeof this.form>>): void {
    this.form.update((f) => ({ ...f, ...patch }));
  }
  protected async save(): Promise<void> {
    if (this.busy()) return;
    const { name, local, icon, banner, description, ...rest } = this.form();
    const c = this.community();
    const visibility = local ? 'LocalOnly' : 'Public';
    this.busy.set(true);
    const made = await this.desk.attempt(
      () =>
        c
          ? this.api.editCommunity({ community_id: c.id, ...rest, icon, banner, description, visibility })
          : this.api.createCommunity({ name: name.trim(), ...rest, icon: icon || undefined, banner: banner || undefined, description: description || undefined, visibility }),
      c ? 'Changes saved.' : 'Your community is open.',
    );
    this.busy.set(false);
    if (!made) return;
    this.api.forget();
    await this.desk.refreshSite();
    this.router.navigate(this.session.to('c', handle(made.community)));
  }
  protected async appoint(box: HTMLInputElement): Promise<void> {
    this.busy.set(true);
    const name = box.value.trim().replace(/^@/, '').replace(new RegExp(`@${this.session.instance().replaceAll('.', '\\.')}$`), '');
    const done = await this.desk.attempt(async () => {
      const { person_view } = await this.api.person({ username: name, limit: 1 });
      return this.api.setModerator(this.community()!.id, person_view.person.id, true);
    }, 'Appointed.');
    this.busy.set(false);
    if (!done) return;
    box.value = '';
    this.moderators(done);
  }
  protected async dismiss({ moderator }: ModeratorView): Promise<void> {
    const self = moderator.id === this.session.myId();
    const yes = await this.desk.ask({ title: self ? 'Step down as moderator?' : `Remove @${handle(moderator)} as moderator?`, text: self ? 'Only another moderator can appoint you again.' : '', confirm: self ? 'Step down' : 'Remove' });
    if (yes === null) return;
    const done = await this.desk.attempt(() => this.api.setModerator(this.community()!.id, moderator.id, false));
    if (!done) return;
    this.moderators(done);
    if (self) await this.desk.refreshSite();
  }
  private moderators(moderators: ModeratorView[]): void {
    this.old.update((o) => o && { ...o, moderators });
  }
  protected async erase(): Promise<void> {
    const c = this.community()!;
    if (!c.deleted && (await this.desk.ask({ title: `Delete ${c.title}?`, text: 'Its posts disappear with it, for everyone.', confirm: 'Delete' })) === null) return;
    const community_view = await this.desk.attempt(() => this.api.deleteCommunity(c.id, !c.deleted), c.deleted ? 'Restored.' : 'Deleted.');
    if (!community_view) return;
    this.old.update((o) => o && { ...o, community_view });
    this.api.forget();
  }
}

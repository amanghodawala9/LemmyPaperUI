import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, input, linkedSignal, resource, signal, viewChild } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Api, messageOf } from '../core/api';
import { Desk } from '../core/desk';
import { pageTitle } from '../core/page';
import { Session } from '../core/session';
import { handle, safeUrl } from '../core/util';
import { Blank, Waiting } from '../ui/bits';
import { Composer } from '../ui/composer';

@Component({
  imports: [RouterLink, Composer, Blank, Waiting],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1 class="press text-4xl">{{ id() ? 'Edit your post' : 'Write a post' }}</h1>
    @if (!session.loggedIn()) {
      <app-blank title="A library card, please" text="Log in before you write.">
        <a class="btn btn-ink mt-6" [routerLink]="session.to('login')" [queryParams]="{ back: here }">Log in</a>
      </app-blank>
    } @else if (id() && !old.hasValue()) {
      @if (old.error(); as e) { <app-blank title="This page is missing" [text]="message(e)" [retry]="true" (again)="old.reload()" /> }
      @else { <app-waiting [lines]="3" /> }
    } @else {
      <form class="mt-6 max-w-2xl space-y-5" (submit)="$event.preventDefault(); submit(title.value, url.value, nsfw.checked, place()?.nativeElement?.value)">
        @if (!id()) {
          <div>
            <label for="community">Community</label>
            <input #community id="community" class="field mt-1" list="mine" placeholder="cooking, or cooking&#64;lemmy.world" autocapitalize="none" spellcheck="false" [value]="c() ?? ''" [attr.aria-invalid]="!!problems().community" aria-describedby="community-problem" />
            <datalist id="mine">@for (f of follows(); track f) { <option [value]="f"></option> }</datalist>
            <p id="community-problem" class="mt-1 text-sm text-oxblood">{{ problems().community }}</p>
          </div>
        }
        <div>
          <label for="title">Title</label>
          <input #title id="title" class="field mt-1" maxlength="200" dir="auto" [value]="post()?.name ?? ''" [attr.aria-invalid]="!!problems().title" aria-describedby="title-problem" />
          <p id="title-problem" class="mt-1 text-sm text-oxblood">{{ problems().title }}</p>
        </div>
        <div>
          <label for="url">Link <i class="text-pencil">(optional)</i></label>
          <input #url id="url" class="field mt-1" type="url" inputmode="url" placeholder="https://" [value]="post()?.url ?? ''" [attr.aria-invalid]="!!problems().url" aria-describedby="url-problem" />
          <p id="url-problem" class="mt-1 text-sm text-oxblood">{{ problems().url }}</p>
        </div>
        <app-composer label="Text (optional)" [rows]="10" [start]="post()?.body ?? ''" />
        <label class="flex min-h-11 items-center gap-3"><input #nsfw type="checkbox" class="h-5 w-5 accent-ink" [checked]="post()?.nsfw ?? false" />Not safe for work</label>
        <button class="btn btn-ink" [disabled]="busy()">{{ busy() ? 'Sending…' : id() ? 'Save changes' : 'Publish' }}</button>
      </form>
    }
  `,
})
export class SubmitPage {
  protected readonly session = inject(Session);
  private readonly api = inject(Api);
  private readonly desk = inject(Desk);
  private readonly router = inject(Router);
  readonly id = input<string>();
  readonly c = input<string>();
  protected readonly here = this.router.url;
  protected readonly message = messageOf;
  protected readonly busy = signal(false);
  protected readonly problems = linkedSignal<string | undefined, { community?: string; title?: string; url?: string }>({ source: this.id, computation: () => ({}) });
  private readonly body = viewChild(Composer);
  protected readonly place = viewChild<ElementRef<HTMLInputElement>>('community');
  protected readonly follows = computed(() => (this.session.me()?.follows ?? []).map((f) => handle(f.community)));
  protected readonly old = resource({
    params: () => (this.id() && this.session.loggedIn() ? { id: Number(this.id()), host: this.session.instance() } : undefined),
    loader: ({ params, abortSignal }) => this.api.post(params.id, abortSignal),
  });
  protected readonly post = computed(() => (this.id() && this.old.hasValue() ? this.old.value().post_view.post : undefined));

  constructor() {
    pageTitle(() => (this.id() ? 'Edit your post' : 'Write a post'));
  }
  protected async submit(title: string, link: string, nsfw: boolean, community?: string): Promise<void> {
    if (this.busy()) return;
    const name = title.trim();
    const url = link.trim();
    const where = (community ?? '').trim().replace(/^!/, '');
    const problems: { community?: string; title?: string; url?: string } = {};
    if (!this.id() && !where) problems.community = 'Say which community this is for.';
    if (name.length < 3) problems.title = 'Give your post a title of at least three letters.';
    if (url && !safeUrl(url)) problems.url = 'Links start with https:// or http://.';
    this.problems.set(problems);
    const first = Object.keys(problems)[0];
    if (first) {
      document.getElementById(first)?.focus();
      return;
    }
    this.busy.set(true);
    const body = this.body()?.text().trim() ?? '';
    const made = await this.desk.attempt(async () => {
      const post_id = this.id();
      // An empty string clears a field on edit; a new post simply leaves it out.
      if (post_id) return this.api.editPost({ post_id: Number(post_id), name, url, body, nsfw });
      const { community_view } = await this.api.community(where);
      return this.api.createPost({ community_id: community_view.community.id, name, url: url || undefined, body: body || undefined, nsfw });
    });
    this.busy.set(false);
    if (!made) return;
    this.api.forget();
    this.router.navigate(this.session.to('post', made.post.id), { replaceUrl: true });
  }
}

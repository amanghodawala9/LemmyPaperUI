import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, resource, signal, viewChild } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Api, messageOf } from '../core/api';
import { Desk } from '../core/desk';
import type { Post } from '../core/models';
import { pageTitle } from '../core/page';
import { readJson, writeJson } from '../core/prefs';
import { Session } from '../core/session';
import { mediaOf, pictureIn, safeUrl, tidyUrl } from '../core/util';
import { Blank, Waiting } from '../ui/bits';
import { CommunityPicker } from '../ui/community-picker';
import { Composer } from '../ui/composer';
import { Icon } from '../ui/icon';

interface Draft {
  community: string;
  title: string;
  url: string;
  alt: string;
  body: string;
  nsfw: boolean;
  /** A language's number; 0 leaves it to the instance. */
  lang: number;
  /** The community the page was opened for, so a later choice outlives a reload. */
  from?: string;
}
type Problems = Partial<Record<keyof Draft, string>>;

@Component({
  imports: [RouterLink, Composer, CommunityPicker, Icon, Blank, Waiting],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1 class="press text-4xl">{{ id() ? 'Edit your post' : x() ? 'Cross-post' : 'Write a post' }}</h1>
    @if (!session.loggedIn()) {
      <app-blank title="A library card, please" text="Log in before you write.">
        <a class="btn btn-ink mt-6" [routerLink]="session.to('login')" [queryParams]="{ back: here }">Log in</a>
      </app-blank>
    } @else if (source() && !old.hasValue()) {
      @if (old.error(); as e) { <app-blank title="This page is missing" [text]="message(e)" [retry]="true" (again)="old.reload()" /> }
      @else { <app-waiting [lines]="3" /> }
    } @else {
      @let d = draft();
      @if (opened().restored) {
        <p class="mt-4 max-w-2xl border-y border-rule py-2 text-pencil" role="status">
          <i>{{ id() ? 'Your unsaved changes are still here.' : 'Here is the draft you left.' }}</i>
          <button type="button" class="link ml-2 text-ink" (click)="discard()">{{ id() ? 'Discard them' : 'Start afresh' }}</button>
        </p>
      }
      <form class="mt-6 max-w-2xl space-y-5" novalidate (submit)="$event.preventDefault(); submit()" (keydown.control.enter)="$event.preventDefault(); submit()" (keydown.meta.enter)="$event.preventDefault(); submit()">
        @if (!id()) {
          <app-community-picker [value]="d.community" (valueChange)="set({ community: $event })" [problem]="problems().community" (picked)="title.focus()" />
        }
        <div>
          <div class="flex items-baseline justify-between gap-3">
            <label for="title">Title</label>
            @if (d.title.length > 140) { <span class="meta">{{ d.title.length }} of 200</span> }
          </div>
          <input #title id="title" class="field mt-1 text-lg font-semibold" maxlength="200" dir="auto" autocomplete="off" [value]="d.title" (input)="set({ title: title.value })" (keydown.enter)="$event.preventDefault()"
            [attr.aria-invalid]="!!problems().title" aria-describedby="title-problem" />
          <p id="title-problem" class="mt-1 text-sm text-oxblood">{{ problems().title }}</p>
        </div>
        <div (paste)="take($event, $event.clipboardData)" (drop)="take($event, $event.dataTransfer)" (dragover)="$event.preventDefault()">
          <label for="url">Link or picture <i class="text-pencil">(optional)</i></label>
          <div class="mt-1 flex flex-wrap gap-2">
            <input #url id="url" class="field min-w-0 flex-[1_1_14rem]" type="url" inputmode="url" autocomplete="off" placeholder="https://" [value]="d.url" (input)="set({ url: url.value })" (change)="set({ url: tidy(url.value) })" (keydown.enter)="$event.preventDefault()"
              [attr.aria-invalid]="!!problems().url" aria-describedby="url-problem" />
            <button type="button" class="btn" [disabled]="uploading()" (click)="picker.click()"><app-icon name="picture" />{{ uploading() ? 'Adding…' : image() ? 'Change picture' : 'Add a picture' }}</button>
            <input #picker type="file" accept="image/*" hidden (change)="upload(picker.files?.[0]); picker.value = ''" />
          </div>
          <p id="url-problem" class="mt-1 text-sm text-oxblood">{{ problems().url }}</p>
          @if (suggestion(); as s) {
            <button type="button" class="link mt-1 text-left text-sm" (click)="set({ title: s })">Use the page’s title: “{{ s }}”</button>
          }
          @if (image(); as src) {
            <div class="mt-2 flex flex-wrap items-start gap-4 border border-rule bg-sheet p-3">
              <img class="plate max-h-48 max-w-full sm:max-w-56" [src]="src" alt="The picture in your post" />
              <div class="min-w-0 flex-[1_1_14rem]">
                <label for="alt" class="text-sm">Describe the picture for people who can’t see it</label>
                <textarea #alt id="alt" class="field mt-1" rows="2" maxlength="1500" dir="auto" [value]="d.alt" (input)="set({ alt: alt.value })"></textarea>
                <button type="button" class="tool mt-1 -ml-2" (click)="set({ url: '', alt: '' })"><app-icon name="close" />Remove picture</button>
              </div>
            </div>
          }
        </div>
        <app-composer label="Text (optional)" [rows]="10" [start]="d.body" (startChange)="set({ body: $event })" />
        @if (languages().length > 1) {
          <div>
            <label for="lang">Language</label>
            <select #lang id="lang" class="field mt-1 max-w-xs" (change)="set({ lang: +lang.value })">
              @for (l of languages(); track l.id) { <option [value]="l.id" [selected]="l.id === d.lang">{{ l.id ? l.name : 'Not stated' }}</option> }
            </select>
          </div>
        }
        <label class="flex min-h-11 items-center gap-3">
          <input #nsfw type="checkbox" class="h-5 w-5 shrink-0 accent-ink" [checked]="d.nsfw" (change)="set({ nsfw: nsfw.checked })" />
          <span>Not safe for work <span class="meta block">Hides the picture until a reader asks for it.</span></span>
        </label>
        <div class="flex flex-wrap items-center gap-3 border-t border-rule pt-4">
          <button class="btn btn-ink" [disabled]="busy() || adding()">{{ busy() ? 'Sending…' : adding() ? 'Adding your picture…' : id() ? 'Save changes' : 'Publish' }}</button>
          @if (id()) { <a class="btn" [routerLink]="session.to('post', id()!)">Back to the post</a> }
          @if (changed()) {
            <p class="meta">Draft kept on this device. <button type="button" class="link" [disabled]="busy()" (click)="discard()">Discard</button></p>
          }
        </div>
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
  /** A post to print again in another community. */
  readonly x = input<string>();
  protected readonly source = computed(() => this.id() ?? this.x());
  protected readonly here = this.router.url;
  protected readonly message = messageOf;
  protected readonly tidy = tidyUrl;
  protected readonly busy = signal(false);
  protected readonly uploading = signal(false);
  private readonly composer = viewChild(Composer);
  private readonly place = viewChild(CommunityPicker);
  protected readonly adding = computed(() => this.uploading() || !!this.composer()?.uploading());

  protected readonly old = resource({
    params: () => (this.source() && this.session.loggedIn() ? { id: Number(this.source()), host: this.session.instance() } : undefined),
    loader: ({ params, abortSignal }) => this.api.post(params.id, abortSignal),
  });
  protected readonly post = computed(() => (this.source() && this.old.hasValue() ? this.old.value().post_view.post : undefined));

  private readonly key = computed(() => `paper.draft.${this.session.instance()}.${this.id() ?? (this.x() ? `x${this.x()}` : 'new')}`);
  /** The page as it would be with nothing typed. */
  private readonly clean = computed<Draft>(() => {
    const p = this.post();
    return { community: this.c() ?? '', title: p?.name ?? '', url: p?.url ?? '', alt: p?.alt_text ?? '', body: (this.x() && p ? quoted(p) : p?.body) ?? '', nsfw: p?.nsfw ?? false, lang: p?.language_id ?? 0, from: this.c() };
  });
  private readonly thrown = signal(0);
  protected readonly opened = computed(() => {
    this.thrown();
    const clean = this.clean();
    const kept = readJson<Partial<Draft>>(this.key(), {});
    const draft = { ...clean, ...kept, from: clean.from };
    // Arriving from another community's page means writing for that one.
    if (clean.from && kept.from !== clean.from) draft.community = clean.from;
    return { draft, restored: differs(draft, clean) };
  });
  protected readonly draft = linkedSignal(() => this.opened().draft);
  protected readonly changed = computed(() => differs(this.draft(), this.clean()));
  protected readonly problems = linkedSignal<unknown, Problems>({ source: this.opened, computation: () => ({}) });

  /** The reader's own languages; all of them for someone who hasn't chosen, or whose post uses another. */
  protected readonly languages = computed(() => {
    const known = this.session.site()?.all_languages ?? [];
    const mine = new Set(this.session.me()?.discussion_languages);
    return mine.size ? known.filter((l) => mine.has(l.id) || l.id === 0 || l.id === this.draft().lang) : known;
  });
  protected readonly image = computed(() => {
    const url = this.draft().url.trim();
    const post = this.post();
    return mediaOf({ url, url_content_type: url === post?.url ? post.url_content_type : undefined }) === 'image' ? url : null;
  });
  private readonly page = resource({
    params: () => {
      const url = this.draft().url.trim();
      return this.session.loggedIn() && url !== this.post()?.url && validUrl(url) && mediaOf({ url }) === 'link' ? { url, host: this.session.instance() } : undefined;
    },
    loader: async ({ params, abortSignal }) => {
      await new Promise((r) => setTimeout(r, 600)); // Let the typing pause first.
      abortSignal.throwIfAborted();
      return this.api.pageTitle(params.url, abortSignal);
    },
  });
  protected readonly suggestion = computed(() => {
    const title = this.page.hasValue() ? this.page.value().replace(/\s+/g, ' ').trim().slice(0, 200) : '';
    return title.length > 2 && title !== this.draft().title.trim() ? title : null;
  });

  constructor() {
    pageTitle(() => (this.id() ? 'Edit your post' : this.x() ? 'Cross-post' : 'Write a post'));
  }
  protected set(patch: Partial<Draft>): void {
    this.draft.update((d) => ({ ...d, ...patch }));
    this.problems.update((p) => {
      const left = { ...p };
      for (const k of Object.keys(patch)) delete left[k as keyof Draft];
      return left;
    });
    if (this.changed()) writeJson(this.key(), this.draft());
    else this.drop();
  }
  private drop(): void {
    try {
      localStorage.removeItem(this.key());
    } catch {
      // Blocked storage never held a draft.
    }
  }
  protected async discard(): Promise<void> {
    const question = this.id()
      ? { title: 'Discard your changes?', text: 'The post stays as it was.', confirm: 'Discard' }
      : { title: 'Discard this draft?', text: 'What you have written here can’t be brought back.', confirm: 'Discard' };
    if ((await this.desk.ask(question)) === null) return;
    this.drop();
    this.thrown.update((n) => n + 1);
  }
  protected take(event: Event, data: DataTransfer | null): void {
    const file = pictureIn(data);
    if (event.type === 'drop' && data?.files.length) event.preventDefault(); // Or the browser would open the file.
    if (!file) return;
    event.preventDefault();
    this.upload(file);
  }
  protected async upload(file: File | undefined): Promise<void> {
    if (!file || this.uploading()) return;
    const key = this.key();
    this.uploading.set(true);
    const url = await this.desk.attempt(() => this.api.upload(file));
    this.uploading.set(false);
    if (url && key === this.key()) this.set({ url, alt: '' });
  }
  protected async submit(): Promise<void> {
    if (this.busy() || this.adding()) return;
    const { community, title, alt, body: text, nsfw, lang } = this.draft();
    const name = title.trim();
    const url = tidyUrl(this.draft().url);
    const problems: Problems = {};
    if (!this.id() && !community) problems.community = 'Choose a community for your post.';
    if (name.length < 3) problems.title = 'Give your post a title of at least three letters.';
    if (url && !validUrl(url)) problems.url = 'That doesn’t look like a web address. Links start with https://';
    this.problems.set(problems);
    const first = Object.keys(problems)[0];
    if (first) {
      document.getElementById(first)?.focus();
      return;
    }
    this.busy.set(true);
    const body = text.trim();
    const alt_text = this.image() || url === this.post()?.url ? alt.trim() : '';
    const post_id = this.id();
    const made = await this.desk.attempt(async () => {
      // An empty string clears a field on edit; a new post simply leaves it out.
      if (post_id) return this.api.editPost({ post_id: Number(post_id), name, url, body, alt_text, nsfw, language_id: lang });
      const found = this.place()?.found;
      const { community_view } = found?.hasValue() ? found.value() : await this.api.community(community);
      return this.api.createPost({ community_id: community_view.community.id, name, url: url || undefined, body: body || undefined, alt_text: alt_text || undefined, nsfw, language_id: lang || undefined });
    }, post_id ? 'Changes saved.' : 'Your post is published.');
    this.busy.set(false);
    if (!made) return;
    this.drop();
    this.api.forget();
    this.router.navigate(this.session.to('post', made.post.id), { replaceUrl: true });
  }
}

/** A cross-post says where it came from, and quotes it. */
const quoted = (p: Post): string => [`Cross-posted from: ${p.ap_id}`, ...(p.body ? [p.body.replace(/^/gm, '> ')] : [])].join('\n\n');
const validUrl = (url: string): boolean => !!safeUrl(url) && URL.canParse(url);
/** Choosing a community alone is not worth keeping a draft for. */
const differs = (a: Draft, b: Draft): boolean => (['title', 'url', 'alt', 'body', 'nsfw', 'lang'] as const).some((k) => a[k] !== b[k]);

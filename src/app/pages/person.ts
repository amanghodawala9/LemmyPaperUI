import { ChangeDetectionStrategy, Component, computed, inject, input, resource, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api, messageOf } from '../core/api';
import { Desk } from '../core/desk';
import type { CommentView, PostView } from '../core/models';
import { pageNumber, pageTitle } from '../core/page';
import { Session } from '../core/session';
import { hostOf } from '../core/util';
import { Blank, PluralPipe, Seal, Waiting, When } from '../ui/bits';
import { CommentItem } from '../ui/comment';
import { Composer } from '../ui/composer';
import { MarkdownView } from '../ui/markdown-view';
import { Pager } from '../ui/pager';
import { PostItem } from '../ui/post-item';

@Component({
  imports: [RouterLink, Seal, When, PluralPipe, MarkdownView, PostItem, CommentItem, Composer, Pager, Waiting, Blank],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'mx-auto block max-w-3xl' },
  template: `
    @if (detail.hasValue()) {
      @let d = detail.value();
      @let p = d.person_view.person;
      <header class="border-b border-ink pb-5">
        <div class="flex items-center gap-4">
          <app-seal [image]="p.avatar" [name]="p.name" [size]="4.5" />
          <div class="min-w-0">
            <h1 class="press text-3xl sm:text-4xl">{{ p.display_name || p.name }}</h1>
            <p class="meta mt-1">&#64;{{ p.name }}&#64;{{ home() }} · joined <app-when [iso]="p.published" /> ·
              {{ d.person_view.counts.post_count | plural: 'post' }} · {{ d.person_view.counts.comment_count | plural: 'comment' }}</p>
          </div>
        </div>
        @if (p.bio) { <app-markdown class="mt-4 max-w-[68ch]" [source]="p.bio" /> }
        @if (session.loggedIn() && !self()) {
          <div class="mt-4 flex flex-wrap gap-2">
            <button type="button" class="btn" [attr.aria-expanded]="writing()" (click)="writing.set(!writing())">Write a letter</button>
            <button type="button" class="btn" (click)="block(p.id)">{{ blocked() ? 'Unblock' : 'Block' }}</button>
          </div>
          @if (writing()) {
            <app-composer class="mt-4 max-w-[68ch]" label="Private message" action="Send" [busy]="busy()" (send)="message(p.id, $event)" (cancel)="writing.set(false)" />
          }
        }
      </header>
      <nav class="flex flex-wrap gap-x-5 border-b border-rule pt-2" aria-label="Sections">
        @for (t of tabs(); track t[0]) {
          <a class="tab" [routerLink]="[]" [queryParams]="{ show: t[0], n: null }" [attr.aria-current]="t[0] === tab() ? 'true' : null">{{ t[1] }}</a>
        }
      </nav>
      @if (tab() !== 'comments') {
        @for (v of d.posts; track v.post.id) { <app-post-item [view]="v" (changed)="setPost($event)" /> }
      }
      @if (tab() !== 'posts') {
        @for (v of d.comments; track v.comment.id) { <app-comment class="border-b border-rule pb-2" [single]="v" (changed)="setComment($event)" /> }
      }
      @if (!shown()) { <app-blank title="A blank page" text="There is nothing to read here yet." /> }
      <app-pager [page]="number()" [next]="shown() >= 20 ? { n: number() + 1 } : null" />
    } @else if (detail.error(); as e) {
      <app-blank title="No such reader" [text]="explain(e)" [retry]="true" (again)="detail.reload()" />
    } @else { <app-waiting /> }
  `,
})
export class PersonPage {
  protected readonly session = inject(Session);
  private readonly api = inject(Api);
  private readonly desk = inject(Desk);
  readonly name = input.required<string>();
  readonly section = input<string | undefined>(undefined, { alias: 'show' });
  readonly n = input<string>();
  protected readonly explain = messageOf;
  protected readonly number = computed(() => pageNumber(this.n()));
  protected readonly writing = signal(false);
  protected readonly busy = signal(false);

  protected readonly self = computed(() => {
    const me = this.session.me()?.local_user_view.person;
    return !!me && this.name().toLowerCase() === me.name.toLowerCase();
  });
  protected readonly tabs = computed(() => [['posts', 'Posts'], ['comments', 'Comments'], ...(this.self() ? [['saved', 'Saved']] : [])]);
  protected readonly tab = computed(() => (this.tabs().some(([k]) => k === this.section()) ? this.section()! : 'posts'));
  protected readonly detail = resource({
    params: () => ({
      q: { username: this.name(), sort: 'New', page: this.number(), saved_only: this.tab() === 'saved' || undefined },
      host: this.session.instance(),
      member: this.session.loggedIn(),
    }),
    loader: ({ params, abortSignal }) => this.api.person(params.q, abortSignal),
  });
  protected readonly home = computed(() => (this.detail.hasValue() ? hostOf(this.detail.value().person_view.person.actor_id) : ''));
  protected readonly shown = computed(() => {
    if (!this.detail.hasValue()) return 0;
    const { posts, comments } = this.detail.value();
    return this.tab() === 'posts' ? posts.length : this.tab() === 'comments' ? comments.length : Math.max(posts.length, comments.length);
  });
  protected readonly blocked = computed(() => {
    const id = this.detail.hasValue() ? this.detail.value().person_view.person.id : 0;
    return !!this.session.me()?.person_blocks.some((b) => b.target.id === id);
  });
  constructor() {
    pageTitle(() => this.name());
  }
  protected setPost(v: PostView): void {
    this.detail.update((d) => d && { ...d, posts: d.posts.map((p) => (p.post.id === v.post.id ? v : p)) });
  }
  protected setComment(v: CommentView): void {
    this.detail.update((d) => d && { ...d, comments: d.comments.map((c) => (c.comment.id === v.comment.id ? v : c)) });
  }
  protected async block(id: number): Promise<void> {
    const was = this.blocked();
    const ok = await this.desk.attempt(() => this.api.blockPerson(id, !was), was ? 'Unblocked.' : 'Blocked. You won’t see what they write.');
    if (!ok) return;
    this.api.forget();
    await this.desk.refreshSite();
  }
  protected async message(id: number, text: string): Promise<void> {
    this.busy.set(true);
    const ok = await this.desk.attempt(() => this.api.sendMessage(id, text), 'Letter sent.');
    this.busy.set(false);
    if (ok) this.writing.set(false);
  }
}

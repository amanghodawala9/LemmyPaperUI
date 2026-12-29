import { ChangeDetectionStrategy, Component, computed, inject, input, resource, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Api, messageOf } from '../core/api';
import { Desk } from '../core/desk';
import type { CommentView, PostView } from '../core/models';
import { pageNumber, pageTitle } from '../core/page';
import { Session } from '../core/session';
import { hostOf } from '../core/util';
import { Blank, CommunityLink, PluralPipe, Seal, Waiting, When } from '../ui/bits';
import { CommentItem } from '../ui/comment';
import { Composer } from '../ui/composer';
import { MarkdownView } from '../ui/markdown-view';
import { Pager } from '../ui/pager';
import { PostItem } from '../ui/post-item';

const ORDERS = [['New', 'Newest'], ['Old', 'Oldest'], ['TopAll', 'Top'], ['Controversial', 'Controversial']] as const;

@Component({
  imports: [RouterLink, CommunityLink, Seal, When, PluralPipe, MarkdownView, PostItem, CommentItem, Composer, Pager, Waiting, Blank],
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
        @if (p.banned || p.bot_account || p.matrix_user_id) {
          <p class="meta mt-3 flex flex-wrap gap-x-3">
            @if (p.banned) { <span class="text-oxblood">Banned from this instance</span> }
            @if (p.bot_account) { <span>Bot account</span> }
            @if (p.matrix_user_id; as id) { <a class="link" [href]="'https://matrix.to/#/' + id" target="_blank" rel="noopener noreferrer">{{ id }} on Matrix</a> }
          </p>
        }
        @if (p.bio) { <app-markdown class="mt-4 max-w-[68ch]" [source]="p.bio" /> }
        @if (session.loggedIn() && !self()) {
          <div class="mt-4 flex flex-wrap gap-2">
            <button type="button" class="btn" [attr.aria-expanded]="writing()" (click)="writing.set(!writing())">Write a letter</button>
            <button type="button" class="btn" (click)="block(p.id)">{{ blocked() ? 'Unblock' : 'Block' }}</button>
            @if (!p.local) { <button type="button" class="btn" (click)="blockHome(p.instance_id)">{{ homeBlocked() ? 'Unblock' : 'Block' }} all of {{ home() }}</button> }
          </div>
          @if (writing()) {
            <app-composer class="mt-4 max-w-[68ch]" label="Private message" action="Send" [busy]="busy()" (send)="message(p.id, $event)" (cancel)="writing.set(false)" />
          }
        }
        @if (self()) { <a class="btn mt-4" [routerLink]="session.to('settings')" [queryParams]="{ show: 'profile' }">Edit your profile</a> }
        @if (d.moderates.length) {
          <p class="meta mt-4 [&_a]:underline [&_a]:underline-offset-2">Moderates @for (m of d.moderates; track m.community.id) { <app-community [community]="m.community" />{{ $last ? '' : ', ' }} }</p>
        }
      </header>
      <div class="flex flex-wrap items-center justify-between gap-x-6 border-b border-rule pt-2">
      <nav class="flex flex-wrap gap-x-5" aria-label="Sections">
        @for (t of tabs(); track t[0]) {
          <a class="tab" [routerLink]="[]" [queryParams]="{ show: t[0], n: null }" queryParamsHandling="merge" [attr.aria-current]="t[0] === tab() ? 'true' : null">{{ t[1] }}</a>
        }
      </nav>
      <label class="meta flex items-center gap-2">Sorted by
        <select #s class="choice text-ink" (change)="resort(s.value)">
          @for (o of orders; track o[0]) { <option [value]="o[0]" [selected]="o[0] === order()">{{ o[1] }}</option> }
        </select>
      </label>
      </div>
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
  private readonly router = inject(Router);
  readonly name = input.required<string>();
  readonly section = input<string | undefined>(undefined, { alias: 'show' });
  readonly n = input<string>();
  readonly sort = input<string>();
  protected readonly orders = ORDERS;
  protected readonly order = computed(() => ORDERS.find(([k]) => k === this.sort())?.[0] ?? 'New');
  protected readonly explain = messageOf;
  protected readonly number = computed(() => pageNumber(this.n()));
  protected readonly writing = signal(false);
  protected readonly busy = signal(false);

  protected readonly self = computed(() => {
    const me = this.session.me()?.local_user_view.person;
    return !!me && this.name().toLowerCase() === me.name.toLowerCase();
  });
  protected readonly tabs = computed(() => [['posts', 'Posts'], ['comments', 'Comments'], ...(this.self() ? [['saved', 'Saved'], ['upvoted', 'Upvoted'], ['downvoted', 'Downvoted']] : [])]);
  protected readonly tab = computed(() => (this.tabs().some(([k]) => k === this.section()) ? this.section()! : 'posts'));
  protected readonly detail = resource({
    params: () => ({
      q: { username: this.name(), sort: this.order(), page: this.number(), saved_only: this.tab() === 'saved' || undefined },
      votes: this.tab() === 'upvoted' ? { liked_only: true } : this.tab() === 'downvoted' ? { disliked_only: true } : undefined,
      host: this.session.instance(),
      member: this.session.loggedIn(),
    }),
    loader: async ({ params: { q, votes }, abortSignal }) => {
      if (!votes) return this.api.person(q, abortSignal);
      const page = { ...votes, type_: 'All', sort: q.sort, page: q.page };
      const [person, { posts }, comments] = await Promise.all([
        this.api.person({ username: q.username, limit: 1 }, abortSignal),
        this.api.posts({ ...page, show_read: true, show_hidden: true }, abortSignal),
        this.api.commentFeed(page, abortSignal),
      ]);
      return { ...person, posts, comments };
    },
  });
  protected readonly homeBlocked = computed(() => {
    const id = this.detail.hasValue() ? this.detail.value().person_view.person.instance_id : 0;
    return !!this.session.me()?.instance_blocks?.some((b) => b.instance.id === id);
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
  protected resort(sort: string): void {
    this.router.navigate([], { queryParams: { sort, n: null }, queryParamsHandling: 'merge' });
  }
  protected async blockHome(id: number): Promise<void> {
    const was = this.homeBlocked();
    if (!was && (await this.desk.ask({ title: `Block all of ${this.home()}?`, text: 'Posts from its communities won’t appear in your lists. You can undo this in Settings.', confirm: 'Block' })) === null) return;
    if (!(await this.desk.attempt(() => this.api.blockInstance(id, !was), was ? 'Unblocked.' : 'Blocked.'))) return;
    this.api.forget();
    await this.desk.refreshSite();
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

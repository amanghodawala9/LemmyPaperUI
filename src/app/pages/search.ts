import { ChangeDetectionStrategy, Component, computed, inject, input, resource, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Api, messageOf } from '../core/api';
import type { CommentView, CommunityView, PostView, SearchResult } from '../core/models';
import { pageNumber, pageTitle } from '../core/page';
import { Session } from '../core/session';
import { handle } from '../core/util';
import { Blank, Waiting } from '../ui/bits';
import { CommentItem } from '../ui/comment';
import { Pager } from '../ui/pager';
import { PostItem } from '../ui/post-item';
import { CommunityRow, PersonRow } from '../ui/rows';

const KINDS = [
  ['Posts', 'Posts', 'posts'],
  ['Comments', 'Comments', 'comments'],
  ['Communities', 'Communities', 'communities'],
  ['Users', 'People', 'users'],
] as const;
const ORDERS = [['TopAll', 'Top'], ['New', 'Newest'], ['Old', 'Oldest']] as const;

@Component({
  imports: [RouterLink, PostItem, CommentItem, CommunityRow, PersonRow, Pager, Waiting, Blank],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'mx-auto block max-w-3xl' },
  template: `
    <h1 class="press text-4xl">Search</h1>
    <form class="mt-5 flex max-w-xl gap-2" role="search" (submit)="$event.preventDefault(); find(box.value)">
      <label for="q" class="sr-only">Search for</label>
      <input #box id="q" type="search" class="field" placeholder="Words, a link, or !community&#64;instance" [value]="q() ?? ''" />
      <button class="btn btn-ink" [disabled]="busy()">{{ busy() ? 'Looking…' : 'Search' }}</button>
    </form>
    @if (c(); as name) {
      <p class="mt-2 text-pencil"><i>Only in</i>&ngsp;<a class="link text-ink" [routerLink]="session.to('c', name)">{{ name }}</a>&ngsp;<a class="tool" [routerLink]="[]" [queryParams]="{ c: null, n: null }" queryParamsHandling="merge">Search everywhere</a></p>
    }
    <div class="mt-4 flex flex-wrap items-center justify-between gap-x-6 border-b border-rule">
      <nav class="flex flex-wrap gap-x-3 max-sm:text-sm sm:gap-x-5" aria-label="What to search">
        @for (k of kinds(); track k[0]) {
          <a class="tab" [routerLink]="[]" [queryParams]="{ type: k[0], n: null }" queryParamsHandling="merge" [attr.aria-current]="k[0] === kind()[0] ? 'true' : null">{{ k[1] }}</a>
        }
      </nav>
      <label class="meta flex items-center gap-2">Sorted by
        <select #s class="choice text-ink" (change)="resort(s.value)">
          @for (o of orders; track o[0]) { <option [value]="o[0]" [selected]="o[0] === order()">{{ o[1] }}</option> }
        </select>
      </label>
    </div>
    @if (!q()) {
      <app-blank title="What are you looking for?" text="Search posts, comments, communities and people known to this instance." />
    } @else if (found.hasValue()) {
      @let r = found.value();
      @for (p of r.posts; track p.post.id) { <app-post-item [view]="p" (changed)="setPost($event)" /> }
      @for (c of r.comments; track c.comment.id) { <app-comment class="border-b border-rule pb-2" [single]="c" (changed)="setComment($event)" /> }
      @for (c of r.communities; track c.community.id) { <app-community-row [view]="c" (changed)="setCommunity($event)" /> }
      @for (u of r.users; track u.person.id) { <app-person-row [view]="u" /> }
      @if (!total()) { <app-blank title="Nothing in the index" [text]="'No ' + kind()[1].toLowerCase() + ' here match “' + q() + '”.'" /> }
      <app-pager [page]="number()" [next]="total() >= 20 ? { n: number() + 1 } : null" />
    } @else if (found.error(); as e) {
      <app-blank title="The search didn’t finish" [text]="message(e)" [retry]="true" (again)="found.reload()" />
    } @else { <app-waiting /> }
  `,
})
export class SearchPage {
  protected readonly session = inject(Session);
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  readonly q = input<string>();
  readonly type = input<string>();
  readonly sort = input<string>();
  readonly n = input<string>();
  /** The handle of the one community to search. */
  readonly c = input<string>();
  protected readonly kinds = computed(() => (this.c() ? KINDS.slice(0, 2) : KINDS));
  protected readonly orders = ORDERS;
  protected readonly message = messageOf;
  protected readonly busy = signal(false);
  protected readonly number = computed(() => pageNumber(this.n()));
  protected readonly kind = computed(() => this.kinds().find(([k]) => k === this.type()) ?? KINDS[0]);
  protected readonly order = computed(() => ORDERS.find(([k]) => k === this.sort())?.[0] ?? 'TopAll');
  protected readonly found = resource({
    params: () => {
      const q = this.q();
      if (!q) return undefined;
      return {
        q: { q, type_: this.kind()[0], sort: this.order(), page: this.number(), community_name: this.c() },
        host: this.session.instance(),
        member: this.session.loggedIn(),
      };
    },
    loader: ({ params, abortSignal }) => this.api.search(params.q, abortSignal),
  });
  protected readonly total = computed(() => (this.found.hasValue() ? this.found.value()[this.kind()[2]].length : 0));

  constructor() {
    pageTitle(() => (this.q() ? `“${this.q()}”` : 'Search'));
  }
  protected async find(text: string): Promise<void> {
    const q = text.trim();
    if (/^https?:\/\/\S+$/i.test(q) && (await this.follow(q))) return;
    const actor = /^([!@])([\w.-]+)@([\w.-]+)$/.exec(q);
    if (actor) {
      const name = actor[3] === this.session.instance() ? actor[2] : `${actor[2]}@${actor[3]}`;
      this.router.navigate(this.session.to(actor[1] === '!' ? 'c' : 'u', name));
    } else if (q) this.router.navigate([], { queryParams: { q, n: null }, queryParamsHandling: 'merge' });
  }
  /** Opens the instance's own copy of a page elsewhere. Guests can only reach what it already has. */
  private async follow(url: string): Promise<boolean> {
    this.busy.set(true);
    const found = await this.api.resolve(url).catch(() => null);
    this.busy.set(false);
    const { post, comment, community, person } = found ?? {};
    const to = post ? ['post', post.post.id] : comment ? ['comment', comment.comment.id] : community ? ['c', handle(community.community)] : person ? ['u', handle(person.person)] : null;
    if (to) this.router.navigate(this.session.to(...to));
    return !!to;
  }
  protected resort(sort: string): void {
    this.router.navigate([], { queryParams: { sort, n: null }, queryParamsHandling: 'merge' });
  }
  private edit(patch: (r: SearchResult) => Partial<SearchResult>): void {
    this.found.update((r) => r && { ...r, ...patch(r) });
  }
  protected setPost = (v: PostView) => this.edit((r) => ({ posts: r.posts.map((p) => (p.post.id === v.post.id ? v : p)) }));
  protected setComment = (v: CommentView) =>
    this.edit((r) => ({ comments: r.comments.map((c) => (c.comment.id === v.comment.id ? v : c)) }));
  protected setCommunity = (v: CommunityView) =>
    this.edit((r) => ({ communities: r.communities.map((c) => (c.community.id === v.community.id ? v : c)) }));
}

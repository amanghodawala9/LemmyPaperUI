import { ChangeDetectionStrategy, Component, computed, inject, input, resource } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Api, messageOf } from '../core/api';
import { COMMENT_SORTS, CommentView, PostView, SORTS } from '../core/models';
import { pageNumber, pageTitle } from '../core/page';
import { PrefsStore } from '../core/prefs';
import { Session } from '../core/session';
import { Trail } from '../core/trail';
import { handle, hostOf } from '../core/util';
import { Blank, PersonLink, Seal, Waiting } from '../ui/bits';
import { CommentItem } from '../ui/comment';
import { CommunityCard } from '../ui/community-card';
import { Icon } from '../ui/icon';
import { MarkdownView } from '../ui/markdown-view';
import { Pager } from '../ui/pager';
import { PostItem } from '../ui/post-item';
import { CountPipe } from '../ui/bits';

/** How old a list may be when the reader comes back to it. */
const BACK_AGE = 60 * 60_000;

/** The front page, and every community's page. */
@Component({
  imports: [RouterLink, PostItem, CommentItem, PersonLink, Pager, Waiting, Blank, Seal, CommunityCard, MarkdownView, CountPipe, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (name()) {
      <header class="flex items-center gap-4 border-b border-ink pb-5">
        @if (community(); as c) {
          <app-seal [image]="c.community_view.community.icon" [name]="c.community_view.community.name" [size]="4" />
          <div class="min-w-0">
            <h1 class="press text-3xl sm:text-4xl">{{ c.community_view.community.title }}</h1>
            <p class="meta mt-1">!{{ c.community_view.community.name }}&#64;{{ communityHost() }}</p>
          </div>
        } @else {
          <h1 class="press text-3xl sm:text-4xl">{{ name() }}</h1>
        }
      </header>
    } @else {
      <header class="text-center">
        <h1 class="press text-[clamp(1.8rem,12vw,2.6rem)] sm:text-[clamp(2.6rem,9vw,5rem)] leading-none">{{ siteName() }}</h1>
        @if (motto(); as motto) { <p class="mx-auto mt-3 max-w-xl text-pencil italic">{{ motto }}</p> } @else if (tagline(); as line) { <app-markdown class="mx-auto mt-3 max-w-xl text-pencil italic" [source]="line" /> }
        <hr class="double-rule mt-5" />
        <div class="meta flex flex-wrap justify-between gap-x-6 border-b border-ink py-1.5 text-left">
          <span>{{ today }}</span>
          @if (session.site()?.site_view?.counts; as n) { <span class="max-sm:hidden">{{ n.users_active_month | count }} readers this month</span> }
          @if (!session.config().lockInstance) { <a [routerLink]="session.to('settings')" fragment="instance">Change instance</a> }
        </div>
      </header>
    }

    <div class="lg:grid lg:grid-cols-[minmax(0,1fr)_19rem] lg:gap-12">
      <section [attr.aria-label]="name() ? 'Posts' : 'Front page posts'">
        <div class="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 border-b border-rule pt-2 sm:gap-x-6">
          @if (!name()) {
            <nav class="flex flex-wrap gap-x-3 sm:gap-x-5" aria-label="Which posts">
              @for (l of listings(); track l[0]) {
                <a class="tab" [routerLink]="[]" [queryParams]="{ type: l[0], page: null, n: null }" queryParamsHandling="merge" [attr.aria-current]="l[0] === listing() ? 'true' : null">{{ l[1] }}</a>
              }
            </nav>
          }
          <div class="flex flex-wrap items-center gap-x-2">
          <select #what class="choice text-sm text-ink" aria-label="Posts or comments" (change)="show(what.value)">
            <option value="posts" [selected]="!talk()">Posts</option>
            <option value="comments" [selected]="talk()">Comments</option>
          </select>
          <label class="meta flex items-center gap-2">
            <span class="max-sm:sr-only">sorted by</span>
            <select #s class="choice text-ink max-sm:max-w-32" (change)="resort(s.value)">
              @for (o of sorts(); track o[0]) { <option [value]="o[0]" [selected]="o[0] === order()">{{ o[1] }}</option> }
            </select>
          </label>
          </div>
          <a class="btn btn-ink my-1.5" [class.lg:hidden]="name()" [routerLink]="session.to('submit')" [queryParams]="name() ? { c: name() } : {}"><app-icon name="pen" />Write a post</a>
        </div>

        @if (hidden()) {
          <p class="border-b border-rule py-2 text-pencil"><i>Hidden posts are shown too.</i>&ngsp;<a class="link text-ink" [routerLink]="[]" [queryParams]="{ hidden: null, page: null, n: null }" queryParamsHandling="merge">Leave them out</a></p>
        }
        @if (talk()) {
          @if (comments.hasValue()) {
            @for (c of comments.value(); track c.comment.id) { <app-comment class="border-b border-rule pb-2" [single]="c" (changed)="setComment($event)" /> }
            @empty { <app-blank title="A blank page" text="No one has written in the margins yet." /> }
            <app-pager [page]="number()" [next]="comments.value().length >= 20 ? { n: number() + 1 } : null" />
          } @else if (comments.error(); as e) {
            <app-blank title="The page didn’t arrive" [text]="message(e)" [retry]="true" (again)="comments.reload()" />
          } @else { <app-waiting /> }
        } @else if (posts.hasValue()) {
          @for (p of shown(); track p.post.id) {
            <app-post-item [view]="p" [showCommunity]="!name()" (changed)="update($event)" />
          } @empty {
            <app-blank title="A blank page" [text]="listing() === 'Subscribed' ? 'Subscribe to a few communities and their posts will gather here.' : 'Nothing has been written here yet.'">
              <a class="btn mt-6" [routerLink]="session.to('communities')">Browse communities</a>
            </app-blank>
          }
          <app-pager [page]="number()" [next]="next()" />
          @if (session.loggedIn() && !hidden()) {
            <p class="mt-4 text-center"><a class="tool" [routerLink]="[]" [queryParams]="{ hidden: 1, page: null, n: null }" queryParamsHandling="merge">Show posts I have hidden</a></p>
          }
        } @else if (posts.error(); as e) {
          <app-blank title="The page didn’t arrive" [text]="message(e)" [retry]="true" (again)="posts.reload()" />
        } @else {
          <app-waiting />
        }
      </section>

      <aside class="mt-12 lg:mt-6" [attr.aria-label]="name() ? 'About this community' : 'About this instance'">
        @if (community(); as c) {
          <app-community-card [view]="c.community_view" [moderators]="c.moderators" (changed)="about.set({ community_view: $event, moderators: c.moderators })" />
        } @else if (!name()) {
          @if (follows().length) {
            <nav class="card mb-8" aria-label="Your communities">
              <h2>Your communities</h2>
              <ul class="max-h-96 overflow-y-auto text-[0.95rem]">
                @for (f of follows(); track f.handle) { <li><a class="block truncate py-1 hover:underline" [routerLink]="session.to('c', f.handle)">{{ f.handle }}</a></li> }
              </ul>
            </nav>
          }
          @if (session.site()?.site_view; as sv) {
            @if (sv.site.sidebar) {
              <div class="card">
                <h2>About {{ sv.site.name }}</h2>
                <app-markdown class="text-[0.92rem]" [source]="sv.site.sidebar" />
              </div>
            }
            <div class="mt-6">
              @if (session.site()?.admins?.length) {
                <p class="meta [&_a]:underline [&_a]:underline-offset-2">Run by @for (a of session.site()!.admins; track a.person.id) { <app-person [person]="a.person" />{{ $last ? '' : ', ' }} }</p>
              }
              <div class="-ml-2 flex flex-wrap">
                <a class="tool" [routerLink]="session.to('modlog')">Modlog</a>
                <a class="tool" [href]="feed()" target="_blank" rel="noopener noreferrer">RSS feed</a>
              </div>
              @if (sv.local_site.legal_information; as law) {
                <details><summary class="meta py-1">Legal notes</summary><app-markdown class="text-[0.92rem]" [source]="law" /></details>
              }
            </div>
          }
        }
      </aside>
    </div>
  `,
})
export class FeedPage {
  protected readonly session = inject(Session);
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  private readonly prefs = inject(PrefsStore);
  private readonly trail = inject(Trail);

  readonly name = input<string>();
  readonly type = input<string>();
  readonly sort = input<string>();
  readonly page = input<string>();
  readonly n = input<string>();
  /** 'comments' lists comments in place of posts. */
  readonly part = input<string | undefined>(undefined, { alias: 'view' });
  readonly unhide = input<string | undefined>(undefined, { alias: 'hidden' });
  protected readonly talk = computed(() => this.part() === 'comments');
  protected readonly hidden = computed(() => !!this.unhide() && this.session.loggedIn());

  protected readonly sorts = computed(() => (this.talk() ? COMMENT_SORTS : SORTS));
  protected readonly today = new Intl.DateTimeFormat('en', { dateStyle: 'full' }).format(new Date());
  protected readonly message = messageOf;
  protected readonly number = computed(() => pageNumber(this.n()));
  protected readonly siteName = computed(
    () => this.session.config().title || this.session.site()?.site_view.site.name || this.session.instance(),
  );
  private readonly mine = computed(() => this.session.me()?.local_user_view.local_user);
  protected readonly listings = computed(() => [
    ...(this.session.loggedIn() ? [['Subscribed', 'Subscribed']] : []),
    ['Local', 'Local'],
    ['All', 'Everywhere'],
    ...(this.session.me()?.moderates?.length ? [['ModeratorView', 'Moderated']] : []),
  ]);
  protected readonly listing = computed(() => {
    const wanted = this.type() ?? this.mine()?.default_listing_type;
    return this.listings().some(([key]) => key === wanted) ? wanted! : 'All';
  });
  protected readonly order = computed(() => {
    if (this.talk()) return COMMENT_SORTS.find(([key]) => key === this.sort())?.[0] ?? 'New';
    const wanted = this.sort() ?? this.mine()?.default_sort_type;
    return SORTS.some(([key]) => key === wanted) ? wanted! : 'Active';
  });
  protected readonly follows = computed(() =>
    (this.session.me()?.follows ?? []).map((f) => ({ handle: handle(f.community) })).sort((a, b) => a.handle.localeCompare(b.handle)),
  );

  protected readonly motto = computed(() => this.session.site()?.site_view.site.description);
  private readonly draw = Math.random();
  /** One of the instance's own lines, for instances without a motto. */
  protected readonly tagline = computed(() => {
    const lines = this.session.site()?.taglines ?? [];
    return lines[Math.floor(this.draw * lines.length)]?.content;
  });
  protected readonly feed = computed(() => `https://${this.session.instance()}/feeds/${this.listing() === 'Local' ? 'local' : 'all'}.xml?sort=${this.talk() ? 'Active' : this.order()}`);

  protected readonly comments = resource({
    params: () => {
      if (!this.talk() || (this.session.loggedIn() && !this.session.site() && !this.session.siteError())) return undefined;
      const name = this.name();
      return {
        host: this.session.instance(),
        member: this.session.loggedIn(),
        q: { type_: name ? 'All' : this.listing(), community_name: name, sort: this.order(), page: this.number() },
      };
    },
    loader: ({ params, abortSignal }) => this.api.commentFeed(params.q, abortSignal),
  });
  protected readonly posts = resource({
    params: () => {
      if (this.talk()) return undefined;
      // Members have their own defaults, which arrive with the site details.
      if (this.session.loggedIn() && !this.session.site() && !this.session.siteError()) return undefined;
      const name = this.name();
      return {
        host: this.session.instance(),
        member: this.session.loggedIn(),
        q: {
          type_: name ? 'All' : this.listing(),
          community_name: name,
          sort: this.order(),
          page_cursor: this.page(),
          // A member's account decides for itself.
          show_nsfw: this.session.loggedIn() || this.prefs.value().hideNsfw ? undefined : true,
          show_hidden: this.hidden() || undefined,
        },
      };
    },
    // Coming back from a post shows the list as it was left, so the reader's place in it still holds.
    loader: ({ params, abortSignal }) =>
      this.trail.returning ? this.api.posts(params.q, abortSignal, BACK_AGE) : this.api.posts(params.q, abortSignal),
  });
  protected readonly shown = computed(() => (this.posts.hasValue() ? this.posts.value().posts.filter((p) => !p.hidden || this.hidden()) : []));
  protected readonly about = resource({
    params: () => {
      const name = this.name();
      return name ? { name, host: this.session.instance(), member: this.session.loggedIn() } : undefined;
    },
    loader: ({ params, abortSignal }) => this.api.community(params.name, abortSignal),
  });
  protected readonly community = computed(() => (this.about.hasValue() ? this.about.value() : undefined));
  protected readonly communityHost = computed(() => hostOf(this.community()?.community_view.community.actor_id));
  protected readonly next = computed(() => {
    const cursor = this.posts.hasValue() ? this.posts.value().next_page : undefined;
    return cursor ? { page: cursor, n: this.number() + 1 } : null;
  });

  constructor() {
    pageTitle(() => (this.name() ? (this.community()?.community_view.community.title ?? this.name()) : undefined));
  }
  protected update(view: PostView): void {
    this.posts.update((list) => list && { ...list, posts: list.posts.map((p) => (p.post.id === view.post.id ? view : p)) });
  }
  protected setComment(view: CommentView): void {
    this.comments.update((list) => list?.map((c) => (c.comment.id === view.comment.id ? view : c)));
  }
  protected show(what: string): void {
    const view = what === 'comments' ? what : null;
    this.router.navigate([], { queryParams: { view, sort: null, page: null, n: null }, queryParamsHandling: 'merge' });
  }
  protected resort(sort: string): void {
    this.router.navigate([], { queryParams: { sort, page: null, n: null }, queryParamsHandling: 'merge' });
  }
}

import { Location } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, linkedSignal, resource, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Api, messageOf } from '../core/api';
import { Bench } from '../core/bench';
import { Desk } from '../core/desk';
import { COMMENT_SORTS, CommentView, PostView } from '../core/models';
import { pageTitle } from '../core/page';
import { PrefsStore } from '../core/prefs';
import { Seen, isNewer } from '../core/seen';
import { Session } from '../core/session';
import { Trail, feedCommunity } from '../core/trail';
import { buildTree, hostOf, mediaOf, parentIdOf, safeUrl, sized } from '../core/util';
import { Blank, CommunityLink, Fleuron, PersonLink, PluralPipe, Waiting, When } from '../ui/bits';
import { CommentItem } from '../ui/comment';
import { CommunityCard } from '../ui/community-card';
import { Composer } from '../ui/composer';
import { Icon } from '../ui/icon';
import { MarkdownView } from '../ui/markdown-view';
import { Vote } from '../ui/vote';

@Component({
  imports: [RouterLink, Icon, Vote, When, PersonLink, CommunityLink, PluralPipe, Fleuron, Waiting, Blank, MarkdownView, CommentItem, Composer, CommunityCard],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <a class="tool mb-3 -ml-2" [href]="way().href" (click)="back($event)"><app-icon name="left" />{{ way().label }}</a>
    @if (view(); as v) {
      <div class="lg:grid lg:grid-cols-[minmax(0,1fr)_19rem] lg:gap-12">
        <div class="min-w-0">
          <article class="max-w-[42rem]">
            <p class="meta">
              <i>From</i>&ngsp;<app-community class="text-ink [&_a]:underline [&_a]:decoration-edge [&_a]:underline-offset-2" [community]="v.community" />
              @if (v.post.locked) { · <span class="inline-flex items-center gap-1"><app-icon name="lock" />Locked</span> }
              @if (v.post.nsfw) { · <span class="text-oxblood">NSFW</span> }
            </p>
            <h1 class="mt-2 text-[clamp(1.6rem,4.5vw,2.25rem)] leading-[1.2] font-[640]" dir="auto">{{ v.post.name }}</h1>
            <p class="meta mt-3">
              <i>by</i>&ngsp;<app-person class="text-ink [&_a]:underline [&_a]:decoration-edge [&_a]:underline-offset-2" [person]="v.creator" /> · <app-when [iso]="v.post.published" />
              @if (v.post.updated) { · <i>edited <app-when [iso]="v.post.updated" /></i> }
            </p>

            @if (v.post.deleted || v.post.removed) {
              <p class="mt-6 border-y border-rule py-4 text-pencil italic">{{ v.post.deleted ? 'This post was deleted by its author.' : 'This post was removed by a moderator.' }}</p>
            }
            @switch (media()) {
              @case ('image') {
                <figure class="mt-6" [class.in-colour]="colour()">
                  <div class="relative overflow-hidden border border-rule bg-sheet">
                    <img class="plate mx-auto max-h-[80vh] w-auto" [class.veiled]="veiled()" [src]="picture()" [alt]="v.post.alt_text || 'Picture attached to the post: ' + v.post.name"
                      [style]="reserved()" (load)="settled.set(true)" />
                    @if (veiled()) { <button type="button" class="btn absolute inset-0 m-auto h-fit w-fit" (click)="unveiled.set(true)">Show NSFW picture</button> }
                  </div>
                  <figcaption class="meta -ml-2 flex flex-wrap items-center">
                    @if (prefs.value().images === 'ink') {
                      <button type="button" class="tool" [attr.aria-pressed]="colour()" (click)="colour.set(!colour())">{{ colour() ? 'Back to ink' : 'See it in colour' }}</button>
                    }
                    <a class="tool" [href]="url()" target="_blank" rel="noopener noreferrer">Full size<app-icon name="out" /></a>
                    @if (v.post.alt_text) { <span class="px-2 italic">{{ v.post.alt_text }}</span> }
                  </figcaption>
                </figure>
              }
              @case ('video') {
                @if (veiled()) { <button type="button" class="btn mt-6" (click)="unveiled.set(true)">Show NSFW video</button> }
                @else { <video class="mt-6 max-h-[80vh] w-full border border-rule" controls preload="metadata" [src]="url()"></video> }
              }
              @case ('link') {
                <a class="group mt-6 flex gap-4 border border-edge bg-sheet p-4 hover:border-ink" [href]="url()" [attr.target]="session.linkTarget()" rel="noopener noreferrer">
                  <span class="min-w-0 flex-1">
                    <span class="line-clamp-2 leading-snug font-semibold group-hover:underline">{{ v.post.embed_title || v.post.url }}</span>
                    @if (v.post.embed_description) { <span class="meta mt-1 line-clamp-2">{{ v.post.embed_description }}</span> }
                    <span class="meta mt-1.5 inline-flex items-center gap-1.5 italic">{{ domain() }}<app-icon name="out" /></span>
                  </span>
                  @if (thumb(); as t) { <img class="plate h-24 w-24 shrink-0 object-cover max-sm:hidden" [class.veiled]="veiled()" [src]="t" alt="" (error)="$any($event.target).hidden = true" /> }
                </a>
              }
            }
            @if (v.post.body) { <app-markdown class="mt-6 text-[1.06rem]" [source]="v.post.body" [opening]="true" /> }

            <div class="mt-4 border-t border-rule pt-1"><div class="-ml-2 flex flex-wrap items-center gap-x-1">
              <app-vote [split]="true" [counts]="v.counts" [mine]="v.my_vote" (vote)="desk.votePost(v, $event, show)" />
              <button type="button" class="tool" [attr.aria-pressed]="v.saved" (click)="desk.savePost(v, show)"><app-icon name="bookmark" [solid]="v.saved" />{{ v.saved ? 'Saved' : 'Save' }}</button>
              <button type="button" class="tool" (click)="copyLink()"><app-icon name="link" />Copy link</button>
              <a class="tool" [href]="source()" target="_blank" rel="noopener noreferrer">Original</a>
              @if (mine()) {
                <a class="tool" [routerLink]="session.to('post', v.post.id, 'edit')">Edit</a>
                <button type="button" class="tool" (click)="erase()">{{ v.post.deleted ? 'Restore' : 'Delete' }}</button>
              } @else {
                <button type="button" class="tool" (click)="desk.report('post', v.post.id)">Report</button>
              }
              @if (session.loggedIn()) {
                @if (more()) {
                  <a class="tool" [routerLink]="session.to('submit')" [queryParams]="{ x: v.post.id }">Cross-post</a>
                  <button type="button" class="tool" (click)="desk.hidePost(v, show)">{{ v.hidden ? 'Unhide' : 'Hide' }}</button>
                  <button type="button" class="tool" (click)="desk.readPost(v, show)">{{ v.read ? 'Mark unread' : 'Mark read' }}</button>
                  @if (!mine()) { <button type="button" class="tool" (click)="desk.blockPerson(v.creator)">Block author</button> }
                }
                <button type="button" class="tool" [attr.aria-expanded]="more()" (click)="more.set(!more())">{{ more() ? 'Less' : 'More' }}</button>
              }
            </div>
            @if (session.canModerate(v.community.id)) {
              <div class="-ml-2 flex flex-wrap items-center gap-x-1 border-t border-rule" role="group" aria-label="Moderate this post">
                <span class="meta px-2 italic">Moderate</span>
                <button type="button" class="tool" (click)="bench.lock(v, show)">{{ v.post.locked ? 'Unlock' : 'Lock' }}</button>
                <button type="button" class="tool" (click)="bench.pin(v, 'Community', show)">{{ v.post.featured_community ? 'Unpin' : 'Pin' }}</button>
                @if (session.admin()) { <button type="button" class="tool" (click)="bench.pin(v, 'Local', show)">{{ v.post.featured_local ? 'Unpin from front page' : 'Pin to front page' }}</button> }
                <button type="button" class="tool" (click)="bench.removePost(v, show)">{{ v.post.removed ? 'Put back' : 'Remove' }}</button>
                @if (!mine()) { <button type="button" class="tool" (click)="ban()">{{ v.creator_banned_from_community ? 'Lift ban' : 'Ban author' }}</button> }
              </div>
            }
            </div>
            @if (detail.value()?.cross_posts?.length) {
              <p class="meta mt-2"><i>Also printed in</i>&ngsp;
                @for (x of detail.value()!.cross_posts; track x.post.id) { <a class="link" [routerLink]="session.to('post', x.post.id)">{{ x.community.name }}</a> ({{ x.counts.comments | plural: 'comment' }}){{ $last ? '' : ', ' }} }
              </p>
            }
          </article>

          <app-fleuron class="my-8" />

          <section aria-labelledby="talk">
            <div class="flex flex-wrap items-baseline justify-between gap-x-6">
              <h2 id="talk" class="press text-2xl">{{ v.counts.comments | plural: 'comment' }}@if (fresh(); as f) {<span class="ml-3 font-text text-base text-oxblood italic">{{ f }} new since your last visit</span>}</h2>
              <label class="meta flex items-center gap-2">
                Sorted by
                <select #s class="choice text-ink" (change)="order.set(s.value)">
                  @for (o of sorts; track o[0]) { <option [value]="o[0]" [selected]="o[0] === order()">{{ o[1] }}</option> }
                </select>
              </label>
            </div>
            @if (focus()) {
              <p class="my-4 border-y border-rule py-3 text-pencil"><i>You are reading a single thread.</i>
                <a class="link text-ink" [routerLink]="[]" [queryParams]="{}">Show all comments</a></p>
            } @else if (v.post.locked) {
              <p class="my-4 border-y border-rule py-3 text-pencil italic">This post is locked, so no new comments can be added.</p>
            } @else if (writing()) {
              <app-composer class="my-5" label="Your comment" action="Post comment" [busy]="busy()" (send)="comment($event)" (cancel)="writing.set(false)" />
            } @else {
              <button type="button" class="btn my-5" (click)="write()">Write a comment</button>
            }

            @if (thread.hasValue()) {
              <div class="space-y-6">
                @for (node of tree(); track node.view.comment.id) {
                  <app-comment [node]="node" [focus]="marked()" [since]="since()" (changed)="changed($event)" (added)="added($event)" (unfold)="unfold($event)" />
                } @empty {
                  <p class="py-8 text-center text-pencil italic">No one has written in the margins yet.</p>
                }
              </div>
              @if (unseen(); as n) {
                <p class="meta mt-8 italic">The instance sent the first {{ comments().length }} comments. Try another sort to find the rest.</p>
              }
            } @else if (thread.error(); as e) {
              <app-blank title="The comments didn’t arrive" [text]="message(e)" [retry]="true" (again)="thread.reload()" />
            } @else {
              <app-waiting [lines]="4" />
            }
          </section>
        </div>
        <aside class="mt-12 lg:mt-0" aria-label="About this community">
          @if (detail.value(); as d) {
            <app-community-card [view]="d.community_view" [moderators]="d.moderators" (changed)="detail.set({ post_view: d.post_view, cross_posts: d.cross_posts, moderators: d.moderators, community_view: $event })" />
          }
        </aside>
      </div>
    } @else if (detail.error(); as e) {
      <app-blank title="This page is missing" [text]="message(e)" [retry]="true" (again)="detail.reload()" />
    } @else {
      <app-waiting [lines]="3" />
    }
  `,
})
export class PostPage {
  protected readonly session = inject(Session);
  protected readonly desk = inject(Desk);
  protected readonly bench = inject(Bench);
  protected readonly prefs = inject(PrefsStore);
  protected readonly more = signal(false);
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  private readonly trail = inject(Trail);
  private readonly location = inject(Location);

  readonly id = input.required<string>();
  /** Set when only one thread should be shown. */
  readonly commentId = input<string | undefined>(undefined, { alias: 'comment' });

  /** The comment to point out in that thread, when it is not the first. */
  readonly mark = input<string>();

  protected readonly sorts = COMMENT_SORTS;
  protected readonly message = messageOf;
  protected readonly order = linkedSignal<string>(() => this.prefs.value().commentSort);
  protected readonly focus = computed(() => Number(this.commentId()) || undefined);
  protected readonly marked = computed(() => Number(this.mark()) || this.focus());
  protected readonly writing = signal(false);
  protected readonly busy = signal(false);
  protected readonly colour = linkedSignal({ source: this.id, computation: () => false });
  protected readonly unveiled = linkedSignal({ source: this.id, computation: () => false });

  protected readonly detail = resource({
    params: () => ({ id: Number(this.id()), host: this.session.instance(), member: this.session.loggedIn() }),
    loader: ({ params, abortSignal }) => this.api.post(params.id, abortSignal),
  });
  protected readonly view = computed(() => (this.detail.hasValue() ? this.detail.value().post_view : undefined));
  protected readonly thread = resource({
    params: () => ({
      q: { post_id: Number(this.id()), sort: this.order(), parent_id: this.focus() },
      host: this.session.instance(),
      member: this.session.loggedIn(),
    }),
    loader: ({ params, abortSignal }) => this.api.comments(params.q, abortSignal),
  });
  protected readonly comments = computed(() => (this.thread.hasValue() ? this.thread.value() : []));
  protected readonly tree = computed(() => buildTree(this.comments()));
  protected readonly unseen = computed(() => !this.focus() && this.comments().length >= 300);

  protected readonly media = computed(() => mediaOf(this.view()!.post));
  protected readonly url = computed(() => safeUrl(this.view()?.post.url));
  protected readonly picture = computed(() => sized(this.view()?.post.url, 1400));
  protected readonly settled = linkedSignal({ source: this.picture, computation: () => false });
  /** Holds the picture's place until it arrives, so the text below does not jump. */
  protected readonly reserved = computed(() => {
    const size = this.view()?.image_details;
    if (this.settled() || !size?.width || !size.height) return '';
    const ratio = size.width / size.height;
    return `aspect-ratio: ${ratio}; width: min(100%, ${80 * ratio}vh)`;
  });
  protected readonly thumb = computed(() => sized(this.view()?.post.thumbnail_url, 256));
  protected readonly domain = computed(() => hostOf(this.view()?.post.url));
  protected readonly source = computed(() => safeUrl(this.view()?.post.ap_id));
  protected readonly mine = computed(() => this.view()?.creator.id === this.session.myId());
  protected readonly veiled = computed(() => !!this.view()?.post.nsfw && this.session.veil() && !this.unveiled());

  private readonly seen = inject(Seen);
  /** When the reader last opened this thread here, before this visit. */
  protected readonly since = signal<string | undefined>(undefined);
  /** Comments in this thread written since then, by other people. */
  protected readonly fresh = computed(() => {
    const since = this.since();
    const me = this.session.myId();
    return since ? this.comments().filter((c) => c.creator.id !== me && isNewer(c.comment.published, since)).length : 0;
  });
  private visited = 0;

  constructor() {
    pageTitle(() => this.view()?.post.name);
    effect(() => {
      const v = this.view();
      if (!v || this.visited === v.post.id) return;
      this.visited = v.post.id;
      untracked(() => {
        this.since.set(this.seen.get(v.post.id)?.at);
        this.seen.mark(v.post.id, v.counts.comments);
      });
    });
  }
  /** The way back to the list the reader came from, named after it. */
  protected readonly way = computed(() => {
    const url = this.trail.target();
    const name = feedCommunity(url);
    const community = this.view()?.community;
    const title = name && community && name.split('@')[0] === community.name ? community.title || community.name : name?.split('@')[0];
    return { href: this.location.prepareExternalUrl(url), label: title ? `Back to ${title}` : 'Back to the front page' };
  });
  /** A plain click goes back through the history, so the list opens where the reader left it. */
  protected back(event: MouseEvent): void {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    this.trail.back();
  }
  protected readonly show = (post_view: PostView) => {
    this.detail.update((d) => d && { ...d, post_view });
  };
  protected changed(view: CommentView): void {
    this.thread.update((list) => list?.map((c) => (c.comment.id === view.comment.id ? view : c)));
  }
  protected added(view: CommentView): void {
    const parentId = parentIdOf(view.comment);
    this.thread.update((list) => [
      view,
      ...(list ?? []).map((c) => (c.comment.id === parentId ? { ...c, counts: { ...c.counts, child_count: c.counts.child_count + 1 } } : c)),
    ]);
    const v = this.view();
    if (v) {
      this.show({ ...v, counts: { ...v.counts, comments: v.counts.comments + 1 } });
      // The reader's own comment is not news to them on the next visit.
      this.seen.addOwn(v.post.id);
    }
  }
  protected async unfold(parent_id: number): Promise<void> {
    const more = await this.desk.attempt(() => this.api.comments({ post_id: Number(this.id()), sort: this.order(), parent_id }));
    this.thread.update((list) => {
      const have = new Set((list ?? []).map((c) => c.comment.id));
      const fresh = (more ?? []).filter((c) => !have.has(c.comment.id));
      // Nothing new means the rest is hidden from this reader, so stop offering it.
      return [...(list ?? []).map((c) => (more && !fresh.length && c.comment.id === parent_id ? { ...c, counts: { ...c.counts, child_count: 0 } } : { ...c })), ...fresh];
    });
  }
  protected async write(): Promise<void> {
    if (await this.desk.member()) this.writing.set(true);
  }
  protected async comment(text: string): Promise<void> {
    this.busy.set(true);
    const made = await this.desk.attempt(() => this.api.createComment(Number(this.id()), text), 'Comment posted.');
    this.busy.set(false);
    if (!made) return;
    this.writing.set(false);
    this.added(made);
  }
  protected copyLink(): void {
    this.desk.copy(new URL(`#/${this.session.instance()}/post/${this.id()}`, document.baseURI).href, 'Link copied.');
  }
  protected async ban(): Promise<void> {
    const v = this.view()!;
    const banned = await this.bench.ban(v.creator, v.community, !!v.creator_banned_from_community);
    if (banned !== null) this.show({ ...this.view()!, creator_banned_from_community: banned });
  }
  protected async erase(): Promise<void> {
    const { id, deleted } = this.view()!.post;
    if (!deleted && (await this.desk.ask({ title: 'Delete this post?', text: 'You can restore it later from this page.', confirm: 'Delete' })) === null) return;
    const made = await this.desk.attempt(() => this.api.deletePost(id, !deleted));
    if (!made) return;
    this.show(made);
    this.desk.say(deleted ? 'Post restored.' : 'Post deleted.', false, () => this.erase());
  }
}

/** /comment/123 only knows the comment; find its post and open the thread there. */
@Component({
  imports: [Waiting, Blank],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (found.error(); as e) { <app-blank title="This page is missing" [text]="message(e)" [retry]="true" (again)="found.reload()" /> }
    @else { <app-waiting [lines]="3" /> }
  `,
})
export class CommentRedirect {
  private readonly api = inject(Api);
  private readonly session = inject(Session);
  private readonly router = inject(Router);
  readonly id = input.required<string>();
  protected readonly message = messageOf;
  protected readonly found = resource({
    params: () => ({ id: Number(this.id()), host: this.session.instance() }),
    loader: async ({ params, abortSignal }) => {
      const { comment } = await this.api.comment(params.id, abortSignal);
      await this.router.navigate(this.session.to('post', comment.post_id), { queryParams: { comment: comment.id }, replaceUrl: true });
      return comment.id;
    },
  });
}

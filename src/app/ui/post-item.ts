import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api } from '../core/api';
import { Desk } from '../core/desk';
import { excerpt } from '../core/markdown';
import type { PostView } from '../core/models';
import { PrefsStore } from '../core/prefs';
import { Seen } from '../core/seen';
import { Session } from '../core/session';
import { hostOf, mediaOf, safeUrl, sized } from '../core/util';
import { CommunityLink, CountPipe, PersonLink, When } from './bits';
import { Icon } from './icon';
import { Vote } from './vote';

/** One entry in the contents: title, opening line, byline. */
@Component({
  selector: 'app-post-item',
  imports: [RouterLink, Icon, Vote, When, PersonLink, CommunityLink, CountPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block border-b border-rule' },
  template: `
    @let v = view();
    <article class="entry grid grid-cols-[minmax(0,1fr)_auto] grid-rows-[auto_1fr] gap-x-4 pt-5 pb-3 sm:gap-x-6">
      <div class="min-w-0">
        <h2 class="text-[1.18rem] leading-snug font-[620] text-pretty" dir="auto">
          <a data-entry class="hover:underline hover:decoration-1 hover:underline-offset-4" [class.text-pencil]="v.read" [routerLink]="link()">{{ v.post.name }}</a>
        </h2>
        @if (domain(); as d) {
          <a class="meta mt-1 inline-flex max-w-full items-center gap-1.5 italic hover:underline" [href]="url()" [attr.target]="session.linkTarget()" rel="noopener noreferrer">
            <span class="truncate">{{ d }}</span><app-icon name="out" /><span class="sr-only">(opens the linked page)</span>
          </a>
        }
        @if (opening(); as text) {
          <p class="mt-1.5 line-clamp-2 text-[0.95rem] leading-relaxed text-pencil" dir="auto">{{ text }}</p>
        }
        <p class="meta mt-2">
          @if (pinned()) { <span class="mr-1.5 inline-flex items-center gap-1 text-oxblood"><app-icon name="pin" />Pinned</span> }
          @if (v.post.locked) { <span class="mr-1.5 inline-flex items-center gap-1"><app-icon name="lock" />Locked</span> }
          @if (v.post.nsfw) { <span class="mr-1.5 border border-oxblood px-1 text-xs text-oxblood">NSFW</span> }
          @if (showCommunity()) { <app-community [community]="v.community" /> · }
          <i>by</i>&ngsp;<app-person [person]="v.creator" /> · <app-when [iso]="v.post.published" />
        </p>
      </div>
      @if (expanded(); as src) {
        <a class="col-span-2 mt-3 block border border-rule bg-sheet" [routerLink]="link()" tabindex="-1" aria-hidden="true">
          <img class="plate mx-auto max-h-[70vh] w-auto" [src]="src" alt="" loading="lazy" decoding="async" (error)="$any($event.target).parentElement.style.display = 'none'" />
        </a>
      } @else if (plate(); as src) {
        <a class="relative mt-1 block sm:row-span-2 sm:mb-2 h-20 w-20 overflow-hidden border border-rule bg-sheet sm:h-24 sm:w-28" [routerLink]="link()" tabindex="-1" aria-hidden="true">
          <img class="plate h-full w-full object-cover" [class.veiled]="veiled()" [src]="src" alt="" loading="lazy" decoding="async" (error)="$any($event.target).parentElement.style.display = 'none'" />
          @if (media() === 'video') {
            <span class="absolute right-1 bottom-1 bg-sheet p-1 text-sm text-ink"><app-icon name="play" /></span>
          }
        </a>
      }
      <div class="col-start-1 -ml-2 flex flex-wrap items-center max-sm:col-span-2 sm:gap-x-2 sm:self-start">
        <app-vote [split]="true" [counts]="v.counts" [mine]="v.my_vote" (vote)="desk.votePost(v, $event, show)" />
        <a class="tool" [routerLink]="link()"><app-icon name="comment" />{{ v.counts.comments | count }}<span class="max-sm:sr-only">{{ v.counts.comments === 1 ? 'comment' : 'comments' }}</span>@if (fresh(); as f) {<b class="text-oxblood"><span aria-hidden="true">· </span>{{ f | count }} new<span class="sr-only"> since you last read it</span></b>}</a>
        <button type="button" class="tool" [attr.aria-pressed]="v.saved" (click)="desk.savePost(v, show)">
          <app-icon name="bookmark" [solid]="v.saved" /><span class="max-sm:sr-only">{{ v.saved ? 'Saved' : 'Save' }}</span>
        </button>
        @if (session.loggedIn()) {
          @if (more()) {
            <button type="button" class="tool" (click)="desk.hidePost(v, show)">{{ v.hidden ? 'Unhide' : 'Hide' }}</button>
            <button type="button" class="tool" (click)="desk.readPost(v, show)">{{ v.read ? 'Mark unread' : 'Mark read' }}</button>
            <a class="tool" [routerLink]="session.to('submit')" [queryParams]="{ x: v.post.id }">Cross-post</a>
            @if (v.creator.id !== session.myId()) {
              <button type="button" class="tool" (click)="desk.report('post', v.post.id)">Report</button>
            }
          }
          <button type="button" class="tool" [attr.aria-expanded]="more()" (click)="more.set(!more())">{{ more() ? 'Less' : 'More' }}</button>
        }
      </div>
    </article>
  `,
})
export class PostItem {
  protected readonly session = inject(Session);
  private readonly api = inject(Api);
  protected readonly desk = inject(Desk);
  protected readonly prefs = inject(PrefsStore);
  readonly view = input.required<PostView>();
  readonly showCommunity = input(true);
  readonly changed = output<PostView>();

  private readonly seen = inject(Seen);
  protected readonly link = computed(() => this.session.to('post', this.view().post.id));
  /** Comments written since the reader last opened the thread. */
  protected readonly fresh = computed(() => this.seen.fresh(this.view()));
  protected readonly media = computed(() => mediaOf(this.view().post));
  protected readonly url = computed(() => safeUrl(this.view().post.url));
  protected readonly domain = computed(() => (this.media() === 'link' ? hostOf(this.view().post.url) : ''));
  protected readonly opening = computed(() => (this.prefs.value().excerpts ? excerpt(this.view().post.body) : ''));
  protected readonly pinned = computed(() => {
    const { featured_community, featured_local } = this.view().post;
    return this.showCommunity() ? featured_local : featured_community || featured_local;
  });
  protected readonly more = signal(false);
  protected readonly veiled = computed(() => this.view().post.nsfw && this.session.veil());
  /** The whole picture, for members whose account opens them in lists. */
  protected readonly expanded = computed(() =>
    this.session.settings()?.auto_expand && this.prefs.value().thumbnails && this.media() === 'image' && !this.veiled() ? sized(this.view().post.url, 1024) : null,
  );
  protected readonly plate = computed(() => {
    if (!this.prefs.value().thumbnails) return null;
    const { thumbnail_url, url } = this.view().post;
    return sized(thumbnail_url ?? (this.media() === 'image' ? url : undefined), 256);
  });
  protected readonly show = (v: PostView) => {
    this.api.patch(v);
    this.changed.emit(v);
  };
}

import { ChangeDetectionStrategy, Component, ElementRef, computed, forwardRef, inject, input, linkedSignal, output, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api } from '../core/api';
import { Bench } from '../core/bench';
import { Desk } from '../core/desk';
import type { CommentView } from '../core/models';
import { PrefsStore } from '../core/prefs';
import { isNewer } from '../core/seen';
import { Session } from '../core/session';
import { CommentNode, countNodes } from '../core/util';
import { CommunityLink, PersonLink, PluralPipe, When } from './bits';
import { Composer } from './composer';
import { Icon } from './icon';
import { MarkdownView } from './markdown-view';
import { Vote } from './vote';

/** One comment and, inside a thread, everything said beneath it. */
@Component({
  selector: 'app-comment',
  imports: [RouterLink, Icon, Vote, When, PersonLink, CommunityLink, PluralPipe, MarkdownView, Composer, forwardRef(() => CommentItem)],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @let v = view();
    <article #entry tabindex="-1" [attr.data-entry]="depth() === 0 && !standalone() ? 'top' : ''" [attr.aria-label]="'Comment by ' + v.creator.name" [class]="target() ? 'border-l-3 border-oxblood pl-3' : ''" (keydown)="key($event)">
      @if (standalone()) {
        <p class="meta pt-4">
          <i>On</i>&ngsp;<a class="link text-ink" [routerLink]="session.to('post', v.post.id)">{{ v.post.name }}</a>&ngsp;<i>in</i>&ngsp;<app-community [community]="v.community" />
        </p>
        <ng-content />
      }
      <header class="meta flex flex-wrap items-center gap-x-2">
        @if (!standalone()) {
          <button #fold type="button" class="tool -ml-2 font-type text-base" [attr.aria-expanded]="open()" [attr.aria-label]="open() ? 'Fold this thread' : 'Unfold this thread'" (click)="open.set(!open())">{{ open() ? '[–]' : '[+]' }}</button>
        }
        <app-person class="font-semibold text-ink" [person]="v.creator" />
        @if (v.creator.id === v.post.creator_id) { <span class="border border-edge px-1 text-xs">author</span> }
        @if (v.comment.distinguished || v.creator_is_moderator) { <span class="border border-oxblood px-1 text-xs text-oxblood">moderator</span> }
        @if (v.creator_is_admin) { <span class="border border-oxblood px-1 text-xs text-oxblood">admin</span> }
        @if (v.creator_banned_from_community || v.creator.banned) { <span class="border border-oxblood px-1 text-xs text-oxblood">banned</span> }
        @if (v.creator.bot_account) { <span class="border border-edge px-1 text-xs">bot</span> }
        @if (fresh()) { <span class="bg-oxblood px-1 text-xs text-sheet">new<span class="sr-only"> since your last visit</span></span> }
        <app-when [iso]="v.comment.published" />
        @if (v.comment.updated) { <i>(edited)</i> }
        @if (!open() && replies()) { <i>{{ replies() | plural: 'reply' : 'replies' }} folded away</i> }
      </header>

      @if (open()) {
        @if (editing()) {
          <app-composer class="my-2" label="Edit your comment" action="Save changes" [start]="v.comment.content" [busy]="busy()" (send)="edit($event)" (cancel)="editing.set(false)" />
        } @else if (v.comment.deleted) {
          <p class="py-1 text-pencil italic">Struck out by its author.</p>
        } @else if (v.comment.removed) {
          <p class="py-1 text-pencil italic">Removed by a moderator.</p>
        } @else {
          <app-markdown class="max-w-[68ch]" [source]="v.comment.content" />
        }
        <div class="-ml-2 flex flex-wrap items-center">
          <app-vote [counts]="v.counts" [mine]="v.my_vote" (vote)="desk.voteComment(v, $event, show)" />
          @if (!v.post.locked) {
            <button type="button" class="tool" [attr.aria-expanded]="replying()" (click)="startReply()"><app-icon name="reply" />Reply</button>
          }
          <button type="button" class="tool" [class.max-sm:hidden]="!more() && !v.saved" [attr.aria-pressed]="v.saved" (click)="desk.saveComment(v, show)">{{ v.saved ? 'Saved' : 'Save' }}</button>
          @if (more()) {
            <a class="tool" [routerLink]="session.to('post', v.post.id)" [queryParams]="{ comment: v.comment.id }">Permalink</a>
            @if (mine()) {
              <button type="button" class="tool" (click)="editing.set(true)">Edit</button>
              <button type="button" class="tool" (click)="erase()">{{ v.comment.deleted ? 'Restore' : 'Delete' }}</button>
            } @else {
              <button type="button" class="tool" (click)="desk.report('comment', v.comment.id)">Report</button>
              @if (session.loggedIn()) { <button type="button" class="tool" (click)="desk.blockPerson(v.creator)">Block author</button> }
            }
            @if (session.canModerate(v.community.id)) {
              <button type="button" class="tool" (click)="bench.removeComment(v, show)">{{ v.comment.removed ? 'Put back' : 'Remove' }}</button>
              @if (mine()) { <button type="button" class="tool" (click)="bench.distinguish(v, show)">{{ v.comment.distinguished ? 'Speak as yourself' : 'Speak as moderator' }}</button> }
              @else { <button type="button" class="tool" (click)="ban()">{{ v.creator_banned_from_community ? 'Lift ban' : 'Ban author' }}</button> }
            }
          }
          <button type="button" class="tool" [attr.aria-expanded]="more()" (click)="more.set(!more())">{{ more() ? 'Less' : 'More' }}</button>
        </div>
        @if (replying()) {
          <app-composer class="my-2 max-w-[68ch]" [label]="'Reply to ' + v.creator.name" action="Post reply" [busy]="busy()" (send)="reply($event)" (cancel)="replying.set(false)" />
        }
      }
    </article>

    @if (open() && node(); as n) {
      @if (n.children.length || n.missing) {
        <div class="relative mt-1 space-y-3 border-l border-rule pl-2 sm:pl-5" [class.ml-1]="depth() < 6" [class.max-sm:border-l-0]="depth() > 5" [class.max-sm:pl-0]="depth() > 5">
          <!-- The thread's line folds it, like the [–] above. Kept out of the tab order, which has that button. -->
          <button type="button" class="group absolute inset-y-0 -left-3 w-[calc(0.75rem+3px)]" [class.max-sm:hidden]="depth() > 5" tabindex="-1" aria-hidden="true" [title]="'Fold the thread under ' + v.creator.name" (click)="foldFromLine()">
            <span class="absolute inset-y-0 left-3 w-px group-hover:w-0.5 group-hover:bg-ink"></span>
          </button>
          @for (child of n.children; track child.view.comment.id) {
            <app-comment [node]="child" [depth]="depth() + 1" [focus]="focus()" [since]="since()" (changed)="changed.emit($event)" (added)="added.emit($event)" (unfold)="unfold.emit($event)" />
          }
          @if (n.missing) {
            <button type="button" class="tool text-left whitespace-normal italic" [disabled]="loading()" (click)="loading.set(true); unfold.emit(v.comment.id)">
              @if (loading()) { Fetching… } @else { Read on: {{ n.missing | plural: 'more reply' : 'more replies' }} }
            </button>
          }
        </div>
      }
    }
  `,
})
export class CommentItem {
  protected readonly session = inject(Session);
  protected readonly desk = inject(Desk);
  protected readonly bench = inject(Bench);
  private readonly api = inject(Api);

  /** Give either a tree node (in a thread) or a lone comment. */
  readonly node = input<CommentNode>();
  readonly single = input<CommentView>();
  readonly depth = input(0);
  readonly focus = input<number>();
  /** When the reader last opened the thread; comments after it are marked new. */
  readonly since = input<string>();
  readonly changed = output<CommentView>();
  readonly added = output<CommentView>();
  readonly unfold = output<number>();

  protected readonly view = computed(() => (this.node()?.view ?? this.single())!);
  protected readonly standalone = computed(() => !this.node());
  protected readonly target = computed(() => this.focus() === this.view().comment.id);
  protected readonly mine = computed(() => this.view().creator.id === this.session.myId());
  protected readonly fresh = computed(() => !this.mine() && isNewer(this.view().comment.published, this.since()));
  private readonly prefs = inject(PrefsStore);
  private readonly entry = viewChild.required<ElementRef<HTMLElement>>('entry');
  private readonly fold = viewChild<ElementRef<HTMLButtonElement>>('fold');
  protected readonly replies = computed(() => {
    const node = this.node();
    return node ? Math.max(countNodes(node.children), node.view.counts.child_count) : 0;
  });
  protected readonly open = linkedSignal({
    source: () => this.view().creator.bot_account && this.session.settings()?.collapse_bot_comments === true && !this.standalone(),
    computation: (folded) => !folded,
  });
  protected readonly more = signal(false);
  protected readonly replying = signal(false);
  protected readonly editing = signal(false);
  protected readonly busy = signal(false);
  /** Ends when the thread answers with a fresh view, whether or not the replies came. */
  protected readonly loading = linkedSignal({ source: this.view, computation: () => false });
  protected readonly show = (v: CommentView) => this.changed.emit(v);

  /** X folds or unfolds the comment that has the keyboard's attention. */
  protected key(event: KeyboardEvent): void {
    if (event.target !== event.currentTarget || this.standalone() || !this.prefs.value().shortcuts) return;
    if (event.key !== 'x' || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    this.open.set(!this.open());
  }
  /** Folding from far down the line: bring the folded comment back into view. */
  protected foldFromLine(): void {
    this.open.set(false);
    const entry = this.entry().nativeElement;
    if (entry.getBoundingClientRect().top < 0) entry.scrollIntoView({ block: 'start' });
    this.fold()?.nativeElement.focus({ preventScroll: true });
  }
  protected async startReply(): Promise<void> {
    if (this.replying()) this.replying.set(false);
    else if (await this.desk.member()) this.replying.set(true);
  }
  protected async reply(text: string): Promise<void> {
    this.busy.set(true);
    const { post, comment } = this.view();
    const made = await this.desk.attempt(() => this.api.createComment(post.id, text, comment.id), 'Reply posted.');
    this.busy.set(false);
    if (!made) return;
    this.replying.set(false);
    this.added.emit(made);
  }
  protected async edit(text: string): Promise<void> {
    this.busy.set(true);
    const made = await this.desk.attempt(() => this.api.editComment(this.view().comment.id, text));
    this.busy.set(false);
    if (!made) return;
    this.editing.set(false);
    this.changed.emit(made);
  }
  protected async ban(): Promise<void> {
    const v = this.view();
    const banned = await this.bench.ban(v.creator, v.community, !!v.creator_banned_from_community);
    if (banned !== null) this.show({ ...this.view(), creator_banned_from_community: banned });
  }
  protected async erase(): Promise<void> {
    const { id, deleted } = this.view().comment;
    if (!deleted) {
      const yes = await this.desk.ask({ title: 'Delete this comment?', text: 'You can restore it later from the same menu.', confirm: 'Delete' });
      if (yes === null) return;
    }
    const made = await this.desk.attempt(() => this.api.deleteComment(id, !deleted));
    if (!made) return;
    this.changed.emit(made);
    this.desk.say(deleted ? 'Comment restored.' : 'Comment deleted.', false, () => this.erase());
  }
}

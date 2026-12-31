import { ChangeDetectionStrategy, Component, computed, inject, input, resource, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api, messageOf } from '../core/api';
import { Desk } from '../core/desk';
import type { CommentView, MessageView, NoticeView } from '../core/models';
import { pageNumber, pageTitle } from '../core/page';
import { Session } from '../core/session';
import { parentIdOf } from '../core/util';
import { Blank, PersonLink, Waiting, When } from '../ui/bits';
import { CommentItem } from '../ui/comment';
import { Composer } from '../ui/composer';
import { MarkdownView } from '../ui/markdown-view';
import { Pager } from '../ui/pager';
import { ParentQuote } from '../ui/parent-quote';

@Component({
  imports: [RouterLink, PersonLink, When, MarkdownView, CommentItem, ParentQuote, Composer, Pager, Waiting, Blank],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'mx-auto block max-w-3xl' },
  template: `
    <h1 class="press text-4xl">Inbox</h1>
    @if (!session.loggedIn()) {
      <app-blank title="No letterbox yet" text="Log in to read replies, mentions and letters.">
        <a class="btn btn-ink mt-6" [routerLink]="session.to('login')">Log in</a>
      </app-blank>
    } @else {
      <div class="mt-3 flex flex-wrap items-center justify-between gap-x-6 border-b border-rule">
        <nav class="flex flex-wrap gap-x-3 sm:gap-x-5" aria-label="Sections">
          @for (t of tabs(); track t.key) {
            <a class="tab" [routerLink]="[]" [queryParams]="{ show: t.key, n: null }" queryParamsHandling="merge" [attr.aria-current]="t.key === tab() ? 'true' : null">{{ t.label }}@if (t.unread) {<b class="ml-1 text-oxblood">{{ t.unread }}<span class="sr-only"> unread</span></b>}</a>
          }
          @if (session.moderator()) { <a class="tab" [routerLink]="session.to('reports')">Reports@if (session.reports(); as r) {<b class="ml-1 text-oxblood">{{ r }}<span class="sr-only"> unsettled</span></b>}</a> }
        </nav>
        <div class="flex flex-wrap items-center gap-x-2">
          <label class="tool"><input type="checkbox" class="accent-ink" [checked]="unreadOnly()" (change)="unreadOnly.set(!unreadOnly())" />Unread only</label>
          <button type="button" class="tool" [disabled]="!session.unreadTotal()" (click)="readAll()">Mark all read</button>
        </div>
      </div>
      @if (items.hasValue()) {
        @for (n of items.value().notices; track n.comment.id) {
          <div class="border-b border-rule pb-2" [class.opacity-80]="isRead(n)">
            <app-comment [single]="n" (changed)="setNotice(n, $event)"><app-parent-quote [view]="n" /></app-comment>
            <div class="-ml-2 flex flex-wrap items-center">
              <a class="tool" [routerLink]="session.to('post', n.post.id)" [queryParams]="context(n)">View in thread</a>
              <button type="button" class="tool" (click)="toggle(n)">{{ isRead(n) ? 'Mark unread' : 'Mark read' }}</button>
            </div>
          </div>
        }
        @for (m of items.value().letters; track m.private_message.id) {
          <article class="border-b border-rule py-4">
            <p class="meta">
              @if (mine(m)) { <i>To</i>&ngsp;<app-person class="font-semibold text-ink" [person]="m.recipient" /> }
              @else { <i>From</i>&ngsp;<app-person class="font-semibold text-ink" [person]="m.creator" /> }
              · <app-when [iso]="m.private_message.published" />
              @if (!mine(m) && !m.private_message.read) { · <b class="text-oxblood">unread</b> }
            </p>
            @if (editing() === m.private_message.id) {
              <app-composer class="mt-2 max-w-[68ch]" label="Edit your letter" action="Save changes" [start]="m.private_message.content" [busy]="busy()" (send)="edit(m, $event)" (cancel)="editing.set(0)" />
            } @else {
            <app-markdown class="mt-1 max-w-[68ch]" [source]="m.private_message.deleted ? '*This letter was deleted.*' : m.private_message.content" />
            }
            @if (mine(m)) {
              <div class="-ml-2">
                @if (!m.private_message.deleted) { <button type="button" class="tool" (click)="editing.set(m.private_message.id)">Edit</button> }
                <button type="button" class="tool" (click)="erase(m)">{{ m.private_message.deleted ? 'Restore' : 'Delete' }}</button>
              </div>
            } @else {
              <div class="-ml-2">
                <button type="button" class="tool" [attr.aria-expanded]="replyTo() === m.private_message.id" (click)="replyTo.set(replyTo() === m.private_message.id ? 0 : m.private_message.id)">Reply</button>
                <button type="button" class="tool" (click)="toggleLetter(m)">{{ m.private_message.read ? 'Mark unread' : 'Mark read' }}</button>
                <button type="button" class="tool" (click)="desk.report('message', m.private_message.id)">Report</button>
              </div>
              @if (replyTo() === m.private_message.id) {
                <app-composer class="mt-2 max-w-[68ch]" [label]="'Reply to ' + m.creator.name" action="Send" [busy]="busy()" (send)="answer(m, $event)" (cancel)="replyTo.set(0)" />
              }
            }
          </article>
        }
        @if (!size()) { <app-blank title="All quiet" [text]="unreadOnly() ? 'You have read everything here.' : 'Nothing has arrived yet.'" /> }
        <app-pager [page]="number()" [next]="size() >= 20 ? { n: number() + 1 } : null" />
      } @else if (items.error(); as e) {
        <app-blank title="The post is late" [text]="message(e)" [retry]="true" (again)="items.reload()" />
      } @else { <app-waiting [lines]="4" /> }
    }
  `,
})
export class InboxPage {
  protected readonly session = inject(Session);
  private readonly api = inject(Api);
  protected readonly desk = inject(Desk);
  readonly section = input<string | undefined>(undefined, { alias: 'show' });
  readonly n = input<string>();
  protected readonly message = messageOf;
  protected readonly number = computed(() => pageNumber(this.n()));
  protected readonly unreadOnly = signal(false);
  protected readonly replyTo = signal(0);
  protected readonly editing = signal(0);
  protected readonly busy = signal(false);
  protected readonly tabs = computed(() => {
    const u = this.session.unread();
    return [
      { key: 'replies', label: 'Replies', unread: u.replies },
      { key: 'mentions', label: 'Mentions', unread: u.mentions },
      { key: 'letters', label: 'Letters', unread: u.private_messages },
    ];
  });
  protected readonly tab = computed(() => this.tabs().find((t) => t.key === this.section())?.key ?? 'replies');
  protected readonly items = resource({
    params: () =>
      this.session.loggedIn()
        ? { tab: this.tab(), host: this.session.instance(), q: { page: this.number(), unread_only: this.unreadOnly() } }
        : undefined,
    loader: async ({ params: { tab, q }, abortSignal }) => {
      const none = { notices: [] as NoticeView[], letters: [] as MessageView[] };
      if (tab === 'letters') return { ...none, letters: await this.api.messages(q, abortSignal) };
      return { ...none, notices: await (tab === 'mentions' ? this.api.mentions(q, abortSignal) : this.api.replies(q, abortSignal)) };
    },
  });
  protected readonly size = computed(() => (this.items.hasValue() ? this.items.value().notices.length + this.items.value().letters.length : 0));

  constructor() {
    pageTitle(() => 'Inbox');
    this.desk.refreshUnread();
  }
  protected isRead = (n: NoticeView) => (n.comment_reply ?? n.person_mention)?.read ?? true;
  /** Opens the thread one comment up, with this one marked in it. */
  protected context = ({ comment }: NoticeView) => {
    const parent = parentIdOf(comment);
    return parent ? { comment: parent, mark: comment.id } : { comment: comment.id };
  };
  protected mine = (m: MessageView) => m.creator.id === this.session.myId();
  /** Vote and save answers lack the read marker, so keep the one we have. */
  protected setNotice(old: NoticeView, view: CommentView): void {
    this.replace({ ...view, comment_reply: old.comment_reply, person_mention: old.person_mention });
  }
  private replace(view: NoticeView): void {
    this.items.update((i) => i && { ...i, notices: i.notices.map((n) => (n.comment.id === view.comment.id ? view : n)) });
  }
  protected async toggle(n: NoticeView): Promise<void> {
    const read = !this.isRead(n);
    const { comment_reply: reply, person_mention: mention } = n;
    const ok = await this.desk.attempt(() => (reply ? this.api.readReply(reply.id, read) : this.api.readMention(mention!.id, read)));
    if (!ok) return;
    this.replace({ ...n, comment_reply: reply && { ...reply, read }, person_mention: mention && { ...mention, read } });
    this.desk.refreshUnread();
  }
  protected async toggleLetter(m: MessageView): Promise<void> {
    const { id, read } = m.private_message;
    if (!(await this.desk.attempt(() => this.api.readMessage(id, !read)))) return;
    this.items.update((i) => i && {
      ...i,
      letters: i.letters.map((l) => (l.private_message.id === id ? { ...l, private_message: { ...l.private_message, read: !read } } : l)),
    });
    this.desk.refreshUnread();
  }
  private setLetter(view: MessageView): void {
    this.items.update((i) => i && { ...i, letters: i.letters.map((l) => (l.private_message.id === view.private_message.id ? view : l)) });
  }
  protected async edit(m: MessageView, text: string): Promise<void> {
    this.busy.set(true);
    const made = await this.desk.attempt(() => this.api.editMessage(m.private_message.id, text), 'Letter changed.');
    this.busy.set(false);
    if (!made) return;
    this.editing.set(0);
    this.setLetter(made);
  }
  protected async erase({ private_message: { id, deleted } }: MessageView): Promise<void> {
    if (!deleted && (await this.desk.ask({ title: 'Delete this letter?', text: 'It disappears for the person you sent it to. You can restore it later.', confirm: 'Delete' })) === null) return;
    const made = await this.desk.attempt(() => this.api.deleteMessage(id, !deleted));
    if (made) this.setLetter(made);
  }
  protected async readAll(): Promise<void> {
    if (!(await this.desk.attempt(() => this.api.readAll(), 'Everything is marked read.'))) return;
    this.items.reload();
    this.desk.refreshUnread();
  }
  protected async answer(m: MessageView, text: string): Promise<void> {
    this.busy.set(true);
    const ok = await this.desk.attempt(() => this.api.sendMessage(m.creator.id, text), 'Letter sent.');
    this.busy.set(false);
    if (!ok) return;
    this.replyTo.set(0);
    this.items.reload();
  }
}

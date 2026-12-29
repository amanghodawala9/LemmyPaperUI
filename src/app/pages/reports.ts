import { ChangeDetectionStrategy, Component, computed, inject, input, resource, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api, messageOf } from '../core/api';
import { Desk } from '../core/desk';
import type { Comment, Community, Person, Post } from '../core/models';
import { pageNumber, pageTitle } from '../core/page';
import { Session } from '../core/session';
import { Blank, CommunityLink, PersonLink, Waiting, When } from '../ui/bits';
import { MarkdownView } from '../ui/markdown-view';
import { Pager } from '../ui/pager';

interface Item {
  id: number;
  reason: string;
  resolved: boolean;
  published: string;
  by: Person;
  about: Person;
  post: Post;
  comment?: Comment;
  text: string;
  community: Community;
  resolver?: Person;
}

/** Notes from readers to the moderators. */
@Component({
  imports: [RouterLink, PersonLink, CommunityLink, When, MarkdownView, Pager, Waiting, Blank],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'mx-auto block max-w-3xl' },
  template: `
    <h1 class="press text-4xl">Reports</h1>
    @if (!session.loggedIn()) {
      <app-blank title="For moderators" text="Log in to read reports."><a class="btn btn-ink mt-6" [routerLink]="session.to('login')">Log in</a></app-blank>
    } @else if (session.site() && !session.moderator()) {
      <app-blank title="For moderators" text="You don’t moderate any communities here." />
    } @else {
      <div class="mt-3 flex flex-wrap items-center justify-between gap-x-6 border-b border-rule">
        <nav class="flex gap-x-5" aria-label="Sections">
          <a class="tab" [routerLink]="[]" [queryParams]="{ show: null, n: null }" [attr.aria-current]="kind() === 'post' || null">Posts</a>
          <a class="tab" [routerLink]="[]" [queryParams]="{ show: 'comments', n: null }" [attr.aria-current]="kind() === 'comment' || null">Comments</a>
        </nav>
        <label class="tool"><input type="checkbox" class="accent-ink" [checked]="open()" (change)="open.set(!open())" />Unsettled only</label>
      </div>
      @if (items.hasValue()) {
        @for (r of items.value(); track r.id) {
          <article class="border-b border-rule py-4" [class.opacity-80]="r.resolved">
            <p class="meta"><app-person class="font-semibold text-ink" [person]="r.by" />&ngsp;<i>reports</i>&ngsp;<app-person class="font-semibold text-ink" [person]="r.about" />&ngsp;<i>in</i>&ngsp;<app-community [community]="r.community" /> · <app-when [iso]="r.published" /></p>
            <p class="mt-1 border-l-3 border-oxblood pl-3" dir="auto">{{ r.reason }}</p>
            <p class="mt-2"><a class="link font-semibold" [routerLink]="session.to('post', r.post.id)" [queryParams]="r.comment ? { comment: r.comment.id } : {}">{{ r.post.name }}</a></p>
            @if (r.text) { <app-markdown class="mt-1 max-h-60 max-w-[68ch] overflow-y-auto text-pencil" [source]="r.text" /> }
            <div class="mt-1 -ml-2 flex flex-wrap items-center">
              <button type="button" class="tool" (click)="settle(r)">{{ r.resolved ? 'Reopen' : 'Mark settled' }}</button>
              @if (r.resolver) { <span class="meta">Settled by <app-person [person]="r.resolver" /></span> }
            </div>
          </article>
        } @empty { <app-blank title="All quiet" [text]="open() ? 'There is nothing to settle.' : 'No one has reported anything.'" /> }
        <app-pager [page]="number()" [next]="items.value().length >= 20 ? { n: number() + 1 } : null" />
      } @else if (items.error(); as e) {
        <app-blank title="The reports didn’t arrive" [text]="message(e)" [retry]="true" (again)="items.reload()" />
      } @else { <app-waiting [lines]="4" /> }
    }
  `,
})
export class ReportsPage {
  protected readonly session = inject(Session);
  private readonly api = inject(Api);
  private readonly desk = inject(Desk);
  readonly section = input<string | undefined>(undefined, { alias: 'show' });
  readonly n = input<string>();
  protected readonly message = messageOf;
  protected readonly open = signal(true);
  protected readonly number = computed(() => pageNumber(this.n()));
  protected readonly kind = computed(() => (this.section() === 'comments' ? 'comment' : 'post'));
  protected readonly items = resource({
    params: () => (this.session.moderator() ? { kind: this.kind(), host: this.session.instance(), q: { page: this.number(), unresolved_only: this.open() } } : undefined),
    loader: async ({ params: { kind, q }, abortSignal }): Promise<Item[]> => {
      if (kind === 'comment') {
        return (await this.api.commentReports(q, abortSignal)).map((v) => ({ ...v, ...v.comment_report, by: v.creator, about: v.comment_creator, text: v.comment_report.original_comment_text }));
      }
      return (await this.api.postReports(q, abortSignal)).map((v) => ({ ...v, ...v.post_report, by: v.creator, about: v.post_creator, text: v.post_report.original_post_body ?? '' }));
    },
  });
  constructor() {
    pageTitle(() => 'Reports');
  }
  protected async settle(r: Item): Promise<void> {
    const resolved = !r.resolved;
    if (!(await this.desk.attempt(() => this.api.resolveReport(this.kind(), r.id, resolved)))) return;
    this.items.update((list) => list?.map((i) => (i.id === r.id ? { ...i, resolved, resolver: undefined } : i)));
    this.desk.refreshReports();
  }
}

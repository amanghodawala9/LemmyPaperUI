import { ChangeDetectionStrategy, Component, computed, inject, input, resource } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Api, messageOf } from '../core/api';
import type { CommunityView } from '../core/models';
import { pageNumber, pageTitle } from '../core/page';
import { Session } from '../core/session';
import { Blank, Waiting } from '../ui/bits';
import { CommunityRow } from '../ui/rows';
import { Pager } from '../ui/pager';

@Component({
  imports: [RouterLink, CommunityRow, Pager, Waiting, Blank],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'mx-auto block max-w-3xl' },
  template: `
    <h1 class="press text-4xl">Communities</h1>
    <form class="mt-5 flex max-w-xl gap-2" role="search" (submit)="$event.preventDefault(); find(q.value)">
      <label for="cq" class="sr-only">Find a community</label>
      <input #q id="cq" type="search" class="field" placeholder="Find a community…" />
      <button class="btn">Find</button>
    </form>
    @if (session.loggedIn() && (session.admin() || !session.site()?.site_view?.local_site?.community_creation_admin_only)) {
      <p class="mt-3"><a class="link" [routerLink]="session.to('new-community')">Start a community</a></p>
    }
    <nav class="mt-4 flex gap-5 border-b border-rule" aria-label="Which communities">
      @for (t of tabs(); track t[0]) {
        <a class="tab" [routerLink]="[]" [queryParams]="{ type: t[0], n: null }" queryParamsHandling="merge" [attr.aria-current]="t[0] === which() ? 'true' : null">{{ t[1] }}</a>
      }
    </nav>
    @if (list.hasValue()) {
      @for (c of list.value(); track c.community.id) { <app-community-row [view]="c" (changed)="update($event)" /> }
      @empty { <app-blank title="An empty shelf" text="There are no communities to show here." /> }
      <app-pager [page]="number()" [next]="list.value().length >= 30 ? { n: number() + 1 } : null" />
    } @else if (list.error(); as e) {
      <app-blank title="The list didn’t arrive" [text]="message(e)" [retry]="true" (again)="list.reload()" />
    } @else { <app-waiting /> }
  `,
})
export class CommunitiesPage {
  protected readonly session = inject(Session);
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  readonly type = input<string>();
  readonly n = input<string>();
  protected readonly message = messageOf;
  protected readonly number = computed(() => pageNumber(this.n()));
  protected readonly tabs = computed(() => [
    ['All', 'Everywhere'],
    ['Local', 'Local'],
    ...(this.session.loggedIn() ? [['Subscribed', 'Subscribed']] : []),
  ]);
  protected readonly which = computed(() => (this.tabs().some(([k]) => k === this.type()) ? this.type()! : 'All'));
  protected readonly list = resource({
    params: () => ({
      q: { type_: this.which(), sort: 'TopMonth', page: this.number() },
      host: this.session.instance(),
      member: this.session.loggedIn(),
    }),
    loader: ({ params, abortSignal }) => this.api.communities(params.q, abortSignal),
  });
  constructor() {
    pageTitle(() => 'Communities');
  }
  protected update(view: CommunityView): void {
    this.list.update((l) => l?.map((c) => (c.community.id === view.community.id ? view : c)));
  }
  protected find(q: string): void {
    if (q.trim()) this.router.navigate(this.session.to('search'), { queryParams: { q: q.trim(), type: 'Communities' } });
  }
}

import { ChangeDetectionStrategy, Component, computed, inject, input, resource } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Api, messageOf } from '../core/api';
import { modlogLines } from '../core/modlog';
import { pageNumber, pageTitle } from '../core/page';
import { Session } from '../core/session';
import { parseDate } from '../core/util';
import { Blank, CommunityLink, PersonLink, Waiting, When } from '../ui/bits';
import { Pager } from '../ui/pager';

const KINDS = [
  ['All', 'Everything'],
  ['ModRemovePost', 'Removed posts'],
  ['ModRemoveComment', 'Removed comments'],
  ['ModLockPost', 'Locked posts'],
  ['ModFeaturePost', 'Pinned posts'],
  ['ModBanFromCommunity', 'Community bans'],
  ['ModBan', 'Instance bans'],
  ['ModAddCommunity', 'Moderators'],
  ['ModAdd', 'Admins'],
  ['ModTransferCommunity', 'Handovers'],
  ['ModRemoveCommunity', 'Removed communities'],
];

/** What moderators and admins have done, for one community or the whole instance. */
@Component({
  imports: [RouterLink, PersonLink, CommunityLink, When, Pager, Waiting, Blank],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'mx-auto block max-w-3xl' },
  template: `
    <h1 class="press text-4xl">Modlog</h1>
    <div class="mt-3 flex flex-wrap items-center justify-between gap-x-6 border-b border-rule pb-1">
      <p class="text-pencil">@if (c()) { <i>For</i>&ngsp;<a class="link text-ink" [routerLink]="session.to('c', c()!)">{{ c() }}</a>&ngsp;<a class="tool" [routerLink]="[]" [queryParams]="{ c: null, n: null }" queryParamsHandling="merge">See the whole instance</a> } @else { Everything on {{ session.instance() }} }</p>
      <label class="meta flex items-center gap-2">Show
        <select #s class="choice text-ink" (change)="pick(s.value)">
          @for (k of kinds; track k[0]) { <option [value]="k[0]" [selected]="k[0] === kind()">{{ k[1] }}</option> }
        </select>
      </label>
    </div>
    @if (log.hasValue()) {
      <ul>
        @for (l of log.value().lines; track l.key) {
          <li class="border-b border-rule py-3">
            <span>@if (l.who; as who) { <app-person class="font-semibold" [person]="who" /> } @else { A moderator }
              {{ l.did }}
              @if (l.person; as p) { <app-person class="font-semibold" [person]="p" /> }
              @if (l.post; as p) { @if (l.person) { <i>on</i>&ngsp;}<a class="link" [routerLink]="session.to('post', p.id)">{{ p.name }}</a> }
              @if (l.community; as c) { &ngsp;<i>in</i>&ngsp;<app-community [community]="c" /> }
            </span>
            <span class="meta block"><app-when [iso]="l.when" />@if (l.until) { · until {{ date(l.until) }} }@if (l.reason) { · “{{ l.reason }}” }</span>
          </li>
        } @empty { <li><app-blank title="A clean slate" text="Nothing has been recorded here." /></li> }
      </ul>
      <app-pager [page]="number()" [next]="log.value().more ? { n: number() + 1 } : null" />
    } @else if (log.error(); as e) {
      <app-blank title="The log didn’t arrive" [text]="message(e)" [retry]="true" (again)="log.reload()" />
    } @else { <app-waiting /> }
  `,
})
export class ModlogPage {
  protected readonly session = inject(Session);
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  /** A community's handle. */
  readonly c = input<string>();
  readonly type = input<string>();
  readonly n = input<string>();
  protected readonly kinds = KINDS;
  protected readonly message = messageOf;
  protected readonly number = computed(() => pageNumber(this.n()));
  protected readonly kind = computed(() => KINDS.find(([k]) => k === this.type())?.[0] ?? 'All');
  protected readonly log = resource({
    params: () => ({ name: this.c(), type_: this.kind(), page: this.number(), host: this.session.instance(), member: this.session.loggedIn() }),
    loader: async ({ params: { name, type_, page }, abortSignal }) => {
      const community_id = name ? (await this.api.community(name, abortSignal)).community_view.community.id : undefined;
      const answer = await this.api.modlog({ community_id, type_, page }, abortSignal);
      return { lines: modlogLines(answer), more: Object.values(answer).some((list) => list.length >= 20) };
    },
  });
  constructor() {
    pageTitle(() => 'Modlog');
  }
  protected date = (iso: string) => new Intl.DateTimeFormat('en', { dateStyle: 'long' }).format(parseDate(iso));
  protected pick(type: string): void {
    this.router.navigate([], { queryParams: { type: type === 'All' ? null : type, n: null }, queryParamsHandling: 'merge' });
  }
}

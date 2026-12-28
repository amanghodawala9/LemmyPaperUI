import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api } from '../core/api';
import { Desk } from '../core/desk';
import type { CommunityView, ModeratorView } from '../core/models';
import { Session } from '../core/session';
import { handle } from '../core/util';
import { CountPipe, PersonLink, PluralPipe } from './bits';
import { MarkdownView } from './markdown-view';

@Component({
  selector: 'app-community-card',
  imports: [RouterLink, MarkdownView, PersonLink, CountPipe, PluralPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'card block' },
  template: `
    @let v = view();
    <h2>About {{ v.community.title }}</h2>
    <p class="meta">
      {{ v.counts.subscribers | plural: 'subscriber' }} · {{ v.counts.users_active_month | count }} active this month ·
      {{ v.counts.posts | plural: 'post' }}
    </p>
    <div class="mt-4 flex flex-wrap gap-2">
      <button type="button" class="btn" [attr.aria-pressed]="v.subscribed !== 'NotSubscribed'" (click)="desk.follow(v, show)">
        {{ v.subscribed === 'Subscribed' ? 'Subscribed' : v.subscribed === 'Pending' ? 'Awaiting approval' : 'Subscribe' }}
      </button>
      <a class="btn" [routerLink]="session.to('submit')" [queryParams]="{ c: name() }">Write a post</a>
    </div>
    @if (v.community.description) {
      <app-markdown class="mt-4 text-[0.92rem]" [source]="v.community.description" />
    }
    @if (moderators().length) {
      <h3 class="mt-5 text-sm font-semibold">Moderators</h3>
      <p class="meta [&_a]:underline [&_a]:underline-offset-2">@for (m of moderators(); track m.moderator.id) { <app-person [person]="m.moderator" />{{ $last ? '' : ', ' }} }</p>
    }
    @if (session.loggedIn()) {
      <button type="button" class="tool mt-3 -ml-2" (click)="block()">{{ v.blocked ? 'Unblock this community' : 'Block this community' }}</button>
    }
  `,
})
export class CommunityCard {
  protected readonly session = inject(Session);
  protected readonly desk = inject(Desk);
  private readonly api = inject(Api);
  readonly view = input.required<CommunityView>();
  readonly moderators = input<ModeratorView[]>([]);
  readonly changed = output<CommunityView>();
  protected readonly name = computed(() => handle(this.view().community));
  protected readonly show = (v: CommunityView) => this.changed.emit(v);

  protected async block(): Promise<void> {
    const { community, blocked } = this.view();
    const ok = await this.desk.attempt(
      () => this.api.blockCommunity(community.id, !blocked),
      blocked ? 'Community unblocked.' : 'Blocked. Its posts won’t appear in your lists.',
    );
    if (!ok) return;
    this.changed.emit({ ...this.view(), blocked: !blocked });
    this.api.forget();
    this.desk.refreshSite();
  }
}

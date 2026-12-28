import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Desk } from '../core/desk';
import { excerpt } from '../core/markdown';
import type { CommunityView, PersonView } from '../core/models';
import { Session } from '../core/session';
import { handle } from '../core/util';
import { CountPipe, PluralPipe, Seal } from './bits';

@Component({
  selector: 'app-community-row',
  imports: [RouterLink, Seal, CountPipe, PluralPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex items-start gap-3 border-b border-rule py-4 sm:gap-4' },
  template: `
    @let v = view();
    <app-seal [image]="v.community.icon" [name]="v.community.name" />
    <div class="min-w-0 flex-1">
      <a data-entry class="text-[1.1rem] leading-snug font-semibold hover:underline" [routerLink]="session.to('c', name())">{{ v.community.title }}</a>
      <p class="meta">{{ name() }} · {{ v.counts.subscribers | plural: 'subscriber' }}<span class="max-sm:hidden"> · {{ v.counts.users_active_month | count }} active this month</span></p>
      @if (about()) { <p class="mt-1 line-clamp-2 text-[0.92rem] text-pencil">{{ about() }}</p> }
    </div>
    <button type="button" class="btn shrink-0 max-sm:px-3" [attr.aria-pressed]="v.subscribed !== 'NotSubscribed'" [attr.aria-label]="'Subscribe to ' + v.community.title" (click)="desk.follow(v, show)">
      {{ v.subscribed === 'Subscribed' ? 'Joined' : v.subscribed === 'Pending' ? 'Pending' : 'Join' }}
    </button>
  `,
})
export class CommunityRow {
  protected readonly session = inject(Session);
  protected readonly desk = inject(Desk);
  readonly view = input.required<CommunityView>();
  readonly changed = output<CommunityView>();
  protected readonly name = computed(() => handle(this.view().community));
  protected readonly about = computed(() => excerpt(this.view().community.description, 160));
  protected readonly show = (v: CommunityView) => this.changed.emit(v);
}

@Component({
  selector: 'app-person-row',
  imports: [RouterLink, Seal, PluralPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex items-center gap-4 border-b border-rule py-4' },
  template: `
    @let v = view();
    <app-seal [image]="v.person.avatar" [name]="v.person.name" />
    <div class="min-w-0">
      <a data-entry class="text-[1.1rem] font-semibold hover:underline" [routerLink]="session.to('u', name())">{{ v.person.display_name || v.person.name }}</a>
      <p class="meta">{{ name() }} · {{ v.counts.post_count | plural: 'post' }} · {{ v.counts.comment_count | plural: 'comment' }}</p>
    </div>
  `,
})
export class PersonRow {
  protected readonly session = inject(Session);
  readonly view = input.required<PersonView>();
  protected readonly name = computed(() => handle(this.view().person));
}

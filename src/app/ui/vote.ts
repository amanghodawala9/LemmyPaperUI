import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import type { Counts } from '../core/models';
import { Session } from '../core/session';
import { CountPipe, PluralPipe } from './bits';
import { Icon } from './icon';

/** Up and down. Posts print both tallies (`split`); comments print the one score between the arrows. */
@Component({
  selector: 'app-vote',
  imports: [Icon, CountPipe, PluralPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-flex items-center', role: 'group', 'aria-label': 'Votes' },
  template: `
    <button type="button" class="tool justify-center tabular-nums" [attr.aria-label]="split() ? 'Upvote, ' + (counts().upvotes | plural: 'upvote') : 'Upvote'" [attr.aria-pressed]="mine() === 1" (click)="vote.emit(1)">
      <app-icon name="up" />@if (split()) {<span>{{ counts().upvotes | count }}</span>}
    </button>
    @if (!split()) {
      <span class="min-w-[1.5rem] text-center text-sm tabular-nums" [class.font-bold]="mine()" [class.text-oxblood]="mine()">{{ counts().score | count }}<span class="sr-only"> points</span></span>
    }
    @if (session.downvotes()) {
      <button type="button" class="tool justify-center tabular-nums" [attr.aria-label]="split() ? 'Downvote, ' + (counts().downvotes | plural: 'downvote') : 'Downvote'" [attr.aria-pressed]="mine() === -1" (click)="vote.emit(-1)">
        <app-icon name="down" />@if (split()) {<span>{{ counts().downvotes | count }}</span>}
      </button>
    }
  `,
})
export class Vote {
  protected readonly session = inject(Session);
  readonly counts = input.required<Counts>();
  readonly split = input(false);
  readonly mine = input<number | undefined>(0);
  readonly vote = output<number>();
}

import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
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
    @let t = session.tallies();
    <button type="button" class="tool justify-center tabular-nums" [attr.aria-label]="split() && t.upvotes ? 'Upvote, ' + (counts().upvotes | plural: 'upvote') : 'Upvote'" [attr.aria-pressed]="mine() === 1" (click)="vote.emit(1)">
      <app-icon name="up" />@if (split() && t.upvotes) {<span>{{ counts().upvotes | count }}</span>}
    </button>
    @if (split() ? t.score : t.score || t.upvotes || t.downvotes) {
      <span class="min-w-[1.5rem] text-center text-sm tabular-nums" [class.font-bold]="mine()" [class.text-oxblood]="mine()">{{ counts().score | count }}<span class="sr-only"> points</span></span>
    }
    @if (session.downvotes()) {
      <button type="button" class="tool justify-center tabular-nums" [attr.aria-label]="split() && t.downvotes ? 'Downvote, ' + (counts().downvotes | plural: 'downvote') : 'Downvote'" [attr.aria-pressed]="mine() === -1" (click)="vote.emit(-1)">
        <app-icon name="down" />@if (split() && t.downvotes) {<span>{{ counts().downvotes | count }}</span>}
      </button>
    }
    @if (t.upvote_percentage && share() !== null) { <span class="meta px-1 tabular-nums">{{ share() }}%<span class="sr-only"> upvoted</span></span> }
  `,
})
export class Vote {
  protected readonly session = inject(Session);
  readonly counts = input.required<Counts>();
  readonly split = input(false);
  readonly mine = input<number | undefined>(0);
  protected readonly share = computed(() => {
    const { upvotes, downvotes } = this.counts();
    return upvotes + downvotes ? Math.round((upvotes / (upvotes + downvotes)) * 100) : null;
  });
  readonly vote = output<number>();
}

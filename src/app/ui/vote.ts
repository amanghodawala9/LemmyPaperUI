import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { Session } from '../core/session';
import { CountPipe } from './bits';
import { Icon } from './icon';

@Component({
  selector: 'app-vote',
  imports: [Icon, CountPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-flex items-center', role: 'group', 'aria-label': 'Votes' },
  template: `
    <button type="button" class="tool justify-center" aria-label="Upvote" [attr.aria-pressed]="mine() === 1" (click)="vote.emit(1)">
      <app-icon name="up" />
    </button>
    <span class="min-w-[1.5rem] text-center text-sm tabular-nums" [class.font-bold]="mine()" [class.text-oxblood]="mine()">{{ score() | count }}<span class="sr-only"> points</span></span>
    @if (session.downvotes()) {
      <button type="button" class="tool justify-center" aria-label="Downvote" [attr.aria-pressed]="mine() === -1" (click)="vote.emit(-1)">
        <app-icon name="down" />
      </button>
    }
  `,
})
export class Vote {
  protected readonly session = inject(Session);
  readonly score = input.required<number>();
  readonly mine = input<number | undefined>(0);
  readonly vote = output<number>();
}

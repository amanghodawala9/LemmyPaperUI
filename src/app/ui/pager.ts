import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { Location } from '@angular/common';
import { inject } from '@angular/core';
import { Params, RouterLink } from '@angular/router';
import { Icon } from './icon';

/** Pages are turned, not scrolled forever; each has its own address. */
@Component({
  selector: 'app-pager',
  imports: [RouterLink, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (page() > 1 || next()) {
      <nav aria-label="Pages" class="mt-8 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
        <span>
          @if (page() > 1) {
            <button type="button" class="btn" (click)="location.back()"><app-icon name="left" />Back</button>
          }
        </span>
        <span class="press text-lg text-pencil">— {{ page() }} —</span>
        <span class="text-right">
          @if (next(); as q) {
            <a class="btn" [routerLink]="[]" [queryParams]="q" queryParamsHandling="merge">Turn the page<app-icon name="right" /></a>
          }
        </span>
      </nav>
    }
  `,
})
export class Pager {
  protected readonly location = inject(Location);
  readonly page = input.required<number>();
  readonly next = input<Params | null>(null);
}

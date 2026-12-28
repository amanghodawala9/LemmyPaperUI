import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { pageTitle } from '../core/page';
import { Session } from '../core/session';
import { Blank } from '../ui/bits';

@Component({
  imports: [RouterLink, Blank],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<app-blank title="A page is missing" text="There is nothing at this address.">
    <a class="btn mt-6" [routerLink]="session.to()">To the front page</a>
  </app-blank>`,
})
export class MissingPage {
  protected readonly session = inject(Session);
  constructor() {
    pageTitle(() => 'Missing page');
  }
}

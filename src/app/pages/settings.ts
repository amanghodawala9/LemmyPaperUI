import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { pageTitle } from '../core/page';
import { Session } from '../core/session';
import { Waiting } from '../ui/bits';
import { BlocksSettings } from './settings/blocks';
import { DataSettings } from './settings/data';
import { FeedSettings } from './settings/feeds';
import { ProfileSettings } from './settings/profile';
import { ReadingSettings } from './settings/reading';
import { SecuritySettings } from './settings/security';

const SECTIONS = [
  ['reading', 'Reading'],
  ['feeds', 'Feeds'],
  ['profile', 'Profile'],
  ['security', 'Login'],
  ['blocks', 'Blocked'],
  ['data', 'Your data'],
];

/** This browser's settings first, then the account's own, which live on the instance. */
@Component({
  imports: [RouterLink, Waiting, ReadingSettings, FeedSettings, ProfileSettings, SecuritySettings, BlocksSettings, DataSettings],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1 class="press text-4xl">Settings</h1>
    <nav class="mt-3 flex flex-wrap gap-x-4 border-b border-rule sm:gap-x-6" aria-label="Sections">
      @for (s of sections; track s[0]) {
        <a class="tab" [routerLink]="[]" [queryParams]="{ show: s[0] === 'reading' ? null : s[0] }" [attr.aria-current]="s[0] === section() ? 'true' : null">{{ s[1] }}</a>
      }
    </nav>
    @if (section() === 'reading') {
      <p class="mt-4 text-pencil italic">Kept in this browser only.</p>
      <app-reading-settings class="mt-6" />
    } @else if (session.me(); as me) {
      <p class="mt-4 text-pencil"><i>Kept with your account on {{ session.instance() }}, &#64;{{ me.local_user_view.person.name }}.</i></p>
      <!-- Each account gets a fresh form. -->
      @for (id of [me.local_user_view.person.id]; track id) {
        @switch (section()) {
          @case ('feeds') { <app-feed-settings class="mt-6" /> }
          @case ('profile') { <app-profile-settings class="mt-6" /> }
          @case ('security') { <app-security-settings class="mt-6" /> }
          @case ('blocks') { <app-blocks-settings class="mt-6" /> }
          @case ('data') { <app-data-settings class="mt-6" /> }
        }
      }
    } @else if (session.loggedIn()) {
      @if (!session.siteError()) { <app-waiting [lines]="4" /> }
    } @else {
      <p class="mt-8 text-pencil">These settings belong to an account.</p>
      <a class="btn btn-ink mt-4" [routerLink]="session.to('login')" [queryParams]="{ back: '/' + session.instance() + '/settings?show=' + section() }">Log in</a>
    }
  `,
})
export class SettingsPage {
  protected readonly session = inject(Session);
  readonly show = input<string>();
  protected readonly sections = SECTIONS;
  protected readonly section = computed(() => SECTIONS.find(([key]) => key === this.show())?.[0] ?? 'reading');
  constructor() {
    pageTitle(() => 'Settings');
  }
}

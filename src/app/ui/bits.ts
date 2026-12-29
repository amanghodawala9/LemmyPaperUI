import { ChangeDetectionStrategy, Component, Pipe, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { Community, Person } from '../core/models';
import { Session } from '../core/session';
import { ago, count, handle, hostOf, parseDate, plural, sized } from '../core/util';

@Pipe({ name: 'count' })
export class CountPipe {
  transform = count;
}
@Pipe({ name: 'plural' })
export class PluralPipe {
  transform = plural;
}

const full = new Intl.DateTimeFormat('en', { dateStyle: 'long', timeStyle: 'short' });
@Component({
  selector: 'app-when',
  host: { class: 'whitespace-nowrap' },
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<time [attr.datetime]="iso()" [title]="exact()">{{ text() }}</time>`,
})
export class When {
  readonly iso = input.required<string>();
  protected readonly text = computed(() => ago(this.iso()));
  protected readonly exact = computed(() => full.format(parseDate(this.iso())));
}

@Component({
  selector: 'app-person',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<a class="plain-link" [routerLink]="link()" [title]="'@' + person().name + '@' + home()">{{
    person().display_name || person().name }}</a>`,
})
export class PersonLink {
  private readonly session = inject(Session);
  readonly person = input.required<Person>();
  protected readonly link = computed(() => this.session.to('u', handle(this.person())));
  protected readonly home = computed(() => hostOf(this.person().actor_id));
}

@Component({
  selector: 'app-community',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<a class="plain-link" [routerLink]="link()">{{ community().name }}@if (!community().local) {<span
    class="opacity-85">&#64;{{ home() }}</span>}</a>`,
})
export class CommunityLink {
  private readonly session = inject(Session);
  readonly community = input.required<Community>();
  protected readonly link = computed(() => this.session.to('c', handle(this.community())));
  protected readonly home = computed(() => hostOf(this.community().actor_id));
}

/** A round seal: the actor's picture, or an initial in letterpress. */
@Component({
  selector: 'app-seal',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    'aria-hidden': 'true',
    class: 'press inline-grid shrink-0 place-items-center overflow-hidden rounded-full border border-edge bg-sheet',
    '[style.width.rem]': 'size()',
    '[style.height.rem]': 'size()',
    '[style.font-size.rem]': 'size() * 0.5',
  },
  template: `@if (src(); as s) {
    <img class="plate h-full w-full object-cover" [src]="s" alt="" loading="lazy" (error)="failed = true" [hidden]="failed" />
    } @else { {{ name().charAt(0).toUpperCase() }} }`,
})
export class Seal {
  private readonly session = inject(Session);
  readonly image = input<string>();
  readonly name = input.required<string>();
  readonly size = input(3);
  protected failed = false;
  protected readonly src = computed(() => (this.session.avatars() ? sized(this.image(), 128) : null));
}

/** A printer's flower between sections. */
@Component({
  selector: 'app-fleuron',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex items-center gap-4 text-pencil', 'aria-hidden': 'true' },
  template: `
    <span class="h-px flex-1 bg-rule"></span>
    <svg viewBox="0 0 64 20" width="64" height="20" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round">
      <path d="M32 10c-6-8-14-8-18-3 4 5 12 6 18 3Zm0 0c6-8 14-8 18-3-4 5-12 6-18 3ZM14 7C10 8 7 11 3 10M50 7c4 1 7 4 11 3M19 7.500c4 0 8 .8 11 2M45 7.500c-4 0-8 .8-11 2" />
      <circle cx="32" cy="14.500" r="1.500" fill="currentColor" />
    </svg>
    <span class="h-px flex-1 bg-rule"></span>
  `,
})
export class Fleuron {}

@Component({
  selector: 'app-waiting',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div role="status" class="sr-only">Loading…</div>
    @for (w of rows(); track $index) {
      <div class="space-y-3 border-b border-rule py-6" aria-hidden="true">
        <div class="stub text-xl" [style.width.%]="w"></div>
        <div class="stub" [style.width.%]="w * 0.6"></div>
      </div>
    }
  `,
})
export class Waiting {
  readonly lines = input(6);
  protected readonly rows = computed(() => Array.from({ length: this.lines() }, (_, i) => 58 + ((i * 37) % 40)));
}

/** A blank or failed page, always with a way on. */
@Component({
  selector: 'app-blank',
  imports: [Fleuron],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mx-auto max-w-md py-14 text-center" [attr.role]="retry() ? 'alert' : null">
      <h2 class="press text-3xl">{{ title() }}</h2>
      <p class="mt-3 text-pencil">{{ text() }}</p>
      @if (retry()) {
        <button type="button" class="btn mt-6" (click)="again.emit()">Try again</button>
      }
      <ng-content />
      <app-fleuron class="mt-8" />
    </div>
  `,
})
export class Blank {
  readonly title = input.required<string>();
  readonly text = input('');
  readonly retry = input(false);
  readonly again = output<void>();
}

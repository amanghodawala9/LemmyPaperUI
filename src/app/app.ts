import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterRenderEffect, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet, Scroll } from '@angular/router';
import { filter } from 'rxjs';
import { Desk } from './core/desk';
import { PrefsStore } from './core/prefs';
import { Session } from './core/session';
import { Trail } from './core/trail';
import { Icon } from './ui/icon';
import { PaperPicker } from './ui/paper-picker';
import { TypePicker } from './ui/type-picker';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, Icon, PaperPicker, TypePicker],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown)': 'shortcut($event)', class: 'flex min-h-dvh flex-col' },
  template: `
    <button type="button" class="btn btn-ink fixed top-2 left-2 z-50 -translate-y-24 focus:translate-y-0" (click)="toMain()">Skip to the page</button>

    <header class="mx-auto w-full max-w-5xl px-4 pt-3 sm:px-8">
      <nav class="flex items-center justify-between gap-x-3 border-b border-rule" aria-label="Main">
        <a class="press inline-flex min-h-11 min-w-0 items-center gap-1.5 text-[1.05rem] sm:gap-2 sm:text-xl" [routerLink]="session.to()">
          <app-icon name="page" /><span class="truncate" [class.sr-only]="atHome()">{{ name() }}</span>
        </a>
        <div class="-mr-2 flex shrink-0 items-center">
          <div class="dock">
            @for (l of links(); track l.label) {
              <a class="tool aria-[current]:text-ink aria-[current]:underline aria-[current]:decoration-2 aria-[current]:underline-offset-6" [routerLink]="l.to" routerLinkActive ariaCurrentWhenActive="page">
                <app-icon [name]="l.icon" /><span class="max-w-full truncate md:max-w-28 lg:max-w-48">{{ l.label }}</span>@if (l.badge) {<b class="text-oxblood">{{ l.badge }}<span class="sr-only"> unread</span></b>}
              </a>
            }
          </div>
          <button type="button" class="tool" popovertarget="style">
            <app-icon name="palette" /><span class="max-md:sr-only">Style</span>
          </button>
        </div>
      </nav>
      <div id="style" popover class="card fixed inset-auto top-16 right-4 max-h-[calc(100dvh-5rem)] w-[min(24rem,calc(100vw-2rem))] overflow-y-auto text-ink" role="group" aria-label="Style">
        <div class="flex items-center gap-5 border-b border-rule">
          <button type="button" class="tab" [attr.aria-current]="styling() === 'paper' || null" (click)="styling.set('paper')">Paper</button>
          <button type="button" class="tab" [attr.aria-current]="styling() === 'type' || null" (click)="styling.set('type')">Typeface</button>
          <button type="button" class="tool -mr-2 ml-auto justify-center" aria-label="Close" popovertarget="style" popovertargetaction="hide"><app-icon name="close" /></button>
        </div>
        @if (styling() === 'paper') { <app-paper-picker group="header-theme" /> } @else { <app-type-picker group="header-font" /> }
      </div>
    </header>

    <main #main id="main" tabindex="-1" class="mx-auto w-full max-w-5xl flex-1 px-4 pt-6 pb-16 outline-none sm:px-8 sm:pt-8">
      @if (session.siteError(); as e) {
        <p class="mb-6 border-y border-oxblood py-3 text-oxblood" role="alert">
          {{ e }} <button type="button" class="link" (click)="desk.refreshSite()">Try again</button>
        </p>
      }
      <router-outlet />
    </main>

    <footer class="mx-auto w-full max-w-5xl px-4 pb-8 max-md:pb-[calc(var(--dock)+1.5rem)] sm:px-8">
      <p class="meta border-t border-rule pt-3 text-center italic">
        Reading {{ session.instance() }}@if (session.site(); as s) {, Lemmy {{ s.version }}}.
      </p>
    </footer>

    <div class="pointer-events-none fixed inset-x-0 bottom-5 z-40 flex justify-center px-4 max-md:bottom-[calc(var(--dock)+1rem)]" role="status" aria-live="polite">
      @if (desk.slip(); as s) {
        <p class="card pointer-events-auto flex max-w-md items-center gap-3 py-2" [class.border-oxblood]="s.bad" (pointerenter)="desk.hold()" (pointerleave)="desk.release()" (focusin)="desk.hold()" (focusout)="desk.release()">
          <span>{{ s.text }}</span>
          @if (s.undo) { <button type="button" class="tool font-semibold text-ink underline underline-offset-4" (click)="desk.undo()">Undo</button> }
          <button type="button" class="tool -mr-3 justify-center" aria-label="Dismiss" (click)="desk.slip.set(null)"><app-icon name="close" /></button>
        </p>
      }
    </div>

    <dialog #dialog class="card m-auto w-[min(28rem,calc(100vw-2rem))] text-ink" aria-labelledby="ask" (close)="desk.answer(null)">
      @if (desk.question(); as q) {
        <form (submit)="$event.preventDefault(); reply()">
          <h2 id="ask" class="press border-b border-oxblood pb-2 text-2xl">{{ q.title }}</h2>
          @if (q.text) { <p class="mt-3 text-pencil">{{ q.text }}</p> }
          @if (q.field) {
            <label for="note" class="mt-4 block">{{ q.field }}</label>
            <textarea #note id="note" class="field mt-1" rows="3" maxlength="1000" [required]="!q.optional"></textarea>
          }
          @if (q.choices; as c) {
            <label for="choice" class="mt-4 block">{{ c.label }}</label>
            <select #choice id="choice" class="field mt-1">
              @for (o of c.options; track o[0]) { <option [value]="o[0]">{{ o[1] }}</option> }
            </select>
          }
          <div class="mt-5 flex justify-end gap-3">
            <button type="button" class="btn" (click)="desk.answer(null)">Cancel</button>
            <button class="btn btn-ink">{{ q.confirm }}</button>
          </div>
        </form>
      }
    </dialog>
  `,
})
export class App {
  protected readonly session = inject(Session);
  protected readonly desk = inject(Desk);
  private readonly prefs = inject(PrefsStore);
  private readonly router = inject(Router);
  private readonly trail = inject(Trail);
  private readonly main = viewChild.required<ElementRef<HTMLElement>>('main');
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  protected readonly note = viewChild<ElementRef<HTMLTextAreaElement>>('note');

  private readonly choice = viewChild<ElementRef<HTMLSelectElement>>('choice');

  protected readonly name = computed(() => this.session.config().title || this.session.site()?.site_view.site.name || this.session.instance());
  protected readonly atHome = signal(false);
  protected readonly styling = signal<'paper' | 'type'>('paper');
  protected readonly links = computed(() => {
    const s = this.session;
    const me = s.me()?.local_user_view.person;
    return [
      { label: 'Communities', icon: 'people' as const, to: s.to('communities'), badge: 0 },
      { label: 'Search', icon: 'search' as const, to: s.to('search'), badge: 0 },
      ...(s.loggedIn() ? [{ label: 'Inbox', icon: 'envelope' as const, to: s.to('inbox'), badge: s.unreadTotal() + s.reports() }] : []),
      { label: 'Settings', icon: 'gear' as const, to: s.to('settings'), badge: 0 },
      ...(me
        ? [{ label: me.display_name || me.name, icon: 'person' as const, to: s.to('u', me.name), badge: 0 }]
        : [
            { label: 'Log in', icon: 'person' as const, to: s.to('login'), badge: 0 },
            { label: 'Sign up', icon: 'pen' as const, to: s.to('signup'), badge: 0 },
          ]),
    ];
  });

  constructor() {
    effect(() => {
      this.session.instance();
      this.session.token();
      untracked(() => {
        // Report counts depend on what the site details say the reader moderates.
        this.desk.refreshSite().then(() => this.desk.refreshUnread());
      });
    });
    const timer = setInterval(() => document.visibilityState === 'visible' && this.desk.refreshUnread(), 120_000);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));

    afterRenderEffect(() => {
      const dialog = this.dialog().nativeElement;
      if (this.desk.question()) {
        if (!dialog.open) dialog.showModal();
      } else if (dialog.open) dialog.close();
    });

    let path = '';
    this.router.events.pipe(filter((e) => e instanceof Scroll), takeUntilDestroyed()).subscribe((e) => {
      const next = this.router.url.split('?')[0];
      if (path && next !== path) this.toMain();
      path = next;
      this.atHome.set(next === `/${this.session.instance()}`);
      const spot = e.routerEvent instanceof NavigationEnd && this.trail.returning ? this.trail.spot(this.router.url) : undefined;
      if (e.anchor) this.until(() => document.getElementById(e.anchor!), (el) => el.scrollIntoView());
      else if (spot) this.trail.place(spot); // Back to a list: the same post at the same height.
      else if (e.position) {
        const [, y] = e.position;
        this.until(() => document.documentElement.scrollHeight >= y + innerHeight, () => scrollTo(0, y));
      } else scrollTo(0, 0);
    });
  }
  /** Waits for late content to be laid out, unless the reader moves first. */
  private until<T>(ready: () => T, act: (value: NonNullable<T>) => void): void {
    const stop = new AbortController();
    for (const type of ['wheel', 'touchstart', 'keydown']) addEventListener(type, () => stop.abort(), { signal: stop.signal, passive: true });
    const end = Date.now() + 4000;
    const look = () => {
      if (stop.signal.aborted) return;
      const value = ready();
      if (value) act(value);
      if (value || Date.now() > end) stop.abort();
      else requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  }
  protected reply(): void {
    this.desk.chosen = this.choice()?.nativeElement.value ?? '';
    this.desk.answer(this.note()?.nativeElement.value ?? '');
  }
  protected toMain(): void {
    this.main().nativeElement.focus({ preventScroll: true });
  }
  protected shortcut(event: KeyboardEvent): void {
    if (!this.prefs.value().shortcuts || event.ctrlKey || event.metaKey || event.altKey || this.desk.question()) return;
    if ((event.target as Element).closest?.('input, textarea, select, [contenteditable]')) return;
    if (event.key === '/') {
      event.preventDefault();
      this.router.navigate(this.session.to('search')).then(() => this.until(() => document.getElementById('q'), (el) => el.focus()));
    } else if (event.key === 'b' && /^\/[^/]+\/post\/\d+(?:[?#]|$)/.test(this.router.url)) {
      this.trail.back();
    } else if (event.key === 'j' || event.key === 'k') {
      this.step('[data-entry]', event.key === 'j');
    } else if (event.key === 'J' || event.key === 'K') {
      // Shift: from one top-level comment to the next, past all the replies.
      this.step('[data-entry="top"]', event.key === 'J');
    }
  }
  /** Moves the keyboard to the next or previous entry: a post, a community, a person or a comment. */
  private step(selector: string, down: boolean): void {
    const entries = [...document.querySelectorAll<HTMLElement>(selector)];
    const active = document.activeElement as HTMLElement | null;
    const at = active ? entries.findIndex((e) => e === active || e.contains(active)) : -1;
    let next: HTMLElement | undefined;
    if (at >= 0) next = entries[at + (down ? 1 : -1)];
    else if (active && active !== document.body && active !== this.main().nativeElement) {
      // Somewhere between entries, such as a reply's button: go on from there.
      const after = (e: HTMLElement) => !!(active.compareDocumentPosition(e) & Node.DOCUMENT_POSITION_FOLLOWING);
      next = down ? entries.find(after) : [...entries].reverse().find((e) => !after(e) && !e.contains(active));
    } else next = entries[0];
    if (!next) return;
    next.focus({ preventScroll: true });
    // A long comment is read from its top; a short entry sits in the middle of the screen.
    next.scrollIntoView({ block: next.offsetHeight > innerHeight / 2 ? 'start' : 'center' });
  }
}

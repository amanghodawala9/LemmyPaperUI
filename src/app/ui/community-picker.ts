import { ChangeDetectionStrategy, Component, ElementRef, Injector, afterNextRender, computed, inject, input, linkedSignal, model, output, resource, signal, viewChild } from '@angular/core';
import { Api, messageOf } from '../core/api';
import type { Community } from '../core/models';
import { Session } from '../core/session';
import { communityFrom, handle } from '../core/util';
import { PluralPipe, Seal } from './bits';
import { MarkdownView } from './markdown-view';

/** Finds a community by name, then shows the chosen one as a small card. */
@Component({
  selector: 'app-community-picker',
  imports: [Seal, PluralPipe, MarkdownView],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @if (value(); as chosen) {
      <p id="community-label">Community</p>
      <div class="mt-1 border border-edge bg-sheet px-3 py-2" role="group" aria-labelledby="community-label">
        <div class="flex items-center gap-3">
          @let c = found.hasValue() ? found.value().community_view : null;
          <app-seal [image]="c?.community?.icon" [name]="c?.community?.name ?? chosen" [size]="2.4" />
          <p class="min-w-0 flex-1 leading-snug">
            <span class="font-semibold">{{ c?.community?.title ?? chosen }}</span>
            <span class="meta block">!{{ chosen }}@if (c) { · {{ c.counts.subscribers | plural: 'subscriber' }} }</span>
          </p>
          <button type="button" class="tool" (click)="change()">Change</button>
        </div>
        @if (found.error(); as e) {
          <p class="mt-1 text-sm text-oxblood" role="alert">{{ message(e) }} <button type="button" class="link" (click)="found.reload()">Try again</button></p>
        }
        @if (closed()) { <p class="mt-1 text-sm text-oxblood" role="status">Only moderators can post in this community.</p> }
        @if (c?.community?.description; as notes) {
          <details class="mt-1 border-t border-rule pt-1">
            <summary class="meta py-1">Read its rules before you post</summary>
            <app-markdown class="max-h-72 overflow-y-auto py-2 text-[0.92rem]" [source]="notes" />
          </details>
        }
      </div>
    } @else {
      <label for="community">Community</label>
      <div class="relative">
        <input #box id="community" class="field mt-1" role="combobox" aria-autocomplete="list" aria-controls="community-list" autocomplete="off" autocapitalize="none" spellcheck="false"
          placeholder="Search by name, or paste a link" [value]="query()" [attr.aria-expanded]="open()" [attr.aria-activedescendant]="open() && options()[active()] ? 'community-' + active() : null"
          [attr.aria-invalid]="!!problem()" aria-describedby="community-problem"
          (input)="query.set(box.value); open.set(true)" (focus)="open.set(true)" (click)="open.set(true)" (blur)="leave()" (keydown)="key($event)" />
        @if (open() && (options().length || note())) {
          <!-- Keeping the press from moving focus leaves the list open while it is used. -->
          <div class="absolute inset-x-0 top-full z-20 mt-1 max-h-80 overflow-y-auto border border-ink bg-sheet" (mousedown)="$event.preventDefault()">
            <ul id="community-list" role="listbox" aria-label="Communities">
              @for (o of options(); track o.name) {
                <li [id]="'community-' + $index" role="option" [attr.aria-selected]="$index === active()" class="flex min-h-12 cursor-pointer items-center gap-3 px-3 py-1.5 aria-selected:bg-ink aria-selected:text-paper"
                  (mousemove)="active.set($index)" (click)="choose(o.name)">
                  <app-seal class="text-ink" [image]="o.community.icon" [name]="o.community.name" [size]="1.9" />
                  <span class="min-w-0 flex-1 leading-snug">{{ o.community.title }}<span class="block text-sm opacity-80">!{{ o.name }}</span></span>
                  @if (o.mine) { <span class="text-sm italic opacity-80">Subscribed</span> }
                </li>
              }
            </ul>
            @if (note(); as n) { <p class="meta px-3 py-2 italic" role="status">{{ n }}</p> }
          </div>
        }
      </div>
    }
    <p id="community-problem" class="mt-1 text-sm text-oxblood">{{ problem() }}</p>
  `,
})
export class CommunityPicker {
  private readonly api = inject(Api);
  private readonly session = inject(Session);
  private readonly injector = inject(Injector);
  private readonly box = viewChild<ElementRef<HTMLInputElement>>('box');
  /** The community's handle, or '' until one is chosen. */
  readonly value = model('');
  readonly problem = input<string>();
  /** The reader chose from the list, so the form can move them on. */
  readonly picked = output<void>();

  protected readonly message = messageOf;
  protected readonly query = signal('');
  protected readonly open = signal(false);
  protected readonly active = linkedSignal({ source: this.query, computation: () => 0 });

  readonly found = resource({
    params: () => (this.value() ? { name: this.value(), host: this.session.instance() } : undefined),
    loader: ({ params, abortSignal }) => this.api.community(params.name, abortSignal),
  });
  protected readonly closed = computed(() => {
    if (!this.found.hasValue()) return false;
    const { community_view, moderators } = this.found.value();
    return community_view.community.posting_restricted_to_mods && !moderators.some((m) => m.moderator.id === this.session.myId());
  });

  private readonly words = computed(() => this.query().trim().replace(/^!/, ''));
  private readonly matches = resource({
    params: () => (this.words().length > 1 ? { q: communityFrom(this.words(), this.session.instance())?.split('@')[0] ?? this.words(), host: this.session.instance() } : undefined),
    loader: async ({ params, abortSignal }) => {
      await new Promise((r) => setTimeout(r, 250)); // Let the typing pause first.
      abortSignal.throwIfAborted();
      return (await this.api.search({ q: params.q, type_: 'Communities', sort: 'TopAll', limit: 12 }, abortSignal)).communities;
    },
  });
  /** The reader's own communities first, then whatever the instance knows. */
  protected readonly options = computed(() => {
    const exact = communityFrom(this.words(), this.session.instance());
    const words = (exact ?? this.words()).toLowerCase();
    const option = (community: Community, mine: boolean) => ({ name: handle(community), community, mine });
    const mine = (this.session.me()?.follows ?? [])
      .map((f) => option(f.community, true))
      .filter((o) => !words || o.name.toLowerCase().includes(words) || o.community.title.toLowerCase().includes(words));
    const have = new Set(mine.map((o) => o.name));
    const others = (this.matches.hasValue() ? this.matches.value() : []).map((v) => option(v.community, false)).filter((o) => !have.has(o.name));
    const all = [...mine, ...others];
    // A full address names one community, so it leads.
    return exact ? all.sort((a, b) => +(b.name.toLowerCase() === words) - +(a.name.toLowerCase() === words)) : all;
  });
  protected readonly note = computed(() => {
    if (this.matches.isLoading()) return 'Searching…';
    if (this.matches.error()) return messageOf(this.matches.error());
    if (this.options().length) return '';
    if (communityFrom(this.words(), this.session.instance())) return 'Press Enter to use this address.';
    return this.words().length > 1 ? 'No community goes by that name here.' : 'Type a few letters to search.';
  });

  protected choose(name: string): void {
    this.take(name);
    this.picked.emit();
  }
  private take(name: string): void {
    this.open.set(false);
    this.query.set('');
    this.value.set(name);
  }
  protected change(): void {
    this.value.set('');
    afterNextRender(() => this.box()?.nativeElement.focus(), { injector: this.injector });
  }
  /** Someone who typed a whole address and moved on has made their choice. */
  protected leave(): void {
    this.open.set(false);
    const exact = this.typed();
    if (exact) this.take(exact);
  }
  private typed(): string | undefined {
    const words = this.words().toLowerCase();
    if (!words) return undefined;
    return this.options().find((o) => o.name.toLowerCase() === words)?.name ?? communityFrom(this.words(), this.session.instance()) ?? undefined;
  }
  protected key(event: KeyboardEvent): void {
    if (event.isComposing || event.ctrlKey || event.metaKey) return;
    const last = this.options().length - 1;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (this.open()) this.active.update((i) => Math.max(0, Math.min(last, i + (event.key === 'ArrowDown' ? 1 : -1))));
      this.open.set(true);
      afterNextRender(() => document.getElementById(`community-${this.active()}`)?.scrollIntoView({ block: 'nearest' }), { injector: this.injector });
    } else if (event.key === 'Enter') {
      event.preventDefault(); // Never publishes from here.
      const address = communityFrom(this.words(), this.session.instance());
      const name = (this.active() === 0 && address) || (this.open() && this.options()[this.active()]?.name);
      if (name) this.choose(name);
    } else if (event.key === 'Escape') this.open.set(false);
  }
}

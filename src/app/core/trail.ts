import { Location } from '@angular/common';
import { Injectable, WritableSignal, computed, inject, signal } from '@angular/core';
import { NavigationEnd, NavigationStart, Router } from '@angular/router';
import { Session } from './session';

/** Where the reader was in a list of posts when they left it. */
export interface Spot {
  /** How far down the page was scrolled. */
  y: number;
  /** The post nearest the top of the screen, and how far below the top of the screen it sat. */
  post?: number;
  offset?: number;
  /** The post the reader opened, so the keyboard lands on it again. */
  opened?: number;
}
/** One page in the browser's history, as this app made it. */
interface Entry {
  /** The list of posts this page leads back to. */
  feed?: string;
  /** How many history steps back that list is: 0 on the list itself. */
  steps?: number;
  /** Whether the step behind this one is a page of this app. */
  behind: boolean;
}
interface Stored {
  last?: string;
  spots: [string, Spot][];
}

const KEY = 'paper.trail';
/** Lists remembered per tab; the oldest is let go first. */
const KEEP = 12;
/** How long to wait for a list's posts to arrive, and how long to hold the spot while pictures load. */
const WAIT = 5000;
const HOLD = 1500;

const pathOf = (url: string) => url.split(/[?#]/)[0].split('/').filter(Boolean);

/** Whether an address is a list of posts: an instance's front page, or a community's page. */
export function isFeed(url: string): boolean {
  const path = pathOf(url);
  return path.length === 1 || (path.length === 3 && path[1] === 'c');
}
/** The community a list belongs to, or undefined for the front page. */
export const feedCommunity = (url: string): string | undefined => {
  const path = pathOf(url);
  return path[1] === 'c' ? decodeURIComponent(path[2]) : undefined;
};

/** Notes where the reader is in the list on screen. */
export function measure(root: ParentNode = document): Spot {
  const y = Math.round(scrollY);
  const active = document.activeElement?.closest<HTMLElement>('[data-spot]');
  const opened = active ? Number(active.dataset['spot']) : undefined;
  if (y < 1) return { y: 0, opened };
  for (const el of root.querySelectorAll<HTMLElement>('[data-spot]')) {
    const box = el.getBoundingClientRect();
    if (box.bottom > 0) return { y, post: Number(el.dataset['spot']), offset: Math.round(box.top), opened };
  }
  return { y, opened };
}
/**
 * Where to scroll to put the reader back, or undefined while the list is still arriving.
 * The post that was at the top of the screen is put back in the same place, so pictures and
 * notices that load above it don't throw the reader off. If that post has left the list, the
 * page goes back to the same distance down.
 */
export function where(spot: Spot, root: ParentNode = document): number | undefined {
  if (spot.post !== undefined) {
    const el = root.querySelector<HTMLElement>(`[data-spot="${spot.post}"]`);
    if (el) return Math.max(0, Math.round(el.getBoundingClientRect().top + scrollY - (spot.offset ?? 0)));
    if (!root.querySelector('[data-spot]')) return undefined;
  }
  return document.documentElement.scrollHeight >= spot.y + innerHeight ? spot.y : undefined;
}

/**
 * Follows the reader from list to post and back: which list each page leads back to, and where in
 * each list they were, so that coming back lands on the same line.
 */
@Injectable({ providedIn: 'root' })
export class Trail {
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly session = inject(Session);

  /** What is known about each history entry, by the navigation that last showed it. */
  private readonly entries = new Map<number, Entry>();
  private readonly spots: Map<string, Spot>;
  private readonly last: WritableSignal<string | undefined>;
  private readonly here = signal<Entry>({ behind: false });
  private start?: NavigationStart;
  private started = false;
  private marked = false;
  private coming = false;

  /** True while the reader is on the way back to a list they left, so it opens as they left it. */
  get returning(): boolean {
    return this.coming;
  }
  /** Whether the page behind this one in the browser's history is a page of this app. */
  readonly behind = computed(() => this.here().behind);
  /** The list the page on screen leads back to: where the reader came from, or else the front page. */
  readonly target = computed(() => {
    const instance = `/${this.session.instance()}`;
    const ours = (url?: string) => (url && (url === instance || url.startsWith(`${instance}/`) || url.startsWith(`${instance}?`)) ? url : undefined);
    return ours(this.here().feed) ?? ours(this.last()) ?? instance;
  });

  constructor() {
    const stored = readStored();
    this.spots = new Map(stored.spots);
    this.last = signal(stored.last);
    this.router.events.subscribe((e) => {
      if (e instanceof NavigationStart) this.leave(e);
      else if (e instanceof NavigationEnd) this.arrive(e);
    });
  }

  /** Goes back to the list the reader came from, as they left it. */
  back(): void {
    const { feed, steps } = this.here();
    if (feed && steps) {
      // Going back through the history keeps it tidy: Back in the browser then leaves the list, as expected.
      this.location.historyGo(-steps);
      return;
    }
    this.marked = true;
    this.router.navigateByUrl(this.target());
  }
  /** Where the reader was in a list, if they have been there. */
  spot(url: string): Spot | undefined {
    return this.spots.get(url);
  }
  /** Scrolls a list back to where the reader left it, and holds it there while posts and pictures arrive. */
  place(spot: Spot): void {
    const stop = new AbortController();
    // The reader moving first always wins.
    for (const type of ['wheel', 'touchstart', 'keydown', 'pointerdown']) addEventListener(type, () => stop.abort(), { signal: stop.signal, passive: true });
    const begun = performance.now();
    let found = 0;
    const look = () => {
      if (stop.signal.aborted) return;
      const y = where(spot);
      if (y !== undefined) {
        if (Math.abs(scrollY - y) > 1) scrollTo(0, y);
        if (!found) {
          found = performance.now();
          if (spot.opened !== undefined) document.querySelector<HTMLElement>(`[data-spot="${spot.opened}"] [data-entry]`)?.focus({ preventScroll: true });
        }
      }
      const now = performance.now();
      if ((found && now - found > HOLD) || now - begun > WAIT) stop.abort();
      else requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  }

  private leave(e: NavigationStart): void {
    const url = this.router.url;
    if (this.started && isFeed(url)) this.keep(url, measure());
    this.start = e;
    this.coming = this.marked || (e.navigationTrigger === 'popstate' && isFeed(e.url));
    this.marked = false;
  }
  private arrive(e: NavigationEnd): void {
    const start = this.start;
    const here = this.here();
    let entry: Entry;
    if (start?.navigationTrigger === 'popstate') {
      // Back or forward in the browser: the entry is as it was, if this tab made it.
      entry = (start.restoredState && this.entries.get(start.restoredState.navigationId)) || { behind: false };
    } else if (this.router.currentNavigation()?.extras.replaceUrl) {
      entry = { ...here };
    } else {
      entry = { behind: this.started, feed: here.feed, steps: here.feed && here.steps !== undefined ? here.steps + 1 : undefined };
    }
    const url = e.urlAfterRedirects;
    if (isFeed(url)) {
      entry = { ...entry, feed: url, steps: 0 };
      this.last.set(url);
      this.save();
    }
    // The router writes this navigation's id into the history entry, so a later Back finds it by that id.
    this.entries.set(e.id, entry);
    this.here.set(entry);
    this.started = true;
  }
  private keep(url: string, spot: Spot): void {
    this.spots.delete(url);
    this.spots.set(url, spot);
    if (this.spots.size > KEEP) this.spots.delete(this.spots.keys().next().value!);
    this.save();
  }
  private save(): void {
    try {
      sessionStorage.setItem(KEY, JSON.stringify({ last: this.last(), spots: [...this.spots] } satisfies Stored));
    } catch {
      // Private windows may refuse; the trail then lasts only as long as the page.
    }
  }
}

function readStored(): Stored {
  try {
    const stored = JSON.parse(sessionStorage.getItem(KEY) ?? '{}') as Partial<Stored>;
    return { last: typeof stored.last === 'string' ? stored.last : undefined, spots: Array.isArray(stored.spots) ? stored.spots : [] };
  } catch {
    return { spots: [] };
  }
}

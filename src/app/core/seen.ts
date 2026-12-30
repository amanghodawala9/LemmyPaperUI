import { Injectable, inject, signal } from '@angular/core';
import type { PostView } from './models';
import { readJson, writeJson } from './prefs';
import { Session } from './session';
import { parseDate } from './util';

/** When a thread was last opened here, and how many comments it had then. */
export interface Visit {
  at: string;
  n: number;
}
type Visits = Record<string, Visit>;

const KEY = 'paper.seen';
/** Enough for months of reading; the oldest visits are let go first. */
export const KEEP = 1000;

/** Drops the oldest visits once there are more than `keep`. */
export function trim(visits: Visits, keep = KEEP): Visits {
  const entries = Object.entries(visits);
  if (entries.length <= keep) return visits;
  entries.sort(([, a], [, b]) => b.at.localeCompare(a.at));
  return Object.fromEntries(entries.slice(0, keep));
}

/** Comments written since the last visit, or 0 when the thread has not been opened before. */
export function newSince(view: PostView, visit: Visit | undefined, member: boolean): number {
  const total = view.counts.comments;
  if (visit) return Math.max(0, total - visit.n);
  // No visit on this device: the instance's own count holds once the post has been read.
  const unread = view.unread_comments ?? 0;
  return member && unread > 0 && (view.read || unread < total) ? Math.min(unread, total) : 0;
}

/** Whether a comment arrived after the reader's last visit. */
export function isNewer(published: string, since: string | undefined): boolean {
  return !!since && parseDate(published).getTime() > Date.parse(since);
}

/** Remembers, in this browser, when each thread was last read, so new comments can be pointed out. */
@Injectable({ providedIn: 'root' })
export class Seen {
  private readonly session = inject(Session);
  private readonly visits = signal(readJson<Visits>(KEY, {}));

  private key(id: number): string {
    return `${this.session.instance()}/${id}`;
  }
  get(id: number): Visit | undefined {
    return this.visits()[this.key(id)];
  }
  /** How many comments are new on a post in a list. */
  fresh(view: PostView): number {
    return newSince(view, this.get(view.post.id), this.session.loggedIn());
  }
  /** Notes a visit now, with the thread's comment count. */
  mark(id: number, comments: number): void {
    this.visits.update((all) =>
      trim({ ...all, [this.key(id)]: { at: new Date().toISOString(), n: comments } }),
    );
    writeJson(KEY, this.visits());
  }
  /** Counts the reader's own new comment as already seen, without moving the time of the visit. */
  addOwn(id: number): void {
    const visit = this.get(id);
    if (!visit) return;
    this.visits.update((all) => ({ ...all, [this.key(id)]: { ...visit, n: visit.n + 1 } }));
    writeJson(KEY, this.visits());
  }
}

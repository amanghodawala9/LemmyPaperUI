import { Injectable, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Api, messageOf } from './api';
import type { CommentView, CommunityView, Person, PostView, UserSettings } from './models';
import { Session } from './session';
import { currentSettings, voteSettings } from './settings';
import { handle, withVote } from './util';

export interface Slip {
  text: string;
  bad: boolean;
  /** Takes back the action the slip reports. */
  undo?: () => unknown;
}

export interface Question {
  title: string;
  text?: string;
  /** When set, the dialog asks for text under this label. */
  field?: string;
  /** The text may be left empty. */
  optional?: boolean;
  /** Offered in a list; the choice is left in `Desk.chosen`. */
  choices?: { label: string; options: [string, string][] };
  confirm: string;
}

/** Things the reader does: voting, saving, reporting, and the slips of paper that answer back. */
@Injectable({ providedIn: 'root' })
export class Desk {
  private readonly api = inject(Api);
  private readonly session = inject(Session);
  private readonly router = inject(Router);

  readonly slip = signal<Slip | null>(null);
  readonly question = signal<Question | null>(null);
  private answerWith: ((value: string | null) => void) | null = null;
  private timer = 0;
  /** What was picked from the last question's choices. */
  chosen = '';
  private saving: Promise<unknown> = Promise.resolve();

  /** Shows a slip. With `undo`, it carries an Undo button and stays up a little longer. */
  say(text: string, bad = false, undo?: () => unknown): void {
    this.slip.set({ text, bad, undo });
    this.release();
  }
  /** Takes back what the slip reported. */
  undo(): void {
    const undo = this.slip()?.undo;
    clearTimeout(this.timer);
    this.slip.set(null);
    undo?.();
  }
  /** Keeps the slip up while the pointer or keyboard is on it. */
  hold(): void {
    clearTimeout(this.timer);
  }
  release(): void {
    clearTimeout(this.timer);
    const slip = this.slip();
    if (slip) this.timer = window.setTimeout(() => this.slip.set(null), slip.bad ? 9000 : slip.undo ? 8000 : 5000);
  }
  /** Resolves with the typed text ('' if none was asked for), or null when dismissed. */
  ask(question: Question): Promise<string | null> {
    this.answerWith?.(null);
    this.question.set(question);
    return new Promise((resolve) => (this.answerWith = resolve));
  }
  answer(value: string | null): void {
    this.question.set(null);
    this.answerWith?.(value);
    this.answerWith = null;
  }
  async member(): Promise<boolean> {
    if (this.session.loggedIn()) return true;
    const yes = await this.ask({
      title: 'A library card, please',
      text: `Log in to your ${this.session.instance()} account to vote, save and reply.`,
      confirm: 'Log in',
    });
    if (yes !== null) this.router.navigate(this.session.to('login'), { queryParams: { back: this.router.url } });
    return false;
  }
  /** Runs a request and reports failure on a slip. */
  async attempt<T>(work: () => Promise<T>, done?: string): Promise<T | null> {
    try {
      const result = await work();
      if (done) this.say(done);
      return result;
    } catch (e) {
      this.say(messageOf(e), true);
      return null;
    }
  }

  async votePost(view: PostView, score: number, show: (v: PostView) => void): Promise<void> {
    if (!(await this.member())) return;
    const next = view.my_vote === score ? 0 : score;
    show(withVote(view, next));
    show((await this.attempt(() => this.api.votePost(view.post.id, next))) ?? view);
  }
  async voteComment(view: CommentView, score: number, show: (v: CommentView) => void): Promise<void> {
    if (!(await this.member())) return;
    const next = view.my_vote === score ? 0 : score;
    show(withVote(view, next));
    show((await this.attempt(() => this.api.voteComment(view.comment.id, next))) ?? view);
  }
  async savePost(view: PostView, show: (v: PostView) => void): Promise<void> {
    if (!(await this.member())) return;
    show({ ...view, saved: !view.saved });
    show((await this.attempt(() => this.api.savePost(view.post.id, !view.saved))) ?? view);
  }
  async saveComment(view: CommentView, show: (v: CommentView) => void): Promise<void> {
    if (!(await this.member())) return;
    show({ ...view, saved: !view.saved });
    show((await this.attempt(() => this.api.saveComment(view.comment.id, !view.saved))) ?? view);
  }
  async hidePost(view: PostView, show: (v: PostView) => void): Promise<void> {
    if (!(await this.member())) return;
    const hidden = !view.hidden;
    if (await this.attempt(() => this.api.hidePost(view.post.id, hidden))) {
      const next = { ...view, hidden };
      show(next);
      this.say(hidden ? 'Hidden from your lists.' : 'Back in your lists.', false, () => this.hidePost(next, show));
    }
  }
  async readPost(view: PostView, show: (v: PostView) => void): Promise<void> {
    if (!(await this.member())) return;
    const read = !view.read;
    if (await this.attempt(() => this.api.readPost(view.post.id, read))) {
      const next = { ...view, read };
      show(next);
      this.say(read ? 'Marked as read.' : 'Marked as unread.', false, () => this.readPost(next, show));
    }
  }
  /** Resolves true once the person is blocked. */
  async blockPerson(person: Person): Promise<boolean> {
    if (!(await this.member())) return false;
    const yes = await this.ask({
      title: `Block @${handle(person)}?`,
      text: 'You won’t see what they write. You can undo this in Settings.',
      confirm: 'Block',
    });
    if (yes === null || !(await this.attempt(() => this.api.blockPerson(person.id, true)))) return false;
    this.say(`Blocked @${handle(person)}.`, false, () => this.unblockPerson(person));
    this.api.forget();
    await this.refreshSite();
    return true;
  }
  async unblockPerson(person: Person): Promise<void> {
    if (!(await this.attempt(() => this.api.blockPerson(person.id, false), `Unblocked @${handle(person)}.`))) return;
    this.api.forget();
    await this.refreshSite();
  }
  /** Saves account settings, in the order they were changed. The page shows them at once. */
  saveSettings(patch: UserSettings, done?: string): Promise<boolean> {
    const me = this.session.me();
    const host = this.session.instance();
    if (!me) return Promise.resolve(false);
    const before = currentSettings(me, patch);
    this.session.patchSettings(patch);
    const work = this.saving.then(async () => {
      if (host !== this.session.instance()) return false;
      const votes = voteSettings(this.session.me()?.local_user_view.local_user_vote_display_mode);
      const ok = await this.attempt(() => this.api.saveSettings({ ...votes, ...patch }), done);
      if (!ok && host === this.session.instance()) this.session.patchSettings(before);
      this.api.forget();
      return !!ok;
    });
    this.saving = work;
    return work;
  }
  async report(kind: 'post' | 'comment' | 'message', id: number): Promise<void> {
    if (!(await this.member())) return;
    const reason = await this.ask({
      title: `Report this ${kind === 'message' ? 'letter' : kind}`,
      text: `${kind === 'message' ? 'The instance’s admins' : 'The community’s moderators'} will read your note.`,
      field: 'What’s wrong with it?',
      confirm: 'Send report',
    });
    if (!reason) return;
    await this.attempt(
      () => (kind === 'post' ? this.api.reportPost(id, reason) : kind === 'comment' ? this.api.reportComment(id, reason) : this.api.reportMessage(id, reason)),
      'Report sent.',
    );
  }
  async follow(view: CommunityView, show: (v: CommunityView) => void): Promise<void> {
    if (!(await this.member())) return;
    const next = await this.attempt(() => this.api.follow(view.community.id, view.subscribed === 'NotSubscribed'));
    if (!next) return;
    show(next);
    this.api.forget();
    await this.refreshSite();
  }
  async logout(): Promise<void> {
    const host = this.session.instance();
    // The token is dropped here even if the instance can't be told.
    await this.api.logout().catch(() => null);
    this.forgetLogin(host);
    this.say('Logged out.');
  }
  /** Drops the login kept for an instance. The page then asks for the site details again, as a guest. */
  forgetLogin(host: string): void {
    this.session.setToken(host, null);
    if (host !== this.session.instance()) return;
    this.session.site.update((site) => site && { ...site, my_user: undefined });
    this.session.unread.set({ replies: 0, mentions: 0, private_messages: 0 });
    this.session.reports.set(0);
    this.api.forget();
  }
  async refreshSite(): Promise<void> {
    const host = this.session.instance();
    const token = this.session.token();
    // An answer asked for before a login or logout says nothing about the login held now.
    const current = () => host === this.session.instance() && token === this.session.token();
    try {
      const site = await this.api.site();
      if (!current()) return;
      this.session.site.set(site);
      this.session.siteError.set(null);
      if (token && !site.my_user) {
        this.session.setToken(host, null);
        this.say('Your login has expired. Please log in again.', true);
      }
    } catch (e) {
      if (current()) this.session.siteError.set(messageOf(e));
    }
  }
  async refreshUnread(): Promise<void> {
    if (!this.session.loggedIn()) return;
    const host = this.session.instance();
    const unread = await this.api.unread().catch(() => null);
    if (unread && host === this.session.instance()) this.session.unread.set(unread);
    await this.refreshReports();
  }
  async refreshReports(): Promise<void> {
    if (!this.session.moderator()) return;
    const host = this.session.instance();
    const reports = await this.api.reportCount().catch(() => null);
    if (reports !== null && host === this.session.instance()) this.session.reports.set(reports);
  }
  async copy(text: string, done: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      this.say(done);
    } catch {
      this.say('Your browser wouldn’t let me copy that.', true);
    }
  }
}

import { Injectable, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Api, messageOf } from './api';
import type { CommentView, CommunityView, PostView } from './models';
import { Session } from './session';
import { withVote } from './util';

export interface Question {
  title: string;
  text?: string;
  /** When set, the dialog asks for text under this label. */
  field?: string;
  confirm: string;
}

/** Things the reader does: voting, saving, reporting, and the slips of paper that answer back. */
@Injectable({ providedIn: 'root' })
export class Desk {
  private readonly api = inject(Api);
  private readonly session = inject(Session);
  private readonly router = inject(Router);

  readonly slip = signal<{ text: string; bad: boolean } | null>(null);
  readonly question = signal<Question | null>(null);
  private answerWith: ((value: string | null) => void) | null = null;
  private timer = 0;

  say(text: string, bad = false): void {
    clearTimeout(this.timer);
    this.slip.set({ text, bad });
    this.timer = window.setTimeout(() => this.slip.set(null), bad ? 9000 : 5000);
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
  async report(kind: 'post' | 'comment', id: number): Promise<void> {
    if (!(await this.member())) return;
    const reason = await this.ask({
      title: `Report this ${kind}`,
      text: 'The community’s moderators will read your note.',
      field: 'What’s wrong with it?',
      confirm: 'Send report',
    });
    if (!reason) return;
    await this.attempt(
      () => (kind === 'post' ? this.api.reportPost(id, reason) : this.api.reportComment(id, reason)),
      'Report sent to the moderators.',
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
  async refreshSite(): Promise<void> {
    const host = this.session.instance();
    try {
      const site = await this.api.site();
      if (host !== this.session.instance()) return;
      this.session.site.set(site);
      this.session.siteError.set(null);
      if (this.session.token() && !site.my_user) {
        this.session.setToken(host, null);
        this.say('Your login has expired. Please log in again.', true);
      }
    } catch (e) {
      if (host === this.session.instance()) this.session.siteError.set(messageOf(e));
    }
  }
  async refreshUnread(): Promise<void> {
    if (!this.session.loggedIn()) return;
    const host = this.session.instance();
    const unread = await this.api.unread().catch(() => null);
    if (unread && host === this.session.instance()) this.session.unread.set(unread);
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

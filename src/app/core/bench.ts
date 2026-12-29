import { Injectable, inject } from '@angular/core';
import { Api } from './api';
import { Desk } from './desk';
import type { CommentView, Community, Person, PostView } from './models';
import { handle } from './util';

const TERMS: [string, string][] = [['', 'For good'], ['1', 'One day'], ['3', 'Three days'], ['7', 'One week'], ['30', 'One month'], ['365', 'One year']];

/** What moderators do. Whether a reader may is asked of `Session.canModerate`; the instance has the last word. */
@Injectable({ providedIn: 'root' })
export class Bench {
  private readonly api = inject(Api);
  private readonly desk = inject(Desk);

  async lock({ post }: PostView, show: (v: PostView) => void): Promise<void> {
    this.pass(await this.desk.attempt(() => this.api.lockPost(post.id, !post.locked), post.locked ? 'Unlocked.' : 'Locked.'), show);
  }
  async pin({ post }: PostView, where: 'Community' | 'Local', show: (v: PostView) => void): Promise<void> {
    const pinned = where === 'Local' ? post.featured_local : post.featured_community;
    this.pass(await this.desk.attempt(() => this.api.pinPost(post.id, !pinned, where), pinned ? 'Unpinned.' : 'Pinned.'), show);
  }
  async removePost({ post }: PostView, show: (v: PostView) => void): Promise<void> {
    const reason = await this.reason(post.removed ? 'Restore this post?' : 'Remove this post?', post.removed ? 'Restore' : 'Remove');
    if (reason === null) return;
    this.pass(await this.desk.attempt(() => this.api.removePost(post.id, !post.removed, reason)), show);
  }
  async removeComment({ comment }: CommentView, show: (v: CommentView) => void): Promise<void> {
    const reason = await this.reason(comment.removed ? 'Restore this comment?' : 'Remove this comment?', comment.removed ? 'Restore' : 'Remove');
    if (reason === null) return;
    this.pass(await this.desk.attempt(() => this.api.removeComment(comment.id, !comment.removed, reason)), show);
  }
  async distinguish({ comment }: CommentView, show: (v: CommentView) => void): Promise<void> {
    this.pass(await this.desk.attempt(() => this.api.distinguish(comment.id, !comment.distinguished)), show);
  }
  /** Bans someone from a community, or lifts the ban. Resolves with the new state, or null if nothing changed. */
  async ban(person: Person, community: Community, banned: boolean): Promise<boolean | null> {
    const name = `@${handle(person)}`;
    const reason = await this.desk.ask({
      title: banned ? `Lift the ban on ${name}?` : `Ban ${name}?`,
      text: banned ? `They can write in ${community.title} again.` : `They won’t be able to write in ${community.title}.`,
      field: 'Reason, for the modlog (optional)',
      optional: true,
      choices: banned ? undefined : { label: 'For how long', options: TERMS },
      confirm: banned ? 'Lift the ban' : 'Ban',
    });
    if (reason === null) return null;
    const days = Number(this.desk.chosen);
    const expires = !banned && days ? Math.floor(Date.now() / 1000) + days * 86400 : undefined;
    const done = await this.desk.attempt(
      () => this.api.banFromCommunity({ community_id: community.id, person_id: person.id, ban: !banned, reason: reason || undefined, expires }),
      banned ? 'The ban is lifted.' : 'Banned.',
    );
    return done && !banned;
  }
  private reason(title: string, confirm: string): Promise<string | null> {
    return this.desk
      .ask({ title, field: 'Reason, for the modlog (optional)', optional: true, confirm })
      .then((text) => (text === null ? null : text.trim()));
  }
  private pass<T>(view: T | null, show: (v: T) => void): void {
    if (!view) return;
    this.api.forget();
    show(view);
  }
}

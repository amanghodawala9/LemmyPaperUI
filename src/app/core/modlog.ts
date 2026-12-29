import type { Comment, Community, Person, Post } from './models';

interface Entry {
  id: number;
  when_: string;
  reason?: string;
  removed?: boolean;
  locked?: boolean;
  featured?: boolean;
  is_featured_community?: boolean;
  banned?: boolean;
  expires?: string;
  hidden?: boolean;
}
type Row = {
  moderator?: Person;
  admin?: Person;
  post?: Post;
  comment?: Comment;
  community?: Community;
  commenter?: Person;
  banned_person?: Person;
  modded_person?: Person;
} & Record<string, unknown>;
export type ModlogResponse = Record<string, Row[]>;

export interface ModlogLine {
  key: string;
  when: string;
  who?: Person;
  did: string;
  post?: Post;
  comment?: Comment;
  person?: Person;
  community?: Community;
  reason?: string;
  until?: string;
}

/** Each list in the answer: the field holding the entry, and what the entry says was done. */
const KINDS: Record<string, [field: string, did: (e: Entry) => string]> = {
  removed_posts: ['mod_remove_post', (e) => (e.removed ? 'removed the post' : 'restored the post')],
  locked_posts: ['mod_lock_post', (e) => (e.locked ? 'locked the post' : 'unlocked the post')],
  featured_posts: ['mod_feature_post', (e) => `${e.featured ? 'pinned' : 'unpinned'} the post${e.is_featured_community ? '' : ' (front page)'}`],
  removed_comments: ['mod_remove_comment', (e) => (e.removed ? 'removed a comment by' : 'restored a comment by')],
  removed_communities: ['mod_remove_community', (e) => (e.removed ? 'removed the community' : 'restored the community')],
  banned_from_community: ['mod_ban_from_community', (e) => (e.banned ? 'banned' : 'unbanned')],
  banned: ['mod_ban', (e) => (e.banned ? 'banned from the instance' : 'unbanned from the instance')],
  added_to_community: ['mod_add_community', (e) => (e.removed ? 'removed as moderator' : 'appointed as moderator')],
  transferred_to_community: ['mod_transfer_community', () => 'handed the community to'],
  added: ['mod_add', (e) => (e.removed ? 'removed as admin' : 'appointed as admin')],
  admin_purged_persons: ['admin_purge_person', () => 'purged a person'],
  admin_purged_communities: ['admin_purge_community', () => 'purged a community'],
  admin_purged_posts: ['admin_purge_post', () => 'purged a post'],
  admin_purged_comments: ['admin_purge_comment', () => 'purged a comment'],
  hidden_communities: ['mod_hide_community', (e) => (e.hidden ? 'hid the community' : 'unhid the community')],
};

/** The instance answers with fifteen lists; a reader wants one, newest first. */
export function modlogLines(answer: ModlogResponse): ModlogLine[] {
  const lines: ModlogLine[] = [];
  for (const [kind, [field, did]] of Object.entries(KINDS)) {
    for (const row of answer[kind] ?? []) {
      const entry = row[field] as Entry | undefined;
      if (!entry) continue;
      lines.push({
        key: `${kind}-${entry.id}`,
        when: entry.when_,
        who: row.moderator ?? row.admin,
        did: did(entry),
        // A removed comment's own words stay removed; its post says where it was.
        post: row.post,
        comment: row.comment,
        person: row.commenter ?? row.banned_person ?? row.modded_person,
        community: row.community,
        reason: entry.reason || undefined,
        until: entry.banned ? entry.expires : undefined,
      });
    }
  }
  return lines.sort((a, b) => (a.when < b.when ? 1 : a.when > b.when ? -1 : 0));
}

import { ModlogResponse, modlogLines } from './modlog';

describe('modlogLines', () => {
  it('merges the lists, newest first', () => {
    const lines = modlogLines({
      removed_posts: [{ mod_remove_post: { id: 1, removed: true, reason: 'Spam', when_: '2026-01-01T00:00:00Z' }, post: { id: 5 } }],
      banned_from_community: [
        { mod_ban_from_community: { id: 1, banned: true, expires: '2026-02-01T00:00:00Z', when_: '2026-01-03T00:00:00Z' }, banned_person: { id: 9 } },
        { mod_ban_from_community: { id: 2, banned: false, when_: '2026-01-02T00:00:00Z' }, banned_person: { id: 9 } },
      ],
      something_new: [{}],
    } as unknown as ModlogResponse);
    expect(lines.map((l) => l.did)).toEqual(['banned', 'unbanned', 'removed the post']);
    expect(lines[0].until).toBe('2026-02-01T00:00:00Z');
    expect(lines[2].reason).toBe('Spam');
    expect(new Set(lines.map((l) => l.key)).size).toBe(3);
  });
});

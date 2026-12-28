import type { CommentView } from './models';
import { ago, buildTree, cleanHost, countNodes, handle, mediaOf, safeUrl, sized, withVote } from './util';

const comment = (id: number, path: string, child_count = 0) =>
  ({ comment: { id, path }, counts: { child_count } }) as unknown as CommentView;

describe('util', () => {
  it('cleans instance addresses', () => {
    expect(cleanHost(' https://Lemmy.World/c/x?y ')).toBe('lemmy.world');
    expect(cleanHost('settings')).toBeNull();
    expect(cleanHost('evil.com@lemmy.world')).toBeNull();
    expect(cleanHost('javascript:alert(1)')).toBeNull();
  });
  it('names federated actors with their home', () => {
    expect(handle({ name: 'a', local: true, actor_id: 'https://x.org/u/a' })).toBe('a');
    expect(handle({ name: 'a', local: false, actor_id: 'https://x.org/u/a' })).toBe('a@x.org');
  });
  it('allows only http links', () => {
    expect(safeUrl('javascript:alert(1)')).toBeNull();
    expect(safeUrl('https://a.org')).toBe('https://a.org');
  });
  it('tells media apart', () => {
    expect(mediaOf({ url: 'https://a.org/x.PNG?w=1' })).toBe('image');
    expect(mediaOf({ url: 'https://a.org/x', url_content_type: 'video/mp4' })).toBe('video');
    expect(mediaOf({ url: 'https://a.org/x' })).toBe('link');
    expect(mediaOf({})).toBe('text');
  });
  it('asks only pict-rs for thumbnails', () => {
    expect(sized('https://a.org/pictrs/image/1.png', 96)).toBe('https://a.org/pictrs/image/1.png?format=webp&thumbnail=96');
    expect(sized('https://b.org/1.png', 96)).toBe('https://b.org/1.png');
  });
  it('counts a changed vote once on each side', () => {
    const start = { counts: { score: 3, upvotes: 5, downvotes: 2 }, my_vote: 1 };
    expect(withVote(start, -1)).toEqual({ counts: { score: 1, upvotes: 4, downvotes: 3 }, my_vote: -1 });
    expect(withVote(start, 0).counts).toEqual({ score: 2, upvotes: 4, downvotes: 2 });
  });
  it('reads zoneless times as UTC', () => {
    expect(ago('2026-01-01T00:00:00', Date.UTC(2026, 0, 1, 3))).toBe('3 hours ago');
  });
  it('builds the reply tree in server order and marks what is missing', () => {
    const tree = buildTree([comment(3, '0.1.3', 4), comment(1, '0.1', 6), comment(2, '0.2'), comment(9, '0.7.9')]);
    expect(tree.map((n) => n.view.comment.id)).toEqual([1, 2, 9]);
    expect(tree[0].children[0].missing).toBe(4);
    expect(tree[0].missing).toBe(0);
    expect(countNodes(tree)).toBe(4);
  });
});

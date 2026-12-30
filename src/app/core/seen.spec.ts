import type { PostView } from './models';
import { isNewer, newSince, trim } from './seen';

const post = (comments: number, extra: Partial<PostView> = {}) =>
  ({
    counts: { comments },
    unread_comments: comments,
    read: false,
    ...extra,
  }) as unknown as PostView;

describe('newSince', () => {
  it('counts comments written since the last visit on this device', () => {
    expect(newSince(post(12), { at: '2026-12-01T00:00:00Z', n: 9 }, false)).toBe(3);
  });
  it('never goes below nothing when comments were deleted', () => {
    expect(newSince(post(4), { at: '2026-12-01T00:00:00Z', n: 9 }, false)).toBe(0);
  });
  it('says nothing about a thread never opened', () => {
    expect(newSince(post(12), undefined, false)).toBe(0);
    expect(newSince(post(12), undefined, true)).toBe(0);
  });
  it('falls back on the instance’s count once a member has read the post elsewhere', () => {
    expect(newSince(post(12, { read: true, unread_comments: 2 }), undefined, true)).toBe(2);
    expect(newSince(post(12, { unread_comments: 5 }), undefined, true)).toBe(5);
    expect(newSince(post(12, { read: true, unread_comments: 2 }), undefined, false)).toBe(0);
  });
});

describe('isNewer', () => {
  it('compares Lemmy’s times with the visit, with or without a zone', () => {
    expect(isNewer('2026-12-02T10:00:00.123456', '2026-12-02T09:00:00.000Z')).toBe(true);
    expect(isNewer('2026-12-02T08:00:00Z', '2026-12-02T09:00:00.000Z')).toBe(false);
    expect(isNewer('2026-12-02T10:00:00Z', undefined)).toBe(false);
  });
});

describe('trim', () => {
  it('lets go of the oldest visits first', () => {
    const visits = {
      'a/1': { at: '2026-01-01', n: 1 },
      'a/2': { at: '2026-03-01', n: 1 },
      'a/3': { at: '2026-02-01', n: 1 },
    };
    expect(Object.keys(trim(visits, 2)).sort()).toEqual(['a/2', 'a/3']);
    expect(trim(visits, 5)).toBe(visits);
  });
});

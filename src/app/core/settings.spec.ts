import type { MyUser } from './models';
import { currentSettings, matrixProblem, passwordProblem, totpKey, voteSettings, withSettings } from './settings';

const me = {
  local_user_view: {
    local_user: { show_nsfw: false, default_sort_type: 'Active' },
    local_user_vote_display_mode: { score: false, upvotes: true, downvotes: true, upvote_percentage: false },
    person: { name: 'ada', bio: 'Hello', bot_account: false },
  },
  discussion_languages: [0, 37],
} as unknown as MyUser;

describe('withSettings', () => {
  it('puts each setting where the site details keep it', () => {
    const next = withSettings(me, { show_nsfw: true, show_scores: true, bio: '', display_name: 'Ada', discussion_languages: [0] });
    expect(next.local_user_view.local_user).toEqual({ show_nsfw: true, default_sort_type: 'Active' });
    expect(next.local_user_view.local_user_vote_display_mode?.score).toBe(true);
    expect(next.local_user_view.person.bio).toBeUndefined();
    expect(next.local_user_view.person.display_name).toBe('Ada');
    expect(next.discussion_languages).toEqual([0]);
  });
  it('can be undone', () => {
    const patch = { show_nsfw: true, show_upvotes: false, bio: 'New', display_name: 'Ada', discussion_languages: [1] };
    const undo = currentSettings(me, patch);
    expect(undo).toEqual({ show_nsfw: false, show_upvotes: true, bio: 'Hello', display_name: '', discussion_languages: [0, 37] });
    expect(withSettings(withSettings(me, patch), undo)).toEqual({ ...me, local_user_view: { ...me.local_user_view, person: { ...me.local_user_view.person, display_name: undefined } } });
  });
  it('leaves the tallies out for instances without them', () => {
    expect(voteSettings(undefined)).toEqual({});
    expect(voteSettings({ score: true, upvotes: false, downvotes: true, upvote_percentage: false })).toEqual({
      show_scores: true, show_upvotes: false, show_downvotes: true, show_upvote_percentage: false,
    });
  });
});

describe('account checks', () => {
  it('reads the key from an otpauth address', () => {
    expect(totpKey('otpauth://totp/Lemmy:ada?secret=ABCDEFGHIJ&issuer=Lemmy')).toBe('ABCD EFGH IJ');
    expect(totpKey('')).toBe('');
  });
  it('checks passwords and Matrix addresses', () => {
    expect(passwordProblem('short', 'short')).toContain('10 to 60');
    expect(passwordProblem('long enough', 'long enougj')).toContain('same');
    expect(passwordProblem('long enough', 'long enough')).toBe('');
    expect(matrixProblem('')).toBe('');
    expect(matrixProblem('@ada:example.org')).toBe('');
    expect(matrixProblem('ada@example.org')).not.toBe('');
  });
});

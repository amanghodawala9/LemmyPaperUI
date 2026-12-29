import type { LocalUser, MyUser, Person, UserSettings, VoteDisplay } from './models';

const ON_PERSON = ['avatar', 'banner', 'display_name', 'bio', 'matrix_user_id', 'bot_account'] as const;
/** The API saves these under one name and reads them back under another. */
const ON_VOTES = {
  show_scores: 'score',
  show_upvotes: 'upvotes',
  show_downvotes: 'downvotes',
  show_upvote_percentage: 'upvote_percentage',
} as const;
export type VoteSetting = keyof typeof ON_VOTES;

/** The account as it will read once `patch` is saved. */
export function withSettings(me: MyUser, patch: UserSettings): MyUser {
  const view = me.local_user_view;
  const user: Record<string, unknown> = {};
  const person: Record<string, unknown> = {};
  const votes: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined || key === 'discussion_languages') continue;
    if (key in ON_VOTES) votes[ON_VOTES[key as VoteSetting]] = value;
    else if ((ON_PERSON as readonly string[]).includes(key)) person[key] = value === '' ? undefined : value;
    else user[key] = value;
  }
  const shown = view.local_user_vote_display_mode;
  return {
    ...me,
    discussion_languages: patch.discussion_languages ?? me.discussion_languages,
    local_user_view: {
      ...view,
      local_user: { ...view.local_user, ...(user as Partial<LocalUser>) },
      person: { ...view.person, ...(person as Partial<Person>) },
      local_user_vote_display_mode: shown && { ...shown, ...(votes as Partial<VoteDisplay>) },
    },
  };
}

/** The current values of the settings that `patch` would change, so that it can be undone. */
export function currentSettings(me: MyUser, patch: UserSettings): UserSettings {
  const { local_user, person, local_user_vote_display_mode: votes } = me.local_user_view;
  const now: Record<string, unknown> = { ...local_user, ...voteSettings(votes), discussion_languages: me.discussion_languages };
  for (const key of ON_PERSON) now[key] = person[key] ?? '';
  return Object.fromEntries(Object.keys(patch).map((key) => [key, now[key]])) as UserSettings;
}

/** Some instances refuse a save that leaves the vote tallies out, so every save carries them. */
export function voteSettings(votes: VoteDisplay | undefined): UserSettings {
  if (!votes) return {};
  return Object.fromEntries(Object.entries(ON_VOTES).map(([key, field]) => [key, votes[field]])) as UserSettings;
}

export const passwordProblem = (fresh: string, again: string): string => {
  if (fresh.length < 10 || fresh.length > 60) return 'A password needs 10 to 60 characters.';
  return fresh === again ? '' : 'The two new passwords aren’t the same.';
};
export const matrixProblem = (id: string): string =>
  !id || /^@[^\s:]+:[a-z0-9.-]+(:\d{2,5})?$/i.test(id) ? '' : 'A Matrix address looks like @name:example.org.';

/** The key inside an otpauth:// address, in groups that are easy to type. */
export function totpKey(url: string): string {
  const secret = /[?&]secret=([a-z2-7]+)/i.exec(url)?.[1] ?? '';
  return secret.replace(/(.{4})(?=.)/g, '$1 ');
}

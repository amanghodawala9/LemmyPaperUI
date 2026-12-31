import { Injectable, inject } from '@angular/core';
import type {
  Captcha, CommentReportView, CommentView, CommunityDetail, CommunityView, Instance, LoginAnswer, LoginToken, MessageView,
  ModeratorView, NoticeView, PersonDetail, PostDetail, PostList, PostReportView, PostView, Resolved, SearchResult,
  SiteResponse, UnreadCount, UploadView, UserSettings,
} from './models';
import type { ModlogResponse } from './modlog';
import { Session } from './session';

type Params = Record<string, string | number | boolean | undefined>;

/**
 * Changes that move posts into, out of or around a listing, or change who is reading it. A patch can't show
 * those, so the cached listings are dropped and read again.
 */
const RESHAPES = new Set([
  'post/feature', 'post/remove', 'post/delete',
  'community', 'community/follow', 'community/block', 'community/delete', 'community/ban_user',
  'user/block', 'site/block', 'user/save_user_settings', 'user/import_settings',
  'user/register', 'user/login', 'user/logout', 'user/delete_account',
]);

export class ApiError extends Error {
  /** `said` is the instance's own wording, for answers that carry no code we know. */
  constructor(readonly code: string, readonly status: number, said = '') {
    super(said ? `The instance refused: ${said.replace(/\.$/, '')}.` : explain(code, status));
  }
}
const MESSAGES: Record<string, string> = {
  incorrect_login: 'That username or password isn’t right.',
  missing_totp_token: 'This account needs its two-factor code.',
  incorrect_totp_token: 'That two-factor code isn’t right.',
  not_logged_in: 'Your login has expired. Please log in again.',
  rate_limit_error: 'This instance asks you to slow down. Try again in a minute.',
  couldnt_find_post: 'That post can’t be found on this instance.',
  couldnt_find_community: 'That community can’t be found on this instance.',
  couldnt_find_person: 'That person can’t be found on this instance.',
  couldnt_find_comment: 'That comment can’t be found on this instance.',
  not_found: 'That page can’t be found on this instance.',
  instance_is_private: 'This instance only shows its pages to members. Log in to read it.',
  only_mods_can_post_in_community: 'Only moderators can post in this community.',
  locked: 'This post is locked.',
  banned_from_community: 'You are banned from this community.',
  invalid_post_title: 'This instance doesn’t accept that title. Try rewording it.',
  invalid_url: 'This instance doesn’t accept that link.',
  blocked_url: 'This instance doesn’t allow links to that site.',
  invalid_body_field: 'The text is too long for this instance.',
  language_not_allowed: 'This community doesn’t accept posts in your account’s language.',
  invalid_password: 'A password needs 10 to 60 characters.',
  passwords_do_not_match: 'The two new passwords aren’t the same.',
  email_already_exists: 'Another account already uses that email address.',
  email_required: 'This instance needs an email address for every account.',
  invalid_email: 'That doesn’t look like an email address.',
  invalid_display_name: 'This instance doesn’t accept that display name.',
  invalid_matrix_id: 'A Matrix address looks like @name:example.org.',
  bio_length_overflow: 'Your bio is too long. It can have up to 300 characters.',
  invalid_name: 'That name isn’t allowed here. Use letters, numbers and underscores.',
  user_already_exists: 'Someone already has that username.',
  username_already_exists: 'Someone already has that username.',
  community_already_exists: 'A community with that name already exists.',
  captcha_incorrect: 'Those weren’t the letters in the picture. Try the new one.',
  registration_closed: 'This instance isn’t taking new accounts.',
  registration_application_answer_required: 'This instance needs an answer to its question.',
  not_a_moderator: 'Only the moderators can do that.',
  not_an_admin: 'Only the admins can do that.',
  couldnt_find_object: 'This instance couldn’t find anything at that address.',
  too_many_items: 'There is too much in that file for this instance to take at once.',
  offline: 'The instance didn’t answer. Check your connection, or try again shortly.',
  timeout: 'The instance took too long to answer. Try again shortly.',
  upload_cut_off: 'Your picture didn’t get through. It may be too large for this instance, or the connection dropped.',
  upload_timeout: 'Your picture took too long to send. Try a smaller one, or a faster connection.',
};
function explain(code: string, status: number): string {
  if (MESSAGES[code]) return MESSAGES[code];
  if (status === 429) return MESSAGES['rate_limit_error'];
  if (status === 413) return 'That file is too large for this instance.';
  if (status >= 500) return 'The instance is having trouble right now. Try again shortly.';
  return code ? `The instance refused: ${code.replaceAll('_', ' ')}.` : `The instance answered with an error (${status}).`;
}
export const messageOf = (e: unknown): string => (e instanceof Error ? e.message : 'Something went wrong.');

@Injectable({ providedIn: 'root' })
export class Api {
  private readonly session = inject(Session);
  /** Recently read listings, so that going back is instant. `settle` keeps them true after every change. */
  private readonly pages = new Map<string, { at: number; value: PostList }>();

  private async call<T>(method: string, path: string, data: object = {}, signal?: AbortSignal, host = this.session.instance()): Promise<T> {
    const url = new URL(`https://${host}/api/v3/${path}`);
    const headers: Record<string, string> = {};
    const token = host === this.session.instance() ? this.session.token() : undefined;
    if (token) headers['Authorization'] = `Bearer ${token}`;
    let body: string | undefined;
    if (method === 'GET') {
      for (const [k, v] of Object.entries(data)) if (v !== undefined && v !== '') url.searchParams.set(k, String(v));
    } else {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(data);
    }
    // Lemmy lets browsers keep a guest's answers for a minute, without saying that they depend on the
    // login. Members must skip that cache, or a fresh login is answered as if it were a guest.
    const res = await this.fetch(url, { method, headers, body, signal, cache: token ? 'no-store' : 'default' });
    const answer = await this.read<T>(res);
    if (method !== 'GET') this.settle(method, path, data, answer);
    return answer;
  }
  /** Keeps cached listings true after a change, so that no page has to remember to. */
  private settle(method: string, path: string, data: object, answer: unknown): void {
    if (RESHAPES.has(path) || (path === 'post' && method === 'POST')) return this.forget();
    const { post_view, comment_view } = (answer ?? {}) as { post_view?: PostView; comment_view?: CommentView };
    if (post_view) return this.patch(post_view.post.id, () => post_view);
    const sent = data as { post_ids?: number[]; hide?: boolean; read?: boolean };
    if (path === 'post/hide') for (const id of sent.post_ids ?? []) this.patch(id, (v) => ({ ...v, hidden: !!sent.hide }));
    if (path === 'post/mark_as_read') for (const id of sent.post_ids ?? []) this.patch(id, (v) => ({ ...v, read: !!sent.read }));
    if (path === 'comment' && method === 'POST' && comment_view) {
      this.patch(comment_view.post.id, (v) => ({ ...v, counts: { ...v.counts, comments: v.counts.comments + 1 } }));
    }
  }
  /** Replaces one post wherever a cached listing holds it. */
  private patch(id: number, change: (view: PostView) => PostView): void {
    for (const page of this.pages.values()) {
      if (!page.value.posts.some((p) => p.post.id === id)) continue;
      page.value = { ...page.value, posts: page.value.posts.map((p) => (p.post.id === id ? change(p) : p)) };
    }
  }
  private async fetch(url: URL, init: RequestInit, wait = 25_000): Promise<Response> {
    const once = () => {
      const timeout = AbortSignal.timeout(wait);
      return fetch(url, { ...init, signal: init.signal ? AbortSignal.any([init.signal, timeout]) : timeout });
    };
    try {
      const res = await once();
      // Busy instances shed load with short-lived 502/503s; reading is safe to repeat.
      if (init.method !== 'GET' || ![502, 503, 504].includes(res.status)) return res;
      await new Promise((r) => setTimeout(r, 900));
      return await once();
    } catch (e) {
      if (init.signal?.aborted) throw e;
      throw new ApiError((e as Error).name === 'TimeoutError' ? 'timeout' : 'offline', 0);
    }
  }
  private async read<T>(res: Response): Promise<T> {
    const json = await res.json().catch(() => null);
    if (res.ok && json) return json as T;
    throw new ApiError(json?.error ?? '', res.status);
  }

  // Reading
  site = (signal?: AbortSignal) => this.call<SiteResponse>('GET', 'site', {}, signal);
  unread = () => this.call<UnreadCount>('GET', 'user/unread_count');
  /** A list of posts. `maxAge` lets a reader coming back see the list they left, even if it is older. */
  async posts(q: Params, signal?: AbortSignal, maxAge = 5 * 60_000): Promise<PostList> {
    // Each login has its own answers, so a new login never sees the last one's listings.
    const key = JSON.stringify([this.session.instance(), this.session.token() ?? '', q]);
    const hit = this.pages.get(key);
    if (hit && Date.now() - hit.at < maxAge) return hit.value;
    const value = await this.call<PostList>('GET', 'post/list', { limit: 20, ...q }, signal);
    this.pages.set(key, { at: Date.now(), value });
    if (this.pages.size > 20) this.pages.delete(this.pages.keys().next().value!);
    return value;
  }
  private forget(): void {
    this.pages.clear();
  }
  post = (id: number, signal?: AbortSignal) => this.call<PostDetail>('GET', 'post', { id }, signal);
  comments = (q: Params, signal?: AbortSignal) =>
    this.call<{ comments: CommentView[] }>('GET', 'comment/list', { type_: 'All', max_depth: 8, ...q }, signal).then((r) => r.comments);
  comment = (id: number, signal?: AbortSignal) =>
    this.call<{ comment_view: CommentView }>('GET', 'comment', { id }, signal).then((r) => r.comment_view);
  community = (name: string, signal?: AbortSignal) => this.call<CommunityDetail>('GET', 'community', { name }, signal);
  communities = (q: Params, signal?: AbortSignal) =>
    this.call<{ communities: CommunityView[] }>('GET', 'community/list', { limit: 30, ...q }, signal).then((r) => r.communities);
  /** Comments as a plain list, for feeds. A depth would make the server ignore the page size. */
  commentFeed = (q: Params, signal?: AbortSignal) => this.comments({ max_depth: undefined, limit: 20, ...q }, signal);
  person = (q: Params, signal?: AbortSignal) => this.call<PersonDetail>('GET', 'user', { limit: 20, ...q }, signal);
  search = (q: Params, signal?: AbortSignal) =>
    this.call<SearchResult>('GET', 'search', { limit: 20, listing_type: 'All', ...q }, signal);
  replies = (q: Params, signal?: AbortSignal) =>
    this.call<{ replies: NoticeView[] }>('GET', 'user/replies', { limit: 20, sort: 'New', ...q }, signal).then((r) => r.replies);
  mentions = (q: Params, signal?: AbortSignal) =>
    this.call<{ mentions: NoticeView[] }>('GET', 'user/mention', { limit: 20, sort: 'New', ...q }, signal).then((r) => r.mentions);
  messages = (q: Params, signal?: AbortSignal) =>
    this.call<{ private_messages: MessageView[] }>('GET', 'private_message/list', { limit: 20, ...q }, signal).then((r) => r.private_messages);

  /** Finds the instance's own copy of a post, comment, person or community from its address elsewhere. */
  resolve = (q: string) => this.call<Resolved>('GET', 'resolve_object', { q });
  modlog = (q: Params, signal?: AbortSignal) => this.call<ModlogResponse>('GET', 'modlog', { limit: 20, ...q }, signal);
  instances = () =>
    this.call<{ federated_instances?: Partial<Record<'linked' | 'allowed' | 'blocked', Instance[]>> }>('GET', 'federated_instances').then(
      ({ federated_instances: f }) => [...(f?.linked ?? []), ...(f?.allowed ?? []), ...(f?.blocked ?? [])]);

  // Account
  login = (host: string, username_or_email: string, password: string, totp_2fa_token?: string) =>
    this.call<LoginAnswer>('POST', 'user/login', { username_or_email, password, totp_2fa_token }, undefined, host);
  register = (data: Params) => this.call<LoginAnswer>('POST', 'user/register', data);
  captcha = (signal?: AbortSignal) => this.call<{ ok?: Captcha }>('GET', 'user/get_captcha', {}, signal).then((r) => r.ok ?? null);
  resetPassword = (email: string) => this.call<unknown>('POST', 'user/password_reset', { email });
  logout = () => this.call<unknown>('POST', 'user/logout');

  saveSettings = (data: UserSettings) => this.call<unknown>('PUT', 'user/save_user_settings', data);
  /** Ends every login, this one included, and answers with a new one. */
  changePassword = (old_password: string, new_password: string, new_password_verify: string) =>
    this.call<LoginAnswer>('PUT', 'user/change_password', { old_password, new_password, new_password_verify });
  logins = (signal?: AbortSignal) => this.call<LoginToken[]>('GET', 'user/list_logins', {}, signal);
  totpSecret = () => this.call<{ totp_secret_url: string }>('POST', 'user/totp/generate').then((r) => r.totp_secret_url);
  setTotp = (totp_token: string, enabled: boolean) => this.call<{ enabled: boolean }>('POST', 'user/totp/update', { totp_token, enabled });
  exportSettings = () => this.call<object>('GET', 'user/export_settings');
  importSettings = (data: object) => this.call<unknown>('POST', 'user/import_settings', data);
  deleteAccount = (password: string, delete_content: boolean) =>
    this.call<unknown>('POST', 'user/delete_account', { password, delete_content });
  uploads = (page: number, signal?: AbortSignal) =>
    this.call<{ images: UploadView[] }>('GET', 'account/list_media', { page, limit: 20 }, signal).then((r) => r.images);

  // Moderating
  removePost = (post_id: number, removed: boolean, reason?: string) =>
    this.call<{ post_view: PostView }>('POST', 'post/remove', { post_id, removed, reason }).then((r) => r.post_view);
  lockPost = (post_id: number, locked: boolean) =>
    this.call<{ post_view: PostView }>('POST', 'post/lock', { post_id, locked }).then((r) => r.post_view);
  pinPost = (post_id: number, featured: boolean, feature_type: 'Community' | 'Local') =>
    this.call<{ post_view: PostView }>('POST', 'post/feature', { post_id, featured, feature_type }).then((r) => r.post_view);
  removeComment = (comment_id: number, removed: boolean, reason?: string) =>
    this.call<{ comment_view: CommentView }>('POST', 'comment/remove', { comment_id, removed, reason }).then((r) => r.comment_view);
  distinguish = (comment_id: number, distinguished: boolean) =>
    this.call<{ comment_view: CommentView }>('POST', 'comment/distinguish', { comment_id, distinguished }).then((r) => r.comment_view);
  banFromCommunity = (data: { community_id: number; person_id: number; ban: boolean; reason?: string; expires?: number }) =>
    this.call<{ banned: boolean }>('POST', 'community/ban_user', data);
  setModerator = (community_id: number, person_id: number, added: boolean) =>
    this.call<{ moderators: ModeratorView[] }>('POST', 'community/mod', { community_id, person_id, added }).then((r) => r.moderators);
  createCommunity = (data: object) => this.call<{ community_view: CommunityView }>('POST', 'community', data).then((r) => r.community_view);
  editCommunity = (data: object) => this.call<{ community_view: CommunityView }>('PUT', 'community', data).then((r) => r.community_view);
  deleteCommunity = (community_id: number, deleted: boolean) =>
    this.call<{ community_view: CommunityView }>('POST', 'community/delete', { community_id, deleted }).then((r) => r.community_view);
  postReports = (q: Params, signal?: AbortSignal) =>
    this.call<{ post_reports: PostReportView[] }>('GET', 'post/report/list', { limit: 20, ...q }, signal).then((r) => r.post_reports);
  commentReports = (q: Params, signal?: AbortSignal) =>
    this.call<{ comment_reports: CommentReportView[] }>('GET', 'comment/report/list', { limit: 20, ...q }, signal).then((r) => r.comment_reports);
  resolveReport = (kind: 'post' | 'comment', report_id: number, resolved: boolean) =>
    this.call<unknown>('PUT', `${kind}/report/resolve`, { report_id, resolved });
  reportCount = () =>
    this.call<{ comment_reports: number; post_reports: number }>('GET', 'user/report_count').then((r) => r.comment_reports + r.post_reports);

  // Writing
  votePost = (post_id: number, score: number) =>
    this.call<{ post_view: PostView }>('POST', 'post/like', { post_id, score }).then((r) => r.post_view);
  savePost = (post_id: number, save: boolean) =>
    this.call<{ post_view: PostView }>('PUT', 'post/save', { post_id, save }).then((r) => r.post_view);
  /** The title of a web page, as the instance reads it. */
  pageTitle = (url: string, signal?: AbortSignal) =>
    this.call<{ metadata: { title?: string } }>('GET', 'post/site_metadata', { url }, signal).then((r) => r.metadata.title ?? '');
  createPost = (data: Params) => this.call<{ post_view: PostView }>('POST', 'post', data).then((r) => r.post_view);
  editPost = (data: Params) => this.call<{ post_view: PostView }>('PUT', 'post', data).then((r) => r.post_view);
  deletePost = (post_id: number, deleted: boolean) =>
    this.call<{ post_view: PostView }>('POST', 'post/delete', { post_id, deleted }).then((r) => r.post_view);
  hidePost = (post_id: number, hide: boolean) => this.call<unknown>('POST', 'post/hide', { post_ids: [post_id], hide });
  readPost = (post_id: number, read: boolean) => this.call<unknown>('POST', 'post/mark_as_read', { post_ids: [post_id], read });
  reportPost = (post_id: number, reason: string) => this.call<unknown>('POST', 'post/report', { post_id, reason });

  voteComment = (comment_id: number, score: number) =>
    this.call<{ comment_view: CommentView }>('POST', 'comment/like', { comment_id, score }).then((r) => r.comment_view);
  saveComment = (comment_id: number, save: boolean) =>
    this.call<{ comment_view: CommentView }>('PUT', 'comment/save', { comment_id, save }).then((r) => r.comment_view);
  createComment = (post_id: number, content: string, parent_id?: number) =>
    this.call<{ comment_view: CommentView }>('POST', 'comment', { post_id, content, parent_id }).then((r) => r.comment_view);
  editComment = (comment_id: number, content: string) =>
    this.call<{ comment_view: CommentView }>('PUT', 'comment', { comment_id, content }).then((r) => r.comment_view);
  deleteComment = (comment_id: number, deleted: boolean) =>
    this.call<{ comment_view: CommentView }>('POST', 'comment/delete', { comment_id, deleted }).then((r) => r.comment_view);
  reportComment = (comment_id: number, reason: string) =>
    this.call<unknown>('POST', 'comment/report', { comment_id, reason });

  follow = (community_id: number, follow: boolean) =>
    this.call<{ community_view: CommunityView }>('POST', 'community/follow', { community_id, follow }).then((r) => r.community_view);
  blockCommunity = (community_id: number, block: boolean) => this.call<unknown>('POST', 'community/block', { community_id, block });
  blockPerson = (person_id: number, block: boolean) => this.call<unknown>('POST', 'user/block', { person_id, block });
  blockInstance = (instance_id: number, block: boolean) => this.call<unknown>('POST', 'site/block', { instance_id, block });

  readReply = (comment_reply_id: number, read: boolean) =>
    this.call<unknown>('POST', 'comment/mark_as_read', { comment_reply_id, read });
  readMention = (person_mention_id: number, read: boolean) =>
    this.call<unknown>('POST', 'user/mention/mark_as_read', { person_mention_id, read });
  readMessage = (private_message_id: number, read: boolean) =>
    this.call<unknown>('POST', 'private_message/mark_as_read', { private_message_id, read });
  readAll = () => this.call<unknown>('POST', 'user/mark_all_as_read');
  sendMessage = (recipient_id: number, content: string) =>
    this.call<{ private_message_view: MessageView }>('POST', 'private_message', { recipient_id, content });
  editMessage = (private_message_id: number, content: string) =>
    this.call<{ private_message_view: MessageView }>('PUT', 'private_message', { private_message_id, content }).then((r) => r.private_message_view);
  deleteMessage = (private_message_id: number, deleted: boolean) =>
    this.call<{ private_message_view: MessageView }>('POST', 'private_message/delete', { private_message_id, deleted }).then((r) => r.private_message_view);
  reportMessage = (private_message_id: number, reason: string) =>
    this.call<unknown>('POST', 'private_message/report', { private_message_id, reason });

  /** Stores an image on the instance's pict-rs and returns its address. */
  async upload(file: File): Promise<string> {
    const host = this.session.instance();
    const body = new FormData();
    body.append('images[]', file);
    // The wait covers sending the file too, and a photo on a slow line takes minutes.
    const res = await this.pictures('', { method: 'POST', body }, 5 * 60_000).catch((e: unknown) => {
      // Proxies turn large files away without the headers that would let a browser read why.
      if (e instanceof ApiError && e.status === 0) throw new ApiError(e.code === 'timeout' ? 'upload_timeout' : 'upload_cut_off', 0);
      throw e;
    });
    const out = (await res.json().catch(() => null)) as { files?: { file: string }[] | null; msg?: string; error?: string } | null;
    if (!res.ok || !out?.files?.length) throw new ApiError(out?.error ?? '', res.status, out?.msg);
    return `https://${host}/pictrs/image/${out.files[0].file}`;
  }
  /** Calls the instance's picture store, which wants the login for everything but reading. */
  private async pictures(path: string, init: RequestInit, wait?: number): Promise<Response> {
    const url = new URL(`https://${this.session.instance()}/pictrs/image${path}`);
    const res = await this.fetch(url, { ...init, headers: { Authorization: `Bearer ${this.session.token()}` } }, wait);
    // Lemmy calls a stale login an incorrect one; no password was typed here.
    if (res.status === 401) throw new ApiError('not_logged_in', 401);
    return res;
  }
  uploadUrl = (alias: string) => `https://${this.session.instance()}/pictrs/image/${alias}`;
  /** Lemmy answers without a body. */
  async deleteUpload(alias: string, token: string): Promise<true> {
    const res = await this.pictures(`/delete/${token}/${alias}`, { method: 'GET' });
    if (!res.ok) throw new ApiError('', res.status);
    return true;
  }
}

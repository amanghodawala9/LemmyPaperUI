import { Injectable, inject } from '@angular/core';
import type {
  CommentView, CommunityDetail, CommunityView, MessageView, NoticeView, PersonDetail, PostDetail, PostList,
  PostView, SearchResult, SiteResponse, UnreadCount,
} from './models';
import { Session } from './session';

type Params = Record<string, string | number | boolean | undefined>;

export class ApiError extends Error {
  constructor(readonly code: string, readonly status: number) {
    super(explain(code, status));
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
  offline: 'The instance didn’t answer. Check your connection, or try again shortly.',
  timeout: 'The instance took too long to answer. Try again shortly.',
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
  /** Recently read listings, so that going back is instant. */
  private readonly pages = new Map<string, { at: number; value: PostList }>();

  private async call<T>(method: string, path: string, data: Params = {}, signal?: AbortSignal, host = this.session.instance()): Promise<T> {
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
    const res = await this.fetch(url, { method, headers, body, signal });
    return this.read<T>(res);
  }
  private async fetch(url: URL, init: RequestInit): Promise<Response> {
    const once = () => {
      const timeout = AbortSignal.timeout(25000);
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
  async posts(q: Params, signal?: AbortSignal): Promise<PostList> {
    const key = JSON.stringify([this.session.instance(), !!this.session.token(), q]);
    const hit = this.pages.get(key);
    if (hit && Date.now() - hit.at < 5 * 60_000) return hit.value;
    const value = await this.call<PostList>('GET', 'post/list', { limit: 20, ...q }, signal);
    this.pages.set(key, { at: Date.now(), value });
    if (this.pages.size > 20) this.pages.delete(this.pages.keys().next().value!);
    return value;
  }
  forget(): void {
    this.pages.clear();
  }
  /** Keeps cached listings in step with a vote, save or edit made elsewhere. */
  patch(view: PostView): void {
    for (const page of this.pages.values()) {
      page.value = { ...page.value, posts: page.value.posts.map((p) => (p.post.id === view.post.id ? view : p)) };
    }
  }
  post = (id: number, signal?: AbortSignal) => this.call<PostDetail>('GET', 'post', { id }, signal);
  comments = (q: Params, signal?: AbortSignal) =>
    this.call<{ comments: CommentView[] }>('GET', 'comment/list', { type_: 'All', max_depth: 8, ...q }, signal).then((r) => r.comments);
  comment = (id: number, signal?: AbortSignal) =>
    this.call<{ comment_view: CommentView }>('GET', 'comment', { id }, signal).then((r) => r.comment_view);
  community = (name: string, signal?: AbortSignal) => this.call<CommunityDetail>('GET', 'community', { name }, signal);
  communities = (q: Params, signal?: AbortSignal) =>
    this.call<{ communities: CommunityView[] }>('GET', 'community/list', { limit: 30, ...q }, signal).then((r) => r.communities);
  person = (q: Params, signal?: AbortSignal) => this.call<PersonDetail>('GET', 'user', { limit: 20, ...q }, signal);
  search = (q: Params, signal?: AbortSignal) =>
    this.call<SearchResult>('GET', 'search', { limit: 20, listing_type: 'All', ...q }, signal);
  replies = (q: Params, signal?: AbortSignal) =>
    this.call<{ replies: NoticeView[] }>('GET', 'user/replies', { limit: 20, sort: 'New', ...q }, signal).then((r) => r.replies);
  mentions = (q: Params, signal?: AbortSignal) =>
    this.call<{ mentions: NoticeView[] }>('GET', 'user/mention', { limit: 20, sort: 'New', ...q }, signal).then((r) => r.mentions);
  messages = (q: Params, signal?: AbortSignal) =>
    this.call<{ private_messages: MessageView[] }>('GET', 'private_message/list', { limit: 20, ...q }, signal).then((r) => r.private_messages);

  // Account
  login = (host: string, username_or_email: string, password: string, totp_2fa_token?: string) =>
    this.call<{ jwt?: string; registration_created: boolean; verify_email_sent: boolean }>(
      'POST', 'user/login', { username_or_email, password, totp_2fa_token }, undefined, host);
  logout = () => this.call<unknown>('POST', 'user/logout');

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

  readReply = (comment_reply_id: number, read: boolean) =>
    this.call<unknown>('POST', 'comment/mark_as_read', { comment_reply_id, read });
  readMention = (person_mention_id: number, read: boolean) =>
    this.call<unknown>('POST', 'user/mention/mark_as_read', { person_mention_id, read });
  readMessage = (private_message_id: number, read: boolean) =>
    this.call<unknown>('POST', 'private_message/mark_as_read', { private_message_id, read });
  readAll = () => this.call<unknown>('POST', 'user/mark_all_as_read');
  sendMessage = (recipient_id: number, content: string) =>
    this.call<{ private_message_view: MessageView }>('POST', 'private_message', { recipient_id, content });

  /** Stores an image on the instance's pict-rs and returns its address. */
  async upload(file: File): Promise<string> {
    const host = this.session.instance();
    const form = new FormData();
    form.append('images[]', file);
    const res = await this.fetch(new URL(`https://${host}/pictrs/image`), {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.session.token()}` },
      body: form,
    });
    const out = await this.read<{ files?: { file: string }[] }>(res);
    if (!out.files?.length) throw new ApiError('', res.status);
    return `https://${host}/pictrs/image/${out.files[0].file}`;
  }
}

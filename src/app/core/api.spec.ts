import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Api } from './api';
import { Session } from './session';

describe('pictures', () => {
  const fetch = vi.fn();
  const picture = new File(['x'], 'a.png', { type: 'image/png' });
  const answer = (status: number, body: unknown) =>
    fetch.mockResolvedValue(new Response(body === null ? null : JSON.stringify(body), { status }));
  let api: Api;

  beforeEach(() => {
    vi.stubGlobal('fetch', fetch);
    const session = { instance: () => 'a.org', token: () => 'tok' };
    TestBed.configureTestingModule({ providers: [{ provide: Session, useValue: session }] });
    api = TestBed.inject(Api);
  });
  afterEach(() => {
    fetch.mockReset();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('sends the picture with the login and returns its address', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    answer(201, { msg: 'ok', files: [{ file: 'b.png' }] });
    expect(await api.upload(picture)).toBe('https://a.org/pictrs/image/b.png');
    const [url, init] = fetch.mock.calls[0];
    expect(String(url)).toBe('https://a.org/pictrs/image');
    expect(init.headers.Authorization).toBe('Bearer tok');
    expect(init.body.get('images[]').name).toBe('a.png');
    expect(timeout).toHaveBeenCalledWith(300_000);
  });
  it('says why a picture was refused', async () => {
    answer(400, { msg: 'Too wide', files: null });
    await expect(api.upload(picture)).rejects.toThrow('The instance refused: Too wide.');
    answer(413, null);
    await expect(api.upload(picture)).rejects.toThrow('too large');
    answer(401, { error: 'incorrect_login' });
    await expect(api.upload(picture)).rejects.toThrow('Your login has expired');
    fetch.mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(api.upload(picture)).rejects.toThrow('may be too large');
  });
  it('deletes a picture with the login', async () => {
    answer(204, null);
    expect(await api.deleteUpload('b.png', 't')).toBe(true);
    const [url, init] = fetch.mock.calls[0];
    expect(String(url)).toBe('https://a.org/pictrs/image/delete/t/b.png');
    expect(init.headers.Authorization).toBe('Bearer tok');
  });
});

describe('listing cache', () => {
  const fetch = vi.fn();
  const post = (id: number, extra: object = {}) => ({ post: { id }, counts: { comments: 2 }, saved: false, hidden: false, read: false, ...extra });
  const listing = { posts: [post(1), post(2)], next_page: 'n2' };
  const token = signal<string | undefined>('tok');
  let api: Api;

  /** Answers each request by its address, and counts the listings read from the instance. */
  const serve = (answers: Record<string, () => Response>) =>
    fetch.mockImplementation((url: URL) => {
      const path = url.pathname.replace('/api/v3/', '');
      return Promise.resolve(answers[path]?.() ?? new Response(JSON.stringify({ success: true })));
    });
  const json = (body: unknown, status = 200) => () => new Response(JSON.stringify(body), { status });
  const reads = () => fetch.mock.calls.filter(([url]) => String(url).includes('post/list')).length;

  beforeEach(() => {
    vi.stubGlobal('fetch', fetch);
    token.set('tok');
    const session = { instance: () => 'a.org', token };
    TestBed.configureTestingModule({ providers: [{ provide: Session, useValue: session }] });
    api = TestBed.inject(Api);
  });
  afterEach(() => {
    fetch.mockReset();
    vi.unstubAllGlobals();
  });

  it('keeps a listing in step with a vote, without reading it again', async () => {
    serve({ 'post/list': json(listing), 'post/like': json({ post_view: post(2, { my_vote: 1 }) }) });
    await api.posts({ sort: 'Hot' });
    await api.votePost(2, 1);
    const again = await api.posts({ sort: 'Hot' });
    expect(again.posts[1]).toMatchObject({ my_vote: 1 });
    expect(reads()).toBe(1);
  });
  it('leaves the listing as it was when the instance refuses a change', async () => {
    serve({ 'post/list': json(listing), 'post/save': json({ error: 'rate_limit_error' }, 400) });
    await api.posts({});
    await expect(api.savePost(1, true)).rejects.toThrow('slow down');
    expect((await api.posts({})).posts[0].saved).toBe(false);
  });
  it('marks posts hidden or read in place', async () => {
    serve({ 'post/list': json(listing) });
    await api.posts({});
    await api.hidePost(1, true);
    await api.readPost(2, true);
    const [first, second] = (await api.posts({})).posts;
    expect(first.hidden).toBe(true);
    expect(second.read).toBe(true);
    expect(reads()).toBe(1);
  });
  it('counts a new comment on its post', async () => {
    serve({ 'post/list': json(listing), comment: json({ comment_view: { post: { id: 1 }, comment: { id: 9 } } }) });
    await api.posts({});
    await api.createComment(1, 'Hello');
    expect((await api.posts({})).posts[0].counts.comments).toBe(3);
  });
  it('reads the listing again after a change that moves posts in or out', async () => {
    serve({ 'post/list': json(listing), 'community/follow': json({ community_view: {} }) });
    await api.posts({});
    await api.blockPerson(5, true);
    await api.posts({});
    await api.follow(3, true);
    await api.posts({});
    await api.createPost({ community_id: 3, name: 'New' });
    await api.posts({});
    expect(reads()).toBe(4);
  });
  it('keeps each login’s listings apart', async () => {
    serve({ 'post/list': json(listing) });
    await api.posts({});
    token.set(undefined);
    await api.posts({});
    token.set('other');
    await api.posts({});
    token.set('tok');
    await api.posts({});
    expect(reads()).toBe(3);
  });
});

import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Api, ApiError } from '../core/api';
import type { PostView, SiteResponse } from '../core/models';
import { Session } from '../core/session';
import { FeedPage } from './feed';

const person = { id: 2, name: 'ada', actor_id: 'https://lemmy.test/u/ada', local: true };
const community = {
  id: 3,
  name: 'books',
  title: 'Books',
  actor_id: 'https://lemmy.test/c/books',
  local: true,
};
const post = (id: number, name: string, extra: object = {}) =>
  ({
    post: { id, name, published: '2026-12-01T12:00:00Z', ap_id: `https://lemmy.test/post/${id}` },
    creator: person,
    community,
    counts: { score: 1, upvotes: 1, downvotes: 0, comments: 0 },
    saved: false,
    read: false,
    hidden: false,
    ...extra,
  }) as unknown as PostView;
/** A member whose account opens on their subscriptions, newest first. */
const memberSite = {
  site_view: { site: { name: 'Test' }, local_site: {}, counts: {} },
  my_user: {
    local_user_view: {
      person,
      local_user: { default_listing_type: 'Subscribed', default_sort_type: 'New' },
    },
    follows: [],
    moderates: [],
  },
} as unknown as SiteResponse;

describe('FeedPage', () => {
  let posts: ReturnType<typeof vi.fn>;
  let session: Session;

  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => null }));
    posts = vi
      .fn()
      .mockResolvedValue({ posts: [post(1, 'First'), post(2, 'Second')], next_page: 'cursor-2' });
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: Api, useValue: { posts, community: vi.fn() } }],
    });
    session = TestBed.inject(Session);
    session.enter('lemmy.test');
  });
  afterEach(() => vi.unstubAllGlobals());

  async function draw(inputs: Record<string, string> = {}) {
    const fixture = TestBed.createComponent(FeedPage);
    for (const [key, value] of Object.entries(inputs)) fixture.componentRef.setInput(key, value);
    await fixture.whenStable();
    return { fixture, host: fixture.nativeElement as HTMLElement };
  }

  it('shows a guest everything, sorted by activity, with a link to the next page', async () => {
    const { host } = await draw();
    expect(posts).toHaveBeenCalledWith(
      expect.objectContaining({ type_: 'All', sort: 'Active' }),
      expect.anything(),
    );
    expect([...host.querySelectorAll('h2 a')].map((a) => a.textContent)).toEqual([
      'First',
      'Second',
    ]);
    expect(host.textContent).toContain('Turn the page');
  });
  it('waits for a member’s site details, then opens on their own listing and sort', async () => {
    session.setToken('lemmy.test', 'tok');
    const { fixture } = await draw();
    expect(posts).not.toHaveBeenCalled();
    session.site.set(memberSite);
    await fixture.whenStable();
    expect(posts).toHaveBeenCalledWith(
      expect.objectContaining({ type_: 'Subscribed', sort: 'New' }),
      expect.anything(),
    );
  });
  it('lets the address choose the listing, sort and page', async () => {
    await draw({ type: 'Local', sort: 'TopDay', page: 'cursor-2' });
    expect(posts).toHaveBeenCalledWith(
      expect.objectContaining({ type_: 'Local', sort: 'TopDay', page_cursor: 'cursor-2' }),
      expect.anything(),
    );
  });
  it('leaves hidden posts out of a member’s list', async () => {
    session.setToken('lemmy.test', 'tok');
    session.site.set(memberSite);
    posts.mockResolvedValue({ posts: [post(1, 'Shown'), post(2, 'Hidden', { hidden: true })] });
    const { host } = await draw();
    expect(host.textContent).toContain('Shown');
    expect(host.textContent).not.toContain('Hidden');
  });
  it('says why the page didn’t arrive, and tries again', async () => {
    posts.mockRejectedValueOnce(new ApiError('offline', 0));
    const { fixture, host } = await draw();
    expect(host.textContent).toContain('The page didn’t arrive');
    expect(host.textContent).toContain('The instance didn’t answer');
    [...host.querySelectorAll('button')].find((b) => b.textContent?.includes('Try again'))!.click();
    await fixture.whenStable();
    expect(host.textContent).toContain('First');
  });
});

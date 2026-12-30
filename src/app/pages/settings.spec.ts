import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Api, ApiError } from '../core/api';
import { Desk } from '../core/desk';
import type { SiteResponse } from '../core/models';
import { Session } from '../core/session';
import { SettingsPage } from './settings';

const site = {
  site_view: { site: { name: 'Test' }, local_site: { enable_nsfw: true } },
  all_languages: [],
  my_user: {
    local_user_view: {
      person: { id: 1, name: 'me' },
      local_user: {
        show_read_posts: false,
        show_bot_accounts: true,
        default_listing_type: 'All',
        default_sort_type: 'Active',
      },
      local_user_vote_display_mode: {
        score: false,
        upvotes: true,
        downvotes: true,
        upvote_percentage: false,
      },
    },
    discussion_languages: [],
    follows: [],
    moderates: [],
  },
} as unknown as SiteResponse;

describe('SettingsPage', () => {
  let saveSettings: ReturnType<typeof vi.fn>;
  let session: Session;

  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => null }));
    saveSettings = vi.fn().mockResolvedValue({ success: true });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: Api, useValue: { saveSettings, instances: vi.fn().mockResolvedValue([]) } },
      ],
    });
    session = TestBed.inject(Session);
    session.enter('lemmy.test');
  });
  afterEach(() => vi.unstubAllGlobals());

  async function draw(show?: string) {
    const fixture = TestBed.createComponent(SettingsPage);
    if (show) fixture.componentRef.setInput('show', show);
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;
    const box = (title: string) =>
      [...host.querySelectorAll('label')]
        .find((l) => l.textContent?.trim().startsWith(title))!
        .querySelector('input')!;
    const tick = async (title: string) => {
      box(title).click();
      await fixture.whenStable();
    };
    return { fixture, host, box, tick };
  }
  const member = () => {
    session.setToken('lemmy.test', 'tok');
    session.site.set(site);
  };
  /** Lets queued saves reach the instance and come back. */
  const settle = () => new Promise((r) => setTimeout(r));

  it('keeps reading settings in this browser, and asks a guest to log in for the rest', async () => {
    const reading = await draw();
    expect(reading.host.textContent).toContain('Kept in this browser only.');
    const feeds = await draw('feeds');
    expect(feeds.host.textContent).toContain('These settings belong to an account.');
    expect(feeds.host.querySelector('a.btn')?.textContent).toContain('Log in');
  });
  it('remembers the text size in this browser', async () => {
    const { host, fixture } = await draw();
    const size = host.querySelector<HTMLInputElement>('#size')!;
    size.value = '22';
    size.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(JSON.parse(localStorage.getItem('paper.prefs')!).size).toBe(22);
  });
  it('saves an account setting at once, with the vote tallies the instance expects', async () => {
    member();
    const { box, tick } = await draw('feeds');
    await tick('Show posts you have read');
    expect(box('Show posts you have read').checked).toBe(true);
    await settle();
    expect(saveSettings).toHaveBeenCalledWith({
      show_read_posts: true,
      show_scores: false,
      show_upvotes: true,
      show_downvotes: true,
      show_upvote_percentage: false,
    });
    expect(session.settings()?.show_read_posts).toBe(true);
  });
  it('puts a setting back, and says why, when the instance refuses it', async () => {
    member();
    // Like a real request, the refusal comes back after the page has shown the change.
    saveSettings.mockImplementationOnce(
      () =>
        new Promise((_, refuse) => setTimeout(() => refuse(new ApiError('rate_limit_error', 429)))),
    );
    const { box, tick, fixture } = await draw('feeds');
    await tick('Show posts you have read');
    expect(box('Show posts you have read').checked).toBe(true);
    await settle();
    await settle();
    await fixture.whenStable();
    expect(box('Show posts you have read').checked).toBe(false);
    expect(TestBed.inject(Desk).slip()?.text).toContain('slow down');
  });
  it('sends quick changes one after another, in the order they were made', async () => {
    member();
    let finish!: () => void;
    saveSettings.mockImplementationOnce(() => new Promise<void>((r) => (finish = r)));
    const { tick } = await draw('feeds');
    await tick('Show posts you have read');
    await tick('Show posts and comments by bots');
    await settle();
    expect(saveSettings).toHaveBeenCalledTimes(1);
    finish();
    await settle();
    expect(saveSettings).toHaveBeenCalledTimes(2);
    expect(saveSettings.mock.calls[0][0]).toMatchObject({ show_read_posts: true });
    expect(saveSettings.mock.calls[1][0]).toMatchObject({ show_bot_accounts: false });
  });
});

import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Api } from '../core/api';
import { Desk } from '../core/desk';
import type { SiteResponse } from '../core/models';
import { Session } from '../core/session';
import { SubmitPage } from './submit';

const NEW = 'paper.draft.lemmy.test.new';
const books = {
  community_view: {
    community: { id: 3, name: 'books', title: 'Books', posting_restricted_to_mods: false },
    counts: { subscribers: 10 },
  },
  moderators: [],
};
const site = {
  site_view: { site: { name: 'Test' }, local_site: {} },
  all_languages: [],
  my_user: {
    local_user_view: { person: { id: 1, name: 'me' }, local_user: {} },
    discussion_languages: [],
  },
} as unknown as SiteResponse;

describe('SubmitPage drafts', () => {
  let api: Record<string, ReturnType<typeof vi.fn>>;
  let session: Session;

  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => null }));
    api = {
      community: vi.fn().mockResolvedValue(books),
      search: vi.fn().mockResolvedValue({ communities: [] }),
      createPost: vi.fn().mockResolvedValue({ post: { id: 42 } }),
      editPost: vi.fn(),
      post: vi.fn().mockResolvedValue({
        post_view: {
          post: { id: 7, name: 'Old title', body: 'Old text', nsfw: false, language_id: 0 },
        },
      }),
    };
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: Api, useValue: api }],
    });
    session = TestBed.inject(Session);
    session.enter('lemmy.test');
    session.setToken('lemmy.test', 'tok');
    session.site.set(site);
  });
  afterEach(() => vi.unstubAllGlobals());

  async function draw(inputs: Record<string, string> = {}) {
    const fixture = TestBed.createComponent(SubmitPage);
    for (const [key, value] of Object.entries(inputs)) fixture.componentRef.setInput(key, value);
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;
    const type = async (selector: string, value: string) => {
      const field = host.querySelector<HTMLInputElement>(selector)!;
      field.value = value;
      field.dispatchEvent(new Event('input'));
      await fixture.whenStable();
    };
    const press = async (label: string) => {
      [...host.querySelectorAll('button')]
        .find((b) => b.textContent?.trim().startsWith(label))!
        .click();
      await fixture.whenStable();
    };
    return { fixture, host, type, press };
  }
  const kept = (key = NEW) => JSON.parse(localStorage.getItem(key) ?? 'null');

  it('keeps what is typed on this device, and offers it back next time', async () => {
    const first = await draw();
    await first.type('#title', 'A walk by the river');
    expect(kept()).toMatchObject({ title: 'A walk by the river' });
    expect(first.host.textContent).toContain('Draft kept on this device');

    const again = await draw();
    expect(again.host.querySelector<HTMLInputElement>('#title')!.value).toBe('A walk by the river');
    expect(again.host.textContent).toContain('Here is the draft you left.');
  });
  it('drops the draft once the page is back as it started', async () => {
    const { type } = await draw();
    await type('#title', 'Oops');
    await type('#title', '');
    expect(kept()).toBeNull();
  });
  it('asks before starting afresh, then forgets the draft', async () => {
    localStorage.setItem(NEW, JSON.stringify({ title: 'Half a thought' }));
    const { host, press, fixture } = await draw();
    await press('Start afresh');
    const desk = TestBed.inject(Desk);
    expect(desk.question()?.title).toBe('Discard this draft?');
    desk.answer('');
    await new Promise((r) => setTimeout(r)); // The page picks up the answer.
    await fixture.whenStable();
    expect(kept()).toBeNull();
    expect(host.querySelector<HTMLInputElement>('#title')!.value).toBe('');
  });
  it('points out what is missing instead of publishing', async () => {
    const { host, press } = await draw();
    await press('Publish');
    expect(host.textContent).toContain('Choose a community for your post.');
    expect(host.textContent).toContain('Give your post a title of at least three letters.');
    expect(api['createPost']).not.toHaveBeenCalled();
  });
  it('publishes, clears the draft and opens the new post', async () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const { type, press } = await draw({ c: 'books' });
    await type('#title', 'A walk by the river');
    await press('Publish');
    expect(api['createPost']).toHaveBeenCalledWith(
      expect.objectContaining({ community_id: 3, name: 'A walk by the river' }),
    );
    expect(kept()).toBeNull();
    expect(navigate).toHaveBeenCalledWith(['/', 'lemmy.test', 'post', 42], { replaceUrl: true });
  });
  it('keeps unsaved changes to a post apart from new drafts', async () => {
    const { host, type } = await draw({ id: '7' });
    expect(host.querySelector<HTMLInputElement>('#title')!.value).toBe('Old title');
    await type('#title', 'New title');
    expect(kept('paper.draft.lemmy.test.7')).toMatchObject({
      title: 'New title',
      body: 'Old text',
    });
    expect(kept()).toBeNull();
  });
});

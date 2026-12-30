import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { CommentView } from '../core/models';
import { Session } from '../core/session';
import type { CommentNode } from '../core/util';
import { CommentItem } from './comment';

const person = (id: number, name: string) => ({
  id,
  name,
  actor_id: `https://lemmy.test/u/${name}`,
  local: true,
});
const comment = (id: number, path: string, published: string, by = person(2, 'ada')) =>
  ({
    comment: {
      id,
      path,
      published,
      content: `Comment ${id}`,
      deleted: false,
      removed: false,
      distinguished: false,
    },
    creator: by,
    post: { id: 1, creator_id: 9, locked: false },
    community: { id: 3, name: 'books', actor_id: 'https://lemmy.test/c/books', local: true },
    counts: { score: 1, upvotes: 1, downvotes: 0, child_count: 1 },
    creator_is_moderator: false,
    creator_is_admin: false,
    saved: false,
  }) as unknown as CommentView;

async function draw(since?: string) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      {
        provide: Session,
        useValue: {
          avatars: () => false,
          canModerate: () => false,
          downvotes: () => true,
          instance: () => 'lemmy.test',
          knownHosts: () => [],
          linkTarget: () => null,
          loggedIn: () => true,
          myId: () => 1,
          settings: () => null,
          tallies: () => ({
            score: true,
            upvotes: false,
            downvotes: false,
            upvote_percentage: false,
          }),
          to: (...parts: unknown[]) => ['/', ...parts],
        },
      },
    ],
  });
  const reply = { view: comment(11, '0.10.11', '2026-12-02T12:00:00Z'), children: [], missing: 0 };
  const node: CommentNode = {
    view: comment(10, '0.10', '2026-12-01T12:00:00Z'),
    children: [reply],
    missing: 0,
  } as unknown as CommentNode;
  const fixture = TestBed.createComponent(CommentItem);
  fixture.componentRef.setInput('node', node);
  if (since) fixture.componentRef.setInput('since', since);
  await fixture.whenStable();
  return { fixture, host: fixture.nativeElement as HTMLElement };
}

describe('CommentItem', () => {
  it('marks the comments written since the last visit', async () => {
    const { host } = await draw('2026-12-02T00:00:00Z');
    const tags = [...host.querySelectorAll('article')].map((a) =>
      a.textContent!.includes('new since your last visit'),
    );
    expect(tags).toEqual([false, true]);
  });
  it('makes each comment a stop for J and K, and marks the top-level ones', async () => {
    const { host } = await draw();
    expect([...host.querySelectorAll('article')].map((a) => a.getAttribute('data-entry'))).toEqual([
      'top',
      '',
    ]);
  });
  it('folds the thread from its line, and from X on the keyboard', async () => {
    const { fixture, host } = await draw();
    host.querySelector<HTMLButtonElement>('button[title^="Fold the thread"]')!.click();
    await fixture.whenStable();
    expect(host.textContent).toContain('1 reply folded away');
    host
      .querySelector('article')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'x', bubbles: true }));
    await fixture.whenStable();
    expect(host.textContent).toContain('Comment 11');
  });
});

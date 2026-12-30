import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Api } from './api';
import { Desk } from './desk';
import type { PostView } from './models';
import { Session } from './session';

function setUp() {
  const calls: [number, boolean][] = [];
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: Session, useValue: { loggedIn: () => true } },
      {
        provide: Api,
        useValue: { hidePost: async (id: number, hidden: boolean) => calls.push([id, hidden]) },
      },
    ],
  });
  return { desk: TestBed.inject(Desk), calls };
}
const view = { post: { id: 7 }, hidden: false } as unknown as PostView;

describe('Desk slips', () => {
  it('offers to undo hiding a post, and the undo shows it again', async () => {
    const { desk, calls } = setUp();
    let shown = view;
    await desk.hidePost(view, (v) => (shown = v));
    expect(shown.hidden).toBe(true);
    expect(desk.slip()?.text).toBe('Hidden from your lists.');
    desk.undo();
    await new Promise((r) => setTimeout(r));
    expect(calls).toEqual([
      [7, true],
      [7, false],
    ]);
    expect(shown.hidden).toBe(false);
  });
  it('keeps the slip up while it is held', () => {
    vi.useFakeTimers();
    const { desk } = setUp();
    desk.say('Done.', false, () => null);
    desk.hold();
    vi.advanceTimersByTime(20_000);
    expect(desk.slip()?.text).toBe('Done.');
    desk.release();
    vi.advanceTimersByTime(8_000);
    expect(desk.slip()).toBeNull();
    vi.useRealTimers();
  });
});

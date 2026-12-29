import { TestBed } from '@angular/core/testing';
import { Session } from '../core/session';
import { Vote } from './vote';

const SHOWN = { score: false, upvotes: true, downvotes: true, upvote_percentage: false };
async function draw(split: boolean, downvotes = true, tallies = SHOWN) {
  TestBed.configureTestingModule({ providers: [{ provide: Session, useValue: { downvotes: () => downvotes, tallies: () => tallies } }] });
  const fixture = TestBed.createComponent(Vote);
  fixture.componentRef.setInput('counts', { score: 9, upvotes: 12, downvotes: 3 });
  fixture.componentRef.setInput('split', split);
  await fixture.whenStable();
  const host = fixture.nativeElement as HTMLElement;
  return { text: host.textContent!.replace(/\s+/g, ' ').trim(), labels: [...host.querySelectorAll('button')].map((b) => b.getAttribute('aria-label')) };
}

describe('Vote', () => {
  it('prints upvotes and downvotes separately on posts', async () => {
    const { text, labels } = await draw(true);
    expect(text).toMatch(/^12 ?3$/);
    expect(labels).toEqual(['Upvote, 12 upvotes', 'Downvote, 3 downvotes']);
  });
  it('prints one score on comments', async () => {
    expect((await draw(false)).text).toBe('9 points');
  });
  it('hides downvotes where the instance has turned them off', async () => {
    expect((await draw(true, false)).labels).toEqual(['Upvote, 12 upvotes']);
  });
  it('prints only the tallies the account asks for', async () => {
    const { text, labels } = await draw(true, true, { score: false, upvotes: false, downvotes: false, upvote_percentage: true });
    expect(text).toBe('80% upvoted');
    expect(labels).toEqual(['Upvote', 'Downvote']);
  });
  it('hides the comment score when every tally is off', async () => {
    expect((await draw(false, true, { score: false, upvotes: false, downvotes: false, upvote_percentage: false })).text).toBe('');
  });
});

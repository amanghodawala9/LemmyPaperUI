import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Api } from '../core/api';
import { Desk } from '../core/desk';
import type { SiteResponse } from '../core/models';
import { Session } from '../core/session';
import { SignupPage } from './signup';

const siteWith = (local_site: object) =>
  ({ site_view: { site: { name: 'Test' }, local_site }, all_languages: [] }) as unknown as SiteResponse;

describe('SignupPage', () => {
  let api: Record<string, ReturnType<typeof vi.fn>>;
  let session: Session;

  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => null }));
    api = {
      captcha: vi.fn().mockResolvedValue({ uuid: 'u1', png: '', wav: '' }),
      register: vi.fn().mockResolvedValue({ jwt: 'tok', registration_created: false, verify_email_sent: false }),
    };
    TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: Api, useValue: api }] });
    session = TestBed.inject(Session);
    session.enter('lemmy.test');
    vi.spyOn(TestBed.inject(Desk), 'refreshSite').mockResolvedValue(undefined);
  });
  afterEach(() => vi.unstubAllGlobals());

  async function draw(local_site: object) {
    session.site.set(siteWith(local_site));
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(SignupPage);
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;
    const fill = (fields: Record<string, string>) => {
      for (const [id, value] of Object.entries(fields)) host.querySelector<HTMLInputElement>(`#${id}`)!.value = value;
    };
    const send = async () => {
      host.querySelector('#user')!.closest('form')!.dispatchEvent(new Event('submit'));
      await fixture.whenStable();
    };
    return { host, fill, send, navigate };
  }
  const account = { user: 'ann', pass: 'long enough', again: 'long enough' };

  it('offers the instances at once and opens sign-up on the chosen one', async () => {
    const { host, navigate } = await draw({ registration_mode: 'Open' });
    [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'lemmy.world')!.click();
    expect(navigate).toHaveBeenCalledWith(['/', 'lemmy.world', 'signup']);
  });
  it('offers no choice when the instance is locked', async () => {
    session.config.update((c) => ({ ...c, lockInstance: true }));
    const { host } = await draw({ registration_mode: 'Open' });
    expect(host.querySelector('app-instance-picker')).toBeNull();
  });
  it('logs the new member in when the instance is open', async () => {
    const { fill, send, navigate } = await draw({ registration_mode: 'Open' });
    fill(account);
    await send();
    expect(api['register']).toHaveBeenCalledWith(expect.objectContaining({ username: 'ann', password: 'long enough' }));
    expect(session.token()).toBe('tok');
    expect(navigate).toHaveBeenCalledWith(['/', 'lemmy.test'], { replaceUrl: true });
  });
  it('sends the application and the captcha, then says what happens next', async () => {
    api['register'].mockResolvedValue({ registration_created: true, verify_email_sent: true });
    const { host, fill, send } = await draw({ registration_mode: 'RequireApplication', captcha_enabled: true });
    fill({ ...account, why: 'I like books', letters: 'abc' });
    await send();
    expect(api['register']).toHaveBeenCalledWith(
      expect.objectContaining({ answer: 'I like books', captcha_uuid: 'u1', captcha_answer: 'abc' }),
    );
    expect(session.token()).toBeUndefined();
    expect(host.querySelector('[role=status].mt-5')?.textContent).toMatch(/email.*admin will read/);
  });
  it('sends nothing when the passwords differ', async () => {
    const { host, fill, send } = await draw({ registration_mode: 'Open' });
    fill({ ...account, again: 'something else' });
    await send();
    expect(api['register']).not.toHaveBeenCalled();
    expect(host.querySelector('[role=alert]')).not.toBeNull();
  });
  it('shows no form when the instance is closed', async () => {
    const { host } = await draw({ registration_mode: 'Closed' });
    expect(host.querySelector('#user')).toBeNull();
    expect(host.textContent).toContain('isn’t taking new accounts');
  });
});

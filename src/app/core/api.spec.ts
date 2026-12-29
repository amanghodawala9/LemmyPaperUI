import { TestBed } from '@angular/core/testing';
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

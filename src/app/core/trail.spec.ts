import { Location } from '@angular/common';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Api } from './api';
import { Session } from './session';
import { Trail, feedCommunity, isFeed, measure, where } from './trail';
import { PostPage } from '../pages/post';
import { Pager } from '../ui/pager';

@Component({ template: '' })
class Blank {}

const routes = [
  {
    path: ':host',
    children: [
      { path: '', pathMatch: 'full' as const, component: Blank },
      { path: 'c/:name', component: Blank },
      { path: 'post/:id', component: Blank },
      { path: 'comment/:id', component: Blank },
      { path: 'search', component: Blank },
    ],
  },
];

describe('isFeed', () => {
  it('knows the front page and community pages from the rest', () => {
    expect(isFeed('/lemmy.test')).toBe(true);
    expect(isFeed('/lemmy.test?type=Local&sort=New')).toBe(true);
    expect(isFeed('/lemmy.test/c/books@lemmy.ml?page=abc&n=2')).toBe(true);
    expect(isFeed('/lemmy.test/post/1')).toBe(false);
    expect(isFeed('/lemmy.test/c/books/edit')).toBe(false);
    expect(isFeed('/lemmy.test/search?q=c')).toBe(false);
    expect(isFeed('/')).toBe(false);
    expect(feedCommunity('/lemmy.test/c/books@lemmy.ml?n=2')).toBe('books@lemmy.ml');
    expect(feedCommunity('/lemmy.test?n=2')).toBeUndefined();
  });
});

describe('finding the place again', () => {
  const box = (top: number, height = 100) => ({ top, bottom: top + height }) as DOMRect;
  let list: HTMLElement;
  const post = (id: number, top: number) => {
    const el = document.createElement('div');
    el.dataset['spot'] = String(id);
    el.getBoundingClientRect = () => box(top);
    list.append(el);
    return el;
  };

  beforeEach(() => {
    list = document.createElement('div');
    document.body.append(list);
  });
  afterEach(() => {
    list.remove();
    vi.unstubAllGlobals();
  });

  it('notes the post at the top of the screen and the one the reader opened', () => {
    vi.stubGlobal('scrollY', 900);
    post(1, -150);
    post(2, 40);
    const opened = document.createElement('a');
    opened.href = '#';
    post(3, 300).append(opened);
    opened.focus();
    expect(measure(list)).toEqual({ y: 900, post: 2, offset: 40, opened: 3 });
  });
  it('needs no post at the very top', () => {
    post(1, 0);
    expect(measure(list)).toEqual({ y: 0, opened: undefined });
  });
  it('puts the same post back at the same height, even when the page above it has changed', () => {
    vi.stubGlobal('scrollY', 0);
    post(1, 200);
    post(2, 1300);
    expect(where({ y: 900, post: 2, offset: 40 }, list)).toBe(1260);
  });
  it('waits for the list, then falls back to the same distance down when the post has gone', () => {
    vi.stubGlobal('innerHeight', 800);
    Object.defineProperty(document.documentElement, 'scrollHeight', { configurable: true, value: 3000 });
    expect(where({ y: 900, post: 7, offset: 40 }, list)).toBeUndefined();
    post(1, 0);
    expect(where({ y: 900, post: 7, offset: 40 }, list)).toBe(900);
    expect(where({ y: 2500 }, list)).toBeUndefined();
  });
});

describe('Trail', () => {
  let router: Router;
  let trail: Trail;
  const go = vi.fn();

  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => null }));
    // The post itself never matters here; the way back is drawn before it arrives, and without it.
    const missing = () => Promise.reject(new Error('Not here.'));
    TestBed.configureTestingModule({
      providers: [provideRouter(routes), { provide: Api, useValue: { post: missing, comments: missing } }],
    });
    TestBed.inject(Session).enter('lemmy.test');
    router = TestBed.inject(Router);
    trail = TestBed.inject(Trail);
    go.mockReset();
    vi.spyOn(TestBed.inject(Location), 'historyGo').mockImplementation(go);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('goes back through the history to the list the post was opened from', async () => {
    await router.navigateByUrl('/lemmy.test/c/books?sort=New');
    await router.navigateByUrl('/lemmy.test/post/1');
    await router.navigateByUrl('/lemmy.test/post/1?comment=5');
    expect(trail.target()).toBe('/lemmy.test/c/books?sort=New');
    trail.back();
    expect(go).toHaveBeenCalledWith(-2);
  });
  it('counts a replaced page as no step at all', async () => {
    await router.navigateByUrl('/lemmy.test?n=2&page=abc');
    await router.navigateByUrl('/lemmy.test/comment/9');
    await router.navigateByUrl('/lemmy.test/post/1?comment=9', { replaceUrl: true });
    trail.back();
    expect(go).toHaveBeenCalledWith(-1);
  });
  it('opens the front page for a post opened from outside, as a way back', async () => {
    await router.navigateByUrl('/lemmy.test/post/1');
    expect(trail.target()).toBe('/lemmy.test');
    trail.back();
    await vi.waitFor(() => expect(router.url).toBe('/lemmy.test'));
    expect(go).not.toHaveBeenCalled();
    expect(trail.returning).toBe(true);
  });
  it('opens the last list read in this tab when the post came from somewhere else', async () => {
    await router.navigateByUrl('/lemmy.test/c/books');
    await router.navigateByUrl('/lemmy.test/search?q=tea');
    await router.navigateByUrl('/lemmy.test/post/1');
    expect(trail.target()).toBe('/lemmy.test/c/books');
  });
  it('remembers where the reader was in each list', async () => {
    vi.stubGlobal('scrollY', 640);
    await router.navigateByUrl('/lemmy.test/c/books');
    await router.navigateByUrl('/lemmy.test/post/1');
    expect(trail.spot('/lemmy.test/c/books')).toEqual({ y: 640, opened: undefined });
    expect(trail.returning).toBe(false);
  });
  it('knows whether the page behind is one of its own', async () => {
    await router.navigateByUrl('/lemmy.test?n=2&page=abc');
    expect(trail.behind()).toBe(false);
    await router.navigateByUrl('/lemmy.test?n=3&page=def');
    expect(trail.behind()).toBe(true);
  });

  it('gives the post page a way back named after the community', async () => {
    await router.navigateByUrl('/lemmy.test/c/books@lemmy.ml');
    await router.navigateByUrl('/lemmy.test/post/1');
    const fixture = TestBed.createComponent(PostPage);
    fixture.componentRef.setInput('id', '1');
    await fixture.whenStable();
    const link = (fixture.nativeElement as HTMLElement).querySelector('a')!;
    expect(link.textContent?.trim()).toBe('Back to books');
    expect(link.getAttribute('href')).toContain('/lemmy.test/c/books@lemmy.ml');
    link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
    expect(go).toHaveBeenCalledWith(-1);
  });
  it('offers the front page on a post opened from outside', async () => {
    await router.navigateByUrl('/lemmy.test/post/1');
    const fixture = TestBed.createComponent(PostPage);
    fixture.componentRef.setInput('id', '1');
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).querySelector('a')!.textContent?.trim()).toBe('Back to the front page');
  });

  it('turns back a page only when the page behind is the app’s own', async () => {
    await router.navigateByUrl('/lemmy.test?n=2&page=abc');
    const fixture = TestBed.createComponent(Pager);
    fixture.componentRef.setInput('page', 2);
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;
    expect(host.textContent).toContain('First page');
    await router.navigateByUrl('/lemmy.test?n=3&page=def');
    fixture.componentRef.setInput('page', 3);
    await fixture.whenStable();
    expect(host.textContent).not.toContain('First page');
    expect(host.querySelector('button')?.textContent).toContain('Back');
  });
});

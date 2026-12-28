import { effect, inject } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { Session } from './session';

/** Keeps the browser tab named after the page. Call from a field initialiser. */
export function pageTitle(name: () => string | undefined): void {
  const title = inject(Title);
  const session = inject(Session);
  effect(() => {
    const site = session.config().title || session.site()?.site_view.site.name || session.instance();
    const page = name();
    title.setTitle(page ? `${page} — ${site}` : site);
  });
}
export const pageNumber = (value: string | number | undefined): number => Math.max(1, Math.trunc(Number(value)) || 1);

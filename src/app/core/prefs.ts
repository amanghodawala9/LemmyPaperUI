import { Injectable, effect, signal } from '@angular/core';
import type { COMMENT_SORTS } from './models';

/** Paper stocks, in the order they are offered. Their colours are in styles.css. */
export const PAPERS = [
  { id: 'auto', name: 'Follow my device', note: 'Cream by day, Lamplight by night', dark: false },
  { id: 'paper', name: 'Cream', note: 'Warm, soft and a little rough', dark: false },
  { id: 'parchment', name: 'Parchment', note: 'Aged and golden, darker at the edges', dark: false },
  { id: 'sepia', name: 'Sepia', note: 'Brown ink on tan, as on an e-reader', dark: false },
  { id: 'linen', name: 'Linen', note: 'Crisp writing paper with a faint woven line', dark: false },
  { id: 'newsprint', name: 'Newsprint', note: 'Cool grey, like the morning edition', dark: false },
  { id: 'salmon', name: 'Salmon', note: 'The pink of the financial pages', dark: false },
  { id: 'ledger', name: 'Ledger', note: 'Pale green, from the account book', dark: false },
  { id: 'kraft', name: 'Kraft', note: 'Brown wrapping paper, strong and fibrous', dark: false },
  {
    id: 'eink',
    name: 'E-reader',
    note: 'Pure black on white, for real e-ink screens',
    dark: false,
  },
  { id: 'night', name: 'Lamplight', note: 'Pale ink on dark paper, warm at the top', dark: true },
  { id: 'charcoal', name: 'Charcoal', note: 'White ink on soft charcoal card', dark: true },
  { id: 'blueprint', name: 'Blueprint', note: 'Chalky lines on deep blue', dark: true },
  { id: 'carbon', name: 'Carbon', note: 'Near black, with a violet cast', dark: true },
] as const;

/** Typefaces, in the order they are offered. Their font stacks are in styles.css. */
export const TYPEFACES = [
  { id: 'book', name: 'Book', note: 'Literata, drawn for long reading on e-readers' },
  { id: 'journal', name: 'Journal', note: 'Source Serif, crisp and even' },
  { id: 'slab', name: 'Slab', note: 'Bitter, sturdy, with square serifs' },
  { id: 'gazette', name: 'Gazette', note: 'Libre Franklin, a newspaper sans-serif' },
  { id: 'legible', name: 'Legible', note: 'Atkinson Hyperlegible, no two characters alike' },
  { id: 'mono', name: 'Teleprinter', note: 'IBM Plex Mono, figures in even columns' },
  { id: 'typewriter', name: 'Typewriter', note: 'Courier Prime' },
  { id: 'plain', name: 'Plain', note: 'Your device’s own sans-serif' },
] as const;

export interface Prefs {
  theme: (typeof PAPERS)[number]['id'];
  font: (typeof TYPEFACES)[number]['id'];
  size: number;
  grain: boolean;
  images: 'ink' | 'colour';
  thumbnails: boolean;
  excerpts: boolean;
  spacing: 'roomy' | 'close';
  commentSort: (typeof COMMENT_SORTS)[number][0];
  hideNsfw: boolean;
  shortcuts: boolean;
}
export const DEFAULT_PREFS: Prefs = {
  theme: 'auto',
  font: 'book',
  size: 18,
  grain: true,
  images: 'ink',
  thumbnails: true,
  excerpts: true,
  spacing: 'roomy',
  commentSort: 'Hot',
  hideNsfw: true,
  shortcuts: true,
};
const KEY = 'paper.prefs';

export function readJson<T>(key: string, fallback: T): T {
  try {
    return { ...fallback, ...JSON.parse(localStorage.getItem(key) ?? '{}') };
  } catch {
    return fallback;
  }
}
export function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage may be full or blocked; the choice then lasts for this visit only.
  }
}

@Injectable({ providedIn: 'root' })
export class PrefsStore {
  readonly value = signal(readJson<Prefs>(KEY, DEFAULT_PREFS));
  private readonly systemDark = matchMedia('(prefers-color-scheme: dark)');
  private readonly dark = signal(this.systemDark.matches);

  constructor() {
    this.systemDark.addEventListener('change', (e) => this.dark.set(e.matches));
    effect(() => {
      const p = this.value();
      const root = document.documentElement;
      root.dataset['theme'] = p.theme === 'auto' ? (this.dark() ? 'night' : 'paper') : p.theme;
      root.dataset['font'] = p.font;
      root.dataset['images'] = p.images;
      root.dataset['spacing'] = p.spacing;
      root.dataset['grain'] = String(p.grain);
      // A percentage keeps the reader's own browser font size in play.
      root.style.fontSize = `${(p.size / 16) * 100}%`;
      const paper = getComputedStyle(root).getPropertyValue('--paper').trim();
      if (paper) document.querySelector('meta[name=theme-color]')?.setAttribute('content', paper);
      writeJson(KEY, p);
    });
  }
  set<K extends keyof Prefs>(key: K, value: Prefs[K]): void {
    this.value.update((p) => ({ ...p, [key]: value }));
  }
}

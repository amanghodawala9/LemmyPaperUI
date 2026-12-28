import { Injectable, computed, signal } from '@angular/core';
import type { SiteResponse, UnreadCount } from './models';
import { readJson, writeJson } from './prefs';
import { cleanHost } from './util';

interface AppConfig {
  title: string;
  defaultInstance: string;
  lockInstance: boolean;
  suggestedInstances: string[];
}
interface Stored {
  last: string;
  /** Login tokens by instance host. A token is only ever sent to its own host. */
  tokens: Record<string, string>;
}
const KEY = 'paper.session';

@Injectable({ providedIn: 'root' })
export class Session {
  readonly config = signal<AppConfig>({
    title: '',
    defaultInstance: 'lemmy.world',
    lockInstance: false,
    suggestedInstances: ['lemmy.world', 'lemmy.ml'],
  });
  private readonly stored = signal(readJson<Stored>(KEY, { last: '', tokens: {} }));
  readonly instance = signal('lemmy.world');
  readonly token = computed<string | undefined>(() => this.stored().tokens[this.instance()]);
  readonly site = signal<SiteResponse | null>(null);
  readonly siteError = signal<string | null>(null);
  readonly unread = signal<UnreadCount>({ replies: 0, mentions: 0, private_messages: 0 });

  readonly me = computed(() => this.site()?.my_user);
  readonly myId = computed(() => this.me()?.local_user_view.person.id);
  readonly loggedIn = computed(() => !!this.token());
  readonly downvotes = computed(() => this.site()?.site_view.local_site.enable_downvotes !== false);
  readonly unreadTotal = computed(() => {
    const u = this.unread();
    return u.replies + u.mentions + u.private_messages;
  });
  readonly knownHosts = computed(() => new Set([this.instance(), ...this.config().suggestedInstances]));

  async loadConfig(): Promise<void> {
    try {
      const res = await fetch(new URL('config.json', document.baseURI), { cache: 'no-cache' });
      if (res.ok) {
        const raw = (await res.json()) as Partial<AppConfig>;
        this.config.update((c) => ({ ...c, ...raw }));
      }
    } catch {
      // No config file: the built-in defaults are fine.
    }
    this.instance.set(this.home());
  }
  /** The instance to open when the address does not name one. */
  home(): string {
    const { defaultInstance, lockInstance } = this.config();
    const fallback = cleanHost(defaultInstance) ?? 'lemmy.world';
    return lockInstance ? fallback : (cleanHost(this.stored().last) ?? fallback);
  }
  enter(host: string): void {
    if (host !== this.instance()) {
      this.site.set(null);
      this.unread.set({ replies: 0, mentions: 0, private_messages: 0 });
      this.instance.set(host);
    }
    this.save({ last: host });
  }
  setToken(host: string, token: string | null): void {
    const tokens = { ...this.stored().tokens };
    if (token) tokens[host] = token;
    else delete tokens[host];
    this.save({ tokens });
  }
  /** Router commands for a page on the current instance. */
  to(...parts: (string | number)[]): (string | number)[] {
    return ['/', this.instance(), ...parts];
  }
  private save(patch: Partial<Stored>): void {
    this.stored.update((s) => ({ ...s, ...patch }));
    writeJson(KEY, this.stored());
  }
}

import { Injectable, computed, inject, signal } from '@angular/core';
import type { SiteResponse, UnreadCount, UserSettings } from './models';
import { PrefsStore, readJson, writeJson } from './prefs';
import { withSettings } from './settings';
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
  private readonly prefs = inject(PrefsStore);
  readonly config = signal<AppConfig>({
    title: '',
    defaultInstance: 'programming.dev',
    lockInstance: false,
    suggestedInstances: ['programming.dev', 'lemmy.world', 'lemmy.ml'],
  });
  private readonly stored = signal(readJson<Stored>(KEY, { last: '', tokens: {} }));
  readonly instance = signal('programming.dev');
  readonly token = computed<string | undefined>(() => this.stored().tokens[this.instance()]);
  readonly site = signal<SiteResponse | null>(null);
  readonly siteError = signal<string | null>(null);
  readonly unread = signal<UnreadCount>({ replies: 0, mentions: 0, private_messages: 0 });

  readonly me = computed(() => this.site()?.my_user);
  readonly myId = computed(() => this.me()?.local_user_view.person.id);
  /** The member's own Lemmy settings, once the instance has sent them. */
  readonly settings = computed(() => this.me()?.local_user_view.local_user);
  /** NSFW pictures are covered: by the account's setting for members, by this browser's for guests. */
  readonly veil = computed(() => this.settings()?.blur_nsfw ?? this.prefs.value().hideNsfw);
  readonly avatars = computed(() => this.settings()?.show_avatars !== false);
  readonly linkTarget = computed(() => (this.settings()?.open_links_in_new_tab === false ? null : '_blank'));
  readonly tallies = computed(
    () => this.me()?.local_user_view.local_user_vote_display_mode ?? { score: false, upvotes: true, downvotes: true, upvote_percentage: false },
  );
  /** Instances this browser holds a login for. */
  readonly savedHosts = computed(() => Object.keys(this.stored().tokens));
  readonly admin = computed(() => !!this.settings()?.admin);
  private readonly moderated = computed(() => new Set(this.me()?.moderates?.map((m) => m.community.id)));
  readonly moderator = computed(() => this.admin() || this.moderated().size > 0);
  readonly reports = signal(0);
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
    const fallback = cleanHost(defaultInstance) ?? 'programming.dev';
    return lockInstance ? fallback : (cleanHost(this.stored().last) ?? fallback);
  }
  enter(host: string): void {
    if (host !== this.instance()) {
      this.site.set(null);
      this.unread.set({ replies: 0, mentions: 0, private_messages: 0 });
      this.reports.set(0);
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
  canModerate(communityId: number): boolean {
    return this.admin() || this.moderated().has(communityId);
  }
  /** Shows a settings change at once, before the instance has confirmed it. */
  patchSettings(patch: UserSettings): void {
    this.site.update((site) => (site?.my_user ? { ...site, my_user: withSettings(site.my_user, patch) } : site));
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

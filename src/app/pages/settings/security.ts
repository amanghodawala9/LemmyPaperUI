import { ChangeDetectionStrategy, Component, computed, inject, resource, signal } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { Api, ApiError, messageOf } from '../../core/api';
import { Desk } from '../../core/desk';
import { Session } from '../../core/session';
import { passwordProblem, totpKey } from '../../core/settings';
import { When } from '../../ui/bits';
import { Toggle } from '../../ui/toggle';

/** Email, password, two-factor login, and where the account is logged in. */
@Component({
  selector: 'app-security-settings',
  imports: [When, Toggle],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @let s = session.settings();
    <div class="grid gap-10 lg:grid-cols-2 lg:gap-14">
      <div class="space-y-9">
        <section>
          <h2 class="press text-2xl">Email</h2>
          <form class="mt-2" (submit)="$event.preventDefault(); saveEmail(email.value)">
            <label for="email">Address</label>
            <div class="mt-1 flex gap-2">
              <input #email id="email" class="field" type="email" autocomplete="email" [value]="s?.email ?? ''" [required]="!!session.site()?.site_view?.local_site?.require_email_verification" />
              <button class="btn">Save</button>
            </div>
          </form>
          @if (s?.email && !s?.email_verified) { <p class="mt-1 text-sm text-oxblood">Not confirmed yet. Look for a letter from {{ session.instance() }}.</p> }
          <app-toggle class="mt-2" title="Send replies and letters by email" [note]="s?.email ? '' : 'Needs an address first'" [off]="!s?.email" [on]="!!s?.send_notifications_to_email" (changed)="desk.saveSettings({ send_notifications_to_email: $event })" />
        </section>
        <section>
          <h2 class="press text-2xl">Password</h2>
          <form class="mt-2 space-y-3" (submit)="$event.preventDefault(); changePassword(was.value, fresh.value, again.value, $any($event.target))">
            <input type="text" autocomplete="username" hidden [value]="name()" />
            <div><label for="was">Current password</label><input #was id="was" class="field mt-1" type="password" autocomplete="current-password" required /></div>
            <div><label for="fresh">New password</label><input #fresh id="fresh" class="field mt-1" type="password" autocomplete="new-password" minlength="10" maxlength="60" required /></div>
            <div><label for="again">New password again</label><input #again id="again" class="field mt-1" type="password" autocomplete="new-password" required /></div>
            @if (problem()) { <p class="border-l-3 border-oxblood pl-3 text-oxblood" role="alert">{{ problem() }}</p> }
            <button class="btn" [disabled]="busy()">Change password</button>
            <p class="meta">This logs you out everywhere else.</p>
          </form>
        </section>
      </div>
      <div class="space-y-9">
        <section>
          <h2 class="press text-2xl">Two-factor login</h2>
          @if (s?.totp_2fa_enabled) {
            <p class="mt-2">On. Logging in asks for a code from your authenticator app.</p>
          } @else if (secret();) {
            <ol class="mt-2 list-decimal space-y-3 pl-5">
              <li>Add an account to your authenticator app with this key, or <a class="link" [href]="app()">open the app on this device</a>.
                <code class="mt-2 block border border-rule bg-sheet px-3 py-2 font-type break-words select-all">{{ key() }}</code>
                <button type="button" class="tool -ml-2" (click)="desk.copy(key().replaceAll(' ', ''), 'Key copied.')">Copy the key</button>
              </li>
              <li>Type the code it shows.</li>
            </ol>
            <p class="meta mt-2">Keep the key somewhere safe. Without it or the app, you can’t log in.</p>
          } @else {
            <p class="mt-2 text-pencil">Off. Turn it on to be asked for a code from an authenticator app at every login.</p>
            <button type="button" class="btn mt-3" [disabled]="busy()" (click)="startTotp()">Set it up</button>
          }
          @if (s?.totp_2fa_enabled || secret()) {
            <form class="mt-3 flex flex-wrap items-end gap-2" (submit)="$event.preventDefault(); setTotp(code.value, !s?.totp_2fa_enabled); code.value = ''">
              <div class="flex-[1_1_8rem]"><label for="code">Code</label><input #code id="code" class="field mt-1 font-type" inputmode="numeric" autocomplete="one-time-code" required /></div>
              <button class="btn" [disabled]="busy()">{{ s?.totp_2fa_enabled ? 'Turn off' : 'Turn on' }}</button>
              @if (!s?.totp_2fa_enabled) { <button type="button" class="btn" (click)="secret.set('')">Cancel</button> }
            </form>
          }
        </section>
        <section>
          <h2 class="press text-2xl">Logged in</h2>
          @if (logins.hasValue()) {
            <ul class="mt-2">
              @for (l of logins.value(); track $index) {
                <li class="border-b border-rule py-2 text-[0.95rem]">{{ l.user_agent || 'Unknown browser or app' }}
                  <span class="meta block">Since <app-when [iso]="l.published" />@if (l.ip) { · {{ l.ip }} }</span></li>
              }
            </ul>
            <p class="meta mt-2">Don’t know one of these? Changing your password ends them all.</p>
          } @else if (logins.error(); as e) {
            <p class="mt-2 text-pencil">{{ explain(e) }} <button type="button" class="link" (click)="logins.reload()">Try again</button></p>
          } @else { <p class="meta mt-2 italic">Looking…</p> }
          <button type="button" class="btn mt-4" (click)="desk.logout()">Log out here</button>
        </section>
      </div>
    </div>
  `,
})
export class SecuritySettings {
  protected readonly session = inject(Session);
  protected readonly desk = inject(Desk);
  private readonly api = inject(Api);
  private readonly sanitizer = inject(DomSanitizer);
  protected readonly explain = messageOf;
  protected readonly busy = signal(false);
  protected readonly problem = signal('');
  protected readonly secret = signal('');
  protected readonly key = computed(() => totpKey(this.secret()));
  protected readonly name = computed(() => this.session.me()?.local_user_view.person.name ?? '');
  protected readonly logins = resource({
    params: () => ({ host: this.session.instance(), token: this.session.token() }),
    loader: async ({ abortSignal }) => (await this.api.logins(abortSignal)).sort((a, b) => (a.published < b.published ? 1 : -1)),
  });

  /** Angular would strike out otpauth: links; this one comes from the reader's own instance. */
  protected readonly app = computed(() => (this.secret().startsWith('otpauth://totp/') ? this.sanitizer.bypassSecurityTrustUrl(this.secret()) : null));
  protected async saveEmail(typed: string): Promise<void> {
    const email = typed.trim();
    if (email === (this.session.settings()?.email ?? '')) return;
    const ok = await this.desk.saveSettings({ email }, email ? 'Saved. The instance may write to that address to confirm it.' : 'Email removed.');
    if (ok) this.desk.refreshSite();
  }
  protected async changePassword(was: string, fresh: string, again: string, form: HTMLFormElement): Promise<void> {
    this.problem.set(passwordProblem(fresh, again));
    if (this.problem() || this.busy()) return;
    const host = this.session.instance();
    this.busy.set(true);
    try {
      const { jwt } = await this.api.changePassword(was, fresh, again);
      form.reset();
      this.desk.say('Password changed.');
      // The old login ended with the old password.
      if (jwt) this.session.setToken(host, jwt);
      else await this.desk.refreshSite();
    } catch (e) {
      this.problem.set(e instanceof ApiError && e.code === 'incorrect_login' ? 'That isn’t your current password.' : messageOf(e));
    } finally {
      this.busy.set(false);
    }
  }
  protected async startTotp(): Promise<void> {
    this.busy.set(true);
    const url = await this.desk.attempt(() => this.api.totpSecret());
    this.busy.set(false);
    if (url) this.secret.set(url);
  }
  protected async setTotp(code: string, on: boolean): Promise<void> {
    this.busy.set(true);
    const done = await this.desk.attempt(() => this.api.setTotp(code.replace(/\s/g, ''), on), on ? 'Two-factor login is on.' : 'Two-factor login is off.');
    this.busy.set(false);
    if (!done) return;
    this.secret.set('');
    this.session.patchSettings({ totp_2fa_enabled: on } as object);
    this.desk.refreshSite();
  }
}

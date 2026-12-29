import { ChangeDetectionStrategy, Component, inject, input, linkedSignal, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Api, ApiError, messageOf } from '../core/api';
import { Desk } from '../core/desk';
import { pageTitle } from '../core/page';
import { Session } from '../core/session';
import { InstancePicker } from '../ui/instance-picker';

@Component({
  imports: [RouterLink, InstancePicker],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="card mx-auto max-w-md">
      <h1 class="press border-b border-oxblood pb-2 text-3xl">Log in</h1>
      <p class="mt-3 text-pencil">Use your account on <b class="text-ink">{{ session.instance() }}</b>.
        @if (!session.config().lockInstance) { <button type="button" class="link text-ink" [attr.aria-expanded]="moving()" (click)="moving.set(!moving())">{{ moving() ? 'Keep this one' : 'Change instance' }}</button> }
      </p>
      @if (moving()) { <app-instance-picker class="mt-3 border-y border-rule py-3" page="login" action="Use it" (moved)="moving.set(false)" /> }
      @if (session.me(); as me) {
        <p class="mt-3 border-y border-rule py-2">You are already logged in here as {{ me.local_user_view.person.name }}. <a class="link" [routerLink]="session.to()">Go to the front page</a></p>
      }
      <form class="mt-5 space-y-4" (submit)="$event.preventDefault(); submit(user.value, pass.value, code?.value)">
        <div>
          <label for="user">Username or email</label>
          <input #user id="user" class="field mt-1" autocomplete="username" autocapitalize="none" spellcheck="false" required />
        </div>
        <div>
          <label for="pass">Password</label>
          <input #pass id="pass" class="field mt-1" type="password" autocomplete="current-password" required />
        </div>
        <div [hidden]="!needsCode()">
          <label for="code">Two-factor code</label>
          <input #code id="code" class="field mt-1 font-type" inputmode="numeric" autocomplete="one-time-code" />
        </div>
        @if (error()) { <p class="border-l-3 border-oxblood pl-3 text-oxblood" role="alert">{{ error() }}</p> }
        <button class="btn btn-ink w-full" [disabled]="busy()">{{ busy() ? 'Logging in…' : 'Log in' }}</button>
      </form>
      <p class="meta mt-5">Your password goes straight to {{ session.instance() }} and is not kept. This browser stores only the login it gets back.</p>
      <details class="meta mt-3">
        <summary class="py-1">Forgot your password?</summary>
        <form class="mt-1 flex gap-2" (submit)="$event.preventDefault(); reset(mail)">
          <label for="mail" class="sr-only">Your account’s email address</label>
          <input #mail id="mail" class="field" type="email" autocomplete="email" placeholder="Your account’s email" required />
          <button class="btn" [disabled]="busy()">Send a link</button>
        </form>
      </details>
      <p class="meta mt-3">No account? <a class="link text-ink" [routerLink]="session.to('signup')">Sign up on {{ session.instance() }}</a>.</p>
    </div>
  `,
})
export class LoginPage {
  protected readonly session = inject(Session);
  private readonly api = inject(Api);
  private readonly desk = inject(Desk);
  private readonly router = inject(Router);
  readonly back = input<string>();
  protected readonly needsCode = linkedSignal({ source: () => this.session.instance(), computation: () => false });
  protected readonly busy = signal(false);
  protected readonly error = linkedSignal({ source: () => this.session.instance(), computation: () => '' });
  protected readonly moving = signal(false);

  constructor() {
    pageTitle(() => 'Log in');
  }
  protected async reset(box: HTMLInputElement): Promise<void> {
    this.busy.set(true);
    // Instances answer the same whether or not they know the address.
    if (await this.desk.attempt(() => this.api.resetPassword(box.value.trim()), 'If that address has an account, a link is on its way.')) box.value = '';
    this.busy.set(false);
  }
  protected async submit(user: string, password: string, code?: string): Promise<void> {
    const host = this.session.instance();
    if (!user.trim() || !password || this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      const { jwt, verify_email_sent } = await this.api.login(host, user.trim(), password, code?.trim() || undefined);
      if (!jwt) {
        this.error.set(verify_email_sent ? 'Confirm your email address first, then log in.' : 'Your account is still waiting for approval.');
        return;
      }
      this.session.setToken(host, jwt);
      this.api.forget();
      await this.desk.refreshSite();
      const back = this.back();
      this.router.navigateByUrl(back?.startsWith(`/${host}`) ? back : `/${host}`, { replaceUrl: true });
    } catch (e) {
      if (e instanceof ApiError && e.code === 'missing_totp_token') this.needsCode.set(true);
      this.error.set(messageOf(e));
    } finally {
      this.busy.set(false);
    }
  }
}

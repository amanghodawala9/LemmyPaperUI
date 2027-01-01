import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, linkedSignal, resource, signal, viewChild } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Api, ApiError, messageOf } from '../core/api';
import { Desk } from '../core/desk';
import { pageTitle } from '../core/page';
import { Session } from '../core/session';
import { passwordProblem } from '../core/settings';
import { Waiting } from '../ui/bits';
import { InstancePicker } from '../ui/instance-picker';
import { MarkdownView } from '../ui/markdown-view';

@Component({
  imports: [RouterLink, InstancePicker, MarkdownView, Waiting],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="card mx-auto max-w-md">
      <h1 class="press border-b border-oxblood pb-2 text-3xl">Sign up</h1>
      @if (!session.config().lockInstance) {
        <h2 class="press mt-4 border-0 pb-0 text-xl">Choose your instance</h2>
        <p class="mt-1 text-pencil">It keeps your account and sets the rules. You can still read and join communities on most other instances.</p>
        <app-instance-picker class="mt-3" page="signup" action="Use it" />
      }
      <p class="mt-4 border-t border-rule pt-3 text-pencil">Your account will live on <b class="text-ink">{{ session.instance() }}</b>.</p>
      @if (session.me(); as me) {
        <p class="mt-3 border-y border-rule py-2">You are already logged in here as {{ me.local_user_view.person.name }}. <a class="link" [routerLink]="session.to()">Go to the front page</a></p>
      }
      @if (done(); as text) {
        <p class="mt-5" role="status">{{ text }}</p>
        <a class="btn btn-ink mt-4" [routerLink]="session.to('login')">Log in</a>
      } @else if (site(); as s) {
        @if (s.registration_mode === 'Closed') {
          <p class="mt-5">This instance isn’t taking new accounts. Try another: readers everywhere can take part in the same communities.</p>
        } @else {
          <form class="mt-5 space-y-4" (submit)="$event.preventDefault(); submit(user.value, mail.value, pass.value, again.value)">
            <div><label for="user">Username</label>
              <input #user id="user" class="field mt-1" autocomplete="username" autocapitalize="none" spellcheck="false" minlength="3" [attr.maxlength]="s.actor_name_max_length ?? 20" pattern="[a-zA-Z0-9_]+" title="Letters, numbers and underscores" required />
              <p class="meta mt-1">Letters, numbers and underscores. It can’t be changed later.</p></div>
            <div><label for="mail">Email @if (!s.require_email_verification) { <i class="text-pencil">(optional; the only way back in if you forget your password)</i> }</label>
              <input #mail id="mail" class="field mt-1" type="email" autocomplete="email" [required]="!!s.require_email_verification" /></div>
            <div><label for="pass">Password</label>
              <input #pass id="pass" class="field mt-1" type="password" autocomplete="new-password" minlength="10" maxlength="60" required /></div>
            <div><label for="again">Password again</label>
              <input #again id="again" class="field mt-1" type="password" autocomplete="new-password" required /></div>
            @if (s.registration_mode === 'RequireApplication') {
              <div>
                <p>The admins read every application. They ask:</p>
                <app-markdown class="mt-2 max-h-72 overflow-y-auto border-y border-rule py-2 text-[0.92rem]" [source]="s.application_question || '*Why would you like to join?*'" />
                <label for="why" class="mt-2 block">Your answer</label>
                <textarea #why id="why" class="field mt-1" rows="4" required></textarea>
              </div>
            }
            @if (s.captcha_enabled) {
              <div>
                <label for="letters">Letters in the picture</label>
                @if (captcha.hasValue() && captcha.value(); as c) {
                  <div class="mt-1 flex flex-wrap items-center gap-2">
                    <img class="border border-rule bg-white" [src]="'data:image/png;base64,' + c.png" alt="Letters to copy. Listen instead with the next button." />
                    <button type="button" class="tool" (click)="listen(c.wav)">Listen</button>
                    <button type="button" class="tool" (click)="captcha.reload()">Another</button>
                  </div>
                } @else if (captcha.error()) { <p class="mt-1 text-sm text-oxblood">The picture didn’t arrive. <button type="button" class="link" (click)="captcha.reload()">Try again</button></p> }
                <input #letters id="letters" class="field mt-1 font-type" autocomplete="off" autocapitalize="none" spellcheck="false" required />
              </div>
            }
            @if (s.enable_nsfw !== false) { <label class="flex min-h-11 items-center gap-3"><input type="checkbox" class="h-5 w-5 shrink-0 accent-ink" [checked]="nsfw()" (change)="nsfw.set(!nsfw())" />Show NSFW posts</label> }
            @if (error()) { <p class="border-l-3 border-oxblood pl-3 text-oxblood" role="alert">{{ error() }}</p> }
            <button class="btn btn-ink w-full" [disabled]="busy()">{{ busy() ? 'Signing up…' : s.registration_mode === 'RequireApplication' ? 'Send application' : 'Sign up' }}</button>
          </form>
        }
        @if (s.legal_information; as law) {
          <details class="mt-4"><summary class="meta py-1">Legal notes from {{ session.instance() }}</summary><app-markdown class="text-[0.92rem]" [source]="law" /></details>
        }
      } @else if (!session.siteError()) { <app-waiting [lines]="3" /> }
      <p class="meta mt-5">Have an account? <a class="link text-ink" [routerLink]="session.to('login')">Log in</a>.</p>
    </div>
  `,
})
export class SignupPage {
  protected readonly session = inject(Session);
  private readonly api = inject(Api);
  private readonly desk = inject(Desk);
  private readonly router = inject(Router);
  private readonly why = viewChild<ElementRef<HTMLTextAreaElement>>('why');
  private readonly letters = viewChild<ElementRef<HTMLInputElement>>('letters');
  protected readonly busy = signal(false);
  protected readonly nsfw = signal(false);
  private readonly host = () => this.session.instance();
  protected readonly error = linkedSignal({ source: this.host, computation: () => '' });
  protected readonly done = linkedSignal({ source: this.host, computation: () => '' });
  protected readonly site = computed(() => this.session.site()?.site_view.local_site);
  protected readonly captcha = resource({
    params: () => (this.site()?.captcha_enabled && this.site()?.registration_mode !== 'Closed' ? { host: this.session.instance() } : undefined),
    loader: ({ abortSignal }) => this.api.captcha(abortSignal),
  });

  constructor() {
    pageTitle(() => 'Sign up');
  }
  protected listen(wav: string): void {
    new Audio(`data:audio/wav;base64,${wav}`).play().catch(() => this.desk.say('Your browser couldn’t play that.', true));
  }
  protected async submit(username: string, email: string, password: string, password_verify: string): Promise<void> {
    if (this.busy()) return;
    this.error.set(passwordProblem(password, password_verify));
    if (this.error()) return;
    const host = this.session.instance();
    this.busy.set(true);
    try {
      const made = await this.api.register({
        username: username.trim(),
        email: email.trim() || undefined,
        password,
        password_verify,
        show_nsfw: this.nsfw(),
        answer: this.why()?.nativeElement.value.trim() || undefined,
        captcha_uuid: this.captcha.hasValue() ? this.captcha.value()?.uuid : undefined,
        captcha_answer: this.letters()?.nativeElement.value.trim() || undefined,
      });
      if (made.jwt) {
        this.session.setToken(host, made.jwt);
        await this.desk.refreshSite();
        this.desk.say('Welcome.');
        this.router.navigate(['/', host], { replaceUrl: true });
      } else {
        const steps = [
          ...(made.verify_email_sent ? ['Open the link in the email we asked the instance to send you.'] : []),
          ...(made.registration_created ? ['An admin will read your application. You can log in once it is approved.'] : []),
        ];
        this.done.set(['Almost there.', ...steps].join(' '));
      }
    } catch (e) {
      this.error.set(e instanceof ApiError && e.code === 'passwords_do_not_match' ? 'The two passwords aren’t the same.' : messageOf(e));
      this.captcha.reload(); // Each picture can be used only once.
    } finally {
      this.busy.set(false);
    }
  }
}

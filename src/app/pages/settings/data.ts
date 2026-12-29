import { ChangeDetectionStrategy, Component, computed, inject, resource, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Api, ApiError, messageOf } from '../../core/api';
import { Desk } from '../../core/desk';
import type { UploadView } from '../../core/models';
import { Session } from '../../core/session';
import { sized } from '../../core/util';
import { When } from '../../ui/bits';

/** Moving house: export, import, uploads, and closing the account. */
@Component({
  selector: 'app-data-settings',
  imports: [When],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block max-w-2xl space-y-10' },
  template: `
    <section>
      <h2 class="press text-2xl">Export and import</h2>
      <p class="mt-2 text-pencil">A file with your settings, subscriptions, saved posts and blocks. Take it with you to an account on another instance.</p>
      <div class="mt-3 flex flex-wrap gap-2">
        <button type="button" class="btn" [disabled]="busy()" (click)="save()">Export to a file</button>
        <button type="button" class="btn" [disabled]="busy()" (click)="picker.click()">Import from a file</button>
        <input #picker type="file" accept="application/json,.json" hidden (change)="load(picker.files?.[0]); picker.value = ''" />
      </div>
    </section>
    <section>
      <h2 class="press text-2xl">Your pictures</h2>
      <p class="mt-2 text-pencil">Everything you have uploaded to {{ session.instance() }}. A deleted picture also goes missing from any post that uses it.</p>
      @if (uploads.hasValue()) {
        <ul class="mt-3 grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-4">
          @for (u of uploads.value(); track u.local_image.pictrs_alias) {
            <li class="border border-rule bg-sheet p-2">
              <a [href]="api.uploadUrl(u.local_image.pictrs_alias)" target="_blank" rel="noopener noreferrer"><img class="plate h-28 w-full object-cover" [src]="small(u)" alt="Uploaded picture, full size" loading="lazy" /></a>
              <p class="meta mt-1"><app-when [iso]="u.local_image.published" /></p>
              <button type="button" class="tool -ml-2" (click)="erase(u)">Delete</button>
            </li>
          } @empty { <li class="meta italic">Nothing here.</li> }
        </ul>
        @if (page() > 1 || uploads.value().length >= 20) {
          <div class="mt-3 flex items-center gap-3">
            <button type="button" class="btn" [disabled]="page() === 1" (click)="page.set(page() - 1)">Newer</button>
            <button type="button" class="btn" [disabled]="uploads.value().length < 20" (click)="page.set(page() + 1)">Older</button>
          </div>
        }
      } @else if (uploads.error(); as e) {
        <p class="mt-2 text-pencil">{{ explain(e) }} <button type="button" class="link" (click)="uploads.reload()">Try again</button></p>
      } @else { <p class="meta mt-2 italic">Looking…</p> }
    </section>
    <section>
      <h2 class="press text-2xl">Delete your account</h2>
      <p class="mt-2 text-pencil">This closes &#64;{{ name() }} on {{ session.instance() }} for good. It can’t be undone.</p>
      <form class="mt-3 max-w-md space-y-3" (submit)="$event.preventDefault(); close(pass, content.checked)">
        <input type="text" autocomplete="username" hidden [value]="name()" />
        <div><label for="gone">Your password</label><input #pass id="gone" class="field mt-1" type="password" autocomplete="current-password" required /></div>
        <label class="flex min-h-11 items-center gap-3"><input #content type="checkbox" class="h-5 w-5 shrink-0 accent-ink" /><span>Also delete everything I have written and uploaded</span></label>
        @if (problem()) { <p class="border-l-3 border-oxblood pl-3 text-oxblood" role="alert">{{ problem() }}</p> }
        <button class="btn text-oxblood" [disabled]="busy()">Delete my account</button>
      </form>
    </section>
  `,
})
export class DataSettings {
  protected readonly session = inject(Session);
  protected readonly api = inject(Api);
  private readonly desk = inject(Desk);
  private readonly router = inject(Router);
  protected readonly explain = messageOf;
  protected readonly busy = signal(false);
  protected readonly problem = signal('');
  protected readonly page = signal(1);
  protected readonly name = computed(() => this.session.me()?.local_user_view.person.name ?? '');
  protected readonly uploads = resource({
    params: () => ({ page: this.page(), host: this.session.instance() }),
    loader: ({ params, abortSignal }) => this.api.uploads(params.page, abortSignal),
  });
  protected small(u: UploadView): string | null {
    return sized(this.api.uploadUrl(u.local_image.pictrs_alias), 256);
  }

  protected async save(): Promise<void> {
    this.busy.set(true);
    const data = await this.desk.attempt(() => this.api.exportSettings());
    this.busy.set(false);
    if (!data) return;
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    link.download = `lemmy-${this.name()}-${this.session.instance()}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
  }
  protected async load(file: File | undefined): Promise<void> {
    if (!file) return;
    let data: unknown;
    try {
      data = JSON.parse(await file.text());
    } catch {
      data = null;
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      this.desk.say('That isn’t a Lemmy settings file.', true);
      return;
    }
    const yes = await this.desk.ask({
      title: 'Import these settings?',
      text: `They replace your settings and profile on ${this.session.instance()}, and add to your subscriptions, saved posts and blocks.`,
      confirm: 'Import',
    });
    if (yes === null) return;
    this.busy.set(true);
    const ok = await this.desk.attempt(() => this.api.importSettings(data), 'Imported. Subscriptions may take a few minutes to appear.');
    this.busy.set(false);
    if (!ok) return;
    this.api.forget();
    this.desk.refreshSite();
  }
  protected async erase({ local_image: { pictrs_alias, pictrs_delete_token } }: UploadView): Promise<void> {
    if ((await this.desk.ask({ title: 'Delete this picture?', text: 'It can’t be brought back.', confirm: 'Delete' })) === null) return;
    if (!(await this.desk.attempt(() => this.api.deleteUpload(pictrs_alias, pictrs_delete_token), 'Picture deleted.'))) return;
    this.uploads.update((list) => list?.filter((u) => u.local_image.pictrs_alias !== pictrs_alias));
  }
  protected async close(pass: HTMLInputElement, content: boolean): Promise<void> {
    if (!pass.value || this.busy()) return;
    const host = this.session.instance();
    const yes = await this.desk.ask({
      title: `Delete @${this.name()}?`,
      text: content ? 'Your account and everything you have written will be gone for good.' : 'Your account will be gone for good. What you wrote stays.',
      confirm: 'Delete my account',
    });
    if (yes === null) return;
    this.busy.set(true);
    this.problem.set('');
    try {
      await this.api.deleteAccount(pass.value, content);
      this.desk.forgetLogin(host);
      this.desk.say('Your account is deleted.');
      this.router.navigate(['/', host]);
    } catch (e) {
      this.problem.set(e instanceof ApiError && e.code === 'incorrect_login' ? 'That isn’t your password.' : messageOf(e));
    } finally {
      this.busy.set(false);
    }
  }
}

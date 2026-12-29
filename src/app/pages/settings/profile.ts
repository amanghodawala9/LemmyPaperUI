import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Desk } from '../../core/desk';
import type { UserSettings } from '../../core/models';
import { Session } from '../../core/session';
import { matrixProblem } from '../../core/settings';
import { Composer } from '../../ui/composer';
import { PictureField } from '../../ui/picture-field';
import { Toggle } from '../../ui/toggle';

/** What others see. Nothing is sent until it is saved. */
@Component({
  selector: 'app-profile-settings',
  imports: [RouterLink, Composer, PictureField, Toggle],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block max-w-2xl' },
  template: `
    @let f = form();
    <form class="space-y-6" novalidate (submit)="$event.preventDefault(); save()">
      <app-picture-field label="Avatar" [value]="f.avatar" (valueChange)="set({ avatar: $event })" />
      <app-picture-field label="Banner" [wide]="true" [value]="f.banner" (valueChange)="set({ banner: $event })" />
      <div>
        <label for="display">Display name</label>
        <input #display id="display" class="field mt-1" autocomplete="nickname" dir="auto" [attr.maxlength]="session.site()?.site_view?.local_site?.actor_name_max_length ?? 20" [placeholder]="name()" [value]="f.display_name" (input)="set({ display_name: display.value })"
          [attr.aria-invalid]="!!nameProblem()" aria-describedby="display-problem" />
        <p id="display-problem" class="mt-1 text-sm text-oxblood">{{ nameProblem() }}</p>
      </div>
      <div>
        <app-composer label="About you" [rows]="5" [start]="f.bio" (startChange)="set({ bio: $event })" />
        <p class="mt-1 text-sm" [class]="long() ? 'text-oxblood' : 'text-pencil'">{{ length() }} of 300 characters</p>
      </div>
      <div>
        <label for="matrix">Matrix address <i class="text-pencil">(optional)</i></label>
        <input #matrix id="matrix" class="field mt-1" placeholder="&#64;name:example.org" autocapitalize="none" autocomplete="off" spellcheck="false" [value]="f.matrix_user_id" (input)="set({ matrix_user_id: matrix.value })"
          [attr.aria-invalid]="!!address()" aria-describedby="matrix-problem" />
        <p id="matrix-problem" class="mt-1 text-sm text-oxblood">{{ address() }}</p>
      </div>
      <app-toggle title="This is a bot account" note="Marks what it writes, and lets readers leave it out" [on]="f.bot_account" (changed)="set({ bot_account: $event })" />
      <div class="flex flex-wrap items-center gap-3">
        <button class="btn btn-ink" [disabled]="!changed() || busy() || !!composer()?.uploading() || long() || !!nameProblem()">{{ busy() ? 'Saving…' : 'Save profile' }}</button>
        <a class="btn" [routerLink]="session.to('u', name())">See your page</a>
      </div>
    </form>
  `,
})
export class ProfileSettings {
  protected readonly session = inject(Session);
  private readonly desk = inject(Desk);
  protected readonly composer = viewChild(Composer);
  protected readonly busy = signal(false);
  protected readonly name = computed(() => this.session.me()!.local_user_view.person.name);
  private readonly saved = computed(() => {
    const p = this.session.me()!.local_user_view.person;
    return {
      avatar: p.avatar ?? '',
      banner: p.banner ?? '',
      display_name: p.display_name ?? '',
      bio: p.bio ?? '',
      matrix_user_id: p.matrix_user_id ?? '',
      bot_account: p.bot_account,
    };
  }, { equal: (a, b) => JSON.stringify(a) === JSON.stringify(b) });
  protected readonly form = linkedSignal(() => this.saved());
  /** Only what differs is sent. */
  private readonly patch = computed((): UserSettings => {
    const [form, saved] = [this.form(), this.saved()];
    return Object.fromEntries(Object.entries(form).filter(([key, value]) => value !== saved[key as keyof typeof saved]));
  });
  protected readonly changed = computed(() => Object.keys(this.patch()).length > 0);
  protected readonly length = computed(() => [...this.form().bio].length);
  protected readonly long = computed(() => this.length() > 300);
  protected readonly nameProblem = computed(() => {
    const name = this.form().display_name.trim();
    if (name && [...name].length < 3) return 'A display name needs at least three characters.';
    return name.startsWith('@') ? 'A display name can’t start with @.' : '';
  });
  protected readonly address = signal('');

  protected set(patch: Partial<ReturnType<typeof this.saved>>): void {
    this.form.update((f) => ({ ...f, ...patch }));
    if ('matrix_user_id' in patch) this.address.set('');
  }
  protected async save(): Promise<void> {
    const typed = this.form();
    this.address.set(matrixProblem(typed.matrix_user_id.trim()));
    if (this.address() || this.busy()) return;
    this.form.set({ ...typed, display_name: typed.display_name.trim(), matrix_user_id: typed.matrix_user_id.trim() });
    const draft = this.form();
    this.busy.set(true);
    const ok = await this.desk.saveSettings(this.patch(), 'Profile saved.');
    this.busy.set(false);
    if (!ok) this.form.set(draft); // Undoing the save must not undo the writing.
  }
}

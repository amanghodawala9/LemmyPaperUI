import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Session } from '../core/session';
import { cleanHost } from '../core/util';

/** Moves the reader to another instance, by address or from the shortcuts. */
@Component({
  selector: 'app-instance-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <form class="flex gap-2" (submit)="$event.preventDefault(); visit(host.value)">
      <label for="host" class="sr-only">Instance address</label>
      <input #host id="host" class="field" placeholder="lemmy.example.org" autocapitalize="none" autocomplete="off" spellcheck="false" inputmode="url" [attr.aria-invalid]="bad()" aria-describedby="host-problem" />
      <button class="btn">{{ action() }}</button>
    </form>
    <p id="host-problem" class="mt-1 text-sm text-oxblood" role="status">{{ bad() ? 'That doesn’t look like an instance address.' : '' }}</p>
    <div class="mt-2 flex flex-wrap gap-2">
      @for (h of hosts(); track h) {
        <button type="button" class="btn" [attr.aria-pressed]="h === session.instance()" (click)="visit(h)">{{ h }}</button>
      }
    </div>
  `,
})
export class InstancePicker {
  protected readonly session = inject(Session);
  private readonly router = inject(Router);
  /** The page to open there; the front page when left out. */
  readonly page = input('');
  readonly action = input('Open');
  readonly moved = output<void>();
  protected readonly bad = signal(false);
  protected readonly hosts = computed(() => [...new Set([...this.session.config().suggestedInstances, ...this.session.savedHosts()])]);

  protected visit(text: string): void {
    const host = cleanHost(text);
    this.bad.set(!host);
    if (!host) return;
    this.router.navigate(this.page() ? ['/', host, this.page()] : ['/', host]);
    this.moved.emit();
  }
}

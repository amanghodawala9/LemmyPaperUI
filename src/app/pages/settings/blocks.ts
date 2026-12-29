import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Api } from '../../core/api';
import { Desk } from '../../core/desk';
import { Session } from '../../core/session';
import { cleanHost, handle } from '../../core/util';

type Kind = 'community' | 'person' | 'instance';

/** Everyone and everywhere the account would rather not hear from. */
@Component({
  selector: 'app-blocks-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block max-w-2xl' },
  template: `
    <form (submit)="$event.preventDefault(); add(who)">
      <label for="who">Block a person, community or instance</label>
      <div class="mt-1 flex gap-2">
        <input #who id="who" class="field" placeholder="&#64;name&#64;example.org, !community&#64;example.org or example.org" autocapitalize="none" autocomplete="off" spellcheck="false" aria-describedby="who-problem" [attr.aria-invalid]="!!problem()" (input)="problem.set('')" />
        <button class="btn" [disabled]="busy()">{{ busy() ? 'Looking…' : 'Block' }}</button>
      </div>
      <p id="who-problem" class="mt-1 text-sm text-oxblood" role="status">{{ problem() }}</p>
      <p class="meta">Blocking an instance hides its communities’ posts. People from there can still write elsewhere.</p>
    </form>
    @for (g of groups(); track g.kind) {
      <section class="mt-8">
        <h2 class="press text-2xl">{{ g.title }}</h2>
        <ul class="mt-1">
          @for (b of g.items; track b.id) {
            <li class="flex items-center justify-between gap-3 border-b border-rule">{{ b.name }}<button type="button" class="tool" [attr.aria-label]="'Unblock ' + b.name" (click)="set(g.kind, b.id, false)">Unblock</button></li>
          } @empty { <li class="meta py-2 italic">None.</li> }
        </ul>
      </section>
    }
  `,
})
export class BlocksSettings {
  private readonly session = inject(Session);
  private readonly api = inject(Api);
  private readonly desk = inject(Desk);
  protected readonly busy = signal(false);
  protected readonly problem = signal('');
  protected readonly groups = computed(() => {
    const me = this.session.me();
    return [
      { kind: 'person' as Kind, title: 'People', items: (me?.person_blocks ?? []).map((b) => ({ id: b.target.id, name: `@${handle(b.target)}` })) },
      { kind: 'community' as Kind, title: 'Communities', items: (me?.community_blocks ?? []).map((b) => ({ id: b.community.id, name: `!${handle(b.community)}` })) },
      { kind: 'instance' as Kind, title: 'Instances', items: (me?.instance_blocks ?? []).map((b) => ({ id: b.instance.id, name: b.instance.domain })) },
    ];
  });

  protected async add(box: HTMLInputElement): Promise<void> {
    const text = box.value.trim();
    if (!text || this.busy()) return;
    const actor = /^([!@])([\w.-]+)(?:@([\w.:-]+))?$/.exec(text);
    const host = cleanHost(actor ? (actor[3] ?? this.session.instance()) : text);
    if (!host) {
      this.problem.set('Start people with @ and communities with !, or give an instance’s address.');
      return;
    }
    this.busy.set(true);
    const found = await this.desk.attempt(() => this.find(actor?.[1], actor?.[2] ?? '', host));
    if (found?.id) {
      if (await this.set(found.kind, found.id, true)) box.value = '';
    } else if (found) this.problem.set(`${this.session.instance()} doesn’t know that instance.`);
    this.busy.set(false);
  }
  private async find(sigil: string | undefined, name: string, host: string): Promise<{ kind: Kind; id?: number }> {
    const full = host === this.session.instance() ? name : `${name}@${host}`;
    if (sigil === '@') return { kind: 'person', id: (await this.api.person({ username: full, limit: 1 })).person_view.person.id };
    if (sigil === '!') return { kind: 'community', id: (await this.api.community(full)).community_view.community.id };
    return { kind: 'instance', id: (await this.api.instances()).find((i) => i.domain === host)?.id };
  }
  protected async set(kind: Kind, id: number, block: boolean): Promise<boolean> {
    const send = { community: this.api.blockCommunity, person: this.api.blockPerson, instance: this.api.blockInstance }[kind];
    if (!(await this.desk.attempt(() => send(id, block), block ? 'Blocked.' : 'Unblocked.'))) return false;
    this.api.forget();
    await this.desk.refreshSite();
    return true;
  }
}

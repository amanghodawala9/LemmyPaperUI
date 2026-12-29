import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, input } from '@angular/core';
import { Router } from '@angular/router';
import { renderMarkdown } from '../core/markdown';
import { Session } from '../core/session';

@Component({
  selector: 'app-markdown',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block', '(click)': 'follow($event)' },
  template: `<div class="prose" [class.chapter]="chapter()" dir="auto" [innerHTML]="html()"></div>`,
})
export class MarkdownView {
  private readonly session = inject(Session);
  private readonly router = inject(Router);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly source = input.required<string>();
  /** Allow a drop cap when the text opens with a paragraph long enough to carry one. */
  readonly opening = input(false);

  protected readonly html = computed(() =>
    renderMarkdown(this.source(), { host: this.session.instance(), knownHosts: this.session.knownHosts(), sameTab: !this.session.linkTarget() }),
  );
  protected readonly chapter = computed(() => this.opening() && /^\s*["“'‘]?\p{Lu}[^\n]{220,}/u.test(this.source()));

  protected follow(event: MouseEvent): void {
    const link = (event.target as Element).closest('a');
    const href = link?.getAttribute('href');
    if (!link || !href?.startsWith('#')) return;
    const note = /^#fn(ref)?(\d+)/.exec(href);
    if (note) {
      event.preventDefault();
      const kind = note[1] ? '.footnote-ref' : '.footnote-item';
      this.host.nativeElement.querySelectorAll(kind)[Number(note[2]) - 1]?.scrollIntoView({ block: 'center' });
    } else if (!href.startsWith('#/')) {
      event.preventDefault(); // A bare anchor would be read as a page address.
    } else if (!event.ctrlKey && !event.metaKey && !event.shiftKey) {
      event.preventDefault();
      this.router.navigateByUrl(href.slice(1));
    }
  }
}

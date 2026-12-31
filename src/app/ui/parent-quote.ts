import { ChangeDetectionStrategy, Component, computed, inject, input, resource, signal } from '@angular/core';
import { Api, messageOf } from '../core/api';
import type { CommentView } from '../core/models';
import { Session } from '../core/session';
import { parentIdOf } from '../core/util';
import { PersonLink, When } from './bits';
import { MarkdownView } from './markdown-view';

/** What a comment answers, quoted on request: the comment above it, or the text of the post. */
@Component({
  selector: 'app-parent-quote',
  imports: [PersonLink, When, MarkdownView],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @if (parentId() || view().post.body) {
      <button type="button" class="tool -ml-2" [attr.aria-expanded]="open()" (click)="toggle()">{{ open() ? 'Hide' : 'Show' }} {{ parentId() ? 'parent comment' : 'post text' }}</button>
    }
    @if (open()) {
      <blockquote class="mb-3 border-l-3 border-rule pl-3">
        @if (!parentId()) {
          <p class="meta italic">{{ view().post.creator_id === session.myId() ? 'Your post' : 'The post' }}</p>
          <app-markdown class="max-w-[68ch]" [source]="view().post.body ?? ''" />
        } @else if (parent.hasValue()) {
          @let p = parent.value();
          <p class="meta"><app-person class="font-semibold text-ink" [person]="p.creator" /> · <app-when [iso]="p.comment.published" /></p>
          @if (p.comment.deleted) {
            <p class="py-1 text-pencil italic">Struck out by its author.</p>
          } @else if (p.comment.removed) {
            <p class="py-1 text-pencil italic">Removed by a moderator.</p>
          } @else {
            <app-markdown class="max-w-[68ch]" [source]="p.comment.content" />
          }
        } @else if (parent.error(); as e) {
          <p class="meta" role="alert">{{ message(e) }} <button type="button" class="tool" (click)="parent.reload()">Try again</button></p>
        } @else {
          <p class="meta italic" role="status">Fetching…</p>
        }
      </blockquote>
    }
  `,
})
export class ParentQuote {
  protected readonly session = inject(Session);
  private readonly api = inject(Api);
  readonly view = input.required<CommentView>();
  protected readonly message = messageOf;
  protected readonly parentId = computed(() => parentIdOf(this.view().comment));
  protected readonly open = signal(false);
  /** Stays set after folding, so that opening again does not fetch again. */
  private readonly asked = signal(false);
  protected readonly parent = resource({
    params: () => (this.asked() && this.parentId()) || undefined,
    loader: ({ params: id, abortSignal }) => this.api.comment(id, abortSignal),
  });

  protected toggle(): void {
    this.asked.set(true);
    this.open.set(!this.open());
  }
}

import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, inject, input, model, output, signal, viewChild } from '@angular/core';
import { Api } from '../core/api';
import { Desk } from '../core/desk';
import { pictureIn } from '../core/util';
import { Icon } from './icon';
import { MarkdownView } from './markdown-view';

let serial = 0;

/** A writing pad: markdown in, preview on the other side of the sheet. */
@Component({
  selector: 'app-composer',
  imports: [Icon, MarkdownView],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <div class="flex flex-wrap items-end justify-between gap-x-3">
      <label [for]="id" class="py-1 text-sm">{{ label() }}</label>
      <div class="flex flex-wrap" role="group" aria-label="Formatting">
        @if (!preview()) {
          <button type="button" class="tool justify-center" aria-label="Bold" (click)="wrap('**', '**', 'bold')"><app-icon name="bold" /></button>
          <button type="button" class="tool justify-center" aria-label="Italic" (click)="wrap('*', '*', 'italic')"><app-icon name="italic" /></button>
          <button type="button" class="tool justify-center" aria-label="Link" (click)="wrap('[', '](https://)', 'link')"><app-icon name="link" /></button>
          <button type="button" class="tool justify-center" aria-label="Quote" (click)="wrap('\\n> ', '\\n', 'quote')"><app-icon name="quote" /></button>
          <button type="button" class="tool" (click)="wrap('\\n::: spoiler Spoiler\\n', '\\n:::\\n', 'hidden text')">Spoiler</button>
          <button type="button" class="tool justify-center" [disabled]="uploading()" aria-label="Add a picture" (click)="picker.click()"><app-icon name="picture" /></button>
        }
        <button type="button" class="tool" [attr.aria-pressed]="preview()" (click)="preview.set(!preview())">Preview</button>
      </div>
    </div>
    <input #picker type="file" accept="image/*" hidden (change)="upload(picker.files?.[0]); picker.value = ''" />
    @if (preview()) {
      <div class="field min-h-32"><app-markdown [source]="text() || '*Nothing written yet.*'" /></div>
    } @else {
      <textarea #pad class="field min-h-32 resize-y leading-relaxed" [id]="id" [rows]="rows()" [value]="text()" dir="auto"
        (input)="text.set(pad.value)" (paste)="take($event, $event.clipboardData)" (drop)="take($event, $event.dataTransfer)" (keydown.control.enter)="submit()" (keydown.meta.enter)="submit()"></textarea>
    }
    @if (uploading()) { <p class="meta mt-1" role="status">Adding your picture…</p> }
    @if (action()) {
      <div class="mt-3 flex flex-wrap gap-3">
        <button type="button" class="btn btn-ink" [disabled]="busy() || !text().trim()" (click)="submit()">{{ busy() ? 'Sending…' : action() }}</button>
        @if (cancellable()) { <button type="button" class="btn" [disabled]="busy()" (click)="cancel.emit()">Cancel</button> }
      </div>
    }
  `,
})
export class Composer {
  private readonly api = inject(Api);
  private readonly desk = inject(Desk);
  private readonly life = inject(DestroyRef);
  readonly label = input('Your reply');
  readonly action = input('');
  readonly cancellable = input(true);
  readonly busy = input(false);
  readonly rows = input(5);
  readonly send = output<string>();
  readonly cancel = output<void>();

  protected readonly id = `pad-${++serial}`;
  readonly text = model('', { alias: 'start' });
  protected readonly preview = signal(false);
  readonly uploading = signal(false);
  private readonly pad = viewChild<ElementRef<HTMLTextAreaElement>>('pad');

  focus(): void {
    this.pad()?.nativeElement.focus();
  }
  protected submit(): void {
    if (this.action() && this.text().trim() && !this.busy()) this.send.emit(this.text().trim());
  }
  protected wrap(before: string, after: string, filler: string): void {
    const pad = this.pad()!.nativeElement;
    const { selectionStart: a, selectionEnd: b, value } = pad;
    const inner = value.slice(a, b) || filler;
    pad.value = value.slice(0, a) + before + inner + after + value.slice(b);
    this.text.set(pad.value);
    pad.focus();
    pad.setSelectionRange(a + before.length, a + before.length + inner.length);
  }
  /** Pictures can be pasted or dropped straight onto the page. */
  protected take(event: Event, data: DataTransfer | null): void {
    const file = pictureIn(data);
    if (!file) return;
    event.preventDefault();
    this.upload(file);
  }
  protected async upload(file: File | undefined): Promise<void> {
    if (!file || this.uploading() || !(await this.desk.member())) return;
    this.uploading.set(true);
    const url = await this.desk.attempt(() => this.api.upload(file));
    this.uploading.set(false);
    if (!url || this.life.destroyed) return;
    const at = this.pad()?.nativeElement.selectionEnd ?? this.text().length;
    const before = this.text().slice(0, at);
    this.text.set(`${before}${before && !before.endsWith('\n') ? '\n\n' : ''}![](${url})\n${this.text().slice(at)}`);
  }
}

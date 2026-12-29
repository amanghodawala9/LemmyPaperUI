import { ChangeDetectionStrategy, Component, inject, input, model, signal } from '@angular/core';
import { Api } from '../core/api';
import { Desk } from '../core/desk';
import { sized } from '../core/util';
import { Icon } from './icon';

/** One uploaded picture: an avatar, icon or banner. */
@Component({
  selector: 'app-picture-field',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block', role: 'group', '[attr.aria-label]': 'label()' },
  template: `
    <p>{{ label() }}</p>
    <div class="mt-1 flex flex-wrap items-center gap-3">
      @if (value(); as url) {
        <img class="plate border border-edge bg-sheet object-cover" [class]="wide() ? 'h-20 w-56 max-w-full' : 'h-20 w-20 rounded-full'" [src]="small(url)" [alt]="'Your current ' + label().toLowerCase()" />
      }
      <button type="button" class="btn" [disabled]="busy()" (click)="picker.click()"><app-icon name="picture" />{{ busy() ? 'Adding…' : value() ? 'Change' : 'Add a picture' }}</button>
      @if (value()) { <button type="button" class="tool" [disabled]="busy()" (click)="value.set('')">Remove</button> }
      <input #picker type="file" accept="image/*" hidden (change)="upload(picker.files?.[0]); picker.value = ''" />
    </div>
  `,
})
export class PictureField {
  private readonly api = inject(Api);
  private readonly desk = inject(Desk);
  readonly label = input.required<string>();
  readonly wide = input(false);
  readonly value = model('');
  protected readonly busy = signal(false);
  protected readonly small = (url: string) => sized(url, 512);

  protected async upload(file: File | undefined): Promise<void> {
    if (!file || this.busy()) return;
    this.busy.set(true);
    const url = await this.desk.attempt(() => this.api.upload(file));
    this.busy.set(false);
    if (url) this.value.set(url);
  }
}

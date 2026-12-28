import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** One pen, one weight: every icon is a 1.6px stroke on a 24px square. */
const PATHS = {
  up: 'M12 19V5M5.500 11.500 12 5l6.500 6.500',
  down: 'M12 5v14M5.500 12.500 12 19l6.500-6.500',
  comment: 'M4 5h16v11h-9l-4.500 4v-4H4z',
  bookmark: 'M6.500 4h11v16.500L12 16l-5.500 4.500z',
  reply: 'M10 6 4.500 11.500 10 17M4.500 11.500H14c3.500 0 5.500 2 5.500 6',
  pin: 'M12 21v-6M8 4h8l-1.200 6.500L17.500 15h-11l2.700-4.500z',
  lock: 'M6 11h12v9H6zM8.500 11V7.500a3.500 3.500 0 0 1 7 0V11',
  search: 'M10.500 17a6.500 6.500 0 1 0 0-13 6.500 6.500 0 0 0 0 13ZM15.500 15.500 20.500 20.500',
  left: 'M19 12H5M11 6l-6 6 6 6',
  right: 'M5 12h14M13 6l6 6-6 6',
  out: 'M14 5h5v5M19 5l-8.500 8.500M10 6H5v13h13v-5',
  play: 'M8 5.500v13l10.500-6.500z',
  pen: 'M4.500 19.500l1-4.500L16 4.500l3.500 3.500L9 18.500zM13.500 7l3.500 3.500',
  picture: 'M4 5h16v14H4zM4 16l4.500-4.500 4 4L15 13l5 4.500M15.500 9.500h.01',
  page: 'M6 3.500h8.500L18.500 8v12.500H6zM14 3.500V8.500h4.500M9 13h6.500M9 16.500h6.500',
  envelope: 'M4 6h16v12.500H4zM4 7l8 6.500L20 7',
  people: 'M9 11.500a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7ZM3 19.500c0-3.500 2.500-5.500 6-5.500s6 2 6 5.500M15.500 5a3.300 3.300 0 0 1 0 6.200M17.500 14.300c2.200.7 3.500 2.500 3.500 5.200',
  person: 'M12 11.500a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4.500 20.500c0-4 3-6.500 7.500-6.500s7.500 2.500 7.500 6.500',
  close: 'M6 6l12 12M18 6 6 18',
  bold: 'M7.500 5h5.500a3.300 3.300 0 0 1 0 6.700H7.500zM7.500 11.700h6.300a3.600 3.600 0 0 1 0 7.300H7.500z',
  italic: 'M10.500 5H17M7 19h6.500M14 5l-4 14',
  link: 'M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.700-5.700l-1.300 1.300M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.700 5.700l1.300-1.300',
  quote: 'M5 6v12M9.500 8H19M9.500 12H19M9.500 16h6',
  palette: 'M12 3.500a8.500 8.500 0 0 0 0 17c1.500 0 2-1 1.600-2.200-.5-1.600.4-2.800 2-2.800h2.200c1.700 0 2.700-1.300 2.700-3.200 0-5-3.800-8.800-8.500-8.800ZM7.500 12h.01M9.500 8h.01M14.500 8h.01',
  gear: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 9.300a2.300 2.300 0 1 0 0-4.600 2.300 2.300 0 0 0 0 4.600ZM9 19.300a2.300 2.300 0 1 0 0-4.600 2.300 2.300 0 0 0 0 4.600Z',
} as const;
export type IconName = keyof typeof PATHS;

@Component({
  selector: 'app-icon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-flex shrink-0', 'aria-hidden': 'true' },
  template: `
    <svg viewBox="0 0 24 24" width="1.15em" height="1.15em" [attr.fill]="solid() ? 'currentColor' : 'none'"
      stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
      <path [attr.d]="d()" />
    </svg>
  `,
})
export class Icon {
  readonly name = input.required<IconName>();
  readonly solid = input(false);
  protected readonly d = computed(() => PATHS[this.name()]);
}

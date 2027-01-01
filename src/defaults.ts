import type { AccordionOptions as Options } from './types';

export const defaults = {
  collapsible: true,
  selector: {
    item: '[data-accordion-item]',
    panel: '[data-accordion-panel]',
    trigger: '[data-accordion-trigger]',
  },
} as const satisfies Options;

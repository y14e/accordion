import type { AccordionOptions as Options } from './types';

export const defaults = {
  collapsible: true,
  selector: {
    content: '[data-accordion-content]',
    item: '[data-accordion-item]',
    trigger: '[data-accordion-trigger]',
  },
} as const satisfies Options;

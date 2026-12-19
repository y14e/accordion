import { addAttributeToken, restoreAttributes, saveAttributes } from '@y14e/attribute-utils';
import { generateBase62Random } from '@y14e/basen';
import { Button } from '@y14e/button';
import { createRovingTabIndex } from '@y14e/roving-tabindex';
import { onAnimationsFinish } from './animation';
import { defaults } from './defaults';
import { resolveOptions } from './options';
import type { Binding, AccordionOptions as Options } from './types';

export class Accordion {
  static defaults: Partial<Options> = {};

  #element!: HTMLElement;
  #settings!: Options;
  #itemElements!: HTMLElement[];
  #triggerElements!: HTMLElement[];
  #contentElements!: HTMLElement[];
  #bindings = new WeakMap<HTMLElement, Binding>();
  #controller: AbortController | null = null;
  #cleanupRovingTabIndex: (() => void) | null = null;
  #buttons: Button[] = [];
  #isDestroyed = false;

  constructor(element: HTMLElement, options: Partial<Options> = {}) {
    if (!(element instanceof HTMLElement)) {
      throw new TypeError('Invalid element');
    }

    if (element.hasAttribute('data-accordion-initialized')) {
      console.warn('Already initialized');
      return;
    }

    this.#element = element;
    this.#settings = resolveOptions(resolveOptions(defaults, Accordion.defaults), options);
    const { item, trigger, content } = this.#settings.selector;
    const NOT_NESTED = `:not(:scope ${content} *)`;
    this.#itemElements = [...this.#element.querySelectorAll<HTMLElement>(`${item}${NOT_NESTED}`)];

    if (!this.#itemElements.length) {
      console.warn('Missing item elements');
      return;
    }

    this.#triggerElements = [
      ...this.#element.querySelectorAll<HTMLElement>(`${trigger}${NOT_NESTED}`),
    ];

    if (!this.#triggerElements.length) {
      console.warn('Missing trigger elements');
      return;
    }

    this.#contentElements = [
      ...this.#element.querySelectorAll<HTMLElement>(`${content}${NOT_NESTED}`),
    ];

    if (!this.#contentElements.length) {
      console.warn('Missing content elements');
      return;
    }

    this.#itemElements.forEach((item, i) => {
      const trigger = this.#triggerElements[i];
      const content = this.#contentElements[i];

      if (!trigger || !content) {
        return;
      }

      const binding = this.#createBinding(item, trigger, content);

      for (const element of [item, trigger, content]) {
        this.#bindings.set(element, binding);
      }
    });

    this.#initialize();
  }

  close(item: HTMLElement): void {
    if (this.#isDestroyed) {
      return;
    }

    if (!this.#isValidItem(item)) {
      console.warn('Invalid item element');
      return;
    }

    this.#toggle(item, false);
  }

  destroy(): void {
    if (this.#isDestroyed) {
      return;
    }

    this.#isDestroyed = true;
    this.#controller?.abort();
    this.#controller = null;
    this.#cleanupRovingTabIndex?.();
    this.#cleanupRovingTabIndex = null;
    this.#buttons.map((v) => v.destroy()).length = 0;

    for (const content of this.#contentElements) {
      this.#onContentAnimationsFinish(content);
    }

    restoreAttributes([...this.#triggerElements, ...this.#contentElements]);
    this.#itemElements.length = 0;
    this.#triggerElements.length = 0;
    this.#contentElements.length = 0;
    this.#element.removeAttribute('data-accordion-initialized');
  }

  open(item: HTMLElement): void {
    if (this.#isDestroyed) {
      return;
    }

    if (!this.#isValidItem(item)) {
      console.warn('Invalid item element');
      return;
    }

    this.#toggle(item, true);
  }

  #initialize(): void {
    saveAttributes(this.#triggerElements, [
      'aria-controls',
      'aria-label',
      'id',
      'style',
      'tabindex',
    ]);
    saveAttributes(this.#contentElements, ['aria-labelledby', 'id', 'role']);
    this.#controller = new AbortController();
    const { signal } = this.#controller;

    this.#triggerElements.forEach((trigger, i) => {
      const id = generateBase62Random(4);
      const content = this.#contentElements[i];

      if (!content) {
        return;
      }

      content.id ||= `accordion-content-${id}`;
      addAttributeToken(trigger, 'aria-controls', content.id);
      const isOpen = trigger.ariaExpanded === 'true';
      trigger.setAttribute('aria-expanded', `${isOpen}`);
      this.#setLabel(trigger, isOpen);
      trigger.id ||= `accordion-trigger-${id}`;

      if (!this.#isFocusable(trigger)) {
        trigger.setAttribute('tabindex', '-1');
        trigger.style.setProperty('pointer-events', 'none');
      }

      trigger.addEventListener('click', this.#onTriggerClick, { signal });
      this.#buttons.push(new Button(trigger));
      addAttributeToken(content, 'aria-labelledby', trigger.id);
      content.setAttribute('role', 'region');
      content.addEventListener('beforematch', this.#onContentBeforeMatch, { signal });
    });

    const { trigger, content } = this.#settings.selector;
    this.#cleanupRovingTabIndex = createRovingTabIndex(this.#element, {
      direction: 'vertical',
      navigationOnly: true,
      selector: `${trigger}:not(:scope ${content} *)`,
      wrap: true,
    });
    this.#element.setAttribute('data-accordion-initialized', '');
  }

  #onTriggerClick = (event: MouseEvent): void => {
    event.preventDefault();
    const trigger = event.currentTarget;

    if (!(trigger instanceof HTMLElement)) {
      return;
    }

    const item = this.#bindings.get(trigger)?.item;
    item && this.#toggle(item, trigger.ariaExpanded === 'false');
  };

  #onContentAnimationsFinish(content: HTMLElement): void {
    const isOpen = this.#bindings.get(content)?.trigger?.ariaExpanded === 'true';
    isOpen || content.setAttribute('hidden', 'until-found');
    content.style.setProperty('--accordion-content-height', `${isOpen ? 'auto' : '0px'}`);
  }

  #onContentBeforeMatch = (event: Event): void => {
    const content = event.currentTarget;

    if (!(content instanceof HTMLElement)) {
      return;
    }

    const binding = this.#bindings.get(content);

    if (!binding) {
      return;
    }

    const { trigger, item } = binding;
    trigger?.ariaExpanded === 'false' && this.#toggle(item, true);
  };

  #toggle(item: HTMLElement, shouldOpen: boolean, isProgrammatic = false): void {
    const binding = this.#bindings.get(item);

    if (!binding) {
      return;
    }

    const { trigger, content } = binding;

    if (trigger.ariaExpanded === `${shouldOpen}`) {
      return;
    }

    if (
      !shouldOpen &&
      !isProgrammatic &&
      !this.#settings.collapsible &&
      this.#triggerElements.filter((v) => v.ariaExpanded === 'true').length <= 1
    ) {
      return;
    }

    const name = trigger.getAttribute('data-accordion-name');

    if (name && shouldOpen) {
      const open = this.#triggerElements.find(
        (v) =>
          v !== trigger &&
          v.getAttribute('data-accordion-name') === name &&
          v.ariaExpanded === 'true',
      );
      open && this.#toggle(open, false, true);
    }

    trigger.setAttribute('aria-expanded', `${shouldOpen}`);
    this.#setLabel(trigger, shouldOpen);
    const startHeight = shouldOpen ? 0 : content.scrollHeight;

    if (content.hidden) {
      content.hidden = false;
    }

    const endHeight = shouldOpen ? content.scrollHeight : 0;
    content.style.setProperty('--accordion-content-height', `${startHeight}px`);
    void content.offsetHeight;
    content.style.setProperty('--accordion-content-height', `${endHeight}px`);
    onAnimationsFinish(content, this.#onContentAnimationsFinish.bind(this));
  }

  #createBinding(item: HTMLElement, trigger: HTMLElement, content: HTMLElement): Binding {
    return { content, item, trigger };
  }

  #isFocusable(element: HTMLElement): boolean {
    return !element.hasAttribute('disabled') && element.tabIndex >= 0;
  }

  #isValidItem(item: HTMLElement): boolean {
    return item.matches(this.#settings.selector.item) && this.#bindings.has(item);
  }

  #setLabel(trigger: HTMLElement, isOpen: boolean): void {
    const label = trigger.getAttribute(`data-accordion-${isOpen ? 'open' : 'closed'}-label`);
    label && trigger.setAttribute('aria-label', label);
  }
}

export type { Options as AccordionOptions };

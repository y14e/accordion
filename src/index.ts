import { onAnimationsEnd } from '@y14e/animation';
import { addAttributeToken, restoreAttributes, saveAttributes } from '@y14e/attribute-utils';
import { generateBase62Random } from '@y14e/basen';
import { Button } from '@y14e/button';
import { createRovingTabIndex } from '@y14e/roving-tabindex';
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

      const binding = { content, item, trigger };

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
      this.#onContentAnimationsEnd(content);
    }

    restoreAttributes([...this.#triggerElements, ...this.#contentElements]);

    for (const content of this.#contentElements) {
      content.removeAttribute('data-hidden');
      const { style } = content;

      for (const prop of ['width', 'height'] as const) {
        style.removeProperty(`--accordion-content-${prop}`);
      }

      style.cssText || content.removeAttribute('style');
    }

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
    saveAttributes(this.#triggerElements, ['aria-controls', 'aria-label', 'id']);
    saveAttributes(this.#contentElements, ['aria-labelledby', 'id', 'role']);
    this.#controller = new AbortController();
    const { signal } = this.#controller;

    this.#triggerElements.forEach((trigger, i) => {
      const content = this.#contentElements[i];

      if (!content) {
        return;
      }

      const id = generateBase62Random(4);
      content.setAttribute('id', content.id || `accordion-content-${id}`);
      addAttributeToken(trigger, 'aria-controls', content.id);
      const isOpen = trigger.ariaExpanded === 'true';
      trigger.setAttribute('aria-expanded', `${isOpen}`);
      this.#setLabel(trigger, isOpen);
      trigger.setAttribute('id', trigger.id || `accordion-trigger-${id}`);
      trigger.addEventListener('click', this.#onTriggerClick, { signal });
      this.#buttons.push(new Button(trigger, { internal: true }));
      addAttributeToken(content, 'aria-labelledby', trigger.id);
      isOpen || content.setAttribute('data-hidden', '');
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

    this.#toggle(trigger, trigger.ariaExpanded === 'false');
  };

  #onContentAnimationsEnd(content: HTMLElement): void {
    const isOpen = this.#bindings.get(content)?.trigger?.ariaExpanded === 'true';

    if (isOpen) {
      content.removeAttribute('data-hidden');
    } else {
      content.setAttribute('hidden', 'until-found');
    }

    const value = isOpen ? 'auto' : '0px';

    for (const prop of ['width', 'height'] as const) {
      content.style.setProperty(`--accordion-content-${prop}`, value);
    }
  }

  #onContentBeforeMatch = (event: Event): void => {
    const content = event.currentTarget;

    if (!(content instanceof HTMLElement)) {
      return;
    }

    const trigger = this.#bindings.get(content)?.trigger;
    trigger?.ariaExpanded === 'false' && this.#toggle(trigger, true);
  };

  #toggle(element: HTMLElement, shouldOpen: boolean, isProgrammatic = false): void {
    const binding = this.#bindings.get(element);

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
      const current = this.#triggerElements.find(
        (v) =>
          v !== trigger &&
          v.getAttribute('data-accordion-name') === name &&
          v.ariaExpanded === 'true',
      );
      current && this.#toggle(current, false, true);
    }

    trigger.setAttribute('aria-expanded', `${shouldOpen}`);
    this.#setLabel(trigger, shouldOpen);

    if (shouldOpen) {
      content.removeAttribute('data-hidden');
      content.hidden = false;
    } else {
      content.setAttribute('data-hidden', '');
    }

    const props = ['width', 'height'] as const;
    const { style } = content;
    const prefix = '--accordion-content-';
    const sizes = { height: content.scrollHeight, width: content.scrollWidth };

    for (const prop of props) {
      style.setProperty(`${prefix}${prop}`, `${shouldOpen ? 0 : sizes[prop]}px`);
    }

    void content.offsetHeight; // Force reflow

    for (const prop of props) {
      style.setProperty(`${prefix}${prop}`, `${shouldOpen ? sizes[prop] : 0}px`);
    }

    onAnimationsEnd(content, this.#onContentAnimationsEnd.bind(this));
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

import { onAnimationsEnd } from '@y14e/animation';
import { addAttributeToken, restoreAttributes, saveAttributes } from '@y14e/attribute-utils';
import { generateBase62Random } from '@y14e/basen';
import { Button } from '@y14e/button';
import { defaults } from './defaults';
import { resolveOptions } from './options';
import type { Binding, AccordionOptions as Options } from './types';

export class Accordion {
  static defaults: Partial<Options> = {};

  #element!: HTMLElement;
  #settings!: Options;
  #itemElements!: HTMLElement[];
  #triggerElements!: HTMLElement[];
  #panelElements!: HTMLElement[];
  #bindings = new WeakMap<HTMLElement, Binding>();
  #eventController: AbortController | null = null;
  #animationController: AbortController | null = null;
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
    const { selector } = this.#settings;
    const NOT_NESTED = `:not(:scope ${selector.panel} *)`;
    this.#itemElements = [
      ...this.#element.querySelectorAll<HTMLElement>(`${selector.item}${NOT_NESTED}`),
    ];

    if (!this.#itemElements.length) {
      console.warn('Missing item elements');
      return;
    }

    this.#triggerElements = [
      ...this.#element.querySelectorAll<HTMLElement>(`${selector.trigger}${NOT_NESTED}`),
    ];

    if (!this.#triggerElements.length) {
      console.warn('Missing trigger elements');
      return;
    }

    this.#panelElements = [
      ...this.#element.querySelectorAll<HTMLElement>(`${selector.panel}${NOT_NESTED}`),
    ];

    if (!this.#panelElements.length) {
      console.warn('Missing panel elements');
      return;
    }

    this.#itemElements.forEach((item, i) => {
      const trigger = this.#triggerElements[i];
      const panel = this.#panelElements[i];

      if (!trigger || !panel) {
        return;
      }

      const binding = { item, panel, trigger };

      for (const element of [item, trigger, panel]) {
        this.#bindings.set(element, binding);
      }
    });

    this.#initialize();
  }

  close(item: HTMLElement): void {
    this.#toggle(item, false);
  }

  destroy(): void {
    if (this.#isDestroyed) {
      return;
    }

    this.#isDestroyed = true;
    this.#eventController?.abort();
    this.#eventController = null;
    this.#animationController?.abort();
    this.#animationController = null;
    this.#buttons.forEach((v) => v.destroy());
    this.#buttons.length = 0;

    for (const item of this.#itemElements) {
      item.removeAttribute('data-closed');
      item.removeAttribute(`data-open`);
    }

    restoreAttributes([...this.#triggerElements, ...this.#panelElements]);

    for (const panel of this.#panelElements) {
      const { style } = panel;
      style.removeProperty('--accordion-panel-height');
      style.removeProperty('--accordion-panel-width');
      style.cssText || panel.removeAttribute('style');
    }

    this.#itemElements.length = 0;
    this.#triggerElements.length = 0;
    this.#panelElements.length = 0;
    this.#element.removeAttribute('data-accordion-initialized');
  }

  open(item: HTMLElement): void {
    this.#toggle(item, true);
  }

  #initialize(): void {
    saveAttributes(this.#triggerElements, ['aria-controls', 'aria-label', 'id']);
    saveAttributes(this.#panelElements, ['aria-labelledby', 'id', 'role']);
    this.#eventController = new AbortController();
    const { signal } = this.#eventController;

    this.#itemElements.forEach((item, i) => {
      const trigger = this.#triggerElements[i];

      if (!trigger) {
        return;
      }

      const isOpen = trigger.ariaExpanded === 'true';
      item.toggleAttribute('data-closed', !isOpen);
      item.toggleAttribute('data-open', isOpen);

      const panel = this.#panelElements[i];

      if (!panel) {
        return;
      }

      const id = generateBase62Random(4);
      panel.setAttribute('id', panel.id || `accordion-panel-${id}`);
      addAttributeToken(trigger, 'aria-controls', panel.id);
      trigger.setAttribute('aria-expanded', `${isOpen}`);
      this.#setLabel(trigger, isOpen);
      trigger.setAttribute('id', trigger.id || `accordion-trigger-${id}`);
      trigger.addEventListener('click', this.#onTriggerClick, { signal });
      this.#buttons.push(new Button(trigger, { internal: true }));
      addAttributeToken(panel, 'aria-labelledby', trigger.id);
      panel.setAttribute('role', 'region');
      panel.addEventListener('beforematch', this.#onPanelBeforeMatch, { signal });
    });

    this.#animationController = new AbortController();
    this.#element.setAttribute('data-accordion-initialized', '');
  }

  #onTriggerClick = (event: MouseEvent): void => {
    event.preventDefault();
    const trigger = event.currentTarget;

    if (!(trigger instanceof HTMLElement)) {
      return;
    }

    const { item } = this.#bindings.get(trigger) ?? {};
    item && this.#toggle(item, trigger.ariaExpanded === 'false');
  };

  #onPanelAnimationsEnd(panel: HTMLElement): void {
    const isOpen = this.#bindings.get(panel)?.trigger?.ariaExpanded === 'true';

    if (!isOpen) {
      panel.removeAttribute('data-ending-style');
      panel.hidden = 'until-found';
    }

    const value = isOpen ? 'auto' : '0px';
    panel.style.setProperty('--accordion-panel-height', value);
    panel.style.setProperty('--accordion-panel-width', value);
  }

  #onPanelBeforeMatch = (event: Event): void => {
    const panel = event.currentTarget;

    if (!(panel instanceof HTMLElement)) {
      return;
    }

    const { item, trigger } = this.#bindings.get(panel) ?? {};
    item && trigger?.ariaExpanded === 'false' && this.#toggle(item, true, false, true);
  };

  #toggle(item: HTMLElement, shouldOpen: boolean, isProgrammatic = false, isMatch = false): void {
    if (this.#isDestroyed) {
      return;
    }

    const { trigger, panel } = this.#bindings.get(item) ?? {};

    if (!trigger || !panel) {
      return;
    }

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
      const { item } = (current && this.#bindings.get(current)) ?? {};
      item && this.#toggle(item, false, true);
    }

    item.toggleAttribute('data-closed', !shouldOpen);
    item.toggleAttribute('data-open', shouldOpen);
    trigger.setAttribute('aria-expanded', `${shouldOpen}`);
    this.#setLabel(trigger, shouldOpen);
    panel.toggleAttribute('data-ending-style', !shouldOpen);

    const setSize = (isOpen: boolean) => {
      panel.style.setProperty('--accordion-panel-height', `${isOpen ? panel.scrollHeight : 0}px`);
      panel.style.setProperty('--accordion-panel-width', `${isOpen ? panel.scrollWidth : 0}px`);
    };

    if (shouldOpen) {
      panel.setAttribute('data-starting-style', '');
      panel.hidden = false;
      const { style } = panel;
      const property = style.transitionProperty;
      const priority = style.getPropertyPriority('transition-property');
      style.setProperty('transition-property', 'none', 'important');
      setSize(false);
      void panel.offsetHeight; // Force reflow
      panel.removeAttribute('data-starting-style');
      style.setProperty('transition-property', property, priority);
    } else {
      setSize(true);
      void panel.offsetHeight; // Force reflow
    }

    setSize(shouldOpen);

    if (isMatch) {
      this.#animationController?.abort();
    } else {
      this.#animationController = new AbortController();
    }

    onAnimationsEnd(panel, this.#onPanelAnimationsEnd.bind(this), this.#animationController?.signal);
  }

  #setLabel(trigger: HTMLElement, isOpen: boolean): void {
    const label = trigger.getAttribute(`data-accordion-${isOpen ? 'open' : 'closed'}-label`);
    label && trigger.setAttribute('aria-label', label);
  }
}

export type { Options as AccordionOptions };

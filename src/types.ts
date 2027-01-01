export interface AccordionOptions {
  collapsible: boolean;
  selector: {
    item: string;
    panel: string;
    trigger: string;
  };
}

export type Binding = {
  item: HTMLElement;
  panel: HTMLElement;
  trigger: HTMLElement;
};
